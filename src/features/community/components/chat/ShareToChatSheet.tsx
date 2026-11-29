import React, { useState, useEffect } from 'react';
import { Send, FileText, Image as ImageIcon, Search, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import { useAuth } from '../../../auth/context/AuthContext';
import { fetchUserRooms, type ChatRoom } from '../../api/chatApi';
import { usePendingShareStore } from '../../services/shareBridgeService';
import { getCanonicalAvatarUrl } from '../../../../utils/avatar';
import { PresenceAvatar } from '../../../../components/ui/PresenceAvatar';

export const ShareToChatSheet: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { pendingShare, clearPendingShare, setPendingShare } = usePendingShareStore();
  const [query, setQuery] = useState('');
  const [rooms, setRooms] = useState<ChatRoom[]>([]);

  const isOpen = Boolean(user && pendingShare);

  useEffect(() => {
    if (!isOpen || !user?.id) return;
    let active = true;
    fetchUserRooms(user.id)
      .then((fetched) => {
        if (active && Array.isArray(fetched)) {
          setRooms(fetched);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, user?.id]);

  if (!isOpen || !pendingShare || !user) return null;

  const filtered = rooms.filter((r) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    const other = r.participants?.find((p) => p.user_id !== user.id);
    return (
      (other?.full_name || '').toLowerCase().includes(q) ||
      (other?.username || '').toLowerCase().includes(q.replace(/^@/, ''))
    );
  });

  const handleSelectRoom = (roomId: string) => {
    setPendingShare({ ...pendingShare, targetRoomId: roomId });
    navigate(`/messages/${roomId}`);
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={clearPendingShare}
      variant="bottom-sheet"
      ariaLabel="Share to MindFlow Chat"
      dataTestId="share-to-chat-sheet"
      panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 max-h-[82dvh] flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Send to MindFlow Chat
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {pendingShare.files.length > 0
              ? `${pendingShare.files.length} shared file${pendingShare.files.length > 1 ? 's' : ''} ready`
              : 'Shared text ready'}
          </p>
        </div>
        <button
          type="button"
          onClick={clearPendingShare}
          aria-label="Cancel external share"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
        >
          <X size={20} />
        </button>
      </div>

      {/* Preview Banner */}
      <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 overflow-x-auto">
        {pendingShare.files.slice(0, 4).map((f, i) => (
          <div
            key={`${f.name}-${i}`}
            className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5 shrink-0"
          >
            {f.type.startsWith('image/') ? (
              <ImageIcon size={14} className="text-indigo-500" />
            ) : (
              <FileText size={14} className="text-indigo-500" />
            )}
            <span className="max-w-[110px] truncate">{f.name}</span>
          </div>
        ))}
        {pendingShare.text && (
          <span className="text-xs text-slate-600 dark:text-slate-300 truncate max-w-[180px]">
            &ldquo;{pendingShare.text}&rdquo;
          </span>
        )}
      </div>

      <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2 px-3 py-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
          <Search size={15} className="text-slate-400 shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search conversation..."
            aria-label="Search recipient chat"
            className="flex-1 min-h-[38px] bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/60 pb-[max(1rem,env(safe-area-inset-bottom,0px))]">
        {filtered.map((room) => {
          const other = room.participants?.find((p) => p.user_id !== user.id);
          const name = room.type === 'direct' ? other?.full_name || 'User' : 'Group Chat';
          const avatar = getCanonicalAvatarUrl(other, null);
          return (
            <button
              key={room.id}
              type="button"
              data-testid={`share-target-room-${room.id}`}
              onClick={() => handleSelectRoom(room.id)}
              className="w-full min-h-[60px] px-4 py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 active:scale-[0.99] transition-all cursor-pointer"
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
              <span className="w-9 h-9 rounded-full bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <Send size={16} />
              </span>
            </button>
          );
        })}
      </div>
    </NativeDialog>
  );
};
