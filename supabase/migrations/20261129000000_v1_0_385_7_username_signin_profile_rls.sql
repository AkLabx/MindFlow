-- ============================================================================
-- MindFlow v1.0.385.7 (Gen 2 Step 5G)
-- Centralized Unique Username Sign-In, Trigger Hardening & profiles RLS
-- ============================================================================

-- 1. Immutable Username & Email Masking Helpers
CREATE OR REPLACE FUNCTION public.is_reserved_username(p_username text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT lower(btrim(coalesce(p_username, ''))) = ANY (ARRAY[
    'admin', 'administrator', 'root', 'support', 'help', 'mindflow',
    'official', 'staff', 'moderator', 'mod', 'system', 'security',
    'billing', 'payments', 'api', 'auth', 'login', 'signin', 'signup',
    'register', 'logout', 'profile', 'settings', 'dashboard', 'account',
    'accounts', 'about', 'privacy', 'terms', 'contact', 'null', 'undefined',
    'anonymous', 'guest', 'me', 'user', 'users', 'student', 'team',
    'info', 'noreply', 'test'
  ]);
$$;

CREATE OR REPLACE FUNCTION public.mask_email_address(p_email text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean text := lower(btrim(coalesce(p_email, '')));
  v_at integer;
  v_local text;
  v_domain text;
BEGIN
  v_at := position('@' IN v_clean);
  IF v_at <= 1 OR v_at = length(v_clean) THEN
    RETURN NULL;
  END IF;

  v_local := substring(v_clean FROM 1 FOR v_at - 1);
  v_domain := substring(v_clean FROM v_at + 1);

  IF length(v_local) <= 1 THEN
    RETURN v_local || '***@' || v_domain;
  ELSIF length(v_local) = 2 THEN
    RETURN left(v_local, 1) || '***@' || v_domain;
  ELSE
    RETURN left(v_local, 1) || '***' || right(v_local, 1) || '@' || v_domain;
  END IF;
END;
$$;

-- 2. Internal Collision-Safe Unique Username Generator (Trigger/Migration Helper)
CREATE OR REPLACE FUNCTION public.generate_unique_username(
  p_preferred text,
  p_full_name text,
  p_email text,
  p_exclude_id uuid DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_preferred text;
  v_base text;
  v_candidate text;
  v_suffix text;
  v_attempt integer := 0;
  v_seed text;
BEGIN
  -- Try preferred username first if explicitly provided and valid
  v_preferred := lower(regexp_replace(btrim(coalesce(p_preferred, '')), '^@+', ''));
  IF v_preferred ~ '^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$'
     AND v_preferred !~ '\.\.'
     AND NOT public.is_reserved_username(v_preferred)
  THEN
    PERFORM pg_advisory_xact_lock(hashtext('mf_username:' || v_preferred));
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE lower(username) = v_preferred
        AND (p_exclude_id IS NULL OR id <> p_exclude_id)
    ) THEN
      RETURN v_preferred;
    END IF;
  END IF;

  -- Build base slug from preferred -> email local part -> full name -> 'learner'
  v_seed := coalesce(
    NULLIF(v_preferred, ''),
    NULLIF(split_part(lower(btrim(coalesce(p_email, ''))), '@', 1), ''),
    NULLIF(lower(btrim(coalesce(p_full_name, ''))), ''),
    'learner'
  );

  v_base := regexp_replace(v_seed, '[^a-z0-9_.]+', '_', 'g');
  v_base := regexp_replace(v_base, '\.{2,}', '.', 'g');
  v_base := regexp_replace(v_base, '_{2,}', '_', 'g');
  v_base := btrim(v_base, '._');
  v_base := left(v_base, 18);
  v_base := rtrim(v_base, '.');

  IF length(v_base) < 3 OR public.is_reserved_username(v_base) OR v_base !~ '^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$' THEN
    IF length(v_base) >= 1 AND v_base ~ '^[a-z0-9_]+' THEN
      v_base := left(regexp_replace(v_base, '[^a-z0-9_]', '', 'g'), 14) || '_mf';
    ELSE
      v_base := 'learner';
    END IF;
  END IF;

  IF length(v_base) < 3 OR public.is_reserved_username(v_base) THEN
    v_base := 'learner';
  END IF;

  WHILE v_attempt < 100 LOOP
    IF v_attempt = 0 THEN
      v_candidate := v_base;
    ELSIF v_attempt < 15 THEN
      v_suffix := '_' || (v_attempt + 1)::text;
      v_candidate := rtrim(left(v_base, 24 - length(v_suffix)), '.') || v_suffix;
    ELSE
      v_suffix := '_' || lpad(
        ((abs(hashtext(coalesce(p_email, '') || coalesce(p_full_name, '') || v_attempt::text || clock_timestamp()::text)) % 9000) + 1000)::text,
        4,
        '0'
      );
      v_candidate := rtrim(left(v_base, 24 - length(v_suffix)), '.') || v_suffix;
    END IF;

    IF v_candidate ~ '^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$'
       AND v_candidate !~ '\.\.'
       AND NOT public.is_reserved_username(v_candidate)
    THEN
      PERFORM pg_advisory_xact_lock(hashtext('mf_username:' || v_candidate));
      IF NOT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE lower(username) = v_candidate
          AND (p_exclude_id IS NULL OR id <> p_exclude_id)
      ) THEN
        RETURN v_candidate;
      END IF;
    END IF;

    v_attempt := v_attempt + 1;
  END LOOP;

  -- Guaranteed collision-safe fallback
  v_candidate := 'u_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
  RETURN v_candidate;
END;
$$;

-- 3. Backfill Collision-Safe Unique Lowercase Usernames for All Existing Profiles
DO $$
DECLARE
  rec record;
  v_new_username text;
BEGIN
  FOR rec IN
    SELECT id, username, full_name, email
    FROM public.profiles
    ORDER BY created_at ASC, id ASC
  LOOP
    IF rec.username IS NULL
       OR rec.username <> lower(rec.username)
       OR length(rec.username) < 3
       OR length(rec.username) > 24
       OR rec.username !~ '^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$'
       OR rec.username ~ '\.\.'
       OR public.is_reserved_username(rec.username)
       OR EXISTS (
         SELECT 1 FROM public.profiles p2
         WHERE p2.id <> rec.id AND lower(p2.username) = lower(rec.username)
       )
    THEN
      v_new_username := public.generate_unique_username(rec.username, rec.full_name, rec.email, rec.id);
      UPDATE public.profiles
      SET username = v_new_username
      WHERE id = rec.id;
    END IF;
  END LOOP;
END;
$$;

-- 4. Enforce Lowercase Unique Username Constraints & Index
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS username_format;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_username_format_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_username_format_check CHECK (
    username = lower(username)
    AND length(username) BETWEEN 3 AND 24
    AND username ~ '^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$'
    AND username !~ '\.\.'
    AND NOT public.is_reserved_username(username)
  );

ALTER TABLE public.profiles
  ALTER COLUMN username SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_unique_idx
  ON public.profiles (lower(username));

DROP INDEX IF EXISTS public.idx_profiles_username;

-- 5. Update handle_new_user() so Email & Google OAuth Signups Always Receive a Unique Username
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
    v_terms_version text;
    v_terms_at timestamptz;
    v_terms_at_raw text;
    v_age_confirmed text;
    v_full_name text;
    v_username text;
BEGIN
    v_terms_version := NULLIF(BTRIM(NEW.raw_user_meta_data->>'terms_accepted_version'), '');
    v_terms_at_raw := NULLIF(BTRIM(NEW.raw_user_meta_data->>'terms_accepted_at'), '');
    v_age_confirmed := NULLIF(BTRIM(NEW.raw_user_meta_data->>'age_confirmed'), '');
    v_full_name := COALESCE(
      NULLIF(BTRIM(NEW.raw_user_meta_data->>'full_name'), ''),
      NULLIF(BTRIM(NEW.raw_user_meta_data->>'name'), '')
    );

    IF v_terms_at_raw IS NOT NULL AND v_terms_at_raw ~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}' THEN
        BEGIN
            v_terms_at := v_terms_at_raw::timestamptz;
        EXCEPTION WHEN OTHERS THEN
            v_terms_at := NOW();
        END;
    ELSIF v_terms_version IS NOT NULL THEN
        v_terms_at := NOW();
    ELSE
        v_terms_at := NULL;
    END IF;

    v_username := public.generate_unique_username(
      NEW.raw_user_meta_data->>'username',
      v_full_name,
      NEW.email,
      NEW.id
    );

    INSERT INTO public.profiles (
        id,
        full_name,
        username,
        avatar_url,
        email,
        bio,
        target_exam,
        phone,
        dob,
        terms_accepted_version,
        terms_accepted_at,
        age_confirmed
    )
    VALUES (
        NEW.id,
        v_full_name,
        v_username,
        COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture'),
        NEW.email,
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'bio'), ''),
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'target_exam'), ''),
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'phone'), ''),
        NULLIF(BTRIM(NEW.raw_user_meta_data->>'dob'), ''),
        v_terms_version,
        v_terms_at,
        v_age_confirmed
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = COALESCE(EXCLUDED.full_name, public.profiles.full_name),
        username = COALESCE(public.profiles.username, EXCLUDED.username),
        avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
        email = COALESCE(EXCLUDED.email, public.profiles.email),
        bio = COALESCE(EXCLUDED.bio, public.profiles.bio),
        target_exam = COALESCE(EXCLUDED.target_exam, public.profiles.target_exam),
        phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
        dob = COALESCE(EXCLUDED.dob, public.profiles.dob),
        terms_accepted_version = COALESCE(EXCLUDED.terms_accepted_version, public.profiles.terms_accepted_version),
        terms_accepted_at = COALESCE(EXCLUDED.terms_accepted_at, public.profiles.terms_accepted_at),
        age_confirmed = COALESCE(EXCLUDED.age_confirmed, public.profiles.age_confirmed);

    RETURN NEW;
