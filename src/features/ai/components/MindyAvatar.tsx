import React, { lazy, Suspense, useId } from 'react';
import type { CrewAvatarId } from '../config/crewPersonas';
import type { Avatar3DState, CrewAvatar3DProps } from './CrewAvatar3D';

export type MindyPortraitState =
  | Avatar3DState
  | 'awake'
  | 'waving';

export type MindyNamedSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero';

export interface MindyAvatarProps
  extends Omit<CrewAvatar3DProps, 'size' | 'agentState'> {
  /** '3d' mounts live Three.js Mindy; 'portrait' renders crisp 1:1 vector Mindy Girl; 'auto' picks 3d when size >= 96 */
  variant?: '3d' | 'portrait' | 'auto';
  agentState?: MindyPortraitState;
  state?: MindyPortraitState;
  size?: MindyNamedSize | number;
  tiltDeg?: number;
  /** When true, omits data-mascot-id so tiny inline badges don't hijack onboarding flights */
  disableFlightAnchor?: boolean;
  /** Temporarily hides the destination mascot while its flying counterpart lands */
  isFlightHidden?: boolean;
}

const NAMED_SIZE_PX: Record<MindyNamedSize, number> = {
  xs: 28,
  sm: 40,
  md: 56,
  lg: 80,
  xl: 112,
  hero: 144,
};

const NAMED_SIZE_CLASS: Record<MindyNamedSize, string> = {
  xs: 'w-7 h-7',
  sm: 'w-10 h-10',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
  xl: 'w-28 h-28',
  hero: 'w-36 h-36',
};

const MODE_ACCENT: Record<string, { ring: string; glow: string; headphone: string }> = {
  milo: { ring: '#6366f1', glow: '#c4b5fd', headphone: '#818cf8' },
  pyqo: { ring: '#ff7b1c', glow: '#fed7aa', headphone: '#fb923c' },
  velo: { ring: '#f59e0b', glow: '#fde68a', headphone: '#fbbf24' },
  doci: { ring: '#ec4899', glow: '#fbcfe8', headphone: '#f472b6' },
  gkia: { ring: '#06b6d4', glow: '#a5f3fc', headphone: '#22d3ee' },
  lexi: { ring: '#10b981', glow: '#a7f3d0', headphone: '#34d399' },
  mocky: { ring: '#7c3aed', glow: '#ddd6fe', headphone: '#a78bfa' },
};

function resolveSizePx(size: MindyNamedSize | number): number {
  return typeof size === 'number' ? size : NAMED_SIZE_PX[size] ?? 56;
}

function normalize3DState(state: MindyPortraitState): Avatar3DState {
  if (state === 'awake' || state === 'waving') return 'idle';
  return state;
}

const LazyCrewAvatar3D = lazy(() =>
  import('./CrewAvatar3D').then((m) => ({ default: m.CrewAvatar3D }))
);

export interface MindyGirlPortraitProps {
  crewId?: CrewAvatarId;
  state?: MindyPortraitState;
  size?: MindyNamedSize | number;
  tiltDeg?: number;
  disableFlightAnchor?: boolean;
  isFlightHidden?: boolean;
  className?: string;
}

/**
 * Single Source-of-Truth 1:1 Vector Portrait of Mindy Girl matching the 3D Three.js character:
 * silky chestnut messy bun + 5-petal pastel rainbow flower clip + side wisps, sparkling
 * chestnut-brown eyes, rosy freckled cheeks, silver-lavender headphones & lavender-mint hoodie.
 * Keeps Dashboard FCP <1s and prevents Android WebView WebGL context exhaustion.
 */
