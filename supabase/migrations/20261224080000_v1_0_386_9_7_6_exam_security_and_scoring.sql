-- MindFlow v1.0.386.9.7.6 (Batch C — Exam Security, Server-Side Scoring & Hardened RLS)
-- Implements SEC-01, SEC-02, DB SEC-03 remainder, and ff1a73ce Result<->Leaderboard reconciliation.
-- Zero destructive schema drops; preserves 100% of offline-first flows and DEC-0034/60/63/81/83/89/90/91.

-- ============================================================================
-- 0. Additive columns on public.mock_test_attempts
--    (includes integrity_flagged from unapplied 20261207130000 + opt-in tab_switch_count telemetry)
-- ============================================================================
ALTER TABLE public.mock_test_attempts
  ADD COLUMN IF NOT EXISTS integrity_flagged boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tab_switch_count integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.mock_test_attempts'::regclass
      AND conname = 'mock_test_attempts_tab_switch_count_check'
  ) THEN
    ALTER TABLE public.mock_test_attempts
      ADD CONSTRAINT mock_test_attempts_tab_switch_count_check
      CHECK (tab_switch_count >= 0 AND tab_switch_count <= 10000);
  END IF;
END;
$$;

-- ============================================================================
-- 1. Entitlement Helper: public.has_mock_series_access(p_series_id uuid)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.has_mock_series_access(p_series_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    COALESCE((SELECT public.is_admin()), false)
    OR (
      (SELECT auth.uid()) IS NOT NULL
      AND p_series_id IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.mock_series ms
        WHERE ms.id = p_series_id
          AND (
            (COALESCE(ms.is_premium, false) = false AND COALESCE(ms.price_inr, 0) <= 0)
            OR EXISTS (
              SELECT 1
              FROM public.user_course_entitlements uce
              WHERE uce.user_id = (SELECT auth.uid())
                AND uce.status = 'active'
                AND uce.valid_until > now()
                AND (
                  uce.series_id = ms.id
                  OR EXISTS (
                    SELECT 1
                    FROM public.mock_series_bundle_items bi
                    WHERE bi.bundle_series_id = uce.series_id
                      AND bi.child_series_id = ms.id
                  )
                )
            )
          )
      )
    );
$$;

REVOKE ALL ON FUNCTION public.has_mock_series_access(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_mock_series_access(uuid) TO authenticated;

-- ============================================================================
-- 2. Option A1 Helper: public.get_restricted_question_ids_for_caller()
--    Returns question UUIDs that MUST be blocked from direct student SELECT on
--    public.questions:
--      (a) unpaid paid non-demo published tests
--      (b) future-scheduled upcoming published tests (release_date > now())
--      (c) any test where caller currently has an active in_progress mock attempt
--    Evaluated ONCE per query via InitPlan inside questions SELECT RLS.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_restricted_question_ids_for_caller()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(array_agg(DISTINCT elem.val::uuid), '{}'::uuid[])
  FROM public.mock_tests t
  LEFT JOIN public.mock_series ms ON ms.id = t.series_id
  CROSS JOIN LATERAL jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(t.question_ids) = 'array' THEN t.question_ids
      ELSE '[]'::jsonb
    END
  ) AS elem(val)
  WHERE (SELECT auth.uid()) IS NOT NULL
    AND elem.val ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      -- (a) Paid non-demo test without active direct/bundle entitlement
      (
        t.is_published = true
        AND COALESCE(t.is_free_demo, false) = false
        AND (COALESCE(ms.is_premium, false) = true OR COALESCE(ms.price_inr, 0) > 0)
        AND NOT COALESCE(public.has_mock_series_access(t.series_id), false)
      )
      -- (b) Future-scheduled upcoming test (blocks pre-release answer-key leaks)
      OR (
        t.is_published = true
        AND t.release_date IS NOT NULL
        AND t.release_date > now()
      )
      -- (c) Test where caller currently has an active in_progress Mock attempt
      OR EXISTS (
        SELECT 1
        FROM public.mock_test_attempts a
        WHERE a.user_id = (SELECT auth.uid())
          AND a.test_id = t.id
          AND a.status = 'in_progress'
          AND COALESCE(a.attempt_mode, 'mock') = 'mock'
      )
    );
$$;

REVOKE ALL ON FUNCTION public.get_restricted_question_ids_for_caller() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_restricted_question_ids_for_caller() TO authenticated;

