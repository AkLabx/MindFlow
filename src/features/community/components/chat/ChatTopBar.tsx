import React, { Fragment } from 'react';
import {
  ArrowLeft,
  MoreVertical,
  ShieldAlert,
  Ban,
  UserCheck,
  X,
  Reply,
  Forward,
  Star,
  Share2,
  Copy,
  Trash2,
  Search,
  ChevronUp,
  ChevronDown,
  Images,
  BellOff,
  Bell,
  Timer,
  Lock,
} from 'lucide-react';
import { Menu, Transition } from '@headlessui/react';
import { PresenceAvatar } from '../../../../components/ui/PresenceAvatar';
import { getCanonicalAvatarUrl } from '../../../../utils/avatar';

function formatDisappearingShortLabel(seconds?: number): string | null {
  if (!seconds || seconds <= 0) return null;
  if (seconds <= 86400) return '24h';
  if (seconds <= 604800) return '7d';
  return '90d';
}

interface ChatTopBarProps {
  onBack: () => void;
  participant?: {
    user_id: string;
    full_name: string | null;
    avatar_url: string | null;
    last_seen?: string | null;
  } | null;
  isOnline: boolean;
  isTyping: boolean;
  peerActivity?: 'idle' | 'typing' | 'recording';
  onOpenReport: () => void;
  isBlockedByMe: boolean;
  onToggleBlock: () => void;
  onViewProfile?: () => void;

  // Multi-select contextual toolbar
  selectionCount?: number;
  canReplySelected?: boolean;
  onClearSelection?: () => void;
  onSelectionReply?: () => void;
  onSelectionForward?: () => void;
  onSelectionStar?: () => void;
  onSelectionShare?: () => void;
  onSelectionCopy?: () => void;
  onSelectionDelete?: () => void;

  // In-chat search bar
  isSearchOpen?: boolean;
  searchQuery?: string;
  searchMatchCount?: number;
  activeMatchIdx?: number;
  onOpenSearch?: () => void;
  onCloseSearch?: () => void;
  onSearchQueryChange?: (q: string) => void;
  onPrevMatch?: () => void;
  onNextMatch?: () => void;

  // Extended room menu actions
  onOpenMediaGallery?: () => void;
  onOpenStarred?: () => void;
  isMuted?: boolean;
  onToggleMute?: () => void;
  disappearingSeconds?: number;
  onOpenPrivacy?: () => void;
}

