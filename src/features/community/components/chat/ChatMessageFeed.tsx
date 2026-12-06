import React from 'react';
import { Virtuoso, VirtuosoHandle } from 'react-virtuoso';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowDown, Loader2 } from 'lucide-react';
import type { ChatMessage } from '../../api/chatApi';
import { formatDateDivider } from '../../utils/chatTheme';
import type { ChatStreamEntry } from '../../utils/chatStreamGrouping';
import { ChatMessageItem, type ChatDeleteTarget } from '../../pages/ChatMessageItem';
import { ChatRoomStatusBanners } from './ChatRoomStatusBanners';

export interface ChatMessageFeedProps {
  virtuosoRef: React.RefObject<VirtuosoHandle | null>;
  isAtBottomRef: React.MutableRefObject<boolean>;
  isLoading: boolean;
  messages: ChatMessage[] | undefined;
  streamEntries: ChatStreamEntry[];
  currentUserId: string | undefined;
  otherAvatar: string | null;
  otherName: string;
  stickyDateLabel: string | null;
  showScrollToBottom: boolean;
  pendingUnreadCount: number;
  hasMoreOlder: boolean;
  isLoadingOlder: boolean;
  highlightedMessageId: string | null;
  selectedMessageIds: string[];
  searchQuery: string;
  searchMatches: Array<{ streamIndex: number; messageId: string }>;
  activeMatchIdx: number;
  hideReadTicks: boolean;
  onStickyDateChange: (label: string) => void;
  onShowScrollToBottomChange: (show: boolean) => void;
  onClearPendingUnread: () => void;
  onLoadOlderMessages: () => void;
  onScrollToBottom: (behavior?: 'smooth' | 'auto') => void;
  onReply: (targetMsg: ChatMessage) => void;
  onOpenMedia: (url: string, senderName?: string, timestamp?: string, messageId?: string) => void;
  onReact: (messageId: string, emoji: string) => void;
  onRequestDelete: (target: ChatDeleteTarget) => void;
  onScrollToMessage: (targetMessageId: string) => void;
  onToggleSelect: (ids: string[]) => void;
  onEdit: (msg: ChatMessage) => void;
  onForward: (ids: string[]) => void;
  onStarToggle: (messageId: string) => void;
  onShowInfo: (msg: ChatMessage) => void;
  onRetryOutbox: (failedMsg: ChatMessage) => void;
}

export const ChatMessageFeed: React.FC<ChatMessageFeedProps> = ({
  virtuosoRef,
  isAtBottomRef,
  isLoading,
  messages,
  streamEntries,
  currentUserId,
  otherAvatar,
  otherName,
  stickyDateLabel,
  showScrollToBottom,
  pendingUnreadCount,
  hasMoreOlder,
  isLoadingOlder,
  highlightedMessageId,
  selectedMessageIds,
  searchQuery,
  searchMatches,
  activeMatchIdx,
  hideReadTicks,
  onStickyDateChange,
  onShowScrollToBottomChange,
  onClearPendingUnread,
  onLoadOlderMessages,
  onScrollToBottom,
  onReply,
  onOpenMedia,
  onReact,
  onRequestDelete,
  onScrollToMessage,
  onToggleSelect,
  onEdit,
  onForward,
  onStarToggle,
  onShowInfo,
  onRetryOutbox,
}) => (
  <>
    {/* Virtualized Message Stream */}
    <div className="flex-1 min-h-0 relative z-10 flex flex-col">
      <ChatRoomStatusBanners
        stickyDateLabel={stickyDateLabel}
        showScrollToBottom={showScrollToBottom}
      />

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
          startReached={onLoadOlderMessages}
          rangeChanged={({ startIndex }) => {
            const topEntry = streamEntries[startIndex];
            const createdAt =
              topEntry?.kind === 'album'
                ? topEntry.leadMsg.created_at
                : topEntry?.msg.created_at;
            if (createdAt) {
              onStickyDateChange(formatDateDivider(createdAt));
            }
          }}
          atBottomStateChange={(atBottom) => {
            isAtBottomRef.current = atBottom;
            onShowScrollToBottomChange(!atBottom);
            if (atBottom) {
              onClearPendingUnread();
            }
          }}
          components={{
            Header: () =>
              hasMoreOlder ? (
                <div className="py-3 flex justify-center">
                  <button
                    type="button"
                    onClick={onLoadOlderMessages}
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
            const isSelectionMode = selectedMessageIds.length > 0;
            const isSelected = entry.messageIds.some((id) => selectedMessageIds.includes(id));

            if (entry.kind === 'album') {
              const isMine = entry.leadMsg.sender_id === currentUserId;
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
                  onReply={onReply}
                  onOpenMedia={onOpenMedia}
                  onReact={onReact}
                  onRequestDelete={onRequestDelete}
                  onScrollToMessage={onScrollToMessage}
                  isSelectionMode={isSelectionMode}
                  isSelected={isSelected}
                  onToggleSelect={onToggleSelect}
                  onForward={onForward}
                  onStarToggle={onStarToggle}
                  onShowInfo={onShowInfo}
                  onRetryOutbox={onRetryOutbox}
                  searchQuery={searchQuery}
                  isActiveSearchMatch={entry.messageIds.includes(activeMatchMsgId || '')}
                  hideReadTicks={hideReadTicks}
                />
              );
            }

            const msg = entry.msg;
            const isMine = msg.sender_id === currentUserId;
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
                onReply={onReply}
                onOpenMedia={onOpenMedia}
                onReact={onReact}
                onRequestDelete={onRequestDelete}
                onScrollToMessage={onScrollToMessage}
                isSelectionMode={isSelectionMode}
                isSelected={isSelected}
                onToggleSelect={onToggleSelect}
                onEdit={onEdit}
                onForward={onForward}
                onStarToggle={onStarToggle}
                onShowInfo={onShowInfo}
                onRetryOutbox={onRetryOutbox}
                searchQuery={searchQuery}
                isActiveSearchMatch={activeMatchMsgId === msg.id}
                hideReadTicks={hideReadTicks}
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
            onClearPendingUnread();
            onScrollToBottom('smooth');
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
  </>
);
