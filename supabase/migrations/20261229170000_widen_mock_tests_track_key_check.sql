-- v1.0.393.9: Non-destructively widen public.mock_tests.track_key check constraint
-- Preserves all 8 existing BPSC TRE 4.0 keys ('rc', 'lit', 'grammar', 'gs', 'science', 'math', 'full_mock', 'other')
-- and permits structured lowercase slug keys (e.g. 'ca_month', 'ca_both_budget', 'ca_topic_schemes')
-- for Current Affairs Month-Wise / Topic-Wise dual-view series and future multi-track series.

ALTER TABLE public.mock_tests
    DROP CONSTRAINT IF EXISTS mock_tests_track_key_check;

ALTER TABLE public.mock_tests
    ADD CONSTRAINT mock_tests_track_key_check
    CHECK (track_key IS NULL OR track_key ~ '^[a-z0-9_]{2,48}$');
