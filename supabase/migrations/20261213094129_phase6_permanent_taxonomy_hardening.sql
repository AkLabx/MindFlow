-- ============================================================================
-- Migration: 20261213094129_phase6_permanent_taxonomy_hardening.sql
-- Consolidated repo record for remote migrations:
--   - 20261213093336_phase6_part1_questions_taxonomy_index_and_checks
--   - 20261213093347_phase6_part2_questions_taxonomy_fkey
--   - 20261213093728_phase6_part3a_harden_enforce_trigger
--   - 20261213093740_phase6_part3b_mastery_cascade_fns
--   - 20261213094129_phase6_part3c_mastery_cascade_triggers
-- Purpose:
--   1. Reconcile all remaining out-of-sync rows in public.user_question_mastery
--   2. Add full-table composite index idx_questions_taxonomy_tuple
--   3. Add CHECK constraint questions_taxonomy_completeness_check
--   4. Add Composite FK questions_taxonomy_fkey (ON UPDATE CASCADE ON DELETE RESTRICT)
--   5. Harden enforce_question_taxonomy_on_write() trigger (half-nulls, status gates, restores)
--   6. Add AFTER UPDATE cascade trigger on public.questions -> user_question_mastery
--      and BEFORE INSERT safeguard trigger on public.user_question_mastery
-- ============================================================================

-- 1. Reconcile all remaining out-of-sync rows in public.user_question_mastery
UPDATE public.user_question_mastery uqm
SET
  subject = q.subject,
  topic = q.topic,
  sub_topic = q."subTopic"
FROM public.questions q
WHERE uqm.question_id = q.id
  AND q.subject IS NOT NULL
  AND (
    uqm.subject IS DISTINCT FROM q.subject
    OR uqm.topic IS DISTINCT FROM q.topic
    OR uqm.sub_topic IS DISTINCT FROM q."subTopic"
  );

-- 2. Full-table composite index supporting FK validation & ON UPDATE CASCADE
CREATE INDEX IF NOT EXISTS idx_questions_taxonomy_tuple
  ON public.questions (subject, topic, "subTopic");

-- 3. Enforce strict all-or-none / status-gated completeness on public.questions
ALTER TABLE public.questions
  DROP CONSTRAINT IF EXISTS questions_taxonomy_completeness_check;

ALTER TABLE public.questions
  ADD CONSTRAINT questions_taxonomy_completeness_check CHECK (
    (topic IS NULL AND "subTopic" IS NULL AND status IN ('EXTRACTED', 'PENDING_REVIEW', 'REJECTED', 'FAILED'))
    OR
    (subject IS NOT NULL AND topic IS NOT NULL AND "subTopic" IS NOT NULL)
  ) NOT VALID;

ALTER TABLE public.questions
  VALIDATE CONSTRAINT questions_taxonomy_completeness_check;

-- 4. Lock public.questions (subject, topic, "subTopic") to public.question_taxonomy
ALTER TABLE public.questions
  DROP CONSTRAINT IF EXISTS questions_taxonomy_fkey;

ALTER TABLE public.questions
  ADD CONSTRAINT questions_taxonomy_fkey
  FOREIGN KEY (subject, topic, "subTopic")
  REFERENCES public.question_taxonomy (subject, topic, sub_topic)
  ON UPDATE CASCADE
  ON DELETE RESTRICT
  NOT VALID;

ALTER TABLE public.questions
  VALIDATE CONSTRAINT questions_taxonomy_fkey;

-- 5. Harden BEFORE INSERT OR UPDATE taxonomy trigger on public.questions
CREATE OR REPLACE FUNCTION public.enforce_question_taxonomy_on_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_should_check boolean := false;
    v_exists boolean := false;
    v_is_restoring boolean := false;