-- ============================================================================
-- 3. Internal Helper: Extract ordered active question UUIDs (honoring sections + language track)
-- ============================================================================
CREATE OR REPLACE FUNCTION public._resolve_mock_test_ordered_question_ids(
  p_question_ids jsonb,
  p_sections jsonb,
  p_selected_language_track text DEFAULT NULL
)
RETURNS uuid[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result uuid[] := '{}'::uuid[];
  v_seen text[] := '{}'::text[];
  v_sec jsonb;
  v_elem text;
  v_track jsonb;
  v_chosen_track_qids jsonb := NULL;
  v_track_id text := NULLIF(lower(btrim(COALESCE(p_selected_language_track, ''))), '');
  v_default_track_id text;
  v_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
BEGIN
  IF p_sections IS NOT NULL AND jsonb_typeof(p_sections) = 'array' AND jsonb_array_length(p_sections) > 0 THEN
    FOR v_sec IN SELECT elem FROM jsonb_array_elements(p_sections) AS elem
    LOOP
      IF jsonb_typeof(v_sec -> 'questionIds') = 'array' THEN
        FOR v_elem IN SELECT val FROM jsonb_array_elements_text(v_sec -> 'questionIds') AS val
        LOOP
          v_elem := btrim(COALESCE(v_elem, ''));
          IF v_elem ~ v_uuid_re AND NOT (lower(v_elem) = ANY(v_seen)) THEN
            v_seen := array_append(v_seen, lower(v_elem));
            v_result := array_append(v_result, v_elem::uuid);
          END IF;
        END LOOP;
      END IF;

      -- Optional languageTracks support inside a section (matches testBlueprint.ts)
      IF v_sec ? 'languageTracks'
         AND jsonb_typeof(v_sec -> 'languageTracks') = 'object'
         AND jsonb_typeof((v_sec -> 'languageTracks') -> 'tracks') = 'array'
         AND jsonb_array_length((v_sec -> 'languageTracks') -> 'tracks') > 0 THEN
        v_default_track_id := NULLIF(lower(btrim(COALESCE((v_sec -> 'languageTracks') ->> 'defaultTrackId', ''))), '');
        v_chosen_track_qids := NULL;

        IF v_track_id IS NOT NULL THEN
          FOR v_track IN SELECT t_el FROM jsonb_array_elements((v_sec -> 'languageTracks') -> 'tracks') AS t_el
          LOOP
            IF lower(btrim(COALESCE(v_track ->> 'id', ''))) = v_track_id THEN
              v_chosen_track_qids := v_track -> 'questionIds';
              EXIT;
            END IF;
          END LOOP;
        END IF;

        IF v_chosen_track_qids IS NULL AND v_default_track_id IS NOT NULL THEN
          FOR v_track IN SELECT t_el FROM jsonb_array_elements((v_sec -> 'languageTracks') -> 'tracks') AS t_el
          LOOP
            IF lower(btrim(COALESCE(v_track ->> 'id', ''))) = v_default_track_id THEN
              v_chosen_track_qids := v_track -> 'questionIds';
              EXIT;
            END IF;
          END LOOP;
        END IF;

        IF v_chosen_track_qids IS NULL THEN
          v_chosen_track_qids := (((v_sec -> 'languageTracks') -> 'tracks') -> 0) -> 'questionIds';
        END IF;

        IF v_chosen_track_qids IS NOT NULL AND jsonb_typeof(v_chosen_track_qids) = 'array' THEN
          FOR v_elem IN SELECT val FROM jsonb_array_elements_text(v_chosen_track_qids) AS val
          LOOP
            v_elem := btrim(COALESCE(v_elem, ''));
            IF v_elem ~ v_uuid_re AND NOT (lower(v_elem) = ANY(v_seen)) THEN
              v_seen := array_append(v_seen, lower(v_elem));
              v_result := array_append(v_result, v_elem::uuid);
            END IF;
          END LOOP;
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- Fallback / append remaining IDs from test.question_ids when sections are empty
  IF array_length(v_result, 1) IS NULL AND p_question_ids IS NOT NULL AND jsonb_typeof(p_question_ids) = 'array' THEN
    FOR v_elem IN SELECT val FROM jsonb_array_elements_text(p_question_ids) AS val
    LOOP
      v_elem := btrim(COALESCE(v_elem, ''));
      IF v_elem ~ v_uuid_re AND NOT (lower(v_elem) = ANY(v_seen)) THEN
        v_seen := array_append(v_seen, lower(v_elem));
        v_result := array_append(v_result, v_elem::uuid);
      END IF;
    END LOOP;
  END IF;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public._resolve_mock_test_ordered_question_ids(jsonb, jsonb, text) FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 4. SEC-01 RPC A: public.get_exam_questions_for_attempt
--    Returns stripped question JSON array (NO correct, explanation*, ask_ai_*, ai_metadata)
--    preserving exact test.question_ids order, checking schedule + entitlement server-side.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_exam_questions_for_attempt(
  p_test_id uuid,
  p_attempt_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := (SELECT auth.uid());
  v_is_admin boolean := COALESCE((SELECT public.is_admin()), false);
  v_test record;
  v_attempt record;
  v_ordered_ids uuid[];
  v_questions jsonb;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to fetch exam questions';
  END IF;

  IF p_test_id IS NULL THEN
    RAISE EXCEPTION 'Test ID is required';
  END IF;

  SELECT
    t.id,
    t.series_id,
    t.is_published,
    t.is_free_demo,
    t.release_date,
    t.expiry_date,
    t.question_ids,
    ms.is_published AS series_published,
    ec.is_active AS category_active
  INTO v_test
  FROM public.mock_tests t
  LEFT JOIN public.mock_series ms ON ms.id = t.series_id
  LEFT JOIN public.mock_categories ec ON ec.id = ms.category_id
  WHERE t.id = p_test_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mock test not found';
  END IF;

  IF NOT v_is_admin THEN
    IF NOT (
      COALESCE(v_test.is_published, false) = true
      AND COALESCE(v_test.series_published, false) = true
      AND COALESCE(v_test.category_active, false) = true
      AND (v_test.release_date IS NULL OR v_test.release_date <= now())
      AND (v_test.expiry_date IS NULL OR v_test.expiry_date > now())
    ) THEN
      RAISE EXCEPTION 'This mock test is not currently available outside its scheduled window';
    END IF;

    IF NOT COALESCE(v_test.is_free_demo, false)
       AND NOT COALESCE(public.has_mock_series_access(v_test.series_id), false) THEN
      RAISE EXCEPTION 'Course purchase required to access this mock test';
    END IF;
  END IF;

  IF p_attempt_id IS NOT NULL THEN
    SELECT a.id, a.user_id, a.test_id
    INTO v_attempt
    FROM public.mock_test_attempts a
    WHERE a.id = p_attempt_id;

    IF FOUND THEN
      IF v_attempt.user_id <> v_caller_id AND NOT v_is_admin THEN
        RAISE EXCEPTION 'Forbidden: attempt belongs to another user';
      END IF;
      IF v_attempt.test_id <> p_test_id THEN
        RAISE EXCEPTION 'Attempt does not match requested mock test';
      END IF;
    END IF;
  END IF;

  SELECT COALESCE(array_agg(elem.val::uuid ORDER BY elem.ord), '{}'::uuid[])
  INTO v_ordered_ids
  FROM jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(v_test.question_ids) = 'array' THEN v_test.question_ids
      ELSE '[]'::jsonb
    END
  ) WITH ORDINALITY AS elem(val, ord)
  WHERE elem.val ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

  IF array_length(v_ordered_ids, 1) IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'v1_id', q.v1_id,
        'paper_part', q.paper_part,
        'paper_question_no', q.paper_question_no,
        'paper_label', q.paper_label,
        'subject', q.subject,
        'topic', q.topic,
        'subTopic', q."subTopic",
        'examName', q."examName",
        'examYear', q."examYear",
        'examDateShift', q."examDateShift",
        'difficulty', q.difficulty,
        'questionType', q."questionType",
        'question', q.question,
        'question_hi', q.question_hi,
        'options', q.options,
        'options_hi', q.options_hi,
        'tags', q.tags,
        'question_image_url', q.question_image_url,
        'question_source', q.question_source
      )
      ORDER BY u.ord
    ),
    '[]'::jsonb
  )
  INTO v_questions
  FROM unnest(v_ordered_ids) WITH ORDINALITY AS u(qid, ord)
  INNER JOIN public.questions q
    ON q.id = u.qid
   AND q.deleted_at IS NULL;

  RETURN v_questions;
END;
$$;

