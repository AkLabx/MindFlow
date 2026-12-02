-- ============================================================================
-- Migration: v1.0.385.8.2.6 — Mock Test Question Stats, Question Reports & Solution Helpfulness
-- Strictly additive (zero DROP statements): columns, tables, indexes, RLS, and RPCs
-- ============================================================================

-- 1. Additive per-question timing column on mock_test_attempts (keeps answers JSONB clean per DEC-0021/DEC-0035)
ALTER TABLE public.mock_test_attempts
  ADD COLUMN IF NOT EXISTS question_times jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'mock_test_attempts_question_times_object_check'
      AND conrelid = 'public.mock_test_attempts'::regclass
  ) THEN
    ALTER TABLE public.mock_test_attempts
      ADD CONSTRAINT mock_test_attempts_question_times_object_check
      CHECK (question_times IS NULL OR jsonb_typeof(question_times) = 'object');
  END IF;
END
$$;

COMMENT ON COLUMN public.mock_test_attempts.question_times IS
  'Per-question elapsed seconds map ({ question_uuid: seconds }) persisted on completion for cross-device solution pace analytics and anonymized avg_time_seconds aggregation.';

-- 2. Owner-scoped Solution Helpfulness Feedback table ("Was this solution helpful?")
CREATE TABLE IF NOT EXISTS public.question_solution_feedback (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  is_helpful boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, question_id)
);

COMMENT ON TABLE public.question_solution_feedback IS
  'Deduplicated per-user helpfulness votes (Like/Dislike) on question solutions across Mock Tests and Custom Quizzes.';

CREATE INDEX IF NOT EXISTS idx_question_solution_feedback_question_id
  ON public.question_solution_feedback (question_id);

ALTER TABLE public.question_solution_feedback ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.question_solution_feedback FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.question_solution_feedback TO authenticated;
GRANT ALL ON public.question_solution_feedback TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'question_solution_feedback'
      AND policyname = 'Users manage own question solution feedback'
  ) THEN
    CREATE POLICY "Users manage own question solution feedback"
      ON public.question_solution_feedback
      FOR ALL
      TO authenticated
      USING ((SELECT auth.uid()) = user_id)
      WITH CHECK ((SELECT auth.uid()) = user_id);
  END IF;
END
$$;

