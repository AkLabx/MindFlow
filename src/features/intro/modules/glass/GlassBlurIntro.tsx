import React from 'react';
import { IntroProps } from '../../registry/types';
import {
  IntroBrandGlyph,
  ReducedMotionIntroFrame,
  useIntroLifecycle,
} from '../shared/introMotion';

const GlassBlurIntro: React.FC<IntroProps> = ({ config, onComplete }) => {
  const { prefersReducedMotion, effectiveDuration, isFading } = useIntroLifecycle({
    duration: config.duration,
    onComplete,
  });

  if (prefersReducedMotion) {
    return (
      <ReducedMotionIntroFrame
        background="rgba(15, 23, 42, 0.92)"
        isFading={isFading}
        glyphSize={32}
        subtitle="Frosted Clarity"
        emblemContainerStyle={{
          width: 64,
          height: 64,
          borderRadius: 20,
          background: 'linear-gradient(135deg, #4f46e5, #9333ea)',
        }}
        titleClassName="text-white font-extrabold text-xl tracking-[0.04em]"
      />
    );
  }

  const d = `${effectiveDuration}ms`;

  return (
    <div
      aria-hidden="true"
      data-intro-module="glass"
      className="fixed inset-0 overflow-hidden pointer-events-none select-none flex items-center justify-center px-6 mf-glass-curtain"
      style={{ animationDuration: d }}
    >
      <div
        className="relative overflow-hidden px-8 py-7 rounded-[28px] flex flex-col items-center gap-3 shadow-2xl mf-glass-card"
        style={{
          animationDuration: d,
          background: 'rgba(255, 255, 255, 0.14)',
          border: '1px solid rgba(255, 255, 255, 0.38)',
        }}
      >
        <div
          className="absolute inset-y-0 left-0 w-[55%] mf-glass-sheen"
          style={{ animationDuration: d }}
        />
        <div
          className="relative w-14 h-14 rounded-2xl flex items-center justify-center"
          style={{ background: 'linear-gradient(135deg, #4f46e5, #9333ea)' }}
        >
          <IntroBrandGlyph size={28} className="text-white" />
        </div>
        <div className="relative text-center">
          <p className="text-white font-extrabold text-xl tracking-[0.04em]">
            MindFlow
          </p>
          <p className="text-white/80 text-xs font-semibold mt-0.5">
            Frosted Clarity
          </p>
        </div>
      </div>

      <style>{`
        .mf-glass-curtain {
          background: rgba(15, 23, 42, 0.72);
          backdrop-filter: blur(26px) saturate(150%);
          -webkit-backdrop-filter: blur(26px) saturate(150%);
          will-change: opacity, backdrop-filter;
        }
        .mf-glass-card {
          will-change: transform, opacity;
        }
        .mf-glass-sheen {
          background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.45), transparent);
          transform: translateX(-140%) skewX(-22deg);
          will-change: transform;
        }
        @media (prefers-reduced-motion: no-preference) {
          .mf-glass-curtain {
            animation-name: mf-glass-clear;
            animation-timing-function: cubic-bezier(0.4, 0, 0.2, 1);
            animation-fill-mode: forwards;
          }
          .mf-glass-card {
            animation-name: mf-glass-card-float;
            animation-timing-function: ease-in-out;
            animation-fill-mode: forwards;
          }
          .mf-glass-sheen {
            animation-name: mf-glass-sheen;
            animation-timing-function: ease-in-out;
            animation-fill-mode: forwards;
          }
        }
        @keyframes mf-glass-clear {
          0%   { backdrop-filter: blur(26px) saturate(150%); -webkit-backdrop-filter: blur(26px) saturate(150%); background: rgba(15, 23, 42, 0.72); opacity: 1; }
          45%  { backdrop-filter: blur(18px) saturate(140%); -webkit-backdrop-filter: blur(18px) saturate(140%); background: rgba(30, 27, 75, 0.50); opacity: 1; }
          100% { backdrop-filter: blur(0px) saturate(100%); -webkit-backdrop-filter: blur(0px) saturate(100%); background: rgba(30, 27, 75, 0); opacity: 0; }
        }
        @keyframes mf-glass-card-float {
          0%   { opacity: 0; transform: translateY(18px) scale(0.94); }
          25%  { opacity: 1; transform: translateY(0) scale(1); }
          68%  { opacity: 1; transform: translateY(0) scale(1.02); }
          100% { opacity: 0; transform: translateY(-10px) scale(1.08); }
        }
        @keyframes mf-glass-sheen {
          0%   { transform: translateX(-140%) skewX(-22deg); }
          60%  { transform: translateX(280%) skewX(-22deg); }
          100% { transform: translateX(280%) skewX(-22deg); }
        }
      `}</style>
    </div>
  );
};

export default GlassBlurIntro;
