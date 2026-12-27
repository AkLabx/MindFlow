import React from 'react';
import { IntroProps } from '../../registry/types';
import {
  IntroBrandGlyph,
  ReducedMotionIntroFrame,
  useIntroLifecycle,
} from '../shared/introMotion';

const LiquidMorphIntro: React.FC<IntroProps> = ({ config, onComplete }) => {
  const { prefersReducedMotion, effectiveDuration, isFading } = useIntroLifecycle({
    duration: config.duration,
    onComplete,
  });

  if (prefersReducedMotion) {
    return (
      <ReducedMotionIntroFrame
        background="linear-gradient(145deg, #1e1b4b 0%, #312e81 100%)"
        isFading={isFading}
        emblemContainerStyle={{
          width: 76,
          height: 76,
          borderRadius: 24,
          background: 'rgba(255, 255, 255, 0.16)',
          border: '1.5px solid rgba(255, 255, 255, 0.42)',
        }}
      />
    );
  }

  const d = `${effectiveDuration}ms`;

  return (
    <div
      aria-hidden="true"
      data-intro-module="liquid"
      className="fixed inset-0 overflow-hidden pointer-events-none select-none mf-liquid-bg"
      style={{ animationDuration: d }}
    >
      <div
        className="mf-liquid-blob mf-liquid-blob-a"
        style={{ animationDuration: d }}
      />
      <div
        className="mf-liquid-blob mf-liquid-blob-b"
        style={{ animationDuration: d }}
      />
      <div
        className="fixed inset-0 flex flex-col items-center justify-center gap-3 px-6 mf-liquid-logo"
        style={{ animationDuration: d }}
      >
        <div
          className="w-[76px] h-[76px] rounded-3xl flex items-center justify-center shadow-2xl"
          style={{
            background: 'rgba(255, 255, 255, 0.18)',
            border: '1.5px solid rgba(255, 255, 255, 0.45)',
            backdropFilter: 'blur(10px)',
            WebkitBackdropFilter: 'blur(10px)',
          }}
        >
          <IntroBrandGlyph size={38} className="text-white" />
        </div>
        <span className="text-white font-black text-2xl sm:text-3xl tracking-tight">
          MindFlow
        </span>
      </div>

      <style>{`
        .mf-liquid-bg {
          background: linear-gradient(145deg, #1e1b4b 0%, #312e81 100%);
          will-change: opacity;
        }
        .mf-liquid-blob {
          position: absolute;
          width: 130vmax;
          height: 130vmax;
          border-radius: 50%;
          will-change: transform, opacity;
        }
        .mf-liquid-blob-a {
          top: -35vmax;
          left: -35vmax;
          background: radial-gradient(circle, #818cf8 0%, #4f46e5 55%, transparent 72%);
          opacity: 0.9;
        }
        .mf-liquid-blob-b {
          bottom: -35vmax;
          right: -35vmax;
          background: radial-gradient(circle, #e879f9 0%, #a855f7 52%, transparent 72%);
          opacity: 0.85;
        }
        @media (prefers-reduced-motion: no-preference) {
          .mf-liquid-bg {
            animation-name: mf-liquid-fade-bg;
            animation-timing-function: ease-in-out;
            animation-fill-mode: forwards;
          }
          .mf-liquid-blob-a {
            animation-name: mf-liquid-blob-a;
            animation-timing-function: cubic-bezier(0.45, 0, 0.2, 1);
            animation-fill-mode: forwards;
          }
          .mf-liquid-blob-b {
            animation-name: mf-liquid-blob-b;
            animation-timing-function: cubic-bezier(0.45, 0, 0.2, 1);
            animation-fill-mode: forwards;
          }
          .mf-liquid-logo {
            animation-name: mf-liquid-logo;
            animation-timing-function: cubic-bezier(0.34, 1.3, 0.64, 1);
            animation-fill-mode: forwards;
          }
        }
        @keyframes mf-liquid-blob-a {
          0%   { transform: translate(-18%, -16%) scale(1.2); border-radius: 42% 58% 63% 37% / 41% 44% 56% 59%; }
          45%  { transform: translate(8%, 10%) scale(1.02); border-radius: 62% 38% 45% 55% / 58% 60% 40% 42%; }
          100% { transform: translate(-16%, -16%) scale(0); border-radius: 50%; opacity: 0; }
        }
        @keyframes mf-liquid-blob-b {
          0%   { transform: translate(20%, 16%) scale(1.25); border-radius: 58% 42% 38% 62% / 55% 36% 64% 45%; }
          48%  { transform: translate(-10%, -8%) scale(1.04); border-radius: 36% 64% 52% 48% / 47% 61% 39% 53%; }
          100% { transform: translate(18%, 20%) scale(0); border-radius: 50%; opacity: 0; }
        }
        @keyframes mf-liquid-fade-bg {
          0%, 62% { opacity: 1; }
          100%    { opacity: 0; }
        }
        @keyframes mf-liquid-logo {
          0%   { transform: scale(0.5); opacity: 0; }
          25%  { transform: scale(1.08); opacity: 1; }
          68%  { transform: scale(1); opacity: 1; }
          100% { transform: scale(0.88); opacity: 0; }
        }
      `}</style>
    </div>
  );
};

export default LiquidMorphIntro;
