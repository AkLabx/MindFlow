import React, { useState } from 'react';
import { Forward, Search, Check, X } from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import * as chatApi from '../../api/chatApi';
import type { ChatRoom } from '../../api/chatApi';
import { getCanonicalAvatarUrl } from '../../../../utils/avatar';
import { PresenceAvatar } from '../../../../components/ui/PresenceAvatar';

const MAX_FORWARD_ROOMS =
  Object.keys(chatApi).includes('MAX_FORWARD_ROOMS') && typeof chatApi.MAX_FORWARD_ROOMS === 'number'
    ? chatApi.MAX_FORWARD_ROOMS
    : 5;

interface ForwardToChatsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  rooms: ChatRoom[];
  currentUserId: string;
  itemCount: number;
  isSubmitting?: boolean;
  onConfirmForward: (targetRoomIds: string[]) => Promise<void> | void;
}

export const ForwardToChatsSheet: React.FC<ForwardToChatsSheetProps> = ({
  isOpen,
  onClose,
  rooms,
  currentUserId,
  itemCount,
  isSubmitting = false,
  onConfirmForward,
}) => {
  const [selectedRoomIds, setSelectedRoomIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');

  const handleClose = () => {
    setSelectedRoomIds([]);
    setQuery('');
    onClose();
  };

  const toggleRoom = (roomId: string) => {
    setSelectedRoomIds((prev) => {
      if (prev.includes(roomId)) {
        return prev.filter((id) => id !== roomId);
      }
      if (prev.length >= MAX_FORWARD_ROOMS) {
        return prev;
      }
      return [...prev, roomId];
    });
  };

  const filteredRooms = rooms.filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const other = r.participants?.find((p) => p.user_id !== currentUserId);
    const name = (other?.full_name || 'Chat').toLowerCase();
    const username = (other?.username || '').toLowerCase();
    return name.includes(q) || username.includes(q.replace(/^@/, ''));
  });

  const handleSubmit = async () => {
    if (selectedRoomIds.length === 0 || isSubmitting) return;
    await onConfirmForward(selectedRoomIds);
    setSelectedRoomIds([]);
    setQuery('');
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={handleClose}
      variant="bottom-sheet"
      ariaLabel="Forward messages to chats"
      dataTestId="forward-to-chats-dialog"
      panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 max-h-[82dvh] flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Forward {itemCount > 1 ? `${itemCount} messages` : 'message'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Select up to {MAX_FORWARD_ROOMS} chats ({selectedRoomIds.length}/{MAX_FORWARD_ROOMS})
          </p>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close forward sheet"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
        >
          <X size={20} />
        </button>
      </div>

      <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-2 px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
          <Search size={16} className="text-slate-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or @username..."
            aria-label="Search chats to forward"
            className="flex-1 min-h-[40px] bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60">
        {filteredRooms.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No matching conversations found
          </div>
        ) : (
          filteredRooms.map((room) => {
            const other = room.participants?.find((p) => p.user_id !== currentUserId);
            const name = room.type === 'direct' ? other?.full_name || 'User' : 'Group Chat';
            const avatar = getCanonicalAvatarUrl(other, null);
            const isSelected = selectedRoomIds.includes(room.id);
            const isDisabled = !isSelected && selectedRoomIds.length >= MAX_FORWARD_ROOMS;

            return (
              <button
                key={room.id}
                type="button"
                disabled={isDisabled}
                data-testid={`forward-room-option-${room.id}`}
                onClick={() => toggleRoom(room.id)}
                className={`w-full min-h-[60px] px-4 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-indigo-50/70 dark:bg-indigo-950/40'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                } ${isDisabled ? 'opacity-50 cursor-not-allowed' : 'active:scale-[0.99]'}`}
              >
                <div className="w-10 h-10 rounded-full overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0">
                  <PresenceAvatar
                    userId={other?.user_id || ''}
                    avatarUrl={avatar}
                    altText={name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {name}
                  </div>
                  {other?.username && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      @{other.username}
                    </div>
                  )}
                </div>
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center border transition-all shrink-0 ${
                    isSelected
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'border-slate-300 dark:border-slate-600'
                  }`}
                >
                  {isSelected && <Check size={14} strokeWidth={3} />}
                </span>
              </button>
            );
          })
        )}
      </div>

      <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
        <button
          type="button"
          data-testid="forward-confirm-btn"
          disabled={selectedRoomIds.length === 0 || isSubmitting}
          onClick={handleSubmit}
          className="w-full min-h-[48px] rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md active:scale-95 transition-all disabled:opacity-45 cursor-pointer"
        >
          <Forward size={18} />
          <span>
            {isSubmitting
              ? 'Forwarding...'
              : selectedRoomIds.length > 0
              ? `Forward to ${selectedRoomIds.length} chat${selectedRoomIds.length > 1 ? 's' : ''}`
              : 'Select chats'}
          </span>
        </button>
      </div>
    </NativeDialog>
  );
};
