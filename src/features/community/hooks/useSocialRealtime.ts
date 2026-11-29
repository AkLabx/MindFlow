import { useEffect, useCallback, useState, useRef } from 'react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../auth/context/AuthContext';
import { useQueryClient } from '@tanstack/react-query';

const TYPING_THROTTLE_MS = 2500;

export function useSocialRealtime(roomId?: string) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isOtherUserTyping, setIsOtherUserTyping] = useState(false);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTypingTrueSentAtRef = useRef<number>(0);

  useEffect(() => {
    if (!user || !roomId) return;

    let typingTimeout: ReturnType<typeof setTimeout> | null = null;
    lastTypingTrueSentAtRef.current = 0;

    // Room-specific broadcast channel for ephemeral events (typing, receipts)
    const roomChannel = supabase.channel(`room_events:${roomId}`);
    channelRef.current = roomChannel;

    roomChannel
      .on('broadcast', { event: 'typing' }, (payload: any) => {
        if (payload?.payload?.user_id !== user.id) {
          const isTyping = Boolean(payload?.payload?.isTyping);
          setIsOtherUserTyping(isTyping);

          if (typingTimeout) clearTimeout(typingTimeout);
          if (isTyping) {
            typingTimeout = setTimeout(() => {
              setIsOtherUserTyping(false);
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
      channelRef.current = null;
      supabase.removeChannel(roomChannel);
    };
  }, [user, roomId, queryClient]);

  const sendTypingStatus = useCallback(
    async (isTyping: boolean) => {
      if (!user || !roomId) return;
      const now = Date.now();
      if (isTyping) {
        if (now - lastTypingTrueSentAtRef.current < TYPING_THROTTLE_MS) {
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
        payload: { room_id: roomId, user_id: user.id, isTyping },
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

  return { isOtherUserTyping, sendTypingStatus, broadcastReceipt };
}
