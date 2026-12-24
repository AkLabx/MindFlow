import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { triggerHaptic } from '@/lib/haptics';

export type SolutionStatusFilter = 'incorrect' | 'unanswered' | 'correct' | 'saved';

export interface SolutionFilterCriteria {
    statuses: SolutionStatusFilter[];
    onlyOvertime: boolean;
    paceQuadrant?: 'fast_correct' | 'slow_correct' | 'fast_wrong' | 'slow_wrong' | null;
}

export const EMPTY_SOLUTION_FILTER: SolutionFilterCriteria = {
    statuses: [],
    onlyOvertime: false,
    paceQuadrant: null,
};

export interface SolutionFilterCounts {
    all: number;
    correct: number;
    incorrect: number;
    overtime: number;
    unanswered: number;
    saved: number;
}

interface SolutionFiltersSheetProps {
    isOpen: boolean;
    onClose: () => void;
    activeFilter: SolutionFilterCriteria;
    counts: SolutionFilterCounts;
    hasPeerTimingBaseline?: boolean;
    onApply: (next: SolutionFilterCriteria) => void;
}

const CHECKBOX_OPTIONS: Array<{
    id: SolutionStatusFilter;
    label: string;
}> = [
    { id: 'incorrect', label: 'Incorrect' },
    { id: 'unanswered', label: 'Unattempted' },
    { id: 'correct', label: 'Correct' },
    { id: 'saved', label: 'Saved' },
];

/**
 * Android-native bottom-sheet filter drawer triggered from the pinned Filters button
 * on the Dedicated Solution Page (`SS 3`).
 */
export const SolutionFiltersSheet: React.FC<SolutionFiltersSheetProps> = ({
    isOpen,
    onClose,
    activeFilter,
    counts,
    hasPeerTimingBaseline = true,
    onApply,
}) => {
    const [draftStatuses, setDraftStatuses] = useState<SolutionStatusFilter[]>(
        activeFilter.statuses
    );
    const [draftOnlyOvertime, setDraftOnlyOvertime] = useState<boolean>(
        activeFilter.onlyOvertime
    );

    // Sync local draft state whenever the sheet opens
    useEffect(() => {
        if (!isOpen) return;
        setDraftStatuses(activeFilter.statuses);
        setDraftOnlyOvertime(activeFilter.onlyOvertime);
    }, [activeFilter.onlyOvertime, activeFilter.statuses, isOpen]);

    const toggleStatus = (status: SolutionStatusFilter) => {
        triggerHaptic('light');
        setDraftStatuses((prev) =>
            prev.includes(status) ? prev.filter((item) => item !== status) : [...prev, status]
        );
    };

    const handleClearAll = () => {
        triggerHaptic('light');
        setDraftStatuses([]);
        setDraftOnlyOvertime(false);
        onApply(EMPTY_SOLUTION_FILTER);
        onClose();
    };

    const handleApply = () => {
        triggerHaptic('medium');
        onApply({
            statuses: draftStatuses,
            onlyOvertime: draftOnlyOvertime,
            paceQuadrant: activeFilter.paceQuadrant ?? null,
        });
        onClose();
    };

    return (
        <NativeDialog
            isOpen={isOpen}
            onClose={onClose}
            variant="bottom-sheet"
            ariaLabelledBy="solution-filters-title"
            dataTestId="solution-filters-sheet"
            className="max-w-lg mx-auto"
            panelClassName="bg-white dark:bg-slate-900 rounded-t-2xl shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
        >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-100 dark:border-slate-800">
                <h2
                    id="solution-filters-title"
                    className="text-base font-bold text-slate-900 dark:text-white"
                >
                    Filters
                </h2>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close filters"
                    data-testid="filter-close-btn"
                    className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center active:scale-95 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 touch-manipulation cursor-pointer"
                >
                    <X className="w-5 h-5" aria-hidden="true" />
                </button>
            </div>

            {/* Multi-select Checkbox Rows */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 px-4">
                {CHECKBOX_OPTIONS.map((item) => {
                    const checked = draftStatuses.includes(item.id);
                    const countValue = counts[item.id] ?? 0;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            role="checkbox"
                            aria-checked={checked}
                            data-testid={`filter-checkbox-${item.id}`}
                            onClick={() => toggleStatus(item.id)}
                            className="w-full min-h-[50px] py-2.5 flex items-center justify-between gap-3 text-left active:bg-slate-50 dark:active:bg-slate-800/40 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg touch-manipulation cursor-pointer"
                        >
                            <span className="flex items-center gap-3.5">
                                <span
                                    aria-hidden="true"
                                    className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors shrink-0 ${
                                        checked
                                            ? 'bg-indigo-600 border-indigo-600 text-white'
                                            : 'border-indigo-500/75 dark:border-indigo-400/75 bg-white dark:bg-slate-900'
                                    }`}
                                >
                                    {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </span>
                                <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                                    {item.label}
                                </span>
                            </span>
                            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                                {countValue}
                            </span>
                        </button>
                    );
                })}

                {/* Overtime Switch Row */}
                <button
                    type="button"
                    role="switch"
                    aria-checked={draftOnlyOvertime}
                    data-testid="filter-overtime-switch"
                    onClick={() => {
                        triggerHaptic('light');
                        setDraftOnlyOvertime((prev) => !prev);
                    }}
                    className="w-full min-h-[54px] py-3 flex items-center justify-between gap-3 text-left active:bg-slate-50 dark:active:bg-slate-800/40 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg touch-manipulation cursor-pointer"
                >
                    <span className="flex flex-col gap-0.5 min-w-0">
                        <span className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 dark:text-white">
                                Show Only Overtime Questions
                            </span>
                            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                                ({counts.overtime})
                            </span>
                        </span>
                        {!hasPeerTimingBaseline && (
                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Peer average time is still collecting
                            </span>
                        )}
                    </span>
                    <span
                        aria-hidden="true"
                        className={`w-11 h-6 rounded-full p-0.5 inline-flex items-center transition-colors shrink-0 ${
                            draftOnlyOvertime
                                ? 'bg-indigo-600 justify-end'
                                : 'bg-slate-300 dark:bg-slate-700 justify-start'
                        }`}
                    >
                        <span className="w-5 h-5 rounded-full bg-white shadow-xs block" />
                    </span>
                </button>
            </div>

            {/* Footer Action Buttons */}
            <div className="grid grid-cols-2 gap-3 px-4 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
                <button
                    type="button"
                    data-testid="filter-clear-all-btn"
                    onClick={handleClearAll}
                    className="min-h-[44px] rounded-xl text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center justify-center active:scale-95 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 touch-manipulation cursor-pointer"
                >
                    Clear All
                </button>
                <button
                    type="button"
                    data-testid="filter-apply-btn"
                    onClick={handleApply}
                    className="min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center justify-center shadow-sm active:scale-95 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 touch-manipulation cursor-pointer"
                >
                    Apply Filter
                </button>
            </div>
        </NativeDialog>
    );
};
