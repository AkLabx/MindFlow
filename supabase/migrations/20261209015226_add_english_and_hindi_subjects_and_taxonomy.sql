-- ============================================================================
-- Migration: 20261209015226_add_english_and_hindi_subjects_and_taxonomy.sql
-- Purpose:
--   Repo parity sync for remote migration 20261209015226:
--   1. Create sequences for English (ENG) and Hindi (HIN) v1_id minting
--   2. Expand subject CHECK constraints on public.questions and public.question_taxonomy
--   3. Update assign_question_v1_id() & fix_question_sequences() to 15 subjects
--   4. Insert canonical English (27) and Hindi (30) taxonomy rows (total 378)
-- ============================================================================

-- 1. Create sequences for English (ENG) and Hindi (HIN) v1_id minting
CREATE SEQUENCE IF NOT EXISTS public.seq_questions_eng START 1;
CREATE SEQUENCE IF NOT EXISTS public.seq_questions_hin START 1;
GRANT USAGE, SELECT ON SEQUENCE public.seq_questions_eng TO anon, authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.seq_questions_hin TO anon, authenticated, service_role;

-- 2. Expand subject CHECK constraints on public.questions and public.question_taxonomy
ALTER TABLE public.questions DROP CONSTRAINT IF EXISTS questions_valid_subject_check;
ALTER TABLE public.questions ADD CONSTRAINT questions_valid_subject_check CHECK (
  (deleted_at IS NOT NULL) OR (
    subject = ANY (ARRAY[
      'Biology'::text, 'Chemistry'::text, 'Computer'::text, 'Current Affairs'::text,
      'Ecology & Environment'::text, 'Economics'::text, 'English'::text, 'Geography'::text,
      'Hindi'::text, 'History'::text, 'Mathematics'::text, 'Physics'::text,
      'Polity'::text, 'Reasoning'::text, 'Static GK'::text
    ])
  )
);

ALTER TABLE public.question_taxonomy DROP CONSTRAINT IF EXISTS question_taxonomy_subject_check;
ALTER TABLE public.question_taxonomy ADD CONSTRAINT question_taxonomy_subject_check CHECK (
  subject = ANY (ARRAY[
    'Biology'::text, 'Chemistry'::text, 'Computer'::text, 'Current Affairs'::text,
    'Ecology & Environment'::text, 'Economics'::text, 'English'::text, 'Geography'::text,
    'Hindi'::text, 'History'::text, 'Mathematics'::text, 'Physics'::text,
    'Polity'::text, 'Reasoning'::text, 'Static GK'::text
  ])
);

-- 3. Update assign_question_v1_id() to include English (ENG) and Hindi (HIN)
CREATE OR REPLACE FUNCTION public.assign_question_v1_id()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_seq_name TEXT;
    v_prefix TEXT;
    v_nextval BIGINT;
    v_imported_val BIGINT;
    v_current_seq_val BIGINT;
