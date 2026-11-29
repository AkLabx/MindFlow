import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/context/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchUserRooms,
  fetchRoomById,
  fetchMessages,
  sendMessage,
  uploadChatMedia,
  markMessagesAsRead,
  toggleMessageReaction,
  deleteChatMessage,
  ChatMessage,
  ChatRoom,
} from '../api/chatApi';
import { chatCacheService } from '../services/chatCacheService';
import { supabase } from '../../../lib/supabase';
import { Virtuoso, VirtuosoHandle } from 'react-virtuoso';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowDown } from 'lucide-react';
import { useSocialRealtime } from '../hooks/useSocialRealtime';
import { usePresenceStore } from '../../../stores/usePresenceStore';
import { ChatTopBar } from '../components/chat/ChatTopBar';
import { ChatWallpaper } from '../components/chat/ChatWallpaper';
import { ChatInputBar, BatchMediaUploadItem } from '../components/chat/ChatInputBar';
import { ChatMessageItem } from './ChatMessageItem';
import { MediaLightbox, MediaLightboxItem } from '../components/chat/MediaLightbox';
import { formatMessageTime } from '../utils/chatTheme';
import { ReportModal } from '../components/reports/ReportModal';
import { BlockUserPromptModal } from '../components/reports/BlockUserPromptModal';
import { checkBlockStatus, blockUser, unblockUser } from '../api/communityApi';
import { submitReport } from '../api/reportsApi';
import { useNotification } from '../../../hooks/useNotification';
import { getCanonicalAvatarUrl } from '../../../utils/avatar';
import { VerifyIdentityModal, useVerificationGate } from '../../auth/components/VerifyIdentityModal';

