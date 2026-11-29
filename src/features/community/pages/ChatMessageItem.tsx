import React, { useState, useCallback, useTransition, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { FileText, Reply, Ban, Download } from 'lucide-react';
import * as chatApi from '../api/chatApi';
import type { ChatMessage } from '../api/chatApi';
import { useAuth } from '../../auth/context/AuthContext';
import { ChatReceiptTicks } from '../components/chat/ChatReceiptTicks';
import { ChatBubbleTail } from '../components/chat/ChatBubbleTail';
import { ChatDatePill } from '../components/chat/ChatDatePill';
import { QuotedMessagePreview } from '../components/chat/QuotedMessagePreview';
import { VoiceNotePlayer } from '../components/chat/VoiceNotePlayer';
import { FloatingReactionPill } from '../components/chat/FloatingReactionPill';
import { ChatDeleteDialog } from '../components/chat/ChatDeleteDialog';
import { useSwipeToReply } from '../hooks/useSwipeToReply';
import { formatMessageTime, formatFileSize } from '../utils/chatTheme';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import { triggerHaptic } from '../../../lib/haptics';

const URL_SPLIT_REGEX = /(https?:\/\/[^\s<>"']+)/gi;

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function renderTextWithSafeLinks(text: string, isMine: boolean): React.ReactNode {
  const sanitizedInput = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  const parts = sanitizedInput.split(URL_SPLIT_REGEX);
  return parts.map((part, idx) => {
    if (!/^https?:\/\//i.test(part)) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    let cleanUrl = part;
    let trailing = '';
    while (cleanUrl.length > 0 && /[.,!?;:)]$/.test(cleanUrl)) {
      trailing = cleanUrl.slice(-1) + trailing;
      cleanUrl = cleanUrl.slice(0, -1);
    }
    if (!isSafeHttpUrl(cleanUrl)) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    return (
      <React.Fragment key={idx}>
        <a
          href={cleanUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className={`underline underline-offset-2 break-all ${
            isMine
              ? 'text-indigo-100 hover:text-white'
              : 'text-indigo-600 dark:text-indigo-400 hover:text-indigo-700'
          }`}
        >
          {cleanUrl}
        </a>
        {trailing}
      </React.Fragment>
    );
  });
}

export interface ChatDeleteTarget {
  messageIds: string[];
  isMine: boolean;
  createdAt: string;
}

interface ChatMessageItemProps {
  msg: ChatMessage;
  albumMessages?: ChatMessage[];
  isMine: boolean;
  showTimeSeparator: boolean;
  timeSeparatorText?: string;
  showUnreadDivider?: boolean;
  unreadCountBanner?: number;
  isGroupedWithPrev?: boolean;
  showTail?: boolean;
  isHighlighted?: boolean;
  otherParticipantAvatar?: string | null;
  otherParticipantName?: string;
  onReply?: (msg: ChatMessage) => void;
  onOpenMedia?: (url: string, senderName?: string, timestamp?: string, messageId?: string) => void;
  onLikeToggle?: (messageId: string, isLiked: boolean) => void;
  onDelete?: (messageId: string) => void;
  onRequestDelete?: (target: ChatDeleteTarget) => void;
  onDeleteForMe?: (messageIds: string[]) => Promise<void> | void;
  onDeleteForEveryone?: (messageIds: string[]) => Promise<void> | void;
  onReact?: (messageId: string, emoji: string) => void;
  onScrollToMessage?: (messageId: string) => void;
}

export const ChatMessageItem: React.FC<ChatMessageItemProps> = React.memo(({
  msg,
  albumMessages,
  isMine,
  showTimeSeparator,
  timeSeparatorText,
  showUnreadDivider = false,
  unreadCountBanner = 0,
  isGroupedWithPrev = false,
  showTail = !isGroupedWithPrev,
  isHighlighted = false,
  otherParticipantAvatar,
  otherParticipantName = 'User',
  onReply,
  onOpenMedia,
  onDelete,
  onRequestDelete,
  onDeleteForMe,
  onDeleteForEveryone,
  onReact,
  onScrollToMessage,
}) => {
  const { user } = useAuth();
  const [isReactionMenuOpen, setIsReactionMenuOpen] = useState(false);
  const [isLocalDeleteOpen, setIsLocalDeleteOpen] = useState(false);
  const [, startTransition] = useTransition();

  const isAlbum = Array.isArray(albumMessages) && albumMessages.length >= 2;
  const activeAlbum = isAlbum ? albumMessages : [];
  const allBubbleMessageIds = isAlbum ? activeAlbum.map((m) => m.id) : [msg.id];
  const lastBubbleMsg = isAlbum ? activeAlbum[activeAlbum.length - 1] : msg;

  const handleReply = useCallback(() => {
    if (onReply && !msg.deleted_at) {
      onReply(msg);
    }
  }, [onReply, msg]);

  const { offsetX, touchHandlers } = useSwipeToReply({
    onReply: handleReply,
    disabled: !onReply || Boolean(msg.deleted_at),
  });

  const albumCaptions = isAlbum
    ? activeAlbum.map((m) => (m.text_content || '').trim()).filter(Boolean)
    : [];
  const displayCaption = isAlbum ? albumCaptions[0] || '' : msg.text_content;

  const handleCopy = useCallback(() => {
    if (displayCaption && !msg.deleted_at) {
      navigator.clipboard
        .writeText(displayCaption)
        .then(() => {
          useNotificationStore.getState().showToast({
            variant: 'success',
            title: 'Copied',
            message: 'Message copied to clipboard.',
          });
        })
        .catch(() => {
          useNotificationStore.getState().showToast({
            variant: 'error',
            title: 'Copy Failed',
            message: 'Could not copy message automatically.',
          });
        });
    }
  }, [displayCaption, msg.deleted_at]);

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastTapAtRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };
  }, []);

  const triggerReactionMenu = useCallback(() => {
    if (msg.deleted_at) return;
    triggerHaptic('light');
    startTransition(() => {
      setIsReactionMenuOpen(true);
    });
  }, [msg.deleted_at]);

  const handleLongPress = useCallback(
    (e: React.MouseEvent | React.TouchEvent) => {
      e.preventDefault();
      triggerReactionMenu();
    },
    [triggerReactionMenu]
  );

  const handleBubbleTapForQuickReact = useCallback(
    (e: React.MouseEvent) => {
      if (msg.deleted_at || !onReact) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, a, input, textarea, [role="slider"]')) {
        return;
      }
      const now = Date.now();
      if (now - lastTapAtRef.current < 280) {
        lastTapAtRef.current = 0;
        triggerHaptic('light');
        onReact(msg.id, '❤️');
      } else {
        lastTapAtRef.current = now;
      }
    },
    [msg.deleted_at, msg.id, onReact]
  );

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      touchHandlers.onTouchStart(e);
      if (msg.deleted_at) return;
      const touch = e.touches[0];
      touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };

      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = setTimeout(() => {
        triggerReactionMenu();
      }, 450);
    },
    [touchHandlers, msg.deleted_at, triggerReactionMenu]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      touchHandlers.onTouchMove(e);
      if (touchStartPosRef.current && longPressTimerRef.current) {
        const touch = e.touches[0];
        const dist = Math.hypot(
          touch.clientX - touchStartPosRef.current.x,
          touch.clientY - touchStartPosRef.current.y
        );
        if (dist > 10) {
          clearTimeout(longPressTimerRef.current);
          longPressTimerRef.current = null;
        }
      }
    },
    [touchHandlers]
  );

  const handleTouchEnd = useCallback(() => {
    touchHandlers.onTouchEnd();
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPosRef.current = null;
  }, [touchHandlers]);

  const handleTouchCancel = useCallback(() => {
    touchHandlers.onTouchCancel();
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPosRef.current = null;
  }, [touchHandlers]);

  const timeFormatted = formatMessageTime(lastBubbleMsg.created_at);
  const myReaction = msg.reactions?.find((r) => r.user_id === user?.id)?.emoji || null;

  const getFileExtension = (nameOrUrl?: string | null) => {
    if (!nameOrUrl) return 'FILE';
    const clean = nameOrUrl.split('?')[0];
    const ext = clean.split('.').pop();
    return ext ? ext.toUpperCase().slice(0, 4) : 'FILE';
  };

  const isDeleted = Boolean(msg.deleted_at);
  const shouldRenderTail = showTail && !isDeleted;
  const deleteWindowMs = Object.keys(chatApi).includes('DELETE_FOR_EVERYONE_WINDOW_MS')
    ? chatApi.DELETE_FOR_EVERYONE_WINDOW_MS
    : 60 * 60 * 60 * 1000;
  const canDeleteForEveryone = Boolean(
    isMine &&
      !isDeleted &&
      msg.created_at &&
      Date.now() - new Date(msg.created_at).getTime() <= deleteWindowMs
  );

  const handleTriggerDeleteFlow = () => {
    if (onRequestDelete) {
      onRequestDelete({
        messageIds: allBubbleMessageIds,
        isMine,
        createdAt: msg.created_at,
      });
    } else {
      setIsLocalDeleteOpen(true);
    }
  };

  const visibleAlbumTiles = activeAlbum.slice(0, 4);
  const remainingAlbumCount = Math.max(0, activeAlbum.length - 4);

  return (
    <div
      data-testid={`chat-message-${msg.id}`}
      data-grouped={isGroupedWithPrev ? 'true' : 'false'}
      data-highlighted={isHighlighted ? 'true' : 'false'}
      className="w-full flex flex-col select-none relative"
    >
      {/* Sticky Date Pill */}
      {showTimeSeparator && (
        <ChatDatePill dateString={msg.created_at || timeSeparatorText} />
      )}

      {/* Unread Messages Divider Banner */}
      {showUnreadDivider && (
        <div
          data-testid="chat-unread-divider"
          className="my-2 px-4 flex items-center justify-center"
        >
          <div className="px-4 py-1 rounded-full bg-indigo-50/95 dark:bg-indigo-950/75 border border-indigo-200/80 dark:border-indigo-800/80 text-[11px] font-bold tracking-wide text-indigo-700 dark:text-indigo-300 shadow-xs">
            {unreadCountBanner > 1
              ? `${unreadCountBanner} Unread Messages`
              : 'Unread Messages'}
          </div>
        </div>
      )}

      {/* Message Row with Swipe-to-Reply Translation */}
      <div
        className={`px-3 flex items-end gap-1.5 relative group ${
          isGroupedWithPrev ? 'py-0.5' : 'pt-1.5 pb-1'
        } ${isMine ? 'justify-end' : 'justify-start'}`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        onContextMenu={handleLongPress}
      >
        {/* Swipe-to-Reply Arrow Indicator */}
        {offsetX > 0 && (
          <div
            style={{
              transform: `translateX(${Math.min(offsetX - 40, 20)}px)`,
              opacity: Math.min(offsetX / 45, 1),
            }}
            className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center pointer-events-none shadow-md z-10"
          >
            <Reply size={16} strokeWidth={2.5} />
          </div>
        )}

        {/* Speech Bubble Container */}
        <div
          style={{ transform: `translateX(${offsetX}px)` }}
          className={`relative max-w-[84%] sm:max-w-[72%] transition-transform duration-75 ${
            isAlbum ? 'w-[min(280px,80vw)]' : ''
          }`}
        >
          {shouldRenderTail && <ChatBubbleTail isMine={isMine} />}

          {/* Speech Bubble Card */}
          <div
            onClick={handleBubbleTapForQuickReact}
            className={`px-3 pt-2 pb-1.5 rounded-[14px] shadow-[0_1px_2px_rgba(0,0,0,0.06)] select-text relative transition-all duration-300 ${
              isHighlighted
                ? 'ring-2 ring-indigo-400 dark:ring-indigo-300 ring-offset-2 ring-offset-slate-50 dark:ring-offset-slate-950 shadow-lg shadow-indigo-500/25'
                : ''
            } ${
              isDeleted
                ? 'bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 text-slate-400 italic'
                : isMine
                ? `bg-gradient-to-br from-indigo-600 to-indigo-700 text-white shadow-indigo-500/15 ${
                    shouldRenderTail ? 'rounded-tr-none' : ''
                  }`
                : `bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100 ${
                    shouldRenderTail ? 'rounded-tl-none' : ''
                  }`
            }`}
          >
            {isDeleted ? (
              <div className="flex items-center gap-1.5 text-[13px] py-0.5 pr-12">
                <Ban size={15} className="shrink-0 text-slate-400" />
                <span>This message was deleted</span>
              </div>
            ) : (
              <>
                {/* Embedded Quoted Reply Snippet */}
                {msg.reply_to && (
                  <QuotedMessagePreview
                    message={msg.reply_to}
                    variant="inlineBubble"
                    isMine={isMine}
                    onClick={() => onScrollToMessage?.(msg.reply_to!.id)}
                  />
                )}

                {/* Media: Grouped WhatsApp Photo Album Collage (2..10 images) */}
                {isAlbum ? (
                  <div
                    data-testid={`chat-album-grid-${msg.id}`}
                    data-album-count={activeAlbum.length}
                    className="grid grid-cols-2 gap-1 mb-1.5 -mx-0.5 -mt-0.5 rounded-xl overflow-hidden"
                  >
                    {visibleAlbumTiles.map((tile, idx) => {
                      const isThreeHero = activeAlbum.length === 3 && idx === 0;
                      const showMoreOverlay = remainingAlbumCount > 0 && idx === 3;
                      return (
                        <button
                          key={tile.id}
                          type="button"
                          data-testid={`chat-image-btn-${tile.id}`}
                          onClick={() =>
                            onOpenMedia?.(
                              tile.media_url!,
                              isMine ? 'You' : otherParticipantName,
                              timeFormatted,
                              tile.id
                            )
                          }
                          aria-label={`Open photo ${idx + 1} of ${activeAlbum.length}`}
                          className={`relative min-h-[44px] min-w-[44px] overflow-hidden bg-black/15 cursor-pointer hover:opacity-95 active:scale-[0.98] transition-all ${
                            isThreeHero
                              ? 'col-span-2 aspect-[16/10]'
                              : activeAlbum.length === 2
                              ? 'aspect-[4/5]'
                              : 'aspect-square'
                          }`}
                        >
                          <img
                            src={tile.media_url!}
                            alt={tile.text_content || `Shared photo ${idx + 1}`}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            decoding="async"
                          />
                          {showMoreOverlay && (
                            <div
                              data-testid="chat-album-more-overlay"
                              className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex items-center justify-center text-white text-xl font-extrabold tracking-tight"
                            >
                              +{remainingAlbumCount}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  /* Media: Single Image */
                  msg.media_url &&
                  msg.media_type === 'image' && (
                    <button
                      type="button"
                      data-testid={`chat-image-btn-${msg.id}`}
                      onClick={() =>
                        onOpenMedia?.(
                          msg.media_url!,
                          isMine ? 'You' : otherParticipantName,
                          timeFormatted,
                          msg.id
                        )
                      }
                      aria-label="Open photo in media viewer"
                      className="block w-full min-h-[44px] mb-1.5 rounded-xl overflow-hidden bg-black/10 -mx-0.5 -mt-0.5 cursor-pointer hover:opacity-95 active:scale-[0.99] transition-all text-left"
                    >
                      <img
                        src={msg.media_url}
                        alt={msg.text_content || 'Shared media'}
                        className="w-full h-auto object-cover max-h-72 rounded-xl"
                        loading="lazy"
                        decoding="async"
                      />
                    </button>
                  )
                )}

                {/* Media: Voice Note Player */}
                {!isAlbum && msg.media_url && msg.media_type === 'voice' && (
                  <VoiceNotePlayer
                    audioUrl={msg.media_url}
                    duration={msg.voice_duration}
                    senderAvatar={isMine ? user?.user_metadata?.avatar_url : otherParticipantAvatar}
                    senderName={isMine ? 'You' : otherParticipantName}
                    senderId={msg.sender_id}
                    isMine={isMine}
                  />
                )}

                {/* Media: Document / PDF Attachment */}
                {!isAlbum && msg.media_url && msg.media_type === 'file' && isSafeHttpUrl(msg.media_url) && (
                  <a
                    href={msg.media_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center gap-3 p-2.5 rounded-xl mb-1.5 min-h-[48px] transition-all select-none ${
                      isMine
                        ? 'bg-black/15 hover:bg-black/25 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200/80 text-slate-900 dark:text-slate-100 border border-slate-200/60 dark:border-slate-700/60'
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 font-bold text-[10px] tracking-wider uppercase shadow-xs ${
                        isMine ? 'bg-white text-indigo-700' : 'bg-indigo-600 text-white'
                      }`}
                    >
                      <div className="flex flex-col items-center">
                        <FileText size={16} strokeWidth={2.2} />
                        <span className="text-[9px] -mt-0.5 font-black">
                          {getFileExtension(msg.file_name || msg.media_url)}
                        </span>
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-[13px] font-semibold truncate block leading-tight">
                        {msg.file_name || 'Document'}
                      </span>
                      <span
                        className={`text-[11px] block mt-0.5 ${
                          isMine ? 'text-indigo-200' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {formatFileSize(msg.file_size) || 'Tap to view'}
                      </span>
                    </div>
                    <div
                      className={`p-1.5 rounded-full ${
                        isMine ? 'hover:bg-white/10' : 'hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Download size={16} className={isMine ? 'text-white' : 'text-slate-500'} />
                    </div>
                  </a>
                )}

                {/* Text Message Content / Photo Caption + Safe URL Linkification */}
                {displayCaption ? (
                  <div className="leading-[1.38] text-[14.5px] break-words whitespace-pre-wrap">
                    {renderTextWithSafeLinks(displayCaption, isMine)}
                    <span className="inline-block w-14 h-3" />
                  </div>
                ) : (
                  (isAlbum || msg.media_type === 'image') && (
                    <div className="h-3.5" aria-hidden="true" />
                  )
                )}
              </>
            )}

            {/* Micro-Timestamp and Delivery Ticks docked bottom-right */}
            <div className="absolute right-2 bottom-1 flex items-center gap-1 select-none pointer-events-none">
              <span
                className={`text-[10px] tracking-tight ${
                  isMine ? 'text-indigo-200' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {timeFormatted}
              </span>
              {isMine && !isDeleted && (
                <ChatReceiptTicks status={lastBubbleMsg.status} inOutgoingBubble={true} />
              )}
            </div>
          </div>

          {/* Docked Reactions Badge Pill */}
          {!isDeleted && msg.reactions && msg.reactions.length > 0 && (
            <motion.button
              type="button"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              aria-label="Open message reactions"
              className={`absolute -bottom-2 bg-white dark:bg-slate-800 rounded-full px-2 py-0.5 shadow-sm border border-slate-200/80 dark:border-slate-700 flex items-center gap-1 text-[12px] z-10 cursor-pointer ${
                isMine ? 'right-2' : 'left-2'
              }`}
              onClick={() => setIsReactionMenuOpen(true)}
            >
              {msg.reactions.slice(0, 3).map((r, i) => (
                <span key={i}>{r.emoji}</span>
              ))}
              {msg.reactions.length > 1 && (
                <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                  {msg.reactions.length}
                </span>
              )}
            </motion.button>
          )}
        </div>
      </div>

      {/* Long-Press Floating Reaction & Action Menu */}
      <FloatingReactionPill
        isOpen={isReactionMenuOpen}
        onClose={() => setIsReactionMenuOpen(false)}
        onReact={(emoji) => onReact?.(msg.id, emoji)}
        onReply={handleReply}
        onCopy={displayCaption ? handleCopy : undefined}
        onDelete={handleTriggerDeleteFlow}
        canDelete={!isDeleted}
        isMine={isMine}
        currentReaction={myReaction}
      />

      {/* Fallback Local Delete Dialog when rendered standalone */}
      {!onRequestDelete && (
        <ChatDeleteDialog
          isOpen={isLocalDeleteOpen}
          onClose={() => setIsLocalDeleteOpen(false)}
          isMine={isMine}
          canDeleteForEveryone={canDeleteForEveryone}
          itemCount={allBubbleMessageIds.length}
          onDeleteForMe={async () => {
            await onDeleteForMe?.(allBubbleMessageIds);
            setIsLocalDeleteOpen(false);
          }}
          onDeleteForEveryone={async () => {
            if (onDeleteForEveryone) {
              await onDeleteForEveryone(allBubbleMessageIds);
            } else {
              for (const id of allBubbleMessageIds) {
                await onDelete?.(id);
              }
            }
            setIsLocalDeleteOpen(false);
          }}
        />
      )}
    </div>
  );
});
