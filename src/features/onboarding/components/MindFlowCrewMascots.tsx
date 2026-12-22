import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FileText, BookOpen, Gauge, Sparkles } from 'lucide-react';
import { MindyAvatar, MindyGirlPortrait } from '@/features/ai/components/MindyAvatar';
import {
  CrewCompanionConfig,
  CrewCompanionId,
} from '../config/onboardingConfigSchema';

export type MascotVisualState = 'awake' | 'sleeping' | 'cheering' | 'curious' | 'waving';

export interface CrewMascotProps {
  id?: CrewCompanionId | 'milo';
  state?: MascotVisualState;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero';
  className?: string;
  tiltDeg?: number;
  /** When true, omits data-mascot-id so tiny inline badges don't hijack primary avatar flights */
  disableFlightAnchor?: boolean;
  /** Temporarily hides the destination mascot while its flying counterpart lands */
  isFlightHidden?: boolean;
}

interface MascotPalette {
  face: string;
  extrude: string;
  cheek: string;
  letter: 'a' | 'g' | 'o' | 'p' | 'q' | 'd' | 'b';
  name: string;
}

/**
 * Mindy accent palette per study-focus mode (all hosted by MindFlow's single companion Mindy).
 */
export const MASCOT_PALETTE: Record<CrewCompanionId | 'milo', MascotPalette> = {
  milo: {
    face: '#4f46e5',
    extrude: '#3730a3',
    cheek: '#818cf8',
    letter: 'a',
    name: 'Mindy',
  },
  pyqo: {
    face: '#ff7b1c',
    extrude: '#d95b06',
    cheek: '#ffb067',
    letter: 'g',
    name: 'Mindy',
  },
  velo: {
    face: '#f59e0b',
    extrude: '#d97706',
    cheek: '#fcd34d',
    letter: 'o',
    name: 'Mindy',
  },
  doci: {
    face: '#ec4899',
    extrude: '#be185d',
    cheek: '#f9a8d4',
    letter: 'p',
    name: 'Mindy',
  },
  gkia: {
    face: '#06b6d4',
    extrude: '#0891b2',
    cheek: '#67e8f9',
    letter: 'q',
    name: 'Mindy',
  },
  lexi: {
    face: '#10b981',
    extrude: '#059669',
    cheek: '#6ee7b7',
    letter: 'd',
    name: 'Mindy',
  },
  mocky: {
    face: '#7c3aed',
    extrude: '#5b21b6',
    cheek: '#c4b5fd',
    letter: 'b',
    name: 'Mindy',
  },
};

/**
 * Centralized Mindy Girl Portrait wrapper (replaces legacy white robot SVG everywhere).
 * All consumers (`OnboardingFlow`, `OnboardingInteractiveStages`, `AIChatPage`, `SolutionAskAiCard`)
 * automatically stay unified with `<MindyAvatar />`.
 */
export const CrewMascot: React.FC<CrewMascotProps> = ({
  id = 'milo',
  state = 'awake',
  size = 'md',
  className = '',
  tiltDeg = 0,
  disableFlightAnchor = false,
  isFlightHidden = false,
}) => (
  <MindyGirlPortrait
    crewId={id}
    state={state}
    size={size}
    tiltDeg={tiltDeg}
    disableFlightAnchor={disableFlightAnchor}
    isFlightHidden={isFlightHidden}
    className={className}
  />
);

export const MindyMascot = CrewMascot;

/**
 * Top Header Progressive Wordmark: "M I N D F L O W"
 */
