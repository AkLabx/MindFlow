import React, { lazy, Suspense } from 'react';
import { CrewMascot, MascotVisualState } from '@/features/onboarding/components/MindFlowCrewMascots';
import type { CrewAvatar3DProps, Avatar3DState } from './CrewAvatar3D';

const LazyCrewAvatar3D = lazy(() =>
  import('./CrewAvatar3D').then((m) => ({ default: m.CrewAvatar3D }))
);

function mapFallbackState(state: Avatar3DState = 'idle'): MascotVisualState {
  if (state === 'sleeping') return 'sleeping';
  if (state === 'cheering' || state === 'speaking') return 'cheering';
  if (state === 'thinking' || state === 'listening') return 'curious';
  return 'waving';
}

/**
 * Lazy-loaded Three.js 3D Mindy Avatar wrapper with 0ms SVG `<CrewMascot />` fallback.
 * Keeps `three` out of non-AI route chunks while ensuring zero flash during hydration.
 */
export const CrewAvatarStage: React.FC<CrewAvatar3DProps> = (props) => {
  const {
    crewId = 'milo',
    agentState = 'idle',
    size = 200,
    responsive = false,
    className = '',
  } = props;
  const fallbackSize =
    size >= 160 ? 'hero' : size >= 100 ? 'xl' : size >= 70 ? 'lg' : size >= 48 ? 'md' : 'sm';

  return (
    <Suspense
      fallback={
        <div
          className={`inline-flex items-center justify-center ${responsive ? 'w-full h-full' : ''} ${className}`}
          style={responsive ? undefined : { width: size, height: size }}
        >
          <CrewMascot
            id={crewId}
            size={fallbackSize}
            state={mapFallbackState(agentState)}
            disableFlightAnchor
          />
        </div>
      }
    >
      <LazyCrewAvatar3D {...props} />
    </Suspense>
  );
};
