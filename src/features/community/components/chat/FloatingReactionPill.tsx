import React from 'react';
import {
  Reply,
  Copy,
  Trash2,
  Pencil,
  Forward,
  Star,
  Info,
  CheckSquare,
} from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import { triggerHaptic } from '../../../../lib/haptics';

interface FloatingReactionPillProps {
  isOpen: boolean;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply?: () => void;
  onEdit?: () => void;
  canEdit?: boolean;
  onCopy?: () => void;
  onForward?: () => void;
  onStar?: () => void;
  isStarred?: boolean;
  onInfo?: () => void;
  onSelect?: () => void;
  onDelete?: () => void;
  canDelete?: boolean;
  isMine: boolean;
  currentReaction?: string | null;
}

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];

export const FloatingReactionPill: React.FC<FloatingReactionPillProps> = ({
  isOpen,
  onClose,
  onReact,
  onReply,
  onEdit,
  canEdit = false,
  onCopy,
  onForward,
  onStar,
  isStarred = false,
  onInfo,
  onSelect,
  onDelete,
  canDelete = true,
  currentReaction,
}) => {
  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="center"
      ariaLabel="Message reactions and quick actions"
      dataTestId="floating-reaction-pill-dialog"
      className="max-w-xs mx-auto"
      panelClassName="flex flex-col items-center gap-2.5 w-full p-2"
    >
      {/* Reaction Emoji Pill */}
      <div className="flex flex-wrap items-center justify-center gap-0.5 px-2 py-1.5 bg-white dark:bg-slate-900 rounded-full shadow-2xl border border-slate-200/80 dark:border-slate-800">
        {QUICK_EMOJIS.map((emoji) => {
          const isSelected = currentReaction === emoji;
          return (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onReact(emoji);
                onClose();
              }}
              className={`min-w-[44px] min-h-[44px] text-2xl flex items-center justify-center rounded-full hover:scale-115 active:scale-95 transition-transform cursor-pointer ${
                isSelected ? 'bg-indigo-500/20 scale-105' : ''
              }`}
              aria-label={`React with ${emoji}`}
            >
              {emoji}
            </button>
          );
        })}
      </div>

      {/* Quick Context Actions */}
      <div className="flex flex-wrap items-center justify-center gap-1 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-2xl shadow-xl border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200">
        {onReply && (
          <button
            type="button"
            onClick={() => {
              onReply();
              onClose();
            }}
            className="min-h-[44px] px-3 flex items-center gap-1.5 text-xs font-semibold rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <Reply size={16} /> Reply
          </button>
        )}

        {canEdit && onEdit && (
          <button
            type="button"
            data-testid="floating-reaction-edit-btn"
            onClick={() => {
              onEdit();
              onClose();
            }}
            className="min-h-[44px] px-3 flex items-center gap-1.5 text-xs font-semibold rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <Pencil size={15} /> Edit
          </button>
        )}

        {onCopy && (
          <button
            type="button"
            onClick={() => {
              onCopy();
              onClose();
            }}
            className="min-h-[44px] px-3 flex items-center gap-1.5 text-xs font-semibold rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <Copy size={16} /> Copy
          </button>
        )}

        {onForward && (
          <button
            type="button"
            data-testid="floating-reaction-forward-btn"
            onClick={() => {
              onForward();
              onClose();
            }}
            className="min-h-[44px] px-3 flex items-center gap-1.5 text-xs font-semibold rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <Forward size={16} /> Forward
          </button>
        )}

        {onStar && (
          <button
            type="button"
            data-testid="floating-reaction-star-btn"
            onClick={() => {
              onStar();
              onClose();
            }}
            className="min-h-[44px] px-3 flex items-center gap-1.5 text-xs font-semibold rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <Star size={16} className={isStarred ? 'text-amber-500 fill-amber-500' : ''} />{' '}
            {isStarred ? 'Unstar' : 'Star'}
          </button>
        )}

        {onInfo && (
          <button
            type="button"
            data-testid="floating-reaction-info-btn"
            onClick={() => {
              onInfo();
              onClose();
            }}
            className="min-h-[44px] px-3 flex items-center gap-1.5 text-xs font-semibold rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <Info size={16} /> Info
          </button>
        )}

        {onSelect && (
          <button
            type="button"
            data-testid="floating-reaction-select-btn"
            onClick={() => {
              onSelect();
              onClose();
            }}
            className="min-h-[44px] px-3 flex items-center gap-1.5 text-xs font-semibold rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <CheckSquare size={16} /> Select
          </button>
        )}

        {canDelete && onDelete && (
          <button
            type="button"
            data-testid="floating-reaction-delete-btn"
            onClick={() => {
              onClose();
              onDelete();
            }}
            className="min-h-[44px] px-3 flex items-center gap-1.5 text-xs font-semibold rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 active:scale-95 transition-all cursor-pointer"
          >
            <Trash2 size={16} /> Delete
          </button>
        )}
      </div>
    </NativeDialog>
  );
};
