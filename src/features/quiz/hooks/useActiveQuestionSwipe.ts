import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type React from 'react';
import { triggerHaptic } from '@/lib/haptics';

export interface UseActiveQuestionSwipeOptions {
  /** Unique identifier of the active question so track transform resets on question switch. */
  activeKey: string;
  /** Whether swiping right to the previous question is allowed. */
  canSwipePrev: boolean;
  /** Whether swiping left to the next question is allowed. */
  canSwipeNext: boolean;
  /** Callback fired after committing a slide to the previous question. */
  onPrev: () => void;
  /** Callback fired after committing a slide to the next question. */
  onNext: () => void;
  /** Optional callback when a deliberate forward swipe is blocked (e.g. unanswered in Learning Mode). */
  onBlockedNext?: () => void;
  /** Disables swipe tracking (e.g., when a modal/pause overlay is open). */
  disabled?: boolean;
  /** Optional key (e.g. answered/language state) to re-tag horizontal overflow elements. */
  contentVersion?: string | number;
}

const AXIS_LOCK_THRESHOLD_PX = 8;
const VERTICAL_BIAS_RATIO = 1.15;
const EDGE_RUBBER_BAND_FACTOR = 0.28;
const COMMIT_WIDTH_RATIO = 0.2;
const FLICK_VELOCITY_PX_PER_MS = 0.4;
const TRANSITION_DURATION_MS = 260;
const TRANSITION_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Shared 1:1 GPU-composited (`translate3d`) horizontal swipe physics hook for active
 * quiz & CBT runners (`LearningSession`, `BpscDefaultExamShell`, `TcsIonExamShell`,
 * `EduquityExamShell`), matching `UnifiedSolutionViewerView` gesture feel (`DEC-0012`).
 */
