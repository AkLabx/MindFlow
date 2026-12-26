-- MindFlow v1.0.389 (Gen 2 Step 9): Core Gen 2 Table Grants & Trigger Function Hardening
-- Applied live via Supabase MCP as migration 20261226113814.
-- Matches v1.0.386.9.7.6 table grant hygiene while preserving authenticated Admin/Creator RLS writes.

REVOKE ALL ON TABLE
  public.exam_catalog,
  public.exam_cycles,
  public.mock_categories,
  public.question_taxonomy
FROM PUBLIC, anon;

REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE
  public.exam_catalog,
  public.exam_cycles,
  public.mock_categories,
  public.question_taxonomy
FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.exam_catalog,
  public.exam_cycles,
  public.mock_categories,
  public.question_taxonomy
TO authenticated;

-- DEC-0078: revoke direct EXECUTE on trigger function from PUBLIC, anon, authenticated
REVOKE ALL ON FUNCTION public.enforce_question_taxonomy_on_write() FROM PUBLIC, anon, authenticated;

-- Pin pg_temp explicitly on prevent_mass_delete trigger function
ALTER FUNCTION public.prevent_mass_delete() SET search_path = public, pg_temp;
