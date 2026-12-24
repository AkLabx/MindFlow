import React, { useSyncExternalStore } from 'react';
import { Clock } from 'lucide-react';

export interface ExamClockStore {
    getSnapshot: () => number;
    setSeconds: (nextSeconds: number) => void;
    subscribe: (listener: () => void) => () => void;
}

/**
 * Lightweight external store isolating 1-second CBT countdown ticks
 * from the root 150-question React tree (`PERF-01`).
 */
export const createExamClockStore = (initialSeconds: number = 0): ExamClockStore => {
    let currentSeconds = Number.isFinite(initialSeconds)
        ? Math.max(0, Math.floor(initialSeconds))
        : 0;
    const listeners = new Set<() => void>();

    return {
        getSnapshot: () => currentSeconds,
        setSeconds: (nextSeconds: number) => {
            const safe = Number.isFinite(nextSeconds)
                ? Math.max(0, Math.floor(nextSeconds))
                : 0;
            if (safe === currentSeconds) return;
            currentSeconds = safe;
            listeners.forEach((listener) => listener());
        },
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
};

const noopSubscribe = () => () => {};

export interface ExamCountdownClockProps {
    clockStore?: ExamClockStore | null;
    fallbackSeconds: number;
    formatCountdown: (totalSeconds: number) => string;
    urgentThresholdSeconds?: number;
    variant: 'bpsc' | 'tcs' | 'eduquity';
}

const CLOCK_VARIANTS = {
    bpsc: {
        base: 'min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-xl border font-mono font-black text-xs sm:text-sm inline-flex items-center gap-1.5',
        normal: 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300',
        urgent: 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-300 animate-pulse',
    },
    tcs: {
        base: 'min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-lg border font-mono font-black text-xs sm:text-sm inline-flex items-center gap-1.5',
        normal: 'bg-slate-900/50 border-white/20 text-sky-100',
        urgent: 'bg-rose-600 border-rose-400 text-white animate-pulse',
    },
    eduquity: {
        base: 'min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-xl border font-mono font-black text-xs sm:text-sm inline-flex items-center gap-1.5',
        normal: 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-200',
        urgent: 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-300 animate-pulse',
    },
} as const;

export const ExamCountdownClock: React.FC<ExamCountdownClockProps> = React.memo(
    ({
        clockStore,
        fallbackSeconds,
        formatCountdown,
        urgentThresholdSeconds = 300,
        variant,
    }) => {
        const remainingSeconds = useSyncExternalStore(
            clockStore ? clockStore.subscribe : noopSubscribe,
            clockStore ? clockStore.getSnapshot : () => fallbackSeconds,
            () => fallbackSeconds
        );
        const isUrgent = remainingSeconds <= urgentThresholdSeconds;
        const styles = CLOCK_VARIANTS[variant];

        return (
            <div
                role="timer"
                aria-label="Time remaining"
                data-testid="cbt-countdown-timer"
                className={`${styles.base} ${isUrgent ? styles.urgent : styles.normal}`}
            >
                <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{formatCountdown(remainingSeconds)}</span>
            </div>
        );
    }
);
ExamCountdownClock.displayName = 'ExamCountdownClock';
