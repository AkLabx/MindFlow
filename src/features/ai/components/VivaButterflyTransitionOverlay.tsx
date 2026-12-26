import React, { useEffect, useRef, useState } from 'react';
import { triggerHaptic } from '@/lib/haptics';
import { MindFlowAiIcon } from './MindFlowAiIcon';
import { prefersReducedMotion } from './MindyAiOrbFlightOverlay';

export interface VivaButterflyTransitionRect {
    left: number;
    top: number;
    width: number;
    height: number;
}

export interface VivaButterflyTransitionRequest {
    sourceRect: VivaButterflyTransitionRect;
    onPeakCover: () => void;
    onComplete?: () => void;
}

export const VIVA_BUTTERFLY_TRANSITION_EVENT = 'mindflow:viva-butterfly-transition';
export const VIVA_BUTTERFLY_EXPAND_MS = 700;
export const VIVA_BUTTERFLY_SHATTER_MS = 1400;
export const VIVA_BUTTERFLY_TOTAL_MS = VIVA_BUTTERFLY_EXPAND_MS + VIVA_BUTTERFLY_SHATTER_MS;
export const VIVA_BUTTERFLY_COUNT = 26;

const WATCHDOG_MS = 5500;

let isOverlayMounted = false;
let isTransitionLocked = false;

interface ButterflyShard {
    id: number;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    size: number;
    baseRotDeg: number;
    spinDeg: number;
    flutterFreq: number;
    flutterAmp: number;
    phase: number;
    delayFrac: number;
    flapDurationMs: number;
    wingPrimary: string;
    wingSecondary: string;
    accentDot: string;
}

const BUTTERFLY_PALETTES: Array<{ primary: string; secondary: string; dot: string }> = [
    { primary: '#6366f1', secondary: '#a5b4fc', dot: '#fef08a' },
    { primary: '#8b5cf6', secondary: '#ddd6fe', dot: '#fde68a' },
    { primary: '#ec4899', secondary: '#fbcfe8', dot: '#fff7ed' },
    { primary: '#0ea5e9', secondary: '#bae6fd', dot: '#fef9c3' },
    { primary: '#f59e0b', secondary: '#fde68a', dot: '#ffffff' },
    { primary: '#10b981', secondary: '#a7f3d0', dot: '#fef08a' },
];

/**
 * Generates deterministic full-screen butterfly shard trajectories so the entire expanded
 * veil shatters into fluttering butterflies flying outward & upward to reveal Live Viva.
 */
export function buildButterflyShards(viewportWidth: number, viewportHeight: number, count = VIVA_BUTTERFLY_COUNT): ButterflyShard[] {
    const vw = Math.max(320, viewportWidth || 390);
    const vh = Math.max(480, viewportHeight || 844);
    const cols = vw >= 768 ? 6 : 5;
    const rows = Math.max(4, Math.ceil(count / cols));
    const cellW = vw / cols;
    const cellH = vh / rows;
    const centerX = vw * 0.5;
    const centerY = vh * 0.52;

    const shards: ButterflyShard[] = [];
    for (let i = 0; i < count; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        // Deterministic pseudo-random offsets (pure & jitter-free)
        const hashA = ((i * 73 + 19) % 100) / 100;
        const hashB = ((i * 41 + 37) % 100) / 100;
        const hashC = ((i * 97 + 11) % 100) / 100;

        const startX = (col + 0.2 + hashA * 0.6) * cellW;
        const startY = (row + 0.18 + hashB * 0.64) * cellH;

        const vx = startX - centerX;
        const vy = startY - centerY;
        const dist = Math.hypot(vx, vy) || 1;
        const dirX = vx / dist;
        const dirY = vy / dist;

        const spread = Math.max(vw, vh) * (0.28 + hashC * 0.34);
        const dx = dirX * spread + (hashA - 0.5) * 90;
        // Bias butterflies upward & outward gracefully like taking flight
        const dy = dirY * spread - (70 + hashB * 130);

        const palette = BUTTERFLY_PALETTES[i % BUTTERFLY_PALETTES.length];
        shards.push({
            id: i,
            startX,
            startY,
            dx,
            dy,
            size: Math.round(28 + hashC * 22),
            baseRotDeg: Math.round((Math.atan2(dy, dx) * 180) / Math.PI + 90),
            spinDeg: Math.round((hashA - 0.5) * 44),
            flutterFreq: 2.2 + hashB * 2.1,
            flutterAmp: 12 + hashC * 16,
            phase: hashA * Math.PI * 2,
            delayFrac: hashB * 0.14,
            flapDurationMs: Math.round(170 + hashC * 95),
            wingPrimary: palette.primary,
            wingSecondary: palette.secondary,
            accentDot: palette.dot,
        });
    }
    return shards;
}

