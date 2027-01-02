-- Enforce strict English-only stem/options at the Postgres layer for active English-subject rows.
-- Hindi remains allowed in explanation_v4, options_why_wrong, and legacy explanation.
ALTER TABLE public.questions
ADD CONSTRAINT questions_english_no_hi_stem_check
CHECK (
  deleted_at IS NOT NULL
  OR subject <> 'English'
  OR (question_hi IS NULL AND options_hi IS NULL)
);