export const ProgressiveBrandHeader: React.FC<{
  litCount: number;
  isFinale?: boolean;
}> = ({ litCount, isFinale = false }) => {
  const letters = ['M', 'I', 'N', 'D', 'F', 'L', 'O', 'W'];
  const rainbowColors = [
    '#4f46e5',
    '#ff7b1c',
    '#f59e0b',
    '#10b981',
    '#06b6d4',
    '#ec4899',
    '#7c3aed',
    '#4f46e5',
  ];
  const waveOffsets = [-1.5, 1, -2, 1.5, -1, 2, -1.5, 1];

  return (
    <div
      className="inline-flex items-center gap-[4.5px] select-none"
      aria-label={`Onboarding progress: step ${Math.min(litCount, 8)} of 8`}
    >
      {letters.map((char, idx) => {
        const isLit = isFinale || idx < litCount;
        const color = isFinale
          ? rainbowColors[idx % rainbowColors.length]
          : isLit
            ? '#4f46e5'
            : '#b8b9c2';

        return (
          <motion.span
            key={idx}
            initial={false}
            animate={{
              color,
              y: isFinale ? waveOffsets[idx] : 0,
              scale: idx === litCount - 1 && !isFinale ? [1, 1.22, 1] : 1,
            }}
            transition={{ duration: 0.28 }}
            className="text-[11px] font-black tracking-[0.04em]"
          >
            {char}
          </motion.span>
        );
      })}
    </div>
  );
};

/**
 * Step 1 Hero Stage: Live 3D Mindy Waving Hello + Study Focus Floating Pills
 * (Zero copied letter assistants!)
 */
