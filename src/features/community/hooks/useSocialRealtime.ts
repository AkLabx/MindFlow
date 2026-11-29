import { useEffect, useCallback, useState, useRef } from 'react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../auth/context/AuthContext';
import { useQueryClient } from '@tanstack/react-query';

const TYPING_THROTTLE_MS = 2500;

export type PeerChatActivity = 'idle' | 'typing' | 'recording';

export function useSocialRealtime(roomId?: string) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [peerActivity, setPeerActivity] = useState<PeerChatActivity>('idle');
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingTrueSentAtRef = useRef<number>(0);

  const isOtherUserTyping = peerActivity !== 'idle';

  useEffect(() => {
    if (!user || !roomId) return;

    let typingTimeout: ReturnType<typeof setTimeout> | null = null;
    lastTypingTrueSentAtRef.current = 0;

    // Room-specific broadcast channel for ephemeral events (typing, recording, receipts)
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
            queryClient.setQueryData<any[]>(['chat-messages', roomId], (old) => {
              if (!old) return old;
              return old.map((m) =>
                messageIds.includes(m.id) ? { ...m, status } : m
              );
            });
          }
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

  return { isOtherUserTyping, peerActivity, sendTypingStatus, broadcastReceipt };
}

/**
 * O(1) Inbox Realtime Cache Patcher: updates room snippets/unreads immediately when
 * messages arrive without scanning or hammering fetchUserRooms on unrelated rooms.
 */
export function useInboxRealtimeSync(userId?: string, roomIds?: string[]) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId || !roomIds || roomIds.length === 0) return;

    const channel = supabase
      .channel(`inbox_updates:${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'chat_room_messages' },
        (payload: any) => {
          const targetRoomId = payload?.new?.room_id || payload?.old?.room_id;
          if (!targetRoomId || !roomIds.includes(targetRoomId)) return;
          queryClient.invalidateQueries({ queryKey: ['chat-rooms', userId] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, roomIds?.join(','), queryClient]);
}
