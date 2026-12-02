import React from 'react';

export interface PaceSmileyBadgeProps {
    status: 'fast' | 'slow' | 'neutral';
    size?: number;
    className?: string;
    label?: string;
}

/**
 * Compact stopwatch + smiley face indicator for per-question pace relative to peer average time:
 * - 'fast' (green happy face): userSeconds <= avgSeconds
 * - 'slow' (red sad face): userSeconds > avgSeconds
 * - 'neutral' (slate face): unattempted or peer baseline unavailable
 */
export const PaceSmileyBadge: React.FC<PaceSmileyBadgeProps> = ({
    status,
    size = 20,
    className = '',
    label,
}) => {
    const strokeColor =
        status === 'fast'
            ? 'text-emerald-600 dark:text-emerald-400'
            : status === 'slow'
              ? 'text-rose-500 dark:text-rose-400'
              : 'text-slate-400 dark:text-slate-500';

    const titleText =
        label ??
        (status === 'fast'
            ? 'Faster than peer average'
            : status === 'slow'
              ? 'Slower than peer average'
              : 'No pace comparison available');

    return (
        <span
            className={`inline-flex items-center justify-center shrink-0 ${strokeColor} ${className}`}
            title={titleText}
            aria-label={titleText}
            data-pace-status={status}
        >
            <svg
                width={size}
                height={size}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
            >
                {/* Stopwatch top crown & side button */}
                <path d="M10 2h4" />
                <path d="M12 2v2" />
                <path d="m19 5 1.5 1.5" />
                {/* Circular face */}
                <circle cx="12" cy="13" r="8.5" />
                {/* Eyes */}
                <circle cx="9.25" cy="11.5" r="0.85" fill="currentColor" stroke="none" />
                <circle cx="14.75" cy="11.5" r="0.85" fill="currentColor" stroke="none" />
                {/* Smile / Frown / Neutral mouth */}
                {status === 'fast' ? (
                    <path d="M8.8 14.8c.8 1.35 1.9 2 3.2 2s2.4-.65 3.2-2" />
                ) : status === 'slow' ? (
                    <path d="M8.8 16.6c.8-1.3 1.9-1.95 3.2-1.95s2.4.65 3.2 1.95" />
                ) : (
                    <path d="M9.5 15.5h5" />
                )}
            </svg>
        </span>
    );
};
