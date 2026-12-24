import { useState, useEffect, useRef } from 'react';

/**
 * Props for the useLearningTimer hook.
 */
interface UseLearningTimerProps {
  /** The initial time in seconds for the countdown. */
  initialTime: number;
  /** Unique identifier for the current question. Changing this resets the timer. */
  questionId: string;
  /** Whether the timer is currently paused. */
  isPaused: boolean;
  /** Callback fired when the timer reaches zero. */
  onTimeUp: () => void;
  /** Optional callback fired on every second tick. */
  onTick?: (timeLeft: number) => void;
}

/**
 * Custom hook for managing a per-question countdown timer (Learning Mode).
 *
 * It resets automatically when the `questionId` changes.
 * It respects the `isPaused` state.
 *
 * @param {UseLearningTimerProps} props - The hook configuration.
 * @returns {object} Timer state and helper functions.
 */
export function useLearningTimer({
  initialTime,
  questionId,
  isPaused,
  onTimeUp,
  onTick
}: UseLearningTimerProps) {
  const [timeLeft, setTimeLeft] = useState(initialTime);
  const timeLeftRef = useRef(initialTime);
  const deadlineMsRef = useRef<number | null>(null);
  const prevQuestionIdRef = useRef(questionId);
  const prevInitialTimeRef = useRef(initialTime);
  const firedRef = useRef(false);
  const onTimeUpRef = useRef(onTimeUp);
  const onTickRef = useRef(onTick);
  onTimeUpRef.current = onTimeUp;
  onTickRef.current = onTick;

  // Reset timer when switching to a new question or when initialTime genuinely changes
  useEffect(() => {
    if (
      prevQuestionIdRef.current !== questionId ||
      prevInitialTimeRef.current !== initialTime
    ) {
      prevQuestionIdRef.current = questionId;
      prevInitialTimeRef.current = initialTime;
      firedRef.current = false;
      timeLeftRef.current = initialTime;
      deadlineMsRef.current = isPaused ? null : Date.now() + initialTime * 1000;
      setTimeLeft(initialTime);
    }
  }, [initialTime, questionId, isPaused]);

  // Wall-clock anchored timer (handles Android WebView throttling & backgrounding without drift)
  useEffect(() => {
    if (isPaused) {
      deadlineMsRef.current = null;
      return;
    }

    if (timeLeftRef.current <= 0) {
      if (!firedRef.current) {
        firedRef.current = true;
        onTimeUpRef.current();
      }
      return;
    }

    deadlineMsRef.current = Date.now() + timeLeftRef.current * 1000;

    const syncFromClock = () => {
      const deadline = deadlineMsRef.current;
      if (deadline === null) return;
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      if (next !== timeLeftRef.current) {
        timeLeftRef.current = next;
        setTimeLeft(next);
        onTickRef.current?.(next);
      }
      if (next <= 0 && !firedRef.current) {
        firedRef.current = true;
        deadlineMsRef.current = null;
        onTimeUpRef.current();
      }
    };

    const intervalId = setInterval(syncFromClock, 500);
    const handleVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        syncFromClock();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }

    return () => {
      clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
    };
  }, [isPaused, questionId]);

  /**
   * Formats seconds into MM:SS string.
   * @param {number} seconds
   * @returns {string} formatted string (e.g. "01:30")
   */
  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return {
    timeLeft,
    timeLeftRef,
    formatTime
  };
}
