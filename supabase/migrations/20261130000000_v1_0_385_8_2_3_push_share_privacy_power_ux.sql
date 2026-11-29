-- ============================================================================
-- MindFlow v1.0.385.8.2.3
-- Native Push Notification Pipeline, Private chat_media Bucket & Signed RLS,
-- Chat Power UX (Edit 15m, Forward <=5, Starred Messages, Pin/Mute/Archive,
-- Disappearing Messages, Waveform Peaks, Blur Preview, & Reciprocal Privacy)
-- ============================================================================

-- 1. Additive Schema Extensions
ALTER TABLE public.chat_room_messages
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS forward_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS waveform_peaks jsonb,
  ADD COLUMN IF NOT EXISTS blur_preview text,
  ADD COLUMN IF NOT EXISTS push_dispatched_at timestamptz;

ALTER TABLE public.chat_participants
  ADD COLUMN IF NOT EXISTS pinned_at timestamptz,
  ADD COLUMN IF NOT EXISTS muted_until timestamptz,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS marked_unread boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_read_at timestamptz,
  ADD COLUMN IF NOT EXISTS disappearing_seconds integer;

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS chat_privacy jsonb NOT NULL DEFAULT '{"lockscreen_preview":"full","read_receipts":true,"online_visibility":"everyone","chat_lock_enabled":false}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chat_participants_disappearing_seconds_check'
  ) THEN
    ALTER TABLE public.chat_participants
      ADD CONSTRAINT chat_participants_disappearing_seconds_check
      CHECK (
        disappearing_seconds IS NULL
        OR disappearing_seconds IN (86400, 604800, 7776000)
      );
  END IF;
END $$;

-- Partial & lookup indexes
CREATE INDEX IF NOT EXISTS idx_chat_participants_user_room
  ON public.chat_participants (user_id, room_id);

CREATE INDEX IF NOT EXISTS idx_chat_room_msgs_room_media_active
  ON public.chat_room_messages (room_id)
  WHERE media_url IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_chat_room_msgs_expires_active
  ON public.chat_room_messages (expires_at)
  WHERE expires_at IS NOT NULL AND deleted_at IS NULL;

-- 2. Device Push Tokens (Android FCM + Web Push token registration)
CREATE TABLE IF NOT EXISTS public.device_push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  platform text NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  token text NOT NULL,
  device_label text,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (platform, token)
);

CREATE INDEX IF NOT EXISTS idx_device_push_tokens_active_user
  ON public.device_push_tokens (user_id)
  WHERE revoked_at IS NULL;

ALTER TABLE public.device_push_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own device push tokens"
  ON public.device_push_tokens
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can insert own device push tokens"
  ON public.device_push_tokens
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can update own device push tokens"
  ON public.device_push_tokens
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can delete own device push tokens"
  ON public.device_push_tokens
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 3. Starred Chat Messages (per-user study bookmarks inside chat)
CREATE TABLE IF NOT EXISTS public.chat_starred_messages (
  message_id uuid NOT NULL REFERENCES public.chat_room_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  starred_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_starred_messages_user
  ON public.chat_starred_messages (user_id, starred_at DESC);

ALTER TABLE public.chat_starred_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own starred chat messages"
  ON public.chat_starred_messages
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can star messages in their rooms"
  ON public.chat_starred_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.chat_room_messages m
      WHERE m.id = message_id
        AND m.deleted_at IS NULL
        AND public.is_chat_room_member(m.room_id)
    )
  );

CREATE POLICY "Users can unstar own starred chat messages"
  ON public.chat_starred_messages
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 4. Tighten Push/Preferences RLS to authenticated & Private chat_media Bucket + Read RLS
ALTER POLICY "Users can manage their preferences"
  ON public.notification_preferences
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

ALTER POLICY "Users can manage their subscriptions"
  ON public.push_subscriptions
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

UPDATE storage.buckets
SET public = false
WHERE id = 'chat_media';

