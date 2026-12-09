-- MindFlow v1.0.386.8.1: BPSC TRE Part-Wise Fixed-Order Exam Blueprint, Paper Metadata & Qualifying+Merit Leaderboard

-- 1. Optional official booklet paper ordering columns on public.questions
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS paper_part text,
  ADD COLUMN IF NOT EXISTS paper_question_no integer,
  ADD COLUMN IF NOT EXISTS paper_label text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'questions_paper_question_no_check'
      AND conrelid = 'public.questions'::regclass
  ) THEN
    ALTER TABLE public.questions
      ADD CONSTRAINT questions_paper_question_no_check
      CHECK (paper_question_no IS NULL OR (paper_question_no >= 1 AND paper_question_no <= 500));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_questions_exam_shift_paper_order
  ON public.questions ("examName", "examYear", "examDateShift", paper_question_no ASC, id ASC)
  WHERE deleted_at IS NULL AND paper_question_no IS NOT NULL;

COMMENT ON COLUMN public.questions.paper_part IS
  'Optional official booklet part/section name (e.g., Part-I: Language, Part-II: General Studies, Part-III: English Subject).';
COMMENT ON COLUMN public.questions.paper_question_no IS
  'Optional 1-based official booklet question serial number (1..500) for exact PYQ sequence restoration.';
COMMENT ON COLUMN public.questions.paper_label IS
  'Optional official booklet question label (e.g., E-1, H-9, U-9, B-9, Q.31).';

-- 2. Sectioned Blueprint & Qualifying+Merit scoring configuration on public.mock_tests
ALTER TABLE public.mock_tests
  ADD COLUMN IF NOT EXISTS sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS scoring_mode text NOT NULL DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS merit_total_marks numeric;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'mock_tests_sections_array_check'
      AND conrelid = 'public.mock_tests'::regclass
  ) THEN
    ALTER TABLE public.mock_tests
      ADD CONSTRAINT mock_tests_sections_array_check
      CHECK (jsonb_typeof(sections) = 'array');
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'mock_tests_scoring_mode_check'
      AND conrelid = 'public.mock_tests'::regclass
  ) THEN
    ALTER TABLE public.mock_tests
      ADD CONSTRAINT mock_tests_scoring_mode_check
      CHECK (scoring_mode IN ('standard', 'qualifying_plus_merit'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'mock_tests_merit_total_marks_check'
      AND conrelid = 'public.mock_tests'::regclass
  ) THEN
    ALTER TABLE public.mock_tests
      ADD CONSTRAINT mock_tests_merit_total_marks_check
      CHECK (merit_total_marks IS NULL OR merit_total_marks > 0);
  END IF;
END $$;

COMMENT ON COLUMN public.mock_tests.sections IS
  'Ordered section/part blueprint JSONB array (title, role: qualifying|merit|standard, qualifyingMinPercent/Marks, questionIds, optional languageTracks).';
COMMENT ON COLUMN public.mock_tests.scoring_mode IS
  'Evaluation policy: standard (single total) or qualifying_plus_merit (e.g., BPSC TRE Part-I qualifying >=30% + Part-II/III 120-mark merit).';
COMMENT ON COLUMN public.mock_tests.merit_total_marks IS
  'Optional merit denominator (e.g., 120 for BPSC TRE where 30 marks are qualifying only). NULL falls back to total_marks.';

-- 3. Track choice, qualifying flag, and section breakdown on public.mock_test_attempts
ALTER TABLE public.mock_test_attempts
  ADD COLUMN IF NOT EXISTS selected_language_track text,
  ADD COLUMN IF NOT EXISTS is_qualified boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS section_results jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'mock_test_attempts_section_results_check'
      AND conrelid = 'public.mock_test_attempts'::regclass
  ) THEN
    ALTER TABLE public.mock_test_attempts
      ADD CONSTRAINT mock_test_attempts_section_results_check
      CHECK (section_results IS NULL OR jsonb_typeof(section_results) IN ('array', 'object'));
  END IF;
END $$;

COMMENT ON COLUMN public.mock_test_attempts.selected_language_track IS
  'Optional Part-I language choice for multi-track papers (e.g., hindi, urdu, bengali).';
COMMENT ON COLUMN public.mock_test_attempts.is_qualified IS
  'True unless the candidate failed a mandatory qualifying section (e.g., BPSC TRE Part-I < 30%).';
COMMENT ON COLUMN public.mock_test_attempts.section_results IS
  'Per-section evaluation summary JSONB array (sectionId, title, role, score, maxMarks, correct, wrong, unanswered, qualified).';

-- 4. Upgrade get_test_leaderboard to rank Part-I qualified attempts ahead of non-qualified attempts while preserving exact live signature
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
      COALESCE(uta.is_qualified, true) AS is_qualified,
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
$function$;

REVOKE ALL ON FUNCTION public.get_test_leaderboard(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_test_leaderboard(uuid, integer) TO authenticated;
