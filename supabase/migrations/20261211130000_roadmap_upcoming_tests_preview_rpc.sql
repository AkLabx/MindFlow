-- MindFlow: Secure Roadmap Lock View preview RPC for scheduled upcoming mock tests.
-- Returns schedule & metadata for tests with release_date > now() without exposing question_ids or sections.

CREATE OR REPLACE FUNCTION public.get_series_upcoming_tests_preview(
  p_series_id uuid DEFAULT NULL
)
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
  shift_timing text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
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
    t.shift_timing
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
GRANT EXECUTE ON FUNCTION public.get_series_upcoming_tests_preview(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
