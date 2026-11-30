-- Migration: v1.0.385.8.2.4 — Fix Chat Realtime Publication, Push Opt-In Sync & DB Trigger Headers
-- Scope: Additive & non-destructive (preserves existing RLS & trigger execute revocations)

-- 1. Ensure chat_participants streams live to Inbox (#/messages) alongside chat_room_messages
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_participants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_participants;
  END IF;
END
$$;

-- 2. Include chat_messages in default notification_preferences categories for new accounts
ALTER TABLE public.notification_preferences
  ALTER COLUMN categories
  SET DEFAULT '{"announcements": true, "tests_quizzes": true, "daily_reminders": true, "study_materials": true, "chat_messages": true}'::jsonb;

-- Backfill missing chat_messages key on existing rows without overriding explicit user choices
UPDATE public.notification_preferences
SET categories = COALESCE(categories, '{}'::jsonb) || '{"chat_messages": true}'::jsonb
WHERE categories IS NULL OR NOT (categories ? 'chat_messages');

-- 3. Update register_device_push_token so registering a native push token also enables push delivery cleanly
CREATE OR REPLACE FUNCTION public.register_device_push_token(
  p_platform text,
  p_token text,
  p_device_label text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_now timestamptz := timezone('utc', now());
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_platform NOT IN ('android', 'ios', 'web') THEN
    RAISE EXCEPTION 'Unsupported push platform';
  END IF;

  IF p_token IS NULL OR length(trim(p_token)) < 12 THEN
    RAISE EXCEPTION 'Invalid device push token';
  END IF;

  INSERT INTO public.device_push_tokens (user_id, platform, token, device_label, revoked_at, updated_at)
  VALUES (v_uid, p_platform, trim(p_token), p_device_label, NULL, v_now)
  ON CONFLICT (platform, token) DO UPDATE
  SET
    user_id = v_uid,
    device_label = COALESCE(EXCLUDED.device_label, public.device_push_tokens.device_label),
    revoked_at = NULL,
    updated_at = v_now
  RETURNING id INTO v_id;

  INSERT INTO public.notification_preferences (user_id, push_enabled, categories, updated_at)
  VALUES (
    v_uid,
    true,
    '{"announcements": true, "tests_quizzes": true, "daily_reminders": true, "study_materials": true, "chat_messages": true}'::jsonb,
    v_now
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    push_enabled = true,
    categories = COALESCE(public.notification_preferences.categories, '{}'::jsonb) || '{"chat_messages": true}'::jsonb,
    updated_at = v_now;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_device_push_token(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_device_push_token(text, text, text) TO authenticated;

-- 4. Atomic Web/PWA Push Subscription + Preference Enable RPC
CREATE OR REPLACE FUNCTION public.upsert_web_push_subscription(
  p_endpoint text,
  p_auth text,
  p_p256dh text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_now timestamptz := timezone('utc', now());
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_endpoint IS NULL OR trim(p_endpoint) NOT LIKE 'https://%' THEN
    RAISE EXCEPTION 'Invalid push subscription endpoint';
  END IF;

  IF p_auth IS NULL OR length(trim(p_auth)) < 4 OR p_p256dh IS NULL OR length(trim(p_p256dh)) < 8 THEN
    RAISE EXCEPTION 'Invalid push subscription keys';
  END IF;

  INSERT INTO public.push_subscriptions (user_id, endpoint, auth, p256dh, created_at, updated_at)
  VALUES (v_uid, trim(p_endpoint), trim(p_auth), trim(p_p256dh), v_now, v_now)
  ON CONFLICT (endpoint) DO UPDATE
  SET
    user_id = v_uid,
    auth = EXCLUDED.auth,
    p256dh = EXCLUDED.p256dh,
    updated_at = v_now
  RETURNING id INTO v_id;

  INSERT INTO public.notification_preferences (user_id, push_enabled, categories, updated_at)
  VALUES (
    v_uid,
    true,
    '{"announcements": true, "tests_quizzes": true, "daily_reminders": true, "study_materials": true, "chat_messages": true}'::jsonb,
    v_now
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    push_enabled = true,
    categories = COALESCE(public.notification_preferences.categories, '{}'::jsonb) || '{"chat_messages": true}'::jsonb,
    updated_at = v_now;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_web_push_subscription(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_web_push_subscription(text, text, text) TO authenticated;

-- 5. Forward both Authorization & apikey headers from pg_net trigger when dispatching send-chat-push
CREATE OR REPLACE FUNCTION public.trg_after_insert_chat_message_push()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_headers_raw text := current_setting('request.headers', true);
  v_headers jsonb := '{}'::jsonb;
  v_auth_header text;
  v_api_key text;
  v_post_headers jsonb;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF v_headers_raw IS NOT NULL AND length(v_headers_raw) > 2 THEN
    v_headers := v_headers_raw::jsonb;
    v_auth_header := v_headers ->> 'authorization';
    v_api_key := v_headers ->> 'apikey';
  END IF;

  IF v_auth_header IS NOT NULL AND v_auth_header LIKE 'Bearer %' THEN
    v_post_headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', v_auth_header
    );
    IF v_api_key IS NOT NULL AND length(v_api_key) > 0 THEN
      v_post_headers := v_post_headers || jsonb_build_object('apikey', v_api_key);
    END IF;

    PERFORM net.http_post(
      url := 'https://sjcfagpjstbfxuiwhlps.supabase.co/functions/v1/send-chat-push',
      headers := v_post_headers,
      body := jsonb_build_object(
        'message_id', NEW.id,
        'room_id', NEW.room_id
      )
    );
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.trg_after_insert_chat_message_push() FROM PUBLIC, anon, authenticated;
