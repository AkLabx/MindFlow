-- v1.0.386.9: Custom Quiz Timers & Storage-Efficient Zero-Bridge-Duplication Retake Flow
-- Additive, zero-downtime migration for public.quiz_sessions & assessment RPCs.

-- 1. Additive columns on public.quiz_sessions
ALTER TABLE public.quiz_sessions
  ADD COLUMN IF NOT EXISTS source_quiz_id uuid REFERENCES public.quiz_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attempt_number integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS question_count integer;

COMMENT ON COLUMN public.quiz_sessions.source_quiz_id IS
  'Points to the root quiz_sessions row owning quiz_session_questions for zero-duplication retakes (NULL for root quizzes).';
COMMENT ON COLUMN public.quiz_sessions.attempt_number IS
  '1-based attempt counter across a custom quiz lineage (root = 1, retakes = 2, 3, ...).';
COMMENT ON COLUMN public.quiz_sessions.question_count IS
  'Cached total question count for O(1) Quiz History listing without scanning quiz_session_questions.';

-- 2. Idempotent CHECK constraints (PostgreSQL does not support ADD CONSTRAINT IF NOT EXISTS)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'quiz_sessions_attempt_number_check'
      AND conrelid = 'public.quiz_sessions'::regclass
  ) THEN
    ALTER TABLE public.quiz_sessions
      ADD CONSTRAINT quiz_sessions_attempt_number_check CHECK (attempt_number >= 1);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'quiz_sessions_question_count_check'
      AND conrelid = 'public.quiz_sessions'::regclass
  ) THEN
    ALTER TABLE public.quiz_sessions
      ADD CONSTRAINT quiz_sessions_question_count_check CHECK (question_count IS NULL OR question_count >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'quiz_sessions_source_not_self_check'
      AND conrelid = 'public.quiz_sessions'::regclass
  ) THEN
    ALTER TABLE public.quiz_sessions
      ADD CONSTRAINT quiz_sessions_source_not_self_check CHECK (source_quiz_id IS NULL OR source_quiz_id <> id);
  END IF;
END $$;

-- 3. Partial index on foreign key source_quiz_id (covers only retake rows for minimal storage)
CREATE INDEX IF NOT EXISTS idx_quiz_sessions_source_quiz_id
  ON public.quiz_sessions (source_quiz_id)
  WHERE source_quiz_id IS NOT NULL;

-- 4. Backfill question_count for existing quiz_sessions rows
UPDATE public.quiz_sessions qs
SET question_count = COALESCE(
  (
    SELECT count(*)::integer
    FROM public.quiz_session_questions qsq
    WHERE qsq.quiz_id = COALESCE(qs.source_quiz_id, qs.id)
  ),
  0
)
WHERE qs.question_count IS NULL;

-- 5. Server-side Custom Quiz Timer Validation Helper
CREATE OR REPLACE FUNCTION public.validate_custom_quiz_timer_state(
  p_mode text,
  p_state jsonb
)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_timer_cfg jsonb;
  v_learning_mode text;
  v_learning_sec numeric;
  v_mock_sec numeric;
  v_quiz_time_rem numeric;