BEGIN
    -- Never allow half-filled or subjectless taxonomy tuples on any row (active or soft-deleted)
    IF (NEW.topic IS NULL) <> (NEW."subTopic" IS NULL)
       OR (NEW.subject IS NULL AND (NEW.topic IS NOT NULL OR NEW."subTopic" IS NOT NULL)) THEN
        RAISE EXCEPTION 'Half-filled taxonomy tuple is forbidden. Got (subject=%, topic=%, subTopic=%)',
            NEW.subject, NEW.topic, NEW."subTopic";
    END IF;

    IF TG_OP = 'UPDATE' THEN
        v_is_restoring := (OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL);
    END IF;

    IF TG_OP = 'INSERT' THEN
        v_should_check := true;
    ELSIF TG_OP = 'UPDATE' THEN
        v_should_check := (
            OLD.subject IS DISTINCT FROM NEW.subject
            OR OLD.topic IS DISTINCT FROM NEW.topic
            OR OLD."subTopic" IS DISTINCT FROM NEW."subTopic"
            OR OLD.status IS DISTINCT FROM NEW.status
            OR v_is_restoring
            OR (
                COALESCE(OLD.enrichment_progress->>'classification', 'false') <> 'true'
                AND COALESCE(NEW.enrichment_progress->>'classification', 'false') = 'true'
            )
        );
    END IF;

    IF v_should_check THEN
        -- Active lifecycle statuses (APPROVED, ENRICHMENT_PENDING, ENRICHING, ENRICHED, ARCHIVED)
        -- and restoring soft-deleted rows require a non-null active canonical tuple
        IF (NEW.deleted_at IS NULL AND NEW.status NOT IN ('EXTRACTED', 'PENDING_REVIEW', 'REJECTED', 'FAILED'))
           OR v_is_restoring THEN
            IF NEW.subject IS NULL OR NEW.topic IS NULL OR NEW."subTopic" IS NULL THEN
                RAISE EXCEPTION 'Status % (or soft-delete restore) requires non-null canonical (subject, topic, subTopic). Got (%, %, %)',
                    NEW.status, NEW.subject, NEW.topic, NEW."subTopic";
            END IF;
        END IF;

        -- Whenever topic and subTopic are provided (even on EXTRACTED/PENDING_REVIEW/REJECTED),
        -- require an active canonical tuple in public.question_taxonomy
        IF NEW.topic IS NOT NULL OR NEW."subTopic" IS NOT NULL THEN
            SELECT EXISTS (
                SELECT 1
                FROM public.question_taxonomy qt
                WHERE qt.is_active = true
                  AND qt.subject = NEW.subject
                  AND qt.topic = NEW.topic
                  AND qt.sub_topic = NEW."subTopic"
            ) INTO v_exists;

            IF NOT v_exists THEN
                RAISE EXCEPTION 'Invalid or inactive taxonomy tuple (subject=%, topic=%, subTopic=%). Must match active public.question_taxonomy.',
                    NEW.subject, NEW.topic, NEW."subTopic";
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$fn$;

CREATE OR REPLACE TRIGGER trigger_enforce_question_taxonomy_on_write
    BEFORE INSERT OR UPDATE ON public.questions
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_question_taxonomy_on_write();

-- 6. Automatically cascade (subject, topic, "subTopic") changes into public.user_question_mastery
CREATE OR REPLACE FUNCTION public.sync_user_question_mastery_taxonomy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
    IF OLD.subject IS DISTINCT FROM NEW.subject
       OR OLD.topic IS DISTINCT FROM NEW.topic
       OR OLD."subTopic" IS DISTINCT FROM NEW."subTopic" THEN
        UPDATE public.user_question_mastery
        SET
            subject = COALESCE(NEW.subject, subject),
            topic = NEW.topic,
            sub_topic = NEW."subTopic"
        WHERE question_id = NEW.id
          AND (
            subject IS DISTINCT FROM COALESCE(NEW.subject, subject)
            OR topic IS DISTINCT FROM NEW.topic
            OR sub_topic IS DISTINCT FROM NEW."subTopic"
          );
    END IF;
    RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.sync_user_question_mastery_taxonomy() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_questions_sync_mastery_taxonomy
    AFTER UPDATE OF subject, topic, "subTopic" ON public.questions
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_user_question_mastery_taxonomy();

-- 7. Guard new mastery inserts so sub_topic/subject/topic always align with public.questions
CREATE OR REPLACE FUNCTION public.sync_mastery_taxonomy_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_q RECORD;
BEGIN
    SELECT q.subject, q.topic, q."subTopic"
    INTO v_q
    FROM public.questions q
    WHERE q.id = NEW.question_id;

    IF FOUND AND v_q.subject IS NOT NULL THEN
        NEW.subject := v_q.subject;
        NEW.topic := v_q.topic;
        NEW.sub_topic := v_q."subTopic";
    END IF;

    RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.sync_mastery_taxonomy_on_insert() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_user_question_mastery_sync_taxonomy_insert
    BEFORE INSERT ON public.user_question_mastery
    FOR EACH ROW
    EXECUTE FUNCTION public.sync_mastery_taxonomy_on_insert();
