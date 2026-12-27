import React, { useEffect, useRef } from 'react';
import { IntroProps } from '../../registry/types';
import {
  attachResponsiveCanvas,
  IntroBrandGlyph,
  ReducedMotionIntroFrame,
  useIntroLifecycle,
} from '../shared/introMotion';

const SPARK_PALETTE = ['#818cf8', '#a855f7', '#38bdf8', '#f472b6', '#fbbf24', '#ffffff'] as const;

interface Spark {
  angle: number;
  speedNorm: number;
  radius: number;
  color: string;
}

function createSparks(): Spark[] {
  return Array.from({ length: 64 }, (_, i) => ({
    angle: (Math.PI * 2 * i) / 64 + (Math.random() - 0.5) * 0.25,
    speedNorm: 0.36 + Math.random() * 0.62,
    radius: 2 + Math.random() * 3.2,
    color: SPARK_PALETTE[i % SPARK_PALETTE.length],
  }));
}

const LogoExplosionIntro: React.FC<IntroProps> = ({ config, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { prefersReducedMotion, effectiveDuration, isFading } = useIntroLifecycle({
    duration: config.duration,
    onComplete,
  });

  useEffect(() => {
    if (prefersReducedMotion) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let width = 1;
    let height = 1;
    let ctxRef: CanvasRenderingContext2D | null = null;
    let rafId: number | null = null;
    let cancelled = false;

    const detach = attachResponsiveCanvas(canvas, (w, h, ctx) => {
      width = w;
      height = h;
      ctxRef = ctx;
    });

    const ctx = ctxRef;
    if (!ctx) {
      return detach;
    }

    const sparks = createSparks();
    const start = performance.now();
    const burstAt = effectiveDuration * 0.46;
    const burstWindow = Math.max(1, effectiveDuration - burstAt);

    const tick = (now: number) => {
      if (cancelled) return;
      const elapsed = now - start;
      const w = width;
      const h = height;
      const cx = w / 2;
      const cy = h / 2;
      const maxReach = Math.hypot(w, h) * 0.52;

      ctx.clearRect(0, 0, w, h);

      if (elapsed >= burstAt) {
        const t = Math.min(1, (elapsed - burstAt) / burstWindow);
        // Smooth ease-out displacement makes motion identical on 60Hz/90Hz/120Hz displays
        const eased = 1 - Math.pow(1 - t, 2.2);
        const alpha = Math.max(0, 1 - t * 1.15);

        ctx.save();
        ctx.globalAlpha = alpha;
        for (const s of sparks) {
          const dist = eased * s.speedNorm * maxReach;
          const x = cx + Math.cos(s.angle) * dist;
          const y = cy + Math.sin(s.angle) * dist;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(0.5, s.radius * (1 - t * 0.4)), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      if (elapsed < effectiveDuration) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      detach();
    };
  }, [effectiveDuration, prefersReducedMotion]);

  if (prefersReducedMotion) {
    return (
      <ReducedMotionIntroFrame
        background="radial-gradient(circle at center, #1e1b4b 0%, #020617 75%)"
        isFading={isFading}
        glyphSize={38}
        emblemContainerStyle={{
          width: 76,
          height: 76,
          borderRadius: 24,
          background: 'linear-gradient(135deg, #6366f1, #ec4899)',
          boxShadow: '0 0 36px rgba(99, 102, 241, 0.5)',
        }}
      />
    );
  }

  const d = `${effectiveDuration}ms`;

  return (
    <div
      aria-hidden="true"
      data-intro-module="logo-explosion"
      className="fixed inset-0 overflow-hidden pointer-events-none select-none mf-explode-fade"
      style={{
        animationDuration: d,
        background: 'radial-gradient(circle at center, #1e1b4b 0%, #020617 75%)',
      }}
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />
      <div
        className="absolute top-1/2 left-1/2 w-[60px] h-[60px] rounded-full border-[3px] border-indigo-300 mf-explode-shockwave"
        style={{ animationDuration: d }}
      />
      <div
        className="absolute inset-0 flex items-center justify-center mf-explode-core"
        style={{ animationDuration: d }}
      >
        <div
          className="w-[76px] h-[76px] rounded-3xl flex items-center justify-center"
          style={{
            background: 'linear-gradient(135deg, #6366f1, #ec4899)',
            boxShadow: '0 0 40px rgba(99, 102, 241, 0.75)',
          }}
        >
          <IntroBrandGlyph size={38} className="text-white" />
        </div>
      </div>

      <style>{`
        .mf-explode-fade,
        .mf-explode-core,
        .mf-explode-shockwave {
          will-change: transform, opacity;
        }
        @media (prefers-reduced-motion: no-preference) {
          .mf-explode-fade {
            animation-name: mf-explode-fade;
            animation-timing-function: ease-out;
            animation-fill-mode: forwards;
          }
          .mf-explode-core {
            animation-name: mf-explode-core;
            animation-timing-function: cubic-bezier(0.34, 1.4, 0.64, 1);
            animation-fill-mode: forwards;
          }
          .mf-explode-shockwave {
            animation-name: mf-explode-shockwave;
            animation-timing-function: ease-out;
            animation-fill-mode: forwards;
          }
        }
        @keyframes mf-explode-core {
          0%   { transform: scale(0.45) rotate(-18deg); opacity: 0; }
          24%  { transform: scale(1.1) rotate(0deg); opacity: 1; }
          48%  { transform: scale(0.92); opacity: 1; }
          58%  { transform: scale(1.45); opacity: 0; }
          100% { transform: scale(1.5); opacity: 0; }
        }
        @keyframes mf-explode-fade {
          0%, 58% { opacity: 1; }
          100%    { opacity: 0; }
        }
        @keyframes mf-explode-shockwave {
          0%, 44% { transform: translate(-50%, -50%) scale(0.1); opacity: 0; }
          48%     { opacity: 0.9; }
          100%    { transform: translate(-50%, -50%) scale(12); opacity: 0; }
        }
      `}</style>
    </div>
  );
};

export default LogoExplosionIntro;
