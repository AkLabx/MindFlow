-- ============================================================================
-- MindFlow v1.0.385.8.2.2 (Gen 2 Step 5L)
-- WhatsApp-Parity Chatroom RLS Hardening, Receipt RPCs, Delta Inbox Summary,
-- Grouped Photo Albums (batch_id), Delete-for-Me / Delete-for-Everyone, & Storage Guard
-- Applied remotely across part1, part2, part3a, part3b on sjcfagpjstbfxuiwhlps.
-- ============================================================================

-- 1. Additive Schema: Album grouping (`batch_id`) & per-user hidden messages (`chat_message_hidden`)
ALTER TABLE public.chat_room_messages
  ADD COLUMN IF NOT EXISTS batch_id uuid;

CREATE INDEX IF NOT EXISTS idx_chat_room_msgs_room_created_desc
  ON public.chat_room_messages (room_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_room_msgs_batch_id
  ON public.chat_room_messages (batch_id)
  WHERE batch_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_room_msgs_unread_room
  ON public.chat_room_messages (room_id, sender_id)
  WHERE read_at IS NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.chat_message_hidden (
  message_id uuid NOT NULL REFERENCES public.chat_room_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  hidden_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (message_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_message_hidden_user_id
  ON public.chat_message_hidden (user_id);

ALTER TABLE public.chat_message_hidden ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own hidden messages"
  ON public.chat_message_hidden
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can hide messages for themselves"
  ON public.chat_message_hidden
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY "Users can unhide own hidden messages"
  ON public.chat_message_hidden
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 2. Non-recursive room membership helper (avoids 42P17 RLS recursion on chat_participants)
CREATE OR REPLACE FUNCTION public.is_chat_room_member(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.chat_participants cp
    WHERE cp.room_id = p_room_id
      AND cp.user_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.is_chat_room_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_chat_room_member(uuid) TO authenticated;

-- 3. Lock down legacy broad `TO public` policies & duplicate permissive policies via ALTER POLICY
ALTER POLICY "Auth read chat rooms" ON public.chat_rooms
  TO authenticated
  USING (public.is_chat_room_member(id));

ALTER POLICY "Users can view rooms" ON public.chat_rooms
  TO authenticated
  USING (false);

ALTER POLICY "Users can view rooms they are in" ON public.chat_rooms
  TO authenticated
  USING (false);

ALTER POLICY "Auth insert chat rooms" ON public.chat_rooms
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) IS NOT NULL);

ALTER POLICY "Users can create chat rooms" ON public.chat_rooms
  TO authenticated
  WITH CHECK (false);

ALTER POLICY "Users can create rooms" ON public.chat_rooms
  TO authenticated
  WITH CHECK (false);

ALTER POLICY "Users can view participants" ON public.chat_participants
  TO authenticated
  USING (public.is_chat_room_member(room_id));

ALTER POLICY "Users can insert participants" ON public.chat_participants
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) IS NOT NULL
    AND (
      (SELECT auth.uid()) = user_id
      OR public.is_chat_room_member(room_id)
    )
  );

ALTER POLICY "Auth read messages" ON public.chat_room_messages
  TO authenticated
  USING (public.is_chat_room_member(room_id));

ALTER POLICY "Users can view messages in their rooms" ON public.chat_room_messages
  TO authenticated
  USING (false);

ALTER POLICY "Auth insert messages" ON public.chat_room_messages
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = sender_id
    AND public.is_chat_room_member(room_id)
    AND NOT (
      EXISTS (
        SELECT 1
        FROM public.chat_rooms cr
        WHERE cr.id = chat_room_messages.room_id
          AND cr.type = 'direct'
      )
      AND EXISTS (
        SELECT 1
        FROM public.chat_participants cp
        JOIN public.user_blocks ub
          ON (
            (ub.blocker_id = cp.user_id AND ub.blocked_id = (SELECT auth.uid()))
            OR (ub.blocker_id = (SELECT auth.uid()) AND ub.blocked_id = cp.user_id)
          )
        WHERE cp.room_id = chat_room_messages.room_id
          AND cp.user_id <> (SELECT auth.uid())
      )
    )
  );

ALTER POLICY "Users can insert messages in their rooms" ON public.chat_room_messages
  TO authenticated
  WITH CHECK (false);

ALTER POLICY "Users can update their own messages" ON public.chat_room_messages
  TO authenticated
  USING (
    (SELECT auth.uid()) = sender_id
    AND public.is_chat_room_member(room_id)
  )
  WITH CHECK (
    (SELECT auth.uid()) = sender_id
    AND public.is_chat_room_member(room_id)
  );

