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
import { ForwardToChatsSheet } from '../components/chat/ForwardToChatsSheet';
import { MessageInfoSheet } from '../components/chat/MessageInfoSheet';
import { RoomMediaDocsLinksSheet } from '../components/chat/RoomMediaDocsLinksSheet';
import { RoomStarredMessagesSheet } from '../components/chat/RoomStarredMessagesSheet';
import { ChatPrivacyAndLockSheet } from '../components/chat/ChatPrivacyAndLockSheet';
import { ChatLockOverlay } from '../components/chat/ChatLockOverlay';
import { usePendingShareStore, shareChatMediaOut } from '../services/shareBridgeService';
import {
  fetchChatPrivacyPreferences,
  registerNativeChatPush,
  type ChatPrivacySettings,
} from '../services/nativePushService';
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
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  const [forwardMessageIds, setForwardMessageIds] = useState<string[] | null>(null);
  const [isForwarding, setIsForwarding] = useState(false);
  const [infoMessage, setInfoMessage] = useState<ChatMessage | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [isMediaGalleryOpen, setIsMediaGalleryOpen] = useState(false);
  const [isRoomStarredOpen, setIsRoomStarredOpen] = useState(false);
  const [isRoomPrivacyOpen, setIsRoomPrivacyOpen] = useState(false);
  const [chatPrivacy, setChatPrivacy] = useState<ChatPrivacySettings | null>(null);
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
  const didInitialUnreadScrollRef = useRef<string | null>(null);
  const consumedLocationScrollRef = useRef<string | null>(null);
  const previewAudioUrlsRef = useRef<Set<string>>(new Set());
  const broadcastReceiptRef = useRef<(status: 'delivered' | 'read', ids: string[]) => void>(() => {});
  const chatPrivacyRef = useRef(chatPrivacy);
  chatPrivacyRef.current = chatPrivacy;

  const pendingShare = usePendingShareStore((s) => s.pendingShare);
  const clearPendingShare = usePendingShareStore((s) => s.clearPendingShare);
  const matchingIncomingShare =
    pendingShare && (!pendingShare.targetRoomId || pendingShare.targetRoomId === roomId)
      ? pendingShare
      : null;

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
      previewAudioUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore
        }
      });
      previewAudioUrlsRef.current.clear();
    };
  }, []);

  // Reset per-room transient markers when switching rooms
  useEffect(() => {
    capturedUnreadRoomRef.current = null;
    markedReadKeyRef.current = '';
    didInitialUnreadScrollRef.current = null;
    setUnreadBannerState({ firstMessageId: null, count: 0 });
    setHasMoreOlder(false);
    setStickyDateLabel(null);
    setPendingUnreadCount(0);
    setReplyingTo(null);
    setEditingMessage(null);
    setSelectedMessageIds([]);
    setIsSearchOpen(false);
    setSearchQuery('');
    setActiveMatchIdx(0);
  }, [roomId]);

  // Load user's chat privacy settings + ensure native/push registration
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    fetchChatPrivacyPreferences(user.id)
      .then((prefs) => {
        if (active) setChatPrivacy(prefs);
      })
      .catch(() => {});
    registerNativeChatPush(user.id).catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id]);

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

  const signAndPatchMessageMedia = useCallback(
    (targetMsg: ChatMessage) => {
      const rawUrl = targetMsg.raw_media_url || targetMsg.media_url;
      if (
        !rawUrl ||
        rawUrl.startsWith('blob:') ||
        rawUrl.includes('?token=') ||
        !hasChatApiExport('resolveChatMediaUrls') ||
        typeof chatApi.resolveChatMediaUrls !== 'function'
      ) {
        return;
      }

      chatApi
        .resolveChatMediaUrls([rawUrl])
        .then((signedMap) => {
          const signed = signedMap.get(rawUrl);
          if (!signed || signed === rawUrl) return;
          queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (curr) =>
            curr
              ? curr.map((m) =>
                  m.id === targetMsg.id && !m.media_url?.startsWith('blob:')
                    ? { ...m, raw_media_url: rawUrl, media_url: signed }
                    : m
                )
              : curr
          );
          if (
            hasChatCacheExport('upsertCachedMessage') &&
            typeof chatCacheService.upsertCachedMessage === 'function'
          ) {
            chatCacheService.upsertCachedMessage({
              ...targetMsg,
              raw_media_url: rawUrl,
              media_url: signed,
            });
          }
        })
        .catch(() => {});
    },
    [room.id, queryClient]
  );

  const handleIncomingInstantMessage = useCallback(
    (incomingRaw: Partial<ChatMessage> & { id: string; room_id: string; sender_id: string; created_at: string }) => {
      if (!user || incomingRaw.room_id !== room.id || incomingRaw.sender_id === user.id) {
        return;
      }
      const isVisibleNow =
        typeof document === 'undefined' || document.visibilityState !== 'hidden';
      const incoming: ChatMessage = {
        text_content: '',
        ...incomingRaw,
        status: isVisibleNow ? 'read' : 'delivered',
      };

      let wasInserted = false;
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        if (!old) {
          wasInserted = true;
          return [incoming];
        }
        if (old.some((m) => m.id === incoming.id)) return old;
        wasInserted = true;
        return [...old, incoming];
      });

      signAndPatchMessageMedia(incoming);

      if (wasInserted) {
        if (isVisibleNow) {
          const hideRead = chatPrivacyRef.current?.read_receipts === false;
          broadcastReceiptRef.current(hideRead ? 'delivered' : 'read', [incoming.id]);
          chatApi.markMessagesAsRead(room.id, [incoming.id]);
        } else {
          broadcastReceiptRef.current('delivered', [incoming.id]);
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
          }, 60);
        } else {
          setPendingUnreadCount((prev) => prev + 1);
        }
      }
    },
    [room.id, user, queryClient, signAndPatchMessageMedia]
  );

  // Realtime Events (Typing, Audio Recording, Receipts & Instant Broadcast Delivery)
  const {
    isOtherUserTyping,
    peerActivity,
    sendTypingStatus,
    broadcastReceipt,
    sendMessageBroadcast,
  } = useSocialRealtime(room.id, { onBroadcastMessage: handleIncomingInstantMessage });
  broadcastReceiptRef.current = broadcastReceipt;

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

      const hideRead = chatPrivacy?.read_receipts === false;
      broadcastReceipt(hideRead ? 'delivered' : 'read', ids);

      Promise.resolve(chatApi.markMessagesAsRead(room.id, ids)).finally(() => {
        queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
      });
    }
  }, [messages, user, room.id, broadcastReceipt, queryClient, chatPrivacy?.read_receipts]);

  // Incremental delta sync on visibility resume or network reconnect
  const syncLatestDelta = useCallback(async () => {
    if (
      !room.id ||
      !hasChatApiExport('fetchMessagesPage') ||
      typeof chatApi.fetchMessagesPage !== 'function'
    ) {
      return;
    }
    const existing = queryClient.getQueryData<ChatMessage[]>(['chat-messages', room.id]) || [];
    const lastServerMsg = [...existing]
      .reverse()
      .find((m) => m.created_at && !m.id.startsWith('temp-') && !m.id.startsWith('outbox-'));
    if (!lastServerMsg?.created_at) return;

    try {
      const delta = await chatApi.fetchMessagesPage(room.id, {
        limit: 100,
        afterCreatedAt: lastServerMsg.created_at,
      });
      if (delta.messages.length > 0) {
        queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (curr) => {
          const base = curr || [];
          const byId = new Set(base.map((m) => m.id));
          const novel = delta.messages.filter((m) => !byId.has(m.id));
          return novel.length > 0 ? [...base, ...novel] : base;
        });
      }
    } catch {
      // Silent delta sync fallback
    }
  }, [room.id, queryClient]);

  // Offline outbox auto-flush on online recovery
  const flushRoomOutbox = useCallback(async () => {
    if (
      !room.id ||
      !user?.id ||
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      !hasChatCacheExport('getOutboxMessages') ||
      typeof chatCacheService.getOutboxMessages !== 'function'
    ) {
      return;
    }
    const queued = await chatCacheService.getOutboxMessages(room.id);
    if (!queued.length) return;

    for (const item of queued) {
      try {
        let uploadedUrl: string | undefined;
        if (item.media_blob && item.media_type) {
          const ext = item.media_type === 'image' ? 'webp' : item.media_type === 'voice' ? 'webm' : undefined;
          uploadedUrl = await chatApi.uploadChatMedia(item.media_blob, item.sender_id, ext);
        }
        const sent = await chatApi.sendMessage({
          room_id: item.room_id,
          sender_id: item.sender_id,
          text_content: item.text_content,
          media_url: uploadedUrl,
          media_type: item.media_type ?? undefined,
          voice_duration: item.voice_duration ?? undefined,
          waveform_peaks: item.waveform_peaks ?? undefined,
          blur_preview: item.blur_preview ?? undefined,
          file_name: item.file_name ?? undefined,
          file_size: item.file_size ?? undefined,
          reply_to_id: item.reply_to_id ?? undefined,
        });
        await chatCacheService.removeOutboxMessage?.(item.local_id);
        queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (curr) => {
          if (!curr) return [sent];
          const replaced = curr.map((m): ChatMessage =>
            m.id === item.local_id ? { ...sent, status: 'sent' } : m
          );
          return replaced.some((m) => m.id === sent.id)
            ? replaced
            : [...replaced, { ...sent, status: 'sent' }];
        });
      } catch {
        break;
      }
    }
    queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
  }, [room.id, user?.id, queryClient]);

  useEffect(() => {
    if (!room.id || typeof window === 'undefined') return;
    const onOnline = () => {
      void flushRoomOutbox().then(() => syncLatestDelta());
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncLatestDelta();
      }
    };
    void flushRoomOutbox();
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [room.id, flushRoomOutbox, syncLatestDelta]);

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
                raw_media_url: newMsg.media_url || null,
                status: isVisibleNow ? 'read' : 'delivered',
              };

              let alreadyHadId = false;
              queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
                if (!old) return [incoming];
                const existingIdx = old.findIndex((m) => m.id === newMsg.id);
                if (existingIdx !== -1) {
                  alreadyHadId = true;
                  const existing = old[existingIdx];
                  const next = [...old];
                  next[existingIdx] = {
                    ...existing,
                    ...incoming,
                    // Never clobber an already-signed URL or local blob URL with a raw storage path
                    media_url:
                      existing.media_url &&
                      (existing.media_url.includes('?token=') || existing.media_url.startsWith('blob:'))
                        ? existing.media_url
                        : incoming.media_url,
                  };
                  return next;
                }
                return [...old, incoming];
              });

              signAndPatchMessageMedia(incoming);

              if (!alreadyHadId) {
                if (isVisibleNow) {
                  const hideRead = chatPrivacyRef.current?.read_receipts === false;
                  broadcastReceipt(hideRead ? 'delivered' : 'read', [newMsg.id]);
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
            }
          } else if (payload.eventType === 'UPDATE') {
            const updatedMsg = payload.new as ChatMessage;
            queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
              if (!old) return old;
              return old.map((m) => {
                if (m.id !== updatedMsg.id) return m;
                const keepSignedMedia =
                  m.media_url &&
                  !updatedMsg.deleted_at &&
                  (m.media_url.includes('?token=') || m.media_url.startsWith('blob:'));
                return {
                  ...m,
                  ...updatedMsg,
                  media_url: keepSignedMedia ? m.media_url : updatedMsg.media_url,
                };
              });
            });
            signAndPatchMessageMedia(updatedMsg);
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

  // Send Message Mutation with 0ms Optimistic UI, Instant Broadcast (<80ms), Offline Outbox Queue & Retry
  const sendMutation = useMutation({
    mutationFn: async (msg: Partial<ChatMessage>) => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw Object.assign(new Error('Offline — queued in outbox'), { isOfflineQueue: true });
      }
      if (user?.id && msg.id) {
        const canonicalMedia =
          hasChatApiExport('canonicalizeChatMediaUrl') &&
          typeof chatApi.canonicalizeChatMediaUrl === 'function'
            ? chatApi.canonicalizeChatMediaUrl(msg.raw_media_url || msg.media_url)
            : msg.raw_media_url || msg.media_url || null;
        void sendMessageBroadcast?.({
          id: msg.id,
          room_id: room.id,
          sender_id: user.id,
          text_content: msg.text_content || '',
          media_url: canonicalMedia,
          raw_media_url: canonicalMedia,
          media_type: msg.media_type ?? null,
          batch_id: msg.batch_id ?? null,
          voice_duration: msg.voice_duration ?? null,
          waveform_peaks: msg.waveform_peaks ?? null,
          blur_preview: msg.blur_preview ?? null,
          file_name: msg.file_name ?? null,
          file_size: msg.file_size ?? null,
          reply_to_id: msg.reply_to_id ?? null,
          created_at: msg.created_at || new Date().toISOString(),
        });
      }
      return chatApi.sendMessage(msg);
    },
    onMutate: (newMsg) => {
      void queryClient.cancelQueries({ queryKey: ['chat-messages', room.id] });
      const previousMessages = queryClient.getQueryData<ChatMessage[]>(['chat-messages', room.id]);

      const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
      const optimisticId =
        newMsg.id ||
        (isOfflineNow
          ? `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
          : generateUuidFallback());
      const nowIso = newMsg.created_at || new Date().toISOString();
      const optimisticMsg: ChatMessage = {
        id: optimisticId,
        room_id: room.id,
        sender_id: user!.id,
        text_content: newMsg.text_content || '',
        media_url: newMsg.media_url,
        raw_media_url: newMsg.raw_media_url || newMsg.media_url || null,
        media_type: newMsg.media_type,
        batch_id: newMsg.batch_id,
        voice_duration: newMsg.voice_duration,
        waveform_peaks: newMsg.waveform_peaks,
        blur_preview: newMsg.blur_preview,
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
        created_at: nowIso,
        status: 'sending',
      };

      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        if (!old) return [optimisticMsg];
        if (old.some((m) => m.id === optimisticId)) return old;
        return [...old, optimisticMsg];
      });

      setReplyingTo(null);
      setUnreadBannerState({ firstMessageId: null, count: 0 });

      setTimeout(() => {
        virtuosoRef.current?.scrollToIndex({ index: 'LAST', align: 'end', behavior: 'smooth' });
      }, 30);

      return { previousMessages, tempId: optimisticId };
    },
    onSuccess: (realMsg, _variables, context) => {
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
        if (!old) return [realMsg];
        const targetIdx = old.findIndex(
          (m) => m.id === context?.tempId || m.id === realMsg.id
        );
        if (targetIdx === -1) return [...old, { ...realMsg, status: 'sent' }];
        const next = [...old];
        const prev = next[targetIdx];
        next[targetIdx] = {
          ...realMsg,
          reply_to: prev.reply_to || realMsg.reply_to,
          // Preserve working local blob preview if signed URL wasn't created yet
          media_url:
            realMsg.media_url && realMsg.media_url.includes('?token=')
              ? realMsg.media_url
              : prev.media_url?.startsWith('blob:')
              ? prev.media_url
              : realMsg.media_url,
          status: prev.status === 'read' || prev.status === 'delivered' ? prev.status : 'sent',
        };
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms', user?.id] });
    },
    onError: async (err: any, newMsg, context) => {
      const isOfflineQueue = Boolean(
        err?.isOfflineQueue || (typeof navigator !== 'undefined' && navigator.onLine === false)
      );
      if (
        (isOfflineQueue || /network|fetch|timeout|offline/i.test(err?.message || '')) &&
        context?.tempId &&
        hasChatCacheExport('enqueueOutboxMessage') &&
        typeof chatCacheService.enqueueOutboxMessage === 'function'
      ) {
        const mediaTypeNormalized =
          newMsg.media_type === 'image' ||
          newMsg.media_type === 'file' ||
          newMsg.media_type === 'voice'
            ? newMsg.media_type
            : null;
        await chatCacheService
          .enqueueOutboxMessage({
            local_id: context.tempId,
            room_id: room.id,
            sender_id: user!.id,
            text_content: newMsg.text_content || '',
            media_type: mediaTypeNormalized,
            voice_duration: newMsg.voice_duration,
            waveform_peaks: newMsg.waveform_peaks,
            blur_preview: newMsg.blur_preview,
            file_name: newMsg.file_name,
            file_size: newMsg.file_size,
            reply_to_id: newMsg.reply_to_id,
            created_at: new Date().toISOString(),
            retry_count: 0,
          })
          .catch(() => {});

        queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
          if (!old) return old;
          return old.map((m): ChatMessage =>
            m.id === context.tempId ? { ...m, status: 'error' } : m
          );
        });
        showToast({
          title: isOfflineQueue ? 'Offline — Queued' : 'Send Failed',
          message: isOfflineQueue
            ? 'Queued in outbox — will send automatically when online.'
            : 'Tap Retry to resend this message.',
          variant: isOfflineQueue ? 'info' : 'error',
        });
        return;
      }

      if (context?.previousMessages) {
        queryClient.setQueryData(['chat-messages', room.id], context.previousMessages);
      }
      showToast({ title: 'Error', message: 'Failed to send message.', variant: 'error' });
    },
  });

  const handleRetryOutbox = useCallback(
    async (failedMsg: ChatMessage) => {
      if (!user) return;
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) =>
        old ? old.map((m): ChatMessage => (m.id === failedMsg.id ? { ...m, status: 'sending' } : m)) : old
      );
      try {
        const sent = await chatApi.sendMessage({
          room_id: room.id,
          sender_id: user.id,
          text_content: failedMsg.text_content,
          media_url: failedMsg.media_url,
          media_type: failedMsg.media_type,
          batch_id: failedMsg.batch_id,
          voice_duration: failedMsg.voice_duration,
          waveform_peaks: failedMsg.waveform_peaks,
          blur_preview: failedMsg.blur_preview,
          file_name: failedMsg.file_name,
          file_size: failedMsg.file_size,
          reply_to_id: failedMsg.reply_to_id,
        });
        await chatCacheService.removeOutboxMessage?.(failedMsg.id);
        queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) =>
          old
            ? old.map((m): ChatMessage =>
                m.id === failedMsg.id ? { ...sent, reply_to: m.reply_to, status: 'sent' } : m
              )
            : [sent]
        );
        queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
      } catch {
        queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) =>
          old ? old.map((m): ChatMessage => (m.id === failedMsg.id ? { ...m, status: 'error' } : m)) : old
        );
        showToast({
          title: 'Still Offline',
          message: 'Could not resend message right now.',
          variant: 'error',
        });
      }
    },
    [user, room.id, queryClient, showToast]
  );

  // Media Upload Handler (Single File/Image)
  const handleUploadMedia = async (
    fileOrBlob: File | Blob,
    type: 'image' | 'file',
    metadata?: { name?: string; size?: number; caption?: string; blurPreview?: string | null }
  ) => {
    if (!user) return;
    verificationGate.requireVerified(
      async () => {
        try {
          setIsUploading(true);
          const ext = type === 'image' ? 'webp' : undefined;
          const publicUrl = await chatApi.uploadChatMedia(fileOrBlob, user.id, ext);

          await sendMutation.mutateAsync({
            id: generateUuidFallback(),
            room_id: room.id,
            sender_id: user.id,
            text_content:
              type === 'image' ? metadata?.caption || '' : metadata?.name || 'Sent an attachment',
            media_url: publicUrl,
            media_type: type,
            blur_preview: metadata?.blurPreview ?? null,
            file_name: metadata?.name || (fileOrBlob instanceof File ? fileOrBlob.name : null),
            file_size: metadata?.size || (fileOrBlob instanceof File ? fileOrBlob.size : null),
            reply_to_id: replyingTo?.id,
            created_at: new Date().toISOString(),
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
                id: generateUuidFallback(),
                room_id: room.id,
                sender_id: user.id,
                text_content: item.caption || '',
                media_url: uploadedUrls[i],
                media_type: 'image',
                batch_id: batchId,
                blur_preview: item.blurPreview ?? null,
                file_name: item.name || (item.file instanceof File ? item.file.name : null),
                file_size: item.size || (item.file instanceof File ? item.file.size : null),
                reply_to_id: i === 0 ? replyingTo?.id : undefined,
                created_at: new Date().toISOString(),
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

  // Voice Note Upload Handler (0ms optimistic local blob bubble + dynamic MIME upload + Instant Broadcast)
  const handleSendVoice = async (
    audioBlob: Blob,
    durationSecs: number,
    fileExt = 'webm',
    waveformPeaks?: number[]
  ) => {
    if (!user) return;
    if (!audioBlob || audioBlob.size <= 0) {
      showToast({
        title: 'Voice Note Empty',
        message: 'Could not capture audio. Please hold the mic button and speak.',
        variant: 'error',
      });
      return;
    }

    verificationGate.requireVerified(
      async () => {
        const voiceMsgId = generateUuidFallback();
        const nowIso = new Date().toISOString();
        let localBlobUrl: string | undefined;
        try {
          if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            localBlobUrl = URL.createObjectURL(audioBlob);
            previewAudioUrlsRef.current.add(localBlobUrl);
          }
        } catch {
          localBlobUrl = undefined;
        }

        const safeDuration = Math.max(1, durationSecs);
        const optimisticVoiceMsg: ChatMessage = {
          id: voiceMsgId,
          room_id: room.id,
          sender_id: user.id,
          text_content: '',
          media_url: localBlobUrl,
          media_type: 'voice',
          voice_duration: safeDuration,
          waveform_peaks: waveformPeaks ?? null,
          file_size: audioBlob.size,
          reply_to_id: replyingTo?.id,
          reply_to: replyingTo
            ? {
                id: replyingTo.id,
                sender_id: replyingTo.sender_id,
                sender_name:
                  replyingTo.sender_id === user.id ? 'You' : otherParticipant?.full_name || 'User',
                text_content: replyingTo.text_content,
                media_type: replyingTo.media_type,
                media_url: replyingTo.media_url,
              }
            : null,
          created_at: nowIso,
          status: 'sending',
        };

        queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) =>
          old ? [...old, optimisticVoiceMsg] : [optimisticVoiceMsg]
        );
        setReplyingTo(null);
        setUnreadBannerState({ firstMessageId: null, count: 0 });
        setTimeout(() => {
          virtuosoRef.current?.scrollToIndex({ index: 'LAST', align: 'end', behavior: 'smooth' });
        }, 30);

        try {
          setIsUploading(true);
          const publicUrl = await chatApi.uploadChatMedia(audioBlob, user.id, fileExt);

          const sent = await chatApi.sendMessage({
            id: voiceMsgId,
            room_id: room.id,
            sender_id: user.id,
            text_content: '',
            media_url: publicUrl,
            media_type: 'voice',
            voice_duration: safeDuration,
            waveform_peaks: waveformPeaks ?? null,
            file_size: audioBlob.size,
            reply_to_id: optimisticVoiceMsg.reply_to_id,
            created_at: nowIso,
          });

          void sendMessageBroadcast?.({
            id: sent.id || voiceMsgId,
            room_id: room.id,
            sender_id: user.id,
            text_content: '',
            media_url: publicUrl,
            raw_media_url: publicUrl,
            media_type: 'voice',
            voice_duration: safeDuration,
            waveform_peaks: waveformPeaks ?? null,
            file_size: audioBlob.size,
            reply_to_id: optimisticVoiceMsg.reply_to_id ?? null,
            created_at: sent.created_at || nowIso,
          });

          queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) => {
            if (!old) return [{ ...sent, status: 'sent' }];
            return old.map((m) =>
              m.id === voiceMsgId
                ? {
                    ...sent,
                    reply_to: m.reply_to || sent.reply_to,
                    media_url:
                      sent.media_url && sent.media_url.includes('?token=')
                        ? sent.media_url
                        : localBlobUrl || sent.media_url,
                    status: m.status === 'read' || m.status === 'delivered' ? m.status : 'sent',
                  }
                : m
            );
          });
          queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
        } catch (err: any) {
          console.error('Failed to upload voice note:', err);
          const isNetworkOrOffline =
            (typeof navigator !== 'undefined' && navigator.onLine === false) ||
            /network|fetch|timeout|offline/i.test(err?.message || '');
          if (
            isNetworkOrOffline &&
            hasChatCacheExport('enqueueOutboxMessage') &&
            typeof chatCacheService.enqueueOutboxMessage === 'function'
          ) {
            await chatCacheService
              .enqueueOutboxMessage({
                local_id: voiceMsgId,
                room_id: room.id,
                sender_id: user.id,
                text_content: '',
                media_type: 'voice',
                media_blob: audioBlob,
                voice_duration: safeDuration,
                waveform_peaks: waveformPeaks ?? null,
                file_size: audioBlob.size,
                reply_to_id: optimisticVoiceMsg.reply_to_id,
                created_at: nowIso,
                retry_count: 0,
              })
              .catch(() => {});
            queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) =>
              old ? old.map((m) => (m.id === voiceMsgId ? { ...m, status: 'error' } : m)) : old
            );
          } else {
            queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) =>
              old ? old.filter((m) => m.id !== voiceMsgId) : old
            );
            showToast({
              title: 'Error',
              message: err?.message || 'Failed to send voice note.',
              variant: 'error',
            });
          }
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

  // Jump to first unread message on initial room open OR requested messageId from navigation state
  useEffect(() => {
    if (!streamEntries.length || !room.id) return;
    const requestedScrollId = (location.state as { scrollToMessageId?: string } | null)?.scrollToMessageId;
    if (requestedScrollId && consumedLocationScrollRef.current !== `${room.id}:${requestedScrollId}`) {
      consumedLocationScrollRef.current = `${room.id}:${requestedScrollId}`;
      const idx = streamEntries.findIndex((entry) => entry.messageIds.includes(requestedScrollId));
      if (idx !== -1) {
        didInitialUnreadScrollRef.current = room.id;
        requestAnimationFrame(() => {
          virtuosoRef.current?.scrollToIndex({ index: idx, align: 'center', behavior: 'auto' });
          setHighlightedMessageId(requestedScrollId);
        });
        return;
      }
    }

    if (unreadBannerState.firstMessageId && didInitialUnreadScrollRef.current !== room.id) {
      const idx = streamEntries.findIndex((entry) =>
        entry.messageIds.includes(unreadBannerState.firstMessageId!)
      );
      if (idx !== -1) {
        didInitialUnreadScrollRef.current = room.id;
        requestAnimationFrame(() => {
          virtuosoRef.current?.scrollToIndex({ index: idx, align: 'center', behavior: 'auto' });
        });
      }
    }
  }, [streamEntries, room.id, unreadBannerState.firstMessageId, location.state]);

  // In-chat Search Matches
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !streamEntries.length) return [];
    const results: Array<{ streamIndex: number; messageId: string }> = [];
    streamEntries.forEach((entry, streamIndex) => {
      const candidateMessages = entry.kind === 'album' ? entry.messages : [entry.msg];
      const matchedMsg = candidateMessages.find(
        (m) =>
          !m.deleted_at &&
          ((m.text_content || '').toLowerCase().includes(q) ||
            (m.file_name || '').toLowerCase().includes(q))
      );
      if (matchedMsg) {
        results.push({ streamIndex, messageId: matchedMsg.id });
      }
    });
    return results;
  }, [searchQuery, streamEntries]);

  useEffect(() => {
    if (searchMatches.length === 0) {
      setActiveMatchIdx(0);
      return;
    }
    const clampedIdx = Math.min(activeMatchIdx, searchMatches.length - 1);
    if (clampedIdx !== activeMatchIdx) {
      setActiveMatchIdx(clampedIdx);
    }
    const target = searchMatches[clampedIdx];
    if (target) {
      virtuosoRef.current?.scrollToIndex({
        index: target.streamIndex,
        align: 'center',
        behavior: 'smooth',
      });
    }
  }, [searchMatches, activeMatchIdx]);

  const handleSaveEdit = useCallback(
    async (messageId: string, newText: string) => {
      if (!hasChatApiExport('editChatMessage') || typeof chatApi.editChatMessage !== 'function') {
        return;
      }
      try {
        const updated = await chatApi.editChatMessage(messageId, newText);
        queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) =>
          old
            ? old.map((m) =>
                m.id === messageId
                  ? { ...m, text_content: updated.text_content, edited_at: updated.edited_at }
                  : m
              )
            : old
        );
        if (user?.id) {
          queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
        }
      } catch (err: any) {
        showToast({
          title: 'Edit Failed',
          message: err?.message || 'Could not edit message.',
          variant: 'error',
        });
      }
    },
    [room.id, user?.id, queryClient, showToast]
  );

  const handleToggleStar = useCallback(
    async (messageId: string) => {
      if (
        !hasChatApiExport('toggleChatMessageStar') ||
        typeof chatApi.toggleChatMessageStar !== 'function'
      ) {
        return;
      }
      queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) =>
        old
          ? old.map((m) => (m.id === messageId ? { ...m, starred_by_me: !m.starred_by_me } : m))
          : old
      );
      try {
        const isStarredNow = await chatApi.toggleChatMessageStar(messageId);
        queryClient.setQueryData<ChatMessage[]>(['chat-messages', room.id], (old) =>
          old ? old.map((m) => (m.id === messageId ? { ...m, starred_by_me: isStarredNow } : m)) : old
        );
      } catch (err: any) {
        showToast({
          title: 'Star Failed',
          message: err?.message || 'Could not update star.',
          variant: 'error',
        });
      }
    },
    [room.id, queryClient, showToast]
  );

  const handleConfirmForward = useCallback(
    async (targetRoomIds: string[]) => {
      if (
        !forwardMessageIds ||
        forwardMessageIds.length === 0 ||
        !hasChatApiExport('forwardChatMessages') ||
        typeof chatApi.forwardChatMessages !== 'function'
      ) {
        return;
      }
      setIsForwarding(true);
      try {
        await chatApi.forwardChatMessages(forwardMessageIds, targetRoomIds);
        showToast({
          title: 'Forwarded',
          message: `Sent to ${targetRoomIds.length} conversation${targetRoomIds.length === 1 ? '' : 's'}.`,
          variant: 'success',
        });
        setForwardMessageIds(null);
        setSelectedMessageIds([]);
        if (user?.id) {
          queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
        }
      } catch (err: any) {
        showToast({
          title: 'Forward Failed',
          message: err?.message || 'Could not forward messages.',
          variant: 'error',
        });
      } finally {
        setIsForwarding(false);
      }
    },
    [forwardMessageIds, user?.id, queryClient, showToast]
  );

  const handleToggleSelect = useCallback((ids: string[]) => {
    setSelectedMessageIds((prev) => {
      const next = new Set(prev);
      const allSelected = ids.every((id) => next.has(id));
      if (allSelected) {
        ids.forEach((id) => next.delete(id));
      } else {
        ids.forEach((id) => next.add(id));
      }
      return Array.from(next);
    });
  }, []);

  const selectedMessages = useMemo(
    () => (messages || []).filter((m) => selectedMessageIds.includes(m.id)),
    [messages, selectedMessageIds]
  );

  const selectedShareableMedia = useMemo(
    () => selectedMessages.find((m) => Boolean(m.media_url) && m.media_type === 'image'),
    [selectedMessages]
  );

  const handleSelectionReply = useCallback(() => {
    if (selectedMessages.length === 1) {
      setReplyingTo(selectedMessages[0]);
      setSelectedMessageIds([]);
    }
  }, [selectedMessages]);

  const handleSelectionCopy = useCallback(() => {
    const joined = selectedMessages
      .map((m) => m.text_content?.trim())
      .filter(Boolean)
      .join('\n');
    if (!joined) return;
    navigator.clipboard
      ?.writeText(joined)
      .then(() => {
        showToast({ title: 'Copied', message: 'Selected text copied.', variant: 'success' });
        setSelectedMessageIds([]);
      })
      .catch(() => {});
  }, [selectedMessages, showToast]);

  const handleSelectionStar = useCallback(async () => {
    for (const id of selectedMessageIds) {
      await handleToggleStar(id);
    }
    setSelectedMessageIds([]);
  }, [selectedMessageIds, handleToggleStar]);

  const handleSelectionShare = useCallback(async () => {
    if (!selectedShareableMedia?.media_url) return;
    const result = await shareChatMediaOut({
      url: selectedShareableMedia.media_url,
      fileName: selectedShareableMedia.file_name || undefined,
      mimeType: 'image/webp',
      title: 'Shared from MindFlow',
      text: selectedShareableMedia.text_content || undefined,
    });
    if (result === 'copied') {
      showToast({
        title: 'Link Copied',
        message: 'Media link copied to clipboard.',
        variant: 'info',
      });
    }
    setSelectedMessageIds([]);
  }, [selectedShareableMedia, showToast]);

  const handleSelectionDelete = useCallback(() => {
    if (selectedMessages.length === 0) return;
    const allMine = selectedMessages.every((m) => m.sender_id === user?.id);
    const earliest = selectedMessages[0]?.created_at || '';
    setDeleteTarget({
      messageIds: selectedMessageIds,
      isMine: allMine,
      createdAt: earliest,
    });
    setSelectedMessageIds([]);
  }, [selectedMessages, selectedMessageIds, user?.id]);

  const isRoomMuted = Boolean(
    room.muted_until && new Date(room.muted_until).getTime() > Date.now()
  );

  const handleToggleMuteRoom = useCallback(async () => {
    if (
      !hasChatApiExport('updateChatParticipantPrefs') ||
      typeof chatApi.updateChatParticipantPrefs !== 'function'
    ) {
      return;
    }
    try {
      await chatApi.updateChatParticipantPrefs(
        room.id,
        isRoomMuted
          ? { clearMute: true }
          : { mutedUntil: new Date(Date.now() + 8 * 3600 * 1000).toISOString() }
      );
      if (user?.id) {
        queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
      }
      showToast({
        title: isRoomMuted ? 'Unmuted' : 'Muted for 8 hours',
        message: isRoomMuted
          ? 'Notifications re-enabled for this chat.'
          : 'You will not receive alerts for 8 hours.',
        variant: 'info',
      });
    } catch (err: any) {
      showToast({
        title: 'Failed',
        message: err?.message || 'Could not update mute setting.',
        variant: 'error',
      });
    }
  }, [room.id, isRoomMuted, user?.id, queryClient, showToast]);

  const handleChangeDisappearingSeconds = useCallback(
    async (seconds: number) => {
      if (
        !hasChatApiExport('setRoomDisappearingMode') ||
        typeof chatApi.setRoomDisappearingMode !== 'function'
      ) {
        return;
      }
      try {
        await chatApi.setRoomDisappearingMode(room.id, seconds);
        if (user?.id) {
          queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
        }
        queryClient.invalidateQueries({ queryKey: ['chat-room-detail', room.id] });
        showToast({
          title: 'Disappearing Messages Updated',
          message:
            seconds === 0
              ? 'New messages will no longer expire.'
              : 'New messages in this chat will auto-expire.',
          variant: 'success',
        });
      } catch (err: any) {
        showToast({
          title: 'Failed',
          message: err?.message || 'Could not update disappearing timer.',
          variant: 'error',
        });
      }
    },
    [room.id, user?.id, queryClient, showToast]
  );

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
    <ChatLockOverlay>
      <div
        style={viewportHeight ? { height: `${viewportHeight}px` } : undefined}
        className="flex flex-col flex-1 h-[100dvh] w-full bg-slate-50 dark:bg-[#020617] relative md:max-w-2xl md:mx-auto md:border-x md:border-slate-200/80 md:dark:border-slate-800 md:shadow-xl overflow-hidden select-none"
      >
        {/* MindFlow Neural Synapse Wallpaper */}
        <ChatWallpaper />

        {/* MindFlow Elevated Glass Top Bar (+ Multi-Select Toolbar + Search + Disappearing/Privacy) */}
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
          peerActivity={peerActivity}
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
          selectionCount={selectedMessageIds.length}
          canReplySelected={selectedMessages.length === 1}
          onClearSelection={() => setSelectedMessageIds([])}
          onSelectionReply={handleSelectionReply}
          onSelectionForward={() => setForwardMessageIds([...selectedMessageIds])}
          onSelectionStar={handleSelectionStar}
          onSelectionShare={selectedShareableMedia ? handleSelectionShare : undefined}
          onSelectionCopy={
            selectedMessages.some((m) => Boolean(m.text_content?.trim()))
              ? handleSelectionCopy
              : undefined
          }
          onSelectionDelete={handleSelectionDelete}
          isSearchOpen={isSearchOpen}
          searchQuery={searchQuery}
          searchMatchCount={searchMatches.length}
          activeMatchIdx={activeMatchIdx}
          onOpenSearch={() => setIsSearchOpen(true)}
          onCloseSearch={() => {
            setIsSearchOpen(false);
            setSearchQuery('');
            setActiveMatchIdx(0);
          }}
          onSearchQueryChange={(q) => {
            setSearchQuery(q);
            setActiveMatchIdx(0);
          }}
          onPrevMatch={() =>
            setActiveMatchIdx((idx) =>
              searchMatches.length > 0 ? (idx - 1 + searchMatches.length) % searchMatches.length : 0
            )
          }
          onNextMatch={() =>
            setActiveMatchIdx((idx) =>
              searchMatches.length > 0 ? (idx + 1) % searchMatches.length : 0
            )
          }
          onOpenMediaGallery={() => setIsMediaGalleryOpen(true)}
          onOpenStarred={() => setIsRoomStarredOpen(true)}
          isMuted={isRoomMuted}
          onToggleMute={handleToggleMuteRoom}
          disappearingSeconds={room.disappearing_seconds || 0}
          onOpenPrivacy={() => setIsRoomPrivacyOpen(true)}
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
                const activeMatchMsgId = searchMatches[activeMatchIdx]?.messageId || null;
                const hideRead = chatPrivacy?.read_receipts === false;
                const isSelectionMode = selectedMessageIds.length > 0;
                const isSelected = entry.messageIds.some((id) => selectedMessageIds.includes(id));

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
                      isSelectionMode={isSelectionMode}
                      isSelected={isSelected}
                      onToggleSelect={handleToggleSelect}
                      onForward={(ids) => setForwardMessageIds(ids)}
                      onStarToggle={handleToggleStar}
                      onShowInfo={setInfoMessage}
                      onRetryOutbox={handleRetryOutbox}
                      searchQuery={searchQuery}
                      isActiveSearchMatch={entry.messageIds.includes(activeMatchMsgId || '')}
                      hideReadTicks={hideRead}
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
                    isSelectionMode={isSelectionMode}
                    isSelected={isSelected}
                    onToggleSelect={handleToggleSelect}
                    onEdit={setEditingMessage}
                    onForward={(ids) => setForwardMessageIds(ids)}
                    onStarToggle={handleToggleStar}
                    onShowInfo={setInfoMessage}
                    onRetryOutbox={handleRetryOutbox}
                    searchQuery={searchQuery}
                    isActiveSearchMatch={activeMatchMsgId === msg.id}
                    hideReadTicks={hideRead}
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
                  id: generateUuidFallback(),
                  room_id: room.id,
                  sender_id: user.id,
                  text_content: text,
                  reply_to_id: replyingTo?.id,
                  created_at: new Date().toISOString(),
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
          onTyping={(isTyping, activity) => sendTypingStatus(isTyping, activity)}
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
          editingMessage={
            editingMessage
              ? { id: editingMessage.id, text_content: editingMessage.text_content }
              : null
          }
          onSaveEdit={handleSaveEdit}
          onCancelEdit={() => setEditingMessage(null)}
          externalSharedFiles={matchingIncomingShare?.files ?? null}
          externalSharedText={matchingIncomingShare?.text ?? null}
          onConsumeExternalShare={clearPendingShare}
          isBlocked={blockStatus?.isBlockedBy}
          isBlocker={blockStatus?.hasBlocked}
          onUnblock={() => unblockMutation.mutate()}
        />

        {/* Full-Screen Zoomable 3-Slide Media Lightbox (+ 3-dot Share Menu) */}
        <MediaLightbox
          isOpen={lightboxIndex !== null && roomImages.length > 0}
          onClose={() => setLightboxIndex(null)}
          items={roomImages}
          initialIndex={lightboxIndex ?? 0}
          onShowInChat={handleScrollToMessage}
        />

        {/* Forward Messages Picker Sheet (max 5 rooms) */}
        <ForwardToChatsSheet
          isOpen={Boolean(forwardMessageIds && forwardMessageIds.length > 0)}
          onClose={() => setForwardMessageIds(null)}
          rooms={rooms || []}
          currentUserId={user?.id || ''}
          itemCount={forwardMessageIds?.length ?? 1}
          isSubmitting={isForwarding}
          onConfirmForward={handleConfirmForward}
        />

        {/* Message Info Sheet */}
        <MessageInfoSheet message={infoMessage} onClose={() => setInfoMessage(null)} />

        {/* Room Media, Links & Docs Sheet */}
        <RoomMediaDocsLinksSheet
          isOpen={isMediaGalleryOpen}
          onClose={() => setIsMediaGalleryOpen(false)}
          roomId={room.id}
          roomTitle={otherName}
          onOpenImage={(msg) =>
            handleOpenMedia(msg.media_url!, otherName, formatMessageTime(msg.created_at), msg.id)
          }
          onJumpToMessage={handleScrollToMessage}
        />

        {/* Room Starred Messages Sheet */}
        <RoomStarredMessagesSheet
          isOpen={isRoomStarredOpen}
          onClose={() => setIsRoomStarredOpen(false)}
          roomId={room.id}
          title={`Starred in ${otherName}`}
          onSelectMessage={(msg) => handleScrollToMessage(msg.id)}
        />

        {/* Disappearing Timer & Privacy Lock Sheet */}
        {user?.id && (
          <ChatPrivacyAndLockSheet
            isOpen={isRoomPrivacyOpen}
            onClose={() => setIsRoomPrivacyOpen(false)}
            userId={user.id}
            roomId={room.id}
            currentDisappearingSeconds={room.disappearing_seconds || 0}
            onChangeDisappearingSeconds={handleChangeDisappearingSeconds}
            onPrivacyUpdated={setChatPrivacy}
          />
        )}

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
    </ChatLockOverlay>
  );
};