BEGIN
    -- 1. If subject is NULL, v1_id must be NULL.
    IF NEW.subject IS NULL THEN
        IF NEW.v1_id IS NOT NULL THEN
            RAISE EXCEPTION 'Cannot assign v1_id (%) without a subject.', NEW.v1_id;
        END IF;
        RETURN NEW;
    END IF;

    -- 2. Determine the correct prefix for the subject
    CASE NEW.subject
        WHEN 'Biology' THEN v_prefix := 'BIO';
        WHEN 'Chemistry' THEN v_prefix := 'CHE';
        WHEN 'Computer' THEN v_prefix := 'COM';
        WHEN 'Current Affairs' THEN v_prefix := 'CUR';
        WHEN 'Ecology & Environment' THEN v_prefix := 'ENV';
        WHEN 'Economics' THEN v_prefix := 'ECO';
        WHEN 'English' THEN v_prefix := 'ENG';
        WHEN 'Geography' THEN v_prefix := 'GEO';
        WHEN 'Hindi' THEN v_prefix := 'HIN';
        WHEN 'History' THEN v_prefix := 'HIS';
        WHEN 'Mathematics' THEN v_prefix := 'MAT';
        WHEN 'Physics' THEN v_prefix := 'PHY';
        WHEN 'Polity' THEN v_prefix := 'POL';
        WHEN 'Reasoning' THEN v_prefix := 'LR';
        WHEN 'Static GK' THEN v_prefix := 'SGK';
        ELSE RAISE EXCEPTION 'Unknown subject: %', NEW.subject;
    END CASE;
    
    v_seq_name := 'public.seq_questions_' || LOWER(v_prefix);

    -- 3. Handle UPDATE scenarios
    IF TG_OP = 'UPDATE' THEN
        -- If subject has NOT changed
        IF NEW.subject IS NOT DISTINCT FROM OLD.subject THEN
            -- If v1_id is unchanged, just return (most common case: updating other fields)
            IF NEW.v1_id IS NOT DISTINCT FROM OLD.v1_id THEN
                -- if it's NULL, we should generate it!
                IF NEW.v1_id IS NULL THEN
                    -- Fall through to generate it
                ELSE
                    RETURN NEW;
                END IF;
            ELSE
                -- v1_id changed while subject stayed the same! E.g. manual ID assignment or wiping.
                IF NEW.v1_id IS NULL THEN
                    -- They are trying to wipe the v1_id. We preserve it to prevent accidental data loss.
                    NEW.v1_id := OLD.v1_id;
                    RETURN NEW;
                END IF;
                -- Otherwise, they provided a new manual v1_id, we will validate it below.
            END IF;
        ELSE
            -- Subject HAS changed. We must regenerate or validate the new v1_id.
            -- If the frontend sends the old v1_id (e.g. HIS123 for GEO), we should clear it so it regenerates.
            IF NEW.v1_id IS NOT NULL THEN
                IF NEW.v1_id = OLD.v1_id THEN
                    -- Frontend blindly sent the old ID. Force regeneration.
                    NEW.v1_id := NULL;
                ELSIF NOT NEW.v1_id LIKE (v_prefix || '%') THEN
                    -- They provided a NEW manual ID, but it's for the wrong subject. Fail.
                    RAISE EXCEPTION 'Mismatch between new subject (%) and provided v1_id (%). Expected prefix: %', NEW.subject, NEW.v1_id, v_prefix;
                END IF;
            END IF;
        END IF;
    END IF;

    -- 4. Validate or Generate NEW.v1_id
    IF NEW.v1_id IS NOT NULL THEN
        -- Validate Prefix
        IF NOT NEW.v1_id LIKE (v_prefix || '%') THEN
            RAISE EXCEPTION 'Mismatch between subject (%) and v1_id (%). Expected prefix: %', NEW.subject, NEW.v1_id, v_prefix;
        END IF;

        -- Validate format via regex
        IF NEW.v1_id !~ ('^' || v_prefix || '[0-9]+$') THEN
            RAISE EXCEPTION 'Invalid v1_id format: %. Expected format: %<number>', NEW.v1_id, v_prefix;
        END IF;

        -- Extract numeric part and advance sequence
        v_imported_val := CAST(SUBSTRING(NEW.v1_id FROM '[0-9]+') AS BIGINT);
        EXECUTE format('SELECT last_value FROM %s', v_seq_name) INTO v_current_seq_val;

        IF v_imported_val > COALESCE(v_current_seq_val, 0) THEN
            EXECUTE format('SELECT setval(%L, %L, true)', v_seq_name, v_imported_val);
        END IF;
    ELSE
        -- Generate one automatically
        EXECUTE format('SELECT nextval(%L)', v_seq_name) INTO v_nextval;
        NEW.v1_id := v_prefix || v_nextval;
    END IF;

    RETURN NEW;
END;
$function$;

-- 4. Update fix_question_sequences() to include English (ENG) and Hindi (HIN)
CREATE OR REPLACE FUNCTION public.fix_question_sequences()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    r RECORD;
    v_seq_name TEXT;
    v_max_id BIGINT;
    v_prefix TEXT;
