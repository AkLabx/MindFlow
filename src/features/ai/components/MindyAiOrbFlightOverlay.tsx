import React, { useEffect, useRef, useState } from 'react';
import { MindyGirlPortrait, type MindyPortraitState } from './MindyAvatar';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { triggerHaptic } from '@/lib/haptics';

export interface MindyOrbFlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MindyOrbFlightRequest {
  sourceRect: MindyOrbFlightRect;
  state?: MindyPortraitState;
  onComplete: () => void;
  onCancel?: () => void;
}

export const MINDY_ORB_FLIGHT_EVENT = 'mindflow:mindy-orb-flight';
export const MINDY_ORB_MERGE_EVENT = 'mindflow:mindy-orb-merge';

export const FLIGHT_DURATION_MS = 840;
export const MERGE_PULSE_DURATION_MS = 360;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Triggers Mindy's curved Bézier flight from the top-right Dashboard greeting
 * down into the elevated center AI Brain orb in the bottom navigation bar.
 * Falls back to immediate navigation on `prefers-reduced-motion: reduce` or missing orb target.
 */
export function triggerMindyOrbFlight(request: MindyOrbFlightRequest): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    request.onComplete();
    return false;
  }

  if (prefersReducedMotion()) {
    request.onComplete();
    return false;
  }

  const orbEl = document.querySelector<HTMLElement>('[data-testid="main-nav-ai-orb"]');
  if (!orbEl) {
    request.onComplete();
    return false;
  }

  // Ensure the bottom nav is visible if the user scrolled slightly before tapping Mindy
  const layoutState = useLayoutStore.getState();
  if (layoutState.isBottomNavHidden && typeof layoutState.setIsBottomNavHidden === 'function') {
    layoutState.setIsBottomNavHidden(false);
  }

  const orbRect = orbEl.getBoundingClientRect();
  const isOrbVisible =
    orbRect.width > 16 &&
    orbRect.height > 16 &&
    orbRect.bottom > 0 &&
    orbRect.top < window.innerHeight + 80;

  if (!isOrbVisible) {
    request.onComplete();
    return false;
  }

  window.dispatchEvent(
    new CustomEvent<MindyOrbFlightRequest>(MINDY_ORB_FLIGHT_EVENT, {
      detail: request,
    })
  );
  return true;
}

interface ActiveFlightState {
  id: number;
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  endX: number;
  endY: number;
  size: number;
  portraitState: MindyPortraitState;
  onComplete: () => void;
  onCancel?: () => void;
}

/**
 * Compositor-only (`transform: translate3d(...) scale(...)`, `opacity`) curved-arc
 * portal that flies the Dashboard Mindy portrait directly into the footer AI orb,
 * triggers a luminous merge pulse on arrival, and then invokes navigation to `/ai`.
 */
