import React, { useEffect, useState } from 'react';
import { ArrowLeft, Star, Loader2 } from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import * as chatApi from '../../api/chatApi';
import type { ChatMessage } from '../../api/chatApi';
import { formatMessageTime } from '../../utils/chatTheme';

const safeFetchStarredMessages = async (roomId?: string): Promise<ChatMessage[]> => {
  if (
    Object.keys(chatApi).includes('fetchStarredMessages') &&
    typeof chatApi.fetchStarredMessages === 'function'
  ) {
    return chatApi.fetchStarredMessages(roomId);
  }
  return [];
};

interface RoomStarredMessagesSheetProps {
  isOpen: boolean;
  onClose: () => void;
  roomId?: string;
  title?: string;
  onSelectMessage?: (msg: ChatMessage) => void;
}

export const RoomStarredMessagesSheet: React.FC<RoomStarredMessagesSheetProps> = ({
  isOpen,
  onClose,
  roomId,
  title = 'Starred Messages',
  onSelectMessage,
}) => {
  const [items, setItems] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    setIsLoading(true);
    safeFetchStarredMessages(roomId)
      .then((rows) => {
        if (mounted) setItems(rows);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [isOpen, roomId]);

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="bottom-sheet"
      ariaLabel={title}
      dataTestId="starred-messages-dialog"
      panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 max-h-[82dvh] flex flex-col overflow-hidden"
    >
      <div className="flex items-center gap-2 px-3 py-3 border-b border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close starred messages"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
        >
          <ArrowLeft size={20} />
        </button>
        <div className="flex items-center gap-2">
          <Star size={18} className="text-amber-500 fill-amber-500" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{title}</h2>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          </div>
        ) : items.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            Tap & hold any message and choose Star to save important formulas or notes here.
          </div>
        ) : (
          items.map((msg) => (
            <button
              key={msg.id}
              type="button"
              onClick={() => {
                onClose();
                onSelectMessage?.(msg);
              }}
              className="w-full min-h-[56px] p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-700/70 text-left flex items-start gap-3 active:scale-[0.99] transition-all cursor-pointer"
            >
              {msg.media_type === 'image' && msg.media_url && (
                <img
                  src={msg.media_url}
                  alt="Starred"
                  className="w-12 h-12 rounded-xl object-cover shrink-0"
                />
              )}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-slate-800 dark:text-slate-100 line-clamp-2">
                  {msg.text_content ||
                    (msg.media_type === 'image'
                      ? '📷 Photo'
                      : msg.media_type === 'voice'
                      ? '🎤 Voice note'
                      : msg.file_name || 'Message')}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1">
                  <Star size={11} className="text-amber-500 fill-amber-500" />
                  <span>{formatMessageTime(msg.created_at)}</span>
                </div>
              </div>
            </button>
          ))
        )}
      </div>
    </NativeDialog>
  );
};