export const ActiveChatRoom: React.FC = () => {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, profile } = useAuth();
  const verificationGate = useVerificationGate(user, profile);
  const queryClient = useQueryClient();
  const virtuosoRef = useRef<VirtuosoHandle>(null);
  const { showToast } = useNotification();

  const inboxReturnCandidate = (location.state as { inboxReturnTo?: unknown } | null)?.inboxReturnTo;
  const inboxReturnTo =
    typeof inboxReturnCandidate === 'string' &&
    inboxReturnCandidate.startsWith('/') &&
    !inboxReturnCandidate.startsWith('//')
      ? inboxReturnCandidate
      : null;

  // Modals & Media State
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isBlockPromptOpen, setIsBlockPromptOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [pendingUnreadCount, setPendingUnreadCount] = useState(0);
  const isAtBottomRef = useRef(true);

  // Dynamic visual viewport accommodation for mobile software keyboard
  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const updateViewport = () => {
      if (window.visualViewport) {
        setViewportHeight(window.visualViewport.height);
      }
    };
    updateViewport();
    window.visualViewport.addEventListener('resize', updateViewport);
    window.visualViewport.addEventListener('scroll', updateViewport);
    return () => {
      window.visualViewport?.removeEventListener('resize', updateViewport);
      window.visualViewport?.removeEventListener('scroll', updateViewport);
    };
  }, []);

  const scrollToBottom = useCallback((behavior: 'smooth' | 'auto' = 'smooth') => {
    virtuosoRef.current?.scrollToIndex({
      index: 'LAST',
      align: 'end',
      behavior,
    });
  }, []);

  // Fetch Rooms
  const { data: rooms } = useQuery({
    queryKey: ['chat-rooms', user?.id],
    queryFn: () => fetchUserRooms(user!.id),
    enabled: !!user,
  });

  const cachedRoom = rooms?.find((r) => r.id === roomId);

  const { data: fetchedRoom } = useQuery({
    queryKey: ['chat-room-detail', roomId],
    queryFn: () => fetchRoomById(roomId!),
    enabled: !!roomId && !cachedRoom?.participants?.length,
    staleTime: 1000 * 60,
  });

  const room: ChatRoom = cachedRoom || fetchedRoom || {
    id: roomId!,
    type: 'direct',
    created_at: '',
    updated_at: '',
  };

  const otherParticipant = room.participants?.find((p) => p.user_id !== user?.id);

  // Realtime Events (Typing, Receipts)
  const { isOtherUserTyping, sendTypingStatus, broadcastReceipt } = useSocialRealtime(room.id);

  // Presence Store
  const isOnline = usePresenceStore((state) =>
    otherParticipant ? state.isUserOnline(otherParticipant.user_id) : false
  );

  // Messages Query with 0ms Offline-First Cache Pre-seeding
  const { data: messages, isLoading } = useQuery({
    queryKey: ['chat-messages', room.id],
    queryFn: () => fetchMessages(room.id),
    staleTime: 1000 * 30, // 30s fresh window
  });

  // Hydrate from IndexedDB on initial mount if React Query cache is empty
  useEffect(() => {
    if (!messages && room.id) {
      chatCacheService.getCachedMessages(room.id).then((cached) => {
        if (cached && cached.length > 0) {
          queryClient.setQueryData(['chat-messages', room.id], cached);
        }
      });
    }
  }, [room.id, messages, queryClient]);

  // Mark unread incoming messages as read and broadcast receipt
  useEffect(() => {
    if (!messages || !user || !room.id) return;

    const unreadIncoming = messages.filter(
      (m) => m.sender_id !== user.id && !m.read_at && m.status !== 'read'
    );

    if (unreadIncoming.length > 0) {
      const ids = unreadIncoming.map((m) => m.id);
      markMessagesAsRead(room.id, ids);
      broadcastReceipt('read', ids);

      // Optimistically update local query cache
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        if (!old) return old;
        return old.map((m) => (ids.includes(m.id) ? { ...m, status: 'read' } : m));
      });

      // Clear room unread count immediately in Inbox & Profile query/IDB caches
      queryClient.setQueryData<ChatRoom[]>(['chat-rooms', user.id], (oldRooms) => {
        if (!oldRooms) return oldRooms;
        const updated = oldRooms.map((r) => (r.id === room.id ? { ...r, unread_count: 0 } : r));
        chatCacheService.saveCachedRooms(updated).catch(() => {});
        return updated;
      });
    }
  }, [messages, user, room.id, broadcastReceipt, queryClient]);

  // Supabase Postgres Realtime Subscription for incoming new messages & updates
  useEffect(() => {
    if (!room.id) return;

    const channel = supabase
      .channel(`room_messages:${room.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'chat_room_messages',
          filter: `room_id=eq.${room.id}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newMsg = payload.new as ChatMessage;

            if (newMsg.sender_id !== user?.id) {
              const incoming: ChatMessage = {
                ...newMsg,
                status: 'delivered',
              };

              queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
                if (!old) return [incoming];
                if (old.some((m) => m.id === newMsg.id)) return old;
                return [...old, incoming];
              });

              // Automatically emit delivered receipt
              broadcastReceipt('delivered', [newMsg.id]);

              // Save to IndexedDB
              chatCacheService.upsertCachedMessage(incoming);

              // Only auto-scroll when user is already at the bottom; otherwise badge the Scroll-to-Bottom FAB
              if (isAtBottomRef.current) {
                setTimeout(() => {
                  virtuosoRef.current?.scrollToIndex({
                    index: 'LAST',
                    align: 'end',
                    behavior: 'smooth',
                  });
                }, 100);
              } else {
                setPendingUnreadCount((prev) => prev + 1);
              }
            }
          } else if (payload.eventType === 'UPDATE') {
            const updatedMsg = payload.new as ChatMessage;
            queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
              if (!old) return old;
              return old.map((m) => (m.id === updatedMsg.id ? { ...m, ...updatedMsg } : m));
            });
            chatCacheService.upsertCachedMessage(updatedMsg);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [room.id, queryClient, user, broadcastReceipt]);

  // Send Message Mutation with Optimistic UI & Reconciled Cache
  const sendMutation = useMutation({
    mutationFn: (msg: Partial<ChatMessage>) => sendMessage(msg),
    onMutate: async (newMsg) => {
      await queryClient.cancelQueries({ queryKey: ['chat-messages', room.id] });
      const previousMessages = queryClient.getQueryData<ChatMessage[]>(['chat-messages', room.id]);

      const optimisticMsg: ChatMessage = {
        id: `temp-${Date.now()}`,
        room_id: room.id,
        sender_id: user!.id,
        text_content: newMsg.text_content || '',
        media_url: newMsg.media_url,
        media_type: newMsg.media_type,
        voice_duration: newMsg.voice_duration,
        file_name: newMsg.file_name,
        file_size: newMsg.file_size,
        reply_to_id: newMsg.reply_to_id,
        reply_to: replyingTo
          ? {
              id: replyingTo.id,
              sender_id: replyingTo.sender_id,
              sender_name: replyingTo.sender_id === user!.id ? 'You' : otherParticipant?.full_name || 'User',
              text_content: replyingTo.text_content,
              media_type: replyingTo.media_type,
            }
          : null,
        created_at: new Date().toISOString(),
        status: 'sending',
      };

      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        return old ? [...old, optimisticMsg] : [optimisticMsg];
      });

      // Clear replying state
      setReplyingTo(null);

      // Scroll to bottom
      setTimeout(() => {
        virtuosoRef.current?.scrollToIndex({ index: 'LAST', align: 'end', behavior: 'smooth' });
      }, 50);

      return { previousMessages, tempId: optimisticMsg.id };
    },
    onSuccess: (realMsg, variables, context) => {
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        if (!old) return [realMsg];
        return old.map((m) =>
          m.id === context?.tempId ? { ...realMsg, reply_to: m.reply_to, status: 'sent' } : m
        );
      });
    },
    onError: (err, newMsg, context) => {
      if (context?.previousMessages) {
        queryClient.setQueryData(['chat-messages', room.id], context.previousMessages);
      }
      showToast({ title: 'Error', message: 'Failed to send message.', variant: 'error' });
    },
  });

  // Media Upload Handlers with Filename, Size & Optional Caption Metadata
  const handleUploadMedia = async (
    fileOrBlob: File | Blob,
    type: 'image' | 'file',
    metadata?: { name?: string; size?: number; caption?: string }
  ) => {
    if (!user) return;
    verificationGate.requireVerified(async () => {
      try {
        setIsUploading(true);
        const ext = type === 'image' ? 'webp' : undefined;
        const publicUrl = await uploadChatMedia(fileOrBlob, user.id, ext);

        await sendMutation.mutateAsync({
          room_id: room.id,
          sender_id: user.id,
          text_content:
            type === 'image' ? metadata?.caption || '' : metadata?.name || 'Sent an attachment',
          media_url: publicUrl,
          media_type: type,
          file_name: metadata?.name || (fileOrBlob instanceof File ? fileOrBlob.name : null),
          file_size: metadata?.size || (fileOrBlob instanceof File ? fileOrBlob.size : null),
          reply_to_id: replyingTo?.id,
        });
      } catch (err) {
        console.error('Failed to upload media:', err);
        showToast({ title: 'Error', message: 'Failed to upload media.', variant: 'error' });
      } finally {
        setIsUploading(false);
      }
    }, {
      title: 'Verify Email to Chat',
      reason: 'Link and verify a real email address with a 6-digit code before sending chat messages or attachments.',
    });
  };

  // Multi-Photo Batch Upload with Single Verification Gate & Progress Callback
  const handleUploadMediaBatch = async (
    items: BatchMediaUploadItem[],
    onProgress?: (completed: number, total: number) => void
  ): Promise<boolean> => {
    if (!user || items.length === 0) return false;

    let didStartVerified = false;
    await new Promise<void>((resolve) => {
      didStartVerified = verificationGate.requireVerified(
        async () => {
          try {
            setIsUploading(true);
            for (let i = 0; i < items.length; i += 1) {
              const item = items[i];
              const publicUrl = await uploadChatMedia(item.file, user.id, 'webp');
              await sendMutation.mutateAsync({
                room_id: room.id,
                sender_id: user.id,
                text_content: item.caption || '',
                media_url: publicUrl,
                media_type: 'image',
                file_name: item.name || (item.file instanceof File ? item.file.name : null),
                file_size: item.size || (item.file instanceof File ? item.file.size : null),
                reply_to_id: i === 0 ? replyingTo?.id : undefined,
              });
              onProgress?.(i + 1, items.length);
            }
          } catch (err) {
            console.error('Failed to upload photo batch:', err);
            showToast({
              title: 'Upload Error',
              message: 'One or more photos failed to upload.',
              variant: 'error',
            });
          } finally {
            setIsUploading(false);
            resolve();
          }
        },
        {
          title: 'Verify Email to Chat',
          reason:
            'Link and verify a real email address with a 6-digit code before sending photos in chat.',
        }
      );
      if (!didStartVerified) {
        resolve();
      }
    });

    return didStartVerified;
  };

  // Voice Note Upload Handler
  const handleSendVoice = async (audioBlob: Blob, durationSecs: number) => {
    if (!user) return;
    verificationGate.requireVerified(async () => {
      try {
        setIsUploading(true);
        const publicUrl = await uploadChatMedia(audioBlob, user.id, 'webm');

        sendMutation.mutate({
          room_id: room.id,
          sender_id: user.id,
          text_content: '',
          media_url: publicUrl,
          media_type: 'voice',
          voice_duration: durationSecs,
          reply_to_id: replyingTo?.id,
        });
      } catch (err) {
        console.error('Failed to upload voice note:', err);
        showToast({ title: 'Error', message: 'Failed to send voice note.', variant: 'error' });
      } finally {
        setIsUploading(false);
      }
    }, {
      title: 'Verify Email to Chat',
      reason: 'Link and verify a real email address with a 6-digit code before sending voice messages.',
    });
  };

  // Reactions Handler
  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!user) return;
    verificationGate.requireVerified(async () => {
      try {
        const res = await toggleMessageReaction(messageId, user.id, emoji);
        queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
          if (!old) return old;
          return old.map((m) => {
            if (m.id !== messageId) return m;
            const currentReactions = m.reactions || [];
            const filtered = currentReactions.filter((r) => r.user_id !== user.id);
            if (res.added) {
              filtered.push({ emoji: res.emoji, user_id: user.id });
            }
            return { ...m, reactions: filtered };
          });
        });
      } catch (err) {
        console.error('Failed to update reaction:', err);
      }
    }, {
      title: 'Verify Email to React',
      reason: 'Link and verify a real email address with a 6-digit code before reacting to chat messages.',
    });
  };

  // Message Deletion Handler
  const handleDeleteMessage = async (messageId: string) => {
    try {
      await deleteChatMessage(messageId);
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        if (!old) return old;
        return old.map((m) =>
          m.id === messageId ? { ...m, deleted_at: new Date().toISOString() } : m
        );
      });
      showToast({ title: 'Message Deleted', message: 'Message was deleted.', variant: 'info' });
    } catch (err) {
      console.error('Failed to delete message:', err);
      showToast({ title: 'Error', message: 'Failed to delete message.', variant: 'error' });
    }
  };

  // Block & Report Mutations
  const { data: blockStatus, refetch: refetchBlockStatus } = useQuery({
    queryKey: ['blockStatus', user?.id, otherParticipant?.user_id],
    queryFn: () => checkBlockStatus(user!.id, otherParticipant!.user_id),
    enabled: !!user?.id && !!otherParticipant?.user_id,
  });

  const blockMutation = useMutation({
    mutationFn: () => blockUser(user!.id, otherParticipant!.user_id),
    onSuccess: () => {
      showToast({ title: 'Contact Blocked', message: 'You have blocked this contact.', variant: 'success' });
      refetchBlockStatus();
    },
    onError: () => {
      showToast({ title: 'Error', message: 'Failed to block contact.', variant: 'error' });
    },
  });

  const unblockMutation = useMutation({
    mutationFn: () => unblockUser(user!.id, otherParticipant!.user_id),
    onSuccess: () => {
      showToast({ title: 'Contact Unblocked', message: 'Contact unblocked.', variant: 'success' });
      refetchBlockStatus();
    },
    onError: () => {
      showToast({ title: 'Error', message: 'Failed to unblock contact.', variant: 'error' });
    },
  });

  const reportMutation = useMutation({
    mutationFn: (data: { reason: string; customNote: string }) =>
      submitReport({
        target_id: otherParticipant!.user_id,
        reporter_id: user!.id,
        reason: data.reason,
        custom_note: data.customNote,
        evidence_data: {
          id: otherParticipant!.user_id,
          username: otherParticipant!.full_name || 'User',
          full_name: otherParticipant!.full_name || 'User',
          avatar_url: otherParticipant!.avatar_url,
          bio: null,
        },
      }),
    onSuccess: () => {
      setIsReportModalOpen(false);
      showToast({
        title: 'Report Submitted',
        message: 'Thank you for keeping MindFlow safe.',
        variant: 'success',
      });
      setIsBlockPromptOpen(true);
    },
    onError: () => {
      showToast({ title: 'Error', message: 'Failed to submit report.', variant: 'error' });
    },
  });

  const handleScrollToMessage = useCallback(
    (targetMessageId: string) => {
      if (!messages) return;
      const index = messages.findIndex((m) => m.id === targetMessageId);
      if (index !== -1) {
        virtuosoRef.current?.scrollToIndex({
          index,
          align: 'center',
          behavior: 'smooth',
        });
      }
    },
    [messages]
  );

  const roomImages = useMemo<MediaLightboxItem[]>(() => {
    if (!messages) return [];
    return messages
      .filter((m) => !m.deleted_at && m.media_type === 'image' && Boolean(m.media_url))
      .map((m) => ({
        id: m.id,
        url: m.media_url!,
        senderName: m.sender_id === user?.id ? 'You' : otherParticipant?.full_name || 'User',
        timestamp: formatMessageTime(m.created_at),
        caption: m.text_content || null,
        fileName: m.file_name || null,
      }));
  }, [messages, user?.id, otherParticipant?.full_name]);

  const handleOpenMedia = useCallback(
    (url: string, _senderName?: string, _timestamp?: string, messageId?: string) => {
      const idx = roomImages.findIndex((item) =>
        messageId ? item.id === messageId : item.url === url
      );
      setLightboxIndex(idx >= 0 ? idx : 0);
    },
    [roomImages]
  );

  return (
    <div
      style={viewportHeight ? { height: `${viewportHeight}px` } : undefined}
      className="flex flex-col flex-1 h-[100dvh] w-full bg-slate-50 dark:bg-[#020617] relative md:max-w-2xl md:mx-auto md:border-x md:border-slate-200/80 md:dark:border-slate-800 md:shadow-xl overflow-hidden select-none"
    >
      {/* MindFlow Neural Synapse Wallpaper */}
      <ChatWallpaper />

      {/* MindFlow Elevated Glass Top Bar */}
      <ChatTopBar
        onBack={() =>
          navigate(
            '/messages',
            inboxReturnTo ? { state: { returnTo: inboxReturnTo } } : undefined
          )
        }
        participant={otherParticipant}
        isOnline={isOnline}
        isTyping={isOtherUserTyping}
        isBlockedByMe={Boolean(blockStatus?.hasBlocked)}
        onToggleBlock={() => {
          if (blockStatus?.hasBlocked) unblockMutation.mutate();
          else blockMutation.mutate();
        }}
        onOpenReport={() => setIsReportModalOpen(true)}
        onViewProfile={() => {
          const target = otherParticipant?.username || otherParticipant?.user_id;
          if (target) {
            navigate(`/u/${target}`);
          }
        }}
      />

      {/* Virtualized Message Stream */}
      <div className="flex-1 min-h-0 relative z-10 flex flex-col">
        {isLoading && !messages ? (
          <div className="flex justify-center items-center h-full text-xs font-semibold text-slate-500 dark:text-slate-400">
            Loading conversation...
          </div>
        ) : (
          <Virtuoso
            ref={virtuosoRef}
            style={{ height: '100%' }}
            followOutput={(isAtBottom) => (isAtBottom ? 'smooth' : false)}
            data={messages || []}
            initialTopMostItemIndex={Math.max(0, (messages?.length || 1) - 1)}
            atBottomStateChange={(atBottom) => {
              isAtBottomRef.current = atBottom;
              setShowScrollToBottom(!atBottom);
              if (atBottom) {
                setPendingUnreadCount(0);
              }
            }}
            itemContent={(index, msg) => {
              const prevMsg = index > 0 ? messages?.[index - 1] : null;
              let showTimeSeparator = false;

              if (msg && msg.created_at) {
                if (!prevMsg) {
                  showTimeSeparator = true;
                } else {
                  const currentMsgDate = new Date(msg.created_at);
                  const prevMsgDate = new Date(prevMsg.created_at);
                  const isDifferentDay =
                    currentMsgDate.toDateString() !== prevMsgDate.toDateString();
                  if (isDifferentDay) {
                    showTimeSeparator = true;
                  }
                }
              }

              const isGroupedWithPrev = Boolean(
                prevMsg &&
                  !showTimeSeparator &&
                  !prevMsg.deleted_at &&
                  !msg.deleted_at &&
                  prevMsg.sender_id === msg.sender_id &&
                  msg.created_at &&
                  prevMsg.created_at &&
                  Math.abs(
                    new Date(msg.created_at).getTime() - new Date(prevMsg.created_at).getTime()
                  ) <= 120_000
              );

              const isMine = msg.sender_id === user?.id;

              return (
                <ChatMessageItem
                  key={msg.id}
                  msg={msg}
                  isMine={isMine}
                  showTimeSeparator={showTimeSeparator}
                  isGroupedWithPrev={isGroupedWithPrev}
                  showTail={!isGroupedWithPrev}
                  otherParticipantAvatar={getCanonicalAvatarUrl(otherParticipant, null)}
                  otherParticipantName={otherParticipant?.full_name || 'User'}
                  onReply={(targetMsg) => setReplyingTo(targetMsg)}
                  onOpenMedia={handleOpenMedia}
                  onReact={handleToggleReaction}
                  onDelete={handleDeleteMessage}
                  onScrollToMessage={handleScrollToMessage}
                />
              );
            }}
          />
        )}
      </div>

      {/* Floating Scroll to Bottom Button (with Live Unread Pill) */}
      <AnimatePresence>
        {showScrollToBottom && (
          <motion.button
            type="button"
            data-testid="chat-scroll-to-bottom-btn"
            initial={{ opacity: 0, scale: 0.8, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 10 }}
            onClick={() => {
              setPendingUnreadCount(0);
              scrollToBottom('smooth');
            }}
            className="absolute right-4 bottom-24 z-30 min-w-[44px] min-h-[44px] w-11 h-11 rounded-full bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border border-slate-200/90 dark:border-slate-800 shadow-xl active:scale-90 transition-all flex items-center justify-center hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            aria-label={
              pendingUnreadCount > 0
                ? `Scroll to ${pendingUnreadCount} new messages`
                : 'Scroll to latest messages'
            }
            title="Scroll to latest messages"
          >
            <ArrowDown size={19} strokeWidth={2.4} />
            {pendingUnreadCount > 0 && (
              <span
                data-testid="chat-scroll-unread-badge"
                className="absolute -top-2 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm tabular-nums"
              >
                {pendingUnreadCount > 99 ? '99+' : pendingUnreadCount}
              </span>
            )}
          </motion.button>
        )}
      </AnimatePresence>

      {/* MindFlow Dual-Capsule Input Bar */}
      <ChatInputBar
        onSend={(text) => {
          if (!user) return;
          verificationGate.requireVerified(
            () =>
              sendMutation.mutate({
                room_id: room.id,
                sender_id: user.id,
                text_content: text,
                reply_to_id: replyingTo?.id,
              }),
            {
              title: 'Verify Email to Chat',
              reason: 'Link and verify a real email address with a 6-digit code before sending chat messages.',
            }
          );
        }}
        onSendVoice={handleSendVoice}
        onUploadMedia={handleUploadMedia}
        onUploadMediaBatch={handleUploadMediaBatch}
        onTyping={(isTyping) => sendTypingStatus(isTyping)}
        isUploading={isUploading}
        replyingTo={
          replyingTo
            ? {
                id: replyingTo.id,
                sender_name: replyingTo.sender_id === user?.id ? 'You' : otherParticipant?.full_name || 'User',
                text_content: replyingTo.text_content,
                media_type: replyingTo.media_type,
              }
            : null
        }
        onDismissReply={() => setReplyingTo(null)}
        isBlocked={blockStatus?.isBlockedBy}
        isBlocker={blockStatus?.hasBlocked}
        onUnblock={() => unblockMutation.mutate()}
      />

      {/* Full-Screen Zoomable Gallery Media Lightbox */}
      <MediaLightbox
        isOpen={lightboxIndex !== null && roomImages.length > 0}
        onClose={() => setLightboxIndex(null)}
        items={roomImages}
        initialIndex={lightboxIndex ?? 0}
      />

      {/* Modals */}
      <ReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        onSubmit={(reason, customNote) => reportMutation.mutate({ reason, customNote })}
        targetName={otherParticipant?.full_name || 'User'}
        targetType="user"
      />

      <BlockUserPromptModal
        isOpen={isBlockPromptOpen}
        onClose={() => setIsBlockPromptOpen(false)}
        onBlock={() => blockMutation.mutate()}
        targetName={otherParticipant?.full_name || 'User'}
      />

      <VerifyIdentityModal
        isOpen={verificationGate.isModalOpen}
        onClose={verificationGate.closeModal}
        title={verificationGate.modalTitle}
        reason={verificationGate.modalReason}
        onVerified={verificationGate.handleVerified}
      />
    </div>
  );
};