export const HeroCrewConstellation: React.FC<{
  greetings: [string, string];
  inFlightIds?: Array<CrewCompanionId | 'milo'>;
}> = ({ greetings, inFlightIds = [] }) => {
  const [phase, setPhase] = useState<'first' | 'typing' | 'second'>('first');

  useEffect(() => {
    const t1 = setTimeout(() => setPhase('typing'), 1650);
    const t2 = setTimeout(() => setPhase('second'), 2150);
    const t3 = setInterval(() => {
      setPhase((prev) => {
        if (prev === 'second') return 'first';
        return 'typing';
      });
    }, 3400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearInterval(t3);
    };
  }, []);

  useEffect(() => {
    if (phase === 'typing') {
      const t = setTimeout(() => setPhase('second'), 450);
      return () => clearTimeout(t);
    }
  }, [phase]);

  const floatingChips = [
    { label: 'PYQs', Icon: FileText, pos: 'top-[10%] left-[4%]', color: 'text-orange-600 bg-orange-50/95 border-orange-200/70 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/50', delay: 0 },
    { label: 'GK Hooks', Icon: BookOpen, pos: 'top-[40%] right-[2%]', color: 'text-amber-700 bg-amber-50/95 border-amber-200/70 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/50', delay: 0.35 },
    { label: 'Smart 15', Icon: Sparkles, pos: 'bottom-[12%] left-[5%]', color: 'text-indigo-700 bg-indigo-50/95 border-indigo-200/70 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/50', delay: 0.65 },
    { label: 'Speed', Icon: Gauge, pos: 'bottom-[8%] right-[7%]', color: 'text-emerald-700 bg-emerald-50/95 border-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/50', delay: 0.2 },
  ];

  return (
    <div className="relative w-full h-[296px] sm:h-[316px] flex items-center justify-center select-none overflow-visible">
      {/* 4 Subtle MindFlow Feature Pills Orbiting Mindy */}
      {floatingChips.map((chip) => {
        const IconComp = chip.Icon;
        return (
          <motion.div
            key={chip.label}
            animate={{ y: [0, -6, 0] }}
            transition={{
              duration: 3.1,
              delay: chip.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            className={`absolute ${chip.pos} px-2.5 py-1.5 rounded-full border shadow-xs backdrop-blur-xs inline-flex items-center gap-1.5 text-[11px] font-bold pointer-events-none ${chip.color}`}
          >
            <IconComp className="w-3.5 h-3.5 shrink-0" />
            <span>{chip.label}</span>
          </motion.div>
        );
      })}

      {/* Center Hero 3D Mindy + Speech Bubble */}
      <div className="relative z-10 flex flex-col items-center">
        <div className="absolute -top-6 left-[48%] z-20 whitespace-nowrap">
          <AnimatePresence mode="wait">
            {phase === 'typing' ? (
              <motion.div
                key="typing"
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.14 }}
                className="px-3.5 py-2.5 rounded-2xl bg-[#f3e8e2] shadow-md flex items-center gap-1.5"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#8c7a70] animate-bounce [animation-delay:-0.24s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#8c7a70] animate-bounce [animation-delay:-0.12s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#8c7a70] animate-bounce" />
              </motion.div>
            ) : (
              <motion.div
                key={phase}
                initial={{ opacity: 0, scale: 0.85, y: 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.88, y: -3 }}
                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                className="px-4 py-2 rounded-2xl bg-white dark:bg-slate-800 text-[#141416] dark:text-white text-[13px] font-bold shadow-[0_6px_20px_rgba(0,0,0,0.08)] border border-slate-100 dark:border-slate-700"
              >
                {phase === 'first' ? greetings[0] : greetings[1]}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Interactive 3D Mindy Waving Hello (with 0ms Mindy portrait fallback) */}
        <div
          data-mascot-id="milo"
          style={{
            opacity: inFlightIds.includes('milo') ? 0 : 1,
            transition: 'opacity 0.08s ease',
          }}
          className="relative flex items-center justify-center w-[212px] h-[212px]"
        >
          <MindyAvatar
            variant="3d"
            crewId="milo"
            agentState={phase === 'second' ? 'curious' : 'cheering'}
            size={212}
            sceneMode="compact"
            interactive
          />
        </div>
      </div>
    </div>
  );
};

/**
 * Steps 2..8 Top-Left Persistent Mindy Guide Header + Speech Bubble
 */
export const MiloGuideHeader: React.FC<{
  message: string;
  reactionBadge?: string | null;
  isFlightHidden?: boolean;
}> = ({ message, reactionBadge, isFlightHidden = false }) => {
  const displayMessage = reactionBadge || message;
  const [isTyping, setIsTyping] = useState(false);

  useEffect(() => {
    setIsTyping(true);
    const timer = setTimeout(() => setIsTyping(false), 180);
    return () => clearTimeout(timer);
  }, [displayMessage]);

  return (
    <div className="flex items-center gap-2.5 w-full min-h-[48px]">
      <motion.div
        key={displayMessage}
        initial={{ scale: 0.92, rotate: -6 }}
        animate={{ scale: 1, rotate: -2 }}
        transition={{ type: 'spring', stiffness: 420, damping: 20 }}
      >
        <CrewMascot
          id="milo"
          size="sm"
          state={reactionBadge ? 'cheering' : 'waving'}
          isFlightHidden={isFlightHidden}
        />
      </motion.div>

      <div className="relative flex-1 min-w-0">
        <AnimatePresence mode="wait">
          {isTyping ? (
            <motion.div
              key="typing-dots"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.1 }}
              className="inline-flex items-center gap-1.5 px-3.5 py-3 rounded-2xl bg-[#f3e8e2] dark:bg-slate-800 shadow-xs"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#8c7a70] animate-bounce [animation-delay:-0.2s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#8c7a70] animate-bounce [animation-delay:-0.1s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#8c7a70] animate-bounce" />
            </motion.div>
          ) : (
            <motion.div
              key={displayMessage}
              initial={{ opacity: 0, x: -4, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="inline-block max-w-full rounded-[16px] bg-white dark:bg-slate-800 px-3.5 py-2.5 shadow-[0_4px_16px_rgba(0,0,0,0.05)] border border-slate-200/80 dark:border-slate-700"
            >
              <p className="text-[13px] sm:text-[13.5px] font-medium text-[#141416] dark:text-slate-100 leading-snug">
                {displayMessage}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

const NAME_TILE_STYLES = [
  { bg: '#ff7b24', text: '#3b1700', tilt: -6 },
  { bg: '#ffcc29', text: '#3b2b00', tilt: 3 },
  { bg: '#ff6b9d', text: '#3b0519', tilt: -3 },
  { bg: '#22b8cf', text: '#042f36', tilt: 4 },
  { bg: '#19b36b', text: '#04381e', tilt: -4 },
  { bg: '#7950f2', text: '#210c54', tilt: 3 },
];

export const LivingNameTiles: React.FC<{ name: string }> = ({ name }) => {
  const cleanChars = name
    .trim()
    .replace(/\s+/g, '')
    .slice(0, 10)
    .split('');

  return (
    <div
      className="min-h-[68px] flex items-center justify-start flex-wrap gap-1.5 pt-1"
      aria-live="polite"
    >
      <AnimatePresence mode="popLayout">
        {cleanChars.map((char, idx) => {
          const style = NAME_TILE_STYLES[idx % NAME_TILE_STYLES.length];
          return (
            <motion.div
              key={`${idx}-${char.toUpperCase()}`}
              layout
              initial={{ opacity: 0, scale: 0.35, y: 16, rotate: style.tilt - 10 }}
              animate={{ opacity: 1, scale: 1, y: 0, rotate: style.tilt }}
              exit={{ opacity: 0, scale: 0.3, y: 10 }}
              transition={{
                type: 'spring',
                stiffness: 500,
                damping: 22,
              }}
              style={{ backgroundColor: style.bg }}
              className="w-[48px] h-[60px] rounded-[15px] shadow-[0_6px_14px_rgba(0,0,0,0.08)] flex flex-col items-center justify-center pt-1.5 pb-1 select-none will-change-transform"
            >
              <svg viewBox="0 0 28 14" className="w-6 h-3 shrink-0">
                <circle cx="9" cy="4.5" r="2" fill="#1e1b18" />
                <circle cx="19" cy="4.5" r="2" fill="#1e1b18" />
                <path
                  d="M 10.5 9.5 Q 14 12.5 17.5 9.5"
                  fill="none"
                  stroke="#1e1b18"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>

              <span
                style={{ color: style.text }}
                className="text-[19px] font-black uppercase leading-none tracking-tight mt-0.5"
              >
                {char}
              </span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};

/**
 * Step 9 Finale: 3D Mindy Celebration Stage (replaces the 4 copied letter mascots).
 */
export const FinaleCrewCelebration: React.FC<{
  awakenedCrew?: CrewCompanionConfig[];
  inFlightIds?: Array<CrewCompanionId | 'milo'>;
}> = ({ inFlightIds = [] }) => {
  return (
    <div className="relative flex flex-col items-center justify-center pt-2 pb-1 select-none">
      <div
        data-mascot-id="milo"
        style={{
          opacity: inFlightIds.includes('milo') ? 0 : 1,
          transition: 'opacity 0.08s ease',
        }}
        className="w-[168px] h-[168px] flex items-center justify-center"
      >
        <MindyAvatar
          variant="3d"
          crewId="milo"
          agentState="cheering"
          size={168}
          sceneMode="compact"
          interactive
        />
      </div>
    </div>
  );
};

export interface AvatarFlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
  tiltDeg?: number;
}

export interface AvatarFlightItem {
  id: CrewCompanionId | 'milo';
  from: AvatarFlightRect;
  to: AvatarFlightRect;
  state?: MascotVisualState;
  delay?: number;
  endOpacity?: number;
  peakScale?: number;
}

/**
 * Shared-Element FLIP Avatar Flight Overlay: flies Mindy smoothly across onboarding step positions.
 */
export const AvatarFlightOverlay: React.FC<{
  flights: AvatarFlightItem[];
}> = ({ flights }) => {
  if (flights.length === 0) return null;

  return (
    <div
      className="fixed inset-0 z-[70] pointer-events-none overflow-hidden"
      aria-hidden="true"
    >
      {flights.map((item, idx) => (
        <motion.div
          key={`${item.id}-${idx}-${Math.round(item.from.left)}-${Math.round(item.to.left)}`}
          initial={{
            left: item.from.left,
            top: item.from.top,
            width: item.from.width,
            height: item.from.height,
            rotate: item.from.tiltDeg ?? -8,
            scale: 1,
            opacity: 1,
          }}
          animate={{
            left: item.to.left,
            top: item.to.top,
            width: item.to.width,
            height: item.to.height,
            rotate: item.to.tiltDeg ?? 0,
            scale: [1, item.peakScale ?? 1.15, item.endOpacity === 0 ? 0.55 : 1],
            opacity: item.endOpacity ?? 1,
          }}
          transition={{
            duration: 0.36,
            ease: [0.22, 1, 0.36, 1],
            delay: item.delay ?? 0,
          }}
          style={{ position: 'fixed' }}
          className="flex items-center justify-center will-change-transform"
        >
          <CrewMascot
            id={item.id}
            state={item.state || 'waving'}
            className="!w-full !h-full"
            disableFlightAnchor
          />
        </motion.div>
      ))}
    </div>
  );
};