BEGIN
  IF p_state IS NULL OR jsonb_typeof(p_state) <> 'object' THEN
    RAISE EXCEPTION 'Invalid quiz state payload: expected JSON object';
  END IF;

  IF p_state ? 'quizTimeRemaining' AND p_state->'quizTimeRemaining' IS NOT NULL AND jsonb_typeof(p_state->'quizTimeRemaining') <> 'null' THEN
    IF jsonb_typeof(p_state->'quizTimeRemaining') <> 'number' THEN
      RAISE EXCEPTION 'Invalid quizTimeRemaining: expected numeric seconds';
    END IF;
    v_quiz_time_rem := (p_state->>'quizTimeRemaining')::numeric;
    IF v_quiz_time_rem < 0 OR v_quiz_time_rem > 21600 THEN
      RAISE EXCEPTION 'Invalid quizTimeRemaining: must be between 0 and 21600 seconds';
    END IF;
  END IF;

  IF NOT (p_state ? 'timerConfig') OR p_state->'timerConfig' IS NULL OR jsonb_typeof(p_state->'timerConfig') = 'null' THEN
    RETURN;
  END IF;

  v_timer_cfg := p_state->'timerConfig';
  IF jsonb_typeof(v_timer_cfg) <> 'object' THEN
    RAISE EXCEPTION 'Invalid timerConfig payload: expected JSON object';
  END IF;

  IF p_mode = 'learning' THEN
    v_learning_mode := COALESCE(v_timer_cfg->>'learningTimerMode', 'untimed');
    IF v_learning_mode NOT IN ('untimed', 'per_question') THEN
      RAISE EXCEPTION 'Invalid learningTimerMode: must be untimed or per_question';
    END IF;

    IF v_learning_mode = 'per_question' THEN
      IF NOT (v_timer_cfg ? 'learningSecondsPerQuestion') OR jsonb_typeof(v_timer_cfg->'learningSecondsPerQuestion') <> 'number' THEN
        RAISE EXCEPTION 'Invalid learningSecondsPerQuestion: numeric seconds required for per_question timer';
      END IF;
      v_learning_sec := (v_timer_cfg->>'learningSecondsPerQuestion')::numeric;
      IF v_learning_sec <> floor(v_learning_sec) OR v_learning_sec < 15 OR v_learning_sec > 1800 THEN
        RAISE EXCEPTION 'Invalid learningSecondsPerQuestion: must be an integer between 15 and 1800 seconds';
      END IF;
    ELSE
      IF v_timer_cfg ? 'learningSecondsPerQuestion' AND jsonb_typeof(v_timer_cfg->'learningSecondsPerQuestion') <> 'null' THEN
        RAISE EXCEPTION 'Invalid learningSecondsPerQuestion: must be null when learningTimerMode is untimed';
      END IF;
    END IF;
  ELSIF p_mode = 'mock' THEN
    IF v_timer_cfg ? 'mockTotalDurationSeconds' AND jsonb_typeof(v_timer_cfg->'mockTotalDurationSeconds') <> 'null' THEN
      IF jsonb_typeof(v_timer_cfg->'mockTotalDurationSeconds') <> 'number' THEN
        RAISE EXCEPTION 'Invalid mockTotalDurationSeconds: expected numeric seconds';
      END IF;
      v_mock_sec := (v_timer_cfg->>'mockTotalDurationSeconds')::numeric;
      IF v_mock_sec <> floor(v_mock_sec) OR v_mock_sec < 60 OR v_mock_sec > 21600 THEN
        RAISE EXCEPTION 'Invalid mockTotalDurationSeconds: must be an integer between 60 and 21600 seconds';
      END IF;
    END IF;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.validate_custom_quiz_timer_state(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.validate_custom_quiz_timer_state(text, jsonb) TO authenticated;

-- 6. Update create_quiz_session with timer validation, question_count, and replay idempotency
CREATE OR REPLACE FUNCTION public.create_quiz_session(
  p_quiz_id uuid,
  p_user_id uuid,
  p_name text,
  p_created_at bigint,
  p_filters jsonb,
  p_mode text,
  p_state jsonb,
  p_questions public.quiz_question_input[]
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_caller_id uuid := auth.uid();
  v_q_count integer := COALESCE(array_length(p_questions, 1), 0);
  q public.quiz_question_input;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller must be authenticated';
  END IF;

  IF p_user_id IS NOT NULL AND p_user_id <> v_caller_id THEN
    RAISE EXCEPTION 'Forbidden: Cannot create quiz sessions for another user';
  END IF;

  PERFORM public.validate_custom_quiz_timer_state(p_mode, p_state);

  INSERT INTO public.quiz_sessions (
    id,
    user_id,
    name,
    created_at,
    filters,
    mode,
    state,
    source_quiz_id,
    attempt_number,
    question_count
  ) VALUES (
    p_quiz_id,
    v_caller_id,
    p_name,
    p_created_at,
    COALESCE(p_filters, '{}'::jsonb),
    p_mode,
    p_state,
    NULL,
    1,
    v_q_count
  )
  ON CONFLICT (id) DO NOTHING;

  IF p_questions IS NOT NULL THEN
    FOREACH q IN ARRAY p_questions LOOP
      INSERT INTO public.quiz_session_questions (
        quiz_id,
        question_id,
        user_id,
        sort_order
      ) VALUES (
        p_quiz_id,
        q.question_id,
        v_caller_id,
        q.sort_order
      )
      ON CONFLICT (quiz_id, question_id) DO NOTHING;
    END LOOP;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_quiz_session(uuid, uuid, text, bigint, jsonb, text, jsonb, public.quiz_question_input[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_quiz_session(uuid, uuid, text, bigint, jsonb, text, jsonb, public.quiz_question_input[]) TO authenticated;

-- 7. New Storage-Efficient Retake RPC (0 bridge rows duplicated, SECURITY INVOKER respecting RLS!)
CREATE OR REPLACE FUNCTION public.retake_quiz_session(
  p_original_quiz_id uuid,
  p_retake_quiz_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_original public.quiz_sessions%ROWTYPE;
  v_existing public.quiz_sessions%ROWTYPE;
  v_root_id uuid;
  v_new_quiz_id uuid;
  v_q_count integer;
  v_next_attempt integer;
  v_base_name text;
  v_new_name text;
  v_created_at_ms bigint;
  v_raw_timer jsonb;
  v_timer_config jsonb;
  v_learning_mode text;
  v_learning_sec integer;
  v_mock_total_sec integer;
  v_quiz_time_remaining integer := 0;
  v_new_state jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller must be authenticated to retake a quiz';
  END IF;

  -- Idempotency check for offline queue replay with client-supplied p_retake_quiz_id
  IF p_retake_quiz_id IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.quiz_sessions
    WHERE id = p_retake_quiz_id
      AND user_id = v_user_id;

    IF FOUND THEN
      RETURN jsonb_build_object(
        'new_quiz_id', v_existing.id,
        'source_quiz_id', v_existing.source_quiz_id,
        'mode', v_existing.mode,
        'name', v_existing.name,
        'attempt_number', v_existing.attempt_number,
        'question_count', COALESCE(v_existing.question_count, 0),
        'created_at', v_existing.created_at,
        'timer_config', v_existing.state->'timerConfig',
        'state', v_existing.state
      );
    END IF;
  END IF;

  -- Verify original quiz belongs to caller and is not soft-deleted
  SELECT * INTO v_original
  FROM public.quiz_sessions
  WHERE id = p_original_quiz_id
    AND user_id = v_user_id
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original quiz not found or access denied';
  END IF;

  -- Flatten lineage to root quiz owning quiz_session_questions (works even if root was later soft-deleted)
  v_root_id := COALESCE(v_original.source_quiz_id, v_original.id);

  SELECT count(*)::integer INTO v_q_count
  FROM public.quiz_session_questions
  WHERE quiz_id = v_root_id
    AND user_id = v_user_id;

  IF COALESCE(v_q_count, 0) <= 0 THEN
    RAISE EXCEPTION 'Cannot retake quiz: no linked questions found';
  END IF;

  SELECT COALESCE(MAX(attempt_number), 1) + 1
  INTO v_next_attempt
  FROM public.quiz_sessions
  WHERE user_id = v_user_id
    AND (id = v_root_id OR source_quiz_id = v_root_id);

  -- Build clean attempt label without chained "(Retake) (Retake)" suffixes
  v_base_name := trim(
    regexp_replace(
      COALESCE(v_original.name, 'Custom Quiz'),
      '\s*(\(Retake(?:\s+#?\d+)?\)|\(Attempt\s+#?\d+\))\s*$',
      '',
      'gi'
    )
  );
  IF v_base_name = '' THEN
    v_base_name := 'Custom Quiz';
  END IF;
  v_new_name := v_base_name || ' (Attempt #' || v_next_attempt || ')';

  -- Preserve and sanitize timerConfig from original session
  v_raw_timer := CASE
    WHEN v_original.state IS NOT NULL AND jsonb_typeof(v_original.state->'timerConfig') = 'object'
      THEN v_original.state->'timerConfig'
    ELSE NULL
  END;

  IF v_original.mode IN ('mock', 'god') THEN
    v_mock_total_sec := NULL;
    IF v_raw_timer IS NOT NULL
      AND v_raw_timer ? 'mockTotalDurationSeconds'
      AND jsonb_typeof(v_raw_timer->'mockTotalDurationSeconds') = 'number'
    THEN
      v_mock_total_sec := floor((v_raw_timer->>'mockTotalDurationSeconds')::numeric)::integer;
    END IF;

    IF v_mock_total_sec IS NULL OR v_mock_total_sec < 60 OR v_mock_total_sec > 21600 THEN
      v_mock_total_sec := GREATEST(60, CEIL((v_q_count * 30.0) / 60.0)::integer * 60);
    END IF;

    v_quiz_time_remaining := v_mock_total_sec;
    v_timer_config := jsonb_build_object(
      'mockTotalDurationSeconds', v_mock_total_sec
    );
  ELSE
    v_learning_mode := COALESCE(v_raw_timer->>'learningTimerMode', 'untimed');
    IF v_learning_mode = 'per_question'
      AND v_raw_timer ? 'learningSecondsPerQuestion'
      AND jsonb_typeof(v_raw_timer->'learningSecondsPerQuestion') = 'number'
    THEN
      v_learning_sec := floor((v_raw_timer->>'learningSecondsPerQuestion')::numeric)::integer;
      IF v_learning_sec >= 15 AND v_learning_sec <= 1800 THEN
        v_timer_config := jsonb_build_object(
          'learningTimerMode', 'per_question',
          'learningSecondsPerQuestion', v_learning_sec
        );
      ELSE
        v_timer_config := jsonb_build_object(
          'learningTimerMode', 'untimed',
          'learningSecondsPerQuestion', NULL
        );
      END IF;
    ELSE
      v_timer_config := jsonb_build_object(
        'learningTimerMode', 'untimed',
        'learningSecondsPerQuestion', NULL
      );
    END IF;
    v_quiz_time_remaining := 0;
  END IF;

  v_new_quiz_id := COALESCE(p_retake_quiz_id, gen_random_uuid());
  v_created_at_ms := (extract(epoch FROM now()) * 1000)::bigint;

  v_new_state := jsonb_build_object(
    'currentQuestionIndex', 0,
    'score', 0,
    'answers', '{}'::jsonb,
    'timeTaken', '{}'::jsonb,
    'remainingTimes', '{}'::jsonb,
    'quizTimeRemaining', v_quiz_time_remaining,
    'bookmarks', '[]'::jsonb,
    'markedForReview', '[]'::jsonb,
    'hiddenOptions', '{}'::jsonb,
    'isPaused', false,
    'status', 'quiz',
    'mode', v_original.mode,
    'quizId', v_new_quiz_id,
    'quizName', v_new_name,
    'sourceQuizId', v_root_id,
    'attemptNumber', v_next_attempt,
    'questionCount', v_q_count,
    'timerConfig', v_timer_config,
    'filters', COALESCE(v_original.filters, '{}'::jsonb),
    'last_updated', v_created_at_ms
  );

  PERFORM public.validate_custom_quiz_timer_state(v_original.mode, v_new_state);

  -- Insert ONLY 1 lightweight row in quiz_sessions; ZERO rows in quiz_session_questions!
  INSERT INTO public.quiz_sessions (
    id,
    user_id,
    name,
    created_at,
    filters,
    mode,
    state,
    status,
    completed_at,
    source_quiz_id,
    attempt_number,
    question_count
  ) VALUES (
    v_new_quiz_id,
    v_user_id,
    v_new_name,
    v_created_at_ms,
    COALESCE(v_original.filters, '{}'::jsonb),
    v_original.mode,
    v_new_state,
    'quiz',
    NULL,
    v_root_id,
    v_next_attempt,
    v_q_count
  );

  RETURN jsonb_build_object(
    'new_quiz_id', v_new_quiz_id,
    'source_quiz_id', v_root_id,
    'mode', v_original.mode,
    'name', v_new_name,
    'attempt_number', v_next_attempt,
    'question_count', v_q_count,
    'created_at', v_created_at_ms,
    'timer_config', v_timer_config,
    'state', v_new_state
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.retake_quiz_session(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retake_quiz_session(uuid, uuid) TO authenticated;

-- 8. Update clone_shared_quiz so sharing a retaken quiz resolves root questions & preserves timerConfig
CREATE OR REPLACE FUNCTION public.clone_shared_quiz(
  p_original_quiz_id uuid,
  p_name_suffix text DEFAULT ' (Shared)'::text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_new_quiz_id uuid;
  v_original_quiz public.quiz_sessions%ROWTYPE;
  v_root_id uuid;
  v_q_count integer;
  v_user_id uuid := auth.uid();
  v_raw_timer jsonb;
  v_mock_total_sec integer := 0;
  v_new_state jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User must be authenticated to clone a quiz';
  END IF;

  SELECT * INTO v_original_quiz
  FROM public.quiz_sessions
  WHERE id = p_original_quiz_id
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original quiz not found';
  END IF;

  IF v_original_quiz.user_id = v_user_id THEN
    RETURN json_build_object(
      'new_quiz_id', p_original_quiz_id,
      'mode', v_original_quiz.mode
    );
  END IF;

  v_root_id := COALESCE(v_original_quiz.source_quiz_id, v_original_quiz.id);

  SELECT count(*)::integer INTO v_q_count
  FROM public.quiz_session_questions
  WHERE quiz_id = v_root_id;

  v_raw_timer := CASE
    WHEN v_original_quiz.state IS NOT NULL AND jsonb_typeof(v_original_quiz.state->'timerConfig') = 'object'
      THEN v_original_quiz.state->'timerConfig'
    ELSE NULL
  END;

  IF v_original_quiz.mode IN ('mock', 'god') THEN
    IF v_raw_timer IS NOT NULL
      AND v_raw_timer ? 'mockTotalDurationSeconds'
      AND jsonb_typeof(v_raw_timer->'mockTotalDurationSeconds') = 'number'
    THEN
      v_mock_total_sec := LEAST(21600, GREATEST(60, floor((v_raw_timer->>'mockTotalDurationSeconds')::numeric)::integer));
    ELSE
      v_mock_total_sec := GREATEST(60, CEIL((GREATEST(1, COALESCE(v_q_count, 1)) * 30.0) / 60.0)::integer * 60);
    END IF;
  END IF;

  v_new_quiz_id := gen_random_uuid();

  v_new_state := jsonb_build_object(
    'currentQuestionIndex', 0,
    'score', 0,
    'answers', '{}'::jsonb,
    'timeTaken', '{}'::jsonb,
    'remainingTimes', '{}'::jsonb,
    'quizTimeRemaining', v_mock_total_sec,
    'bookmarks', '[]'::jsonb,
    'markedForReview', '[]'::jsonb,
    'hiddenOptions', '{}'::jsonb,
    'isPaused', false,
    'status', 'quiz',
    'mode', v_original_quiz.mode,
    'quizId', v_new_quiz_id,
    'questionCount', COALESCE(v_q_count, 0)
  );

  IF v_raw_timer IS NOT NULL THEN
    v_new_state := v_new_state || jsonb_build_object('timerConfig', v_raw_timer);
  END IF;

  INSERT INTO public.quiz_sessions (
    id,
    user_id,
    name,
    created_at,
    filters,
    mode,
    state,
    source_quiz_id,
    attempt_number,
    question_count
  ) VALUES (
    v_new_quiz_id,
    v_user_id,
    v_original_quiz.name || p_name_suffix,
    (extract(epoch FROM now()) * 1000)::bigint,
    v_original_quiz.filters,
    v_original_quiz.mode,
    v_new_state,
    NULL,
    1,
    COALESCE(v_q_count, 0)
  );

  INSERT INTO public.quiz_session_questions (
    quiz_id,
    question_id,
    user_id,
    sort_order
  )
  SELECT
    v_new_quiz_id,
    question_id,
    v_user_id,
    sort_order
  FROM public.quiz_session_questions
  WHERE quiz_id = v_root_id;

  RETURN json_build_object(
    'new_quiz_id', v_new_quiz_id,
    'mode', v_original_quiz.mode
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.clone_shared_quiz(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clone_shared_quiz(uuid, text) TO authenticated;
