-- ============================================================================
-- MindFlow v1.0.385.8.1 (Gen 2 Step 5I)
-- Synthetic Placeholder Email Guards, Email-Change Profile Sync,
-- Prefix-Aware search_profiles_trgm, Chat RLS auth_rls_initplan & FK Indexes
-- ============================================================================

-- 1. Helper: Detect internal bounce-free synthetic placeholder emails
CREATE OR REPLACE FUNCTION public.is_synthetic_placeholder_email(p_email text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT lower(btrim(coalesce(p_email, ''))) LIKE '%@noemail.mindflow.internal';
$$;

-- 2. Update resolve_login_identifier() to surface has_real_email & suppress masked_email for synthetic placeholders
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
  v_has_real_email boolean := true;
BEGIN
  IF v_trimmed = '' THEN
    RETURN jsonb_build_object(
      'found', false,
      'identifier_type', 'username',
      'username', NULL,
      'masked_email', NULL,
      'resolved_email', NULL,
      'has_password', false,
      'has_google', false,
      'has_real_email', false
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
      'has_google', false,
      'has_real_email', NOT public.is_synthetic_placeholder_email(v_trimmed)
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
      'has_google', false,
      'has_real_email', false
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
      'has_google', false,
      'has_real_email', false
    );
  END IF;

  v_email := v_rec.account_email;
  v_has_password := coalesce(v_rec.has_pwd, false);
  v_has_google := coalesce(v_rec.has_google_provider, false);
  v_has_real_email := NOT public.is_synthetic_placeholder_email(v_email);

  RETURN jsonb_build_object(
    'found', true,
    'identifier_type', 'username',
    'username', v_rec.username,
    'masked_email', CASE WHEN v_has_real_email THEN public.mask_email_address(v_email) ELSE NULL END,
    'resolved_email', v_email,
    'has_password', v_has_password,
    'has_google', v_has_google,
    'has_real_email', v_has_real_email
  );
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_login_identifier(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_login_identifier(text) TO anon, authenticated;

-- 3. Update sync_user_profile() to sync NEW.email on auth.users email_change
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
    email = COALESCE(NULLIF(BTRIM(NEW.email), ''), public.profiles.email),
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

-- 4. Update search_profiles_trgm() to strip leading '@' and include prefix ILIKE matching
CREATE OR REPLACE FUNCTION public.search_profiles_trgm(search_query text, limit_num integer DEFAULT 20)
RETURNS TABLE(id uuid, full_name text, username text, avatar_url text, similarity real)
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  WITH cleaned AS (
    SELECT btrim(regexp_replace(btrim(coalesce(search_query, '')), '^@+', '')) AS q
  )
  SELECT
    p.id,
    p.full_name,
    p.username,
    p.avatar_url,
    GREATEST(
      similarity(COALESCE(p.full_name, ''), c.q),
      similarity(COALESCE(p.username, ''), c.q),
      CASE
        WHEN lower(p.username) = lower(c.q) THEN 1.0::real
        WHEN p.username ILIKE (c.q || '%') THEN 0.85::real
        WHEN p.full_name ILIKE (c.q || '%') THEN 0.75::real
        ELSE 0.0::real
      END
    ) AS similarity
  FROM public.public_profiles p
  CROSS JOIN cleaned c
  WHERE c.q <> ''
    AND (
      p.full_name % c.q
      OR p.username % c.q
      OR p.username ILIKE (c.q || '%')
      OR p.full_name ILIKE (c.q || '%')
    )
  ORDER BY similarity DESC, p.username ASC
  LIMIT LEAST(GREATEST(COALESCE(limit_num, 20), 1), 50);
$function$;

REVOKE ALL ON FUNCTION public.search_profiles_trgm(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_profiles_trgm(text, integer) TO authenticated;

-- 5. Resolve chat_message_reactions & chat_room_messages auth_rls_initplan warnings
DROP POLICY IF EXISTS "Users can add their reactions" ON public.chat_message_reactions;
CREATE POLICY "Users can add their reactions"
  ON public.chat_message_reactions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.chat_room_messages m
      JOIN public.chat_participants p ON m.room_id = p.room_id
      WHERE m.id = chat_message_reactions.message_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can delete their reactions" ON public.chat_message_reactions;
CREATE POLICY "Users can delete their reactions"
  ON public.chat_message_reactions
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can view reactions in their rooms" ON public.chat_message_reactions;
CREATE POLICY "Users can view reactions in their rooms"
  ON public.chat_message_reactions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.chat_room_messages m
      JOIN public.chat_participants p ON m.room_id = p.room_id
      WHERE m.id = chat_message_reactions.message_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can update their own messages" ON public.chat_room_messages;
CREATE POLICY "Users can update their own messages"
  ON public.chat_room_messages
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = sender_id)
  WITH CHECK ((SELECT auth.uid()) = sender_id);

-- 6. Cover unindexed foreign keys on chat tables & drop redundant profiles_full_name_trgm_idx
CREATE INDEX IF NOT EXISTS idx_chat_message_reactions_user_id
  ON public.chat_message_reactions (user_id);

CREATE INDEX IF NOT EXISTS idx_chat_room_messages_reply_to_id
  ON public.chat_room_messages (reply_to_id);

DROP INDEX IF EXISTS public.profiles_full_name_trgm_idx;