/**
 * Triggers the 2-phase Live Viva launch transition:
 * 1) Clicked Viva button blooms smoothly to full-screen coverage (`380ms`), invoking `onPeakCover()`
 *    behind the veil so `/quiz/live/:id` mounts cleanly without flicker.
 * 2) The full-screen veil shatters into 26 fluttering pastel SVG butterflies (`670ms`) revealing Live Viva.
 * Respects `prefers-reduced-motion: reduce` and falls back instantly if overlay is not mounted.
 */
export function triggerVivaButterflyTransition(request: VivaButterflyTransitionRequest): boolean {
    if (
        typeof window === 'undefined' ||
        typeof document === 'undefined' ||
        prefersReducedMotion() ||
        !isOverlayMounted
    ) {
        request.onPeakCover();
        request.onComplete?.();
        return false;
    }

    if (isTransitionLocked) {
        return false;
    }

    isTransitionLocked = true;
    triggerHaptic('selection');
    window.dispatchEvent(
        new CustomEvent<VivaButterflyTransitionRequest>(VIVA_BUTTERFLY_TRANSITION_EVENT, {
            detail: request,
        })
    );
    return true;
}

interface ActiveButterflyTransition {
    id: number;
    originX: number;
    originY: number;
    maxScale: number;
    shards: ButterflyShard[];
    onPeakCover: () => void;
    onComplete?: () => void;
}

/**
 * Mounted once at top-level in `App.tsx` (above `<AppRoutes />`) so the butterfly shatter
 * persists seamlessly across the `MainLayout` (`/quiz/library`) -> `auth-immersive` (`/quiz/live/:id`) switch.
 */
