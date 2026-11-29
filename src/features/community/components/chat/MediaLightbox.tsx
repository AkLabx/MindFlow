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
  MoreVertical,
  Share2,
  MessageSquare,
} from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import { useNotificationStore } from '../../../../stores/useNotificationStore';
import { shareChatMediaOut } from '../../services/shareBridgeService';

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
  onShowInChat?: (messageId: string) => void;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const SLIDE_ANIM_MS = 240;

export const MediaLightbox: React.FC<MediaLightboxProps> = ({
  isOpen,
  onClose,
  items,
  initialIndex = 0,
  mediaUrl = null,
  senderName = 'Photo',
  timestamp,
  caption,
  onShowInChat,
}) => {
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isSharingMedia, setIsSharingMedia] = useState(false);
  const moreMenuContainerRef = useRef<HTMLDivElement>(null);
  const moreFocusgroupRef = useRef<HTMLDivElement>(null);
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

  // 3-panel carousel directional animation state
  // trackOffsetPct: +100% -> 0% on 'next' (enters from right); -100% -> 0% on 'prev' (enters from left)
  const [trackOffsetPct, setTrackOffsetPct] = useState(0);
  const [isSlideAnimating, setIsSlideAnimating] = useState(false);
  const [lastSlideDirection, setLastSlideDirection] = useState<'none' | 'next' | 'prev'>('none');

  // Gesture state refs
  const stageRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const gestureAxisRef = useRef<'none' | 'horizontal' | 'vertical' | 'pan' | 'pinch'>('none');
  const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const pinchStartRef = useRef<{ distance: number; scale: number } | null>(null);
  const lastTapRef = useRef<number>(0);
  const mouseDragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const animRafRef = useRef<number | null>(null);
  const animEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSlideAnimationTimers = useCallback(() => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
    if (animEndTimerRef.current !== null) {
      clearTimeout(animEndTimerRef.current);
      animEndTimerRef.current = null;
    }
  }, []);

  const resetZoomAndOffsets = useCallback(() => {
    setScale(MIN_SCALE);
    setPan({ x: 0, y: 0 });
    setDragOffset({ x: 0, y: 0 });
    gestureAxisRef.current = 'none';
  }, []);

  // Sync active index whenever lightbox opens or initialIndex changes
  useEffect(() => {
    if (!isOpen) return;
    clearSlideAnimationTimers();
    const bounded =
      resolvedItems.length > 0
        ? Math.min(Math.max(0, initialIndex), resolvedItems.length - 1)
        : 0;
    setActiveIndex(bounded);
    setTrackOffsetPct(0);
    setIsSlideAnimating(false);
    setLastSlideDirection('none');
    resetZoomAndOffsets();
  }, [isOpen, initialIndex, resolvedItems.length, resetZoomAndOffsets, clearSlideAnimationTimers]);

  useEffect(() => {
    return () => {
      clearSlideAnimationTimers();
    };
  }, [clearSlideAnimationTimers]);

  const safeIndex =
    resolvedItems.length > 0
      ? Math.min(Math.max(0, activeIndex), resolvedItems.length - 1)
      : 0;
  const prevItem = safeIndex > 0 ? resolvedItems[safeIndex - 1] : null;
  const currentItem = resolvedItems[safeIndex] || null;
  const nextItem = safeIndex < resolvedItems.length - 1 ? resolvedItems[safeIndex + 1] : null;
  const hasMultiple = resolvedItems.length > 1;

  // Eagerly prefetch neighbor images (±1) with async decoding for instant swipe feel
  useEffect(() => {
    if (!isOpen || typeof Image === 'undefined') return;
    const neighbors = [prevItem?.url, nextItem?.url].filter(Boolean) as string[];
    neighbors.forEach((src) => {
      try {
        const preloader = new Image();
        preloader.decoding = 'async';
        preloader.src = src;
      } catch {
        // Ignore in restricted environments
      }
    });
  }, [isOpen, prevItem?.url, nextItem?.url]);

  const startDirectionalSlide = useCallback(
    (direction: 'next' | 'prev', residualDragX = 0) => {
      clearSlideAnimationTimers();
      setLastSlideDirection(direction);
      setIsSlideAnimating(false);
      // Frame 0: position track at +100% (next) or -100% (prev) + residual finger offset, 0ms transition
      setTrackOffsetPct(direction === 'next' ? 100 : -100);
      setDragOffset({ x: residualDragX, y: 0 });

      const reduced =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (reduced || typeof requestAnimationFrame !== 'function') {
        setTrackOffsetPct(0);
        setDragOffset({ x: 0, y: 0 });
        setIsSlideAnimating(false);
        return;
      }

      // Frame 1: animate smoothly over 240ms to 0% so next enters from right / prev enters from left
      animRafRef.current = requestAnimationFrame(() => {
        animRafRef.current = requestAnimationFrame(() => {
          setIsSlideAnimating(true);
          setTrackOffsetPct(0);
          setDragOffset({ x: 0, y: 0 });
          animEndTimerRef.current = setTimeout(() => {
            setIsSlideAnimating(false);
          }, SLIDE_ANIM_MS);
        });
      });
    },
    [clearSlideAnimationTimers]
  );

  const goToIndex = useCallback(
    (nextIdx: number, residualDragX = 0) => {
      if (resolvedItems.length <= 1) return;
      const bounded = Math.min(Math.max(0, nextIdx), resolvedItems.length - 1);
      if (bounded === safeIndex) {
        setDragOffset({ x: 0, y: 0 });
        return;
      }
      const direction: 'next' | 'prev' = bounded > safeIndex ? 'next' : 'prev';
      setActiveIndex(bounded);
      setScale(MIN_SCALE);
      setPan({ x: 0, y: 0 });
      gestureAxisRef.current = 'none';
      startDirectionalSlide(direction, residualDragX);
    },
    [resolvedItems.length, safeIndex, startDirectionalSlide]
  );

  const goPrev = useCallback(
    (residualDragX = 0) => {
      if (safeIndex > 0) {
        goToIndex(safeIndex - 1, residualDragX);
      }
    },
    [safeIndex, goToIndex]
  );

  const goNext = useCallback(
    (residualDragX = 0) => {
      if (safeIndex < resolvedItems.length - 1) {
        goToIndex(safeIndex + 1, residualDragX);
      }
    },
    [safeIndex, resolvedItems.length, goToIndex]
  );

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

  useEffect(() => {
    setIsMoreMenuOpen(false);
  }, [isOpen, activeIndex]);

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handleOutside = (ev: PointerEvent) => {
      if (
        moreMenuContainerRef.current &&
        ev.target instanceof Node &&
        !moreMenuContainerRef.current.contains(ev.target)
      ) {
        setIsMoreMenuOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.stopPropagation();
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEsc);

    const groupEl = moreFocusgroupRef.current;
    if (groupEl && !('focusGroup' in HTMLElement.prototype)) {
      groupEl.setAttribute('role', 'menu');
      groupEl.querySelectorAll('button:not([role])').forEach((btn) => {
        btn.setAttribute('role', 'menuitem');
      });
    }

    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isMoreMenuOpen]);

  const handleMoreMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    if ('focusGroup' in HTMLElement.prototype) return;
    const groupEl = moreFocusgroupRef.current;
    if (!groupEl) return;
    const buttons = Array.from(groupEl.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    if (buttons.length === 0) return;
    const currentIdx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const nextIdx =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
        ? buttons.length - 1
        : (currentIdx + (e.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length;
    e.preventDefault();
    buttons[nextIdx]?.focus({ preventScroll: true });
  };

  const handleShareMedia = async () => {
    if (!currentItem?.url || isSharingMedia) return;
    setIsSharingMedia(true);
    setIsMoreMenuOpen(false);
    try {
      const outcome = await shareChatMediaOut({
        url: currentItem.url,
        fileName: currentItem.fileName || undefined,
        mimeType: 'image/webp',
        title: currentItem.senderName ? `Photo from ${currentItem.senderName}` : 'MindFlow Photo',
        text: currentItem.caption || undefined,
      });
      if (outcome === 'copied') {
        useNotificationStore.getState().showToast({
          title: 'Link Copied',
          message: 'Media link copied — share sheet is unavailable in this browser.',
          variant: 'info',
        });
      }
    } finally {
      setIsSharingMedia(false);
    }
  };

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

  // Touch handlers: Pinch-to-zoom, Drag-pan when zoomed, 3-panel Left/Right swipe & Swipe-down close at 1x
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
        clearSlideAnimationTimers();
        setIsSlideAnimating(false);
        setTrackOffsetPct(0);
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
      const atEdge =
        (safeIndex === 0 && dx > 0) || (safeIndex === resolvedItems.length - 1 && dx < 0);
      setDragOffset({ x: atEdge ? dx * 0.28 : dx, y: 0 });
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

    if (Math.hypot(dx, dy) > 10) {
      lastTapRef.current = 0;
    }

    let didNavigate = false;

    if (scale <= 1.05) {
      if (gestureAxisRef.current === 'horizontal' && hasMultiple) {
        if (dx < -60 && safeIndex < resolvedItems.length - 1) {
          didNavigate = true;
          goNext(dx);
        } else if (dx > 60 && safeIndex > 0) {
          didNavigate = true;
          goPrev(dx);
        } else {
          // Snap back smoothly to 0px
          setIsSlideAnimating(true);
          setDragOffset({ x: 0, y: 0 });
          animEndTimerRef.current = setTimeout(() => setIsSlideAnimating(false), SLIDE_ANIM_MS);
        }
      } else if (gestureAxisRef.current === 'vertical' && dy > 90) {
        onClose();
      } else {
        setIsSlideAnimating(true);
        setDragOffset({ x: 0, y: 0 });
        animEndTimerRef.current = setTimeout(() => setIsSlideAnimating(false), SLIDE_ANIM_MS);
      }
    }

    touchStartRef.current = null;
    panStartRef.current = null;
    gestureAxisRef.current = 'none';
    if (!didNavigate) {
      setDragOffset({ x: 0, y: 0 });
    }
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

  const trackTransform = `translate3d(calc(${trackOffsetPct}% + ${dragOffset.x}px), ${dragOffset.y}px, 0)`;
  const activeImageTransform = `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`;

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

          {/* 3-Dot More Options Menu (Share, Save, Show in Chat) */}
          <div ref={moreMenuContainerRef} className="relative">
            <button
              type="button"
              id="media-lightbox-more-trigger"
              data-testid="media-lightbox-more-btn"
              aria-haspopup="menu"
              aria-expanded={isMoreMenuOpen}
              aria-controls="media-lightbox-more-menu"
              aria-label="More media options"
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-white/20 active:scale-95 transition-all cursor-pointer"
            >
              <MoreVertical size={20} />
            </button>

            {isMoreMenuOpen && (
              <div
                id="media-lightbox-more-menu"
                onKeyDown={handleMoreMenuKeyDown}
                className="absolute right-0 mt-1.5 w-48 origin-top-right rounded-2xl bg-slate-900/95 backdrop-blur-md text-white shadow-2xl border border-white/15 py-1.5 z-50"
              >
                <div
                  ref={moreFocusgroupRef}
                  {...({ focusgroup: 'menu nomemory' } as Record<string, string>)}
                  aria-labelledby="media-lightbox-more-trigger"
                  className="flex flex-col"
                >
                  <button
                    type="button"
                    data-testid="media-lightbox-share-btn"
                    disabled={isSharingMedia}
                    onClick={handleShareMedia}
                    className="w-full min-h-[44px] px-4 py-2.5 text-left text-sm font-medium flex items-center gap-2.5 hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Share2 size={16} />
                    <span>Share</span>
                  </button>

                  <button
                    type="button"
                    data-testid="media-lightbox-menu-download-btn"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      handleDownload();
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 text-left text-sm font-medium flex items-center gap-2.5 hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Download size={16} />
                    <span>Save to device</span>
                  </button>

                  {onShowInChat && currentItem?.id && (
                    <button
                      type="button"
                      data-testid="media-lightbox-show-in-chat-btn"
                      onClick={() => {
                        const targetId = currentItem.id!;
                        setIsMoreMenuOpen(false);
                        onClose();
                        onShowInChat(targetId);
                      }}
                      className="w-full min-h-[44px] px-4 py-2.5 text-left text-sm font-medium flex items-center gap-2.5 hover:bg-white/10 active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <MessageSquare size={16} />
                      <span>Show in chat</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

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

      {/* Main 3-Panel Directional Swipe / Zoom Stage */}
      <div
        ref={stageRef}
        data-testid="media-lightbox-stage"
        className="flex-1 min-h-0 relative overflow-hidden touch-none"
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
        <div
          data-testid="media-lightbox-track"
          data-track-offset={trackOffsetPct}
          data-slide-direction={lastSlideDirection}
          style={{
            transform: trackTransform,
            transitionProperty: isSlideAnimating ? 'transform' : 'none',
            transitionDuration: isSlideAnimating ? `${SLIDE_ANIM_MS}ms` : '0ms',
            transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
            willChange: 'transform',
          }}
          className="relative w-full h-full"
        >
          {/* Previous Slide Panel (-100%) */}
          {prevItem && (
            <div
              data-testid="media-lightbox-slide-prev"
              style={{ transform: 'translate3d(-100%, 0, 0)' }}
              className="absolute inset-0 flex items-center justify-center p-2"
              aria-hidden="true"
            >
              <img
                src={prevItem.url}
                alt={prevItem.caption || prevItem.fileName || 'Previous media'}
                draggable={false}
                decoding="async"
                className="max-h-full max-w-full object-contain pointer-events-none"
              />
            </div>
          )}

          {/* Active Center Slide Panel (0%) */}
          {currentItem && (
            <div
              data-testid="media-lightbox-slide-current"
              className="absolute inset-0 flex items-center justify-center p-2"
            >
              <img
                src={currentItem.url}
                alt={currentItem.caption || currentItem.fileName || 'Chat media'}
                data-testid="media-lightbox-image"
                data-zoom-scale={scale}
                draggable={false}
                decoding="async"
                style={{ transform: activeImageTransform }}
                className={`max-h-full max-w-full object-contain transition-transform duration-100 ease-out ${
                  scale > 1.05 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                }`}
              />
            </div>
          )}

          {/* Next Slide Panel (+100%) */}
          {nextItem && (
            <div
              data-testid="media-lightbox-slide-next"
              style={{ transform: 'translate3d(100%, 0, 0)' }}
              className="absolute inset-0 flex items-center justify-center p-2"
              aria-hidden="true"
            >
              <img
                src={nextItem.url}
                alt={nextItem.caption || nextItem.fileName || 'Next media'}
                draggable={false}
                decoding="async"
                className="max-h-full max-w-full object-contain pointer-events-none"
              />
            </div>
          )}
        </div>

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
