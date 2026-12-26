import React, { useState, useCallback, useTransition, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { copyTextToClipboard } from '@/utils/clipboard';
import {
  FileText,
  Reply,
  Ban,
  Download,
  Forward,
  Star,
  Timer,
  RotateCw,
  Check,
} from 'lucide-react';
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
const LONG_MESSAGE_THRESHOLD = 700;

interface ExpandableMessageTextProps {
  text: string;
  isMine: boolean;
  forceExpand?: boolean;
  searchQuery?: string;
}

const ExpandableMessageText: React.FC<ExpandableMessageTextProps> = ({
  text,
  isMine,
  forceExpand = false,
  searchQuery = '',
}) => {
  const isLong = text.length > LONG_MESSAGE_THRESHOLD;
  const [isExpanded, setIsExpanded] = useState(false);
  const hiddenTailRef = useRef<HTMLSpanElement>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const tailHasMatch =
    isLong && normalizedQuery.length > 0 && text.slice(LONG_MESSAGE_THRESHOLD).toLowerCase().includes(normalizedQuery);
  const effectiveExpanded = isExpanded || forceExpand || tailHasMatch;

  useEffect(() => {
    const el = hiddenTailRef.current;
    if (!el || !isLong) return;
    if (effectiveExpanded) {
      el.removeAttribute('hidden');
    } else {
      el.setAttribute('hidden', 'until-found');
    }
  }, [isLong, effectiveExpanded]);

  useEffect(() => {
    const el = hiddenTailRef.current;
    if (!el || !isLong) return;
    const handleBeforeMatch = () => {
      setIsExpanded(true);
    };
    el.addEventListener('beforematch', handleBeforeMatch);
    return () => {
      el.removeEventListener('beforematch', handleBeforeMatch);
    };
  }, [isLong]);

  if (!isLong) {
    return (
      <>
        {renderTextWithSafeLinks(text, isMine)}
        <span className="inline-block w-16 h-3" />
      </>
    );
  }

  const headText = text.slice(0, LONG_MESSAGE_THRESHOLD);
  const tailText = text.slice(LONG_MESSAGE_THRESHOLD);

  return (
    <>
      {renderTextWithSafeLinks(headText, isMine)}
      {!effectiveExpanded && <span>… </span>}
      <span ref={hiddenTailRef} data-testid="chat-message-hidden-tail">
        {renderTextWithSafeLinks(tailText, isMine)}
      </span>
      <button
        type="button"
        data-testid="chat-message-read-more-btn"
        aria-expanded={effectiveExpanded}
        onClick={(e) => {
          e.stopPropagation();
          setIsExpanded((prev) => !prev);
        }}
        className={`mt-1 min-h-[44px] inline-flex items-center font-bold text-xs underline underline-offset-2 cursor-pointer ${
          isMine ? 'text-indigo-100 hover:text-white' : 'text-indigo-600 dark:text-indigo-400'
        }`}
      >
        {effectiveExpanded ? 'Show less' : 'Read more'}
      </button>
      <span className="inline-block w-16 h-3" />
    </>
  );
};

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

  // WhatsApp-parity extended interactions (optional)
  isSelectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (messageIds: string[]) => void;
  onEdit?: (msg: ChatMessage) => void;
  onForward?: (messageIds: string[]) => void;
  onStarToggle?: (messageId: string) => void;
  onShowInfo?: (msg: ChatMessage) => void;
  onRetryOutbox?: (msg: ChatMessage) => void;
  searchQuery?: string;
  isActiveSearchMatch?: boolean;
  hideReadTicks?: boolean;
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
  isSelectionMode = false,
  isSelected = false,
  onToggleSelect,
  onEdit,
  onForward,
  onStarToggle,
  onShowInfo,
  onRetryOutbox,
  searchQuery = '',
  isActiveSearchMatch = false,
  hideReadTicks = false,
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
    disabled: isSelectionMode || !onReply || Boolean(msg.deleted_at),
  });

  const albumCaptions = isAlbum
    ? activeAlbum.map((m) => (m.text_content || '').trim()).filter(Boolean)
    : [];
  const displayCaption = isAlbum ? albumCaptions[0] || '' : msg.text_content;

  const handleCopy = useCallback(() => {
    if (displayCaption && !msg.deleted_at) {
      void copyTextToClipboard(displayCaption).then((copied) => {
        if (copied) {
          useNotificationStore.getState().showToast({
            variant: 'success',
            title: 'Copied',
            message: 'Message copied to clipboard.',
          });
        } else {
          useNotificationStore.getState().showToast({
            variant: 'error',
            title: 'Copy Failed',
            message: 'Could not copy message automatically.',
          });
        }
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
      if (isSelectionMode && onToggleSelect) {
        e.stopPropagation();
        onToggleSelect(allBubbleMessageIds);
        return;
      }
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
    [isSelectionMode, onToggleSelect, allBubbleMessageIds, msg.deleted_at, msg.id, onReact]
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
  const editWindowMs = Object.keys(chatApi).includes('EDIT_MESSAGE_WINDOW_MS')
    ? chatApi.EDIT_MESSAGE_WINDOW_MS
    : 15 * 60 * 1000;
  const canEdit = Boolean(
    isMine &&
      !isDeleted &&
      !isAlbum &&
      msg.media_type !== 'voice' &&
      Boolean(msg.text_content?.trim()) &&
      msg.created_at &&
      Date.now() - new Date(msg.created_at).getTime() <= editWindowMs
  );
  const effectiveStatus =
    hideReadTicks && lastBubbleMsg.status === 'read' ? 'delivered' : lastBubbleMsg.status;
  const forwardLabel =
    (msg.forward_count || 0) >= 5
      ? 'Forwarded many times'
      : (msg.forward_count || 0) >= 1
      ? 'Forwarded'
      : null;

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

      {/* Message Row with Swipe-to-Reply Translation & Multi-Select Toggle */}
      <div
        onClick={() => {
          if (isSelectionMode && !isDeleted && onToggleSelect) {
            onToggleSelect(allBubbleMessageIds);
          }
        }}
        className={`px-3 flex items-end gap-1.5 relative group transition-colors ${
          isGroupedWithPrev ? 'py-0.5' : 'pt-1.5 pb-1'
        } ${isMine ? 'justify-end' : 'justify-start'} ${
          isSelected ? 'bg-indigo-500/12 dark:bg-indigo-400/15' : ''
        }`}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchCancel}
        onContextMenu={handleLongPress}
      >
        {isSelectionMode && !isDeleted && (
          <button
            type="button"
            data-testid={`chat-select-checkbox-${msg.id}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect?.(allBubbleMessageIds);
            }}
            aria-label={isSelected ? 'Deselect message' : 'Select message'}
            aria-pressed={isSelected}
            className="min-w-[44px] min-h-[44px] -ml-1 flex items-center justify-center shrink-0 self-center cursor-pointer"
          >
            <span
              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                isSelected
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
              }`}
            >
              {isSelected && <Check size={12} strokeWidth={3} />}
            </span>
          </button>
        )}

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

        {/* Failed Outbox Retry Action */}
        {isMine && lastBubbleMsg.status === 'error' && onRetryOutbox && (
          <button
            type="button"
            data-testid={`chat-retry-btn-${lastBubbleMsg.id}`}
            onClick={(e) => {
              e.stopPropagation();
              onRetryOutbox(lastBubbleMsg);
            }}
            aria-label="Retry sending message"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95 transition-all shrink-0 self-center cursor-pointer"
          >
            <RotateCw size={18} />
          </button>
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
              isHighlighted || isActiveSearchMatch
                ? 'ring-2 ring-amber-400 dark:ring-amber-300 ring-offset-2 ring-offset-slate-50 dark:ring-offset-slate-950 shadow-lg shadow-amber-500/20'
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
                {forwardLabel && (
                  <div
                    data-testid="chat-forwarded-badge"
                    className={`flex items-center gap-1 text-[11px] italic font-medium mb-1 ${
                      isMine ? 'text-indigo-200' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <Forward size={11} />
                    <span>{forwardLabel}</span>
                  </div>
                )}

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
                            isSelectionMode && onToggleSelect
                              ? onToggleSelect(allBubbleMessageIds)
                              : onOpenMedia?.(
                                  tile.media_url!,
                                  isMine ? 'You' : otherParticipantName,
                                  timeFormatted,
                                  tile.id
                                )
                          }
                          aria-label={`Open photo ${idx + 1} of ${activeAlbum.length}`}
                          style={
                            tile.blur_preview
                              ? {
                                  backgroundImage: `url("${tile.blur_preview}")`,
                                  backgroundSize: 'cover',
                                  backgroundPosition: 'center',
                                }
                              : undefined
                          }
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
                        isSelectionMode && onToggleSelect
                          ? onToggleSelect(allBubbleMessageIds)
                          : onOpenMedia?.(
                              msg.media_url!,
                              isMine ? 'You' : otherParticipantName,
                              timeFormatted,
                              msg.id
                            )
                      }
                      aria-label="Open photo in media viewer"
                      style={
                        msg.blur_preview
                          ? {
                              backgroundImage: `url("${msg.blur_preview}")`,
                              backgroundSize: 'cover',
                              backgroundPosition: 'center',
                            }
                          : undefined
                      }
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
                    rawAudioUrl={msg.raw_media_url || undefined}
                    duration={msg.voice_duration}
                    peaks={msg.waveform_peaks}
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

                {/* Text Message Content / Photo Caption + Safe URL Linkification + hidden="until-found" Read More */}
                {displayCaption ? (
                  <div className="leading-[1.38] text-[14.5px] break-words whitespace-pre-wrap">
                    <ExpandableMessageText
                      text={displayCaption}
                      isMine={isMine}
                      forceExpand={isActiveSearchMatch}
                      searchQuery={searchQuery}
                    />
                  </div>
                ) : (
                  (isAlbum || msg.media_type === 'image') && (
                    <div className="h-3.5" aria-hidden="true" />
                  )
                )}
              </>
            )}

            {/* Micro-Timestamp, Edited, Star, Disappearing & Delivery Ticks docked bottom-right */}
            <div className="absolute right-2 bottom-1 flex items-center gap-1 select-none pointer-events-none">
              {msg.expires_at && !isDeleted && (
                <Timer
                  size={10}
                  aria-label="Disappearing message"
                  className={isMine ? 'text-indigo-200' : 'text-slate-400 dark:text-slate-500'}
                />
              )}
              {msg.starred_by_me && !isDeleted && (
                <Star
                  size={10}
                  aria-label="Starred message"
                  className="fill-amber-400 text-amber-400"
                />
              )}
              {msg.edited_at && !isDeleted && (
                <span
                  data-testid="chat-edited-stamp"
                  className={`text-[10px] italic ${
                    isMine ? 'text-indigo-200' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  edited
                </span>
              )}
              <span
                className={`text-[10px] tracking-tight ${
                  isMine ? 'text-indigo-200' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {timeFormatted}
              </span>
              {isMine && !isDeleted && (
                <ChatReceiptTicks status={effectiveStatus} inOutgoingBubble={true} />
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
        canEdit={canEdit}
        onEdit={canEdit && onEdit ? () => onEdit(msg) : undefined}
        onCopy={displayCaption ? handleCopy : undefined}
        onForward={onForward ? () => onForward(allBubbleMessageIds) : undefined}
        onStar={onStarToggle ? () => onStarToggle(msg.id) : undefined}
        isStarred={Boolean(msg.starred_by_me)}
        onInfo={onShowInfo ? () => onShowInfo(msg) : undefined}
        onSelect={onToggleSelect ? () => onToggleSelect(allBubbleMessageIds) : undefined}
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