END;
$function$;

-- 6. Fix sync_user_profile() so Cleared Optional Fields (phone, bio, dob, target_exam) Persist as NULL
CREATE OR REPLACE FUNCTION public.sync_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_terms_at TIMESTAMPTZ := NULL;
  v_raw_terms_at TEXT := NEW.raw_user_meta_data->>'terms_accepted_at';
BEGIN
  IF v_raw_terms_at IS NOT NULL AND v_raw_terms_at ~ '^\d{4}-\d{2}-\d{2}T' THEN
    BEGIN
      v_terms_at := v_raw_terms_at::timestamptz;
    EXCEPTION WHEN OTHERS THEN
      v_terms_at := NULL;
    END;
  END IF;

  UPDATE public.profiles
  SET
    full_name = COALESCE(
      NULLIF(BTRIM(NEW.raw_user_meta_data->>'full_name'), ''),
      NULLIF(BTRIM(NEW.raw_user_meta_data->>'name'), ''),
      public.profiles.full_name
    ),
    avatar_url = COALESCE(
      NULLIF(BTRIM(NEW.raw_user_meta_data->>'avatar_url'), ''),
      NULLIF(BTRIM(NEW.raw_user_meta_data->>'picture'), ''),
      public.profiles.avatar_url
    ),
    bio = CASE
      WHEN NEW.raw_user_meta_data ? 'bio' THEN NULLIF(BTRIM(NEW.raw_user_meta_data->>'bio'), '')
      ELSE public.profiles.bio
    END,
    target_exam = CASE
      WHEN NEW.raw_user_meta_data ? 'target_exam' THEN NULLIF(BTRIM(NEW.raw_user_meta_data->>'target_exam'), '')
      ELSE public.profiles.target_exam
    END,
    dob = CASE
      WHEN NEW.raw_user_meta_data ? 'dob' THEN NULLIF(BTRIM(NEW.raw_user_meta_data->>'dob'), '')
      ELSE public.profiles.dob
    END,
    phone = CASE
      WHEN NEW.raw_user_meta_data ? 'phone' THEN NULLIF(BTRIM(NEW.raw_user_meta_data->>'phone'), '')
      ELSE public.profiles.phone
    END,
    target_audience = COALESCE(NULLIF(BTRIM(NEW.raw_user_meta_data->>'target_audience'), ''), public.profiles.target_audience),
    terms_accepted_version = COALESCE(NULLIF(BTRIM(NEW.raw_user_meta_data->>'terms_accepted_version'), ''), public.profiles.terms_accepted_version),
    terms_accepted_at = COALESCE(v_terms_at, public.profiles.terms_accepted_at),
    age_confirmed = COALESCE(NULLIF(BTRIM(NEW.raw_user_meta_data->>'age_confirmed'), ''), public.profiles.age_confirmed)
  WHERE id = NEW.id;

  RETURN NEW;
