import React, { useEffect, useRef } from 'react';
import { IntroProps } from '../../registry/types';
import {
  attachResponsiveCanvas,
  IntroBrandGlyph,
  ReducedMotionIntroFrame,
  useIntroLifecycle,
} from '../shared/introMotion';

// 5 Fourier-harmonic silk wave ribbons (irrational frequency ratios avoid mechanical looping)
const SILK_RIBBONS = [
  { base: 0.14, a1: 26, a2: 12, a3: 5, k1: 0.0085, k2: 0.0172, k3: 0.031, s1: 2.1, s2: -1.4, s3: 2.9, ph: 0.0, c1: '#1e1b4b', c2: '#312e81', alpha: 0.96, edge: 'rgba(165,180,252,0.52)', glow: 'rgba(49,46,129,0.24)' },
  { base: 0.28, a1: 22, a2: 11, a3: 6, k1: 0.0098, k2: 0.0205, k3: 0.034, s1: -1.7, s2: 2.3, s3: -1.9, ph: 1.4, c1: '#3730a3', c2: '#6d28d9', alpha: 0.88, edge: 'rgba(196,181,253,0.68)', glow: 'rgba(109,40,217,0.26)' },
  { base: 0.44, a1: 19, a2: 10, a3: 5, k1: 0.0112, k2: 0.0221, k3: 0.039, s1: 2.6, s2: 1.3, s3: -2.5, ph: 2.8, c1: '#6366f1', c2: '#a855f7', alpha: 0.78, edge: 'rgba(125,211,252,0.72)', glow: 'rgba(168,85,247,0.28)' },
  { base: 0.61, a1: 16, a2: 9, a3: 4, k1: 0.0126, k2: 0.0247, k3: 0.042, s1: -2.2, s2: -1.8, s3: 2.1, ph: 4.1, c1: '#9333ea', c2: '#ec4899', alpha: 0.56, edge: 'rgba(249,168,212,0.62)', glow: 'rgba(236,72,153,0.26)' },
  { base: 0.79, a1: 13, a2: 7, a3: 3, k1: 0.0141, k2: 0.0273, k3: 0.048, s1: 1.9, s2: -2.6, s3: 1.6, ph: 5.5, c1: '#38bdf8', c2: '#c084fc', alpha: 0.38, edge: 'rgba(255,255,255,0.72)', glow: 'rgba(192,132,252,0.32)' },
] as const;

const DUST_MOTES = Array.from({ length: 24 }, (_, i) => ({
  x: ((i * 73) % 100) / 100,
  y: ((i * 37) % 100) / 100,
  r: 0.7 + (i % 3) * 0.55,
  vy: 0.04 + (i % 5) * 0.016,
  phase: i * 0.9,
}));

function easeInOutQuart(x: number): number {
  return x < 0.5 ? 8 * x * x * x * x : 1 - Math.pow(-2 * x + 2, 4) / 2;
}

