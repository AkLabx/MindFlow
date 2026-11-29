import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/context/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import * as chatApi from '../api/chatApi';
import type { ChatMessage, ChatRoom } from '../api/chatApi';
import { chatCacheService, ChatRoomDraft } from '../services/chatCacheService';
import { supabase } from '../../../lib/supabase';
import { Virtuoso, VirtuosoHandle } from 'react-virtuoso';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowDown, Loader2 } from 'lucide-react';
import { useSocialRealtime } from '../hooks/useSocialRealtime';
import { usePresenceStore } from '../../../stores/usePresenceStore';
import { ChatTopBar } from '../components/chat/ChatTopBar';
import { ChatWallpaper } from '../components/chat/ChatWallpaper';
import { ChatInputBar, BatchMediaUploadItem } from '../components/chat/ChatInputBar';
import { ChatMessageItem, ChatDeleteTarget } from './ChatMessageItem';
import { ChatDeleteDialog } from '../components/chat/ChatDeleteDialog';
import { MediaLightbox, MediaLightboxItem } from '../components/chat/MediaLightbox';
import { formatDateDivider, formatMessageTime } from '../utils/chatTheme';
import { groupChatMessagesIntoStream } from '../utils/chatStreamGrouping';
import { ReportModal } from '../components/reports/ReportModal';
import { BlockUserPromptModal } from '../components/reports/BlockUserPromptModal';
import { checkBlockStatus, blockUser, unblockUser } from '../api/communityApi';
import { submitReport } from '../api/reportsApi';
import { useNotification } from '../../../hooks/useNotification';
import { getCanonicalAvatarUrl } from '../../../utils/avatar';
import { VerifyIdentityModal, useVerificationGate } from '../../auth/components/VerifyIdentityModal';
import { yieldToMain } from '../../../utils/yieldToMain';

const INITIAL_PAGE_SIZE = 50;
const PHOTO_UPLOAD_CONCURRENCY = 2;
const FALLBACK_DELETE_WINDOW_MS = 60 * 60 * 60 * 1000;
const hasChatApiExport = (name: string): boolean => Object.keys(chatApi).includes(name);
const hasChatCacheExport = (name: string): boolean =>
  Boolean(chatCacheService && name in chatCacheService);