END;
$function$;

-- 7. Harden public.profiles RLS (Eliminate anon PII Exposure + Consolidate Authenticated SELECT Policy)
REVOKE ALL ON TABLE public.profiles FROM anon;

DROP POLICY IF EXISTS "Public profiles are viewable by non-blocked users" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile." ON public.profiles;
DROP POLICY IF EXISTS "Authenticated users can view own or non-blocked profiles" ON public.profiles;

CREATE POLICY "Authenticated users can view own or non-blocked profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = id
    OR public.is_admin()
    OR NOT (id IN (SELECT public.get_blocked_users((SELECT auth.uid()))))
  );

-- 8. Zero-Cold-Start Username Availability & Login Identifier Resolution RPCs
CREATE OR REPLACE FUNCTION public.check_username_available(p_username text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw text := btrim(coalesce(p_username, ''));
  v_normalized text := lower(v_raw);
  v_uid uuid := auth.uid();
  v_owner_id uuid;
BEGIN
  IF v_normalized = '' OR position('@' IN v_normalized) > 0 THEN
    RETURN jsonb_build_object(
      'available', false,
      'normalized', v_normalized,
      'reason', 'invalid_format',
      'is_current', false
    );
  END IF;

  IF length(v_normalized) < 3
     OR length(v_normalized) > 24
     OR v_normalized !~ '^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$'
     OR v_normalized ~ '\.\.'
  THEN
    RETURN jsonb_build_object(
      'available', false,
      'normalized', v_normalized,
      'reason', 'invalid_format',
      'is_current', false
    );
  END IF;

  IF public.is_reserved_username(v_normalized) THEN
    RETURN jsonb_build_object(
      'available', false,
      'normalized', v_normalized,
      'reason', 'reserved',
      'is_current', false
    );
  END IF;

  SELECT p.id INTO v_owner_id
  FROM public.profiles p
  WHERE lower(p.username) = v_normalized
  LIMIT 1;

  IF v_owner_id IS NULL THEN
    RETURN jsonb_build_object(
      'available', true,
      'normalized', v_normalized,
      'reason', NULL,
      'is_current', false
    );
  END IF;

  IF v_uid IS NOT NULL AND v_owner_id = v_uid THEN
    RETURN jsonb_build_object(
      'available', true,
      'normalized', v_normalized,
      'reason', NULL,
      'is_current', true
    );
  END IF;

  RETURN jsonb_build_object(
    'available', false,
    'normalized', v_normalized,
    'reason', 'taken',
    'is_current', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_login_identifier(p_identifier text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trimmed text := btrim(coalesce(p_identifier, ''));
  v_handle text;
  v_rec record;
  v_email text;
  v_has_password boolean := false;
  v_has_google boolean := false;
BEGIN
  IF v_trimmed = '' THEN
    RETURN jsonb_build_object(
      'found', false,
      'identifier_type', 'username',
      'username', NULL,
      'masked_email', NULL,
      'resolved_email', NULL,
      'has_password', false,
      'has_google', false
    );
  END IF;

  -- Email Enumeration Guard: When input contains '@' beyond position 1 (email address),
  -- NEVER query auth.users or expose found / has_password / has_google to anon.
  IF position('@' IN v_trimmed) > 1 THEN
    RETURN jsonb_build_object(
      'found', true,
      'identifier_type', 'email',
      'username', NULL,
      'masked_email', NULL,
      'resolved_email', lower(v_trimmed),
      'has_password', true,
      'has_google', false
    );
  END IF;

  -- Username Lookup (accept optional leading '@', never internal '@')
  v_handle := lower(regexp_replace(v_trimmed, '^@+', ''));

  IF position('@' IN v_handle) > 0
     OR length(v_handle) < 3
     OR length(v_handle) > 24
     OR v_handle !~ '^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$'
     OR v_handle ~ '\.\.'
  THEN
    RETURN jsonb_build_object(
      'found', false,
      'identifier_type', 'username',
      'username', NULL,
      'masked_email', NULL,
      'resolved_email', NULL,
      'has_password', false,
      'has_google', false
    );
  END IF;

  SELECT
    p.id,
    p.username,
    lower(btrim(coalesce(u.email, p.email))) AS account_email,
    (length(btrim(coalesce(u.encrypted_password, ''))) > 0) AS has_pwd,
    EXISTS (
      SELECT 1 FROM auth.identities i
      WHERE i.user_id = u.id AND i.provider = 'google'
    ) AS has_google_provider
  INTO v_rec
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE lower(p.username) = v_handle
  LIMIT 1;

  IF NOT FOUND OR v_rec.account_email IS NULL OR v_rec.account_email = '' THEN
    RETURN jsonb_build_object(
      'found', false,
      'identifier_type', 'username',
      'username', v_handle,
      'masked_email', NULL,
      'resolved_email', NULL,
      'has_password', false,
      'has_google', false
    );
  END IF;

  v_email := v_rec.account_email;
  v_has_password := coalesce(v_rec.has_pwd, false);
  v_has_google := coalesce(v_rec.has_google_provider, false);

  RETURN jsonb_build_object(
    'found', true,
    'identifier_type', 'username',
    'username', v_rec.username,
    'masked_email', public.mask_email_address(v_email),
    'resolved_email', v_email,
    'has_password', v_has_password,
    'has_google', v_has_google
  );
END;
$$;

-- 9. Tighten Function Execution Grants
REVOKE ALL ON FUNCTION public.generate_unique_username(text, text, text, uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.get_blocked_users(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_blocked_users(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.search_profiles_trgm(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_profiles_trgm(text, integer) TO authenticated;

REVOKE ALL ON FUNCTION public.check_username_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.resolve_login_identifier(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_login_identifier(text) TO anon, authenticated;
