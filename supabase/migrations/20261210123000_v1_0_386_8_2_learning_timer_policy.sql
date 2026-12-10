-- MindFlow v1.0.386.8.2: Admin-Controlled Learning Mode Timer Policy ('untimed' vs fixed 'per_question')

-- 1. Learning Mode Timer Policy columns & constraints on public.mock_tests
ALTER TABLE public.mock_tests
  ADD COLUMN IF NOT EXISTS learning_timer_mode text NOT NULL DEFAULT 'untimed',
  ADD COLUMN IF NOT EXISTS learning_question_time_seconds integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'mock_tests_learning_timer_mode_check'
      AND conrelid = 'public.mock_tests'::regclass
  ) THEN
    ALTER TABLE public.mock_tests
      ADD CONSTRAINT mock_tests_learning_timer_mode_check
      CHECK (learning_timer_mode IN ('untimed', 'per_question'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'mock_tests_learning_timer_consistency_check'
      AND conrelid = 'public.mock_tests'::regclass
  ) THEN
    ALTER TABLE public.mock_tests
      ADD CONSTRAINT mock_tests_learning_timer_consistency_check
      CHECK (
        (learning_timer_mode = 'untimed' AND learning_question_time_seconds IS NULL)
        OR
        (learning_timer_mode = 'per_question' AND learning_question_time_seconds BETWEEN 15 AND 1800)
      );
  END IF;
END $$;

COMMENT ON COLUMN public.mock_tests.learning_timer_mode IS
  'Admin-configured Learning Mode timer policy: untimed (no per-question or overall timer) or per_question (fixed countdown per question).';
COMMENT ON COLUMN public.mock_tests.learning_question_time_seconds IS
  'Fixed seconds per question in Learning Mode when learning_timer_mode = per_question (15..1800 seconds). NULL when untimed.';

-- 2. Series-level default Learning Mode Timer Policy on public.mock_series
ALTER TABLE public.mock_series
  ADD COLUMN IF NOT EXISTS default_learning_timer_mode text NOT NULL DEFAULT 'untimed',
  ADD COLUMN IF NOT EXISTS default_learning_question_time_seconds integer;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'mock_series_default_learning_timer_mode_check'
      AND conrelid = 'public.mock_series'::regclass
  ) THEN
    ALTER TABLE public.mock_series
      ADD CONSTRAINT mock_series_default_learning_timer_mode_check
      CHECK (default_learning_timer_mode IN ('untimed', 'per_question'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'mock_series_default_learning_timer_consistency_check'
      AND conrelid = 'public.mock_series'::regclass
  ) THEN
    ALTER TABLE public.mock_series
      ADD CONSTRAINT mock_series_default_learning_timer_consistency_check
      CHECK (
        (default_learning_timer_mode = 'untimed' AND default_learning_question_time_seconds IS NULL)
        OR
        (default_learning_timer_mode = 'per_question' AND default_learning_question_time_seconds BETWEEN 15 AND 1800)
      );
  END IF;
END $$;

COMMENT ON COLUMN public.mock_series.default_learning_timer_mode IS
  'Default Learning Mode timer policy inherited by new tests created inside this series (untimed | per_question).';
COMMENT ON COLUMN public.mock_series.default_learning_question_time_seconds IS
  'Default per-question seconds in Learning Mode for tests created in this series when default_learning_timer_mode = per_question.';

-- 3. Extend apply_series_attempt_mode_to_tests without overload ambiguity
DROP FUNCTION IF EXISTS public.apply_series_attempt_mode_to_tests(uuid, text);

CREATE OR REPLACE FUNCTION public.apply_series_attempt_mode_to_tests(
  p_series_id uuid,
  p_attempt_mode text,
  p_learning_timer_mode text DEFAULT NULL,
  p_learning_question_time_seconds integer DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_updated_count integer := 0;
BEGIN
  IF NOT COALESCE((SELECT public.is_admin()), false) THEN
    RAISE EXCEPTION 'Only admins can bulk-update series test attempt modes';
  END IF;

  IF p_series_id IS NULL THEN
    RAISE EXCEPTION 'series_id is required';
  END IF;

  IF p_attempt_mode IS NULL OR p_attempt_mode NOT IN ('mock_only', 'instant_only', 'both') THEN
    RAISE EXCEPTION 'Invalid test attempt_mode: %', p_attempt_mode;
  END IF;

  IF p_learning_timer_mode IS NOT NULL THEN
    IF p_learning_timer_mode NOT IN ('untimed', 'per_question') THEN
      RAISE EXCEPTION 'Invalid learning_timer_mode: %', p_learning_timer_mode;
    END IF;

    IF p_learning_timer_mode = 'untimed' AND p_learning_question_time_seconds IS NOT NULL THEN
      RAISE EXCEPTION 'learning_question_time_seconds must be NULL when learning_timer_mode is untimed';
    END IF;

    IF p_learning_timer_mode = 'per_question' AND (
      p_learning_question_time_seconds IS NULL
      OR p_learning_question_time_seconds < 15
      OR p_learning_question_time_seconds > 1800
    ) THEN
      RAISE EXCEPTION 'learning_question_time_seconds must be between 15 and 1800 seconds for per_question mode';
    END IF;
  END IF;

  UPDATE public.mock_tests
  SET
    attempt_mode = p_attempt_mode,
    duration_minutes = CASE
      WHEN p_attempt_mode IN ('mock_only', 'both') AND COALESCE(duration_minutes, 0) <= 0 THEN 60
      ELSE duration_minutes
    END,
    learning_timer_mode = CASE
      WHEN p_attempt_mode = 'mock_only' THEN 'untimed'
      WHEN p_learning_timer_mode IS NOT NULL THEN p_learning_timer_mode
      ELSE learning_timer_mode
    END,
    learning_question_time_seconds = CASE
      WHEN p_attempt_mode = 'mock_only' OR p_learning_timer_mode = 'untimed' THEN NULL
      WHEN p_learning_timer_mode = 'per_question' THEN p_learning_question_time_seconds
      ELSE learning_question_time_seconds
    END,
    updated_at = now()
  WHERE series_id = p_series_id;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_series_attempt_mode_to_tests(uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_series_attempt_mode_to_tests(uuid, text, text, integer) TO authenticated;