export const MindyAiOrbFlightOverlay: React.FC = () => {
  const [activeFlight, setActiveFlight] = useState<ActiveFlightState | null>(null);
  const flyerRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const mergeTimerRef = useRef<number | null>(null);
  const flightCounterRef = useRef(0);
  const activeFlightRef = useRef<ActiveFlightState | null>(null);
  activeFlightRef.current = activeFlight;

  useEffect(() => {
    const cleanupAnimation = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (mergeTimerRef.current !== null) {
        window.clearTimeout(mergeTimerRef.current);
        mergeTimerRef.current = null;
      }
    };

    const handleFlightEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<MindyOrbFlightRequest>).detail;
      if (!detail || !detail.sourceRect) return;

      const orbEl = document.querySelector<HTMLElement>('[data-testid="main-nav-ai-orb"]');
      if (!orbEl) {
        detail.onComplete();
        return;
      }

      const orbRect = orbEl.getBoundingClientRect();
      if (orbRect.width <= 0 || orbRect.height <= 0) {
        detail.onComplete();
        return;
      }

      cleanupAnimation();

      const size = Math.max(36, Math.min(48, detail.sourceRect.width || 40));
      const startX = detail.sourceRect.left + detail.sourceRect.width / 2 - size / 2;
      const startY = detail.sourceRect.top + detail.sourceRect.height / 2 - size / 2;
      const endX = orbRect.left + orbRect.width / 2 - size / 2;
      const endY = orbRect.top + orbRect.height / 2 - size / 2;

      // Quadratic Bézier control point curving gracefully left-and-down (matching user's arc!)
      const midX = (startX + endX) * 0.5;
      const midY = (startY + endY) * 0.5;
      const horizontalBias = Math.min(-46, -(Math.abs(startX - endX) * 0.45));
      const ctrlX = Math.max(16, midX + horizontalBias);
      const ctrlY = midY - Math.min(72, Math.abs(endY - startY) * 0.14);

      const nextFlight: ActiveFlightState = {
        id: ++flightCounterRef.current,
        startX,
        startY,
        ctrlX,
        ctrlY,
        endX,
        endY,
        size,
        portraitState: detail.state ?? 'cheering',
        onComplete: detail.onComplete,
        onCancel: detail.onCancel,
      };

      setActiveFlight(nextFlight);
    };

    window.addEventListener(MINDY_ORB_FLIGHT_EVENT, handleFlightEvent);
    return () => {
      window.removeEventListener(MINDY_ORB_FLIGHT_EVENT, handleFlightEvent);
      cleanupAnimation();
    };
  }, []);

  useEffect(() => {
    if (!activeFlight) return;
    const flyer = flyerRef.current;
    const trail = trailRef.current;
    if (!flyer) return;

    const startNow = performance.now();
    let completed = false;

    const step = (now: number) => {
      const rawT = Math.min(1, Math.max(0, (now - startNow) / FLIGHT_DURATION_MS));
      // Smooth ease-in-out cubic-bezier approximation with crisp energetic arrival
      const t = rawT < 0.5
        ? 4 * rawT * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

      const inv = 1 - t;
      const x =
        inv * inv * activeFlight.startX +
        2 * inv * t * activeFlight.ctrlX +
        t * t * activeFlight.endX;
      const y =
        inv * inv * activeFlight.startY +
        2 * inv * t * activeFlight.ctrlY +
        t * t * activeFlight.endY;

      // Slight lift/grow mid-flight, then shrink cleanly as Mindy merges into the Brain AI orb
      const scale =
        t < 0.45
          ? 1 + (t / 0.45) * 0.22
          : 1.22 - ((t - 0.45) / 0.55) * 0.72;
      const rotateDeg = Math.sin(t * Math.PI) * -18;
      const opacity = t > 0.84 ? Math.max(0, 1 - (t - 0.84) / 0.16) : 1;

      flyer.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${rotateDeg.toFixed(1)}deg)`;
      flyer.style.opacity = String(opacity);

      if (trail) {
        const trailT = Math.max(0, t - 0.08);
        const tInv = 1 - trailT;
        const tx =
          tInv * tInv * activeFlight.startX +
          2 * tInv * trailT * activeFlight.ctrlX +
          trailT * trailT * activeFlight.endX;
        const ty =
          tInv * tInv * activeFlight.startY +
          2 * tInv * trailT * activeFlight.ctrlY +
          trailT * trailT * activeFlight.endY;
        trail.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${(scale * 0.85).toFixed(3)})`;
        trail.style.opacity = String(Math.max(0, (1 - Math.abs(t - 0.5) * 2) * 0.55));
      }

      if (rawT < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else if (!completed) {
        completed = true;
        rafRef.current = null;
        triggerHaptic('medium');
        window.dispatchEvent(new CustomEvent(MINDY_ORB_MERGE_EVENT));

        mergeTimerRef.current = window.setTimeout(() => {
          mergeTimerRef.current = null;
          setActiveFlight(null);
          activeFlight.onComplete();
        }, MERGE_PULSE_DURATION_MS);
      }
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (mergeTimerRef.current !== null) {
        window.clearTimeout(mergeTimerRef.current);
        mergeTimerRef.current = null;
      }
    };
  }, [activeFlight]);

  if (!activeFlight) return null;

  return (
    <div
      data-testid="mindy-orb-flight-overlay"
      className="fixed inset-0 z-[10050] pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Luminous Indigo/Violet Comet Trail */}
      <div
        ref={trailRef}
        style={{
          width: activeFlight.size,
          height: activeFlight.size,
          transform: `translate3d(${activeFlight.startX}px, ${activeFlight.startY}px, 0)`,
          opacity: 0,
        }}
        className="fixed top-0 left-0 rounded-full bg-gradient-to-br from-indigo-400 via-purple-400 to-fuchsia-400 blur-md will-change-transform"
      />
      {/* Flying Mindy Portrait */}
      <div
        ref={flyerRef}
        style={{
          width: activeFlight.size,
          height: activeFlight.size,
          transform: `translate3d(${activeFlight.startX}px, ${activeFlight.startY}px, 0)`,
        }}
        className="fixed top-0 left-0 rounded-full flex items-center justify-center shadow-[0_10px_28px_rgba(99,102,241,0.45)] ring-2 ring-white/90 will-change-transform"
      >
        <MindyGirlPortrait
          crewId="milo"
          size={activeFlight.size}
          state={activeFlight.portraitState}
          disableFlightAnchor
        />
      </div>
    </div>
  );
};

export default MindyAiOrbFlightOverlay;
