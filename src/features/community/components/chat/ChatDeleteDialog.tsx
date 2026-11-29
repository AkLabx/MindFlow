import React, { useId, useRef } from 'react';
import { Trash2, UserX, Users } from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';

interface ChatDeleteDialogProps {
  isOpen: boolean;
  onClose: () => void;
  isMine: boolean;
  canDeleteForEveryone: boolean;
  itemCount?: number;
  isDeleting?: boolean;
  onDeleteForMe: () => void;
  onDeleteForEveryone: () => void;
}

export const ChatDeleteDialog: React.FC<ChatDeleteDialogProps> = ({
  isOpen,
  onClose,
  isMine,
  canDeleteForEveryone,
  itemCount = 1,
  isDeleting = false,
  onDeleteForMe,
  onDeleteForEveryone,
}) => {
  const titleId = useId();
  const descId = useId();
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  const itemNoun = itemCount > 1 ? `${itemCount} messages` : 'this message';

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      role="alertdialog"
      dismissible={!isDeleting}
      ariaLabelledBy={titleId}
      ariaDescribedBy={descId}
      initialFocusRef={cancelBtnRef}
      dataTestId="chat-delete-dialog"
      className="max-w-sm"
      panelClassName="bg-white dark:bg-slate-900 rounded-3xl p-5 w-full shadow-2xl border border-slate-200/80 dark:border-slate-800"
    >
      <div className="flex items-start gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
          <Trash2 size={18} />
        </div>
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-bold text-slate-900 dark:text-white">
            Delete {itemCount > 1 ? `${itemCount} photos` : 'message'}?
          </h2>
          <p id={descId} className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            {canDeleteForEveryone
              ? `Choose whether to delete ${itemNoun} for everyone in this chat or only for yourself.`
              : isMine
              ? `Messages older than 60 hours can only be deleted for you.`
              : `Remove ${itemNoun} from your device view. The sender can still see it.`}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-2 mt-4">
        {canDeleteForEveryone && (
          <button
            type="button"
            disabled={isDeleting}
            data-testid="chat-delete-for-everyone-btn"
            onClick={onDeleteForEveryone}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
          >
            <Users size={16} /> Delete for everyone
          </button>
        )}

        <button
          type="button"
          disabled={isDeleting}
          data-testid="chat-delete-for-me-btn"
          onClick={onDeleteForMe}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-900/60 text-sm font-semibold flex items-center justify-center gap-2 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
        >
          <UserX size={16} /> Delete for me
        </button>

        <button
          ref={cancelBtnRef}
          type="button"
          disabled={isDeleting}
          data-testid="chat-delete-cancel-btn"
          onClick={onClose}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-semibold active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </NativeDialog>
  );
};
