import React, { useEffect, useRef } from 'react';
import { IntroProps } from '../../registry/types';
import {
  attachResponsiveCanvas,
  IntroBrandGlyph,
  ReducedMotionIntroFrame,
  useIntroLifecycle,
} from '../shared/introMotion';

const PHI = 1.61803398875;

const HARMONIC_WAVES = [
  { delay: 0.08, speed: 1.0, color: '255,255,255', width: 2.0, fillAlpha: 0.12 },
  { delay: 0.15, speed: 0.92, color: '196,181,253', width: 1.5, fillAlpha: 0.09 },
  { delay: 0.24, speed: 0.85, color: '125,211,252', width: 1.15, fillAlpha: 0.07 },
  { delay: 0.34, speed: 0.78, color: '255,255,255', width: 0.9, fillAlpha: 0.04 },
  { delay: 0.45, speed: 0.72, color: '167,139,250', width: 0.75, fillAlpha: 0.03 },
  { delay: 0.54, speed: 0.68, color: '240,171,252', width: 0.65, fillAlpha: 0.02 },
] as const;

function easeInOutQuint(x: number): number {
  return x < 0.5 ? 16 * x * x * x * x * x : 1 - Math.pow(-2 * x + 2, 5) / 2;
}

const MaterialRippleIntro: React.FC<IntroProps> = ({ config, onComplete }) => {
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
      const w = width;
      const h = height;
      const cx = w / 2;
      const cy = h / 2 - 14;
      const maxR = Math.hypot(w, h) * 0.62;

      ctx.clearRect(0, 0, w, h);

      // Quintic iris reveal radius originating from exact droplet impact
      const revealStart = 0.6;
      const revealP = p <= revealStart ? 0 : Math.min(1, (p - revealStart) / (1 - revealStart));
      const holeR = revealP > 0 ? easeInOutQuint(revealP) * (maxR * 1.18) : 0;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      if (holeR > 0.5) {
        ctx.arc(cx, cy, holeR, 0, Math.PI * 2, true);
      }
      ctx.clip('evenodd');

      // Luminous royal-indigo radial field
      const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, maxR * 1.15);
      bg.addColorStop(0, '#6366f1');
      bg.addColorStop(0.38, '#4f46e5');
      bg.addColorStop(0.75, '#3730a3');
      bg.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Delicate golden-ratio geometric compass reticle (12 precision ticks)
      const reticleAlpha =
        p < 0.12 ? p / 0.12 : p > 0.62 ? Math.max(0, 1 - (p - 0.62) / 0.25) : 1;
      const compassR = 46 * (1 + (PHI - 1) * Math.min(1, p * 1.4));
      const rot = p * Math.PI * 0.25;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.strokeStyle = `rgba(224,231,255,${(0.26 * reticleAlpha).toFixed(4)})`;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.arc(0, 0, compassR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, compassR * PHI, 0, Math.PI * 2);
      ctx.setLineDash([2, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      for (let i = 0; i < 12; i += 1) {
        const ang = (Math.PI * 2 * i) / 12;
        const inner = i % 3 === 0 ? compassR - 6 : compassR - 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
        ctx.lineTo(Math.cos(ang) * (compassR + 4), Math.sin(ang) * (compassR + 4));
        ctx.stroke();
      }
      ctx.restore();

      // 6 damped golden-ratio harmonic wavefronts with chromatic dispersion
      const expNorm = 1 - Math.exp(-3.1);
      for (const wv of HARMONIC_WAVES) {
        const local = (p - wv.delay) / (0.86 - wv.delay);
        if (local <= 0 || local >= 1.12) continue;
        const t = Math.min(1, local);
        const radius = 28 + ((1 - Math.exp(-3.1 * t)) / expNorm) * maxR * wv.speed;
        const damping = Math.exp(-2.1 * t) * Math.sin(Math.min(1, t * 4) * Math.PI * 0.5);

        const bandW = 14 + t * 22;
        const grad = ctx.createRadialGradient(
          cx,
          cy,
          Math.max(0, radius - bandW),
          cx,
          cy,
          radius + 2
        );
        grad.addColorStop(0, `rgba(${wv.color},0)`);
        grad.addColorStop(0.75, `rgba(${wv.color},${(wv.fillAlpha * damping).toFixed(4)})`);
        grad.addColorStop(1, `rgba(${wv.color},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 2, 0, Math.PI * 2);
        ctx.fill();

        // Chromatic cyan outer twin hairline
        ctx.strokeStyle = `rgba(125,211,252,${(0.32 * damping).toFixed(4)})`;
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 1.6, 0, Math.PI * 2);
        ctx.stroke();

        // Specular primary crest
        ctx.strokeStyle = `rgba(${wv.color},${(0.85 * damping).toFixed(4)})`;
        ctx.lineWidth = wv.width;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();

      // Specular optical meniscus ring along the expanding iris edge
      if (holeR > 2 && revealP < 0.98) {
        const edgeAlpha = (1 - revealP) * 0.9;
        ctx.strokeStyle = `rgba(224,231,255,${edgeAlpha.toFixed(3)})`;
        ctx.lineWidth = 2.0 * (1 - revealP * 0.6);
        ctx.beginPath();
        ctx.arc(cx, cy, holeR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(165,180,252,${(edgeAlpha * 0.45).toFixed(3)})`;
        ctx.lineWidth = 8 * (1 - revealP * 0.7);
        ctx.beginPath();
        ctx.arc(cx, cy, holeR + 4, 0, Math.PI * 2);
        ctx.stroke();
      }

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
        background="radial-gradient(circle at 50% 48%, #6366f1 0%, #4f46e5 45%, #1e1b4b 100%)"
        isFading={isFading}
        glyphSize={34}
        glyphClassName="text-indigo-600"
        emblemContainerStyle={{
          width: 72,
          height: 72,
          borderRadius: '50%',
          background: 'linear-gradient(145deg, #ffffff 0%, #f1f5ff 62%, #e0e7ff 100%)',
          border: '1px solid rgba(255, 255, 255, 0.92)',
          boxShadow: '0 14px 36px rgba(49, 46, 129, 0.26)',
        }}
        titleClassName="text-white font-extrabold text-xl tracking-[0.06em]"
      />
    );
  }

  const d = `${effectiveDuration}ms`;

  return (
    <div
      aria-hidden="true"
      data-intro-module="ripple"
      className="fixed inset-0 overflow-hidden pointer-events-none select-none"
    >
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6">
        <div
          className="relative flex items-center justify-center mf-ripple-droplet"
          style={{ animationDuration: d }}
        >
          <div
            className="absolute w-[88px] h-[88px] rounded-full mf-ripple-shadow"
            style={{
              animationDuration: d,
              background: 'radial-gradient(circle, rgba(79,70,229,0.28), transparent 70%)',
            }}
          />
          <div
            className="relative w-[72px] h-[72px] rounded-full flex items-center justify-center"
            style={{
              background: 'linear-gradient(145deg, #ffffff 0%, #f1f5ff 62%, #e0e7ff 100%)',
              border: '1px solid rgba(255, 255, 255, 0.92)',
              boxShadow:
                '0 14px 36px rgba(49,46,129,0.26), inset 0 2px 4px rgba(255,255,255,0.95), inset 0 -4px 8px rgba(99,102,241,0.14)',
            }}
          >
            <IntroBrandGlyph size={34} className="text-indigo-600" />
          </div>
        </div>
        <span
          className="text-white font-extrabold text-xl sm:text-2xl mf-ripple-wordmark"
          style={{
            animationDuration: d,
            textShadow: '0 2px 14px rgba(30,27,75,0.45)',
          }}
        >
          MindFlow
        </span>
      </div>

      <style>{`
        .mf-ripple-droplet,
        .mf-ripple-shadow,
        .mf-ripple-wordmark {
          will-change: transform, opacity;
        }
        @media (prefers-reduced-motion: no-preference) {
          .mf-ripple-shadow {
            animation-name: mf-ripple-drop-shadow;
            animation-timing-function: ease-out;
            animation-fill-mode: forwards;
          }
          .mf-ripple-droplet {
            animation-name: mf-ripple-droplet-emblem;
            animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
            animation-fill-mode: forwards;
          }
          .mf-ripple-wordmark {
            animation-name: mf-ripple-wordmark;
            animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
            animation-fill-mode: forwards;
          }
        }
        @keyframes mf-ripple-drop-shadow {
          0%   { transform: scale(0.5); opacity: 0; }
          14%  { transform: scale(1.06); opacity: 0.45; }
          24%  { transform: scale(0.92); opacity: 0.7; }
          38%  { transform: scale(1.22); opacity: 0.25; }
          62%  { transform: scale(2.1); opacity: 0; }
          100% { transform: scale(2.4); opacity: 0; }
        }
        @keyframes mf-ripple-droplet-emblem {
          0%   { transform: translateY(-22px) scale(0.76); opacity: 0; }
          13%  { transform: translateY(0px) scale(1.04, 0.96); opacity: 1; }
          19%  { transform: translateY(2px) scale(0.92, 1.08); opacity: 1; }
          27%  { transform: translateY(-2px) scale(1.03, 0.98); opacity: 1; }
          38%  { transform: translateY(0px) scale(1, 1); opacity: 1; }
          66%  { transform: translateY(0px) scale(0.96); opacity: 1; }
          82%  { transform: translateY(0px) scale(1.16); opacity: 0; }
          100% { transform: translateY(0px) scale(1.24); opacity: 0; }
        }
        @keyframes mf-ripple-wordmark {
          0%, 24% { opacity: 0; transform: translateY(10px); letter-spacing: 0.18em; }
          46%     { opacity: 1; transform: translateY(0px); letter-spacing: 0.06em; }
          72%     { opacity: 1; transform: translateY(0px); letter-spacing: 0.06em; }
          88%     { opacity: 0; transform: translateY(-6px); letter-spacing: 0.1em; }
          100%    { opacity: 0; }
        }
      `}</style>
    </div>
  );
};

export default MaterialRippleIntro;
