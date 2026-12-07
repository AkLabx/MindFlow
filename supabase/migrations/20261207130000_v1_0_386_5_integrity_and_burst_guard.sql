-- MindFlow v1.0.386.5 (SOTA #5 / Security #28)
-- Non-destructive server-side mock attempt score bounds & bot-plausibility guard
-- Preserves all existing attempt rows, offline replays, and Instant Mode policies (DEC-0055).

ALTER TABLE public.mock_test_attempts
  ADD COLUMN IF NOT EXISTS integrity_flagged BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.mock_test_attempts.integrity_flagged IS
  'Set automatically by guard_mock_attempt_integrity() when a completed attempt exhibits statistically impossible speed/score tampering; excludes bots from ranked leaderboards without blocking legitimate user saves.';

CREATE OR REPLACE FUNCTION public.guard_mock_attempt_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_total_marks NUMERIC;
  v_negative_marks NUMERIC;
  v_total_questions INTEGER;
  v_min_score NUMERIC;
  v_answered_count INTEGER := 0;
BEGIN
  IF NEW.status = 'completed' THEN
    SELECT
      COALESCE(mt.total_marks, 200),
      ABS(COALESCE(mt.negative_marks, 0)),
      COALESCE(array_length(mt.question_ids, 1), 0)
    INTO v_total_marks, v_negative_marks, v_total_questions
    FROM public.mock_tests mt
    WHERE mt.id = NEW.test_id;

    IF FOUND THEN
      v_min_score := -1 * GREATEST(v_total_questions, 1) * GREATEST(v_negative_marks, 0);

      -- Clamp impossible out-of-range scores forged via tampered client payloads
      IF NEW.score IS NOT NULL THEN
        IF NEW.score > (v_total_marks + 0.01) THEN
          NEW.score := v_total_marks;
          NEW.integrity_flagged := TRUE;
        ELSIF NEW.score < (v_min_score - 0.01) THEN
          NEW.score := v_min_score;
          NEW.integrity_flagged := TRUE;
        END IF;
      END IF;

      -- Clamp accuracy strictly to [0, 100]
      IF NEW.accuracy IS NOT NULL THEN
        NEW.accuracy := LEAST(100, GREATEST(0, NEW.accuracy));
      END IF;

      -- Flag statistically impossible speed-bot submissions (>= 50 answered Qs in < 15s at >= 80% accuracy)
      IF NEW.answers IS NOT NULL AND jsonb_typeof(NEW.answers) = 'object' THEN
        SELECT COUNT(*) INTO v_answered_count
        FROM jsonb_object_keys(NEW.answers) AS k
        WHERE k <> '__cbt_meta';
      END IF;

      IF v_answered_count >= 50
         AND COALESCE(NEW.time_taken_seconds, 0) > 0
         AND COALESCE(NEW.time_taken_seconds, 0) < 15
         AND COALESCE(NEW.accuracy, 0) >= 80 THEN
        NEW.integrity_flagged := TRUE;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_mock_attempt_integrity() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_mock_attempt_integrity ON public.mock_test_attempts;
CREATE TRIGGER trg_guard_mock_attempt_integrity
  BEFORE INSERT OR UPDATE ON public.mock_test_attempts
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_mock_attempt_integrity();

-- Update get_test_leaderboard & get_mock_test_leaderboard to exclude integrity-flagged bot attempts
CREATE OR REPLACE FUNCTION public.get_test_leaderboard(
  p_test_id UUID,
  p_limit INTEGER DEFAULT 50
)
RETURNS TABLE (
  rank BIGINT,
  user_id UUID,
  full_name TEXT,
  avatar_url TEXT,
  score NUMERIC,
  accuracy NUMERIC,
  time_taken_seconds INTEGER,
  completed_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH best_attempts AS (
    SELECT DISTINCT ON (a.user_id)
      a.user_id,
      a.score,
      a.accuracy,
      a.time_taken_seconds,
      a.completed_at
    FROM public.mock_test_attempts a
    WHERE a.test_id = p_test_id
      AND a.status = 'completed'
      AND COALESCE(a.attempt_mode, 'mock') = 'mock'
      AND COALESCE(a.integrity_flagged, FALSE) = FALSE
    ORDER BY
      a.user_id,
      a.score DESC NULLS LAST,
      a.time_taken_seconds ASC NULLS LAST,
      a.completed_at ASC NULLS LAST
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        b.score DESC NULLS LAST,
        b.time_taken_seconds ASC NULLS LAST,
        b.completed_at ASC NULLS LAST
    ) AS rank,
    b.user_id,
    COALESCE(NULLIF(TRIM(p.full_name), ''), '@' || NULLIF(TRIM(p.username), ''), 'Aspirant') AS full_name,
    p.avatar_url,
    b.score,
    b.accuracy,
    b.time_taken_seconds,
    b.completed_at
  FROM best_attempts b
  LEFT JOIN public.public_profiles p ON p.id = b.user_id
  ORDER BY rank
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
$$;

REVOKE ALL ON FUNCTION public.get_test_leaderboard(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_test_leaderboard(UUID, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_mock_test_leaderboard(
  p_test_id UUID,
  p_limit INTEGER DEFAULT 50
)
RETURNS TABLE (
  rank BIGINT,
  user_id UUID,
  full_name TEXT,
  avatar_url TEXT,
  score NUMERIC,
  accuracy NUMERIC,
  time_taken_seconds INTEGER,
  completed_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT * FROM public.get_test_leaderboard(p_test_id, p_limit);
$$;

REVOKE ALL ON FUNCTION public.get_mock_test_leaderboard(UUID, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_mock_test_leaderboard(UUID, INTEGER) TO authenticated;
