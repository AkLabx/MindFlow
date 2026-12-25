import React from 'react';
import { Brain, BrainCircuit, Mic, Sparkles } from 'lucide-react';
import { MindyGirlPortrait, type MindyPortraitState } from './MindyAvatar';
import { cn } from '@/utils/cn';
import type { CrewAvatarId } from '../config/crewPersonas';

/**
 * Single Source of Truth (SSOT) for every AI icon across MindFlow.
 * Updating any variant here immediately synchronizes:
 * - `tutor`: Ask AI Tutor buttons & modals (Mistake Notebook, QuizQuestionDisplay, SolutionAskAiCard)
 * - `viva`: Hands-Free Live Oral Quiz Master buttons on Custom Quiz cards (Created & Completed)
 * - `chat`: AI Chat header & assistant message avatars
 * - `companion`: Dashboard greeting Mindy portrait & flight source
 * - `orb`: Global bottom navigation center AI button
 * - `brand`: Top MindFlow neural circuit brand mark
 */
export type MindFlowAiIconVariant =
  | 'tutor'
  | 'viva'
  | 'chat'
  | 'companion'
  | 'orb'
  | 'brand';

export type MindFlowAiIconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface MindFlowAiIconProps {
  variant?: MindFlowAiIconVariant;
  size?: MindFlowAiIconSize;
  crewId?: CrewAvatarId;
  state?: MindyPortraitState;
  animated?: boolean;
  className?: string;
}

const PORTRAIT_SIZE_PX: Record<MindFlowAiIconSize, number> = {
  xs: 22,
  sm: 28,
  md: 36,
  lg: 44,
  xl: 56,
};

const ICON_SIZE_CLASS: Record<MindFlowAiIconSize, string> = {
  xs: 'w-4 h-4',
  sm: 'w-5 h-5',
  md: 'w-7 h-7',
  lg: 'w-8 h-8',
  xl: 'w-9 h-9',
};

export const MindFlowAiIcon: React.FC<MindFlowAiIconProps> = ({
  variant = 'tutor',
  size = 'sm',
  crewId = 'milo',
  state = 'waving',
  animated = false,
  className = '',
}) => {
  if (variant === 'orb') {
    return (
      <Brain
        data-testid="mindflow-ai-icon"
        data-ai-icon-variant="orb"
        className={cn(ICON_SIZE_CLASS[size], animated && 'animate-pulse', className)}
        aria-hidden="true"
      />
    );
  }

  if (variant === 'brand') {
    return (
      <BrainCircuit
        data-testid="mindflow-ai-icon"
        data-ai-icon-variant="brand"
        className={cn(ICON_SIZE_CLASS[size], className)}
        aria-hidden="true"
      />
    );
  }

  const px = PORTRAIT_SIZE_PX[size] ?? 28;

  if (variant === 'viva') {
    return (
      <span
        data-testid="mindflow-ai-icon"
        data-ai-icon-variant="viva"
        className={cn('relative inline-flex items-center justify-center shrink-0', className)}
        aria-hidden="true"
      >
        <MindyGirlPortrait
          crewId={crewId}
          size={px}
          state={state === 'waving' ? 'cheering' : state}
          disableFlightAnchor
        />
        <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-600 text-white ring-[1.5px] ring-white dark:ring-slate-900 flex items-center justify-center shadow-xs">
          <Mic className="w-2 h-2 stroke-[2.6]" />
        </span>
      </span>
    );
  }

  if (variant === 'tutor') {
    return (
      <span
        data-testid="mindflow-ai-icon"
        data-ai-icon-variant="tutor"
        className={cn('relative inline-flex items-center justify-center shrink-0', className)}
        aria-hidden="true"
      >
        <MindyGirlPortrait
          crewId={crewId}
          size={px}
          state={state}
          disableFlightAnchor
        />
        <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-indigo-600 text-amber-200 ring-[1.5px] ring-white dark:ring-slate-900 flex items-center justify-center shadow-xs">
          <Sparkles className="w-2 h-2 fill-current" />
        </span>
      </span>
    );
  }

  if (variant === 'chat') {
    return (
      <span
        data-testid="mindflow-ai-icon"
        data-ai-icon-variant="chat"
        className={cn(
          'relative inline-flex items-center justify-center shrink-0',
          animated && 'animate-pulse',
          className
        )}
        aria-hidden="true"
      >
        <MindyGirlPortrait
          crewId={crewId}
          size={px}
          state={animated ? 'curious' : state}
          disableFlightAnchor
        />
      </span>
    );
  }

  // variant === 'companion'
  return (
    <span
      data-testid="mindflow-ai-icon"
      data-ai-icon-variant="companion"
      className={cn('relative inline-flex items-center justify-center shrink-0', className)}
      aria-hidden="true"
    >
      <MindyGirlPortrait
        crewId={crewId}
        size={px}
        state={state}
        disableFlightAnchor
      />
    </span>
  );
};

export default MindFlowAiIcon;