ALTER POLICY "Users can view likes for messages in their rooms" ON public.chat_message_likes
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.chat_room_messages m
      WHERE m.id = chat_message_likes.message_id
        AND public.is_chat_room_member(m.room_id)
    )
  );

ALTER POLICY "Users can add their own likes" ON public.chat_message_likes
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.chat_room_messages m
      WHERE m.id = chat_message_likes.message_id
        AND public.is_chat_room_member(m.room_id)
    )
  );

ALTER POLICY "Users can remove their own likes" ON public.chat_message_likes
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

ALTER POLICY "Users can view reactions in their rooms" ON public.chat_message_reactions
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.chat_room_messages m
      WHERE m.id = chat_message_reactions.message_id
        AND public.is_chat_room_member(m.room_id)
    )
  );

ALTER POLICY "Users can add their reactions" ON public.chat_message_reactions
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND EXISTS (
      SELECT 1
      FROM public.chat_room_messages m
      WHERE m.id = chat_message_reactions.message_id
        AND public.is_chat_room_member(m.room_id)
    )
  );

-- 4. Storage RLS hardening on `storage.objects` for `chat_media`
ALTER POLICY "Anyone can view public chat media" ON storage.objects
  TO public
  USING (false);

ALTER POLICY "Public read chat_media" ON storage.objects
  TO public
  USING (bucket_id = 'chat_media'::text);

