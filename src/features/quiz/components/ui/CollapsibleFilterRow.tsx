import React, { useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../../../utils/cn';
import { triggerHaptic } from '@/lib/haptics';
import type { FilterColorTheme } from './FilterGroup';

const ROW_ACCENT_STYLES: Record<
  FilterColorTheme,
  {
    bar: string;
    activeRowBg: string;
    badge: string;
    chevron: string;
    ring: string;
  }
> = {
  indigo: {
    bar: 'bg-indigo-500 dark:bg-indigo-400',
    activeRowBg: 'bg-indigo-50/45 dark:bg-indigo-950/20',
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-200 border-indigo-200/80 dark:border-indigo-700/60',
    chevron: 'text-indigo-600 dark:text-indigo-400',
    ring: 'focus-visible:ring-indigo-500',
  },
  amber: {
    bar: 'bg-amber-500 dark:bg-amber-400',
    activeRowBg: 'bg-amber-50/45 dark:bg-amber-950/20',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200 border-amber-200/80 dark:border-amber-700/60',
    chevron: 'text-amber-600 dark:text-amber-400',
    ring: 'focus-visible:ring-amber-500',
  },
  emerald: {
    bar: 'bg-emerald-500 dark:bg-emerald-400',
    activeRowBg: 'bg-emerald-50/45 dark:bg-emerald-950/20',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200 border-emerald-200/80 dark:border-emerald-700/60',
    chevron: 'text-emerald-600 dark:text-emerald-400',
    ring: 'focus-visible:ring-emerald-500',
  },
  sky: {
    bar: 'bg-sky-500 dark:bg-sky-400',
    activeRowBg: 'bg-sky-50/45 dark:bg-sky-950/20',
    badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200 border-sky-200/80 dark:border-sky-700/60',
    chevron: 'text-sky-600 dark:text-sky-400',
    ring: 'focus-visible:ring-sky-500',
  },
  violet: {
    bar: 'bg-violet-500 dark:bg-violet-400',
    activeRowBg: 'bg-violet-50/45 dark:bg-violet-950/20',
    badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-200 border-violet-200/80 dark:border-violet-700/60',
    chevron: 'text-violet-600 dark:text-violet-400',
    ring: 'focus-visible:ring-violet-500',
  },
};

export interface CollapsibleFilterRowProps {
  id: string;
  label: string;
  hint?: string;
  colorTheme: FilterColorTheme;
  isOpen?: boolean;
  onToggle?: () => void;
  selectedCount?: number;
  selectedSummary?: string;
  availableCount?: number;
  /** Optional trailing icon/element instead of rotating chevron (e.g. search lens for Tags sheet). */
  trailingElement?: React.ReactNode;
  /** If true, renders as a direct action trigger (e.g. opens bottom sheet) with no collapsible body. */
  isActionRow?: boolean;
  children?: React.ReactNode;
}

/**
 * >=48px clickable vertical-accent (`▌`) filter row.
 * Lazy-mounts `children` only while `isOpen` is true to keep mobile DOM ultra-light (<16ms INP).
 */
export const CollapsibleFilterRow: React.FC<CollapsibleFilterRowProps> = React.memo(
  ({
    id,
    label,
    hint,
    colorTheme,
    isOpen = false,
    onToggle,
    selectedCount = 0,
    selectedSummary,
    availableCount,
    trailingElement,
    isActionRow = false,
    children,
  }) => {
    const reactId = useId();
    const panelId = `filter-row-panel-${id}-${reactId}`;
    const accent = ROW_ACCENT_STYLES[colorTheme];
    const prefersReducedMotion = useReducedMotion();

    return (
      <div className="min-w-0" data-filter-row={id}>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onToggle?.();
          }}
          aria-expanded={isActionRow ? undefined : isOpen}
          aria-controls={isActionRow ? undefined : panelId}
          className={cn(
            'w-full min-h-[48px] px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors active:scale-[0.99] touch-manipulation cursor-pointer scroll-mb-28 outline-none focus-visible:ring-2 focus-visible:ring-inset',
            accent.ring,
            isOpen || selectedCount > 0
              ? accent.activeRowBg
              : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/50'
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {/* Vertical Accent Bar (▌) */}
            <span
              aria-hidden="true"
              className={cn('w-1 h-7 rounded-full shrink-0', accent.bar)}
            />

            {/* Left Chevron directly next to label for fast vertical scanning */}
            {!isActionRow && (
              <ChevronRight
                aria-hidden="true"
                className={cn(
                  'w-4 h-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none',
                  isOpen ? `rotate-90 ${accent.chevron}` : 'text-slate-400 dark:text-slate-500'
                )}
              />
            )}

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                  {label}
                </span>
                {typeof availableCount === 'number' && !isActionRow && (
                  <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                    ({availableCount})
                  </span>
                )}
              </div>
              {selectedSummary ? (
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 truncate mt-0.5">
                  {selectedSummary}
                </p>
              ) : hint ? (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {hint}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedCount > 0 && (
              <span
                className={cn(
                  'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-extrabold border tabular-nums',
                  accent.badge
                )}
              >
                {selectedCount} selected
              </span>
            )}
            {trailingElement}
          </div>
        </button>

        {/* Lazy-mounted body: zero DOM nodes while collapsed, smooth reduced-motion-safe reveal on unfold */}
        {!isActionRow && isOpen && (
          <motion.div
            id={panelId}
            initial={prefersReducedMotion ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
            }
            className="px-3.5 sm:px-4 pb-3.5 pt-2.5 bg-slate-50/60 dark:bg-slate-950/35 border-t border-slate-100 dark:border-slate-800/70 space-y-3 min-w-0"
          >
            {children}
          </motion.div>
        )}
      </div>
    );
  }
);
