import React, { useState, useEffect } from 'react';
import { getCanonicalAvatarUrl } from '../../../utils/avatar';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchUserRooms, ChatRoom } from '../api/chatApi';
import { chatCacheService } from '../services/chatCacheService';
import { useAuth } from '../../auth/context/AuthContext';
import { PresenceAvatar } from '../../../components/ui/PresenceAvatar';
import { PresenceDot } from '../../../components/ui/PresenceDot';
import { ArrowLeft, Search, X, MessageSquarePlus, Plus, Users } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ChatListSkeleton } from '../components/ChatListSkeleton';
import { ChatReceiptTicks } from '../components/chat/ChatReceiptTicks';
import { NewChatModal } from '../components/chat/NewChatModal';
import { resolveSafeReturnPath } from '../../../hooks/useHardwareBackButton';
import { ROUTES } from '../../../config/routes';

export const ChatRooms: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);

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
    queryFn: () => fetchUserRooms(user!.id),
    enabled: !!user,
    staleTime: 1000 * 30,
  });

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

  const filteredRooms = rooms?.filter((room) => {
    const rawQuery = searchQuery.trim().toLowerCase();
    if (!rawQuery) return true;
    const handleQuery = rawQuery.startsWith('@') ? rawQuery.slice(1) : rawQuery;
    const otherParticipant = room.participants?.find((p) => p.user_id !== user?.id);
    const title = room.type === 'direct' ? otherParticipant?.full_name || '' : 'Group Chat';
    const username = otherParticipant?.username || '';
    return (
      title.toLowerCase().includes(rawQuery) ||
      (handleQuery.length > 0 && username.toLowerCase().includes(handleQuery)) ||
      (room.last_message || '').toLowerCase().includes(rawQuery)
    );
  });

  if (isLoading && !rooms) {
    return <ChatListSkeleton />;
  }

  return (
    <div className="flex flex-col w-full h-[100dvh] max-w-3xl mx-auto bg-slate-50 dark:bg-[#020617] select-none overflow-hidden">
      {/* MindFlow App Bar */}
      <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100 px-3.5 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-3 shadow-[0_1px_3px_rgba(0,0,0,0.04)] z-10">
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
              <h1 className="text-[20px] font-bold tracking-tight text-slate-900 dark:text-slate-100">MindFlow Chats</h1>
            </div>

            <div className="flex items-center gap-1">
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
      </div>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 bg-white dark:bg-slate-900 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
        {filteredRooms?.map((room) => {
          const otherParticipant = room.participants?.find((p) => p.user_id !== user?.id);
          const title = room.type === 'direct' ? otherParticipant?.full_name || 'User' : 'Group Chat';
          const avatar = getCanonicalAvatarUrl(otherParticipant, null);
          const isSentByMe = room.last_message_sender_id === user?.id;
          const draft = chatCacheService.getChatDraft?.(room.id);
          const draftText = draft?.text?.trim();

          return (
            <button
              type="button"
              key={room.id}
              data-testid={`chat-room-row-${room.id}`}
              onClick={() =>
                navigate(
                  `/messages/${room.id}`,
                  returnToPath ? { state: { inboxReturnTo: returnToPath } } : undefined
                )
              }
              className="w-full min-h-[68px] px-4 py-3 flex items-center gap-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 active:bg-slate-100 dark:active:bg-slate-800 active:scale-[0.99] transition-all cursor-pointer text-left select-none"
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
                  <div className="text-[12px] text-slate-400 dark:text-slate-500 shrink-0 font-medium">
                    {formatInboxTime(room.last_message_created_at)}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="text-[13.5px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                    {draftText ? (
                      <span className="truncate" data-testid={`chat-room-draft-${room.id}`}>
                        <span className="text-rose-500 dark:text-rose-400 font-semibold">Draft: </span>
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
                        <span className="truncate">{room.last_message || 'Tap to open chat'}</span>
                      </>
                    )}
                  </div>

                  {room.unread_count && room.unread_count > 0 ? (
                    <span
                      data-testid={`chat-room-unread-${room.id}`}
                      className="min-w-[20px] h-5 px-1.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0 shadow-xs tabular-nums"
                    >
                      {room.unread_count > 99 ? '99+' : room.unread_count}
                    </span>
                  ) : null}
                </div>
              </div>
            </button>
          );
        })}

        {filteredRooms?.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center px-4">
            <div className="w-16 h-16 rounded-full bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3 shadow-xs">
              <MessageSquarePlus size={28} />
            </div>
            <div className="text-base font-semibold text-slate-800 dark:text-slate-200">
              {searchQuery ? 'No matching conversations' : 'No conversations yet'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mb-5">
              {searchQuery
                ? 'Try a different search term or start a new conversation below.'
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
    </div>
  );
};
