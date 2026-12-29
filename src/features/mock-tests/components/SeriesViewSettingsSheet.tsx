import React from 'react';
import { CalendarDays, Clock, Layers, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';
import type { MockTestType, StudentAttemptMode } from '../api/mockTestsApi';
import type { ExpertMockViewMode } from '../utils/expertMockTracks';
import { ExpertMockViewToggle } from './ExpertMockDayRail';

export interface SeriesWeekRange {
    week: number;
    startDay: number;
    endDay: number;
}

export interface SeriesCategoryBreakdownItem {
    id: MockTestType;
    label: string;
    count: number;
    searchMatchCount?: number;
}

export interface SeriesViewSettingsSheetProps {
    isOpen: boolean;
    onClose: () => void;
    showAttemptModeSwitch?: boolean;
    activeAttemptMode?: StudentAttemptMode;
    onChangeAttemptMode?: (mode: StudentAttemptMode) => void;
    showDualView: boolean;
    activeViewMode: ExpertMockViewMode;
    onChangeViewMode: (mode: ExpertMockViewMode) => void;
    customViewToggle?: React.ReactNode;
    weekRanges: SeriesWeekRange[];
    activeWeek: number;
    onJumpToWeek: (startDay: number) => void;
    categories: SeriesCategoryBreakdownItem[];
    activeSourceFilter: MockTestType;
    onSelectSourceFilter: (type: MockTestType) => void;
    upcomingCount?: number;
    hasActiveSearch?: boolean;
}

/**
 * MWG Top-Layer bottom sheet consolidating Test Series view/filter controls
 * relocated out of the above-the-fold area for a clean content-first layout.
 */
export const SeriesViewSettingsSheet: React.FC<SeriesViewSettingsSheetProps> = ({
    isOpen,
    onClose,
    showAttemptModeSwitch = false,
    activeAttemptMode = 'mock',
    onChangeAttemptMode,
    showDualView,
    activeViewMode,
    onChangeViewMode,
    customViewToggle,
    weekRanges,
    activeWeek,
    onJumpToWeek,
    categories,
    activeSourceFilter,
    onSelectSourceFilter,
    upcomingCount = 0,
    hasActiveSearch = false,
}) => {
    const canSwitchCategory = categories.length > 1;
    const showWeekSelector =
        showDualView && !customViewToggle && activeViewMode === 'day' && weekRanges.length > 1;

    return (
        <NativeDialog
            isOpen={isOpen}
            onClose={onClose}
            variant="bottom-sheet"
            ariaLabelledBy="series-view-settings-title"
            dataTestId="series-view-settings-sheet"
            className="max-w-lg mx-auto"
            panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl shadow-2xl overflow-hidden pb-[max(1rem,env(safe-area-inset-bottom,0px))]"
        >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800">
                <div className="flex items-center gap-2.5 min-w-0">
                    <span
                        aria-hidden="true"
                        className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 inline-flex items-center justify-center shrink-0"
                    >
                        <SlidersHorizontal className="w-4 h-4" />
                    </span>
                    <h2
                        id="series-view-settings-title"
                        className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight truncate"
                    >
                        View &amp; Filter
                    </h2>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        triggerHaptic('light');
                        onClose();
                    }}
                    aria-label="Close view and filter options"
                    data-testid="series-settings-close-btn"
                    className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center active:scale-95 transition-colors touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                    <X className="w-5 h-5" aria-hidden="true" />
                </button>
            </div>

            <div className="px-5 py-4 space-y-5 max-h-[72dvh] overflow-y-auto overscroll-contain">
                {/* 0. Series-Wide Test Mode (applies to all dual-mode tests together) */}
                {showAttemptModeSwitch && onChangeAttemptMode && (
                    <section aria-label="Test mode" className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                {activeAttemptMode === 'instant' ? (
                                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                ) : (
                                    <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                                )}
                                <span>Test Mode</span>
                            </div>
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                All tests together
                            </span>
                        </div>
                        <div
                            role="group"
                            aria-label="Switch test mode for all tests in this series"
                            data-testid="series-attempt-mode-toggle"
                            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/70"
                        >
                            {(
                                [
                                    {
                                        id: 'mock' as const,
                                        label: 'Mock Mode',
                                        hint: 'Timed • Exam Rank',
                                    },
                                    {
                                        id: 'instant' as const,
                                        label: 'Learning Mode',
                                        hint: 'Instant Answers',
                                    },
                                ] as const
                            ).map((opt) => {
                                const isActive = activeAttemptMode === opt.id;
                                const isInstant = opt.id === 'instant';
                                return (
                                    <button
                                        key={opt.id}
                                        type="button"
                                        aria-pressed={isActive}
                                        data-testid={`series-attempt-mode-${opt.id}`}
                                        onClick={() => {
                                            if (isActive) return;
                                            triggerHaptic('light');
                                            onChangeAttemptMode(opt.id);
                                        }}
                                        className={cn(
                                            'min-h-[52px] min-w-[44px] px-3 py-2 rounded-lg text-center flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2',
                                            isInstant
                                                ? 'focus-visible:ring-emerald-500'
                                                : 'focus-visible:ring-indigo-500',
                                            isActive
                                                ? isInstant
                                                    ? 'bg-emerald-600 text-white shadow-xs border border-emerald-500/80'
                                                    : 'bg-indigo-600 text-white shadow-xs border border-indigo-500/80'
                                                : 'text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-slate-700/60 border border-transparent'
                                        )}
                                    >
                                        <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold leading-tight whitespace-nowrap">
                                            {isInstant ? (
                                                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                            ) : (
                                                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                            )}
                                            {opt.label}
                                        </span>
                                        <span
                                            className={cn(
                                                'text-[10px] font-semibold leading-tight whitespace-nowrap',
                                                isActive
                                                    ? isInstant
                                                        ? 'text-emerald-100'
                                                        : 'text-indigo-100'
                                                    : 'text-slate-500 dark:text-slate-400'
                                            )}
                                        >
                                            {opt.hint}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                        <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 leading-snug">
                            {activeAttemptMode === 'instant'
                                ? 'Every test card shows Learning Mode status (Start, Resume, or View Result).'
                                : 'Every test card shows Mock Mode status (Start, Resume, or View Result).'}
                        </p>
                    </section>
                )}

                {/* 1. View / Sort Mode (instant apply, keeps sheet open) */}
                {showDualView && (
                    <section aria-label="View mode" className="space-y-2.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>View Mode</span>
                        </div>
                        {customViewToggle ?? (
                            <ExpertMockViewToggle
                                viewMode={activeViewMode}
                                onChange={onChangeViewMode}
                                fullWidth
                            />
                        )}
                    </section>
                )}

                {/* 2. Jump to Week (instant apply + auto-close sheet) */}
                {showWeekSelector && (
                    <section aria-label="Jump to week" className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Jump to Week</span>
                            </div>
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                Tap to jump
                            </span>
                        </div>
                        <div
                            role="group"
                            aria-label="Jump to week"
                            data-testid="expert-mock-week-pills"
                            className="grid grid-cols-3 gap-2"
                        >
                            {weekRanges.map((w) => {
                                const isActiveWeek = !hasActiveSearch && activeWeek === w.week;
                                return (
                                    <button
                                        key={w.week}
                                        type="button"
                                        aria-pressed={isActiveWeek}
                                        aria-label={`Jump to Week ${w.week}, Days ${w.startDay} to ${w.endDay}`}
                                        data-testid={`expert-week-pill-${w.week}`}
                                        onClick={() => {
                                            triggerHaptic('light');
                                            onJumpToWeek(w.startDay);
                                            onClose();
                                        }}
                                        className={cn(
                                            'min-h-[48px] px-3 py-2 rounded-xl border text-center flex flex-col items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                                            isActiveWeek
                                                ? 'bg-indigo-600 dark:bg-indigo-500 border-indigo-600 dark:border-indigo-400 text-white shadow-xs'
                                                : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-indigo-400 dark:hover:border-indigo-500'
                                        )}
                                    >
                                        <span className="text-xs font-black leading-tight">
                                            W{w.week}
                                        </span>
                                        <span
                                            className={cn(
                                                'text-[10px] font-semibold tabular-nums leading-tight mt-0.5',
                                                isActiveWeek
                                                    ? 'text-indigo-100'
                                                    : 'text-slate-500 dark:text-slate-400'
                                            )}
                                        >
                                            Days {w.startDay}–{w.endDay}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                )}

                {/* 3. Test Categories / Counts Breakdown */}
                <section aria-label="Test categories breakdown" className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Categories &amp; Test Counts
                        </span>
                        {upcomingCount > 0 && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60 tabular-nums">
                                +{upcomingCount} Upcoming
                            </span>
                        )}
                    </div>

                    <div
                        role={canSwitchCategory ? 'tablist' : undefined}
                        aria-label={canSwitchCategory ? 'Filter series tests by source type' : undefined}
                        data-testid="series-tests-source-filter"
                        className="space-y-2"
                    >
                        {categories.map((cat) => {
                            const isSelected = activeSourceFilter === cat.id;
                            const showOtherSearchBadge =
                                hasActiveSearch &&
                                !isSelected &&
                                typeof cat.searchMatchCount === 'number' &&
                                cat.searchMatchCount > 0;

                            if (!canSwitchCategory) {
                                return (
                                    <div
                                        key={cat.id}
                                        className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70"
                                    >
                                        <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                                            {cat.label}
                                        </span>
                                        <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 text-xs font-black tabular-nums">
                                            {cat.count}
                                        </span>
                                    </div>
                                );
                            }

                            return (
                                <button
                                    key={cat.id}
                                    id={`series-tests-tab-${cat.id}`}
                                    type="button"
                                    role="tab"
                                    aria-selected={isSelected}
                                    aria-controls={`series-tests-panel-${cat.id}`}
                                    onClick={() => {
                                        triggerHaptic('light');
                                        onSelectSourceFilter(cat.id);
                                    }}
                                    className={cn(
                                        'w-full min-h-[48px] px-4 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                                        isSelected
                                            ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 text-indigo-900 dark:text-indigo-100'
                                            : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-300 dark:hover:border-indigo-600'
                                    )}
                                >
                                    <span className="text-sm font-bold">{cat.label}</span>
                                    <span className="flex items-center gap-1.5 shrink-0">
                                        {showOtherSearchBadge && (
                                            <span
                                                data-testid={`series-tab-search-matches-${cat.id}`}
                                                className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-black bg-amber-400 text-black tabular-nums"
                                            >
                                                {cat.searchMatchCount} match
                                                {cat.searchMatchCount === 1 ? '' : 'es'}
                                            </span>
                                        )}
                                        <span
                                            className={cn(
                                                'px-2.5 py-0.5 rounded-lg text-xs font-black tabular-nums',
                                                isSelected
                                                    ? 'bg-indigo-600 text-white'
                                                    : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                                            )}
                                        >
                                            {cat.count}
                                        </span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </section>
            </div>
        </NativeDialog>
    );
};