BEGIN
    FOR r IN SELECT DISTINCT subject FROM public.questions WHERE subject IS NOT NULL LOOP
        CASE r.subject
            WHEN 'Biology' THEN v_prefix := 'BIO';
            WHEN 'Chemistry' THEN v_prefix := 'CHE';
            WHEN 'Computer' THEN v_prefix := 'COM';
            WHEN 'Current Affairs' THEN v_prefix := 'CUR';
            WHEN 'Ecology & Environment' THEN v_prefix := 'ENV';
            WHEN 'Economics' THEN v_prefix := 'ECO';
            WHEN 'English' THEN v_prefix := 'ENG';
            WHEN 'Geography' THEN v_prefix := 'GEO';
            WHEN 'Hindi' THEN v_prefix := 'HIN';
            WHEN 'History' THEN v_prefix := 'HIS';
            WHEN 'Mathematics' THEN v_prefix := 'MAT';
            WHEN 'Physics' THEN v_prefix := 'PHY';
            WHEN 'Polity' THEN v_prefix := 'POL';
            WHEN 'Reasoning' THEN v_prefix := 'LR';
            WHEN 'Static GK' THEN v_prefix := 'SGK';
            ELSE v_prefix := NULL;
        END CASE;

        IF v_prefix IS NOT NULL THEN
            v_seq_name := 'public.seq_questions_' || LOWER(v_prefix);
            
            EXECUTE format(
                'SELECT COALESCE(MAX(CAST(SUBSTRING(v1_id FROM ''[0-9]+'') AS INTEGER)), 0) FROM public.questions WHERE v1_id LIKE %L',
                v_prefix || '%'
            ) INTO v_max_id;

            IF v_max_id > 0 THEN
                EXECUTE format('SELECT setval(%L, %L)', v_seq_name, v_max_id);
            END IF;
        END IF;
    END LOOP;
END;
$function$;

