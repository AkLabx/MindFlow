-- Migration: Fix metadata RLS bypass, exam-aware student-exact dashboard counts,
-- subTopic empty-string normalization, and defensive difficulty CHECK constraint.
-- Safe & non-destructive: modifies zero row data in public.questions.

-- 1. Defensive difficulty CHECK constraint (allows NULL for draft/soft-deleted rows,
--    blocks invalid casing/typos like 'easy' or 'Hard ').
ALTER TABLE public.questions
  DROP CONSTRAINT IF EXISTS questions_difficulty_check;

ALTER TABLE public.questions
  ADD CONSTRAINT questions_difficulty_check
  CHECK (difficulty IS NULL OR difficulty IN ('Easy', 'Medium', 'Hard'));

-- 2. Fix get_subject_topics_summary to normalize NULL and empty/whitespace subTopic -> 'General'
CREATE OR REPLACE FUNCTION public.get_subject_topics_summary(p_subject text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_result JSONB;
BEGIN
  SELECT jsonb_object_agg(
    topic,
    jsonb_build_object(
      'total', total_count,
      'subtopics', subtopics_map
    )
  )
  INTO v_result
  FROM (
    SELECT
      topic,
      sum(cnt)::int AS total_count,
      jsonb_object_agg(sub_topic_norm, cnt) AS subtopics_map
    FROM (
      SELECT
        trim(topic) AS topic,
        COALESCE(NULLIF(trim("subTopic"), ''), 'General') AS sub_topic_norm,
        count(*)::int AS cnt
      FROM public.questions
      WHERE trim(subject) = trim(p_subject)
        AND deleted_at IS NULL
        AND topic IS NOT NULL
        AND trim(topic) <> ''
      GROUP BY trim(topic), COALESCE(NULLIF(trim("subTopic"), ''), 'General')
    ) sub_counts
    GROUP BY topic
  ) topic_counts;

  RETURN COALESCE(v_result, '{}'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_subject_topics_summary(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_subject_topics_summary(text) TO authenticated;

-- 3. Upgrade get_dashboard_subject_counts to accept optional p_exam_names text[] DEFAULT NULL
--    and subtract caller-restricted future/paid mock questions so Dashboard totals match
--    student RLS playability (in ~2ms using subject_metadata_cache + restricted UUID set).
DROP FUNCTION IF EXISTS public.get_dashboard_subject_counts();

CREATE OR REPLACE FUNCTION public.get_dashboard_subject_counts(
  p_exam_names text[] DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_is_privileged boolean;
  v_restricted_ids uuid[];
  v_exam_filter text[];
  v_result jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller must be authenticated';
  END IF;

  v_is_privileged :=
    COALESCE((SELECT public.is_admin()), false)
    OR COALESCE((SELECT public.has_role('content_creator'::public.app_role)), false);

  v_restricted_ids := CASE
    WHEN v_is_privileged THEN '{}'::uuid[]
    ELSE COALESCE((SELECT public.get_restricted_question_ids_for_caller()), '{}'::uuid[])
  END;

  IF p_exam_names IS NOT NULL AND cardinality(p_exam_names) > 0 THEN
    SELECT array_agg(DISTINCT lower(trim(x)))
    INTO v_exam_filter
    FROM unnest(p_exam_names) AS x
    WHERE trim(x) <> '';
  ELSE
    v_exam_filter := NULL;
  END IF;

  WITH base_counts AS (
    SELECT
      smc.subject,
      CASE
        WHEN v_exam_filter IS NULL THEN smc.active_count::int
        ELSE COALESCE((
          SELECT sum((kv.value)::int)::int
          FROM jsonb_each_text(COALESCE(smc.exam_counts, '{}'::jsonb)) AS kv(key, value)
          WHERE lower(trim(kv.key)) = ANY(v_exam_filter)
        ), 0)
      END AS base_cnt
    FROM public.subject_metadata_cache smc
  ),
  restricted_counts AS (
    SELECT
      q.subject,
      count(*)::int AS rest_cnt
    FROM public.questions q
    WHERE cardinality(v_restricted_ids) > 0
      AND q.id = ANY(v_restricted_ids)
      AND q.deleted_at IS NULL
      AND (
        v_exam_filter IS NULL
        OR lower(trim(COALESCE(q."examName", ''))) = ANY(v_exam_filter)
      )
    GROUP BY q.subject
  ),
  final_counts AS (
    SELECT
      b.subject,
      GREATEST(b.base_cnt - COALESCE(r.rest_cnt, 0), 0)::int AS net_cnt
    FROM base_counts b
    LEFT JOIN restricted_counts r ON r.subject = b.subject
  )
  SELECT COALESCE(
    jsonb_object_agg(subject, net_cnt) FILTER (WHERE net_cnt > 0),
    '{}'::jsonb
  )
  INTO v_result
  FROM final_counts;

  RETURN COALESCE(v_result, '{}'::jsonb);
END;
$function$;

REVOKE ALL ON FUNCTION public.get_dashboard_subject_counts(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_subject_counts(text[]) TO authenticated;

-- 4. Fix BOTH overloads of get_filtered_quiz_metadata so non-privileged students never
--    receive restricted future/paid mock questions in IndexedDB quiz_metadata_cache, while
--    preserving deleted_question_logs tombstone pruning for delta sync.
CREATE OR REPLACE FUNCTION public.get_filtered_quiz_metadata(
  p_last_sync_at timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS TABLE(
  id uuid,
  v1_id text,
  subject text,
  topic text,
  "subTopic" text,
  "examName" text,
  "examYear" integer,
  "examDateShift" text,
  difficulty text,
  "questionType" text,
  tags text[],
  updated_at timestamp with time zone,
  deleted_at timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_is_privileged boolean;
  v_restricted_ids uuid[];
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller must be authenticated';
  END IF;

  v_is_privileged :=
    COALESCE((SELECT public.is_admin()), false)
    OR COALESCE((SELECT public.has_role('content_creator'::public.app_role)), false);

  v_restricted_ids := CASE
    WHEN v_is_privileged THEN '{}'::uuid[]
    ELSE COALESCE((SELECT public.get_restricted_question_ids_for_caller()), '{}'::uuid[])
  END;

  IF p_last_sync_at IS NULL THEN
    RETURN QUERY
    SELECT
      q.id, q.v1_id, q.subject, q.topic, q."subTopic",
      q."examName", q."examYear", q."examDateShift",
      q.difficulty, q."questionType", q.tags, q.updated_at, q.deleted_at
    FROM public.questions q
    WHERE q.deleted_at IS NULL
      AND (
        v_is_privileged
        OR cardinality(v_restricted_ids) = 0
        OR NOT (q.id = ANY(v_restricted_ids))
      )
    ORDER BY q.updated_at ASC, q.id ASC;
  ELSE
    RETURN QUERY
    SELECT
      sub.id, sub.v1_id, sub.subject, sub.topic, sub."subTopic",
      sub."examName", sub."examYear", sub."examDateShift",
      sub.difficulty, sub."questionType", sub.tags, sub.updated_at, sub.deleted_at
    FROM (
      SELECT
        q.id, q.v1_id, q.subject, q.topic, q."subTopic",
        q."examName", q."examYear", q."examDateShift",
        q.difficulty, q."questionType", q.tags, q.updated_at, q.deleted_at
      FROM public.questions q
      WHERE q.updated_at > p_last_sync_at
        AND q.deleted_at IS NULL
        AND (
          v_is_privileged
          OR cardinality(v_restricted_ids) = 0
          OR NOT (q.id = ANY(v_restricted_ids))
        )

      UNION ALL

      SELECT
        q.id,
        NULL::TEXT AS v1_id,
        NULL::TEXT AS subject,
        NULL::TEXT AS topic,
        NULL::TEXT AS "subTopic",
        NULL::TEXT AS "examName",
        NULL::INTEGER AS "examYear",
        NULL::TEXT AS "examDateShift",
        NULL::TEXT AS difficulty,
        NULL::TEXT AS "questionType",
        NULL::TEXT[] AS tags,
        q.updated_at,
        q.deleted_at
      FROM public.questions q
      WHERE q.updated_at > p_last_sync_at
        AND q.deleted_at IS NOT NULL

      UNION ALL

      SELECT
        t.id,
        NULL::TEXT AS v1_id,
        NULL::TEXT AS subject,
        NULL::TEXT AS topic,
        NULL::TEXT AS "subTopic",
        NULL::TEXT AS "examName",
        NULL::INTEGER AS "examYear",
        NULL::TEXT AS "examDateShift",
        NULL::TEXT AS difficulty,
        NULL::TEXT AS "questionType",
        NULL::TEXT[] AS tags,
        t.deleted_at AS updated_at,
        t.deleted_at
      FROM public.deleted_question_logs t
      WHERE t.deleted_at > p_last_sync_at
    ) sub
    ORDER BY sub.updated_at ASC, sub.id ASC;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_filtered_quiz_metadata(timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_filtered_quiz_metadata(timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_filtered_quiz_metadata(
  p_last_sync_at timestamp with time zone,
  p_after_updated_at timestamp with time zone,
  p_after_id uuid,
  p_limit integer DEFAULT 1000
)
RETURNS TABLE(
  id uuid,
  v1_id text,
  subject text,
  topic text,
  "subTopic" text,
  "examName" text,
  "examYear" integer,
  "examDateShift" text,
  difficulty text,
  "questionType" text,
  tags text[],
  updated_at timestamp with time zone,
  deleted_at timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 1000), 1), 2000);
  v_after_id uuid := COALESCE(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid);
  v_is_privileged boolean;
  v_restricted_ids uuid[];
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Caller must be authenticated';
  END IF;

  v_is_privileged :=
    COALESCE((SELECT public.is_admin()), false)
    OR COALESCE((SELECT public.has_role('content_creator'::public.app_role)), false);

  v_restricted_ids := CASE
    WHEN v_is_privileged THEN '{}'::uuid[]
    ELSE COALESCE((SELECT public.get_restricted_question_ids_for_caller()), '{}'::uuid[])
  END;

  IF p_last_sync_at IS NULL THEN
    IF p_after_updated_at IS NULL THEN
      RETURN QUERY
      SELECT
        q.id, q.v1_id, q.subject, q.topic, q."subTopic",
        q."examName", q."examYear", q."examDateShift",
        q.difficulty, q."questionType", q.tags, q.updated_at, q.deleted_at
      FROM public.questions q
      WHERE q.deleted_at IS NULL
        AND (
          v_is_privileged
          OR cardinality(v_restricted_ids) = 0
          OR NOT (q.id = ANY(v_restricted_ids))
        )
      ORDER BY q.updated_at ASC, q.id ASC
      LIMIT v_limit;
    ELSE
      RETURN QUERY
      SELECT
        q.id, q.v1_id, q.subject, q.topic, q."subTopic",
        q."examName", q."examYear", q."examDateShift",
        q.difficulty, q."questionType", q.tags, q.updated_at, q.deleted_at
      FROM public.questions q
      WHERE q.deleted_at IS NULL
        AND (
          v_is_privileged
          OR cardinality(v_restricted_ids) = 0
          OR NOT (q.id = ANY(v_restricted_ids))
        )
        AND (q.updated_at, q.id) > (p_after_updated_at, v_after_id)
      ORDER BY q.updated_at ASC, q.id ASC
      LIMIT v_limit;
    END IF;
  ELSE
    IF p_after_updated_at IS NULL THEN
      RETURN QUERY
      SELECT
        sub.id, sub.v1_id, sub.subject, sub.topic, sub."subTopic",
        sub."examName", sub."examYear", sub."examDateShift",
        sub.difficulty, sub."questionType", sub.tags, sub.updated_at, sub.deleted_at
      FROM (
        SELECT
          q.id, q.v1_id, q.subject, q.topic, q."subTopic",
          q."examName", q."examYear", q."examDateShift",
          q.difficulty, q."questionType", q.tags, q.updated_at, q.deleted_at
        FROM public.questions q
        WHERE q.updated_at > p_last_sync_at
          AND q.deleted_at IS NULL
          AND (
            v_is_privileged
            OR cardinality(v_restricted_ids) = 0
            OR NOT (q.id = ANY(v_restricted_ids))
          )

        UNION ALL

        SELECT
          q.id,
          NULL::TEXT AS v1_id,
          NULL::TEXT AS subject,
          NULL::TEXT AS topic,
          NULL::TEXT AS "subTopic",
          NULL::TEXT AS "examName",
          NULL::INTEGER AS "examYear",
          NULL::TEXT AS "examDateShift",
          NULL::TEXT AS difficulty,
          NULL::TEXT AS "questionType",
          NULL::TEXT[] AS tags,
          q.updated_at,
          q.deleted_at
        FROM public.questions q
        WHERE q.updated_at > p_last_sync_at
          AND q.deleted_at IS NOT NULL

        UNION ALL

        SELECT
          t.id,
          NULL::TEXT AS v1_id,
          NULL::TEXT AS subject,
          NULL::TEXT AS topic,
          NULL::TEXT AS "subTopic",
          NULL::TEXT AS "examName",
          NULL::INTEGER AS "examYear",
          NULL::TEXT AS "examDateShift",
          NULL::TEXT AS difficulty,
          NULL::TEXT AS "questionType",
          NULL::TEXT[] AS tags,
          t.deleted_at AS updated_at,
          t.deleted_at
        FROM public.deleted_question_logs t
        WHERE t.deleted_at > p_last_sync_at
      ) sub
      ORDER BY sub.updated_at ASC, sub.id ASC
      LIMIT v_limit;
    ELSE
      RETURN QUERY
      SELECT
        sub.id, sub.v1_id, sub.subject, sub.topic, sub."subTopic",
        sub."examName", sub."examYear", sub."examDateShift",
        sub.difficulty, sub."questionType", sub.tags, sub.updated_at, sub.deleted_at
      FROM (
        SELECT
          q.id, q.v1_id, q.subject, q.topic, q."subTopic",
          q."examName", q."examYear", q."examDateShift",
          q.difficulty, q."questionType", q.tags, q.updated_at, q.deleted_at
        FROM public.questions q
        WHERE q.updated_at > p_last_sync_at
          AND q.deleted_at IS NULL
          AND (
            v_is_privileged
            OR cardinality(v_restricted_ids) = 0
            OR NOT (q.id = ANY(v_restricted_ids))
          )

        UNION ALL

        SELECT
          q.id,
          NULL::TEXT AS v1_id,
          NULL::TEXT AS subject,
          NULL::TEXT AS topic,
          NULL::TEXT AS "subTopic",
          NULL::TEXT AS "examName",
          NULL::INTEGER AS "examYear",
          NULL::TEXT AS "examDateShift",
          NULL::TEXT AS difficulty,
          NULL::TEXT AS "questionType",
          NULL::TEXT[] AS tags,
          q.updated_at,
          q.deleted_at
        FROM public.questions q
        WHERE q.updated_at > p_last_sync_at
          AND q.deleted_at IS NOT NULL

        UNION ALL

        SELECT
          t.id,
          NULL::TEXT AS v1_id,
          NULL::TEXT AS subject,
          NULL::TEXT AS topic,
          NULL::TEXT AS "subTopic",
          NULL::TEXT AS "examName",
          NULL::INTEGER AS "examYear",
          NULL::TEXT AS "examDateShift",
          NULL::TEXT AS difficulty,
          NULL::TEXT AS "questionType",
          NULL::TEXT[] AS tags,
          t.deleted_at AS updated_at,
          t.deleted_at
        FROM public.deleted_question_logs t
        WHERE t.deleted_at > p_last_sync_at
      ) sub
      WHERE (sub.updated_at, sub.id) > (p_after_updated_at, v_after_id)
      ORDER BY sub.updated_at ASC, sub.id ASC
      LIMIT v_limit;
    END IF;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_filtered_quiz_metadata(timestamptz, timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_filtered_quiz_metadata(timestamptz, timestamptz, uuid, integer) TO authenticated;
