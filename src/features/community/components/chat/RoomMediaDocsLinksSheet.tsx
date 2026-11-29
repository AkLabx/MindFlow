import React, { useState, useEffect } from 'react';
import { ArrowLeft, Image as ImageIcon, FileText, Link2, Share2, ExternalLink, Loader2 } from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import * as chatApi from '../../api/chatApi';
import type { ChatMessage } from '../../api/chatApi';
import { formatFileSize, formatMessageTime } from '../../utils/chatTheme';
import { shareChatMediaOut } from '../../services/shareBridgeService';
import { useNotification } from '../../../../hooks/useNotification';

const safeFetchRoomMediaDocsLinks = async (roomId: string) => {
  if (
    Object.keys(chatApi).includes('fetchRoomMediaDocsLinks') &&
    typeof chatApi.fetchRoomMediaDocsLinks === 'function'
  ) {
    return chatApi.fetchRoomMediaDocsLinks(roomId);
  }
  return { media: [], docs: [], links: [] };
};

interface RoomMediaDocsLinksSheetProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  roomTitle: string;
  onOpenImage: (msg: ChatMessage) => void;
  onJumpToMessage?: (messageId: string) => void;
}

export const RoomMediaDocsLinksSheet: React.FC<RoomMediaDocsLinksSheetProps> = ({
  isOpen,
  onClose,
  roomId,
  roomTitle,
  onOpenImage,
  onJumpToMessage,
}) => {
  const { showToast } = useNotification();
  const [activeTab, setActiveTab] = useState<'media' | 'docs' | 'links'>('media');
  const [isLoading, setIsLoading] = useState(false);
  const [data, setData] = useState<{
    media: ChatMessage[];
    docs: ChatMessage[];
    links: { messageId: string; url: string; text: string; created_at: string }[];
  }>({ media: [], docs: [], links: [] });

  useEffect(() => {
    if (!isOpen || !roomId) return;
    let mounted = true;
    setIsLoading(true);
    safeFetchRoomMediaDocsLinks(roomId)
      .then((res) => {
        if (mounted) setData(res);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [isOpen, roomId]);

  const handleShareDoc = async (docMsg: ChatMessage) => {
    const res = await shareChatMediaOut({
      url: docMsg.media_url,
      fileName: docMsg.file_name,
      title: docMsg.file_name || 'Shared study file',
      text: docMsg.text_content || undefined,
    });
    if (res === 'copied') {
      showToast({ title: 'Link Copied', message: 'Share link copied.', variant: 'info' });
    }
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="fullscreen"
      ariaLabel="Media, links, and docs"
      dataTestId="room-media-docs-links-dialog"
      className="bg-slate-50 dark:bg-[#020617] text-slate-900 dark:text-slate-100"
      panelClassName="h-[100dvh] w-full max-w-2xl mx-auto flex flex-col bg-slate-50 dark:bg-[#020617] overflow-hidden"
    >
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-2">
        <div className="flex items-center gap-2 min-h-[44px]">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close media gallery"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <ArrowLeft size={21} />
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold truncate">{roomTitle}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Media, links, and docs</p>
          </div>
        </div>

        {/* Tab Switcher */}
        <div role="tablist" className="grid grid-cols-3 gap-1 mt-2">
          {[
            { id: 'media', label: `Media (${data.media.length})`, icon: <ImageIcon size={15} /> },
            { id: 'docs', label: `Docs (${data.docs.length})`, icon: <FileText size={15} /> },
            { id: 'links', label: `Links (${data.links.length})`, icon: <Link2 size={15} /> },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`media-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id as any)}
                className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-3 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))]">
        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          </div>
        ) : activeTab === 'media' ? (
          data.media.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              No photos shared in this chat yet.
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
              {data.media.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenImage(m);
                  }}
                  style={
                    m.blur_preview
                      ? { backgroundImage: `url(${m.blur_preview})`, backgroundSize: 'cover' }
                      : undefined
                  }
                  className="aspect-square min-h-[88px] rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 active:scale-95 transition-transform cursor-pointer"
                >
                  <img
                    src={m.media_url || ''}
                    alt={m.text_content || 'Shared media'}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )
        ) : activeTab === 'docs' ? (
          data.docs.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              No documents or voice notes shared yet.
            </div>
          ) : (
            <div className="space-y-2">
              {data.docs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center gap-3 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
                >
                  <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <FileText size={20} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold truncate">
                      {doc.file_name || (doc.media_type === 'voice' ? 'Voice note' : 'Document')}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {formatFileSize(doc.file_size)} • {formatMessageTime(doc.created_at)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleShareDoc(doc)}
                    aria-label="Share document"
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
                  >
                    <Share2 size={18} />
                  </button>
                </div>
              ))}
            </div>
          )
        ) : data.links.length === 0 ? (
          <div className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
            No links shared in this conversation yet.
          </div>
        ) : (
          <div className="space-y-2">
            {data.links.map((item, idx) => (
              <div
                key={`${item.messageId}-${idx}`}
                className="flex items-center gap-3 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800"
              >
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 min-w-0"
                >
                  <div className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 truncate flex items-center gap-1.5">
                    <span className="truncate">{item.url}</span>
                    <ExternalLink size={13} className="shrink-0" />
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {item.text}
                  </div>
                </a>
                {onJumpToMessage && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onJumpToMessage(item.messageId);
                    }}
                    className="min-h-[44px] px-3 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 active:scale-95 cursor-pointer"
                  >
                    Show
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </NativeDialog>
  );
};
