import React from 'react';
import { IntroProps } from '../../registry/types';
import {
  IntroBrandGlyph,
  ReducedMotionIntroFrame,
  useIntroLifecycle,
} from '../shared/introMotion';

const PremiumDarkIntro: React.FC<IntroProps> = ({ config, onComplete }) => {
  const { prefersReducedMotion, effectiveDuration, isFading } = useIntroLifecycle({
    duration: config.duration,
    onComplete,
  });

  if (prefersReducedMotion) {
    return (
      <ReducedMotionIntroFrame
        background="radial-gradient(circle at 50% 42%, #18181b 0%, #09090b 65%, #000000 100%)"
        isFading={isFading}
        glyphSize={36}
        glyphClassName="text-[#fde68a]"
        subtitle="Pro Study Suite"
        emblemContainerStyle={{
          width: 76,
          height: 76,
          borderRadius: 22,
          background: 'linear-gradient(145deg, #27272a, #09090b)',
          border: '1.5px solid rgba(250, 204, 21, 0.55)',
          boxShadow: '0 0 36px rgba(217, 119, 6, 0.25)',
        }}
        titleClassName="text-[#fef3c7] font-extrabold text-xl tracking-[0.22em] uppercase"
        subtitleClassName="text-[#a1a1aa] text-xs tracking-[0.14em] uppercase"
      />
    );
  }

  const d = `${effectiveDuration}ms`;

  return (
    <div
      aria-hidden="true"
      data-intro-module="premium-dark"
      className="fixed inset-0 overflow-hidden pointer-events-none select-none flex flex-col items-center justify-center px-6 mf-dark-curtain"
      style={{ animationDuration: d }}
    >
      <div
        className="absolute inset-[-20%] mf-dark-gold-sweep"
        style={{ animationDuration: d }}
      />
      <div
        className="relative flex flex-col items-center gap-3.5 mf-dark-emblem"
        style={{ animationDuration: d }}
      >
        <div
          className="w-[74px] h-[74px] rounded-[22px] flex items-center justify-center text-[#fde68a]"
          style={{
            background: 'linear-gradient(145deg, #27272a, #09090b)',
            border: '1.5px solid rgba(250, 204, 21, 0.55)',
            boxShadow: '0 0 38px rgba(217, 119, 6, 0.28)',
          }}
        >
          <IntroBrandGlyph size={36} />
        </div>
        <div className="text-center">
          <p className="text-[#fef3c7] font-extrabold text-xl sm:text-2xl tracking-[0.22em] uppercase">
            MindFlow
          </p>
          <div
            className="h-[1.5px] w-24 mx-auto mt-2 mf-dark-hairline"
            style={{ animationDuration: d }}
          />
          <p className="text-[#a1a1aa] text-xs tracking-[0.14em] mt-2 uppercase">
            Pro Study Suite
          </p>
        </div>
      </div>

      <style>{`
        .mf-dark-curtain {
          background: radial-gradient(circle at 50% 42%, #18181b 0%, #09090b 65%, #000000 100%);
          will-change: opacity;
        }
        .mf-dark-gold-sweep {
          background: linear-gradient(105deg, transparent 40%, rgba(250, 204, 21, 0.16) 50%, transparent 60%);
          will-change: transform, opacity;
        }
        .mf-dark-emblem {
          will-change: transform, opacity;
        }
        .mf-dark-hairline {
          background: linear-gradient(90deg, transparent, #eab308, transparent);
          transform-origin: center;
          will-change: transform, opacity;
        }
        @media (prefers-reduced-motion: no-preference) {
          .mf-dark-curtain {
            animation-name: mf-dark-curtain;
            animation-timing-function: ease-in-out;
            animation-fill-mode: forwards;
          }
          .mf-dark-gold-sweep {
            animation-name: mf-dark-gold-sweep;
            animation-timing-function: ease-in-out;
            animation-fill-mode: forwards;
          }
          .mf-dark-emblem {
            animation-name: mf-dark-emblem;
            animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
            animation-fill-mode: forwards;
          }
          .mf-dark-hairline {
            animation-name: mf-dark-hairline;
            animation-timing-function: ease-in-out;
            animation-fill-mode: forwards;
          }
        }
        @keyframes mf-dark-curtain {
          0%, 66% { opacity: 1; }
          100%    { opacity: 0; }
        }
        @keyframes mf-dark-gold-sweep {
          0%   { transform: translateX(-120%); opacity: 0; }
          35%  { opacity: 0.85; }
          70%  { transform: translateX(120%); opacity: 0; }
          100% { transform: translateX(120%); opacity: 0; }
        }
        @keyframes mf-dark-emblem {
          0%   { opacity: 0; transform: scale(0.86); filter: blur(6px); }
          26%  { opacity: 1; transform: scale(1); filter: blur(0px); }
          72%  { opacity: 1; transform: scale(1.02); filter: blur(0px); }
          100% { opacity: 0; transform: scale(1.08); filter: blur(4px); }
        }
        @keyframes mf-dark-hairline {
          0%   { transform: scaleX(0); opacity: 0; }
          35%  { transform: scaleX(1); opacity: 1; }
          74%  { transform: scaleX(1); opacity: 1; }
          100% { transform: scaleX(0); opacity: 0; }
        }
      `}</style>
    </div>
  );
};

export default PremiumDarkIntro;
