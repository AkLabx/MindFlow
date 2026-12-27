import React, { useId } from 'react';
import { IntroProps } from '../../registry/types';
import {
  IntroBrandGlyph,
  ReducedMotionIntroFrame,
  useIntroLifecycle,
} from '../shared/introMotion';

const CircularMaskIntro: React.FC<IntroProps> = ({ config, onComplete }) => {
  const uid = useId().replace(/:/g, '');
  const maskId = `mf-iris-mask-${uid}`;
  const gradId = `mf-iris-grad-${uid}`;

  const { prefersReducedMotion, effectiveDuration, isFading } = useIntroLifecycle({
    duration: config.duration,
    onComplete,
  });

  if (prefersReducedMotion) {
    return (
      <ReducedMotionIntroFrame
        background="linear-gradient(160deg, #0f172a 0%, #1e1b4b 100%)"
        isFading={isFading}
        glyphSize={34}
        emblemContainerStyle={{
          width: 76,
          height: 76,
          borderRadius: '50%',
          background: 'linear-gradient(135deg, #4f46e5, #9333ea)',
          boxShadow: '0 0 0 6px rgba(79, 70, 229, 0.25)',
        }}
      />
    );
  }

  const d = `${effectiveDuration}ms`;

  return (
    <div
      aria-hidden="true"
      data-intro-module="circular-mask"
      className="fixed inset-0 overflow-hidden pointer-events-none select-none mf-iris-wrap"
      style={{ animationDuration: d }}
    >
      {/* Full-viewport SVG iris mask ensures zero clipped dark square on any aspect ratio */}
      <svg
        viewBox="0 0 1000 1000"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full block"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0f172a" />
            <stop offset="100%" stopColor="#1e1b4b" />
          </linearGradient>
          <mask id={maskId}>
            <rect x="0" y="0" width="1000" height="1000" fill="#ffffff" />
            <circle
              cx="500"
              cy="500"
              r="500"
              fill="#000000"
              className="mf-iris-cutout"
              style={{ animationDuration: d }}
            />
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="1000"
          height="1000"
          fill={`url(#${gradId})`}
          mask={`url(#${maskId})`}
        />
      </svg>

      <div
        className="fixed inset-0 flex items-center justify-center mf-iris-reticle"
        style={{ animationDuration: d }}
      >
        <div
          className="w-[128px] h-[128px] rounded-full flex items-center justify-center"
          style={{
            border: '2px dashed rgba(129, 140, 248, 0.85)',
            boxShadow: '0 0 0 6px rgba(79, 70, 229, 0.2)',
          }}
        >
          <div
            className="w-[74px] h-[74px] rounded-full flex items-center justify-center shadow-lg"
            style={{ background: 'linear-gradient(135deg, #4f46e5, #9333ea)' }}
          >
            <IntroBrandGlyph size={34} className="text-white" />
          </div>
        </div>
      </div>

      <style>{`
        .mf-iris-wrap {
          will-change: opacity;
        }
        .mf-iris-cutout {
          transform-origin: 500px 500px;
          transform: scale(0);
          will-change: transform;
        }
        .mf-iris-reticle {
          will-change: transform, opacity;
        }
        @media (prefers-reduced-motion: no-preference) {
          .mf-iris-wrap {
            animation-name: mf-iris-fade-out;
            animation-timing-function: ease-out;
            animation-fill-mode: forwards;
          }
          .mf-iris-cutout {
            animation-name: mf-iris-hole-scale;
            animation-timing-function: cubic-bezier(0.65, 0, 0.2, 1);
            animation-fill-mode: forwards;
          }
          .mf-iris-reticle {
            animation-name: mf-iris-reticle;
            animation-timing-function: cubic-bezier(0.65, 0, 0.2, 1);
            animation-fill-mode: forwards;
          }
        }
        @keyframes mf-iris-hole-scale {
          0%, 40% { transform: scale(0); }
          100%    { transform: scale(1.65); }
        }
        @keyframes mf-iris-fade-out {
          0%, 84% { opacity: 1; }
          100%    { opacity: 0; }
        }
        @keyframes mf-iris-reticle {
          0%   { transform: scale(0.6) rotate(-90deg); opacity: 0; }
          25%  { transform: scale(1) rotate(0deg); opacity: 1; }
          45%  { transform: scale(1.04) rotate(90deg); opacity: 1; }
          100% { transform: scale(4.2) rotate(180deg); opacity: 0; }
        }
      `}</style>
    </div>
  );
};

export default CircularMaskIntro;
