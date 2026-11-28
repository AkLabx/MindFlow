-- v1.0.385.8: Public Profiles Security Split & Consolidated Private Profiles RLS
-- 1. Create public.public_profiles containing strictly public-safe display & presence columns.
-- 2. Auto-sync from public.profiles via SECURITY DEFINER trigger (covering inserts, updates, and Presence last_seen writes).
-- 3. Restrict public.profiles SELECT RLS strictly to owner OR public.is_admin().
-- 4. Update public.search_profiles_trgm and public.get_test_leaderboard to read from public.public_profiles.

CREATE TABLE IF NOT EXISTS public.public_profiles (
  id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  username text NOT NULL,
  full_name text,
  avatar_url text,
  last_seen timestamptz
);

COMMENT ON TABLE public.public_profiles IS
  'Public-safe projection of user profiles (id, username, full_name, avatar_url, last_seen) synced from public.profiles.';

CREATE UNIQUE INDEX IF NOT EXISTS public_profiles_username_lower_unique_idx
  ON public.public_profiles (lower(username));

CREATE INDEX IF NOT EXISTS public_profiles_username_trgm_idx
  ON public.public_profiles USING gin (username gin_trgm_ops);

CREATE INDEX IF NOT EXISTS public_profiles_full_name_trgm_idx
  ON public.public_profiles USING gin (full_name gin_trgm_ops);

-- Backfill existing rows idempotently
INSERT INTO public.public_profiles (id, username, full_name, avatar_url, last_seen)
SELECT
  p.id,
  p.username,
  p.full_name,
  p.avatar_url,
  p.last_seen
FROM public.profiles p
ON CONFLICT (id) DO UPDATE SET
  username = EXCLUDED.username,
  full_name = EXCLUDED.full_name,
  avatar_url = EXCLUDED.avatar_url,
  last_seen = EXCLUDED.last_seen;

-- Sync trigger from public.profiles -> public.public_profiles
CREATE OR REPLACE FUNCTION public.sync_public_profile_from_profiles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.public_profiles WHERE id = OLD.id;
    RETURN OLD;
  END IF;

  INSERT INTO public.public_profiles (id, username, full_name, avatar_url, last_seen)
  VALUES (NEW.id, NEW.username, NEW.full_name, NEW.avatar_url, NEW.last_seen)
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    full_name = EXCLUDED.full_name,
    avatar_url = EXCLUDED.avatar_url,
    last_seen = EXCLUDED.last_seen;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.sync_public_profile_from_profiles() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_profiles_sync_public_profile ON public.profiles;
CREATE TRIGGER trg_profiles_sync_public_profile
  AFTER INSERT OR UPDATE OF username, full_name, avatar_url, last_seen OR DELETE
  ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_public_profile_from_profiles();

-- RLS & privileges on public.public_profiles (strictly read-only for authenticated)
ALTER TABLE public.public_profiles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.public_profiles TO authenticated;

DROP POLICY IF EXISTS "Public profiles are viewable by non-blocked users" ON public.public_profiles;
CREATE POLICY "Public profiles are viewable by non-blocked users"
  ON public.public_profiles
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = id
    OR (SELECT public.is_admin())
    OR NOT (id IN (SELECT public.get_blocked_users((SELECT auth.uid()))))
  );

-- Tighten public.profiles SELECT RLS strictly to self or admin (consolidated single SELECT policy)
DROP POLICY IF EXISTS "Public profiles are viewable by non-blocked users" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile." ON public.profiles;
DROP POLICY IF EXISTS "Users and admins can view own profile." ON public.profiles;

CREATE POLICY "Users and admins can view own profile."
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    (SELECT auth.uid()) = id
    OR (SELECT public.is_admin())
  );

-- Update search_profiles_trgm to query public.public_profiles
CREATE OR REPLACE FUNCTION public.search_profiles_trgm(search_query text, limit_num integer DEFAULT 20)
RETURNS TABLE(id uuid, full_name text, username text, avatar_url text, similarity real)
LANGUAGE sql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT
    p.id,
    p.full_name,
    p.username,
    p.avatar_url,
    GREATEST(
      similarity(COALESCE(p.full_name, ''), search_query),
      similarity(COALESCE(p.username, ''), search_query)
    ) AS similarity
  FROM public.public_profiles p
  WHERE (p.full_name % search_query OR p.username % search_query)
  ORDER BY similarity DESC
  LIMIT LEAST(GREATEST(COALESCE(limit_num, 20), 1), 50);
$function$;

-- Update get_test_leaderboard to join public.public_profiles
CREATE OR REPLACE FUNCTION public.get_test_leaderboard(p_test_id uuid, p_limit integer DEFAULT 50)
RETURNS TABLE(rank bigint, user_id uuid, display_name text, avatar_url text, score numeric, accuracy numeric, time_taken_seconds integer, completed_at timestamp with time zone, is_current_user boolean)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller_id uuid := (SELECT auth.uid());
  v_is_admin boolean := COALESCE((SELECT public.is_admin()), false);
  v_safe_limit integer := GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
  v_test_visible boolean := false;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to view leaderboard';
  END IF;

  IF p_test_id IS NULL THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.mock_tests t
    LEFT JOIN public.mock_series ts ON ts.id = t.series_id
    LEFT JOIN public.mock_categories ec ON ec.id = ts.category_id
    WHERE t.id = p_test_id
      AND (
        v_is_admin
        OR (
          t.is_published = true
          AND (t.release_date IS NULL OR t.release_date <= now())
          AND (t.expiry_date IS NULL OR t.expiry_date > now())
          AND ts.is_published = true
          AND ec.is_active = true
        )
      )
  ) INTO v_test_visible;

  IF NOT v_test_visible THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH best_attempts AS (
    SELECT DISTINCT ON (uta.user_id)
      uta.user_id,
      COALESCE(uta.score, 0) AS score,
      COALESCE(uta.accuracy, 0) AS accuracy,
      uta.time_taken_seconds,
      COALESCE(uta.end_time, uta.updated_at, uta.created_at) AS completed_at
    FROM public.mock_test_attempts uta
    WHERE uta.test_id = p_test_id
      AND uta.status = 'completed'
      AND uta.user_id IS NOT NULL
    ORDER BY
      uta.user_id,
      COALESCE(uta.score, 0) DESC,
      uta.time_taken_seconds ASC NULLS LAST,
      COALESCE(uta.end_time, uta.updated_at, uta.created_at) ASC NULLS LAST
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        ba.score DESC,
        ba.time_taken_seconds ASC NULLS LAST,
        ba.completed_at ASC NULLS LAST,
        ba.user_id ASC
    ) AS rank,
    ba.user_id,
    COALESCE(
      NULLIF(btrim(p.full_name), ''),
      NULLIF(btrim(p.username), ''),
      'MindFlow Aspirant'
    ) AS display_name,
    p.avatar_url,
    ba.score,
    ba.accuracy,
    ba.time_taken_seconds,
    ba.completed_at,
    (ba.user_id = v_caller_id) AS is_current_user
  FROM best_attempts ba
  LEFT JOIN public.public_profiles p ON p.id = ba.user_id
  ORDER BY
    ba.score DESC,
    ba.time_taken_seconds ASC NULLS LAST,
    ba.completed_at ASC NULLS LAST,
    ba.user_id ASC
  LIMIT v_safe_limit;
END;
$function$;
