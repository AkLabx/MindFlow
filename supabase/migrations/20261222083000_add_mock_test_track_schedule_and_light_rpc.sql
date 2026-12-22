-- Migration: Add explicit track_key and schedule_day columns on public.mock_tests,
-- add SECURITY INVOKER light-payload get_series_published_tests_summary RPC (omitting question_ids),
-- and expose track_key / schedule_day in get_series_upcoming_tests_preview.

ALTER TABLE public.mock_tests
  ADD COLUMN IF NOT EXISTS track_key text,
  ADD COLUMN IF NOT EXISTS schedule_day integer;

ALTER TABLE public.mock_tests
  DROP CONSTRAINT IF EXISTS mock_tests_track_key_check,
  ADD CONSTRAINT mock_tests_track_key_check
    CHECK (track_key IS NULL OR track_key = ANY (ARRAY['rc'::text, 'lit'::text, 'grammar'::text, 'gs'::text, 'science'::text, 'math'::text, 'full_mock'::text, 'other'::text]));

ALTER TABLE public.mock_tests
  DROP CONSTRAINT IF EXISTS mock_tests_schedule_day_check,
  ADD CONSTRAINT mock_tests_schedule_day_check
    CHECK (schedule_day IS NULL OR (schedule_day >= 1 AND schedule_day <= 365));

CREATE INDEX IF NOT EXISTS idx_mock_tests_series_track_day
  ON public.mock_tests (series_id, track_key, schedule_day)
  WHERE track_key IS NOT NULL OR schedule_day IS NOT NULL;

DROP FUNCTION IF EXISTS public.get_series_published_tests_summary(uuid);
CREATE FUNCTION public.get_series_published_tests_summary(p_series_id uuid)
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
  live_start_at timestamp with time zone,
  live_end_at timestamp with time zone,
  release_date timestamp with time zone,
  expiry_date timestamp with time zone,
  created_at timestamp with time zone,
  shift_slot text,
  shift_timing text,
  track_key text,
  schedule_day integer
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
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
  WHERE t.series_id = p_series_id
    AND t.is_published = true
    AND ts.is_published = true
    AND ec.is_active = true
  ORDER BY
    t.display_order ASC NULLS LAST,
    t.created_at DESC;
$function$;

REVOKE ALL ON FUNCTION public.get_series_published_tests_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_series_published_tests_summary(uuid) TO authenticated;

DROP FUNCTION IF EXISTS public.get_series_upcoming_tests_preview(uuid);
CREATE FUNCTION public.get_series_upcoming_tests_preview(p_series_id uuid DEFAULT NULL::uuid)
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
  is_free_demo boolean,
  release_date timestamp with time zone,
  expiry_date timestamp with time zone,
  shift_slot text,
  shift_timing text,
  track_key text,
  schedule_day integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_caller_id uuid := (SELECT auth.uid());
BEGIN
  IF v_caller_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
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
    t.is_free_demo,
    t.release_date,
    t.expiry_date,
    t.shift_slot,
    t.shift_timing,
    t.track_key,
    t.schedule_day
  FROM public.mock_tests t
  INNER JOIN public.mock_series ts ON ts.id = t.series_id
  INNER JOIN public.mock_categories ec ON ec.id = ts.category_id
  WHERE t.is_published = true
    AND ts.is_published = true
    AND ec.is_active = true
    AND t.release_date IS NOT NULL
    AND t.release_date > now()
    AND (t.expiry_date IS NULL OR t.expiry_date > now())
    AND (p_series_id IS NULL OR t.series_id = p_series_id)
  ORDER BY
    t.display_order ASC NULLS LAST,
    t.release_date ASC,
    t.created_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_series_upcoming_tests_preview(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_series_upcoming_tests_preview(uuid) TO authenticated;
