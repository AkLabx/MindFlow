import React from 'react';
import { Reply, Copy, Trash2 } from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import { triggerHaptic } from '../../../../lib/haptics';

interface FloatingReactionPillProps {
  isOpen: boolean;
  onClose: () => void;
  onReact: (emoji: string) => void;
  onReply?: () => void;
  onCopy?: () => void;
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
  onCopy,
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
      <div className="flex items-center justify-center gap-0.5 px-2 py-1.5 bg-white dark:bg-slate-900 rounded-full shadow-2xl border border-slate-200/80 dark:border-slate-800">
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
      <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 px-2.5 py-1.5 rounded-2xl shadow-xl border border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-200">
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
