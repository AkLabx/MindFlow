import React from 'react';
import { cn } from '@/utils/cn';

export interface ActiveQuestionSwipeStageProps {
  viewportRef: React.RefObject<HTMLDivElement | null>;
  trackRef: React.RefObject<HTMLDivElement | null>;
  activePanelRef: React.RefObject<HTMLDivElement | null>;
  activeKey: string;
  prevKey?: string | null;
  nextKey?: string | null;
  renderPrev?: () => React.ReactNode;
  renderActive: () => React.ReactNode;
  renderNext?: () => React.ReactNode;
  touchHandlers?: {
    onTouchStart?: (e: React.TouchEvent<HTMLElement>) => void;
    onTouchMove?: (e: React.TouchEvent<HTMLElement>) => void;
    onTouchEnd?: (e: React.TouchEvent<HTMLElement>) => void;
    onTouchCancel?: () => void;
  };
  attachTouchHandlersToViewport?: boolean;
  className?: string;
  testId?: string;
}

/**
 * 3-panel GPU-composited (`translate3d`) horizontal swipe stage for active quiz
 * and CBT exam shells (`-100%` / `0%` / `+100%`), matching `UnifiedSolutionViewerView`.
 */
export const ActiveQuestionSwipeStage: React.FC<ActiveQuestionSwipeStageProps> = ({
  viewportRef,
  trackRef,
  activePanelRef,
  activeKey,
  prevKey,
  nextKey,
  renderPrev,
  renderActive,
  renderNext,
  touchHandlers,
  attachTouchHandlersToViewport = false,
  className,
  testId,
}) => {
  const showPrev = Boolean(prevKey && renderPrev);
  const showNext = Boolean(nextKey && renderNext);

  return (
    <div
      ref={viewportRef}
      data-testid={testId}
      {...(attachTouchHandlersToViewport ? touchHandlers : undefined)}
      className={cn('relative w-full overflow-x-clip overflow-y-visible touch-pan-y', className)}
    >
      <div
        ref={trackRef}
        data-testid={testId ? `${testId}-track` : undefined}
        className="relative w-full will-change-transform"
      >
        {showPrev && renderPrev && (
          <div
            key={`prev-${prevKey}`}
            aria-hidden="true"
            style={{ transform: 'translate3d(-100%, 0, 0)' }}
            className="absolute inset-x-0 top-0 bottom-0 w-full overflow-hidden pointer-events-none select-none"
          >
            {renderPrev()}
          </div>
        )}

        <div
          ref={activePanelRef}
          key={`active-${activeKey}`}
          className="relative w-full"
        >
          {renderActive()}
        </div>

        {showNext && renderNext && (
          <div
            key={`next-${nextKey}`}
            aria-hidden="true"
            style={{ transform: 'translate3d(100%, 0, 0)' }}
            className="absolute inset-x-0 top-0 bottom-0 w-full overflow-hidden pointer-events-none select-none"
          >
            {renderNext()}
          </div>
        )}
      </div>
    </div>
  );
};