REVOKE ALL ON FUNCTION public.get_exam_questions_for_attempt(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_exam_questions_for_attempt(uuid, uuid) TO authenticated;

-- ============================================================================
-- 5. SEC-01 RPC B: public.get_exam_solutions_for_attempt
--    Returns full question rows WITH correct, explanation, explanation_image_url,
--    ask_ai_explanation ONLY when caller is:
--      - admin / super_admin, OR
--      - owner of a completed attempt, OR
--      - owner of an in_progress instant-mode attempt (test allows instant), OR
--      - calling with NULL attempt_id on an instant_only test.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_exam_solutions_for_attempt(
  p_test_id uuid,
  p_attempt_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := (SELECT auth.uid());
  v_is_admin boolean := COALESCE((SELECT public.is_admin()), false);
  v_test record;
  v_attempt record;
  v_ordered_ids uuid[];
  v_questions jsonb;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to fetch exam solutions';
  END IF;

  IF p_test_id IS NULL THEN
    RAISE EXCEPTION 'Test ID is required';
  END IF;

  SELECT
    t.id,
    t.series_id,
    t.is_published,
    t.is_free_demo,
    t.attempt_mode,
    t.release_date,
    t.expiry_date,
    t.question_ids,
    ms.is_published AS series_published,
    ec.is_active AS category_active
  INTO v_test
  FROM public.mock_tests t
  LEFT JOIN public.mock_series ms ON ms.id = t.series_id
  LEFT JOIN public.mock_categories ec ON ec.id = ms.category_id
  WHERE t.id = p_test_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mock test not found';
  END IF;

  IF NOT v_is_admin THEN
    IF NOT (
      COALESCE(v_test.is_published, false) = true
      AND COALESCE(v_test.series_published, false) = true
      AND COALESCE(v_test.category_active, false) = true
      AND (v_test.release_date IS NULL OR v_test.release_date <= now())
      AND (v_test.expiry_date IS NULL OR v_test.expiry_date > now())
    ) THEN
      RAISE EXCEPTION 'This mock test is not currently available outside its scheduled window';
    END IF;

    IF NOT COALESCE(v_test.is_free_demo, false)
       AND NOT COALESCE(public.has_mock_series_access(v_test.series_id), false) THEN
      RAISE EXCEPTION 'Course purchase required to access exam solutions';
    END IF;

    IF p_attempt_id IS NULL THEN
      IF COALESCE(v_test.attempt_mode, 'mock_only') <> 'instant_only' THEN
        RAISE EXCEPTION 'Solutions are locked until you complete the mock test';
      END IF;
    ELSE
      SELECT a.id, a.user_id, a.test_id, a.status, a.attempt_mode
      INTO v_attempt
      FROM public.mock_test_attempts a
      WHERE a.id = p_attempt_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Attempt not found';
      END IF;

      IF v_attempt.user_id <> v_caller_id THEN
        RAISE EXCEPTION 'Forbidden: attempt belongs to another user';
      END IF;

      IF v_attempt.test_id <> p_test_id THEN
        RAISE EXCEPTION 'Attempt does not match requested mock test';
      END IF;

      IF v_attempt.status = 'completed' THEN
        NULL; -- authorized
      ELSIF v_attempt.status = 'in_progress'
        AND COALESCE(v_attempt.attempt_mode, 'mock') = 'instant'
        AND COALESCE(v_test.attempt_mode, 'mock_only') IN ('instant_only', 'both') THEN
        NULL; -- authorized for Learning / Instant Answer mode
      ELSE
        RAISE EXCEPTION 'Solutions are locked until you submit your mock test';
      END IF;
    END IF;
  END IF;

  SELECT COALESCE(array_agg(elem.val::uuid ORDER BY elem.ord), '{}'::uuid[])
  INTO v_ordered_ids
  FROM jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(v_test.question_ids) = 'array' THEN v_test.question_ids
      ELSE '[]'::jsonb
    END
  ) WITH ORDINALITY AS elem(val, ord)
  WHERE elem.val ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

  IF array_length(v_ordered_ids, 1) IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'v1_id', q.v1_id,
        'paper_part', q.paper_part,
        'paper_question_no', q.paper_question_no,
        'paper_label', q.paper_label,
        'subject', q.subject,
        'topic', q.topic,
        'subTopic', q."subTopic",
        'examName', q."examName",
        'examYear', q."examYear",
        'examDateShift', q."examDateShift",
        'difficulty', q.difficulty,
        'questionType', q."questionType",
        'question', q.question,
        'question_hi', q.question_hi,
        'options', q.options,
        'options_hi', q.options_hi,
        'correct', q.correct,
        'explanation', q.explanation,
        'explanation_image_url', q.explanation_image_url,
        'question_image_url', q.question_image_url,
        'tags', q.tags,
        'question_source', q.question_source,
        'ask_ai_explanation', q.ask_ai_explanation
      )
      ORDER BY u.ord
    ),
    '[]'::jsonb
  )
  INTO v_questions
  FROM unnest(v_ordered_ids) WITH ORDINALITY AS u(qid, ord)
  INNER JOIN public.questions q
    ON q.id = u.qid
   AND q.deleted_at IS NULL;

  RETURN v_questions;
END;
$$;