-- 5. Insert canonical English (27 subTopics) and Hindi (30 subTopics) taxonomy rows
INSERT INTO public.question_taxonomy (subject, topic, sub_topic, v1_prefix, sort_order, is_active)
VALUES
  ('English', 'Vocabulary', 'Synonyms', 'ENG', 1401, true),
  ('English', 'Vocabulary', 'Antonyms', 'ENG', 1402, true),
  ('English', 'Vocabulary', 'Homonyms & Confusing Words', 'ENG', 1403, true),
  ('English', 'Vocabulary', 'Spelling Error & Misspelt Words', 'ENG', 1404, true),
  ('English', 'Vocabulary', 'Idioms & Phrases', 'ENG', 1405, true),
  ('English', 'Vocabulary', 'One Word Substitution', 'ENG', 1406, true),
  ('English', 'Vocabulary', 'Phrasal Verbs', 'ENG', 1407, true),
  ('English', 'Comprehension & Usage', 'Reading Comprehension (Passage)', 'ENG', 1408, true),
  ('English', 'Comprehension & Usage', 'Cloze Test', 'ENG', 1409, true),
  ('English', 'Comprehension & Usage', 'Para Jumbles (PQRS)', 'ENG', 1410, true),
  ('English', 'Comprehension & Usage', 'Fill in the Blanks', 'ENG', 1411, true),
  ('English', 'Sentence & Error Skills', 'Spot the Error', 'ENG', 1412, true),
  ('English', 'Sentence & Error Skills', 'Sentence Improvement', 'ENG', 1413, true),
  ('English', 'Sentence & Error Skills', 'Active & Passive Voice', 'ENG', 1414, true),
  ('English', 'Sentence & Error Skills', 'Direct & Indirect Narration', 'ENG', 1415, true),
  ('English', 'Sentence & Error Skills', 'Clauses, Synthesis & Punctuation', 'ENG', 1416, true),
  ('English', 'English Grammar', 'Parts of Speech & Usage', 'ENG', 1417, true),
  ('English', 'English Grammar', 'Tenses, Verbs & Modals', 'ENG', 1418, true),
  ('English', 'English Grammar', 'Subject-Verb Agreement & Conditionals', 'ENG', 1419, true),
  ('English', 'English Grammar', 'Articles & Determiners', 'ENG', 1420, true),
  ('English', 'English Grammar', 'Prepositions & Fixed Phrases', 'ENG', 1421, true),
  ('English', 'English Grammar', 'Modifiers, Degrees & Parallelism', 'ENG', 1422, true),
  ('English', 'English Literature', 'Figures of Speech & Poetics', 'ENG', 1423, true),
  ('English', 'English Literature', 'Literary Forms, Genres & Terms', 'ENG', 1424, true),
  ('English', 'English Literature', 'Literary Ages & Movements', 'ENG', 1425, true),
  ('English', 'English Literature', 'Authors, Poets & Texts', 'ENG', 1426, true),
  ('English', 'English Literature', 'Literary Criticism & Theory', 'ENG', 1427, true),
  ('Hindi', 'वर्ण, वर्तनी एवं विराम चिह्न', 'वर्णमाला एवं उच्चारण स्थान', 'HIN', 1501, true),
  ('Hindi', 'वर्ण, वर्तनी एवं विराम चिह्न', 'वर्तनी एवं शब्द शुद्धि', 'HIN', 1502, true),
  ('Hindi', 'वर्ण, वर्तनी एवं विराम चिह्न', 'विराम चिह्न', 'HIN', 1503, true),
  ('Hindi', 'शब्द-रचना, संधि एवं समास', 'उपसर्ग एवं प्रत्यय', 'HIN', 1504, true),
  ('Hindi', 'शब्द-रचना, संधि एवं समास', 'संधि एवं संधि-विच्छेद', 'HIN', 1505, true),
  ('Hindi', 'शब्द-रचना, संधि एवं समास', 'समास एवं समास-विग्रह', 'HIN', 1506, true),
  ('Hindi', 'शब्द-रचना, संधि एवं समास', 'शब्द भेद (तत्सम-तद्भव व स्रोत)', 'HIN', 1507, true),
  ('Hindi', 'पद-विचार एवं व्याकरण', 'संज्ञा एवं सर्वनाम', 'HIN', 1508, true),
  ('Hindi', 'पद-विचार एवं व्याकरण', 'विशेषण एवं विशेष्य', 'HIN', 1509, true),
  ('Hindi', 'पद-विचार एवं व्याकरण', 'क्रिया एवं काल', 'HIN', 1510, true),
  ('Hindi', 'पद-विचार एवं व्याकरण', 'अव्यय एवं निपात', 'HIN', 1511, true),
  ('Hindi', 'पद-विचार एवं व्याकरण', 'लिंग, वचन एवं कारक', 'HIN', 1512, true),
  ('Hindi', 'पद-विचार एवं व्याकरण', 'वाच्य एवं पद-परिचय', 'HIN', 1513, true),
  ('Hindi', 'वाक्य-विचार एवं शुद्धि', 'वाक्य भेद एवं रूपांतरण', 'HIN', 1514, true),
  ('Hindi', 'वाक्य-विचार एवं शुद्धि', 'वाक्य अशुद्धि शोधन', 'HIN', 1515, true),
  ('Hindi', 'वाक्य-विचार एवं शुद्धि', 'रिक्त स्थान पूर्ति', 'HIN', 1516, true),
  ('Hindi', 'शब्द-भंडार एवं मुहावरे', 'पर्यायवाची शब्द', 'HIN', 1517, true),
  ('Hindi', 'शब्द-भंडार एवं मुहावरे', 'विलोम शब्द', 'HIN', 1518, true),
  ('Hindi', 'शब्द-भंडार एवं मुहावरे', 'वाक्यांश के लिए एक शब्द', 'HIN', 1519, true),
  ('Hindi', 'शब्द-भंडार एवं मुहावरे', 'अनेकार्थी एवं समश्रुत भिन्नार्थक शब्द', 'HIN', 1520, true),
  ('Hindi', 'शब्द-भंडार एवं मुहावरे', 'मुहावरे एवं लोकोक्तियाँ', 'HIN', 1521, true),
  ('Hindi', 'अपठित बोध एवं गद्यांश', 'अपठित गद्यांश', 'HIN', 1522, true),
  ('Hindi', 'अपठित बोध एवं गद्यांश', 'अपठित पद्यांश', 'HIN', 1523, true),
  ('Hindi', 'साहित्य एवं काव्यशास्त्र', 'रस एवं स्थायी भाव', 'HIN', 1524, true),
  ('Hindi', 'साहित्य एवं काव्यशास्त्र', 'छंद', 'HIN', 1525, true),
  ('Hindi', 'साहित्य एवं काव्यशास्त्र', 'अलंकार', 'HIN', 1526, true),
  ('Hindi', 'साहित्य एवं काव्यशास्त्र', 'हिंदी भाषा, लिपि एवं बोलियाँ', 'HIN', 1527, true),
  ('Hindi', 'साहित्य एवं काव्यशास्त्र', 'हिंदी साहित्य का इतिहास', 'HIN', 1528, true),
  ('Hindi', 'साहित्य एवं काव्यशास्त्र', 'प्रमुख रचनाकार एवं रचनाएँ', 'HIN', 1529, true),
  ('Hindi', 'साहित्य एवं काव्यशास्त्र', 'पत्र-लेखन एवं पारिभाषिक शब्दावली', 'HIN', 1530, true)
ON CONFLICT (subject, topic, sub_topic) DO UPDATE
SET v1_prefix = EXCLUDED.v1_prefix,
    sort_order = EXCLUDED.sort_order,
    is_active = true,
    updated_at = NOW();
