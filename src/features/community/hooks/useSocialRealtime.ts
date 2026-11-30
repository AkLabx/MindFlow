import { useEffect, useCallback, useState, useRef } from 'react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../auth/context/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { buildRoomSnippet, type ChatMessage, type ChatRoom } from '../api/chatApi';
import { chatCacheService } from '../services/chatCacheService';

const TYPING_THROTTLE_MS = 2500;
const MAX_INBOX_BROADCAST_ROOMS = 25;

export type PeerChatActivity = 'idle' | 'typing' | 'recording';

export interface UseSocialRealtimeOptions {
  onBroadcastMessage?: (msg: Partial<ChatMessage> & { id: string; room_id: string; sender_id: string; created_at: string }) => void;
}

export function useSocialRealtime(roomId?: string, options?: UseSocialRealtimeOptions) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [peerActivity, setPeerActivity] = useState<PeerChatActivity>('idle');
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingTrueSentAtRef = useRef<number>(0);
  const onBroadcastMessageRef = useRef(options?.onBroadcastMessage);
  onBroadcastMessageRef.current = options?.onBroadcastMessage;

  const isOtherUserTyping = peerActivity !== 'idle';

  useEffect(() => {
    if (!user || !roomId) return;

    let typingTimeout: ReturnType<typeof setTimeout> | null = null;
    lastTypingTrueSentAtRef.current = 0;

    // Room-specific broadcast channel for ephemeral events (typing, recording, receipts, instant messages)
    const roomChannel = supabase.channel(`room_events:${roomId}`);
    channelRef.current = roomChannel;

    roomChannel
      .on('broadcast', { event: 'typing' }, (payload: any) => {
        if (payload?.payload?.user_id !== user.id) {
          const isActive = Boolean(payload?.payload?.isTyping);
          const mode = payload?.payload?.mode === 'recording' ? 'recording' : 'typing';
          setPeerActivity(isActive ? mode : 'idle');

          if (typingTimeout) clearTimeout(typingTimeout);
          if (isActive) {
            typingTimeout = setTimeout(() => {
              setPeerActivity('idle');
            }, 4000);
          }
        }
      })
      .on('broadcast', { event: 'receipt' }, (payload: any) => {
        // Receipt payload: { status: 'delivered' | 'read', messageIds: string[], reader_id: string }
        if (payload?.payload?.reader_id !== user.id) {
          const { status, messageIds } = payload.payload;
          if (messageIds && messageIds.length > 0) {
            const nowIso = new Date().toISOString();
            queryClient.setQueryData<any[]>(['chat-messages', roomId], (old) => {
              if (!old) return old;
              return old.map((m) =>
                messageIds.includes(m.id)
                  ? {
                      ...m,
                      status,
                      delivered_at: m.delivered_at || nowIso,
                      read_at: status === 'read' ? m.read_at || nowIso : m.read_at,
                    }
                  : m
              );
            });
          }
        }
      })
      .on('broadcast', { event: 'new_message' }, (payload: any) => {
        const incoming = payload?.payload;
        if (incoming?.id && incoming?.sender_id && incoming.sender_id !== user.id) {
          if (typingTimeout) {
            clearTimeout(typingTimeout);
            typingTimeout = null;
          }
          setPeerActivity('idle');
          onBroadcastMessageRef.current?.(incoming);
        }
      })
      .subscribe();

    return () => {
      if (typingTimeout) clearTimeout(typingTimeout);
      setPeerActivity('idle');
      channelRef.current = null;
      supabase.removeChannel(roomChannel);
    };
  }, [user, roomId, queryClient]);

  const sendTypingStatus = useCallback(
    async (isTyping: boolean, mode: 'typing' | 'recording' = 'typing') => {
      if (!user || !roomId) return;
      const now = Date.now();
      if (isTyping) {
        if (now - lastTypingTrueSentAtRef.current < TYPING_THROTTLE_MS && mode === 'typing') {
          return;
        }
        lastTypingTrueSentAtRef.current = now;
      } else {
        lastTypingTrueSentAtRef.current = 0;
      }

      const channel = channelRef.current || supabase.channel(`room_events:${roomId}`);
      await channel.send({
        type: 'broadcast',
        event: 'typing',
        payload: { room_id: roomId, user_id: user.id, isTyping, mode },
      });
    },
    [user, roomId]
  );

  const broadcastReceipt = useCallback(
    async (status: 'delivered' | 'read', messageIds: string[]) => {
      if (!user || !roomId || messageIds.length === 0) return;
      const channel = channelRef.current || supabase.channel(`room_events:${roomId}`);
      await channel.send({
        type: 'broadcast',
        event: 'receipt',
        payload: { room_id: roomId, reader_id: user.id, status, messageIds },
      });
    },
    [user, roomId]
  );

  const sendMessageBroadcast = useCallback(
    async (msgPayload: Partial<ChatMessage> & { id: string; room_id: string; sender_id: string; created_at: string }) => {
      if (!user || !roomId) return;
      const channel = channelRef.current || supabase.channel(`room_events:${roomId}`);
      await channel
        .send({
          type: 'broadcast',
          event: 'new_message',
          payload: msgPayload,
        })
        .catch(() => {});
    },
    [user, roomId]
  );

  return {
    isOtherUserTyping,
    peerActivity,
    sendTypingStatus,
    broadcastReceipt,
    sendMessageBroadcast,
  };
}