export function useActiveQuestionSwipe({
  activeKey,
  canSwipePrev,
  canSwipeNext,
  onPrev,
  onNext,
  onBlockedNext,
  disabled = false,
  contentVersion,
}: UseActiveQuestionSwipeOptions) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const activePanelRef = useRef<HTMLDivElement | null>(null);
  const transitionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const isAnimatingRef = useRef<boolean>(false);

  const onPrevRef = useRef(onPrev);
  const onNextRef = useRef(onNext);
  const onBlockedNextRef = useRef(onBlockedNext);
  onPrevRef.current = onPrev;
  onNextRef.current = onNext;
  onBlockedNextRef.current = onBlockedNext;

  const swipeRef = useRef<{
    startX: number;
    startY: number;
    startTime: number;
    locked: 'x' | 'y' | null;
    ignore: boolean;
    dx: number;
    dy: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
      if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  useLayoutEffect(() => {
    isAnimatingRef.current = false;
    if (transitionTimeoutRef.current) {
      clearTimeout(transitionTimeoutRef.current);
      transitionTimeoutRef.current = null;
    }
    if (trackRef.current) {
      trackRef.current.style.transition = 'none';
      trackRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  }, [activeKey]);

  // Mark overflowing KaTeX blocks and tables so native horizontal pan takes precedence over slide swipe
  useEffect(() => {
    if (!activePanelRef.current) return;
    const nodes = activePanelRef.current.querySelectorAll('.katex-display, table');
    nodes.forEach((node) => {
      node.setAttribute('data-h-rail', 'true');
      node.classList.add('touch-pan-x');
    });
  }, [activeKey, contentVersion]);

  const applyTrackOffset = useCallback((offsetPx: number) => {
    if (!trackRef.current) return;
    const update = () => {
      if (trackRef.current) {
        trackRef.current.style.transition = 'none';
        trackRef.current.style.transform = `translate3d(${offsetPx}px, 0px, 0px)`;
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafIdRef.current);
      }
      rafIdRef.current = requestAnimationFrame(update);
    } else {
      update();
    }
  }, []);

  const cancelPendingOffsetRaf = useCallback(() => {
    if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const commitSlideTo = useCallback((direction: -1 | 1) => {
    const canMove = direction === -1 ? canSwipeNext : canSwipePrev;
    if (!canMove) return;

    cancelPendingOffsetRaf();

    const triggerTarget = () => {
      if (direction === -1) {
        onNextRef.current();
      } else {
        onPrevRef.current();
      }
    };

    const track = trackRef.current;
    const width = viewportRef.current?.clientWidth || track?.clientWidth || 0;

    if (!track || width <= 0 || prefersReducedMotion()) {
      triggerTarget();
      return;
    }

    if (isAnimatingRef.current) return;
    isAnimatingRef.current = true;
    track.style.transition = `transform ${TRANSITION_DURATION_MS}ms ${TRANSITION_EASING}`;
    track.style.transform = `translate3d(${direction * width}px, 0px, 0px)`;

    let finished = false;
    const onTransitionEnd = (e: TransitionEvent) => {
      if (e.target !== track || e.propertyName !== 'transform') return;
      finalize();
    };
    const finalize = () => {
      if (finished) return;
      finished = true;
      if (transitionTimeoutRef.current) {
        clearTimeout(transitionTimeoutRef.current);
        transitionTimeoutRef.current = null;
      }
      track.removeEventListener('transitionend', onTransitionEnd);
      isAnimatingRef.current = false;
      triggerTarget();
    };

    track.addEventListener('transitionend', onTransitionEnd);
    transitionTimeoutRef.current = setTimeout(finalize, TRANSITION_DURATION_MS + 40);
  }, [canSwipeNext, canSwipePrev, cancelPendingOffsetRaf]);

  const handleTouchStart = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      if (disabled || e.touches.length !== 1 || isAnimatingRef.current) return;
      const target = e.target as HTMLElement | null;
      const hContainer = target?.closest(
        '[data-h-rail="true"], .katex-display, pre, table'
      ) as HTMLElement | null;
      const hasHorizontalOverflow = Boolean(
        hContainer && hContainer.scrollWidth > hContainer.clientWidth + 2
      );
      const isFormField = Boolean(
        target?.closest('input, textarea, select, [contenteditable="true"]')
      );
      const shouldIgnore = hasHorizontalOverflow || isFormField;
      const measuredWidth =
        viewportRef.current?.clientWidth ||
        trackRef.current?.clientWidth ||
        (typeof window !== 'undefined' ? window.innerWidth : 360) ||
        360;

      swipeRef.current = {
        startX: e.touches[0].clientX,
        startY: e.touches[0].clientY,
        startTime: typeof performance !== 'undefined' ? performance.now() : Date.now(),
        locked: null,
        ignore: shouldIgnore,
        dx: 0,
        dy: 0,
        width: measuredWidth,
      };
    },
    [disabled]
  );

  const handleTouchMove = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const st = swipeRef.current;
      if (!st || st.ignore || disabled || e.touches.length !== 1) return;

      const rawDx = e.touches[0].clientX - st.startX;
      const rawDy = e.touches[0].clientY - st.startY;
      st.dx = rawDx;
      st.dy = rawDy;

      if (!st.locked) {
        if (
          Math.abs(rawDx) < AXIS_LOCK_THRESHOLD_PX &&
          Math.abs(rawDy) < AXIS_LOCK_THRESHOLD_PX
        ) {
          return;
        }
        if (Math.abs(rawDy) * VERTICAL_BIAS_RATIO > Math.abs(rawDx)) {
          st.locked = 'y';
          return;
        }
        st.locked = 'x';
      }

      if (st.locked !== 'x') return;

      let effectiveDx = rawDx;
      if ((rawDx > 0 && !canSwipePrev) || (rawDx < 0 && !canSwipeNext)) {
        effectiveDx = rawDx * EDGE_RUBBER_BAND_FACTOR;
      }
      applyTrackOffset(effectiveDx);
    },
    [applyTrackOffset, canSwipeNext, canSwipePrev, disabled]
  );

  const snapBackToOrigin = useCallback(() => {
    cancelPendingOffsetRaf();
    if (trackRef.current) {
      const hasWidth = (viewportRef.current?.clientWidth || trackRef.current?.clientWidth || 0) > 0;
      trackRef.current.style.transition =
        hasWidth && !prefersReducedMotion()
          ? `transform ${TRANSITION_DURATION_MS}ms ${TRANSITION_EASING}`
          : 'none';
      trackRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  }, [cancelPendingOffsetRaf]);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const st = swipeRef.current;
      swipeRef.current = null;
      if (!st || st.ignore || st.locked === 'y') return;

      const endX = e.changedTouches[0]?.clientX ?? st.startX + st.dx;
      const endY = e.changedTouches[0]?.clientY ?? st.startY + st.dy;
      const dx = endX - st.startX;
      const dy = endY - st.startY;
      const elapsed = Math.max(
        1,
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - st.startTime
      );
      const velocity = dx / elapsed;
      const width = st.width || 360;

      const hasHorizontalIntent =
        st.locked === 'x' ||
        (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * VERTICAL_BIAS_RATIO);

      const wantsNext =
        hasHorizontalIntent &&
        (dx <= -width * COMMIT_WIDTH_RATIO ||
          (dx < -24 && velocity <= -FLICK_VELOCITY_PX_PER_MS));

      const wantsPrev =
        hasHorizontalIntent &&
        (dx >= width * COMMIT_WIDTH_RATIO ||
          (dx > 24 && velocity >= FLICK_VELOCITY_PX_PER_MS));

      if (wantsNext) {
        if (canSwipeNext) {
          triggerHaptic('light');
          commitSlideTo(-1);
          return;
        }
        onBlockedNextRef.current?.();
      }

      if (wantsPrev && canSwipePrev) {
        triggerHaptic('light');
        commitSlideTo(1);
        return;
      }

      snapBackToOrigin();
    },
    [canSwipeNext, canSwipePrev, commitSlideTo, snapBackToOrigin]
  );

  const handleTouchCancel = useCallback(() => {
    swipeRef.current = null;
    cancelPendingOffsetRaf();
    snapBackToOrigin();
  }, [cancelPendingOffsetRaf, snapBackToOrigin]);

  return {
    viewportRef,
    trackRef,
    activePanelRef,
    commitSlideTo,
    touchHandlers: {
      onTouchStart: handleTouchStart,
      onTouchMove: handleTouchMove,
      onTouchEnd: handleTouchEnd,
      onTouchCancel: handleTouchCancel,
    },
  };
}
