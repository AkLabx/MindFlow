import React from 'react';
import { X, Filter } from 'lucide-react';
import { InitialFilters } from '../../types';
import { getExamDisplayLabel } from '../../constants/examDomains';
import type { FilterColorTheme } from './FilterGroup';

/**
 * Props for the ActiveFiltersBar component.
 */
interface ActiveFiltersBarProps {
  /** The current state of selected filters. */
  filters: InitialFilters;
  /** Callback to remove a specific filter value. */
  onRemoveFilter: (key: keyof InitialFilters, value?: string) => void;
  /** Callback to clear all filters. */
  onClearAll: () => void;
  /** Array of filter keys that cannot be removed by the user. */
  lockedFilterKeys?: Array<keyof InitialFilters>;
}

const FILTER_KEY_META: Partial<
  Record<keyof InitialFilters, { label: string; theme: FilterColorTheme }>
> = {
  subject: { label: 'Subject', theme: 'indigo' },
  topic: { label: 'Topic', theme: 'indigo' },
  subTopic: { label: 'Sub-Topic', theme: 'indigo' },
  difficulty: { label: 'Difficulty', theme: 'amber' },
  examName: { label: 'Exam', theme: 'emerald' },
  examYear: { label: 'Year', theme: 'emerald' },
  examDateShift: { label: 'Shift', theme: 'emerald' },
  questionType: { label: 'Format', theme: 'sky' },
  tags: { label: 'Tag', theme: 'violet' },
};

const CHIP_THEME_CLASSES: Record<
  FilterColorTheme,
  { chip: string; removeBtn: string; iconWrap: string }
> = {
  indigo: {
    chip: 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-700',
    removeBtn: 'hover:bg-indigo-200/70 dark:hover:bg-indigo-800/60',
    iconWrap: 'bg-indigo-200 dark:bg-indigo-800',
  },
  amber: {
    chip: 'bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-700',
    removeBtn: 'hover:bg-amber-200/70 dark:hover:bg-amber-800/60',
    iconWrap: 'bg-amber-200 dark:bg-amber-800',
  },
  emerald: {
    chip: 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-700',
    removeBtn: 'hover:bg-emerald-200/70 dark:hover:bg-emerald-800/60',
    iconWrap: 'bg-emerald-200 dark:bg-emerald-800',
  },
  sky: {
    chip: 'bg-sky-100 dark:bg-sky-900/50 text-sky-900 dark:text-sky-200 border-sky-200 dark:border-sky-700',
    removeBtn: 'hover:bg-sky-200/70 dark:hover:bg-sky-800/60',
    iconWrap: 'bg-sky-200 dark:bg-sky-800',
  },
  violet: {
    chip: 'bg-violet-100 dark:bg-violet-900/50 text-violet-900 dark:text-violet-200 border-violet-200 dark:border-violet-700',
    removeBtn: 'hover:bg-violet-200/70 dark:hover:bg-violet-800/60',
    iconWrap: 'bg-violet-200 dark:bg-violet-800',
  },
};

/**
 * Displays active filters as color-coded removable pills matching the 5 semantic filter groups:
 * Classification (Indigo), Properties (Amber), Source (Emerald), Format (Sky), Deep Diagnostics (Violet).
 */
export const ActiveFiltersBar: React.FC<ActiveFiltersBarProps> = ({
  filters,
  onRemoveFilter,
  onClearAll,
  lockedFilterKeys = [],
}) => {
  const hasFilters = Object.values(filters).some((arr: string[]) => arr.length > 0);
  const hasRemovableFilters = Object.keys(filters).some(
    (key) =>
      (filters[key as keyof InitialFilters] || []).length > 0 &&
      !lockedFilterKeys.includes(key as keyof InitialFilters)
  );

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 shadow-xs transition-all">
      <div className="flex items-center justify-between mb-2.5">
        <h2 className="text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2 m-0">
          <Filter className="w-4 h-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          <span>Active Filters</span>
        </h2>
        {hasRemovableFilters && (
          <button
            type="button"
            onClick={onClearAll}
            className="min-h-[44px] min-w-[44px] px-3 py-1.5 inline-flex items-center justify-center rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 active:scale-95 touch-manipulation transition-colors cursor-pointer"
          >
            Clear All
          </button>
        )}
      </div>

      <div className="min-h-[32px] flex flex-wrap gap-2 items-center">
        {!hasFilters && (
          <span className="text-xs sm:text-sm text-slate-400 italic">
            No filters selected. Tap any category above to refine questions.
          </span>
        )}

        {(Object.keys(filters) as Array<keyof InitialFilters>).map((key) => {
          const isLocked = lockedFilterKeys.includes(key);
          const meta = FILTER_KEY_META[key] ?? { label: key, theme: 'indigo' as FilterColorTheme };
          const styles = CHIP_THEME_CLASSES[meta.theme];

          return (filters[key] || []).map((val) => {
            const displayVal = key === 'examName' ? getExamDisplayLabel(val) : val;
            return (
              <div
                key={`${key}-${val}`}
                data-chip-theme={meta.theme}
                className={`inline-flex items-center gap-1 min-h-[44px] pl-3 ${
                  isLocked ? 'pr-3 py-2' : 'pr-1 py-0.5'
                } rounded-full text-xs font-bold shadow-xs border ${
                  isLocked
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    : styles.chip
                }`}
              >
                <span className="opacity-75 font-semibold mr-0.5">{meta.label}:</span>
                <span>{displayVal}</span>
                {!isLocked && (
                  <button
                    type="button"
                    onClick={() => onRemoveFilter(key, val)}
                    aria-label={`Remove ${meta.label} filter ${displayVal}`}
                    className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full active:scale-95 touch-manipulation transition-colors cursor-pointer ${styles.removeBtn}`}
                  >
                    <span className={`rounded-full p-1 inline-flex items-center justify-center ${styles.iconWrap}`}>
                      <X className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </button>
                )}
              </div>
            );
          });
        })}
      </div>
    </div>
  );
};
