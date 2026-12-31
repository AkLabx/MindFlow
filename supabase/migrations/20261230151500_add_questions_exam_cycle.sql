-- Add nullable exam_cycle column to public.questions for cycle-based exams (e.g., BPSC CCE Prelims)
-- Backward-compatible: non-BPSC exams remain NULL.
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS exam_cycle text;

CREATE INDEX IF NOT EXISTS idx_questions_exam_cycle_active
  ON public.questions ("examName", exam_cycle)
  WHERE deleted_at IS NULL AND exam_cycle IS NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.questions'::regclass
      AND conname = 'questions_exam_cycle_clean_check'
  ) THEN
    ALTER TABLE public.questions
      ADD CONSTRAINT questions_exam_cycle_clean_check
      CHECK (
        exam_cycle IS NULL OR (
          exam_cycle = btrim(exam_cycle) AND exam_cycle <> ''
        )
      ) NOT VALID;
  END IF;
END $$;