export const MindyGirlPortrait: React.FC<MindyGirlPortraitProps> = ({
  crewId = 'milo',
  state = 'waving',
  size = 'md',
  tiltDeg = 0,
  disableFlightAnchor = false,
  isFlightHidden = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const accent = MODE_ACCENT[crewId] ?? MODE_ACCENT.milo;
  const isSleeping = state === 'sleeping';
  const isCheering = state === 'cheering';
  const isSpeaking = state === 'speaking';
  const isCurious = state === 'curious' || state === 'thinking' || state === 'listening';

  const sizeClass = typeof size === 'string' ? NAMED_SIZE_CLASS[size] : '';
  const sizeStyle = typeof size === 'number' ? { width: size, height: size } : undefined;

  return (
    <div
      data-mascot-id={disableFlightAnchor ? undefined : crewId}
      data-testid="mindy-avatar-portrait"
      data-mindy-state={state}
      className={`relative inline-flex items-center justify-center select-none shrink-0 ${sizeClass} ${className}`}
      style={{
        ...sizeStyle,
        transform: tiltDeg ? `rotate(${tiltDeg}deg)` : undefined,
        opacity: isFlightHidden ? 0 : 1,
        transition: 'opacity 0.08s ease',
        filter: isSleeping ? 'grayscale(0.32)' : 'drop-shadow(0 4px 10px rgba(79, 70, 229, 0.16))',
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible">
        <defs>
          <radialGradient id={`bg-${uid}`} cx="50%" cy="40%" r="58%">
            <stop offset="0%" stopColor="#fff7fd" />
            <stop offset="55%" stopColor="#ece4ff" />
            <stop offset="100%" stopColor={accent.glow} />
          </radialGradient>
          <linearGradient id={`hair-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#5a3322" />
            <stop offset="55%" stopColor="#3c2015" />
            <stop offset="100%" stopColor="#29140c" />
          </linearGradient>
          <radialGradient id={`skin-${uid}`} cx="48%" cy="42%" r="56%">
            <stop offset="0%" stopColor="#ffe5d2" />
            <stop offset="72%" stopColor="#f8cbb0" />
            <stop offset="100%" stopColor="#eba987" />
          </radialGradient>
          <linearGradient id={`hoodie-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#b594f5" />
            <stop offset="62%" stopColor="#c8b6f8" />
            <stop offset="100%" stopColor="#92e3c5" />
          </linearGradient>
          <radialGradient id={`blush-${uid}`} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(244, 114, 142, 0.65)" />
            <stop offset="100%" stopColor="rgba(244, 114, 142, 0)" />
          </radialGradient>
          <clipPath id={`clip-${uid}`}>
            <circle cx="60" cy="60" r="54" />
          </clipPath>
        </defs>

        {/* Luminous Soft Pastel Badge Circle */}
        <circle cx="60" cy="60" r="55" fill={`url(#bg-${uid})`} stroke={accent.ring} strokeWidth="2.5" strokeOpacity="0.45" />

        <g clipPath={`url(#clip-${uid})`}>
          {/* Cozy Lavender-to-Mint Hoodie Shoulders */}
          <path
            d="M 20 118 Q 25 90 60 88 Q 95 90 100 118 Z"
            fill={`url(#hoodie-${uid})`}
          />
          <path
            d="M 41 90 Q 60 104 79 90"
            fill="none"
            stroke="#ede9fe"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          {/* Cute Hoodie Drawstrings */}
          <path d="M 51 96 L 49 111" stroke="#fefce8" strokeWidth="2.3" strokeLinecap="round" />
          <path d="M 69 96 L 71 111" stroke="#fefce8" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="49" cy="112" r="2" fill="#f472b6" />
          <circle cx="71" cy="112" r="2" fill="#34d399" />

          {/* Back Hair Silhouette */}
          <ellipse cx="60" cy="56" rx="35" ry="33" fill={`url(#hair-${uid})`} />

          {/* High Messy Bun */}
          <circle cx="60" cy="20" r="14.5" fill={`url(#hair-${uid})`} />
          <path d="M 49 18 Q 59 9 71 17" fill="none" stroke="#85523b" strokeWidth="2.2" strokeLinecap="round" opacity="0.65" />

          {/* Neck */}
          <rect x="52" y="79" width="16" height="14" rx="7" fill="#f0ba9a" />

          {/* Silver-Lavender Headphones */}
          <path d="M 25 56 C 25 32, 95 32, 95 56" fill="none" stroke="#e2e8f0" strokeWidth="4.5" />
          <rect x="20" y="51" width="10" height="22" rx="5" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
          <rect x="22" y="54" width="5" height="16" rx="2.5" fill={accent.headphone} />
          <rect x="90" y="51" width="10" height="22" rx="5" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
          <rect x="93" y="54" width="5" height="16" rx="2.5" fill={accent.headphone} />

          {/* Warm Soft Face */}
          <ellipse cx="60" cy="60" rx="29" ry="28" fill={`url(#skin-${uid})`} />

          {/* Silky Side Hair Wisps Framing Cheeks */}
          <path d="M 33 43 Q 27 62 34 78 Q 37 64 38 49 Z" fill={`url(#hair-${uid})`} />
          <path d="M 87 43 Q 93 62 86 78 Q 83 64 82 49 Z" fill={`url(#hair-${uid})`} />

          {/* Soft Parted Bangs */}
          <path
            d="M 29 52 Q 36 29 60 28 Q 84 29 91 52 Q 79 38 64 44 Q 56 38 44 45 Q 35 44 29 52 Z"
            fill={`url(#hair-${uid})`}
          />
          {/* Glossy Silky Hair Highlight */}
          <path d="M 42 36 Q 55 30 68 35" fill="none" stroke="#9f684e" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />

          {/* Iconic 5-Petal Pastel Rainbow Flower Hair Clip */}
          <g transform="translate(80 39) scale(0.95)">
            <circle cx="0" cy="-5.2" r="3.4" fill="#f472b6" />
            <circle cx="4.9" cy="-1.6" r="3.4" fill="#fde047" />
            <circle cx="3.1" cy="4.2" r="3.4" fill="#34d399" />
            <circle cx="-3.1" cy="4.2" r="3.4" fill="#38bdf8" />
            <circle cx="-4.9" cy="-1.6" r="3.4" fill="#c084fc" />
            <circle cx="0" cy="0" r="2.6" fill="#ffffff" />
          </g>

          {/* Expressive Soft Eyebrows */}
          <path
            d={isCurious ? 'M 40 50 Q 46 46 52 49' : 'M 40 51 Q 46 48 52 50'}
            fill="none"
            stroke="#442519"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d={isCurious ? 'M 68 48 Q 74 44 80 48' : 'M 68 50 Q 74 48 80 51'}
            fill="none"
            stroke="#442519"
            strokeWidth="2.4"
            strokeLinecap="round"
          />

          {/* Eyes (Sleeping / Cheering / Sparkling Chestnut-Brown Pixar Eyes) */}
          {isSleeping ? (
            <g fill="none" stroke="#3c2015" strokeWidth="2.8" strokeLinecap="round">
              <path d="M 41 60 Q 46.5 64.5 52 60" />
              <path d="M 68 60 Q 73.5 64.5 79 60" />
            </g>
          ) : isCheering ? (
            <g fill="none" stroke="#3c2015" strokeWidth="3.1" strokeLinecap="round">
              <path d="M 40.5 61 Q 46.5 54 52.5 61" />
              <path d="M 67.5 61 Q 73.5 54 79.5 61" />
            </g>
          ) : (
            <g>
              {/* Left Eye */}
              <ellipse cx="46.5" cy="60" rx="6.6" ry="7.4" fill="#fffaf6" />
              <circle cx={isCurious ? 47.5 : 46.5} cy={isCurious ? 59 : 60.2} r="5.6" fill="#2e1308" />
              <circle cx={isCurious ? 47.5 : 46.5} cy={isCurious ? 59.5 : 60.8} r="3.6" fill="#5c2a12" />
              <circle cx={isCurious ? 47.5 : 46.5} cy={isCurious ? 59 : 60.2} r="2.2" fill="#090402" />
              <circle cx="44.2" cy="57.4" r="1.9" fill="#ffffff" />
              <circle cx="48.8" cy="62.2" r="0.95" fill="#ffffff" />
              <path d="M 39.6 56.5 Q 46.5 51.2 53.4 56.5" fill="none" stroke="#281108" strokeWidth="2.2" strokeLinecap="round" />

              {/* Right Eye */}
              <ellipse cx="73.5" cy="60" rx="6.6" ry="7.4" fill="#fffaf6" />
              <circle cx={isCurious ? 74.5 : 73.5} cy={isCurious ? 59 : 60.2} r="5.6" fill="#2e1308" />
              <circle cx={isCurious ? 74.5 : 73.5} cy={isCurious ? 59.5 : 60.8} r="3.6" fill="#5c2a12" />
              <circle cx={isCurious ? 74.5 : 73.5} cy={isCurious ? 59 : 60.2} r="2.2" fill="#090402" />
              <circle cx="71.2" cy="57.4" r="1.9" fill="#ffffff" />
              <circle cx="75.8" cy="62.2" r="0.95" fill="#ffffff" />
              <path d="M 66.6 56.5 Q 73.5 51.2 80.4 56.5" fill="none" stroke="#281108" strokeWidth="2.2" strokeLinecap="round" />
            </g>
          )}

          {/* Rosy Freckled Cheeks */}
          <ellipse cx="38.5" cy="68.5" rx="7.2" ry="4.5" fill={`url(#blush-${uid})`} />
          <ellipse cx="81.5" cy="68.5" rx="7.2" ry="4.5" fill={`url(#blush-${uid})`} />
          <g fill="#b56552" opacity="0.48">
            <circle cx="37" cy="68.5" r="0.9" />
            <circle cx="41" cy="70" r="0.8" />
            <circle cx="79" cy="70" r="0.8" />
            <circle cx="83" cy="68.5" r="0.9" />
          </g>

          {/* Cute Button Nose */}
          <ellipse cx="60" cy="66.5" rx="2.6" ry="1.8" fill="#e59c7d" opacity="0.65" />

          {/* Expressive Mouth */}
          {isSleeping ? (
            <path d="M 55.5 74.5 Q 60 76.5 64.5 74.5" fill="none" stroke="#b96764" strokeWidth="2.1" strokeLinecap="round" />
          ) : isSpeaking ? (
            <g>
              <ellipse cx="60" cy="74.8" rx="6.2" ry="4.4" fill="#9f2a42" />
              <path d="M 55 72.3 Q 60 73.8 65 72.3" fill="#fffaf5" />
              <ellipse cx="60" cy="77.2" rx="3.4" ry="1.8" fill="#fb7185" />
            </g>
          ) : isCheering ? (
            <g>
              <path d="M 51.5 72.5 Q 60 83 68.5 72.5 Z" fill="#b4324d" />
              <path d="M 53.6 73.2 Q 60 75 66.4 73.2" stroke="#fffaf5" strokeWidth="2.2" strokeLinecap="round" />
              <ellipse cx="60" cy="77.6" rx="4.2" ry="2" fill="#fb7185" />
            </g>
          ) : (
            <path
              d="M 52.5 73 Q 60 79 67.5 73"
              fill="none"
              stroke="#cc5269"
              strokeWidth="2.7"
              strokeLinecap="round"
            />
          )}
        </g>

        {/* Subtle Tiny Sparkle Accent for Active States */}
        {!isSleeping && (
          <path
            d="M 101 23 L 103 28 L 108 30 L 103 32 L 101 37 L 99 32 L 94 30 L 99 28 Z"
            fill="#fbbf24"
            opacity={isCheering || isSpeaking ? 0.95 : 0.72}
          />
        )}
      </svg>
    </div>
  );
};

/**
 * Unified Single-Source-of-Truth Mindy Avatar Component.
 * Use `variant="3d"` on hero/live stages (`AIHome`, `AITalkPage`, Onboarding Hero/Finale)
 * and `variant="portrait"` for compact headers, Dashboard, and onboarding rows.
 */
export const MindyAvatar: React.FC<MindyAvatarProps> = ({
  variant = 'auto',
  crewId = 'milo',
  agentState,
  state,
  size = 56,
  responsive = false,
  tiltDeg = 0,
  disableFlightAnchor = false,
  isFlightHidden = false,
  className = '',
  sceneMode = 'compact',
  userAnalyser,
  aiAnalyser,
  audioVolumeRef,
  subtitleText,
  emoteRequest,
  interactive = true,
  onAvatarTap,
}) => {
  const resolvedState: MindyPortraitState = agentState ?? state ?? 'idle';
  const sizePx = resolveSizePx(size);
  const use3D = variant === '3d' || (variant === 'auto' && (responsive || sizePx >= 96));

  if (!use3D) {
    return (
      <MindyGirlPortrait
        crewId={crewId}
        state={resolvedState}
        size={size}
        tiltDeg={tiltDeg}
        disableFlightAnchor={disableFlightAnchor}
        isFlightHidden={isFlightHidden}
        className={className}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div
          className={`inline-flex items-center justify-center ${responsive ? 'w-full h-full' : ''} ${className}`}
          style={responsive ? undefined : { width: sizePx, height: sizePx }}
        >
          <MindyGirlPortrait
            crewId={crewId}
            state={resolvedState}
            size={responsive ? 144 : Math.min(sizePx, 192)}
            disableFlightAnchor
          />
        </div>
      }
    >
      <LazyCrewAvatar3D
        crewId={crewId}
        agentState={normalize3DState(resolvedState)}
        size={sizePx}
        responsive={responsive}
        sceneMode={sceneMode}
        userAnalyser={userAnalyser}
        aiAnalyser={aiAnalyser}
        audioVolumeRef={audioVolumeRef}
        subtitleText={subtitleText}
        emoteRequest={emoteRequest}
        interactive={interactive}
        onAvatarTap={onAvatarTap}
        className={className}
      />
    </Suspense>
  );
};

export default MindyAvatar;
