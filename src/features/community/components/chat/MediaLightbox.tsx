import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  X,
  Download,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import { useNotificationStore } from '../../../../stores/useNotificationStore';

export interface MediaLightboxItem {
  id?: string;
  url: string;
  senderName?: string;
  timestamp?: string;
  caption?: string | null;
  fileName?: string | null;
}

interface MediaLightboxProps {
  isOpen: boolean;
  onClose: () => void;
  items?: MediaLightboxItem[];
  initialIndex?: number;
  mediaUrl?: string | null;
  senderName?: string;
  timestamp?: string;
  caption?: string | null;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;

export const MediaLightbox: React.FC<MediaLightboxProps> = ({
  isOpen,
  onClose,
  items,
  initialIndex = 0,
  mediaUrl = null,
  senderName = 'Photo',
  timestamp,
  caption,
}) => {
  const resolvedItems = useMemo<MediaLightboxItem[]>(() => {
    if (Array.isArray(items) && items.length > 0) {
      return items.filter((item) => Boolean(item?.url));
    }
    if (mediaUrl) {
      return [{ url: mediaUrl, senderName, timestamp, caption }];
    }
    return [];
  }, [items, mediaUrl, senderName, timestamp, caption]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [scale, setScale] = useState(MIN_SCALE);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  // Gesture state refs
  const stageRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const gestureAxisRef = useRef<'none' | 'horizontal' | 'vertical' | 'pan' | 'pinch'>('none');
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const pinchStartRef = useRef<{ distance: number; scale: number } | null>(null);
  const lastTapRef = useRef<number>(0);
  const mouseDragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const resetZoomAndOffsets = useCallback(() => {
    setScale(MIN_SCALE);
    setPan({ x: 0, y: 0 });
    setDragOffset({ x: 0, y: 0 });
    gestureAxisRef.current = 'none';
  }, []);

  // Sync active index whenever lightbox opens or initialIndex changes
  useEffect(() => {
    if (!isOpen) return;
    const bounded =
      resolvedItems.length > 0
        ? Math.min(Math.max(0, initialIndex), resolvedItems.length - 1)
        : 0;
    setActiveIndex(bounded);
    resetZoomAndOffsets();
  }, [isOpen, initialIndex, resolvedItems.length, resetZoomAndOffsets]);

  // Clamp activeIndex if room media list shrinks while viewer is open
  const safeIndex =
    resolvedItems.length > 0
      ? Math.min(Math.max(0, activeIndex), resolvedItems.length - 1)
      : 0;
  const currentItem = resolvedItems[safeIndex] || null;
  const hasMultiple = resolvedItems.length > 1;

  const goToIndex = useCallback(
    (nextIdx: number) => {
      if (resolvedItems.length <= 1) return;
      const wrapped = (nextIdx + resolvedItems.length) % resolvedItems.length;
      setActiveIndex(wrapped);
      resetZoomAndOffsets();
    },
    [resolvedItems.length, resetZoomAndOffsets]
  );

  const goPrev = useCallback(() => {
    if (safeIndex > 0) {
      goToIndex(safeIndex - 1);
    }
  }, [safeIndex, goToIndex]);

  const goNext = useCallback(() => {
    if (safeIndex < resolvedItems.length - 1) {
      goToIndex(safeIndex + 1);
    }
  }, [safeIndex, resolvedItems.length, goToIndex]);

  const clampPan = useCallback(
    (nextX: number, nextY: number, currentScale: number) => {
      if (currentScale <= 1.05) return { x: 0, y: 0 };
      const rect = stageRef.current?.getBoundingClientRect();
      const maxX = rect ? (rect.width * (currentScale - 1)) / 2 : 300;
      const maxY = rect ? (rect.height * (currentScale - 1)) / 2 : 300;
      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    []
  );

  const applyScale = useCallback(
    (nextScale: number) => {
      const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(nextScale.toFixed(2))));
      setScale(clamped);
      if (clamped <= 1.05) {
        setPan({ x: 0, y: 0 });
      } else {
        setPan((prev) => clampPan(prev.x, prev.y, clamped));
      }
      setDragOffset({ x: 0, y: 0 });
    },
    [clampPan]
  );

  const toggleDoubleTapZoom = useCallback(() => {
    if (scale > 1.05) {
      applyScale(MIN_SCALE);
    } else {
      applyScale(DOUBLE_TAP_SCALE);
    }
  }, [scale, applyScale]);

  const handleDownload = async () => {
    if (!currentItem?.url) return;
    try {
      const response = await fetch(currentItem.url, { mode: 'cors' });
      const blob = await response.blob();
      const mimeExt = blob.type?.split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '');
      const urlClean = currentItem.url.split('?')[0];
      const urlExt = urlClean.includes('.') ? urlClean.split('.').pop()?.slice(0, 5) : '';
      const ext = mimeExt || urlExt || 'webp';
      const baseName =
        currentItem.fileName?.replace(/\.[^.]+$/, '') || `mindflow-media-${Date.now()}`;

      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `${baseName}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch {
      window.open(currentItem.url, '_blank', 'noopener,noreferrer');
      useNotificationStore.getState().showToast({
        title: 'Opened Media',
        message: 'Opened image in a new tab for saving.',
        variant: 'info',
      });
    }
  };

  // Touch handlers: Pinch-to-zoom, Drag-pan when zoomed, Left/Right swipe & Swipe-down close at 1x
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const distance = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      pinchStartRef.current = { distance, scale };
      gestureAxisRef.current = 'pinch';
      touchStartRef.current = null;
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        toggleDoubleTapZoom();
        return;
      }
      lastTapRef.current = now;

      touchStartRef.current = { x: t.clientX, y: t.clientY, time: now };
      if (scale > 1.05) {
        gestureAxisRef.current = 'pan';
        panStartRef.current = { x: t.clientX, y: t.clientY, panX: pan.x, panY: pan.y };
      } else {
        gestureAxisRef.current = 'none';
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const distance = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      if (pinchStartRef.current.distance > 0) {
        const nextScale =
          pinchStartRef.current.scale * (distance / pinchStartRef.current.distance);
        applyScale(nextScale);
      }
      return;
    }

    if (e.touches.length !== 1 || !touchStartRef.current) return;
    const t = e.touches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;

    if (scale > 1.05 && panStartRef.current) {
      setPan(clampPan(panStartRef.current.panX + dx, panStartRef.current.panY + dy, scale));
      return;
    }

    if (gestureAxisRef.current === 'none') {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        gestureAxisRef.current = 'horizontal';
      } else if (dy > 10 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        gestureAxisRef.current = 'vertical';
      }
    }

    if (gestureAxisRef.current === 'horizontal' && hasMultiple) {
      setDragOffset({ x: dx * 0.65, y: 0 });
    } else if (gestureAxisRef.current === 'vertical' && dy > 0) {
      setDragOffset({ x: 0, y: dy * 0.75 });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (gestureAxisRef.current === 'pinch') {
      pinchStartRef.current = null;
      gestureAxisRef.current = 'none';
      return;
    }

    if (!touchStartRef.current) {
      setDragOffset({ x: 0, y: 0 });
      return;
    }

    const changed = e.changedTouches?.[0];
    const endX = changed ? changed.clientX : touchStartRef.current.x;
    const endY = changed ? changed.clientY : touchStartRef.current.y;
    const dx = endX - touchStartRef.current.x;
    const dy = endY - touchStartRef.current.y;

    // Movement > 10px is a drag/swipe, not a tap — clear double-tap timer
    if (Math.hypot(dx, dy) > 10) {
      lastTapRef.current = 0;
    }

    if (scale <= 1.05) {
      if (gestureAxisRef.current === 'horizontal' && hasMultiple) {
        if (dx < -60 && safeIndex < resolvedItems.length - 1) {
          goNext();
        } else if (dx > 60 && safeIndex > 0) {
          goPrev();
        }
      } else if (gestureAxisRef.current === 'vertical' && dy > 90) {
        onClose();
      }
    }

    touchStartRef.current = null;
    panStartRef.current = null;
    gestureAxisRef.current = 'none';
    setDragOffset({ x: 0, y: 0 });
  };

  // Mouse pan when zoomed
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (scale <= 1.05) return;
    mouseDragRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!mouseDragRef.current || scale <= 1.05) return;
    const dx = e.clientX - mouseDragRef.current.x;
    const dy = e.clientY - mouseDragRef.current.y;
    setPan(clampPan(mouseDragRef.current.panX + dx, mouseDragRef.current.panY + dy, scale));
  };

  const handleMouseUp = () => {
    mouseDragRef.current = null;
  };

  // Keyboard support inside Top-Layer dialog
  const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDialogElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      applyScale(scale + 0.5);
    } else if (e.key === '-') {
      e.preventDefault();
      applyScale(scale - 0.5);
    } else if (e.key === '0') {
      e.preventDefault();
      applyScale(MIN_SCALE);
    }
  };

  const imageTransform = `translate3d(${pan.x + dragOffset.x}px, ${pan.y + dragOffset.y}px, 0) scale(${scale})`;

  return (
    <NativeDialog
      isOpen={isOpen && resolvedItems.length > 0}
      onClose={onClose}
      variant="fullscreen"
      ariaLabel="Media viewer"
      dataTestId="media-lightbox-dialog"
      onKeyDown={handleDialogKeyDown}
      className="bg-black text-white"
      panelClassName="h-[100dvh] w-full flex flex-col select-none bg-black text-white relative overflow-hidden"
    >
      {/* Top Header */}
      <div
        className="flex items-center justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-2.5 bg-gradient-to-b from-black/85 to-transparent text-white z-20 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/20 active:scale-95 transition-all cursor-pointer shrink-0"
            aria-label="Close media viewer"
          >
            <ArrowLeft size={22} />
          </button>
          <div className="min-w-0">
            <div className="font-semibold text-sm leading-tight truncate flex items-center gap-2">
              <span className="truncate">{currentItem?.senderName || senderName}</span>
              {hasMultiple && (
                <span
                  data-testid="media-lightbox-counter"
                  className="px-2 py-0.5 rounded-full bg-white/15 text-[11px] font-bold tabular-nums shrink-0"
                >
                  {safeIndex + 1} of {resolvedItems.length}
                </span>
              )}
            </div>
            {(currentItem?.timestamp || timestamp) && (
              <div className="text-xs text-white/70 leading-tight truncate">
                {currentItem?.timestamp || timestamp}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => applyScale(scale - 0.5)}
            disabled={scale <= MIN_SCALE}
            data-testid="media-lightbox-zoom-out"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/20 active:scale-95 transition-all disabled:opacity-35 cursor-pointer"
            aria-label="Zoom out"
          >
            <ZoomOut size={19} />
          </button>

          {scale > 1.05 && (
            <button
              type="button"
              onClick={() => applyScale(MIN_SCALE)}
              data-testid="media-lightbox-zoom-reset"
              className="min-w-[44px] min-h-[44px] px-2 flex items-center justify-center gap-1 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold tabular-nums active:scale-95 transition-all cursor-pointer"
              aria-label="Reset zoom"
            >
              <RotateCcw size={14} />
              <span>{scale.toFixed(1)}x</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => applyScale(scale + 0.5)}
            disabled={scale >= MAX_SCALE}
            data-testid="media-lightbox-zoom-in"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/20 active:scale-95 transition-all disabled:opacity-35 cursor-pointer"
            aria-label="Zoom in"
          >
            <ZoomIn size={19} />
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/20 active:scale-95 transition-all cursor-pointer"
            aria-label="Download image"
          >
            <Download size={20} />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] hidden sm:flex items-center justify-center rounded-full hover:bg-white/20 active:scale-95 transition-all cursor-pointer"
            aria-label="Close"
          >
            <X size={22} />
          </button>
        </div>
      </div>

      {/* Main Zoom / Pan / Swipe Stage */}
      <div
        ref={stageRef}
        data-testid="media-lightbox-stage"
        className="flex-1 min-h-0 relative flex items-center justify-center p-2 overflow-hidden touch-none"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onDoubleClick={toggleDoubleTapZoom}
      >
        {currentItem && (
          <img
            src={currentItem.url}
            alt={currentItem.caption || currentItem.fileName || 'Chat media'}
            data-testid="media-lightbox-image"
            data-zoom-scale={scale}
            draggable={false}
            style={{ transform: imageTransform }}
            className={`max-h-full max-w-full object-contain transition-transform duration-100 ease-out ${
              scale > 1.05 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
            }`}
          />
        )}

        {/* Prev / Next Gallery Arrows */}
        {hasMultiple && safeIndex > 0 && (
          <button
            type="button"
            data-testid="media-lightbox-prev"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="absolute left-2 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center active:scale-95 transition-all z-20 cursor-pointer"
            aria-label="Previous photo"
          >
            <ChevronLeft size={26} />
          </button>
        )}

        {hasMultiple && safeIndex < resolvedItems.length - 1 && (
          <button
            type="button"
            data-testid="media-lightbox-next"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-full bg-black/55 hover:bg-black/80 text-white flex items-center justify-center active:scale-95 transition-all z-20 cursor-pointer"
            aria-label="Next photo"
          >
            <ChevronRight size={26} />
          </button>
        )}
      </div>

      {/* Bottom Caption + Mini Thumbnail Strip */}
      {(currentItem?.caption || hasMultiple) && (
        <div
          className="px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] bg-gradient-to-t from-black via-black/90 to-transparent z-20 shrink-0 space-y-2"
          onClick={(e) => e.stopPropagation()}
        >
          {currentItem?.caption && (
            <p
              data-testid="media-lightbox-caption"
              className="text-center text-sm text-white/95 max-w-xl mx-auto px-3 py-1.5 rounded-2xl bg-black/50 backdrop-blur-xs leading-snug break-words"
            >
              {currentItem.caption}
            </p>
          )}

          {hasMultiple && (
            <div className="flex items-center justify-center gap-1.5 overflow-x-auto no-scrollbar py-1">
              {resolvedItems.map((item, idx) => {
                const isSelected = idx === safeIndex;
                return (
                  <button
                    type="button"
                    key={item.id || `${item.url}-${idx}`}
                    onClick={() => goToIndex(idx)}
                    data-testid={`media-lightbox-thumb-${idx}`}
                    className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-lg overflow-hidden border-2 shrink-0 transition-all active:scale-95 cursor-pointer ${
                      isSelected
                        ? 'border-indigo-400 scale-105 opacity-100'
                        : 'border-white/25 opacity-60 hover:opacity-90'
                    }`}
                    aria-label={`View photo ${idx + 1} of ${resolvedItems.length}`}
                  >
                    <img src={item.url} alt="" className="w-full h-full object-cover" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </NativeDialog>
  );
};
