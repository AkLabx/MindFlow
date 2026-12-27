import React, { useEffect, useRef, useState } from 'react';
import { SMOOTH_BRAIN_PATHS } from '@/components/brand/brandTokens';

export const DEFAULT_INTRO_DURATION_MS = 2200;
export const REDUCED_MOTION_MAX_DURATION_MS = 600;
export const REDUCED_MOTION_FADE_MS = 180;

/**
 * Normalizes intro duration into a sane finite range (500–6000ms).
 */
export function getSafeIntroDuration(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) {
    return DEFAULT_INTRO_DURATION_MS;
  }
  return Math.min(6000, Math.max(500, Math.round(duration)));
}

/**
 * SSR/jsdom-safe prefers-reduced-motion hook with live change listener.
 */
export function usePrefersReducedMotion(): boolean {
  const [prefersReduced, setPrefersReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReduced(mq.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersReduced(event.matches);
    };

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    if (typeof mq.addListener === 'function') {
      mq.addListener(handleChange);
      return () => mq.removeListener(handleChange);
    }
    return undefined;
  }, []);

  return prefersReduced;
}

interface UseIntroLifecycleOptions {
  duration: number;
  onComplete: () => void;
}

interface IntroLifecycleState {
  prefersReducedMotion: boolean;
  effectiveDuration: number;
  isFading: boolean;
  onCompleteRef: React.MutableRefObject<() => void>;
}

/**
 * Manages stable `onComplete` ref, reduced-motion duration cap (`<= 600ms`),
 * gentle reduced-motion fade state, and guaranteed `setTimeout` completion
 * even when tabs are backgrounded and `requestAnimationFrame` is throttled.
 */
export function useIntroLifecycle({
  duration,
  onComplete,
}: UseIntroLifecycleOptions): IntroLifecycleState {
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const prefersReducedMotion = usePrefersReducedMotion();
  const safeDuration = getSafeIntroDuration(duration);
  const effectiveDuration = prefersReducedMotion
    ? Math.min(safeDuration, REDUCED_MOTION_MAX_DURATION_MS)
    : safeDuration;

  const [isFading, setIsFading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let didComplete = false;
    setIsFading(false);

    const fadeDelay = Math.max(0, effectiveDuration - REDUCED_MOTION_FADE_MS);
    const fadeTimer = prefersReducedMotion
      ? window.setTimeout(() => {
          if (!cancelled) {
            setIsFading(true);
          }
        }, fadeDelay)
      : undefined;

    const completeTimer = window.setTimeout(() => {
      if (cancelled || didComplete) return;
      didComplete = true;
      onCompleteRef.current();
    }, effectiveDuration);

    return () => {
      cancelled = true;
      if (fadeTimer !== undefined) {
        window.clearTimeout(fadeTimer);
      }
      window.clearTimeout(completeTimer);
    };
  }, [effectiveDuration, prefersReducedMotion]);

  return {
    prefersReducedMotion,
    effectiveDuration,
    isFading,
    onCompleteRef,
  };
}

/**
 * Attaches DPR-clamped (`<= 2`) responsive sizing with `ResizeObserver`
 * (falling back to `window.resize`) and releases GPU backing buffer on cleanup.
 */
export function attachResponsiveCanvas(
  canvas: HTMLCanvasElement,
  onResize: (width: number, height: number, ctx: CanvasRenderingContext2D) => void
): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return () => {
      canvas.width = 0;
      canvas.height = 0;
    };
  }

  const measure = () => {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(1, rect.width || (typeof window !== 'undefined' ? window.innerWidth : 1));
    const height = Math.max(1, rect.height || (typeof window !== 'undefined' ? window.innerHeight : 1));
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
    const pixelWidth = Math.max(1, Math.floor(width * dpr));
    const pixelHeight = Math.max(1, Math.floor(height * dpr));

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    onResize(width, height, ctx);
  };

  measure();

  let observer: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure);
    observer.observe(canvas);
  }
  window.addEventListener('resize', measure);

  return () => {
    if (observer) {
      observer.disconnect();
    }
    window.removeEventListener('resize', measure);
    if (typeof ctx.setTransform === 'function') {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    if (typeof ctx.clearRect === 'function') {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    // Release GPU backing memory on low-RAM Android WebView devices
    canvas.width = 0;
    canvas.height = 0;
  };
}

/**
 * Canonical MindFlow smooth brain emblem inheriting `currentColor`.
 * Avoids `BrandLogo` hardcoded indigo text class when `showSquircle={false}`.
 */
export const IntroBrandGlyph: React.FC<{ size: number; className?: string }> = ({
  size,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d={SMOOTH_BRAIN_PATHS.leftLobe} />
    <path d={SMOOTH_BRAIN_PATHS.rightLobe} />
  </svg>
);

interface ReducedMotionIntroFrameProps {
  background: string;
  isFading: boolean;
  emblemContainerStyle: React.CSSProperties;
  glyphClassName?: string;
  glyphSize?: number;
  titleClassName?: string;
  subtitle?: string;
  subtitleClassName?: string;
}

/**
 * Static branded frame rendered when `prefers-reduced-motion: reduce` is active.
 * Zero `requestAnimationFrame`, zero blur/scale/rotation/particle effects.
 */
export const ReducedMotionIntroFrame: React.FC<ReducedMotionIntroFrameProps> = ({
  background,
  isFading,
  emblemContainerStyle,
  glyphClassName = 'text-white',
  glyphSize = 36,
  titleClassName = 'text-white font-black text-2xl tracking-tight',
  subtitle,
  subtitleClassName = 'text-white/80 text-xs font-semibold tracking-[0.14em] uppercase',
}) => (
  <div
    aria-hidden="true"
    data-reduced-motion="true"
    className="fixed inset-0 overflow-hidden pointer-events-none select-none flex flex-col items-center justify-center gap-3 px-6"
    style={{
      background,
      opacity: isFading ? 0 : 1,
      transition: `opacity ${REDUCED_MOTION_FADE_MS}ms ease-out`,
    }}
  >
    <div
      className="flex items-center justify-center"
      style={emblemContainerStyle}
    >
      <IntroBrandGlyph size={glyphSize} className={glyphClassName} />
    </div>
    <div className="flex flex-col items-center gap-1 text-center">
      <span className={titleClassName}>MindFlow</span>
      {subtitle && <span className={subtitleClassName}>{subtitle}</span>}
    </div>
  </div>
);
