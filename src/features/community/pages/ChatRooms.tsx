import React, { useState, useEffect, useMemo, Fragment } from 'react';
import { getCanonicalAvatarUrl } from '../../../utils/avatar';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as chatApi from '../api/chatApi';
import type { ChatRoom } from '../api/chatApi';
import { chatCacheService } from '../services/chatCacheService';
import { useAuth } from '../../auth/context/AuthContext';
import { PresenceAvatar } from '../../../components/ui/PresenceAvatar';
import { PresenceDot } from '../../../components/ui/PresenceDot';
import {
  ArrowLeft,
  Search,
  X,
  MessageSquarePlus,
  Plus,
  Users,
  Pin,
  Bell,
  BellOff,
  Archive,
  ArchiveRestore,
  MailOpen,
  MoreVertical,
  Star,
  Shield,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { usePushNotifications } from '../../notifications/hooks/usePushNotifications';
import { getNativePushPermissionState } from '../services/nativePushService';
import { Menu, Transition } from '@headlessui/react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ChatListSkeleton } from '../components/ChatListSkeleton';
import { ChatReceiptTicks } from '../components/chat/ChatReceiptTicks';
import { NewChatModal } from '../components/chat/NewChatModal';
import { RoomStarredMessagesSheet } from '../components/chat/RoomStarredMessagesSheet';
import { ChatPrivacyAndLockSheet } from '../components/chat/ChatPrivacyAndLockSheet';
import { ChatLockOverlay } from '../components/chat/ChatLockOverlay';
import * as socialRealtime from '../hooks/useSocialRealtime';
import { resolveSafeReturnPath } from '../../../hooks/useHardwareBackButton';
import { ROUTES } from '../../../config/routes';
import { useNotification } from '../../../hooks/useNotification';

type InboxFilterTab = 'all' | 'unread' | 'media' | 'archived';

const hasChatApiExport = (name: string): boolean => Object.keys(chatApi).includes(name);
type InboxRealtimeHookResult =
  | { typingByRoom?: Record<string, 'typing' | 'recording'> }
  | void;
const useSafeInboxRealtimeSync: (
  userId?: string,
  roomIds?: string[]
) => InboxRealtimeHookResult =
  Object.keys(socialRealtime).includes('useInboxRealtimeSync') &&
  typeof socialRealtime.useInboxRealtimeSync === 'function'
    ? socialRealtime.useInboxRealtimeSync
    : () => {};

function isRoomMuted(room: ChatRoom): boolean {
  if (!room.muted_until) return false;
  return new Date(room.muted_until).getTime() > Date.now();
}

function isMediaSnippetRoom(room: ChatRoom): boolean {
  if (room.last_message_media_type && ['image', 'voice', 'file'].includes(room.last_message_media_type)) {
    return true;
  }
  const snippet = (room.last_message || '').trim();
  return snippet.startsWith('📷') || snippet.startsWith('🎤') || snippet.startsWith('📄');
}

export const ChatRooms: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { showToast } = useNotification();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<InboxFilterTab>('all');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [isStarredOpen, setIsStarredOpen] = useState(false);
  const [isPrivacyOpen, setIsPrivacyOpen] = useState(false);
  const [pendingOutboxRoomIds, setPendingOutboxRoomIds] = useState<Set<string>>(() => new Set());
  const { isSupported: isPushSupported, isSubscribed: isWebPushSubscribed, subscribe: subscribeWebPush } =
    usePushNotifications();
  const [showPushOptInBanner, setShowPushOptInBanner] = useState(false);
  const [isEnablingPush, setIsEnablingPush] = useState(false);

  useEffect(() => {
    let active = true;
    const dismissedKey = 'mindflow_chat_push_banner_dismissed';
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(dismissedKey) === '1') {
        return;
      }
    } catch {
      // Ignore
    }

    if (Capacitor.isNativePlatform()) {
      getNativePushPermissionState()
        .then((state) => {
          if (active && state === 'prompt') {
            setShowPushOptInBanner(true);
          }
        })
        .catch(() => {});
    } else if (
      isPushSupported &&
      !isWebPushSubscribed &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'default'
    ) {
      setShowPushOptInBanner(true);
    } else {
      setShowPushOptInBanner(false);
    }
    return () => {
      active = false;
    };
  }, [isPushSupported, isWebPushSubscribed]);

  const handleEnablePushFromInbox = async () => {
    setIsEnablingPush(true);
    try {
      const ok = await subscribeWebPush();
      if (ok) {
        setShowPushOptInBanner(false);
        showToast({
          title: 'Notifications Enabled',
          message: 'You will receive alerts when new messages arrive.',
          variant: 'success',
        });
      } else {
        showToast({
          title: 'Notifications Blocked',
          message: 'Allow notifications in your browser or phone settings to receive message alerts.',
          variant: 'info',
        });
      }
    } finally {
      setIsEnablingPush(false);
    }
  };

  const returnToPath = resolveSafeReturnPath(location.state);
  const backLabel =
    returnToPath === ROUTES.PROFILE.ROOT
      ? 'Back to Profile'
      : returnToPath
      ? 'Go back'
      : 'Go to community';

  // Auto-redirect if routed from profile with state.roomId
  useEffect(() => {
    const stateRoomId = (location.state as any)?.roomId;
    if (stateRoomId) {
      navigate(`/messages/${stateRoomId}`, {
        replace: true,
        state: returnToPath ? { inboxReturnTo: returnToPath } : undefined,
      });
    }
  }, [location.state, navigate, returnToPath]);

  const { data: rooms, isLoading } = useQuery({
    queryKey: ['chat-rooms', user?.id],
    queryFn: () => chatApi.fetchUserRooms(user!.id),
    enabled: !!user,
    staleTime: 1000 * 10,
    refetchOnWindowFocus: true,
    refetchOnMount: 'always',
  });

  const roomIds = useMemo(
    () => (rooms || []).map((r) => r.id).filter(Boolean),
    [rooms]
  );

  // Realtime inbox patching, participant changes & live typing/recording status
  const inboxRealtimeState = useSafeInboxRealtimeSync(user?.id, roomIds);
  const typingByRoom =
    inboxRealtimeState && typeof inboxRealtimeState === 'object'
      ? inboxRealtimeState.typingByRoom || {}
      : {};

  // Inspect offline outbox queue so rooms with pending queued messages display a visual indicator
  useEffect(() => {
    let mounted = true;
    if (typeof chatCacheService.getAllOutboxMessages === 'function') {
      chatCacheService
        .getAllOutboxMessages()
        .then((items) => {
          if (!mounted) return;
          setPendingOutboxRoomIds(new Set(items.map((i) => i.room_id)));
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, [rooms]);

  // Hydrate instantly from local IndexedDB cache on initial mount
  useEffect(() => {
    if (!rooms && user) {
      chatCacheService.getCachedRooms().then((cached) => {
        if (cached && cached.length > 0) {
          queryClient.setQueryData(['chat-rooms', user.id], cached);
        }
      });
    }
  }, [rooms, user, queryClient]);

  const handleRoomPrefAction = async (
    room: ChatRoom,
    action: 'pin' | 'mute_8h' | 'mute_forever' | 'unmute' | 'archive' | 'mark_unread'
  ) => {
    if (!hasChatApiExport('updateChatParticipantPrefs') || typeof chatApi.updateChatParticipantPrefs !== 'function') {
      return;
    }

    const patch: Parameters<typeof chatApi.updateChatParticipantPrefs>[1] = {};
    if (action === 'pin') patch.pinned = !Boolean(room.pinned_at);
    if (action === 'mute_8h') patch.mutedUntil = new Date(Date.now() + 8 * 3600 * 1000).toISOString();
    if (action === 'mute_forever') patch.mutedUntil = '2099-01-01T00:00:00.000Z';
    if (action === 'unmute') patch.clearMute = true;
    if (action === 'archive') patch.archived = !Boolean(room.archived_at);
    if (action === 'mark_unread') patch.markedUnread = true;

    try {
      await chatApi.updateChatParticipantPrefs(room.id, patch);
      if (user?.id) {
        queryClient.invalidateQueries({ queryKey: ['chat-rooms', user.id] });
      }
      if (action === 'pin') {
        showToast({
          title: patch.pinned ? 'Chat Pinned' : 'Chat Unpinned',
          message: patch.pinned ? 'Pinned to top of your inbox.' : 'Removed pin from chat.',
          variant: 'info',
        });
      } else if (action === 'archive') {
        showToast({
          title: patch.archived ? 'Chat Archived' : 'Chat Restored',
          message: patch.archived ? 'Moved to Archived filter.' : 'Returned to main inbox.',
          variant: 'info',
        });
      }
    } catch (err: any) {
      showToast({
        title: 'Action Failed',
        message: err?.message || 'Could not update chat preference.',
        variant: 'error',
      });
    }
  };

  const formatInboxTime = (dateString?: string | null) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);

    if (date.toDateString() === today.toDateString()) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    if (date.toDateString() === yesterday.toDateString()) {
      return 'Yesterday';
    }
    return date.toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' });
  };

  const archivedCount = useMemo(
    () => (rooms || []).filter((r) => Boolean(r.archived_at)).length,
    [rooms]
  );

  const unreadRoomsCount = useMemo(
    () =>
      (rooms || []).filter(
        (r) => !r.archived_at && ((r.unread_count || 0) > 0 || Boolean(r.marked_unread))
      ).length,
    [rooms]
  );

  const filteredRooms = useMemo(() => {
    if (!rooms) return rooms;
    const rawQuery = searchQuery.trim().toLowerCase();
    const handleQuery = rawQuery.startsWith('@') ? rawQuery.slice(1) : rawQuery;

    const matching = rooms.filter((room) => {
      const archived = Boolean(room.archived_at);
      if (activeFilter === 'archived') {
        if (!archived) return false;
      } else {
        if (archived) return false;
        if (
          activeFilter === 'unread' &&
          !((room.unread_count || 0) > 0 || Boolean(room.marked_unread))
        ) {
          return false;
        }
        if (activeFilter === 'media' && !isMediaSnippetRoom(room)) {
          return false;
        }
      }

      if (!rawQuery) return true;
      const otherParticipant = room.participants?.find((p) => p.user_id !== user?.id);
      const title = room.type === 'direct' ? otherParticipant?.full_name || '' : 'Group Chat';
      const username = otherParticipant?.username || '';
      return (
        title.toLowerCase().includes(rawQuery) ||
        (handleQuery.length > 0 && username.toLowerCase().includes(handleQuery)) ||
        (room.last_message || '').toLowerCase().includes(rawQuery)
      );
    });

    return [...matching].sort((a, b) => {
      const aPinned = a.pinned_at ? new Date(a.pinned_at).getTime() : 0;
      const bPinned = b.pinned_at ? new Date(b.pinned_at).getTime() : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      const aTime = a.last_message_created_at ? new Date(a.last_message_created_at).getTime() : 0;
      const bTime = b.last_message_created_at ? new Date(b.last_message_created_at).getTime() : 0;
      return bTime - aTime;
    });
  }, [rooms, searchQuery, activeFilter, user?.id]);

  if (isLoading && !rooms) {
    return (
      <ChatLockOverlay>
        <ChatListSkeleton />
      </ChatLockOverlay>
    );
  }

  return (
    <ChatLockOverlay>
      <div className="flex flex-col w-full h-[100dvh] max-w-3xl mx-auto bg-slate-50 dark:bg-[#020617] select-none overflow-hidden">
        {/* MindFlow App Bar */}
        <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100 px-3.5 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-2.5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] z-10">
          {isSearchOpen ? (
            <div className="flex items-center gap-2 min-h-[44px]">
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(false);
                  setSearchQuery('');
                }}
                className="min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
                aria-label="Close search"
              >
                <ArrowLeft size={22} />
              </button>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, @username, or message..."
                autoFocus
                className="flex-1 min-h-[44px] bg-transparent border-none text-slate-900 dark:text-slate-100 text-[15px] placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:ring-0 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 active:scale-95 transition-all cursor-pointer"
                  aria-label="Clear search"
                >
                  <X size={18} />
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between min-h-[44px]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="chat-inbox-back-btn"
                  onClick={() => navigate(returnToPath || ROUTES.COMMUNITY)}
                  className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
                  aria-label={backLabel}
                >
                  <ArrowLeft size={22} strokeWidth={2.2} />
                </button>
                <h1 className="text-[20px] font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  MindFlow Chats
                </h1>
              </div>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  data-testid="chat-inbox-starred-btn"
                  onClick={() => setIsStarredOpen(true)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/30 active:scale-95 transition-all cursor-pointer"
                  aria-label="Starred messages"
                  title="Starred messages"
                >
                  <Star size={19} strokeWidth={2.2} />
                </button>
                <button
                  type="button"
                  data-testid="chat-inbox-privacy-btn"
                  onClick={() => setIsPrivacyOpen(true)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
                  aria-label="Chat privacy and lock"
                  title="Chat privacy & PIN lock"
                >
                  <Shield size={19} strokeWidth={2.1} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsNewChatOpen(true)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 active:scale-95 transition-all cursor-pointer"
                  aria-label="New chat"
                  title="Start new conversation"
                >
                  <Plus size={22} strokeWidth={2.4} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsSearchOpen(true)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
                  aria-label="Search conversations"
                >
                  <Search size={20} strokeWidth={2.2} />
                </button>
              </div>
            </div>
          )}

          {/* Filter Pills Row: All | Unread | Media | Archived */}
          <div
            data-testid="chat-inbox-filters"
            role="tablist"
            aria-label="Conversation filters"
            className="flex items-center gap-1.5 pt-2 overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'unread', label: unreadRoomsCount > 0 ? `Unread (${unreadRoomsCount})` : 'Unread' },
                { id: 'media', label: 'Media' },
                { id: 'archived', label: archivedCount > 0 ? `Archived (${archivedCount})` : 'Archived' },
              ] as const
            ).map((pill) => {
              const selected = activeFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  data-testid={`chat-filter-pill-${pill.id}`}
                  onClick={() => setActiveFilter(pill.id)}
                  className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold shrink-0 active:scale-95 transition-all cursor-pointer ${
                    selected
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 bg-white dark:bg-slate-900 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
          {showPushOptInBanner && (
            <div
              data-testid="chat-push-optin-banner"
              className="px-3.5 py-2.5 bg-indigo-50/95 dark:bg-indigo-950/60 border-b border-indigo-200/70 dark:border-indigo-900/60 flex items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Bell size={17} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    Turn on message notifications
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                    Get instant alerts even when MindFlow is closed
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="chat-push-enable-btn"
                  disabled={isEnablingPush}
                  onClick={handleEnablePushFromInbox}
                  className="min-h-[44px] px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold active:scale-95 transition-all cursor-pointer disabled:opacity-60"
                >
                  {isEnablingPush ? 'Enabling...' : 'Enable'}
                </button>
                <button
                  type="button"
                  data-testid="chat-push-dismiss-btn"
                  onClick={() => {
                    setShowPushOptInBanner(false);
                    try {
                      sessionStorage.setItem('mindflow_chat_push_banner_dismissed', '1');
                    } catch {
                      // Ignore
                    }
                  }}
                  aria-label="Dismiss notification prompt"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-500 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 active:scale-95 transition-all cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          )}
          {filteredRooms?.map((room) => {
            const otherParticipant = room.participants?.find((p) => p.user_id !== user?.id);
            const title = room.type === 'direct' ? otherParticipant?.full_name || 'User' : 'Group Chat';
            const avatar = getCanonicalAvatarUrl(otherParticipant, null);
            const isSentByMe = room.last_message_sender_id === user?.id;
            const draft = chatCacheService.getChatDraft?.(room.id);
            const draftText = draft?.text?.trim();
            const muted = isRoomMuted(room);
            const pinned = Boolean(room.pinned_at);
            const archived = Boolean(room.archived_at);
            const hasPendingOutbox = pendingOutboxRoomIds.has(room.id);
            const unreadBadgeCount = room.unread_count || 0;
            const typingActivity = typingByRoom[room.id];

            return (
              <div
                key={room.id}
                className="w-full flex items-center hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
              >
                <button
                  type="button"
                  data-testid={`chat-room-row-${room.id}`}
                  onClick={() =>
                    navigate(
                      `/messages/${room.id}`,
                      returnToPath ? { state: { inboxReturnTo: returnToPath } } : undefined
                    )
                  }
                  className="flex-1 min-w-0 min-h-[68px] pl-4 pr-1 py-3 flex items-center gap-3.5 active:bg-slate-100 dark:active:bg-slate-800 active:scale-[0.99] transition-all cursor-pointer text-left select-none"
                >
                  {/* 48px Avatar with Presence Indicator */}
                  <div className="relative w-12 h-12 rounded-full overflow-hidden shrink-0 shadow-xs bg-slate-100 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700">
                    <PresenceAvatar
                      userId={otherParticipant?.user_id || ''}
                      avatarUrl={avatar}
                      altText={title}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  {/* Chat Meta & Snippet */}
                  <div className="flex-1 min-w-0 flex flex-col justify-center">
                    <div className="flex items-center justify-between mb-0.5 gap-2">
                      <div className="font-semibold text-[15.5px] text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5 min-w-0">
                        <span className="truncate">{title}</span>
                        {room.type === 'direct' && otherParticipant?.username && (
                          <span className="text-[11.5px] font-medium text-slate-400 dark:text-slate-500 truncate hidden sm:inline">
                            @{otherParticipant.username}
                          </span>
                        )}
                        {room.type === 'direct' && otherParticipant?.user_id && (
                          <PresenceDot userId={otherParticipant.user_id} />
                        )}
                      </div>
                      <div className="text-[12px] text-slate-400 dark:text-slate-500 shrink-0 font-medium flex items-center gap-1">
                        {pinned && (
                          <Pin
                            size={12}
                            data-testid={`chat-room-pinned-${room.id}`}
                            className="text-indigo-500 rotate-45"
                            aria-label="Pinned chat"
                          />
                        )}
                        {muted && (
                          <BellOff
                            size={12}
                            data-testid={`chat-room-muted-${room.id}`}
                            className="text-slate-400"
                            aria-label="Muted notifications"
                          />
                        )}
                        <span>{formatInboxTime(room.last_message_created_at)}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[13.5px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                        {typingActivity ? (
                          <span
                            data-testid={`chat-room-typing-${room.id}`}
                            className="text-emerald-600 dark:text-emerald-400 font-semibold italic animate-pulse truncate"
                          >
                            {typingActivity === 'recording' ? 'recording audio...' : 'typing...'}
                          </span>
                        ) : (
                          <>
                            {hasPendingOutbox && (
                              <span className="text-amber-600 dark:text-amber-400 font-semibold text-xs shrink-0">
                                Queued ·{' '}
                              </span>
                            )}
                            {draftText ? (
                              <span className="truncate" data-testid={`chat-room-draft-${room.id}`}>
                                <span className="text-rose-500 dark:text-rose-400 font-semibold">
                                  Draft:{' '}
                                </span>
                                <span className="text-slate-600 dark:text-slate-300">{draftText}</span>
                              </span>
                            ) : (
                              <>
                                {isSentByMe && (
                                  <ChatReceiptTicks
                                    status={room.last_message_status || 'sent'}
                                    inOutgoingBubble={false}
                                    className="shrink-0"
                                  />
                                )}
                                <span className="truncate">
                                  {room.last_message || 'Tap to open chat'}
                                </span>
                              </>
                            )}
                          </>
                        )}
                      </div>

                      {unreadBadgeCount > 0 ? (
                        <span
                          data-testid={`chat-room-unread-${room.id}`}
                          className="min-w-[20px] h-5 px-1.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0 shadow-xs tabular-nums"
                        >
                          {unreadBadgeCount > 99 ? '99+' : unreadBadgeCount}
                        </span>
                      ) : room.marked_unread ? (
                        <span
                          data-testid={`chat-room-marked-unread-${room.id}`}
                          aria-label="Marked unread"
                          className="w-3 h-3 rounded-full bg-indigo-600 shrink-0"
                        />
                      ) : null}
                    </div>
                  </div>
                </button>

                {/* Row Quick Actions Menu (Pin, Mute, Mark Unread, Archive) */}
                <Menu as="div" className="relative pr-2 shrink-0">
                  <Menu.Button
                    type="button"
                    data-testid={`chat-room-actions-${room.id}`}
                    aria-label={`Actions for ${title}`}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
                  >
                    <MoreVertical size={17} />
                  </Menu.Button>

                  <Transition
                    as={Fragment}
                    enter="transition ease-out duration-100"
                    enterFrom="transform opacity-0 scale-95"
                    enterTo="transform opacity-100 scale-100"
                    leave="transition ease-in duration-75"
                    leaveFrom="transform opacity-100 scale-100"
                    leaveTo="transform opacity-0 scale-95"
                  >
                    <Menu.Items className="absolute right-2 mt-1 w-48 origin-top-right rounded-2xl bg-white dark:bg-slate-900 shadow-xl ring-1 ring-black/5 dark:ring-white/10 focus:outline-none overflow-hidden z-50 py-1 border border-slate-200/80 dark:border-slate-800">
                      <Menu.Item>
                        {({ active }) => (
                          <button
                            type="button"
                            onClick={() => handleRoomPrefAction(room, 'pin')}
                            className={`w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                              active
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <Pin size={14} /> {pinned ? 'Unpin chat' : 'Pin chat'}
                          </button>
                        )}
                      </Menu.Item>

                      {muted ? (
                        <Menu.Item>
                          {({ active }) => (
                            <button
                              type="button"
                              onClick={() => handleRoomPrefAction(room, 'unmute')}
                              className={`w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                                active
                                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                                  : 'text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              <BellOff size={14} /> Unmute chat
                            </button>
                          )}
                        </Menu.Item>
                      ) : (
                        <>
                          <Menu.Item>
                            {({ active }) => (
                              <button
                                type="button"
                                onClick={() => handleRoomPrefAction(room, 'mute_8h')}
                                className={`w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                                  active
                                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                                    : 'text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                <BellOff size={14} /> Mute for 8 hours
                              </button>
                            )}
                          </Menu.Item>
                          <Menu.Item>
                            {({ active }) => (
                              <button
                                type="button"
                                onClick={() => handleRoomPrefAction(room, 'mute_forever')}
                                className={`w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                                  active
                                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                                    : 'text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                <BellOff size={14} /> Mute always
                              </button>
                            )}
                          </Menu.Item>
                        </>
                      )}

                      <Menu.Item>
                        {({ active }) => (
                          <button
                            type="button"
                            onClick={() => handleRoomPrefAction(room, 'mark_unread')}
                            className={`w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                              active
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <MailOpen size={14} /> Mark as unread
                          </button>
                        )}
                      </Menu.Item>

                      <Menu.Item>
                        {({ active }) => (
                          <button
                            type="button"
                            onClick={() => handleRoomPrefAction(room, 'archive')}
                            className={`w-full min-h-[44px] px-3.5 py-2 text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                              active
                                ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {archived ? (
                              <>
                                <ArchiveRestore size={14} /> Unarchive chat
                              </>
                            ) : (
                              <>
                                <Archive size={14} /> Archive chat
                              </>
                            )}
                          </button>
                        )}
                      </Menu.Item>
                    </Menu.Items>
                  </Transition>
                </Menu>
              </div>
            );
          })}

          {filteredRooms?.length === 0 && (
            <div className="flex flex-col items-center justify-center py-16 text-center px-4">
              <div className="w-16 h-16 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3 shadow-xs">
                <MessageSquarePlus size={28} />
              </div>
              <div className="text-base font-semibold text-slate-800 dark:text-slate-200">
                {searchQuery
                  ? 'No matching conversations'
                  : activeFilter !== 'all'
                  ? `No ${activeFilter} chats`
                  : 'No conversations yet'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mb-5">
                {searchQuery
                  ? 'Try a different search term or start a new conversation below.'
                  : activeFilter !== 'all'
                  ? 'Switch filter tabs to view all conversations.'
                  : 'Connect with classmates, share study notes, and discuss questions together.'}
              </div>
              <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full max-w-xs">
                <button
                  type="button"
                  onClick={() => setIsNewChatOpen(true)}
                  className="w-full min-h-[44px] py-2.5 px-4 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-xl text-xs font-bold shadow-md shadow-indigo-500/25 active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MessageSquarePlus size={16} /> Start a Conversation
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/community')}
                  className="w-full min-h-[44px] py-2.5 px-4 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 rounded-xl text-xs font-semibold active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Users size={16} /> Explore Community
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Android Floating Action Button (FAB) */}
        <button
          type="button"
          onClick={() => setIsNewChatOpen(true)}
          className="fixed right-6 bottom-[max(1.5rem,calc(1rem+env(safe-area-inset-bottom,0px)))] w-14 h-14 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white shadow-xl shadow-indigo-500/35 flex items-center justify-center active:scale-90 transition-transform z-30 cursor-pointer"
          aria-label="Start new conversation"
          title="Start new conversation"
        >
          <MessageSquarePlus size={24} strokeWidth={2.2} />
        </button>

        {/* New Conversation Modal */}
        <NewChatModal
          isOpen={isNewChatOpen}
          onClose={() => setIsNewChatOpen(false)}
          inboxReturnTo={returnToPath}
        />

        {/* Global Starred Messages Viewer */}
        <RoomStarredMessagesSheet
          isOpen={isStarredOpen}
          onClose={() => setIsStarredOpen(false)}
          title="Starred Messages"
          onSelectMessage={(msg) =>
            navigate(`/messages/${msg.room_id}`, {
              state: { scrollToMessageId: msg.id, inboxReturnTo: returnToPath },
            })
          }
        />

        {/* Global Chat Privacy & PIN Lock Settings */}
        {user?.id && (
          <ChatPrivacyAndLockSheet
            isOpen={isPrivacyOpen}
            onClose={() => setIsPrivacyOpen(false)}
            userId={user.id}
          />
        )}
      </div>
    </ChatLockOverlay>
  );
};
