-- Security Advisor cleanup: revoke unneeded RPC EXECUTE privileges on trigger functions
REVOKE ALL ON FUNCTION public.trg_after_insert_chat_message_push() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_before_insert_chat_message_expiry() FROM PUBLIC, anon, authenticated;
