import React from 'react';
import { X, Trash2, Plus, Send, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import { formatFileSize } from '../../utils/chatTheme';

export interface StagedPhotoItem {
  id: string;
  originalFile: File;
  uploadBlob: Blob;
  previewUrl: string;
  blurPreview?: string | null;
  fileName: string;
  size: number;
  caption: string;
}

interface MultiPhotoComposerSheetProps {
  isOpen: boolean;
  items: StagedPhotoItem[];
  activeIndex: number;
  onChangeActiveIndex: (index: number) => void;
  onUpdateCaption: (id: string, caption: string) => void;
  onRemoveItem: (id: string) => void;
  onAddMore: () => void;
  onClose: () => void;
  onSend: () => Promise<void> | void;
  isSending: boolean;
  uploadProgress?: { completed: number; total: number } | null;
  maxPhotos?: number;
}

/**
 * Full-screen WhatsApp-style pre-send multi-photo preview and caption composer.
 * Built on NativeDialog so Android hardware back cleanly dismisses the composer.
 */
export const MultiPhotoComposerSheet: React.FC<MultiPhotoComposerSheetProps> = ({
  isOpen,
  items,
  activeIndex,
  onChangeActiveIndex,
  onUpdateCaption,
  onRemoveItem,
  onAddMore,
  onClose,
  onSend,
  isSending,
  uploadProgress,
  maxPhotos = 10,
}) => {
  const safeIndex = items.length > 0 ? Math.min(Math.max(0, activeIndex), items.length - 1) : 0;
  const activeItem = items[safeIndex] || null;
  const progressPercent =
    uploadProgress && uploadProgress.total > 0
      ? Math.round((uploadProgress.completed / uploadProgress.total) * 100)
      : 0;

  return (
    <NativeDialog
      isOpen={isOpen && items.length > 0}
      onClose={onClose}
      variant="fullscreen"
      dismissible={!isSending}
      ariaLabel="Photo preview and caption composer"
      dataTestId="multi-photo-composer-dialog"
      className="bg-black text-white"
      panelClassName="h-[100dvh] w-full flex flex-col bg-black text-white select-none overflow-hidden"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-2 bg-gradient-to-b from-black/90 to-transparent z-10 shrink-0">
        <button
          type="button"
          onClick={onClose}
          disabled={isSending}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-white hover:bg-white/15 active:scale-95 transition-all disabled:opacity-40 cursor-pointer"
          aria-label="Discard selected photos"
        >
          <X size={22} />
        </button>

        <div className="flex flex-col items-center">
          <span
            data-testid="multi-photo-counter"
            className="text-sm font-bold tracking-tight text-white"
          >
            {items.length > 1 ? `${safeIndex + 1} of ${items.length}` : 'Preview Photo'}
          </span>
          {activeItem && (
            <span className="text-[11px] text-white/70 truncate max-w-[180px]">
              {activeItem.fileName}
              {activeItem.size > 0 ? ` • ${formatFileSize(activeItem.size)}` : ''}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => activeItem && onRemoveItem(activeItem.id)}
          disabled={isSending || !activeItem}
          data-testid="multi-photo-remove-btn"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-rose-400 hover:bg-rose-500/20 active:scale-95 transition-all disabled:opacity-40 cursor-pointer"
          aria-label="Remove current photo"
        >
          <Trash2 size={20} />
        </button>
      </div>

      {/* Upload Progress Banner */}
      {isSending && uploadProgress && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPercent}
          className="px-4 pb-2 shrink-0"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-indigo-300 mb-1">
            <span className="inline-flex items-center gap-1.5">
              <Loader2 size={14} className="animate-spin" />
              Sending {uploadProgress.completed} of {uploadProgress.total}...
            </span>
            <span className="tabular-nums">{progressPercent}%</span>
          </div>
          <div className="w-full h-1.5 bg-white/15 rounded-full overflow-hidden">
            <div
              className="h-full bg-indigo-500 transition-all duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      )}

      {/* Main Active Photo Preview */}
      <div className="flex-1 min-h-0 relative flex items-center justify-center p-3 overflow-hidden">
        {activeItem && (
          <img
            src={activeItem.previewUrl}
            alt={activeItem.fileName || `Selected photo ${safeIndex + 1}`}
            className="max-h-full max-w-full object-contain rounded-xl shadow-2xl"
          />
        )}

        {items.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => onChangeActiveIndex((safeIndex - 1 + items.length) % items.length)}
              disabled={isSending}
              className="absolute left-2 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-black/50 text-white hover:bg-black/75 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
              aria-label="Previous selected photo"
            >
              <ChevronLeft size={24} />
            </button>
            <button
              type="button"
              onClick={() => onChangeActiveIndex((safeIndex + 1) % items.length)}
              disabled={isSending}
              className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-black/50 text-white hover:bg-black/75 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
              aria-label="Next selected photo"
            >
              <ChevronRight size={24} />
            </button>
          </>
        )}
      </div>

      {/* Bottom Thumbnail Strip + Caption Bar */}
      <div className="px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] bg-gradient-to-t from-black via-black/95 to-transparent space-y-2.5 shrink-0">
        {/* Mini Thumbnails + Add More */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
          {items.map((item, idx) => {
            const isSelected = idx === safeIndex;
            return (
              <button
                type="button"
                key={item.id}
                onClick={() => onChangeActiveIndex(idx)}
                disabled={isSending}
                className={`relative w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl overflow-hidden border-2 shrink-0 transition-all active:scale-95 cursor-pointer ${
                  isSelected
                    ? 'border-indigo-400 ring-2 ring-indigo-500/40 scale-105'
                    : 'border-white/25 opacity-70 hover:opacity-100'
                }`}
                aria-label={`Preview photo ${idx + 1}`}
              >
                <img
                  src={item.previewUrl}
                  alt=""
                  className="w-full h-full object-cover"
                />
              </button>
            );
          })}

          {items.length < maxPhotos && (
            <button
              type="button"
              onClick={onAddMore}
              disabled={isSending}
              data-testid="multi-photo-add-more-btn"
              className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-xl border border-dashed border-white/40 bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 active:scale-95 transition-all disabled:opacity-40 cursor-pointer"
              aria-label="Add more photos"
              title={`Add photos (${items.length}/${maxPhotos})`}
            >
              <Plus size={20} />
            </button>
          )}
        </div>

        {/* Caption + Send Capsule */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={activeItem?.caption || ''}
            onChange={(e) => activeItem && onUpdateCaption(activeItem.id, e.target.value)}
            disabled={isSending || !activeItem}
            placeholder="Add a caption..."
            maxLength={1000}
            data-testid="multi-photo-caption-input"
            aria-label="Photo caption"
            className="flex-1 min-h-[46px] px-4 rounded-full bg-white/12 border border-white/20 text-sm text-white placeholder:text-white/55 focus:border-indigo-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onSend()}
            disabled={isSending || items.length === 0}
            data-testid="multi-photo-send-btn"
            aria-label={`Send ${items.length} ${items.length === 1 ? 'photo' : 'photos'}`}
            className="relative min-w-[48px] min-h-[48px] px-4 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-bold flex items-center justify-center gap-1.5 shadow-lg shadow-indigo-500/30 active:scale-95 transition-all disabled:opacity-50 shrink-0 cursor-pointer"
          >
            {isSending ? (
              <Loader2 size={18} className="animate-spin" />
            ) : (
              <>
                <Send size={18} />
                {items.length > 1 && <span className="text-xs tabular-nums">{items.length}</span>}
              </>
            )}
          </button>
        </div>
      </div>
    </NativeDialog>
  );
};