-- 3. Dedicated Academic & UI Question Issue Reports table (with real FKs & owner/admin RLS)
CREATE TABLE IF NOT EXISTS public.question_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  test_id uuid REFERENCES public.mock_tests(id) ON DELETE SET NULL,
  attempt_id uuid REFERENCES public.mock_test_attempts(id) ON DELETE SET NULL,
  question_number integer,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 2 AND 120),
  custom_note text CHECK (custom_note IS NULL OR char_length(custom_note) <= 500),
  question_snippet text,
  subject text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'being_reviewed', 'resolved', 'ignored')),
  admin_conclusion text CHECK (admin_conclusion IS NULL OR char_length(admin_conclusion) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.question_reports IS
  'Student-submitted academic and rendering issue reports for Mock Test & Quiz questions with rate-limited RPC ingestion.';

CREATE INDEX IF NOT EXISTS idx_question_reports_question_id
  ON public.question_reports (question_id, status);

CREATE INDEX IF NOT EXISTS idx_question_reports_reporter_id
  ON public.question_reports (reporter_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_question_reports_test_id
  ON public.question_reports (test_id)
  WHERE test_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_question_reports_attempt_id
  ON public.question_reports (attempt_id)
  WHERE attempt_id IS NOT NULL;

ALTER TABLE public.question_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.question_reports FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.question_reports TO authenticated;
GRANT ALL ON public.question_reports TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'question_reports'
      AND policyname = 'Users view own or admin question reports'
  ) THEN
    CREATE POLICY "Users view own or admin question reports"
      ON public.question_reports
      FOR SELECT
      TO authenticated
      USING ((SELECT auth.uid()) = reporter_id OR (SELECT public.is_admin()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'question_reports'
      AND policyname = 'Users insert own question reports'
  ) THEN
    CREATE POLICY "Users insert own question reports"
      ON public.question_reports
      FOR INSERT
      TO authenticated
      WITH CHECK ((SELECT auth.uid()) = reporter_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'question_reports'
      AND policyname = 'Admins update question reports'
  ) THEN
    CREATE POLICY "Admins update question reports"
      ON public.question_reports
      FOR UPDATE
      TO authenticated
      USING ((SELECT public.is_admin()))
      WITH CHECK ((SELECT public.is_admin()));
  END IF;
END
$$;

-- 4. Privacy-Safe Aggregated Peer Question Stats RPC (Zero PII, Zero raw answers JSONB exposed)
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
SET search_path = public, pg_temp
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
GRANT EXECUTE ON FUNCTION public.get_mock_test_question_stats(uuid) TO authenticated, service_role;

-- 5. Server-Validated, Rate-Limited & Deduplicated Question Issue Report RPC
CREATE OR REPLACE FUNCTION public.submit_question_report(
  p_question_id uuid,
  p_reason text,
  p_custom_note text DEFAULT NULL,
  p_test_id uuid DEFAULT NULL,
  p_attempt_id uuid DEFAULT NULL,
  p_question_number integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_caller_id uuid := (SELECT auth.uid());
  v_clean_reason text;
  v_clean_note text;
  v_recent_count integer := 0;
  v_existing_id uuid;
  v_new_id uuid;
  v_q_record record;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to report a question';
  END IF;

  IF p_question_id IS NULL THEN
    RAISE EXCEPTION 'Question identifier is required';
  END IF;

  v_clean_reason := btrim(regexp_replace(COALESCE(p_reason, ''), '[[:cntrl:]]', ' ', 'g'));
  IF char_length(v_clean_reason) < 2 OR char_length(v_clean_reason) > 120 THEN
    RAISE EXCEPTION 'Please select a valid issue category';
  END IF;

  v_clean_note := NULLIF(
    btrim(regexp_replace(COALESCE(p_custom_note, ''), '[[:cntrl:]]', ' ', 'g')),
    ''
  );
  IF v_clean_note IS NOT NULL AND char_length(v_clean_note) > 500 THEN
    v_clean_note := left(v_clean_note, 500);
  END IF;

  SELECT
    q.id,
    left(btrim(regexp_replace(COALESCE(q.question, ''), '<[^>]+>', ' ', 'g')), 180) AS snippet,
    COALESCE(q.subject, 'General') AS subject
  INTO v_q_record
  FROM public.questions q
  WHERE q.id = p_question_id;

  IF v_q_record.id IS NULL THEN
    RAISE EXCEPTION 'Question not found';
  END IF;

  -- Deduplicate active open report by the same student on the same question + reason
  SELECT qr.id
  INTO v_existing_id
  FROM public.question_reports qr
  WHERE qr.reporter_id = v_caller_id
    AND qr.question_id = p_question_id
    AND lower(qr.reason) = lower(v_clean_reason)
    AND qr.status IN ('pending', 'being_reviewed')
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    IF v_clean_note IS NOT NULL THEN
      UPDATE public.question_reports
      SET custom_note = v_clean_note,
          updated_at = now()
      WHERE id = v_existing_id;
    END IF;
    RETURN jsonb_build_object(
      'id', v_existing_id,
      'deduplicated', true,
      'status', 'pending'
    );
  END IF;

  -- Rate limit: max 15 question reports per 10 minutes per user
  SELECT COUNT(*)::integer
  INTO v_recent_count
  FROM public.question_reports qr
  WHERE qr.reporter_id = v_caller_id
    AND qr.created_at >= (now() - interval '10 minutes');

  IF v_recent_count >= 15 THEN
    RAISE EXCEPTION 'Too many reports submitted recently. Please wait a few minutes.';
  END IF;

  INSERT INTO public.question_reports (
    question_id,
    reporter_id,
    test_id,
    attempt_id,
    question_number,
    reason,
    custom_note,
    question_snippet,
    subject
  )
  VALUES (
    p_question_id,
    v_caller_id,
    p_test_id,
    p_attempt_id,
    p_question_number,
    v_clean_reason,
    v_clean_note,
    v_q_record.snippet,
    v_q_record.subject
  )
  RETURNING id INTO v_new_id;

  RETURN jsonb_build_object(
    'id', v_new_id,
    'deduplicated', false,
    'status', 'pending'
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_question_report(uuid, text, text, uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_question_report(uuid, text, text, uuid, uuid, integer) TO authenticated, service_role;
