import React from 'react';
import { cn } from '../../../../utils/cn';

export type FilterColorTheme = 'indigo' | 'amber' | 'emerald' | 'sky' | 'violet';

const GROUP_THEME_STYLES: Record<
  FilterColorTheme,
  {
    card: string;
    headerBorder: string;
    iconWrap: string;
    title: string;
    badge: string;
    clearBtn: string;
  }
> = {
  indigo: {
    card: 'border-indigo-200/90 dark:border-indigo-800/70 bg-white dark:bg-slate-900/95',
    headerBorder: 'border-indigo-100 dark:border-indigo-900/50 bg-indigo-50/55 dark:bg-indigo-950/30',
    iconWrap: 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300',
    title: 'text-indigo-950 dark:text-indigo-100',
    badge: 'bg-indigo-600 text-white',
    clearBtn: 'text-indigo-700 dark:text-indigo-300 bg-indigo-100/80 hover:bg-indigo-200/80 dark:bg-indigo-900/50 dark:hover:bg-indigo-800/60',
  },
  amber: {
    card: 'border-amber-200/90 dark:border-amber-800/70 bg-white dark:bg-slate-900/95',
    headerBorder: 'border-amber-100 dark:border-amber-900/50 bg-amber-50/55 dark:bg-amber-950/30',
    iconWrap: 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300',
    title: 'text-amber-950 dark:text-amber-100',
    badge: 'bg-amber-600 text-white',
    clearBtn: 'text-amber-800 dark:text-amber-300 bg-amber-100/80 hover:bg-amber-200/80 dark:bg-amber-900/50 dark:hover:bg-amber-800/60',
  },
  emerald: {
    card: 'border-emerald-200/90 dark:border-emerald-800/70 bg-white dark:bg-slate-900/95',
    headerBorder: 'border-emerald-100 dark:border-emerald-900/50 bg-emerald-50/55 dark:bg-emerald-950/30',
    iconWrap: 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300',
    title: 'text-emerald-950 dark:text-emerald-100',
    badge: 'bg-emerald-600 text-white',
    clearBtn: 'text-emerald-800 dark:text-emerald-300 bg-emerald-100/80 hover:bg-emerald-200/80 dark:bg-emerald-900/50 dark:hover:bg-emerald-800/60',
  },
  sky: {
    card: 'border-sky-200/90 dark:border-sky-800/70 bg-white dark:bg-slate-900/95',
    headerBorder: 'border-sky-100 dark:border-sky-900/50 bg-sky-50/55 dark:bg-sky-950/30',
    iconWrap: 'bg-sky-100 dark:bg-sky-900/60 text-sky-700 dark:text-sky-300',
    title: 'text-sky-950 dark:text-sky-100',
    badge: 'bg-sky-600 text-white',
    clearBtn: 'text-sky-800 dark:text-sky-300 bg-sky-100/80 hover:bg-sky-200/80 dark:bg-sky-900/50 dark:hover:bg-sky-800/60',
  },
  violet: {
    card: 'border-violet-200/90 dark:border-violet-800/70 bg-white dark:bg-slate-900/95',
    headerBorder: 'border-violet-100 dark:border-violet-900/50 bg-violet-50/55 dark:bg-violet-950/30',
    iconWrap: 'bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300',
    title: 'text-violet-950 dark:text-violet-100',
    badge: 'bg-violet-600 text-white',
    clearBtn: 'text-violet-800 dark:text-violet-300 bg-violet-100/80 hover:bg-violet-200/80 dark:bg-violet-900/50 dark:hover:bg-violet-800/60',
  },
};

export interface FilterGroupProps {
  title: string;
  subtitle?: string;
  icon: React.ReactElement;
  children?: React.ReactNode;
  onClearAll?: () => void;
  showClearAll?: boolean;
  colorTheme?: FilterColorTheme;
  activeCount?: number;
  className?: string;
}

/**
 * Color-coded bordered card container for grouping related filter inputs.
 * Uses CSS layout/style containment to isolate row expand/collapse reflows.
 */
export function FilterGroup({
  title,
  subtitle,
  icon,
  children,
  onClearAll,
  showClearAll,
  colorTheme = 'indigo',
  activeCount = 0,
  className,
}: FilterGroupProps) {
  const theme = GROUP_THEME_STYLES[colorTheme];

  return (
    <fieldset
      data-filter-theme={colorTheme}
      style={{ contain: 'layout style' }}
      className={cn(
        'rounded-2xl border-2 shadow-xs flex flex-col min-w-0 overflow-hidden transition-colors',
        theme.card,
        className
      )}
    >
      <div
        className={cn(
          'flex items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4 sm:py-3 border-b w-full',
          theme.headerBorder
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className={cn(
              'w-8 h-8 rounded-xl flex items-center justify-center shrink-0',
              theme.iconWrap
            )}
          >
            {icon}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <legend className={cn('font-extrabold text-sm sm:text-base leading-tight p-0 truncate', theme.title)}>
                {title}
              </legend>
              {activeCount > 0 && (
                <span
                  className={cn(
                    'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums shrink-0',
                    theme.badge
                  )}
                >
                  {activeCount} active
                </span>
              )}
            </div>
            {subtitle && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {showClearAll && onClearAll && (
          <button
            type="button"
            onClick={onClearAll}
            className={cn(
              'min-h-[44px] min-w-[44px] px-3 py-1.5 inline-flex items-center justify-center rounded-xl text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0',
              theme.clearBtn
            )}
          >
            Clear
          </button>
        )}
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800/80 flex-1 min-w-0">
        {children}
      </div>
    </fieldset>
  );
}