/**
 * O(1) Inbox Realtime Cache Patcher & Live Typing Tracker:
 * patches room snippets, unread badges, participant membership and typing/recording status at 0ms.
 */
export function useInboxRealtimeSync(
  userId?: string,
  roomIds?: string[]
): { typingByRoom: Record<string, 'typing' | 'recording'> } {
  const queryClient = useQueryClient();
  const [typingByRoom, setTypingByRoom] = useState<Record<string, 'typing' | 'recording'>>({});
  const typingTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const sortedRoomsKey = (roomIds || [])
    .filter(Boolean)
    .slice(0, MAX_INBOX_BROADCAST_ROOMS)
    .sort()
    .join(',');

  useEffect(() => {
    if (!userId) return;

    const patchInboxRoomFromMessage = (msg: any, isInsert: boolean) => {
      if (!msg?.room_id) return;
      if (isInsert && msg.id) {
        if (seenMsgIdsRef.current.has(msg.id)) {
          return;
        }
        seenMsgIdsRef.current.add(msg.id);
        if (seenMsgIdsRef.current.size > 300) {
          seenMsgIdsRef.current.clear();
        }
      }

      queryClient.setQueryData<ChatRoom[]>(['chat-rooms', userId], (oldRooms) => {
        if (!oldRooms) return oldRooms;
        const idx = oldRooms.findIndex((r) => r.id === msg.room_id);
        if (idx === -1) return oldRooms;

        const target = oldRooms[idx];
        const snippet = buildRoomSnippet({
          deleted_at: msg.deleted_at,
          media_type: msg.media_type,
          text_content: msg.text_content,
          file_name: msg.file_name,
        });
        const isIncoming = msg.sender_id !== userId;
        const msgTime = msg.created_at ? new Date(msg.created_at).getTime() : Date.now();
        const prevTime = target.last_message_created_at
          ? new Date(target.last_message_created_at).getTime()
          : 0;
        const shouldAdvanceSnippet = isInsert || msgTime >= prevTime;

        const nextUnread =
          isInsert && isIncoming && !msg.read_at && !msg.deleted_at
            ? Math.max(0, (target.unread_count || 0) + 1)
            : target.unread_count || 0;

        const nextStatus: ChatRoom['last_message_status'] = msg.read_at
          ? 'read'
          : msg.delivered_at
          ? 'delivered'
          : target.last_message_status || 'sent';

        const updated: ChatRoom = {
          ...target,
          last_message: shouldAdvanceSnippet ? snippet : target.last_message,
          last_message_media_type: shouldAdvanceSnippet
            ? msg.media_type || null
            : target.last_message_media_type,
          last_message_created_at: shouldAdvanceSnippet
            ? msg.created_at || new Date().toISOString()
            : target.last_message_created_at,
          last_message_sender_id: shouldAdvanceSnippet
            ? msg.sender_id
            : target.last_message_sender_id,
          last_message_status: shouldAdvanceSnippet ? nextStatus : target.last_message_status,
          unread_count: nextUnread,
        };

        const cloned = [...oldRooms];
        cloned[idx] = updated;
        cloned.sort((a, b) => {
          const pinA = a.pinned_at ? new Date(a.pinned_at).getTime() : 0;
          const pinB = b.pinned_at ? new Date(b.pinned_at).getTime() : 0;
          if (pinA !== pinB) return pinB - pinA;
          const tA = new Date(a.last_message_created_at || a.created_at).getTime();
          const tB = new Date(b.last_message_created_at || b.created_at).getTime();
          return tB - tA;
        });

        chatCacheService.saveCachedRooms(cloned).catch(() => {});
        return cloned;
      });
    };

    const activeRoomSet = new Set(sortedRoomsKey ? sortedRoomsKey.split(',').filter(Boolean) : []);

    const channel = supabase.channel(`inbox_updates:${userId}`);
    if (typeof channel.on === 'function') {
      channel
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'chat_room_messages' },
          (payload: any) => {
            const targetRoomId = payload?.new?.room_id || payload?.old?.room_id;
            if (!targetRoomId) return;
            if (activeRoomSet.size > 0 && !activeRoomSet.has(targetRoomId)) {
              // Unknown room — may be a newly added conversation; refresh inbox once
              queryClient.invalidateQueries({ queryKey: ['chat-rooms', userId] });
              return;
            }
            if (payload?.eventType === 'INSERT' && payload?.new) {
              patchInboxRoomFromMessage(payload.new, true);
              setTypingByRoom((prev) => {
                if (!prev[targetRoomId]) return prev;
                const next = { ...prev };
                delete next[targetRoomId];
                return next;
              });
            } else if (payload?.eventType === 'UPDATE' && payload?.new) {
              patchInboxRoomFromMessage(payload.new, false);
            }
            queryClient.invalidateQueries({ queryKey: ['chat-rooms', userId] });
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'chat_participants',
            filter: `user_id=eq.${userId}`,
          },
          () => {
            queryClient.invalidateQueries({ queryKey: ['chat-rooms', userId] });
          }
        );
    }
    channel.subscribe?.();

    const activeIds = Array.from(activeRoomSet);
    const roomBroadcastChannels = activeIds.map((rid) => {
      const ch = supabase.channel(`room_events:${rid}`);
      if (typeof ch.on === 'function') {
        ch.on('broadcast', { event: 'typing' }, (evt: any) => {
          const data = evt?.payload;
          if (!data || data.user_id === userId) return;

          if (typingTimersRef.current[rid]) {
            clearTimeout(typingTimersRef.current[rid]);
            delete typingTimersRef.current[rid];
          }

          if (data.isTyping) {
            const act: 'typing' | 'recording' =
              data.mode === 'recording' ? 'recording' : 'typing';
            setTypingByRoom((prev) => (prev[rid] === act ? prev : { ...prev, [rid]: act }));
            typingTimersRef.current[rid] = setTimeout(() => {
              delete typingTimersRef.current[rid];
              setTypingByRoom((prev) => {
                if (!prev[rid]) return prev;
                const next = { ...prev };
                delete next[rid];
                return next;
              });
            }, 4500);
          } else {
            setTypingByRoom((prev) => {
              if (!prev[rid]) return prev;
              const next = { ...prev };
              delete next[rid];
              return next;
            });
          }
        }).on('broadcast', { event: 'new_message' }, (evt: any) => {
          const msg = evt?.payload;
          if (!msg || msg.sender_id === userId) return;
          if (typingTimersRef.current[rid]) {
            clearTimeout(typingTimersRef.current[rid]);
            delete typingTimersRef.current[rid];
          }
          setTypingByRoom((prev) => {
            if (!prev[rid]) return prev;
            const next = { ...prev };
            delete next[rid];
            return next;
          });
          patchInboxRoomFromMessage(msg, true);
        });
      }
      ch.subscribe?.();
      return ch;
    });

    return () => {
      Object.values(typingTimersRef.current).forEach((t) => clearTimeout(t));
      typingTimersRef.current = {};
      supabase.removeChannel?.(channel);
      roomBroadcastChannels.forEach((ch) => supabase.removeChannel?.(ch));
    };
  }, [userId, sortedRoomsKey, queryClient]);

  return { typingByRoom };
}
