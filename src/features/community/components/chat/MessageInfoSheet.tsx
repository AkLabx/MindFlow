import React from 'react';
import { CheckCheck, Check, Clock, Timer, Forward, X } from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import { ChatMessage } from '../../api/chatApi';
import { formatMessageTime } from '../../utils/chatTheme';

interface MessageInfoSheetProps {
  message: ChatMessage | null;
  onClose: () => void;
}

function formatFullTimestamp(iso?: string | null): string {
  if (!iso) return 'Pending';
  try {
    const d = new Date(iso);
    return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${formatMessageTime(iso)}`;
  } catch {
    return '—';
  }
}

export const MessageInfoSheet: React.FC<MessageInfoSheetProps> = ({ message, onClose }) => {
  return (
    <NativeDialog
      isOpen={Boolean(message)}
      onClose={onClose}
      variant="bottom-sheet"
      ariaLabel="Message delivery info"
      dataTestId="message-info-dialog"
      panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] max-w-md mx-auto"
    >
      {message && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">Message Info</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close message info"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>

          <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-800/60 text-sm text-slate-800 dark:text-slate-200 line-clamp-3">
            {message.text_content ||
              (message.media_type === 'image'
                ? '📷 Photo'
                : message.media_type === 'voice'
                ? '🎤 Voice note'
                : message.file_name || 'Message')}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                <CheckCheck size={17} className={message.read_at ? 'text-sky-500' : 'text-slate-400'} />
                Read
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {formatFullTimestamp(message.read_at)}
              </span>
            </div>

            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                <CheckCheck size={17} className="text-slate-400" />
                Delivered
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {formatFullTimestamp(message.delivered_at || message.read_at)}
              </span>
            </div>

            <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                <Check size={17} className="text-slate-400" />
                Sent
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                {formatFullTimestamp(message.created_at)}
              </span>
            </div>

            {message.edited_at && (
              <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                  <Clock size={16} className="text-indigo-500" />
                  Edited
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatFullTimestamp(message.edited_at)}
                </span>
              </div>
            )}

            {(message.forward_count ?? 0) > 0 && (
              <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                  <Forward size={16} className="text-indigo-500" />
                  Forwards
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {(message.forward_count ?? 0) >= 5
                    ? `Forwarded many times (${message.forward_count})`
                    : `Forwarded (${message.forward_count})`}
                </span>
              </div>
            )}

            {message.expires_at && (
              <div className="flex items-center justify-between px-4 py-3 bg-white dark:bg-slate-900">
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200">
                  <Timer size={16} className="text-amber-500" />
                  Expires
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatFullTimestamp(message.expires_at)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </NativeDialog>
  );
};
