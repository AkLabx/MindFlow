import { useCallback, useEffect, useRef } from 'react';
import type React from 'react';
import { useLongPress } from '@/hooks/useLongPress';
import { triggerHaptic } from '@/lib/haptics';

const INTERACTIVE_DESCENDANT_SELECTOR = 'button, input, a, textarea, select, [role="button"]';

interface UseQuizCardLongPressDeleteParams {
  quizId: string;
  isEditing: boolean;
  onDelete: (id: string, e: React.MouseEvent) => void;
  delay?: number;
  movementThreshold?: number;
}

/**
 * Shared long-press-to-delete binding for Quiz History cards (`SavedQuizCard`, `AttemptedQuizCard`).
 * Replaces horizontal `drag="x"` gestures so `SwipeableTabViewport` swipes cleanly across tabs.
 */
export function useQuizCardLongPressDelete({
  quizId,
  isEditing,
  onDelete,
  delay = 480,
  movementThreshold = 10,
}: UseQuizCardLongPressDeleteParams) {
  const suppressNextClickRef = useRef(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleLongPress = useCallback(
    (e: React.PointerEvent) => {
      if (isEditing) return;
      suppressNextClickRef.current = true;
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
      }
      resetTimerRef.current = setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 600);

      void triggerHaptic('medium');
      onDelete(quizId, e as unknown as React.MouseEvent);
    },
    [isEditing, onDelete, quizId]
  );

  const longPressBindings = useLongPress(handleLongPress, undefined, {
    delay,
    movementThreshold,
    disabled: isEditing,
  });

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      suppressNextClickRef.current = false;
      if (isEditing) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(INTERACTIVE_DESCENDANT_SELECTOR)) return;
      longPressBindings.onPointerDown(e);
    },
    [isEditing, longPressBindings]
  );

  const shouldSuppressClick = useCallback(() => {
    if (!suppressNextClickRef.current) return false;
    suppressNextClickRef.current = false;
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = undefined;
    }
    return true;
  }, []);

  const onContextMenu = useCallback(
    (e: React.MouseEvent) => {
      if (isEditing) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea')) return;
      e.preventDefault();
    },
    [isEditing]
  );

  return {
    cardTouchProps: {
      onPointerDown,
      onPointerUp: longPressBindings.onPointerUp,
      onPointerMove: longPressBindings.onPointerMove,
      onPointerCancel: longPressBindings.onPointerCancel,
      onPointerLeave: longPressBindings.onPointerLeave,
      onContextMenu,
      style: !isEditing ? ({ WebkitTouchCallout: 'none' } as React.CSSProperties) : undefined,
    },
    shouldSuppressClick,
  };
}