ALTER POLICY "Auth insert chat_media" ON storage.objects
  TO authenticated
  WITH CHECK (
    bucket_id = 'chat_media'::text
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

ALTER POLICY "Authenticated users can upload chat media" ON storage.objects
  TO authenticated
  WITH CHECK (false);

ALTER POLICY "Users can update their own chat media" ON storage.objects
  TO authenticated
  USING (
    bucket_id = 'chat_media'::text
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'chat_media'::text
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

ALTER POLICY "Users can delete their own chat media" ON storage.objects
  TO authenticated
  USING (
    bucket_id = 'chat_media'::text
    AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  );

-- 5. SECURITY DEFINER RPC: Mark room messages read by recipient (never opens message content edits)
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
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_chat_room_member(p_room_id) THEN
    RAISE EXCEPTION 'Not a member of this chat room';
  END IF;

  UPDATE public.chat_room_messages
  SET
    read_at = COALESCE(read_at, v_now),
    delivered_at = COALESCE(delivered_at, v_now)
  WHERE room_id = p_room_id
    AND sender_id <> v_uid
    AND read_at IS NULL
    AND deleted_at IS NULL;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_chat_room_read(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_chat_room_read(uuid) TO authenticated;

-- 6. SECURITY DEFINER RPC: Mark incoming room messages delivered by recipient
CREATE OR REPLACE FUNCTION public.mark_chat_messages_delivered(p_room_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_now timestamptz := timezone('utc', now());
  v_count integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_chat_room_member(p_room_id) THEN
    RAISE EXCEPTION 'Not a member of this chat room';
  END IF;

  UPDATE public.chat_room_messages
  SET delivered_at = COALESCE(delivered_at, v_now)
  WHERE room_id = p_room_id
    AND sender_id <> v_uid
    AND delivered_at IS NULL
    AND deleted_at IS NULL;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_chat_messages_delivered(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_chat_messages_delivered(uuid) TO authenticated;

-- 7. SECURITY DEFINER RPC: Delta O(rooms) inbox summary (replaces unpaged message scans)
CREATE OR REPLACE FUNCTION public.get_chat_inbox_summary()
RETURNS TABLE (
  room_id uuid,
  room_type text,
  room_created_at timestamptz,
  room_updated_at timestamptz,
  participant_ids uuid[],
  last_message_id uuid,
  last_message_text text,
  last_message_media_type text,
  last_message_file_name text,
  last_message_sender_id uuid,
  last_message_created_at timestamptz,
  last_message_deleted_at timestamptz,
  last_message_delivered_at timestamptz,
  last_message_read_at timestamptz,
  unread_count integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH my_rooms AS (
    SELECT cr.id, cr.type::text AS room_type, cr.created_at, cr.updated_at
    FROM public.chat_participants cp
    JOIN public.chat_rooms cr ON cr.id = cp.room_id
    WHERE cp.user_id = (SELECT auth.uid())
  )
  SELECT
    mr.id AS room_id,
    mr.room_type,
    mr.created_at AS room_created_at,
    mr.updated_at AS room_updated_at,
    ARRAY(
      SELECT cp2.user_id
      FROM public.chat_participants cp2
      WHERE cp2.room_id = mr.id
    ) AS participant_ids,
    lm.id AS last_message_id,
    lm.text_content AS last_message_text,
    lm.media_type AS last_message_media_type,
    lm.file_name AS last_message_file_name,
    lm.sender_id AS last_message_sender_id,
    lm.created_at AS last_message_created_at,
    lm.deleted_at AS last_message_deleted_at,
    lm.delivered_at AS last_message_delivered_at,
    lm.read_at AS last_message_read_at,
    COALESCE((
      SELECT count(*)::integer
      FROM public.chat_room_messages um
      WHERE um.room_id = mr.id
        AND um.sender_id <> (SELECT auth.uid())
        AND um.read_at IS NULL
        AND um.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1
          FROM public.chat_message_hidden h
          WHERE h.message_id = um.id
            AND h.user_id = (SELECT auth.uid())
        )
    ), 0) AS unread_count
  FROM my_rooms mr
  LEFT JOIN LATERAL (
    SELECT m.id, m.text_content, m.media_type, m.file_name, m.sender_id, m.created_at, m.deleted_at, m.delivered_at, m.read_at
    FROM public.chat_room_messages m
    WHERE m.room_id = mr.id
      AND NOT EXISTS (
        SELECT 1
        FROM public.chat_message_hidden h
        WHERE h.message_id = m.id
          AND h.user_id = (SELECT auth.uid())
      )
    ORDER BY m.created_at DESC
    LIMIT 1
  ) lm ON true
  ORDER BY COALESCE(lm.created_at, mr.created_at) DESC;
$$;

REVOKE ALL ON FUNCTION public.get_chat_inbox_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_chat_inbox_summary() TO authenticated;

-- 8. SECURITY DEFINER RPC: Delete for Me (per-user hidden row)
CREATE OR REPLACE FUNCTION public.delete_chat_message_for_me(p_message_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_room_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT m.room_id INTO v_room_id
  FROM public.chat_room_messages m
  WHERE m.id = p_message_id;

  IF v_room_id IS NULL THEN
    RAISE EXCEPTION 'Message not found';
  END IF;

  IF NOT public.is_chat_room_member(v_room_id) THEN
    RAISE EXCEPTION 'Not a member of this chat room';
  END IF;

  INSERT INTO public.chat_message_hidden (message_id, user_id)
  VALUES (p_message_id, v_uid)
  ON CONFLICT (message_id, user_id) DO NOTHING;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_chat_message_for_me(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_chat_message_for_me(uuid) TO authenticated;

-- 9. SECURITY DEFINER RPC: Delete for Everyone (sender + 60h guard + content/media scrub, returns storage path)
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

  UPDATE public.chat_room_messages
  SET
    deleted_at = COALESCE(deleted_at, timezone('utc', now())),
    text_content = '',
    media_url = NULL,
    media_type = NULL,
    file_name = NULL,
    file_size = NULL,
    voice_duration = NULL,
    updated_at = timezone('utc', now())
  WHERE id = p_message_id;

  RETURN v_file_path;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_chat_message_for_everyone(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_chat_message_for_everyone(uuid) TO authenticated;

-- 10. SECURITY DEFINER RPC: Block-aware direct room lookup/creation (atomic + race-safe)
CREATE OR REPLACE FUNCTION public.create_or_get_direct_chat_room(p_peer_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_existing_room_id uuid;
  v_new_room_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_peer_id IS NULL OR p_peer_id = v_uid THEN
    RAISE EXCEPTION 'Invalid peer participant';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.user_blocks ub
    WHERE (ub.blocker_id = v_uid AND ub.blocked_id = p_peer_id)
       OR (ub.blocker_id = p_peer_id AND ub.blocked_id = v_uid)
  ) THEN
    RAISE EXCEPTION 'Cannot start conversation with a blocked user';
  END IF;

  SELECT cr.id INTO v_existing_room_id
  FROM public.chat_rooms cr
  JOIN public.chat_participants cp1 ON cp1.room_id = cr.id AND cp1.user_id = v_uid
  JOIN public.chat_participants cp2 ON cp2.room_id = cr.id AND cp2.user_id = p_peer_id
  WHERE cr.type = 'direct'
  ORDER BY cr.created_at ASC
  LIMIT 1;

  IF v_existing_room_id IS NOT NULL THEN
    RETURN v_existing_room_id;
  END IF;

  INSERT INTO public.chat_rooms (type)
  VALUES ('direct')
  RETURNING id INTO v_new_room_id;

  INSERT INTO public.chat_participants (room_id, user_id)
  VALUES (v_new_room_id, v_uid), (v_new_room_id, p_peer_id)
  ON CONFLICT DO NOTHING;

  RETURN v_new_room_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_or_get_direct_chat_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_or_get_direct_chat_room(uuid) TO authenticated;