CREATE OR REPLACE FUNCTION public.can_read_chat_media(p_object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    (SELECT auth.uid()) IS NOT NULL
    AND (
      split_part(p_object_name, '/', 1) = (SELECT auth.uid())::text
      OR EXISTS (
        SELECT 1
        FROM public.chat_participants cp
        JOIN public.chat_room_messages m ON m.room_id = cp.room_id
        WHERE cp.user_id = (SELECT auth.uid())
          AND m.deleted_at IS NULL
          AND m.media_url IS NOT NULL
          AND position(p_object_name IN m.media_url) > 0
      )
    );
$$;

REVOKE ALL ON FUNCTION public.can_read_chat_media(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_chat_media(text) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname = 'Room members can read private chat_media'
  ) THEN
    CREATE POLICY "Room members can read private chat_media"
      ON storage.objects
      FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'chat_media'::text
        AND public.can_read_chat_media(name)
      );
  END IF;
END $$;

-- 5. Device Push Token Registration RPCs (atomically reassigns device token across account switches)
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

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.register_device_push_token(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_device_push_token(text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.revoke_device_push_token(p_token text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.device_push_tokens
  SET revoked_at = timezone('utc', now()), updated_at = timezone('utc', now())
  WHERE user_id = v_uid
    AND token = trim(p_token);

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_device_push_token(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_device_push_token(text) TO authenticated;

-- 6. Reciprocal Read-Receipt Aware mark_chat_room_read + Edit + Forward + Star + Participant Prefs + Disappearing Mode
CREATE OR REPLACE FUNCTION public.mark_chat_room_read(p_room_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_now timestamptz := timezone('utc', now());
  v_count integer := 0;
  v_read_receipts boolean := true;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_chat_room_member(p_room_id) THEN
    RAISE EXCEPTION 'Not a member of this chat room';
  END IF;

  SELECT COALESCE((np.chat_privacy->>'read_receipts')::boolean, true)
  INTO v_read_receipts
  FROM public.notification_preferences np
  WHERE np.user_id = v_uid;

  UPDATE public.chat_participants
  SET last_read_at = v_now,
      marked_unread = false
  WHERE room_id = p_room_id
    AND user_id = v_uid;

  IF COALESCE(v_read_receipts, true) THEN
    UPDATE public.chat_room_messages
    SET
      read_at = COALESCE(read_at, v_now),
      delivered_at = COALESCE(delivered_at, v_now)
    WHERE room_id = p_room_id
      AND sender_id <> v_uid
      AND read_at IS NULL
      AND deleted_at IS NULL;

    GET DIAGNOSTICS v_count = ROW_COUNT;
  ELSE
    -- Still stamp delivered_at without emitting read_at blue ticks
    UPDATE public.chat_room_messages
    SET delivered_at = COALESCE(delivered_at, v_now)
    WHERE room_id = p_room_id
      AND sender_id <> v_uid
      AND delivered_at IS NULL
      AND deleted_at IS NULL;

    GET DIAGNOSTICS v_count = ROW_COUNT;
  END IF;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_chat_room_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_chat_room_read(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_chat_message_for_everyone(p_message_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_msg record;
  v_file_path text := NULL;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, room_id, sender_id, created_at, media_url, deleted_at
  INTO v_msg
  FROM public.chat_room_messages
  WHERE id = p_message_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found';
  END IF;

  IF NOT public.is_chat_room_member(v_msg.room_id) THEN
    RAISE EXCEPTION 'Not a member of this chat room';
  END IF;

  IF v_msg.sender_id <> v_uid THEN
    RAISE EXCEPTION 'Only the sender can delete a message for everyone';
  END IF;

  IF v_msg.created_at < timezone('utc', now()) - interval '60 hours' THEN
    RAISE EXCEPTION 'Delete for everyone window expired (60h limit). Use Delete for me instead.';
  END IF;

  IF v_msg.media_url IS NOT NULL AND position('chat_media/' IN v_msg.media_url) > 0 THEN
    v_file_path := split_part(split_part(v_msg.media_url, 'chat_media/', 2), '?', 1);
  END IF;

  -- Keep storage object intact if another non-deleted forwarded copy still references it
  IF v_file_path IS NOT NULL AND length(v_file_path) > 0 AND EXISTS (
    SELECT 1
    FROM public.chat_room_messages other_m
    WHERE other_m.id <> p_message_id
      AND other_m.deleted_at IS NULL
      AND other_m.media_url IS NOT NULL
      AND position(v_file_path IN other_m.media_url) > 0
  ) THEN
    v_file_path := NULL;
  END IF;

  UPDATE public.chat_room_messages
  SET
    deleted_at = COALESCE(deleted_at, timezone('utc', now())),
    text_content = '',
    media_url = NULL,
    media_type = NULL,
    file_name = NULL,
    file_size = NULL,
    voice_duration = NULL,
    waveform_peaks = NULL,
    blur_preview = NULL,
    updated_at = timezone('utc', now())
  WHERE id = p_message_id;

  RETURN v_file_path;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_chat_message_for_everyone(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_chat_message_for_everyone(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.edit_chat_message(p_message_id uuid, p_new_text text)
RETURNS public.chat_room_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_now timestamptz := timezone('utc', now());
  v_clean text := trim(COALESCE(p_new_text, ''));
  v_msg public.chat_room_messages;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF length(v_clean) = 0 OR length(v_clean) > 8000 THEN
    RAISE EXCEPTION 'Edited message must be between 1 and 8000 characters';
  END IF;

  SELECT * INTO v_msg
  FROM public.chat_room_messages
  WHERE id = p_message_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Message not found';
  END IF;

  IF v_msg.sender_id <> v_uid THEN
    RAISE EXCEPTION 'Only the sender can edit a message';
  END IF;

  IF v_msg.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot edit a deleted message';
  END IF;

  IF v_msg.created_at < v_now - interval '15 minutes' THEN
    RAISE EXCEPTION 'Edit window expired (15 minute limit)';
  END IF;

  UPDATE public.chat_room_messages
  SET text_content = v_clean,
      edited_at = v_now,
      updated_at = v_now
  WHERE id = p_message_id
  RETURNING * INTO v_msg;

  RETURN v_msg;
END;
$$;

REVOKE ALL ON FUNCTION public.edit_chat_message(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.edit_chat_message(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.forward_chat_messages(
  p_source_message_ids uuid[],
  p_target_room_ids uuid[]
)
RETURNS SETOF public.chat_room_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_now timestamptz := timezone('utc', now());
  v_target_count integer;
  v_target_room uuid;
  v_source_msg public.chat_room_messages;
  v_disappearing integer;
  v_inserted public.chat_room_messages;
  v_batch_id uuid;
  v_image_source_count integer;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_target_count := COALESCE(array_length(p_target_room_ids, 1), 0);
  IF v_target_count < 1 OR v_target_count > 5 THEN
    RAISE EXCEPTION 'You can forward to between 1 and 5 chats at once';
  END IF;

  IF COALESCE(array_length(p_source_message_ids, 1), 0) < 1 OR array_length(p_source_message_ids, 1) > 20 THEN
    RAISE EXCEPTION 'Select between 1 and 20 messages to forward';
  END IF;

  -- Verify membership + zero block status on all target rooms
  FOREACH v_target_room IN ARRAY p_target_room_ids LOOP
    IF NOT public.is_chat_room_member(v_target_room) THEN
      RAISE EXCEPTION 'Not a member of target chat room';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.chat_participants cp
      JOIN public.user_blocks ub
        ON (ub.blocker_id = v_uid AND ub.blocked_id = cp.user_id)
        OR (ub.blocker_id = cp.user_id AND ub.blocked_id = v_uid)
      WHERE cp.room_id = v_target_room
        AND cp.user_id <> v_uid
    ) THEN
      RAISE EXCEPTION 'Cannot forward to a blocked conversation';
    END IF;
  END LOOP;

  SELECT count(*)::integer INTO v_image_source_count
  FROM public.chat_room_messages m
  WHERE m.id = ANY(p_source_message_ids)
    AND m.deleted_at IS NULL
    AND m.media_type = 'image';

  FOREACH v_target_room IN ARRAY p_target_room_ids LOOP
    v_batch_id := CASE WHEN v_image_source_count > 1 THEN gen_random_uuid() ELSE NULL END;

    SELECT cp.disappearing_seconds INTO v_disappearing
    FROM public.chat_participants cp
    WHERE cp.room_id = v_target_room
      AND cp.user_id = v_uid
    LIMIT 1;

    FOR v_source_msg IN
      SELECT m.*
      FROM public.chat_room_messages m
      WHERE m.id = ANY(p_source_message_ids)
        AND m.deleted_at IS NULL
        AND public.is_chat_room_member(m.room_id)
        AND (m.expires_at IS NULL OR m.expires_at > v_now)
      ORDER BY m.created_at ASC
    LOOP
      INSERT INTO public.chat_room_messages (
        room_id,
        sender_id,
        text_content,
        media_url,
        media_type,
        batch_id,
        voice_duration,
        file_name,
        file_size,
        waveform_peaks,
        blur_preview,
        forward_count,
        expires_at
      )
      VALUES (
        v_target_room,
        v_uid,
        COALESCE(v_source_msg.text_content, ''),
        v_source_msg.media_url,
        v_source_msg.media_type,
        CASE WHEN v_source_msg.media_type = 'image' THEN v_batch_id ELSE NULL END,
        v_source_msg.voice_duration,
        v_source_msg.file_name,
        v_source_msg.file_size,
        v_source_msg.waveform_peaks,
        v_source_msg.blur_preview,
        LEAST(COALESCE(v_source_msg.forward_count, 0) + 1, 99),
        CASE WHEN v_disappearing IS NOT NULL THEN v_now + make_interval(secs => v_disappearing) ELSE NULL END
      )
      RETURNING * INTO v_inserted;

      RETURN NEXT v_inserted;
    END LOOP;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.forward_chat_messages(uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.forward_chat_messages(uuid[], uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_chat_participant_prefs(
  p_room_id uuid,
  p_pinned boolean DEFAULT NULL,
  p_muted_until timestamptz DEFAULT NULL,
  p_clear_mute boolean DEFAULT false,
  p_archived boolean DEFAULT NULL,
  p_marked_unread boolean DEFAULT NULL
)
RETURNS public.chat_participants
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_now timestamptz := timezone('utc', now());
  v_pinned_count integer := 0;
  v_row public.chat_participants;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_chat_room_member(p_room_id) THEN
    RAISE EXCEPTION 'Not a member of this chat room';
  END IF;

  IF p_pinned IS TRUE THEN
    SELECT count(*)::integer INTO v_pinned_count
    FROM public.chat_participants
    WHERE user_id = v_uid
      AND room_id <> p_room_id
      AND pinned_at IS NOT NULL;

    IF v_pinned_count >= 3 THEN
      RAISE EXCEPTION 'You can pin up to 3 chats';
    END IF;
  END IF;

  UPDATE public.chat_participants
  SET
    pinned_at = CASE
      WHEN p_pinned IS TRUE THEN COALESCE(pinned_at, v_now)
      WHEN p_pinned IS FALSE THEN NULL
      ELSE pinned_at
    END,
    muted_until = CASE
      WHEN p_clear_mute THEN NULL
      WHEN p_muted_until IS NOT NULL THEN p_muted_until
      ELSE muted_until
    END,
    archived_at = CASE
      WHEN p_archived IS TRUE THEN COALESCE(archived_at, v_now)
      WHEN p_archived IS FALSE THEN NULL
      ELSE archived_at
    END,
    marked_unread = COALESCE(p_marked_unread, marked_unread)
  WHERE room_id = p_room_id
    AND user_id = v_uid
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.update_chat_participant_prefs(uuid, boolean, timestamptz, boolean, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_chat_participant_prefs(uuid, boolean, timestamptz, boolean, boolean, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_room_disappearing_mode(p_room_id uuid, p_seconds integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_chat_room_member(p_room_id) THEN
    RAISE EXCEPTION 'Not a member of this chat room';
  END IF;

  IF p_seconds IS NOT NULL AND p_seconds NOT IN (86400, 604800, 7776000) THEN
    RAISE EXCEPTION 'Invalid disappearing duration';
  END IF;

  UPDATE public.chat_participants
  SET disappearing_seconds = p_seconds
  WHERE room_id = p_room_id;

  RETURN p_seconds;
END;
$$;

REVOKE ALL ON FUNCTION public.set_room_disappearing_mode(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_room_disappearing_mode(uuid, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.toggle_chat_message_star(p_message_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_room_id uuid;
  v_deleted integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT m.room_id INTO v_room_id
  FROM public.chat_room_messages m
  WHERE m.id = p_message_id AND m.deleted_at IS NULL;

  IF v_room_id IS NULL THEN
    RAISE EXCEPTION 'Message not found';
  END IF;

  IF NOT public.is_chat_room_member(v_room_id) THEN
    RAISE EXCEPTION 'Not a member of this chat room';
  END IF;

  WITH removed AS (
    DELETE FROM public.chat_starred_messages
    WHERE message_id = p_message_id AND user_id = v_uid
    RETURNING message_id
  )
  SELECT count(*)::integer INTO v_deleted FROM removed;

  IF v_deleted > 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public.chat_starred_messages (message_id, user_id)
  VALUES (p_message_id, v_uid)
  ON CONFLICT DO NOTHING;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_chat_message_star(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_chat_message_star(uuid) TO authenticated;

-- 7. Extended Inbox State & Reciprocal Privacy Helpers
CREATE OR REPLACE FUNCTION public.get_chat_inbox_extended()
RETURNS TABLE (
  room_id uuid,
  pinned_at timestamptz,
  muted_until timestamptz,
  archived_at timestamptz,
  marked_unread boolean,
  last_read_at timestamptz,
  disappearing_seconds integer,
  unread_count_effective integer,
  caller_read_receipts boolean,
  peer_read_receipts boolean,
  peer_online_visible boolean,
  peer_last_seen timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH me AS (
    SELECT
      (SELECT auth.uid()) AS uid,
      COALESCE(
        (SELECT (np.chat_privacy->>'read_receipts')::boolean FROM public.notification_preferences np WHERE np.user_id = (SELECT auth.uid())),
        true
      ) AS my_read_receipts
  ),
  my_rooms AS (
    SELECT cp.room_id, cp.pinned_at, cp.muted_until, cp.archived_at, cp.marked_unread, cp.last_read_at, cp.disappearing_seconds
    FROM public.chat_participants cp, me
    WHERE cp.user_id = me.uid
  )
  SELECT
    mr.room_id,
    mr.pinned_at,
    mr.muted_until,
    mr.archived_at,
    mr.marked_unread,
    mr.last_read_at,
    mr.disappearing_seconds,
    (
      CASE
        WHEN mr.marked_unread THEN GREATEST(1, COALESCE(uc.cnt, 0))
        ELSE COALESCE(uc.cnt, 0)
      END
    )::integer AS unread_count_effective,
    me.my_read_receipts AS caller_read_receipts,
    COALESCE(peer.peer_read_receipts, true) AS peer_read_receipts,
    peer.peer_online_visible,
    CASE WHEN peer.peer_online_visible THEN peer.last_seen ELSE NULL END AS peer_last_seen
  FROM my_rooms mr
  CROSS JOIN me
  LEFT JOIN LATERAL (
    SELECT count(*)::integer AS cnt
    FROM public.chat_room_messages um
    WHERE um.room_id = mr.room_id
      AND um.sender_id <> me.uid
      AND um.read_at IS NULL
      AND (mr.last_read_at IS NULL OR um.created_at > mr.last_read_at)
      AND um.deleted_at IS NULL
      AND (um.expires_at IS NULL OR um.expires_at > timezone('utc', now()))
      AND NOT EXISTS (
        SELECT 1 FROM public.chat_message_hidden h WHERE h.message_id = um.id AND h.user_id = me.uid
      )
  ) uc ON true
  LEFT JOIN LATERAL (
    SELECT
      pp.last_seen,
      COALESCE((np.chat_privacy->>'read_receipts')::boolean, true) AS peer_read_receipts,
      CASE COALESCE(np.chat_privacy->>'online_visibility', 'everyone')
        WHEN 'nobody' THEN false
        WHEN 'mutual' THEN (
          EXISTS (SELECT 1 FROM public.user_followers uf1 WHERE uf1.follower_id = me.uid AND uf1.following_id = pp.id)
          AND EXISTS (SELECT 1 FROM public.user_followers uf2 WHERE uf2.follower_id = pp.id AND uf2.following_id = me.uid)
        )
        ELSE true
      END AS peer_online_visible
    FROM public.chat_participants cp_peer
    JOIN public.public_profiles pp ON pp.id = cp_peer.user_id
    LEFT JOIN public.notification_preferences np ON np.user_id = cp_peer.user_id
    WHERE cp_peer.room_id = mr.room_id
      AND cp_peer.user_id <> me.uid
    LIMIT 1
  ) peer ON true;
$$;

REVOKE ALL ON FUNCTION public.get_chat_inbox_extended() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_chat_inbox_extended() TO authenticated;

-- 8. Disappearing Expiry Stamp & Push Notification Trigger + Periodic Cleanup Cron
CREATE OR REPLACE FUNCTION public.purge_expired_chat_messages()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := timezone('utc', now());
  v_count integer := 0;
BEGIN
  UPDATE public.chat_room_messages
  SET
    deleted_at = v_now,
    text_content = '',
    media_url = NULL,
    media_type = NULL,
    file_name = NULL,
    file_size = NULL,
    voice_duration = NULL,
    waveform_peaks = NULL,
    blur_preview = NULL,
    updated_at = v_now
  WHERE expires_at IS NOT NULL
    AND expires_at <= v_now
    AND deleted_at IS NULL;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_chat_messages() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-expired-chat-messages') THEN
    PERFORM cron.schedule(
      'purge-expired-chat-messages',
      '*/15 * * * *',
      'SELECT public.purge_expired_chat_messages();'
    );
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.trg_before_insert_chat_message_expiry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_secs integer;
BEGIN
  IF NEW.expires_at IS NULL THEN
    SELECT MAX(cp.disappearing_seconds) INTO v_secs
    FROM public.chat_participants cp
    WHERE cp.room_id = NEW.room_id;

    IF v_secs IS NOT NULL AND v_secs > 0 THEN
      NEW.expires_at := timezone('utc', now()) + make_interval(secs => v_secs);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_chat_message_set_expiry') THEN
    CREATE TRIGGER trg_chat_message_set_expiry
      BEFORE INSERT ON public.chat_room_messages
      FOR EACH ROW
      EXECUTE FUNCTION public.trg_before_insert_chat_message_expiry();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_chat_message_dispatch_push') THEN
    CREATE TRIGGER trg_chat_message_dispatch_push
      AFTER INSERT ON public.chat_room_messages
      FOR EACH ROW
      EXECUTE FUNCTION public.trg_after_insert_chat_message_push();
  END IF;
END $$;
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_headers_raw text := current_setting('request.headers', true);
  v_auth_header text;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF v_headers_raw IS NOT NULL AND length(v_headers_raw) > 2 THEN
    v_auth_header := v_headers_raw::jsonb ->> 'authorization';
  END IF;

  IF v_auth_header IS NOT NULL AND v_auth_header LIKE 'Bearer %' THEN
    PERFORM net.http_post(
      url := 'https://sjcfagpjstbfxuiwhlps.supabase.co/functions/v1/send-chat-push',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', v_auth_header
      ),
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

DROP TRIGGER IF EXISTS trg_chat_message_dispatch_push ON public.chat_room_messages;
CREATE TRIGGER trg_chat_message_dispatch_push
  AFTER INSERT ON public.chat_room_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_after_insert_chat_message_push();