function generateUuidFallback(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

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
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [stickyDateLabel, setStickyDateLabel] = useState<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ChatDeleteTarget | null>(null);
  const [isDeletingMessage, setIsDeletingMessage] = useState(false);
  const [unreadBannerState, setUnreadBannerState] = useState<{
    firstMessageId: string | null;
    count: number;
  }>({ firstMessageId: null, count: 0 });

  const isAtBottomRef = useRef(true);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const capturedUnreadRoomRef = useRef<string | null>(null);
  const markedReadKeyRef = useRef<string>('');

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

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  // Reset per-room transient markers when switching rooms
  useEffect(() => {
    capturedUnreadRoomRef.current = null;
    markedReadKeyRef.current = '';
    setUnreadBannerState({ firstMessageId: null, count: 0 });
    setHasMoreOlder(false);
    setStickyDateLabel(null);
    setPendingUnreadCount(0);
    setReplyingTo(null);
  }, [roomId]);

  const scrollToBottom = useCallback((behavior: 'smooth' | 'auto' = 'smooth') => {
    virtuosoRef.current?.scrollToIndex({
      index: 'LAST',
      align: 'end',
      behavior,
    });
  }, []);

  // Fetch Rooms (instant header hydration from cached ['chat-rooms', user.id])
  const { data: rooms } = useQuery({
    queryKey: ['chat-rooms', user?.id],
    queryFn: () => chatApi.fetchUserRooms(user!.id),
    enabled: !!user,
    initialData: () => queryClient.getQueryData<ChatRoom[]>(['chat-rooms', user?.id]),
  });

  const cachedRoom = rooms?.find((r) => r.id === roomId);

  const { data: fetchedRoom } = useQuery({
    queryKey: ['chat-room-detail', roomId],
    queryFn: () => chatApi.fetchRoomById(roomId!),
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

  // Messages Query with 0ms Offline-First Cache Pre-seeding & Cursor Pagination
  const { data: messages, isLoading } = useQuery({
    queryKey: ['chat-messages', room.id],
    queryFn: async () => {
      if (hasChatApiExport('fetchMessagesPage') && typeof chatApi.fetchMessagesPage === 'function') {
        try {
          const res = await chatApi.fetchMessagesPage(room.id, { limit: INITIAL_PAGE_SIZE });
          setHasMoreOlder(res.hasMore);
          return res.messages;
        } catch (err) {
          console.warn('fetchMessagesPage failed, falling back to fetchMessages:', err);
        }
      }
      const list = await chatApi.fetchMessages(room.id, INITIAL_PAGE_SIZE);
      setHasMoreOlder(list.length >= INITIAL_PAGE_SIZE);
      return list;
    },
    staleTime: 1000 * 30,
  });

  // Hydrate from IndexedDB on initial mount if React Query cache is empty
  useEffect(() => {
    if (
      !messages &&
      room.id &&
      hasChatCacheExport('getCachedMessages') &&
      typeof chatCacheService.getCachedMessages === 'function'
    ) {
      chatCacheService.getCachedMessages(room.id).then((cached) => {
        if (cached && cached.length > 0) {
          queryClient.setQueryData(['chat-messages', room.id], cached);
        }
      });
    }
  }, [room.id, messages, queryClient]);

  // Capture initial unread divider BEFORE marking read, then persist read_at via SECURITY DEFINER RPC
  useEffect(() => {
    if (!messages || !user || !room.id) return;

    const unreadIncoming = messages.filter(
      (m) => m.sender_id !== user.id && !m.read_at && !m.deleted_at && m.status !== 'read'
    );

    if (capturedUnreadRoomRef.current !== room.id && messages.length > 0) {
      capturedUnreadRoomRef.current = room.id;
      if (unreadIncoming.length > 0) {
        setUnreadBannerState({
          firstMessageId: unreadIncoming[0].id,
          count: unreadIncoming.length,
        });
      }
    }

    if (unreadIncoming.length > 0) {
      const ids = unreadIncoming.map((m) => m.id);
      const batchKey = `${room.id}:${ids.join(',')}`;
      if (markedReadKeyRef.current === batchKey) return;
      markedReadKeyRef.current = batchKey;

      const nowIso = new Date().toISOString();

      // Optimistically update local message & room unread caches immediately
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        if (!old) return old;
        return old.map((m) =>
          ids.includes(m.id) ? { ...m, read_at: m.read_at || nowIso, status: 'read' } : m
        );
      });

      queryClient.setQueryData<ChatRoom[]>(['chat-rooms', user.id], (oldRooms) => {
        if (!oldRooms) return oldRooms;
        const updated = oldRooms.map((r) => (r.id === room.id ? { ...r, unread_count: 0 } : r));
        if (
          hasChatCacheExport('saveCachedRooms') &&
          typeof chatCacheService.saveCachedRooms === 'function'
        ) {
          chatCacheService.saveCachedRooms(updated).catch(() => {});
        }
        return updated;
      });

      broadcastReceipt('read', ids);

      Promise.resolve(chatApi.markMessagesAsRead(room.id, ids)).finally(() => {
        queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
      });
    }
  }, [messages, user, room.id, broadcastReceipt, queryClient]);

  // Load older cursor page on scroll top
  const handleLoadOlderMessages = useCallback(async () => {
    if (
      isLoadingOlder ||
      !hasMoreOlder ||
      !messages ||
      messages.length === 0 ||
      !hasChatApiExport('fetchMessagesPage') ||
      typeof chatApi.fetchMessagesPage !== 'function'
    ) {
      return;
    }
    const oldest = messages[0];
    if (!oldest?.created_at) return;

    setIsLoadingOlder(true);
    try {
      const older = await chatApi.fetchMessagesPage(room.id, {
        limit: INITIAL_PAGE_SIZE,
        beforeCreatedAt: oldest.created_at,
      });
      setHasMoreOlder(older.hasMore);
      if (older.messages.length > 0) {
        queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (current) => {
          if (!current) return older.messages;
          const existingIds = new Set(current.map((m) => m.id));
          const uniqueOlder = older.messages.filter((m) => !existingIds.has(m.id));
          return [...uniqueOlder, ...current];
        });
      }
    } catch (err) {
      console.warn('Failed to load older messages:', err);
    } finally {
      setIsLoadingOlder(false);
    }
  }, [isLoadingOlder, hasMoreOlder, messages, room.id, queryClient]);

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
              const isVisibleNow =
                typeof document === 'undefined' || document.visibilityState !== 'hidden';
              const incoming: ChatMessage = {
                ...newMsg,
                status: isVisibleNow ? 'read' : 'delivered',
              };

              queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
                if (!old) return [incoming];
                if (old.some((m) => m.id === newMsg.id)) return old;
                return [...old, incoming];
              });

              if (isVisibleNow) {
                broadcastReceipt('read', [newMsg.id]);
                chatApi.markMessagesAsRead(room.id, [newMsg.id]);
              } else {
                broadcastReceipt('delivered', [newMsg.id]);
                if (hasChatApiExport('markRoomMessagesDelivered')) {
                  chatApi.markRoomMessagesDelivered?.(room.id);
                }
              }

              if (
                hasChatCacheExport('upsertCachedMessage') &&
                typeof chatCacheService.upsertCachedMessage === 'function'
              ) {
                chatCacheService.upsertCachedMessage(incoming);
              }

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
            if (
              hasChatCacheExport('upsertCachedMessage') &&
              typeof chatCacheService.upsertCachedMessage === 'function'
            ) {
              chatCacheService.upsertCachedMessage(updatedMsg);
            }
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
    mutationFn: (msg: Partial<ChatMessage>) => chatApi.sendMessage(msg),
    onMutate: async (newMsg) => {
      await queryClient.cancelQueries({ queryKey: ['chat-messages', room.id] });
      const previousMessages = queryClient.getQueryData<ChatMessage[]>(['chat-messages', room.id]);

      const optimisticMsg: ChatMessage = {
        id: `temp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        room_id: room.id,
        sender_id: user!.id,
        text_content: newMsg.text_content || '',
        media_url: newMsg.media_url,
        media_type: newMsg.media_type,
        batch_id: newMsg.batch_id,
        voice_duration: newMsg.voice_duration,
        file_name: newMsg.file_name,
        file_size: newMsg.file_size,
        reply_to_id: newMsg.reply_to_id,
        reply_to: replyingTo
          ? {
              id: replyingTo.id,
              sender_id: replyingTo.sender_id,
              sender_name:
                replyingTo.sender_id === user!.id ? 'You' : otherParticipant?.full_name || 'User',
              text_content: replyingTo.text_content,
              media_type: replyingTo.media_type,
              media_url: replyingTo.media_url,
            }
          : null,
        created_at: new Date().toISOString(),
        status: 'sending',
      };

      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        return old ? [...old, optimisticMsg] : [optimisticMsg];
      });

      setReplyingTo(null);
      setUnreadBannerState({ firstMessageId: null, count: 0 });

      setTimeout(() => {
        virtuosoRef.current?.scrollToIndex({ index: 'LAST', align: 'end', behavior: 'smooth' });
      }, 50);

      return { previousMessages, tempId: optimisticMsg.id };
    },
    onSuccess: (realMsg, _variables, context) => {
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        if (!old) return [realMsg];
        return old.map((m) =>
          m.id === context?.tempId ? { ...realMsg, reply_to: m.reply_to, status: 'sent' } : m
        );
      });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms', user?.id] });
    },
    onError: (_err, _newMsg, context) => {
      if (context?.previousMessages) {
        queryClient.setQueryData(['chat-messages', room.id], context.previousMessages);
      }
      showToast({ title: 'Error', message: 'Failed to send message.', variant: 'error' });
    },
  });

  // Media Upload Handler (Single File/Image)
  const handleUploadMedia = async (
    fileOrBlob: File | Blob,
    type: 'image' | 'file',
    metadata?: { name?: string; size?: number; caption?: string }
  ) => {
    if (!user) return;
    verificationGate.requireVerified(
      async () => {
        try {
          setIsUploading(true);
          const ext = type === 'image' ? 'webp' : undefined;
          const publicUrl = await chatApi.uploadChatMedia(fileOrBlob, user.id, ext);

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
        } catch (err: any) {
          console.error('Failed to upload media:', err);
          showToast({
            title: 'Upload Failed',
            message: err?.message || 'Failed to upload media.',
            variant: 'error',
          });
        } finally {
          setIsUploading(false);
        }
      },
      {
        title: 'Verify Email to Chat',
        reason:
          'Link and verify a real email address with a 6-digit code before sending chat messages or attachments.',
      }
    );
  };

  // Multi-Photo Batch Upload: Concurrency-2 WebP Storage Upload + yieldToMain() + Shared batch_id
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
            const batchId = items.length > 1 ? generateUuidFallback() : undefined;
            const uploadedUrls = new Array<string>(items.length);
            let nextIndex = 0;
            let completedCount = 0;

            const worker = async () => {
              while (nextIndex < items.length) {
                const idx = nextIndex;
                nextIndex += 1;
                const item = items[idx];
                uploadedUrls[idx] = await chatApi.uploadChatMedia(item.file, user.id, 'webp');
                completedCount += 1;
                onProgress?.(completedCount, items.length);
                await yieldToMain();
              }
            };

            const workerCount = Math.min(PHOTO_UPLOAD_CONCURRENCY, items.length);
            await Promise.all(Array.from({ length: workerCount }, () => worker()));

            // Insert ordered message rows sharing batch_id
            for (let i = 0; i < items.length; i += 1) {
              const item = items[i];
              await sendMutation.mutateAsync({
                room_id: room.id,
                sender_id: user.id,
                text_content: item.caption || '',
                media_url: uploadedUrls[i],
                media_type: 'image',
                batch_id: batchId,
                file_name: item.name || (item.file instanceof File ? item.file.name : null),
                file_size: item.size || (item.file instanceof File ? item.file.size : null),
                reply_to_id: i === 0 ? replyingTo?.id : undefined,
              });
              await yieldToMain();
            }
          } catch (err: any) {
            console.error('Failed to upload photo batch:', err);
            showToast({
              title: 'Upload Error',
              message: err?.message || 'One or more photos failed to upload.',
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

  // Voice Note Upload Handler (dynamic extension from negotiated MIME)
  const handleSendVoice = async (audioBlob: Blob, durationSecs: number, fileExt = 'webm') => {
    if (!user) return;
    verificationGate.requireVerified(
      async () => {
        try {
          setIsUploading(true);
          const publicUrl = await chatApi.uploadChatMedia(audioBlob, user.id, fileExt);

          sendMutation.mutate({
            room_id: room.id,
            sender_id: user.id,
            text_content: '',
            media_url: publicUrl,
            media_type: 'voice',
            voice_duration: Math.max(1, durationSecs),
            reply_to_id: replyingTo?.id,
          });
        } catch (err: any) {
          console.error('Failed to upload voice note:', err);
          showToast({
            title: 'Error',
            message: err?.message || 'Failed to send voice note.',
            variant: 'error',
          });
        } finally {
          setIsUploading(false);
        }
      },
      {
        title: 'Verify Email to Chat',
        reason: 'Link and verify a real email address with a 6-digit code before sending voice messages.',
      }
    );
  };

  // Reactions Handler
  const handleToggleReaction = useCallback(
    async (messageId: string, emoji: string) => {
      if (!user) return;
      verificationGate.requireVerified(
        async () => {
          try {
            const res = await chatApi.toggleMessageReaction(messageId, user.id, emoji);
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
        },
        {
          title: 'Verify Email to React',
          reason:
            'Link and verify a real email address with a 6-digit code before reacting to chat messages.',
        }
      );
    },
    [user, verificationGate, queryClient, room.id]
  );

  // Delete for Me & Delete for Everyone Execution
  const handleDeleteForMe = async () => {
    if (!deleteTarget || isDeletingMessage) return;
    setIsDeletingMessage(true);
    const idsToDelete = [...deleteTarget.messageIds];
    try {
      for (const msgId of idsToDelete) {
        if (
          hasChatApiExport('deleteChatMessageForMe') &&
          typeof chatApi.deleteChatMessageForMe === 'function'
        ) {
          await chatApi.deleteChatMessageForMe(msgId);
        }
      }
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        if (!old) return old;
        return old.filter((m) => !idsToDelete.includes(m.id));
      });
      if (user?.id) {
        queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
      }
      showToast({
        title: 'Deleted for You',
        message: idsToDelete.length > 1 ? 'Removed photos from your chat view.' : 'Removed from your chat view.',
        variant: 'info',
      });
      setDeleteTarget(null);
    } catch (err: any) {
      showToast({
        title: 'Delete Failed',
        message: err?.message || 'Could not remove message.',
        variant: 'error',
      });
    } finally {
      setIsDeletingMessage(false);
    }
  };

  const handleDeleteForEveryone = async () => {
    if (!deleteTarget || isDeletingMessage) return;
    setIsDeletingMessage(true);
    const idsToDelete = [...deleteTarget.messageIds];
    try {
      for (const msgId of idsToDelete) {
        if (
          hasChatApiExport('deleteChatMessageForEveryone') &&
          typeof chatApi.deleteChatMessageForEveryone === 'function'
        ) {
          await chatApi.deleteChatMessageForEveryone(msgId);
        } else if (
          hasChatApiExport('deleteChatMessage') &&
          typeof chatApi.deleteChatMessage === 'function'
        ) {
          await chatApi.deleteChatMessage(msgId);
        }
      }
      const deletedIso = new Date().toISOString();
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        if (!old) return old;
        return old.map((m) =>
          idsToDelete.includes(m.id)
            ? {
                ...m,
                deleted_at: deletedIso,
                text_content: '',
                media_url: null,
                media_type: null,
                file_name: null,
              }
            : m
        );
      });
      if (user?.id) {
        queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
      }
      showToast({
        title: 'Deleted for Everyone',
        message: idsToDelete.length > 1 ? 'Photos deleted for everyone.' : 'Message deleted for everyone.',
        variant: 'info',
      });
      setDeleteTarget(null);
    } catch (err: any) {
      showToast({
        title: 'Delete Failed',
        message: err?.message || 'Could not delete message for everyone.',
        variant: 'error',
      });
    } finally {
      setIsDeletingMessage(false);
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

  // Group stream into singles + WhatsApp photo albums
  const streamEntries = useMemo(
    () =>
      groupChatMessagesIntoStream(
        messages || [],
        unreadBannerState.firstMessageId,
        unreadBannerState.count
      ),
    [messages, unreadBannerState.firstMessageId, unreadBannerState.count]
  );

  const handleScrollToMessage = useCallback(
    (targetMessageId: string) => {
      if (!streamEntries.length) return;
      const index = streamEntries.findIndex((entry) =>
        entry.messageIds.includes(targetMessageId)
      );
      if (index !== -1) {
        virtuosoRef.current?.scrollToIndex({
          index,
          align: 'center',
          behavior: 'smooth',
        });
        setHighlightedMessageId(streamEntries[index].kind === 'album' ? streamEntries[index].leadMsg.id : targetMessageId);
        if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = setTimeout(() => {
          setHighlightedMessageId(null);
        }, 1250);
      }
    },
    [streamEntries]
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

  const handleReplySelect = useCallback((targetMsg: ChatMessage) => {
    setReplyingTo(targetMsg);
  }, []);

  const handleRestoreDraftReply = useCallback((draftReply: ChatRoomDraft['replyingTo']) => {
    if (!draftReply) return;
    setReplyingTo({
      id: draftReply.id,
      room_id: room.id,
      sender_id: draftReply.sender_id || '',
      text_content: draftReply.text_content,
      media_type: draftReply.media_type,
      media_url: draftReply.media_url,
      created_at: '',
    });
  }, [room.id]);

  const canDeleteTargetForEveryone = Boolean(
    deleteTarget &&
      deleteTarget.isMine &&
      deleteTarget.createdAt &&
      Date.now() - new Date(deleteTarget.createdAt).getTime() <=
        (hasChatApiExport('DELETE_FOR_EVERYONE_WINDOW_MS')
          ? chatApi.DELETE_FOR_EVERYONE_WINDOW_MS
          : FALLBACK_DELETE_WINDOW_MS)
  );

  const otherAvatar = getCanonicalAvatarUrl(otherParticipant, null);
  const otherName = otherParticipant?.full_name || 'User';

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
            navigate(`/u/${target}`, {
              state: { returnTo: `/messages/${room.id}`, inboxReturnTo },
            });
          }
        }}
      />

      {/* Virtualized Message Stream */}
      <div className="flex-1 min-h-0 relative z-10 flex flex-col">
        {/* Sticky Top Floating Date Pill on Scroll */}
        {stickyDateLabel && showScrollToBottom && (
          <div
            data-testid="chat-sticky-date-pill"
            className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20"
          >
            <span className="text-[11px] font-bold tracking-wider uppercase text-slate-600 dark:text-slate-300 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3.5 py-1 rounded-full shadow-sm border border-slate-200/80 dark:border-slate-800">
              {stickyDateLabel}
            </span>
          </div>
        )}

        {isLoading && !messages ? (
          <div className="flex justify-center items-center h-full text-xs font-semibold text-slate-500 dark:text-slate-400">
            Loading conversation...
          </div>
        ) : (
          <Virtuoso
            ref={virtuosoRef}
            style={{ height: '100%' }}
            followOutput={(isAtBottom) => (isAtBottom ? 'smooth' : false)}
            data={streamEntries}
            initialTopMostItemIndex={Math.max(0, streamEntries.length - 1)}
            startReached={handleLoadOlderMessages}
            rangeChanged={({ startIndex }) => {
              const topEntry = streamEntries[startIndex];
              const createdAt =
                topEntry?.kind === 'album'
                  ? topEntry.leadMsg.created_at
                  : topEntry?.msg.created_at;
              if (createdAt) {
                setStickyDateLabel(formatDateDivider(createdAt));
              }
            }}
            atBottomStateChange={(atBottom) => {
              isAtBottomRef.current = atBottom;
              setShowScrollToBottom(!atBottom);
              if (atBottom) {
                setPendingUnreadCount(0);
              }
            }}
            components={{
              Header: () =>
                hasMoreOlder ? (
                  <div className="py-3 flex justify-center">
                    <button
                      type="button"
                      onClick={handleLoadOlderMessages}
                      disabled={isLoadingOlder}
                      data-testid="chat-load-older-btn"
                      className="min-h-[36px] px-4 py-1.5 rounded-full bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 text-xs font-semibold text-indigo-600 dark:text-indigo-400 shadow-xs flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                    >
                      {isLoadingOlder ? (
                        <>
                          <Loader2 size={13} className="animate-spin" /> Loading older...
                        </>
                      ) : (
                        'Load older messages'
                      )}
                    </button>
                  </div>
                ) : null,
            }}
            itemContent={(_index, entry) => {
              if (entry.kind === 'album') {
                const isMine = entry.leadMsg.sender_id === user?.id;
                return (
                  <ChatMessageItem
                    key={entry.key}
                    msg={entry.leadMsg}
                    albumMessages={entry.messages}
                    isMine={isMine}
                    showTimeSeparator={entry.showTimeSeparator}
                    showUnreadDivider={entry.showUnreadDivider}
                    unreadCountBanner={entry.unreadCountBanner}
                    isGroupedWithPrev={entry.isGroupedWithPrev}
                    showTail={!entry.isGroupedWithPrev}
                    isHighlighted={highlightedMessageId === entry.leadMsg.id}
                    otherParticipantAvatar={otherAvatar}
                    otherParticipantName={otherName}
                    onReply={handleReplySelect}
                    onOpenMedia={handleOpenMedia}
                    onReact={handleToggleReaction}
                    onRequestDelete={setDeleteTarget}
                    onScrollToMessage={handleScrollToMessage}
                  />
                );
              }

              const msg = entry.msg;
              const isMine = msg.sender_id === user?.id;
              return (
                <ChatMessageItem
                  key={entry.key}
                  msg={msg}
                  isMine={isMine}
                  showTimeSeparator={entry.showTimeSeparator}
                  showUnreadDivider={entry.showUnreadDivider}
                  unreadCountBanner={entry.unreadCountBanner}
                  isGroupedWithPrev={entry.isGroupedWithPrev}
                  showTail={!entry.isGroupedWithPrev}
                  isHighlighted={highlightedMessageId === msg.id}
                  otherParticipantAvatar={otherAvatar}
                  otherParticipantName={otherName}
                  onReply={handleReplySelect}
                  onOpenMedia={handleOpenMedia}
                  onReact={handleToggleReaction}
                  onRequestDelete={setDeleteTarget}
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
        roomId={room.id}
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
              reason:
                'Link and verify a real email address with a 6-digit code before sending chat messages.',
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
                sender_id: replyingTo.sender_id,
                sender_name:
                  replyingTo.sender_id === user?.id
                    ? 'You'
                    : otherParticipant?.full_name || 'User',
                text_content: replyingTo.text_content,
                media_type: replyingTo.media_type,
                media_url: replyingTo.media_url,
              }
            : null
        }
        onDismissReply={() => setReplyingTo(null)}
        onRestoreDraftReply={handleRestoreDraftReply}
        isBlocked={blockStatus?.isBlockedBy}
        isBlocker={blockStatus?.hasBlocked}
        onUnblock={() => unblockMutation.mutate()}
      />

      {/* Full-Screen Zoomable 3-Slide Media Lightbox */}
      <MediaLightbox
        isOpen={lightboxIndex !== null && roomImages.length > 0}
        onClose={() => setLightboxIndex(null)}
        items={roomImages}
        initialIndex={lightboxIndex ?? 0}
      />

      {/* Delete for Me / Delete for Everyone Dialog */}
      <ChatDeleteDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => !isDeletingMessage && setDeleteTarget(null)}
        isMine={Boolean(deleteTarget?.isMine)}
        canDeleteForEveryone={canDeleteTargetForEveryone}
        itemCount={deleteTarget?.messageIds.length ?? 1}
        isDeleting={isDeletingMessage}
        onDeleteForMe={handleDeleteForMe}
        onDeleteForEveryone={handleDeleteForEveryone}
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