REVOKE ALL ON FUNCTION public.get_exam_solutions_for_attempt(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_exam_solutions_for_attempt(uuid, uuid) TO authenticated;

-- ============================================================================
-- 6. SEC-02 Server-Side Idempotent Scoring RPC: public.submit_mock_test_attempt
--    Row-locks existing row FOR UPDATE, supports offline-started attempts,
--    scores strictly from live public.questions.correct + blueprint sections,
--    bounds time_taken_seconds server-side, sets integrity_flagged on bots,
--    and persists optional opt-in tab_switch_count telemetry.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.submit_mock_test_attempt(
  p_attempt_id uuid,
  p_answers jsonb DEFAULT '{}'::jsonb,
  p_question_times jsonb DEFAULT '{}'::jsonb,
  p_test_id uuid DEFAULT NULL,
  p_attempt_mode text DEFAULT NULL,
  p_selected_language_track text DEFAULT NULL,
  p_client_elapsed_seconds integer DEFAULT NULL,
  p_started_at timestamptz DEFAULT NULL,
  p_tab_switch_count integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id uuid := (SELECT auth.uid());
  v_is_admin boolean := COALESCE((SELECT public.is_admin()), false);
  v_attempt record;
  v_attempt_found boolean := false;
  v_test record;
  v_effective_test_id uuid;
  v_effective_mode text;
  v_effective_track text;
  v_start_time timestamptz;
  v_now timestamptz := now();
  v_max_duration_secs integer;
  v_wall_elapsed integer;
  v_time_taken_secs integer;
  v_clean_answers jsonb := '{}'::jsonb;
  v_clean_times jsonb := '{}'::jsonb;
  v_active_qids uuid[];
  v_allowed_key_set text[] := '{}'::text[];
  v_total_questions integer := 0;
  v_default_marks_per_q numeric := 1;
  v_default_neg_marks numeric := 0;
  v_passing_marks numeric := 0;
  v_paper_total_marks numeric := 0;
  v_merit_total_marks numeric := 0;
  v_scoring_mode text := 'standard';
  v_has_sections boolean := false;
  v_section_results jsonb := NULL;
  v_sec_arr jsonb := '[]'::jsonb;
  v_sec jsonb;
  v_sec_id text;
  v_sec_title text;
  v_sec_short_title text;
  v_sec_role text;
  v_sec_marks_per_q numeric;
  v_sec_neg_marks numeric;
  v_sec_qual_min numeric;
  v_sec_qual_pct numeric;
  v_sec_qids uuid[];
  v_sec_correct integer;
  v_sec_wrong integer;
  v_sec_unanswered integer;
  v_sec_time integer;
  v_sec_score numeric;
  v_sec_max numeric;
  v_sec_acc numeric;
  v_sec_qualified boolean;
  v_qual_any boolean := false;
  v_qual_all_passed boolean := true;
  v_merit_any boolean := false;
  v_merit_correct integer := 0;
  v_merit_wrong integer := 0;
  v_merit_score_sum numeric := 0;
  v_merit_max_sum numeric := 0;
  v_overall_correct integer := 0;
  v_overall_wrong integer := 0;
  v_overall_unanswered integer := 0;
  v_overall_score numeric := 0;
  v_final_score numeric := 0;
  v_final_accuracy numeric := 0;
  v_final_is_qualified boolean := true;
  v_answered_count integer := 0;
  v_integrity_flagged boolean := false;
  v_tab_switches integer := 0;
  v_kv record;
  v_t_num numeric;
  v_qid_text text;
  v_track_obj jsonb;
  v_chosen_track_qids jsonb;
  v_default_track_id text;
  v_uuid_re constant text := '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit a mock test attempt';
  END IF;

  IF p_attempt_id IS NULL THEN
    RAISE EXCEPTION 'Attempt ID is required';
  END IF;

  -- Mark transaction-local scoring authority so write-guard trigger allows protected columns
  PERFORM set_config('mindflow.server_scoring', 'on', true);

  -- Acquire row lock if attempt already exists
  SELECT *
  INTO v_attempt
  FROM public.mock_test_attempts a
  WHERE a.id = p_attempt_id
  FOR UPDATE;

  v_attempt_found := FOUND;

  IF v_attempt_found THEN
    IF v_attempt.user_id <> v_caller_id AND NOT v_is_admin THEN
      RAISE EXCEPTION 'Forbidden: attempt belongs to another user';
    END IF;

    -- Idempotent fast return: never re-score or overwrite a completed attempt
    IF v_attempt.status = 'completed' THEN
      RETURN jsonb_build_object(
        'id', v_attempt.id,
        'test_id', v_attempt.test_id,
        'user_id', v_attempt.user_id,
        'status', v_attempt.status,
        'attempt_mode', COALESCE(v_attempt.attempt_mode, 'mock'),
        'score', COALESCE(v_attempt.score, 0),
        'accuracy', COALESCE(v_attempt.accuracy, 0),
        'is_qualified', COALESCE(v_attempt.is_qualified, true),
        'time_taken_seconds', COALESCE(v_attempt.time_taken_seconds, 0),
        'start_time', v_attempt.start_time,
        'end_time', v_attempt.end_time,
        'selected_language_track', v_attempt.selected_language_track,
        'section_results', v_attempt.section_results,
        'integrity_flagged', COALESCE(v_attempt.integrity_flagged, false),
        'tab_switch_count', COALESCE(v_attempt.tab_switch_count, 0),
        'idempotent', true
      );
    END IF;

    v_effective_test_id := v_attempt.test_id;
    v_effective_mode := COALESCE(v_attempt.attempt_mode, 'mock');
    v_effective_track := COALESCE(
      NULLIF(lower(btrim(COALESCE(p_selected_language_track, ''))), ''),
      NULLIF(lower(btrim(COALESCE(v_attempt.selected_language_track, ''))), '')
    );
    v_start_time := COALESCE(v_attempt.start_time, v_now);
    v_tab_switches := GREATEST(
      COALESCE(v_attempt.tab_switch_count, 0),
      LEAST(GREATEST(COALESCE(p_tab_switch_count, 0), 0), 10000)
    );
  ELSE
    -- Offline-started attempt arriving for the first time during reconnect replay
    IF p_test_id IS NULL THEN
      RAISE EXCEPTION 'Test ID is required to submit a new offline attempt';
    END IF;
    v_effective_test_id := p_test_id;
    v_effective_mode := CASE
      WHEN lower(btrim(COALESCE(p_attempt_mode, 'mock'))) = 'instant' THEN 'instant'
      ELSE 'mock'
    END;
    v_effective_track := NULLIF(lower(btrim(COALESCE(p_selected_language_track, ''))), '');
    IF p_started_at IS NOT NULL
       AND p_started_at <= v_now
       AND p_started_at >= (v_now - interval '30 days') THEN
      v_start_time := p_started_at;
    ELSE
      v_start_time := v_now - make_interval(
        secs => LEAST(GREATEST(COALESCE(p_client_elapsed_seconds, 1), 1), 86400 * 7)
      );
    END IF;
    v_tab_switches := LEAST(GREATEST(COALESCE(p_tab_switch_count, 0), 0), 10000);
  END IF;

  -- Load test metadata & verify access
  SELECT
    t.*,
    ms.is_published AS series_published,
    ec.is_active AS category_active
  INTO v_test
  FROM public.mock_tests t
  LEFT JOIN public.mock_series ms ON ms.id = t.series_id
  LEFT JOIN public.mock_categories ec ON ec.id = ms.category_id
  WHERE t.id = v_effective_test_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mock test not found';
  END IF;

  IF NOT v_is_admin THEN
    IF NOT (
      COALESCE(v_test.is_published, false) = true
      AND COALESCE(v_test.series_published, false) = true
      AND COALESCE(v_test.category_active, false) = true
      AND (v_test.release_date IS NULL OR v_test.release_date <= v_now)
      AND (v_test.expiry_date IS NULL OR v_test.expiry_date > v_now)
    ) THEN
      RAISE EXCEPTION 'This mock test is not currently available outside its scheduled window';
    END IF;

    IF NOT COALESCE(v_test.is_free_demo, false)
       AND NOT COALESCE(public.has_mock_series_access(v_test.series_id), false) THEN
      RAISE EXCEPTION 'Course purchase required to submit this mock test';
    END IF;

    -- Enforce test attempt_mode policy on offline-started rows
    IF NOT v_attempt_found THEN
      IF COALESCE(v_test.attempt_mode, 'mock_only') = 'mock_only' AND v_effective_mode <> 'mock' THEN
        RAISE EXCEPTION 'This test only permits standard Mock Test Mode attempts';
      END IF;
      IF COALESCE(v_test.attempt_mode, 'mock_only') = 'instant_only' AND v_effective_mode <> 'instant' THEN
        RAISE EXCEPTION 'This test only permits Instant Answer Mode attempts';
      END IF;
    END IF;
  END IF;

  -- Create initial row if this was an offline-started attempt
  IF NOT v_attempt_found THEN
    INSERT INTO public.mock_test_attempts (
      id, user_id, test_id, start_time, time_taken_seconds,
      score, accuracy, status, attempt_mode, selected_language_track,
      answers, question_times, tab_switch_count
    ) VALUES (
      p_attempt_id, v_caller_id, v_effective_test_id, v_start_time, 0,
      0, 0, 'in_progress', v_effective_mode, v_effective_track,
      '{}'::jsonb, '{}'::jsonb, v_tab_switches
    );
  END IF;

  -- Resolve ordered active question UUIDs (honoring sections + optional language track)
  v_active_qids := public._resolve_mock_test_ordered_question_ids(
    v_test.question_ids,
    v_test.sections,
    v_effective_track
  );

  SELECT COALESCE(array_agg(qid::text), '{}'::text[])
  INTO v_allowed_key_set
  FROM unnest(COALESCE(v_active_qids, '{}'::uuid[])) AS qid;

  -- Sanitize p_answers: strip __cbt_meta and any key not belonging to this test slice
  IF p_answers IS NOT NULL AND jsonb_typeof(p_answers) = 'object' THEN
    FOR v_kv IN SELECT key, value FROM jsonb_each(p_answers)
    LOOP
      IF v_kv.key <> '__cbt_meta'
         AND v_kv.key = ANY(v_allowed_key_set)
         AND jsonb_typeof(v_kv.value) = 'string'
         AND NULLIF(btrim(v_kv.value #>> '{}'), '') IS NOT NULL THEN
        v_clean_answers := v_clean_answers || jsonb_build_object(v_kv.key, v_kv.value #>> '{}');
      END IF;
    END LOOP;
  END IF;

  -- Sanitize p_question_times: numeric [0..7200] seconds for valid test questions only
  IF p_question_times IS NOT NULL AND jsonb_typeof(p_question_times) = 'object' THEN
    FOR v_kv IN SELECT key, value FROM jsonb_each(p_question_times)
    LOOP
      IF v_kv.key = ANY(v_allowed_key_set)
         AND jsonb_typeof(v_kv.value) = 'number' THEN
        v_t_num := (v_kv.value #>> '{}')::numeric;
        IF v_t_num >= 0 AND v_t_num <= 7200 THEN
          v_clean_times := v_clean_times || jsonb_build_object(v_kv.key, ROUND(v_t_num)::integer);
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- Server-bounded time_taken_seconds
  v_wall_elapsed := GREATEST(1, FLOOR(EXTRACT(EPOCH FROM (v_now - v_start_time)))::integer);
  IF v_effective_mode = 'mock' THEN
    v_max_duration_secs := GREATEST(60, COALESCE(v_test.duration_minutes, 60) * 60 + 30);
    IF p_client_elapsed_seconds IS NOT NULL AND p_client_elapsed_seconds > 0 THEN
      v_time_taken_secs := GREATEST(1, LEAST(v_wall_elapsed, p_client_elapsed_seconds, v_max_duration_secs));
    ELSE
      v_time_taken_secs := GREATEST(1, LEAST(v_wall_elapsed, v_max_duration_secs));
    END IF;
  ELSE
    v_max_duration_secs := 86400 * 7;
    IF p_client_elapsed_seconds IS NOT NULL AND p_client_elapsed_seconds > 0 THEN
      v_time_taken_secs := GREATEST(1, LEAST(v_wall_elapsed, p_client_elapsed_seconds, v_max_duration_secs));
    ELSE
      v_time_taken_secs := GREATEST(1, LEAST(v_wall_elapsed, v_max_duration_secs));
    END IF;
  END IF;

  -- Compute active question count (non-deleted live rows)
  SELECT COUNT(*)::integer
  INTO v_total_questions
  FROM public.questions q
  WHERE q.id = ANY(COALESCE(v_active_qids, '{}'::uuid[]))
    AND q.deleted_at IS NULL;

  v_scoring_mode := CASE
    WHEN v_test.scoring_mode = 'qualifying_plus_merit' THEN 'qualifying_plus_merit'
    ELSE 'standard'
  END;
  v_paper_total_marks := COALESCE(v_test.total_marks, 0);
  v_merit_total_marks := CASE
    WHEN v_scoring_mode = 'qualifying_plus_merit' AND COALESCE(v_test.merit_total_marks, 0) > 0
      THEN v_test.merit_total_marks
    ELSE v_paper_total_marks
  END;
  v_passing_marks := COALESCE(v_test.passing_marks, 0);
  v_default_neg_marks := ABS(COALESCE(v_test.negative_marks, 0));
  v_default_marks_per_q := CASE
    WHEN v_total_questions > 0 AND v_paper_total_marks > 0 THEN v_paper_total_marks / v_total_questions
    ELSE 1
  END;

  v_has_sections := (
    v_test.sections IS NOT NULL
    AND jsonb_typeof(v_test.sections) = 'array'
    AND jsonb_array_length(v_test.sections) > 0
  );

  IF v_has_sections THEN
    FOR v_sec IN SELECT elem FROM jsonb_array_elements(v_test.sections) AS elem
    LOOP
      v_sec_id := COALESCE(NULLIF(btrim(v_sec ->> 'id'), ''), 'part');
      v_sec_title := COALESCE(NULLIF(btrim(v_sec ->> 'title'), ''), 'Section');
      v_sec_short_title := COALESCE(NULLIF(btrim(v_sec ->> 'shortTitle'), ''), v_sec_title);
      v_sec_role := CASE
        WHEN v_sec ->> 'role' IN ('qualifying', 'merit', 'standard') THEN v_sec ->> 'role'
        ELSE 'standard'
      END;
      v_sec_marks_per_q := CASE
        WHEN jsonb_typeof(v_sec -> 'marksPerQuestion') = 'number'
             AND (v_sec ->> 'marksPerQuestion')::numeric > 0
          THEN (v_sec ->> 'marksPerQuestion')::numeric
        ELSE v_default_marks_per_q
      END;
      v_sec_neg_marks := CASE
        WHEN jsonb_typeof(v_sec -> 'negativeMarks') = 'number'
             AND (v_sec ->> 'negativeMarks')::numeric >= 0
          THEN (v_sec ->> 'negativeMarks')::numeric
        ELSE v_default_neg_marks
      END;

      -- Build section question UUID list (compulsory + selected language track if present)
      v_sec_qids := '{}'::uuid[];
      IF jsonb_typeof(v_sec -> 'questionIds') = 'array' THEN
        FOR v_qid_text IN SELECT val FROM jsonb_array_elements_text(v_sec -> 'questionIds') AS val
        LOOP
          v_qid_text := btrim(COALESCE(v_qid_text, ''));
          IF v_qid_text ~ v_uuid_re THEN
            v_sec_qids := array_append(v_sec_qids, v_qid_text::uuid);
          END IF;
        END LOOP;
      END IF;

      IF v_sec ? 'languageTracks'
         AND jsonb_typeof(v_sec -> 'languageTracks') = 'object'
         AND jsonb_typeof((v_sec -> 'languageTracks') -> 'tracks') = 'array'
         AND jsonb_array_length((v_sec -> 'languageTracks') -> 'tracks') > 0 THEN
        v_default_track_id := NULLIF(lower(btrim(COALESCE((v_sec -> 'languageTracks') ->> 'defaultTrackId', ''))), '');
        v_chosen_track_qids := NULL;
        IF v_effective_track IS NOT NULL THEN
          FOR v_track_obj IN SELECT t_el FROM jsonb_array_elements((v_sec -> 'languageTracks') -> 'tracks') AS t_el
          LOOP
            IF lower(btrim(COALESCE(v_track_obj ->> 'id', ''))) = v_effective_track THEN
              v_chosen_track_qids := v_track_obj -> 'questionIds';
              EXIT;
            END IF;
          END LOOP;
        END IF;
        IF v_chosen_track_qids IS NULL AND v_default_track_id IS NOT NULL THEN
          FOR v_track_obj IN SELECT t_el FROM jsonb_array_elements((v_sec -> 'languageTracks') -> 'tracks') AS t_el
          LOOP
            IF lower(btrim(COALESCE(v_track_obj ->> 'id', ''))) = v_default_track_id THEN
              v_chosen_track_qids := v_track_obj -> 'questionIds';
              EXIT;
            END IF;
          END LOOP;
        END IF;
        IF v_chosen_track_qids IS NULL THEN
          v_chosen_track_qids := (((v_sec -> 'languageTracks') -> 'tracks') -> 0) -> 'questionIds';
        END IF;
        IF v_chosen_track_qids IS NOT NULL AND jsonb_typeof(v_chosen_track_qids) = 'array' THEN
          FOR v_qid_text IN SELECT val FROM jsonb_array_elements_text(v_chosen_track_qids) AS val
          LOOP
            v_qid_text := btrim(COALESCE(v_qid_text, ''));
            IF v_qid_text ~ v_uuid_re THEN
              v_sec_qids := array_append(v_sec_qids, v_qid_text::uuid);
            END IF;
          END LOOP;
        END IF;
      END IF;

      SELECT
        COUNT(*) FILTER (
          WHERE NULLIF(btrim(COALESCE(v_clean_answers ->> q.id::text, '')), '') IS NOT NULL
            AND lower(btrim(v_clean_answers ->> q.id::text)) = lower(btrim(COALESCE(q.correct, '')))
            AND btrim(COALESCE(q.correct, '')) <> ''
        )::integer,
        COUNT(*) FILTER (
          WHERE NULLIF(btrim(COALESCE(v_clean_answers ->> q.id::text, '')), '') IS NOT NULL
            AND (
              btrim(COALESCE(q.correct, '')) = ''
              OR lower(btrim(v_clean_answers ->> q.id::text)) <> lower(btrim(COALESCE(q.correct, '')))
            )
        )::integer,
        COUNT(*) FILTER (
          WHERE NULLIF(btrim(COALESCE(v_clean_answers ->> q.id::text, '')), '') IS NULL
        )::integer,
        COALESCE(
          SUM(
            CASE
              WHEN (v_clean_times ->> q.id::text) ~ '^\d+$'
                THEN (v_clean_times ->> q.id::text)::integer
              ELSE 0
            END
          ),
          0
        )::integer,
        COUNT(*)::numeric * v_sec_marks_per_q
      INTO v_sec_correct, v_sec_wrong, v_sec_unanswered, v_sec_time, v_sec_max
      FROM public.questions q
      WHERE q.id = ANY(COALESCE(v_sec_qids, '{}'::uuid[]))
        AND q.deleted_at IS NULL;

      v_sec_max := ROUND(COALESCE(v_sec_max, 0), 2);
      v_sec_score := ROUND((v_sec_correct * v_sec_marks_per_q) - (v_sec_wrong * v_sec_neg_marks), 2);
      v_sec_acc := CASE
        WHEN (v_sec_correct + v_sec_wrong) > 0
          THEN ROUND((v_sec_correct::numeric / (v_sec_correct + v_sec_wrong)::numeric) * 100.0, 2)
        ELSE 0
      END;

      v_sec_qual_min := NULL;
      v_sec_qualified := true;
      IF v_sec_role = 'qualifying' THEN
        v_qual_any := true;
        IF jsonb_typeof(v_sec -> 'qualifyingMinMarks') = 'number'
           AND (v_sec ->> 'qualifyingMinMarks')::numeric > 0 THEN
          v_sec_qual_min := (v_sec ->> 'qualifyingMinMarks')::numeric;
        ELSIF jsonb_typeof(v_sec -> 'qualifyingMinPercent') = 'number'
              AND (v_sec ->> 'qualifyingMinPercent')::numeric > 0 THEN
          v_sec_qual_min := CEIL(v_sec_max * ((v_sec ->> 'qualifyingMinPercent')::numeric / 100.0));
        ELSIF v_passing_marks > 0 THEN
          v_sec_qual_min := v_passing_marks;
        ELSE
          v_sec_qual_min := 0;
        END IF;
        v_sec_qualified := (v_sec_score >= v_sec_qual_min);
        IF NOT v_sec_qualified THEN
          v_qual_all_passed := false;
        END IF;
      END IF;

      IF v_sec_role = 'merit' THEN
        v_merit_any := true;
        v_merit_correct := v_merit_correct + v_sec_correct;
        v_merit_wrong := v_merit_wrong + v_sec_wrong;
        v_merit_score_sum := v_merit_score_sum + v_sec_score;
        v_merit_max_sum := v_merit_max_sum + v_sec_max;
      END IF;

      v_overall_correct := v_overall_correct + v_sec_correct;
      v_overall_wrong := v_overall_wrong + v_sec_wrong;
      v_overall_unanswered := v_overall_unanswered + v_sec_unanswered;
      v_overall_score := v_overall_score + v_sec_score;

      v_sec_arr := v_sec_arr || jsonb_build_array(
        jsonb_build_object(
          'sectionId', v_sec_id,
          'title', v_sec_title,
          'shortTitle', v_sec_short_title,
          'role', v_sec_role,
          'score', v_sec_score,
          'maxMarks', v_sec_max,
          'totalQuestions', (v_sec_correct + v_sec_wrong + v_sec_unanswered),
          'correctCount', v_sec_correct,
          'wrongCount', v_sec_wrong,
          'unansweredCount', v_sec_unanswered,
          'accuracy', v_sec_acc,
          'timeSpentSeconds', v_sec_time,
          'qualified', v_sec_qualified,
          'qualifyingMinMarks', v_sec_qual_min
        )
      );
    END LOOP;

    v_section_results := v_sec_arr;
    IF v_scoring_mode = 'qualifying_plus_merit' AND v_merit_any THEN
      v_final_score := ROUND(v_merit_score_sum, 2);
      v_final_accuracy := CASE
        WHEN (v_merit_correct + v_merit_wrong) > 0
          THEN ROUND((v_merit_correct::numeric / (v_merit_correct + v_merit_wrong)::numeric) * 100.0, 2)
        WHEN (v_overall_correct + v_overall_wrong) > 0
          THEN ROUND((v_overall_correct::numeric / (v_overall_correct + v_overall_wrong)::numeric) * 100.0, 2)
        ELSE 0
      END;
      v_final_is_qualified := CASE WHEN v_qual_any THEN v_qual_all_passed ELSE true END;
    ELSE
      v_final_score := ROUND(v_overall_score, 2);
      v_final_accuracy := CASE
        WHEN (v_overall_correct + v_overall_wrong) > 0
          THEN ROUND((v_overall_correct::numeric / (v_overall_correct + v_overall_wrong)::numeric) * 100.0, 2)
        ELSE 0
      END;
      v_final_is_qualified := CASE WHEN v_qual_any THEN v_qual_all_passed ELSE true END;
    END IF;
  ELSE
    SELECT
      COUNT(*) FILTER (
        WHERE NULLIF(btrim(COALESCE(v_clean_answers ->> q.id::text, '')), '') IS NOT NULL
          AND lower(btrim(v_clean_answers ->> q.id::text)) = lower(btrim(COALESCE(q.correct, '')))
          AND btrim(COALESCE(q.correct, '')) <> ''
      )::integer,
      COUNT(*) FILTER (
        WHERE NULLIF(btrim(COALESCE(v_clean_answers ->> q.id::text, '')), '') IS NOT NULL
          AND (
            btrim(COALESCE(q.correct, '')) = ''
            OR lower(btrim(v_clean_answers ->> q.id::text)) <> lower(btrim(COALESCE(q.correct, '')))
          )
      )::integer,
      COUNT(*) FILTER (
        WHERE NULLIF(btrim(COALESCE(v_clean_answers ->> q.id::text, '')), '') IS NULL
      )::integer
    INTO v_overall_correct, v_overall_wrong, v_overall_unanswered
    FROM public.questions q
    WHERE q.id = ANY(COALESCE(v_active_qids, '{}'::uuid[]))
      AND q.deleted_at IS NULL;

    v_final_score := ROUND(
      (v_overall_correct * v_default_marks_per_q) - (v_overall_wrong * v_default_neg_marks),
      2
    );
    v_final_accuracy := CASE
      WHEN (v_overall_correct + v_overall_wrong) > 0
        THEN ROUND((v_overall_correct::numeric / (v_overall_correct + v_overall_wrong)::numeric) * 100.0, 2)
      ELSE 0
    END;
    v_final_is_qualified := true;
  END IF;

  -- Clamp accuracy strictly to [0, 100] and apply speed-bot integrity heuristic
  v_final_accuracy := LEAST(100, GREATEST(0, v_final_accuracy));
  v_answered_count := v_overall_correct + v_overall_wrong;

  IF v_effective_mode = 'mock'
     AND v_answered_count >= 50
     AND v_time_taken_secs > 0
     AND v_time_taken_secs < 15
     AND v_final_accuracy >= 80 THEN
    v_integrity_flagged := true;
  END IF;

  UPDATE public.mock_test_attempts
  SET
    status = 'completed',
    score = v_final_score,
    accuracy = v_final_accuracy,
    is_qualified = v_final_is_qualified,
    time_taken_seconds = v_time_taken_secs,
    end_time = v_now,
    selected_language_track = v_effective_track,
    section_results = v_section_results,
    answers = v_clean_answers,
    question_times = v_clean_times,
    integrity_flagged = v_integrity_flagged,
    tab_switch_count = v_tab_switches
  WHERE id = p_attempt_id;

  RETURN jsonb_build_object(
    'id', p_attempt_id,
    'test_id', v_effective_test_id,
    'user_id', v_caller_id,
    'status', 'completed',
    'attempt_mode', v_effective_mode,
    'score', v_final_score,
    'accuracy', v_final_accuracy,
    'is_qualified', v_final_is_qualified,
    'correct_count', v_overall_correct,
    'wrong_count', v_overall_wrong,
    'unanswered_count', v_overall_unanswered,
    'time_taken_seconds', v_time_taken_secs,
    'start_time', v_start_time,
    'end_time', v_now,
    'selected_language_track', v_effective_track,
    'section_results', v_section_results,
    'integrity_flagged', v_integrity_flagged,
    'tab_switch_count', v_tab_switches,
    'idempotent', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_mock_test_attempt(uuid, jsonb, jsonb, uuid, text, text, integer, timestamptz, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_mock_test_attempt(uuid, jsonb, jsonb, uuid, text, text, integer, timestamptz, integer) TO authenticated;

-- ============================================================================
-- 7. SEC-02 Write-Guard Trigger on public.mock_test_attempts
--    Blocks direct client scoring writes / completed-row mutations outside
--    submit_mock_test_attempt() or admin role.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.enforce_mock_attempt_write_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trusted boolean := (
    COALESCE((SELECT current_setting('mindflow.server_scoring', true)), '') = 'on'
    OR (SELECT current_user) IN ('postgres', 'service_role', 'supabase_admin')
    OR COALESCE((SELECT public.is_admin()), false)
  );
BEGIN
  IF v_trusted THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'completed' THEN
      RAISE EXCEPTION 'Direct completion of mock_test_attempts is prohibited; use submit_mock_test_attempt()';
    END IF;
    NEW.score := 0;
    NEW.accuracy := 0;
    NEW.is_qualified := true;
    NEW.section_results := NULL;
    NEW.end_time := NULL;
    NEW.integrity_flagged := false;
    NEW.tab_switch_count := LEAST(GREATEST(COALESCE(NEW.tab_switch_count, 0), 0), 10000);
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.status = 'completed' THEN
      RAISE EXCEPTION 'Completed mock test attempts are immutable';
    END IF;

    IF NEW.status = 'completed' THEN
      RAISE EXCEPTION 'Direct completion of mock_test_attempts is prohibited; use submit_mock_test_attempt()';
    END IF;

    IF NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.test_id IS DISTINCT FROM OLD.test_id
       OR NEW.start_time IS DISTINCT FROM OLD.start_time
       OR NEW.attempt_mode IS DISTINCT FROM OLD.attempt_mode THEN
      RAISE EXCEPTION 'Attempt identity fields cannot be modified';
    END IF;

    -- Silently freeze protected scoring columns on direct client progress updates
    NEW.score := OLD.score;
    NEW.accuracy := OLD.accuracy;
    NEW.is_qualified := OLD.is_qualified;
    NEW.section_results := OLD.section_results;
    NEW.end_time := OLD.end_time;
    NEW.integrity_flagged := OLD.integrity_flagged;
    NEW.tab_switch_count := GREATEST(
      COALESCE(OLD.tab_switch_count, 0),
      LEAST(GREATEST(COALESCE(NEW.tab_switch_count, 0), 0), 10000)
    );
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_mock_attempt_write_guard() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_mock_attempt_write_guard ON public.mock_test_attempts;
CREATE TRIGGER trg_enforce_mock_attempt_write_guard
  BEFORE INSERT OR UPDATE ON public.mock_test_attempts
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_mock_attempt_write_guard();

-- ============================================================================
-- 8. SEC-01 Tighten public.questions RLS (Option A1 — Zero-Breakage Lock)
-- ============================================================================
DROP POLICY IF EXISTS "Enable read access for all users" ON public.questions;
DROP POLICY IF EXISTS "Block all client-side mutations on questions" ON public.questions;
DROP POLICY IF EXISTS "Admins and content creators can read all questions" ON public.questions;
DROP POLICY IF EXISTS "Authenticated students read unrestricted active questions" ON public.questions;

CREATE POLICY "Admins and content creators can read all questions"
  ON public.questions
  FOR SELECT
  TO authenticated
  USING (
    COALESCE((SELECT public.is_admin()), false)
    OR COALESCE((SELECT public.has_role('content_creator'::public.app_role)), false)
  );

CREATE POLICY "Authenticated students read unrestricted active questions"
  ON public.questions
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND NOT (id = ANY(COALESCE((SELECT public.get_restricted_question_ids_for_caller()), '{}'::uuid[])))
  );

-- ============================================================================
-- 9. DB SEC-03 Remainder
--    a) mock_tests SELECT RLS enforces paid user_course_entitlements (direct or bundle)
--    b) get_series_published_tests_summary upgraded to SECURITY DEFINER (authenticated only)
--       so locked paid test cards still render "Unlock" without exposing question_ids/sections
--    c) submit_question_report adds deleted_at IS NULL guard
--    d) get_mock_test_question_stats denominator -> NULLIF(answered_count, 0) + excludes flagged
--    e) get_test_leaderboard excludes integrity_flagged rows (exact signature preserved)
--    f) Table grant hygiene across mock/question/entitlement tables
-- ============================================================================
DROP POLICY IF EXISTS "Allow public read for published tests" ON public.mock_tests;
CREATE POLICY "Allow public read for published tests"
  ON public.mock_tests
  FOR SELECT
  TO authenticated
  USING (
    is_published = true
    AND (release_date IS NULL OR release_date <= now())
    AND (expiry_date IS NULL OR expiry_date > now())
    AND EXISTS (
      SELECT 1
      FROM public.mock_series ts
      JOIN public.mock_categories ec ON ec.id = ts.category_id
      WHERE ts.id = mock_tests.series_id
        AND ts.is_published = true
        AND ec.is_active = true
    )
    AND (
      COALESCE(is_free_demo, false) = true
      OR COALESCE(public.has_mock_series_access(series_id), false)
    )
  );

CREATE OR REPLACE FUNCTION public.get_series_published_tests_summary(p_series_id uuid)
RETURNS TABLE(
  id uuid,
  series_id uuid,
  name text,
  description text,
  test_type text,
  attempt_mode text,
  learning_timer_mode text,
  learning_question_time_seconds integer,
  display_order integer,
  duration_minutes integer,
  total_marks numeric,
  passing_marks numeric,
  negative_marks numeric,
  question_count integer,
  scoring_mode text,
  merit_total_marks numeric,
  is_published boolean,
  is_free_demo boolean,
  is_live boolean,
  live_start_at timestamptz,
  live_end_at timestamptz,
  release_date timestamptz,
  expiry_date timestamptz,
  created_at timestamptz,
  shift_slot text,
  shift_timing text,
  track_key text,
  schedule_day integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    t.id,
    t.series_id,
    t.name,
    t.description,
    t.test_type,
    t.attempt_mode,
    t.learning_timer_mode,
    t.learning_question_time_seconds,
    t.display_order,
    t.duration_minutes,
    t.total_marks,
    t.passing_marks,
    t.negative_marks,
    COALESCE(
      CASE
        WHEN jsonb_typeof(t.question_ids) = 'array' THEN jsonb_array_length(t.question_ids)
        ELSE 0
      END,
      0
    )::integer AS question_count,
    t.scoring_mode,
    t.merit_total_marks,
    t.is_published,
    t.is_free_demo,
    t.is_live,
    t.live_start_at,
    t.live_end_at,
    t.release_date,
    t.expiry_date,
    t.created_at,
    t.shift_slot,
    t.shift_timing,
    t.track_key,
    t.schedule_day
  FROM public.mock_tests t
  INNER JOIN public.mock_series ts ON ts.id = t.series_id
  INNER JOIN public.mock_categories ec ON ec.id = ts.category_id
  WHERE (SELECT auth.uid()) IS NOT NULL
    AND t.series_id = p_series_id
    AND t.is_published = true
    AND ts.is_published = true
    AND ec.is_active = true
  ORDER BY
    t.display_order ASC NULLS LAST,
    t.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.get_series_published_tests_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_series_published_tests_summary(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_question_report(
  p_question_id uuid,
  p_reason text,
  p_custom_note text DEFAULT NULL::text,
  p_test_id uuid DEFAULT NULL::uuid,
  p_attempt_id uuid DEFAULT NULL::uuid,
  p_question_number integer DEFAULT NULL::integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
  WHERE q.id = p_question_id
    AND q.deleted_at IS NULL;

  IF NOT FOUND THEN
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
$$;

REVOKE ALL ON FUNCTION public.submit_question_report(uuid, text, text, uuid, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_question_report(uuid, text, text, uuid, uuid, integer) TO authenticated;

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
AS $$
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
      lower(btrim(COALESCE(q.correct, ''))) AS correct_answer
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
      AND COALESCE(uta.integrity_flagged, false) = false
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
  ),
  agg AS (
    SELECT
      tq.q_id,
      COALESCE(cs.participant_total, 0) AS total_participants,
      COUNT(bua.user_id) FILTER (
        WHERE NULLIF(btrim(COALESCE(bua.answers ->> tq.q_id::text, '')), '') IS NOT NULL
      )::integer AS answered_count,
      COUNT(bua.user_id) FILTER (
        WHERE lower(btrim(COALESCE(bua.answers ->> tq.q_id::text, ''))) = tq.correct_answer
          AND tq.correct_answer <> ''
      )::integer AS correct_count,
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
    GROUP BY tq.q_id, cs.participant_total, cs.fallback_pace_secs
  )
  SELECT
    a.q_id AS question_id,
    a.total_participants,
    a.answered_count,
    a.correct_count,
    COALESCE(
      ROUND((a.correct_count::numeric / NULLIF(a.answered_count, 0)::numeric) * 100.0)::integer,
      0
    ) AS correct_percentage,
    a.avg_time_seconds
  FROM agg a;
END;
$$;

REVOKE ALL ON FUNCTION public.get_mock_test_question_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mock_test_question_stats(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_test_leaderboard(
  p_test_id uuid,
  p_limit integer DEFAULT 50
)
RETURNS TABLE(
  rank bigint,
  user_id uuid,
  display_name text,
  avatar_url text,
  score numeric,
  accuracy numeric,
  time_taken_seconds integer,
  completed_at timestamptz,
  is_current_user boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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
      COALESCE(uta.is_qualified, true) AS is_qualified,
      COALESCE(uta.score, 0) AS score,
      COALESCE(uta.accuracy, 0) AS accuracy,
      uta.time_taken_seconds,
      COALESCE(uta.end_time, uta.updated_at, uta.created_at) AS completed_at
    FROM public.mock_test_attempts uta
    WHERE uta.test_id = p_test_id
      AND uta.status = 'completed'
      AND COALESCE(uta.attempt_mode, 'mock') = 'mock'
      AND COALESCE(uta.integrity_flagged, false) = false
      AND uta.user_id IS NOT NULL
    ORDER BY
      uta.user_id,
      COALESCE(uta.is_qualified, true) DESC,
      COALESCE(uta.score, 0) DESC,
      uta.time_taken_seconds ASC NULLS LAST,
      COALESCE(uta.end_time, uta.updated_at, uta.created_at) ASC NULLS LAST
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        ba.is_qualified DESC,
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
    ba.is_qualified DESC,
    ba.score DESC,
    ba.time_taken_seconds ASC NULLS LAST,
    ba.completed_at ASC NULLS LAST,
    ba.user_id ASC
  LIMIT v_safe_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.get_test_leaderboard(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_test_leaderboard(uuid, integer) TO authenticated;

-- Table grants hygiene (zero anon access; strip TRUNCATE/REFERENCES/TRIGGER from authenticated)
REVOKE ALL ON TABLE
  public.questions,
  public.mock_tests,
  public.mock_series,
  public.mock_series_bundle_items,
  public.mock_test_attempts,
  public.user_course_entitlements
FROM PUBLIC, anon;

REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE
  public.questions,
  public.mock_tests,
  public.mock_series,
  public.mock_series_bundle_items,
  public.mock_test_attempts,
  public.user_course_entitlements
FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.questions,
  public.mock_tests,
  public.mock_series,
  public.mock_series_bundle_items,
  public.mock_test_attempts,
  public.user_course_entitlements
TO authenticated;

-- ============================================================================
-- 10. Reconcile ff1a73ce-eb10-499a-a1e8-d2af53e5ab0b (Strict Live-Key Re-Score)
--     0 correct, 2 wrong * -0.33 => score = -0.66, accuracy = 0.00
-- ============================================================================
SELECT set_config('mindflow.server_scoring', 'on', true);

UPDATE public.mock_test_attempts a
SET
  score = calc.new_score,
  accuracy = calc.new_acc
FROM (
  SELECT
    att.id,
    ROUND(
      (COUNT(*) FILTER (
        WHERE kv.k <> '__cbt_meta'
          AND NULLIF(btrim(COALESCE(kv.v, '')), '') IS NOT NULL
          AND lower(btrim(kv.v)) = lower(btrim(COALESCE(q.correct, '')))
          AND btrim(COALESCE(q.correct, '')) <> ''
      )::numeric * CASE
        WHEN jsonb_array_length(t.question_ids) > 0 AND COALESCE(t.total_marks, 0) > 0
          THEN t.total_marks / jsonb_array_length(t.question_ids)
        ELSE 1
      END)
      -
      (COUNT(*) FILTER (
        WHERE kv.k <> '__cbt_meta'
          AND NULLIF(btrim(COALESCE(kv.v, '')), '') IS NOT NULL
          AND (
            btrim(COALESCE(q.correct, '')) = ''
            OR lower(btrim(kv.v)) <> lower(btrim(COALESCE(q.correct, '')))
          )
      )::numeric * ABS(COALESCE(t.negative_marks, 0))),
      2
    ) AS new_score,
    CASE
      WHEN COUNT(*) FILTER (
        WHERE kv.k <> '__cbt_meta' AND NULLIF(btrim(COALESCE(kv.v, '')), '') IS NOT NULL
      ) > 0
        THEN ROUND(
          (COUNT(*) FILTER (
            WHERE kv.k <> '__cbt_meta'
              AND NULLIF(btrim(COALESCE(kv.v, '')), '') IS NOT NULL
              AND lower(btrim(kv.v)) = lower(btrim(COALESCE(q.correct, '')))
              AND btrim(COALESCE(q.correct, '')) <> ''
          )::numeric / COUNT(*) FILTER (
            WHERE kv.k <> '__cbt_meta' AND NULLIF(btrim(COALESCE(kv.v, '')), '') IS NOT NULL
          )::numeric) * 100.0,
          2
        )
      ELSE 0
    END AS new_acc
  FROM public.mock_test_attempts att
  JOIN public.mock_tests t ON t.id = att.test_id
  LEFT JOIN LATERAL jsonb_each_text(
    CASE WHEN jsonb_typeof(att.answers) = 'object' THEN att.answers ELSE '{}'::jsonb END
  ) AS kv(k, v) ON true
  LEFT JOIN public.questions q
    ON (q.id::text = kv.k OR q.v1_id = kv.k)
   AND q.deleted_at IS NULL
  WHERE att.id = 'ff1a73ce-eb10-499a-a1e8-d2af53e5ab0b'::uuid
    AND att.status = 'completed'
  GROUP BY att.id, t.question_ids, t.total_marks, t.negative_marks
) calc
WHERE a.id = calc.id;
