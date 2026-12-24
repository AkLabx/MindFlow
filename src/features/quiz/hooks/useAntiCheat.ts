import { useCallback, useEffect, useRef, useState } from 'react';

interface UseAntiCheatProps {
  isEnabled: boolean;
  maxViolations?: number;
  /** When true, counts tab switches silently without triggering max-violation penalties or alerts. */
  telemetryOnly?: boolean;
  onViolation?: (violationCount: number) => void;
  onMaxViolationsReached?: () => void;
  /** Debounce window in ms to collapse simultaneous visibilitychange + blur events. */
  debounceMs?: number;
}

/**
 * Tab-switch detection & opt-in telemetry hook (`DEC-0060`: zero `window.alert` popups).
 * Defaults to debouncing simultaneous `visibilitychange` + `blur` fires within 400ms.
 */
export function useAntiCheat({
    isEnabled,
    maxViolations = 3,
    telemetryOnly = false,
    onViolation,
    onMaxViolationsReached,
    debounceMs = 400,
}: UseAntiCheatProps) {
    const [violations, setViolations] = useState(0);
    const violationsRef = useRef(0);
    const lastTriggerAtRef = useRef(0);
    const onViolationRef = useRef(onViolation);
    const onMaxViolationsReachedRef = useRef(onMaxViolationsReached);
    onViolationRef.current = onViolation;
    onMaxViolationsReachedRef.current = onMaxViolationsReached;

    const resetViolations = useCallback(() => {
        violationsRef.current = 0;
        lastTriggerAtRef.current = 0;
        setViolations(0);
    }, []);

    useEffect(() => {
        if (!isEnabled) return;

        const triggerViolation = () => {
            const now = Date.now();
            if (debounceMs > 0 && now - lastTriggerAtRef.current < debounceMs) {
                return;
            }
            lastTriggerAtRef.current = now;

            const newCount = violationsRef.current + 1;
            violationsRef.current = newCount;
            setViolations(newCount);

            onViolationRef.current?.(newCount);

            if (!telemetryOnly && newCount >= maxViolations) {
                onMaxViolationsReachedRef.current?.();
            }
        };

        const handleVisibilityChange = () => {
            if (document.hidden) {
                triggerViolation();
            }
        };

        const handleWindowBlur = () => {
            triggerViolation();
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('blur', handleWindowBlur);

        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('blur', handleWindowBlur);
        };
    }, [debounceMs, isEnabled, maxViolations, telemetryOnly]);

    return { violations, resetViolations };
}
