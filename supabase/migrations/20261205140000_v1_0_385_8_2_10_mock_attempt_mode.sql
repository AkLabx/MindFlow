-- v1.0.385.8.2.10: Admin & Student Mock Test Attempt Mode (Mock vs Instant Answer vs Both)
-- Additive schema expansion + competitive leaderboard isolation (`attempt_mode = 'mock'`).

-- 1. Add attempt_mode policy column to public.mock_tests (existing tests default to 'mock_only')
ALTER TABLE public.mock_tests
  ADD COLUMN IF NOT EXISTS attempt_mode text NOT NULL DEFAULT 'mock_only';

ALTER TABLE public.mock_tests
  DROP CONSTRAINT IF EXISTS mock_tests_attempt_mode_check;

ALTER TABLE public.mock_tests
  ADD CONSTRAINT mock_tests_attempt_mode_check
  CHECK (attempt_mode IN ('mock_only', 'instant_only', 'both'));

-- 2. Add attempt_mode tracking column to public.mock_test_attempts (existing attempts default to 'mock')
ALTER TABLE public.mock_test_attempts
  ADD COLUMN IF NOT EXISTS attempt_mode text NOT NULL DEFAULT 'mock';

ALTER TABLE public.mock_test_attempts
  DROP CONSTRAINT IF EXISTS mock_test_attempts_attempt_mode_check;

ALTER TABLE public.mock_test_attempts
  ADD CONSTRAINT mock_test_attempts_attempt_mode_check
  CHECK (attempt_mode IN ('mock', 'instant'));

-- Partial covering index for competitive leaderboard lookups (excludes 'instant' attempts)
CREATE INDEX IF NOT EXISTS idx_mock_test_attempts_leaderboard_mock_mode
  ON public.mock_test_attempts (test_id, user_id, score DESC, time_taken_seconds ASC)
  WHERE status = 'completed' AND attempt_mode = 'mock' AND user_id IS NOT NULL;

-- 3. Integrity guard: validate attempt_mode against parent mock_tests policy on insert and lock mode on update
CREATE OR REPLACE FUNCTION public.enforce_mock_test_attempt_mode()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_allowed_mode text;
  v_is_admin boolean := COALESCE((SELECT public.is_admin()), false);
BEGIN
  IF NEW.attempt_mode IS NULL OR NEW.attempt_mode NOT IN ('mock', 'instant') THEN
    RAISE EXCEPTION 'Invalid mock test attempt_mode: %', NEW.attempt_mode;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.attempt_mode IS DISTINCT FROM OLD.attempt_mode AND NOT v_is_admin THEN
      RAISE EXCEPTION 'Attempt mode cannot be changed once an attempt has started';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.test_id IS NOT NULL THEN
    SELECT COALESCE(t.attempt_mode, 'mock_only')
      INTO v_allowed_mode
    FROM public.mock_tests t
    WHERE t.id = NEW.test_id;

    IF v_allowed_mode = 'mock_only' AND NEW.attempt_mode <> 'mock' THEN
      RAISE EXCEPTION 'This test only permits standard Mock Test Mode attempts';
    END IF;

    IF v_allowed_mode = 'instant_only' AND NEW.attempt_mode <> 'instant' THEN
      RAISE EXCEPTION 'This test only permits Instant Answer Mode attempts';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_enforce_mock_test_attempt_mode ON public.mock_test_attempts;
CREATE TRIGGER trg_enforce_mock_test_attempt_mode
  BEFORE INSERT OR UPDATE OF attempt_mode, test_id ON public.mock_test_attempts
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_mock_test_attempt_mode();

REVOKE ALL ON FUNCTION public.enforce_mock_test_attempt_mode() FROM PUBLIC, anon, authenticated;

-- 4. Update public.get_test_leaderboard so Instant Answer Mode attempts never skew competitive leaderboards
CREATE OR REPLACE FUNCTION public.get_test_leaderboard(p_test_id uuid, p_limit integer DEFAULT 50)
RETURNS TABLE(
  rank bigint,
  user_id uuid,
  display_name text,
  avatar_url text,
  score numeric,
  accuracy numeric,
  time_taken_seconds integer,
  completed_at timestamp with time zone,
  is_current_user boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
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
      AND COALESCE(uta.attempt_mode, 'mock') = 'mock'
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

REVOKE ALL ON FUNCTION public.get_test_leaderboard(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_test_leaderboard(uuid, integer) TO authenticated;
