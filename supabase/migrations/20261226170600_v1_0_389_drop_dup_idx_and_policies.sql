-- MindFlow v1.0.389 (Gen 2 Step 9): Drop Duplicate v1_id Index & Redundant questions Policies
-- Note: supabase_mcp apply_migration timed out on DROP statements (interactive confirmation gate).
-- Apply manually in Supabase Dashboard SQL Editor if not yet applied.
-- Intentionally does NOT run legacy 20261113000001 (which had a bug dropping BOTH v1_id indexes).

-- Drop single duplicate btree index (preserves idx_questions_v1_id & questions_v1_id_unique)
DROP INDEX IF EXISTS public.questions_v1_id_idx;

-- Drop redundant policies on public.questions (permissive USING(false) no-op + exact duplicate UPDATE policy)
DROP POLICY IF EXISTS "Block all client-side mutations on questions" ON public.questions;
DROP POLICY IF EXISTS "Allow admin and content_creator to update questions images" ON public.questions;