const GradientWaveIntro: React.FC<IntroProps> = ({ config, onComplete }) => {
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

    const start = performance.now();

    const tick = (now: number) => {
      if (cancelled) return;
      const p = Math.min(1, (now - start) / effectiveDuration);
      const tSec = (now - start) / 1000;
      const w = width;
      const h = height;

      ctx.clearRect(0, 0, w, h);

      // Curtain vertical sweep upward from t=0.58 to t=1.0
      const sweepP = p <= 0.58 ? 0 : Math.min(1, (p - 0.58) / 0.42);
      const lift = easeInOutQuart(sweepP) * (h + 120);
      const globalAlpha = p > 0.85 ? Math.max(0, 1 - (p - 0.85) / 0.15) : 1;

      ctx.save();
      ctx.globalAlpha = globalAlpha;

      // Deep twilight base curtain with horizontal spectral drift
      const baseY = h - lift;
      if (baseY > 0) {
        const shift = Math.sin(tSec * 1.4) * w * 0.18;
        const bg = ctx.createLinearGradient(shift, 0, w - shift, Math.max(10, baseY));
        bg.addColorStop(0, '#0f172a');
        bg.addColorStop(0.32, '#1e1b4b');
        bg.addColorStop(0.66, '#4c1d95');
        bg.addColorStop(1, '#701a75');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, baseY);
      }

      // Draw 5 layered Fourier silk ribbons using lightweight layered glow strokes (no expensive shadowBlur)
      const step = Math.max(4, Math.floor(w / 90));
      SILK_RIBBONS.forEach((rb, idx) => {
        const layerLift = lift * (0.94 + idx * 0.045);
        const y0 = h * (rb.base + 0.08) - layerLift;
        const ampScale = 1 - sweepP * 0.35;

        const grad = ctx.createLinearGradient(0, y0 - 40, w, y0 + 180);
        grad.addColorStop(0, rb.c1);
        grad.addColorStop(0.55, rb.c2);
        grad.addColorStop(1, rb.c1);

        const pts: [number, number][] = [];
        for (let x = -step; x <= w + step; x += step) {
          const y =
            y0 +
            (Math.sin(x * rb.k1 + tSec * rb.s1 + rb.ph) * rb.a1 +
              Math.sin(x * rb.k2 + tSec * rb.s2 + rb.ph * 1.7) * rb.a2 +
              Math.sin(x * rb.k3 + tSec * rb.s3 + rb.ph * 0.6) * rb.a3) *
              ampScale;
          pts.push([x, y]);
        }

        ctx.beginPath();
        pts.forEach(([x, y], pi) => {
          if (pi === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.lineTo(w + step, 0);
        ctx.lineTo(-step, 0);
        ctx.closePath();

        ctx.save();
        ctx.globalAlpha = globalAlpha * rb.alpha * (1 - sweepP * 0.25);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();

        // Soft outer caustic glow stroke (GPU-friendly replacement for ctx.shadowBlur)
        ctx.beginPath();
        pts.forEach(([x, y], pi) => {
          if (pi === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = rb.glow;
        ctx.lineWidth = idx >= 2 ? 6.5 : 4;
        ctx.stroke();

        // Razor-thin luminous caustic crest hairline along exact wave contour
        ctx.strokeStyle = rb.edge;
        ctx.lineWidth = idx === SILK_RIBBONS.length - 1 ? 1.4 : 0.95;
        ctx.stroke();
      });

      // Subtle pearlescent dust motes rising across curtain
      for (const m of DUST_MOTES) {
        const mx = m.x * w + Math.sin(tSec * 1.8 + m.phase) * 9;
        const my = (((m.y - tSec * m.vy) % 1) + 1) % 1 * h - lift * 0.72;
        if (my < 0 || my > h) continue;
        const tw = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(tSec * 3.1 + m.phase));
        ctx.fillStyle = `rgba(255,255,255,${(tw * (1 - sweepP)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      if (p < 1) {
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
        background="linear-gradient(155deg, #0f172a 0%, #1e1b4b 38%, #4c1d95 72%, #701a75 100%)"
        isFading={isFading}
        glyphSize={34}
        subtitle="Clarity in Every Concept"
        emblemContainerStyle={{
          width: 70,
          height: 70,
          borderRadius: 22,
          background: 'rgba(255, 255, 255, 0.14)',
          border: '1px solid rgba(255, 255, 255, 0.42)',
        }}
        titleClassName="text-white font-extrabold text-xl tracking-[0.15em] uppercase"
      />
    );
  }

  const d = `${effectiveDuration}ms`;

  return (
    <div
      aria-hidden="true"
      data-intro-module="gradient"
      className="fixed inset-0 overflow-hidden pointer-events-none select-none"
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6">
        <div
          className="w-[70px] h-[70px] rounded-[22px] flex items-center justify-center mf-silk-logo"
          style={{
            animationDuration: d,
            background: 'rgba(255, 255, 255, 0.14)',
            border: '1px solid rgba(255, 255, 255, 0.42)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
            boxShadow: '0 18px 42px rgba(15,23,42,0.38), inset 0 1px 0 rgba(255,255,255,0.55)',
          }}
        >
          <IntroBrandGlyph size={34} className="text-white" />
        </div>
        <div className="flex flex-col items-center gap-1.5 text-center">
          <span
            className="text-white font-extrabold text-xl sm:text-2xl uppercase mf-silk-title"
            style={{
              animationDuration: d,
              textShadow: '0 2px 18px rgba(15,23,42,0.35)',
            }}
          >
            MindFlow
          </span>
          <div
            className="w-28 h-px mf-silk-rule"
            style={{
              animationDuration: d,
              background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.88), transparent)',
              transformOrigin: 'center',
            }}
          />
          <span
            className="text-slate-100/90 text-xs font-medium tracking-[0.16em] uppercase mf-silk-subtitle"
            style={{ animationDuration: d }}
          >
            Clarity in Every Concept
          </span>
        </div>
      </div>

      <style>{`
        .mf-silk-logo,
        .mf-silk-rule,
        .mf-silk-title,
        .mf-silk-subtitle {
          will-change: transform, opacity;
        }
        @media (prefers-reduced-motion: no-preference) {
          .mf-silk-logo {
            animation-name: mf-silk-logo;
            animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
            animation-fill-mode: forwards;
          }
          .mf-silk-rule {
            animation-name: mf-silk-rule;
            animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
            animation-fill-mode: forwards;
          }
          .mf-silk-title {
            animation-name: mf-silk-title;
            animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
            animation-fill-mode: forwards;
          }
          .mf-silk-subtitle {
            animation-name: mf-silk-subtitle;
            animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
            animation-fill-mode: forwards;
          }
        }
        @keyframes mf-silk-logo {
          0%   { opacity: 0; transform: translateY(18px) scale(0.86); filter: blur(4px); }
          26%  { opacity: 1; transform: translateY(0px) scale(1); filter: blur(0px); }
          66%  { opacity: 1; transform: translateY(-2px) scale(1.01); filter: blur(0px); }
          92%  { opacity: 0; transform: translateY(-26px) scale(0.95); filter: blur(3px); }
          100% { opacity: 0; }
        }
        @keyframes mf-silk-rule {
          0%, 16% { transform: scaleX(0); opacity: 0; }
          40%     { transform: scaleX(1); opacity: 0.9; }
          68%     { transform: scaleX(1); opacity: 0.85; }
          90%     { transform: scaleX(0.3); opacity: 0; }
          100%    { transform: scaleX(0); opacity: 0; }
        }
        @keyframes mf-silk-title {
          0%, 10% { opacity: 0; transform: translateY(14px); letter-spacing: 0.34em; }
          38%     { opacity: 1; transform: translateY(0px); letter-spacing: 0.15em; }
          68%     { opacity: 1; transform: translateY(-2px); letter-spacing: 0.15em; }
          92%     { opacity: 0; transform: translateY(-22px); letter-spacing: 0.22em; }
          100%    { opacity: 0; }
        }
        @keyframes mf-silk-subtitle {
          0%, 24% { opacity: 0; transform: translateY(8px); }
          48%     { opacity: 0.86; transform: translateY(0px); }
          70%     { opacity: 0.86; transform: translateY(0px); }
          92%     { opacity: 0; transform: translateY(-16px); }
          100%    { opacity: 0; }
        }
      `}</style>
    </div>
  );
};

export default GradientWaveIntro;
