-- MindFlow v1.0.386.8: Series-level default_attempt_mode + Pure-Mock peer question stats + Mode-aware attempt index

-- 1. Add default_attempt_mode to public.mock_series (instant metadata-only default 'both')
ALTER TABLE public.mock_series
  ADD COLUMN IF NOT EXISTS default_attempt_mode text NOT NULL DEFAULT 'both';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'mock_series_default_attempt_mode_check'
      AND conrelid = 'public.mock_series'::regclass
  ) THEN
    ALTER TABLE public.mock_series
      ADD CONSTRAINT mock_series_default_attempt_mode_check
      CHECK (default_attempt_mode IN ('mock_only', 'instant_only', 'both'));
  END IF;
END $$;

-- 2. Partial covering index for fast per-user, per-test, per-mode attempt lookups
CREATE INDEX IF NOT EXISTS idx_mock_test_attempts_user_test_mode_status
  ON public.mock_test_attempts (user_id, test_id, attempt_mode, status, created_at DESC)
  WHERE user_id IS NOT NULL;

-- 3. Pure-Mock Peer Question Statistics RPC (prevents untimed Learning Mode attempts from skewing peer % & avg time)
CREATE OR REPLACE FUNCTION public.get_mock_test_question_stats(p_test_id uuid)
RETURNS TABLE(
  question_id uuid,
  total_participants integer,
  answered_count integer,
  correct_count integer,
  correct_percentage integer,
  avg_time_seconds integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_caller_id uuid := (SELECT auth.uid());
  v_is_admin boolean := COALESCE((SELECT public.is_admin()), false);
  v_question_ids jsonb;
  v_duration_minutes integer := 60;
  v_question_count integer := 1;
  v_default_avg_secs integer := 36;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to view question statistics';
  END IF;

  IF p_test_id IS NULL THEN
    RETURN;
  END IF;

  SELECT
    t.question_ids,
    COALESCE(t.duration_minutes, 60)
  INTO
    v_question_ids,
    v_duration_minutes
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
    );

  IF v_question_ids IS NULL OR jsonb_typeof(v_question_ids) <> 'array' THEN
    RETURN;
  END IF;

  v_question_count := GREATEST(1, jsonb_array_length(v_question_ids));
  v_default_avg_secs := GREATEST(15, LEAST(300, ROUND((v_duration_minutes * 60.0) / v_question_count)::integer));

  RETURN QUERY
  WITH requested_ids AS (
    SELECT DISTINCT trim(both FROM elem.val) AS raw_id
    FROM jsonb_array_elements_text(v_question_ids) AS elem(val)
    WHERE trim(both FROM elem.val) <> ''
  ),
  test_questions AS (
    SELECT DISTINCT ON (q.id)
      q.id AS q_id,
      btrim(COALESCE(q.correct, '')) AS correct_answer
    FROM public.questions q
    INNER JOIN requested_ids r
      ON q.id::text = r.raw_id OR q.v1_id = r.raw_id
    WHERE q.deleted_at IS NULL
  ),
  best_user_attempts AS (
    SELECT DISTINCT ON (uta.user_id)
      uta.user_id,
      CASE
        WHEN uta.answers IS NOT NULL AND jsonb_typeof(uta.answers) = 'object' THEN uta.answers
        ELSE '{}'::jsonb
      END AS answers,
      CASE
        WHEN uta.question_times IS NOT NULL AND jsonb_typeof(uta.question_times) = 'object' THEN uta.question_times
        ELSE NULL
      END AS question_times,
      uta.time_taken_seconds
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
  ),
  cohort_summary AS (
    SELECT
      COUNT(*)::integer AS participant_total,
      ROUND(AVG(NULLIF(bua.time_taken_seconds, 0))::numeric / v_question_count)::integer AS fallback_pace_secs
    FROM best_user_attempts bua
  )
  SELECT
    tq.q_id AS question_id,
    COALESCE(cs.participant_total, 0) AS total_participants,
    COUNT(bua.user_id) FILTER (
      WHERE NULLIF(btrim(COALESCE(bua.answers ->> tq.q_id::text, '')), '') IS NOT NULL
    )::integer AS answered_count,
    COUNT(bua.user_id) FILTER (
      WHERE btrim(COALESCE(bua.answers ->> tq.q_id::text, '')) = tq.correct_answer
        AND tq.correct_answer <> ''
    )::integer AS correct_count,
    CASE
      WHEN COALESCE(cs.participant_total, 0) > 0 THEN
        ROUND(
          (
            COUNT(bua.user_id) FILTER (
              WHERE btrim(COALESCE(bua.answers ->> tq.q_id::text, '')) = tq.correct_answer
                AND tq.correct_answer <> ''
            )::numeric
            / cs.participant_total::numeric
          ) * 100.0
        )::integer
      ELSE 0
    END AS correct_percentage,
    COALESCE(
      ROUND(
        AVG(
          CASE
            WHEN bua.question_times IS NOT NULL
              AND (bua.question_times ->> tq.q_id::text) ~ '^\d+(\.\d+)?$'
              AND ((bua.question_times ->> tq.q_id::text)::numeric BETWEEN 1 AND 7200)
            THEN (bua.question_times ->> tq.q_id::text)::numeric
            ELSE NULL
          END
        )
      )::integer,
      GREATEST(10, LEAST(300, COALESCE(cs.fallback_pace_secs, v_default_avg_secs)))
    ) AS avg_time_seconds
  FROM test_questions tq
  CROSS JOIN cohort_summary cs
  LEFT JOIN best_user_attempts bua ON true
  GROUP BY tq.q_id, cs.participant_total, cs.fallback_pace_secs;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_mock_test_question_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mock_test_question_stats(uuid) TO authenticated;

-- 4. Atomic SECURITY INVOKER helper for applying a Series' mode policy across its existing tests
CREATE OR REPLACE FUNCTION public.apply_series_attempt_mode_to_tests(
  p_series_id uuid,
  p_attempt_mode text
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

  UPDATE public.mock_tests
  SET
    attempt_mode = p_attempt_mode,
    duration_minutes = CASE
      WHEN p_attempt_mode IN ('mock_only', 'both') AND COALESCE(duration_minutes, 0) <= 0 THEN 60
      ELSE duration_minutes
    END,
    updated_at = now()
  WHERE series_id = p_series_id;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_series_attempt_mode_to_tests(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_series_attempt_mode_to_tests(uuid, text) TO authenticated;
