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
  const onTimeUpRef = useRef(onTimeUp);
  const onTickRef = useRef(onTick);
  onTimeUpRef.current = onTimeUp;
  onTickRef.current = onTick;

  // Reset timer when switching to a new question or if initialTime updates
  useEffect(() => {
    setTimeLeft(initialTime);
    timeLeftRef.current = initialTime;
  }, [initialTime, questionId]);

  // Timer interval logic (refs prevent parent re-renders from starving/resetting the 1s tick)
  useEffect(() => {
    if (isPaused) {
      return;
    }

    const intervalId = setInterval(() => {
      const current = timeLeftRef.current;
      if (current <= 0) {
        clearInterval(intervalId);
        onTimeUpRef.current();
        return;
      }
      const newTime = current - 1;
      timeLeftRef.current = newTime;
      setTimeLeft(newTime);
      onTickRef.current?.(newTime);
    }, 1000);

    return () => clearInterval(intervalId);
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
