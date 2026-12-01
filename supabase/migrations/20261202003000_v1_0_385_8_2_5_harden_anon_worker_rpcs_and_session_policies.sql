-- v1.0.385.8.2.5: Harden internal SECURITY DEFINER worker/telemetry RPC grants
-- and scope redundant duplicate RLS policies on user_active_sessions & analytics_events.

-- 1. Service-role-only execution telemetry & rollup RPCs
REVOKE ALL ON FUNCTION public.report_execution_result(character varying, character varying, integer, integer, character varying, character varying, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.report_execution_result(character varying, character varying, integer, integer, character varying, character varying, integer) TO service_role;

REVOKE ALL ON FUNCTION public.report_execution_result(text, text, integer, integer, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.report_execution_result(text, text, integer, integer, text, text, integer) TO service_role;

REVOKE ALL ON FUNCTION public.report_execution_result(text, text, integer, integer, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.report_execution_result(text, text, integer, integer, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.rollup_and_purge_telemetry() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rollup_and_purge_telemetry() TO service_role;

-- 2. Admin-gated worker trigger & retry RPCs (block unauthenticated anon callers)
REVOKE ALL ON FUNCTION public.trigger_extraction_worker() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trigger_extraction_worker() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.trigger_enrichment_worker() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trigger_enrichment_worker() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.retry_source_document(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retry_source_document(uuid) TO authenticated, service_role;

-- 3. Scope redundant {public} duplicate policies on user_active_sessions to service_role
-- so anon & authenticated evaluate single canonical policies ("Enable select/insert/update/delete for users based on user_id")
ALTER POLICY "Users can delete their own active session" ON public.user_active_sessions TO service_role;
ALTER POLICY "Users can insert their own active session" ON public.user_active_sessions TO service_role;
ALTER POLICY "Users can update their own active session" ON public.user_active_sessions TO service_role;
ALTER POLICY "Users can view their own active session" ON public.user_active_sessions TO service_role;

-- 4. Scope duplicate {anon} INSERT policy on analytics_events to service_role
-- ("Allow anon inserts" and "Allow authenticated inserts" remain active)
ALTER POLICY "Public can log events" ON public.analytics_events TO service_role;

NOTIFY pgrst, 'reload schema';