export const ChatTopBar: React.FC<ChatTopBarProps> = ({
  onBack,
  participant,
  isOnline,
  isTyping,
  peerActivity,
  onOpenReport,
  isBlockedByMe,
  onToggleBlock,
  onViewProfile,
  selectionCount = 0,
  canReplySelected = false,
  onClearSelection,
  onSelectionReply,
  onSelectionForward,
  onSelectionStar,
  onSelectionShare,
  onSelectionCopy,
  onSelectionDelete,
  isSearchOpen = false,
  searchQuery = '',
  searchMatchCount = 0,
  activeMatchIdx = 0,
  onOpenSearch,
  onCloseSearch,
  onSearchQueryChange,
  onPrevMatch,
  onNextMatch,
  onOpenMediaGallery,
  onOpenStarred,
  isMuted = false,
  onToggleMute,
  disappearingSeconds = 0,
  onOpenPrivacy,
}) => {
  const avatarUrl = getCanonicalAvatarUrl(participant, null);
  const title = participant?.full_name || 'Chat';
  const effectiveActivity: 'idle' | 'typing' | 'recording' =
    peerActivity && peerActivity !== 'idle' ? peerActivity : isTyping ? 'typing' : 'idle';
  const disappearingBadge = formatDisappearingShortLabel(disappearingSeconds);

  const formatLastSeen = (dateString?: string | null) => {
    if (!dateString) return 'Offline';
    const date = new Date(dateString);
    const now = new Date();
    const diffInMinutes = Math.floor((now.getTime() - date.getTime()) / (1000 * 60));

    if (diffInMinutes < 1) return 'Active just now';
    if (diffInMinutes < 60) return `Last seen ${diffInMinutes}m ago`;
    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `Last seen ${diffInHours}h ago`;
    return `Last seen ${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
  };

  if (selectionCount > 0) {
    return (
      <div
        data-testid="chat-selection-toolbar"
        className="flex items-center justify-between gap-1 px-2.5 pt-[max(0.625rem,env(safe-area-inset-top,0px))] pb-2.5 bg-indigo-600 text-white sticky top-0 z-20 shadow-md select-none"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            data-testid="chat-selection-clear-btn"
            onClick={onClearSelection}
            aria-label="Exit selection mode"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/15 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <X size={21} />
          </button>
          <span
            data-testid="chat-selection-count"
            className="font-bold text-base tabular-nums px-1"
          >
            {selectionCount}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {canReplySelected && onSelectionReply && (
            <button
              type="button"
              data-testid="chat-selection-reply-btn"
              onClick={onSelectionReply}
              aria-label="Reply to selected message"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
            >
              <Reply size={20} />
            </button>
          )}
          {onSelectionStar && (
            <button
              type="button"
              data-testid="chat-selection-star-btn"
              onClick={onSelectionStar}
              aria-label="Star selected messages"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
            >
              <Star size={20} />
            </button>
          )}
          {onSelectionShare && (
            <button
              type="button"
              data-testid="chat-selection-share-btn"
              onClick={onSelectionShare}
              aria-label="Share selected media"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
            >
              <Share2 size={19} />
            </button>
          )}
          {onSelectionCopy && (
            <button
              type="button"
              data-testid="chat-selection-copy-btn"
              onClick={onSelectionCopy}
              aria-label="Copy selected messages"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
            >
              <Copy size={19} />
            </button>
          )}
          {onSelectionForward && (
            <button
              type="button"
              data-testid="chat-selection-forward-btn"
              onClick={onSelectionForward}
              aria-label="Forward selected messages"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
            >
              <Forward size={20} />
            </button>
          )}
          {onSelectionDelete && (
            <button
              type="button"
              data-testid="chat-selection-delete-btn"
              onClick={onSelectionDelete}
              aria-label="Delete selected messages"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
            >
              <Trash2 size={20} />
            </button>
          )}
        </div>
      </div>
    );
  }

  if (isSearchOpen) {
    return (
      <div
        data-testid="chat-search-topbar"
        className="flex items-center gap-1.5 px-2.5 pt-[max(0.625rem,env(safe-area-inset-top,0px))] pb-2.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100 sticky top-0 z-20 shadow-sm select-none"
      >
        <button
          type="button"
          data-testid="chat-search-close-btn"
          onClick={onCloseSearch}
          aria-label="Close message search"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <ArrowLeft size={21} />
        </button>

        <input
          type="search"
          autoFocus
          value={searchQuery}
          onChange={(e) => onSearchQueryChange?.(e.target.value)}
          placeholder="Search messages..."
          data-testid="chat-search-input"
          aria-label="Search messages in this chat"
          className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
        />

        {searchQuery.trim() && (
          <span
            data-testid="chat-search-counter"
            className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400 px-1.5 shrink-0"
          >
            {searchMatchCount > 0 ? `${activeMatchIdx + 1}/${searchMatchCount}` : '0/0'}
          </span>
        )}

        <button
          type="button"
          data-testid="chat-search-prev-btn"
          disabled={searchMatchCount === 0}
          onClick={onPrevMatch}
          aria-label="Previous search match"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <ChevronUp size={20} />
        </button>

        <button
          type="button"
          data-testid="chat-search-next-btn"
          disabled={searchMatchCount === 0}
          onClick={onNextMatch}
          aria-label="Next search match"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <ChevronDown size={20} />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1.5 px-2.5 pt-[max(0.625rem,env(safe-area-inset-top,0px))] pb-2.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100 sticky top-0 z-20 shadow-[0_1px_3px_rgba(0,0,0,0.04)] select-none">
      {/* Back button (44x44px) */}
      <button
        type="button"
        data-testid="chat-top-bar-back"
        onClick={onBack}
        aria-label="Go back to chats"
        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-95 transition-all shrink-0 cursor-pointer"
      >
        <ArrowLeft size={22} strokeWidth={2.2} />
      </button>

      {/* Avatar + Name + Realtime Status (>=44px semantic button) */}
      <button
        type="button"
        onClick={onViewProfile}
        disabled={!onViewProfile}
        className="flex-1 min-w-0 min-h-[44px] px-1.5 py-1 rounded-xl flex items-center gap-2.5 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/70 active:scale-[0.99] transition-all cursor-pointer"
      >
        <div className="w-9 h-9 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0 border border-slate-200/60 dark:border-slate-700 shadow-xs">
          <PresenceAvatar
            userId={participant?.user_id || ''}
            avatarUrl={avatarUrl}
            altText={title}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-bold text-[15.5px] text-slate-900 dark:text-slate-100 truncate leading-tight tracking-tight">
              {title}
            </span>
            {isMuted && (
              <BellOff
                size={13}
                aria-label="Muted chat"
                className="text-slate-400 dark:text-slate-500 shrink-0"
              />
            )}
            {disappearingBadge && (
              <span
                data-testid="chat-topbar-disappearing-badge"
                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-[10px] font-bold shrink-0"
                title={`Disappearing messages: ${disappearingBadge}`}
              >
                <Timer size={10} />
                {disappearingBadge}
              </span>
            )}
          </div>
          <div className="text-[12px] text-slate-500 dark:text-slate-400 truncate leading-tight mt-0.5">
            {effectiveActivity === 'recording' ? (
              <span className="text-rose-600 dark:text-rose-400 font-semibold animate-pulse">
                recording audio...
              </span>
            ) : effectiveActivity === 'typing' ? (
              <span className="text-indigo-600 dark:text-indigo-400 font-semibold animate-pulse">
                typing...
              </span>
            ) : isOnline ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                online
              </span>
            ) : (
              <span>{formatLastSeen(participant?.last_seen)}</span>
            )}
          </div>
        </div>
      </button>

      {/* Header Actions (44x44px) */}
      <div className="flex items-center gap-0.5 shrink-0">
        {onOpenSearch && (
          <button
            type="button"
            data-testid="chat-topbar-search-btn"
            onClick={onOpenSearch}
            aria-label="Search in conversation"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <Search size={19} strokeWidth={2} />
          </button>
        )}

        <Menu as="div" className="relative">
          <Menu.Button
            type="button"
            data-testid="chat-topbar-more-btn"
            aria-label="More conversation options"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <MoreVertical size={20} strokeWidth={2} />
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
            <Menu.Items className="absolute right-0 mt-2 w-60 origin-top-right rounded-2xl bg-white dark:bg-slate-900 shadow-xl ring-1 ring-black/5 dark:ring-white/10 focus:outline-none overflow-hidden z-50 py-1.5 border border-slate-200/80 dark:border-slate-800">
              {onOpenSearch && (
                <Menu.Item>
                  {({ active }) => (
                    <button
                      type="button"
                      onClick={onOpenSearch}
                      className={`w-full min-h-[44px] text-left px-4 py-2.5 text-sm font-medium flex items-center gap-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Search size={16} /> Search messages
                    </button>
                  )}
                </Menu.Item>
              )}

              {onOpenMediaGallery && (
                <Menu.Item>
                  {({ active }) => (
                    <button
                      type="button"
                      data-testid="chat-menu-media-gallery-btn"
                      onClick={onOpenMediaGallery}
                      className={`w-full min-h-[44px] text-left px-4 py-2.5 text-sm font-medium flex items-center gap-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Images size={16} /> Media, links, and docs
                    </button>
                  )}
                </Menu.Item>
              )}

              {onOpenStarred && (
                <Menu.Item>
                  {({ active }) => (
                    <button
                      type="button"
                      data-testid="chat-menu-starred-btn"
                      onClick={onOpenStarred}
                      className={`w-full min-h-[44px] text-left px-4 py-2.5 text-sm font-medium flex items-center gap-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Star size={16} /> Starred messages
                    </button>
                  )}
                </Menu.Item>
              )}

              {onToggleMute && (
                <Menu.Item>
                  {({ active }) => (
                    <button
                      type="button"
                      data-testid="chat-menu-mute-btn"
                      onClick={onToggleMute}
                      className={`w-full min-h-[44px] text-left px-4 py-2.5 text-sm font-medium flex items-center gap-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {isMuted ? (
                        <>
                          <Bell size={16} /> Unmute notifications
                        </>
                      ) : (
                        <>
                          <BellOff size={16} /> Mute notifications
                        </>
                      )}
                    </button>
                  )}
                </Menu.Item>
              )}

              {onOpenPrivacy && (
                <Menu.Item>
                  {({ active }) => (
                    <button
                      type="button"
                      data-testid="chat-menu-privacy-btn"
                      onClick={onOpenPrivacy}
                      className={`w-full min-h-[44px] text-left px-4 py-2.5 text-sm font-medium flex items-center gap-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Lock size={16} /> Disappearing & Privacy
                    </button>
                  )}
                </Menu.Item>
              )}

              {onViewProfile && (
                <Menu.Item>
                  {({ active }) => (
                    <button
                      type="button"
                      onClick={onViewProfile}
                      className={`w-full min-h-[44px] text-left px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      View profile
                    </button>
                  )}
                </Menu.Item>
              )}

              <Menu.Item>
                {({ active }) => (
                  <button
                    type="button"
                    onClick={onToggleBlock}
                    className={`w-full min-h-[44px] text-left px-4 py-2.5 text-sm font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                      isBlockedByMe
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    } ${active ? 'bg-slate-100 dark:bg-slate-800' : ''}`}
                  >
                    {isBlockedByMe ? (
                      <>
                        <UserCheck size={16} /> Unblock user
                      </>
                    ) : (
                      <>
                        <Ban size={16} /> Block user
                      </>
                    )}
                  </button>
                )}
              </Menu.Item>

              <Menu.Item>
                {({ active }) => (
                  <button
                    type="button"
                    onClick={onOpenReport}
                    className={`w-full min-h-[44px] text-left px-4 py-2.5 text-sm font-medium flex items-center gap-2 text-rose-600 dark:text-rose-400 transition-colors cursor-pointer ${
                      active ? 'bg-rose-50 dark:bg-rose-950/30' : ''
                    }`}
                  >
                    <ShieldAlert size={16} /> Report user
                  </button>
                )}
              </Menu.Item>
            </Menu.Items>
          </Transition>
        </Menu>
      </div>
    </div>
  );
};

// Aliased export for backwards compatibility
export const WhatsAppTopBar = ChatTopBar;
