import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { NativeDialog } from './NativeDialog';
import { triggerHaptic } from '@/lib/haptics';

export interface PinchZoomDiagramDialogProps {
    imageUrl: string | null;
    onClose: () => void;
    title?: string;
    alt?: string;
    dataTestId?: string;
}

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 280;

const isSafeExternalUrl = (url: string | null): boolean => {
    if (!url) return false;
    return /^https?:\/\//i.test(url.trim());
};

/**
 * Top-Layer fullscreen diagram viewer with native 2-finger pinch-to-zoom,
 * double-tap zoom, 1-finger/mouse drag pan, swipe-down close at 1x, and `+/-`/`0` keyboard zoom.
 */
export const PinchZoomDiagramDialog: React.FC<PinchZoomDiagramDialogProps> = ({
    imageUrl,
    onClose,
    title = 'Diagram Preview',
    alt = 'Zoomed question diagram',
    dataTestId = 'pinch-zoom-diagram-dialog',
}) => {
    const titleId = useId();
    const [scale, setScale] = useState<number>(MIN_SCALE);
    const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [dragYOffset, setDragYOffset] = useState<number>(0);

    const stageRef = useRef<HTMLDivElement>(null);
    const touchStartRef = useRef<{ x: number; y: number } | null>(null);
    const gestureRef = useRef<'none' | 'pan' | 'pinch' | 'dismiss'>('none');
    const panStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
    const pinchStartRef = useRef<{ distance: number; scale: number } | null>(null);
    const mouseDragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
    const lastTapRef = useRef<number>(0);

    const resetTransform = useCallback(() => {
        setScale(MIN_SCALE);
        setPan({ x: 0, y: 0 });
        setDragYOffset(0);
        gestureRef.current = 'none';
        touchStartRef.current = null;
        panStartRef.current = null;
        pinchStartRef.current = null;
        mouseDragRef.current = null;
    }, []);

    useEffect(() => {
        resetTransform();
    }, [imageUrl, resetTransform]);

    const clampPan = useCallback(
        (nextX: number, nextY: number, activeScale: number) => {
            if (activeScale <= 1.05) return { x: 0, y: 0 };
            const rect = stageRef.current?.getBoundingClientRect();
            const maxX = rect ? Math.max(120, (rect.width * (activeScale - 1)) / 2) : 320;
            const maxY = rect ? Math.max(120, (rect.height * (activeScale - 1)) / 2) : 320;
            return {
                x: Math.max(-maxX, Math.min(maxX, nextX)),
                y: Math.max(-maxY, Math.min(maxY, nextY)),
            };
        },
        []
    );

    const applyScale = useCallback(
        (nextScale: number) => {
            if (!Number.isFinite(nextScale)) return;
            const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, Number(nextScale.toFixed(2))));
            setScale(clamped);
            if (clamped <= 1.05) {
                setPan({ x: 0, y: 0 });
            } else {
                setPan((prev) => clampPan(prev.x, prev.y, clamped));
            }
            setDragYOffset(0);
        },
        [clampPan]
    );

    const handleClose = useCallback(() => {
        resetTransform();
        onClose();
    }, [onClose, resetTransform]);

    const toggleDoubleTapZoom = useCallback(() => {
        triggerHaptic('selection');
        if (scale > 1.05) {
            applyScale(MIN_SCALE);
        } else {
            applyScale(DOUBLE_TAP_SCALE);
        }
    }, [applyScale, scale]);

    const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
        e.stopPropagation();
        if (e.touches.length === 2) {
            const [t1, t2] = [e.touches[0], e.touches[1]];
            const distance = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
            if (distance > 1) {
                pinchStartRef.current = { distance, scale };
                gestureRef.current = 'pinch';
                touchStartRef.current = null;
                panStartRef.current = null;
            }
            return;
        }

        if (e.touches.length === 1) {
            const t = e.touches[0];
            const now = Date.now();
            if (now - lastTapRef.current < DOUBLE_TAP_MS) {
                lastTapRef.current = 0;
                toggleDoubleTapZoom();
                return;
            }
            lastTapRef.current = now;
            touchStartRef.current = { x: t.clientX, y: t.clientY };

            if (scale > 1.05) {
                gestureRef.current = 'pan';
                panStartRef.current = { x: t.clientX, y: t.clientY, panX: pan.x, panY: pan.y };
            } else {
                gestureRef.current = 'none';
            }
        }
    };

    const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
        e.stopPropagation();
        if (e.touches.length === 2 && pinchStartRef.current) {
            const [t1, t2] = [e.touches[0], e.touches[1]];
            const distance = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
            if (pinchStartRef.current.distance > 1 && distance > 0) {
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

        if (gestureRef.current === 'none' && dy > 12 && Math.abs(dy) > Math.abs(dx) * 1.15) {
            gestureRef.current = 'dismiss';
        }
        if (gestureRef.current === 'dismiss' && dy > 0) {
            setDragYOffset(dy * 0.75);
        }
    };

    const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
        e.stopPropagation();
        if (gestureRef.current === 'pinch') {
            pinchStartRef.current = null;
            gestureRef.current = 'none';
            return;
        }

        const start = touchStartRef.current;
        const changed = e.changedTouches?.[0];
        if (start && changed) {
            const dx = changed.clientX - start.x;
            const dy = changed.clientY - start.y;
            if (Math.hypot(dx, dy) > 10) {
                lastTapRef.current = 0;
            }
            if (scale <= 1.05 && gestureRef.current === 'dismiss' && dy > 90) {
                handleClose();
                return;
            }
        }

        touchStartRef.current = null;
        panStartRef.current = null;
        gestureRef.current = 'none';
        setDragYOffset(0);
    };

    const handleTouchCancel = (e: React.TouchEvent<HTMLDivElement>) => {
        e.stopPropagation();
        touchStartRef.current = null;
        panStartRef.current = null;
        pinchStartRef.current = null;
        gestureRef.current = 'none';
        setDragYOffset(0);
    };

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

    const handleDialogKeyDown = (e: React.KeyboardEvent<HTMLDialogElement>) => {
        if (e.key === '+' || e.key === '=') {
            e.preventDefault();
            applyScale(scale + 0.5);
        } else if (e.key === '-' || e.key === '_') {
            e.preventDefault();
            applyScale(scale - 0.5);
        } else if (e.key === '0') {
            e.preventDefault();
            applyScale(MIN_SCALE);
        }
    };

    const zoomPct = Math.round(scale * 100);

    return (
        <NativeDialog
            isOpen={Boolean(imageUrl)}
            onClose={handleClose}
            variant="fullscreen"
            ariaLabelledBy={titleId}
            dataTestId={dataTestId}
            onKeyDown={handleDialogKeyDown}
            className="bg-black text-white"
            panelClassName="h-[100dvh] w-full bg-black/95 backdrop-blur-md flex flex-col select-none text-white overflow-hidden"
        >
            {imageUrl && (
                <>
                    <div className="flex items-center justify-between gap-2 px-3 sm:px-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-2.5 bg-black/55 border-b border-white/10 z-20 shrink-0">
                        <div className="flex items-center gap-2 min-w-0">
                            <h2
                                id={titleId}
                                className="text-xs sm:text-sm font-black uppercase tracking-wider text-white truncate"
                            >
                                {title}
                            </h2>
                            <span
                                data-testid="pinch-zoom-scale-badge"
                                className="text-[11px] font-mono font-bold text-slate-200 px-2 py-0.5 bg-white/15 rounded-md tabular-nums shrink-0"
                            >
                                {zoomPct}%
                            </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                            <button
                                type="button"
                                onClick={() => applyScale(scale - 0.5)}
                                disabled={scale <= MIN_SCALE}
                                data-testid="pinch-zoom-out-btn"
                                aria-label="Zoom out diagram"
                                title="Zoom out (-)"
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-white/90 hover:bg-white/15 active:scale-95 transition-all disabled:opacity-35 disabled:cursor-not-allowed touch-manipulation cursor-pointer"
                            >
                                <ZoomOut className="w-4 h-4" aria-hidden="true" />
                            </button>

                            <button
                                type="button"
                                onClick={() => applyScale(MIN_SCALE)}
                                disabled={scale <= 1.05}
                                data-testid="pinch-zoom-reset-btn"
                                aria-label="Reset diagram zoom"
                                title="Reset zoom (0)"
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-white/90 hover:bg-white/15 active:scale-95 transition-all disabled:opacity-35 disabled:cursor-not-allowed touch-manipulation cursor-pointer"
                            >
                                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                            </button>

                            <button
                                type="button"
                                onClick={() => applyScale(scale + 0.5)}
                                disabled={scale >= MAX_SCALE}
                                data-testid="pinch-zoom-in-btn"
                                aria-label="Zoom in diagram"
                                title="Zoom in (+)"
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-white/90 hover:bg-white/15 active:scale-95 transition-all disabled:opacity-35 disabled:cursor-not-allowed touch-manipulation cursor-pointer"
                            >
                                <ZoomIn className="w-4 h-4" aria-hidden="true" />
                            </button>

                            {isSafeExternalUrl(imageUrl) && (
                                <a
                                    href={imageUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label="Open high-resolution original"
                                    title="Open high-resolution original"
                                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-white/90 hover:bg-white/15 active:scale-95 transition-all touch-manipulation cursor-pointer"
                                >
                                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                                </a>
                            )}

                            <button
                                type="button"
                                onClick={handleClose}
                                data-testid="pinch-zoom-close-btn"
                                aria-label="Close diagram preview"
                                title="Close (Esc)"
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white active:scale-95 transition-all touch-manipulation cursor-pointer ml-0.5"
                            >
                                <X className="w-5 h-5" aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    <div
                        ref={stageRef}
                        data-testid="pinch-zoom-stage"
                        onTouchStart={handleTouchStart}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={handleTouchEnd}
                        onTouchCancel={handleTouchCancel}
                        onMouseDown={handleMouseDown}
                        onMouseMove={handleMouseMove}
                        onMouseUp={handleMouseUp}
                        onMouseLeave={handleMouseUp}
                        onDoubleClick={toggleDoubleTapZoom}
                        onClick={(e) => {
                            if (e.target === e.currentTarget && scale <= 1.05) {
                                handleClose();
                            }
                        }}
                        className={`flex-1 w-full overflow-hidden flex items-center justify-center p-4 touch-none ${
                            scale > 1.05 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
                        }`}
                    >
                        <div
                            data-testid="pinch-zoom-transform-layer"
                            onClick={(e) => e.stopPropagation()}
                            className="relative max-w-full max-h-full flex items-center justify-center transition-transform duration-150 ease-out will-change-transform"
                            style={{
                                transform: `translate3d(${pan.x}px, ${pan.y + dragYOffset}px, 0) scale(${scale})`,
                                transformOrigin: 'center center',
                            }}
                        >
                            <img
                                src={imageUrl}
                                alt={alt}
                                draggable={false}
                                className="max-h-[80dvh] max-w-[94vw] object-contain rounded-xl shadow-2xl pointer-events-none"
                            />
                        </div>
                    </div>

                    <div className="py-2.5 px-4 pb-[max(0.65rem,env(safe-area-inset-bottom,0px))] text-center text-[11px] font-medium text-slate-400 bg-black/55 border-t border-white/10 shrink-0">
                        Pinch, double-tap, or use +/- to zoom • Drag to pan • Swipe down or Esc to close
                    </div>
                </>
            )}
        </NativeDialog>
    );
};
