import React from 'react';
import { cn } from '../../../../utils/cn';
import { triggerHaptic } from '@/lib/haptics';
import { InfoTooltip } from '@/components/ui/InfoTooltip';
import type { FilterColorTheme } from './FilterGroup';

export interface ScrollableCapsulesProps {
  label?: string;
  ariaLabel?: string;
  options: string[];
  optionLabels?: Record<string, string>;
  selectedOptions: string[];
  onOptionToggle: (option: string) => void;
  counts?: { [key: string]: number };
  allowMultiple?: boolean;
  tooltip?: string;
  emptyMessage?: string;
  isLoading?: boolean;
  hideZeroCount?: boolean;
  maxRows?: number;
  accentColor?: FilterColorTheme;
}

const ACCENT_SELECTED_STYLES: Record<
  FilterColorTheme,
  { pill: string; badge: string; labelBadge: string; ring: string }
> = {
  indigo: {
    pill: 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-500/20',
    badge: 'bg-indigo-500/40 text-white',
    labelBadge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-200 border border-indigo-200/80 dark:border-indigo-800/60',
    ring: 'focus-visible:ring-indigo-500',
  },
  amber: {
    pill: 'bg-amber-600 text-white border-amber-600 shadow-sm shadow-amber-500/20',
    badge: 'bg-amber-500/40 text-white',
    labelBadge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200 border border-amber-200/80 dark:border-amber-800/60',
    ring: 'focus-visible:ring-amber-500',
  },
  emerald: {
    pill: 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-500/20',
    badge: 'bg-emerald-500/40 text-white',
    labelBadge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200 border border-emerald-200/80 dark:border-emerald-800/60',
    ring: 'focus-visible:ring-emerald-500',
  },
  sky: {
    pill: 'bg-sky-600 text-white border-sky-600 shadow-sm shadow-sky-500/20',
    badge: 'bg-sky-500/40 text-white',
    labelBadge: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-200 border border-sky-200/80 dark:border-sky-800/60',
    ring: 'focus-visible:ring-sky-500',
  },
  violet: {
    pill: 'bg-violet-600 text-white border-violet-600 shadow-sm shadow-violet-500/20',
    badge: 'bg-violet-500/40 text-white',
    labelBadge: 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-200 border border-violet-200/80 dark:border-violet-800/60',
    ring: 'focus-visible:ring-violet-500',
  },
};

export const ScrollableCapsules = React.memo(function ScrollableCapsules({
  label,
  ariaLabel,
  options,
  optionLabels,
  selectedOptions,
  onOptionToggle,
  counts,
  tooltip,
  emptyMessage,
  isLoading,
  hideZeroCount = false,
  maxRows = 1,
  accentColor = 'indigo',
}: ScrollableCapsulesProps) {
  const visibleOptions = React.useMemo(() => {
    return options.filter((opt) => {
      if (!hideZeroCount || !counts) return true;
      return selectedOptions.includes(opt) || (counts[opt] || 0) > 0;
    });
  }, [options, hideZeroCount, counts, selectedOptions]);

  const actualRows = Math.min(maxRows, visibleOptions.length > 0 ? visibleOptions.length : 1);
  const accent = ACCENT_SELECTED_STYLES[accentColor];

  return (
    <div className="w-full min-w-0 max-w-full pb-3 border-b border-slate-200/80 dark:border-slate-700/70 last:border-b-0 last:pb-0">
      {label && (
        <div className="flex items-center gap-2 mb-2">
          <span
            className={cn(
              'inline-flex items-center px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider rounded-md',
              accent.labelBadge
            )}
          >
            {label}
          </span>
          {tooltip && <InfoTooltip label={label} text={tooltip} />}
        </div>
      )}

      {/* Scrollable Container */}
      <div
        className={cn(
          'overflow-x-auto overscroll-x-contain py-1.5 -mx-1 px-1 scrollbar-hide gap-2 w-full min-w-0',
          maxRows > 1 && visibleOptions.length > 0 ? 'grid' : 'flex snap-x snap-mandatory'
        )}
        style={{
          WebkitOverflowScrolling: 'touch',
          ...(maxRows > 1 && visibleOptions.length > 0 && {
            gridAutoFlow: 'column',
            gridTemplateRows: `repeat(${actualRows}, min-content)`,
            justifyItems: 'start',
          }),
        }}
        role="group"
        aria-label={ariaLabel || label || 'Capsule Filter Group'}
      >
        {isLoading ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={`skeleton-${idx}`}
              className={cn(
                'flex-shrink-0 py-2 px-8 rounded-full h-[44px] w-24 bg-slate-200 dark:bg-slate-800 animate-pulse border border-transparent',
                maxRows === 1 && 'snap-center'
              )}
            />
          ))
        ) : visibleOptions.length === 0 ? (
          <div className="flex items-center justify-center w-full py-2.5 px-3 text-xs sm:text-sm text-slate-500 dark:text-slate-400 italic bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
            {emptyMessage || 'No matching options for current filters'}
          </div>
        ) : (
          visibleOptions.map((option) => {
            const count = counts?.[option] || 0;
            const isSelected = selectedOptions.includes(option);
            const isDisabled = !isSelected && count === 0;
            const displayLabel = optionLabels?.[option] ?? option;

            return (
              <button
                key={option}
                type="button"
                onClick={() => {
                  if (!isDisabled) {
                    triggerHaptic('light');
                    onOptionToggle(option);
                  }
                }}
                disabled={isDisabled}
                aria-pressed={isSelected}
                className={cn(
                  'flex-shrink-0 whitespace-nowrap min-h-[44px] py-2 px-3.5 rounded-full text-xs sm:text-sm font-semibold transition-all duration-150 border flex items-center gap-2 outline-none select-none touch-manipulation scroll-mb-28 focus-visible:ring-2 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 cursor-pointer',
                  accent.ring,
                  maxRows === 1 && 'snap-center',
                  isSelected
                    ? `${accent.pill} active:scale-95`
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 hover:border-slate-300 dark:hover:border-slate-600 active:scale-95 active:bg-slate-100 dark:active:bg-slate-700',
                  isDisabled &&
                    'opacity-40 cursor-not-allowed active:scale-100 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-200 dark:hover:border-slate-700'
                )}
              >
                <span>{displayLabel}</span>
                <span
                  className={cn(
                    'text-[10px] px-1.5 py-0.5 rounded-full transition-colors font-bold tabular-nums',
                    isSelected
                      ? accent.badge
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
});