export const VivaButterflyTransitionOverlay: React.FC = () => {
    const [active, setActive] = useState<ActiveButterflyTransition | null>(null);
    const [phase, setPhase] = useState<'expand' | 'shatter'>('expand');

    const orbRef = useRef<HTMLDivElement>(null);
    const emblemRef = useRef<HTMLDivElement>(null);
    const veilRef = useRef<HTMLDivElement>(null);
    const shardRefs = useRef<Array<HTMLDivElement | null>>([]);
    const rafRef = useRef<number | null>(null);
    const watchdogRef = useRef<number | null>(null);
    const counterRef = useRef(0);
    const peakCalledRef = useRef(false);

    useEffect(() => {
        isOverlayMounted = true;
        return () => {
            isOverlayMounted = false;
            isTransitionLocked = false;
        };
    }, []);

    useEffect(() => {
        const handleEvent = (ev: Event) => {
            const detail = (ev as CustomEvent<VivaButterflyTransitionRequest>).detail;
            if (!detail || !detail.sourceRect) {
                isTransitionLocked = false;
                return;
            }

            const vw = window.innerWidth || 390;
            const vh = window.innerHeight || 844;
            const originX = detail.sourceRect.left + detail.sourceRect.width / 2;
            const originY = detail.sourceRect.top + detail.sourceRect.height / 2;
            const maxRadius = Math.hypot(Math.max(originX, vw - originX), Math.max(originY, vh - originY)) + 56;
            const baseOrbPx = 64;
            const maxScale = Math.max(4, (maxRadius * 2) / baseOrbPx);

            peakCalledRef.current = false;
            shardRefs.current = [];
            setPhase('expand');
            setActive({
                id: ++counterRef.current,
                originX,
                originY,
                maxScale,
                shards: buildButterflyShards(vw, vh, VIVA_BUTTERFLY_COUNT),
                onPeakCover: detail.onPeakCover,
                onComplete: detail.onComplete,
            });
        };

        window.addEventListener(VIVA_BUTTERFLY_TRANSITION_EVENT, handleEvent);
        return () => {
            window.removeEventListener(VIVA_BUTTERFLY_TRANSITION_EVENT, handleEvent);
        };
    }, []);

    useEffect(() => {
        if (!active) return;

        const finishAll = () => {
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
            if (watchdogRef.current !== null) {
                window.clearTimeout(watchdogRef.current);
                watchdogRef.current = null;
            }
            if (!peakCalledRef.current) {
                peakCalledRef.current = true;
                active.onPeakCover();
            }
            isTransitionLocked = false;
            setActive(null);
            active.onComplete?.();
        };

        watchdogRef.current = window.setTimeout(finishAll, WATCHDOG_MS);

        const startTime = performance.now();
        let enteredShatter = false;
        let shatterProgressMs = 0;
        let lastShatterFrameNow = 0;

        const tick = (now: number) => {
            const elapsed = now - startTime;

            if (elapsed < VIVA_BUTTERFLY_EXPAND_MS) {
                const rawP = Math.min(1, Math.max(0, elapsed / VIVA_BUTTERFLY_EXPAND_MS));
                // Smooth energetic cubic ease-out bloom
                const eased = 1 - Math.pow(1 - rawP, 3);
                const scale = 1 + (active.maxScale - 1) * eased;

                if (orbRef.current) {
                    orbRef.current.style.transform = `translate3d(${(active.originX - 32).toFixed(1)}px, ${(active.originY - 32).toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
                    orbRef.current.style.opacity = String(Math.min(1, 0.72 + rawP * 0.28));
                }

                if (emblemRef.current) {
                    const vw = window.innerWidth || 390;
                    const vh = window.innerHeight || 844;
                    const ex = active.originX + (vw * 0.5 - active.originX) * eased;
                    const ey = active.originY + (vh * 0.5 - active.originY) * eased;
                    const es = 1 + Math.sin(rawP * Math.PI) * 0.65;
                    const eo = rawP > 0.78 ? Math.max(0, 1 - (rawP - 0.78) / 0.22) : 1;
                    emblemRef.current.style.transform = `translate3d(${(ex - 26).toFixed(1)}px, ${(ey - 26).toFixed(1)}px, 0) scale(${es.toFixed(3)})`;
                    emblemRef.current.style.opacity = String(eo);
                }

                rafRef.current = requestAnimationFrame(tick);
                return;
            }

            // Peak full-screen veil reached -> navigate silently underneath & switch to shatter layer!
            if (!enteredShatter) {
                enteredShatter = true;
                lastShatterFrameNow = 0;
                shatterProgressMs = 0;
                setPhase('shatter');
                triggerHaptic('medium');
                if (!peakCalledRef.current) {
                    peakCalledRef.current = true;
                    active.onPeakCover();
                }
                rafRef.current = requestAnimationFrame(tick);
                return;
            }

            // Wait until React commits the shatter butterfly nodes, then advance with capped frame delta
            // so heavy route/Three.js mount pauses NEVER skip the visible 1400ms butterfly flight!
            if (!shardRefs.current[0]) {
                rafRef.current = requestAnimationFrame(tick);
                return;
            }

            if (lastShatterFrameNow === 0) {
                lastShatterFrameNow = now;
            } else {
                const frameDt = Math.min(34, Math.max(8, now - lastShatterFrameNow));
                shatterProgressMs += frameDt;
                lastShatterFrameNow = now;
            }

            const shatterP = Math.min(1, shatterProgressMs / VIVA_BUTTERFLY_SHATTER_MS);

            // Dissolve solid veil cleanly over 32% of shatter phase so butterflies visibly burst off the screen
            if (veilRef.current) {
                const veilOpacity = Math.max(0, 1 - shatterP / 0.32);
                veilRef.current.style.opacity = veilOpacity.toFixed(3);
            }

            // Animate each butterfly shard along curved outward/upward flutter trajectory (compositor-only!)
            for (let i = 0; i < active.shards.length; i++) {
                const el = shardRefs.current[i];
                if (!el) continue;
                const s = active.shards[i];
                const localP = Math.min(1, Math.max(0, (shatterP - s.delayFrac) / Math.max(0.15, 1 - s.delayFrac)));
                const moveEase = 1 - Math.pow(1 - localP, 2.2);

                const flutterOffset = Math.sin(localP * Math.PI * s.flutterFreq + s.phase) * s.flutterAmp * localP;
                const x = s.startX + s.dx * moveEase + flutterOffset;
                const y = s.startY + s.dy * moveEase - Math.abs(Math.sin(localP * Math.PI * 2 + s.phase)) * 14;
                const rot = s.baseRotDeg + s.spinDeg * moveEase + Math.cos(localP * Math.PI * s.flutterFreq) * 14;
                const scale = localP < 0.2 ? 0.65 + (localP / 0.2) * 0.45 : 1.1 - ((localP - 0.2) / 0.8) * 0.55;
                const opacity = localP > 0.58 ? Math.max(0, 1 - (localP - 0.58) / 0.42) : 1;

                el.style.transform = `translate3d(${(x - s.size / 2).toFixed(1)}px, ${(y - s.size / 2).toFixed(1)}px, 0) rotate(${rot.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
                el.style.opacity = opacity.toFixed(3);
            }

            if (shatterP < 1) {
                rafRef.current = requestAnimationFrame(tick);
            } else {
                finishAll();
            }
        };

        rafRef.current = requestAnimationFrame(tick);

        return () => {
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
            if (watchdogRef.current !== null) {
                window.clearTimeout(watchdogRef.current);
                watchdogRef.current = null;
            }
        };
    }, [active]);

    if (!active) return null;

    return (
        <div
            data-testid="viva-butterfly-transition-overlay"
            data-transition-phase={phase}
            className="fixed inset-0 z-[10060] pointer-events-none overflow-hidden"
            aria-hidden="true"
        >
            <style>{`
                @keyframes mf-butterfly-wing-flap {
                    0%, 100% { transform: scaleX(1); }
                    50% { transform: scaleX(0.28); }
                }
                .mf-butterfly-wings {
                    transform-origin: center;
                }
                @media (prefers-reduced-motion: no-preference) {
                    .mf-butterfly-wings {
                        animation-name: mf-butterfly-wing-flap;
                        animation-timing-function: ease-in-out;
                        animation-iteration-count: infinite;
                    }
                }
            `}</style>

            {/* Phase 1: Expanding Full-Screen Luminous Orb */}
            {phase === 'expand' && (
                <>
                    <div
                        ref={orbRef}
                        style={{
                            width: 64,
                            height: 64,
                            transform: `translate3d(${active.originX - 32}px, ${active.originY - 32}px, 0) scale(1)`,
                            background:
                                'radial-gradient(circle at 45% 40%, #fef08a 0%, #c4b5fd 32%, #6366f1 68%, #38bdf8 100%)',
                        }}
                        className="fixed top-0 left-0 rounded-full will-change-transform shadow-[0_0_40px_rgba(99,102,241,0.55)]"
                    />
                    <div
                        ref={emblemRef}
                        style={{
                            width: 52,
                            height: 52,
                            transform: `translate3d(${active.originX - 26}px, ${active.originY - 26}px, 0)`,
                        }}
                        className="fixed top-0 left-0 rounded-full bg-white/95 shadow-xl ring-2 ring-indigo-300 flex items-center justify-center will-change-transform"
                    >
                        <MindFlowAiIcon variant="viva" size="md" state="cheering" />
                    </div>
                </>
            )}

            {/* Phase 2: Dissolving Full-Screen Veil + 26 Fluttering Iridescent Butterflies */}
            {phase === 'shatter' && (
                <>
                    <div
                        ref={veilRef}
                        style={{
                            background:
                                'linear-gradient(180deg, #7dd3fc 0%, #c4b5fd 42%, #fde68a 75%, #bbf7d0 100%)',
                            opacity: 1,
                        }}
                        className="fixed inset-0 will-change-[opacity]"
                    />
                    {active.shards.map((shard, index) => (
                        <div
                            key={shard.id}
                            ref={(el) => {
                                shardRefs.current[index] = el;
                            }}
                            style={{
                                width: shard.size,
                                height: shard.size,
                                transform: `translate3d(${shard.startX - shard.size / 2}px, ${shard.startY - shard.size / 2}px, 0) scale(0.75)`,
                            }}
                            className="fixed top-0 left-0 will-change-transform drop-shadow-[0_4px_10px_rgba(79,70,229,0.28)]"
                        >
                            <svg
                                viewBox="0 0 64 64"
                                className="w-full h-full overflow-visible mf-butterfly-wings"
                                style={{ animationDuration: `${shard.flapDurationMs}ms` }}
                            >
                                {/* Left Upper & Lower Wings */}
                                <path
                                    d="M31 30 C22 10, 4 10, 7 26 C9 34, 21 35, 31 33 Z"
                                    fill={shard.wingPrimary}
                                    fillOpacity="0.92"
                                />
                                <path
                                    d="M31 34 C19 35, 11 46, 18 53 C24 58, 30 48, 31 38 Z"
                                    fill={shard.wingSecondary}
                                    fillOpacity="0.95"
                                />
                                {/* Right Upper & Lower Wings */}
                                <path
                                    d="M33 30 C42 10, 60 10, 57 26 C55 34, 43 35, 33 33 Z"
                                    fill={shard.wingPrimary}
                                    fillOpacity="0.92"
                                />
                                <path
                                    d="M33 34 C45 35, 53 46, 46 53 C40 58, 34 48, 33 38 Z"
                                    fill={shard.wingSecondary}
                                    fillOpacity="0.95"
                                />
                                {/* Wing Glow Accents */}
                                <circle cx="17" cy="23" r="3.2" fill={shard.accentDot} fillOpacity="0.88" />
                                <circle cx="47" cy="23" r="3.2" fill={shard.accentDot} fillOpacity="0.88" />
                                {/* Slender Body */}
                                <rect x="30.5" y="21" width="3" height="22" rx="1.5" fill="#1e1b4b" fillOpacity="0.85" />
                            </svg>
                        </div>
                    ))}
                </>
            )}
        </div>
    );
};

export default VivaButterflyTransitionOverlay;
