import React, { useEffect, useRef } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Lock, Sparkles } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';
import type {
    ExpertMockDaySlot,
    ExpertMockTimelineSlot,
    ExpertMockViewMode,
} from '../utils/expertMockTracks';

export interface ExpertMockViewToggleProps {
    viewMode: ExpertMockViewMode;
    onChange: (mode: ExpertMockViewMode) => void;
    fullWidth?: boolean;
}

export const ExpertMockViewToggle: React.FC<ExpertMockViewToggleProps> = ({
    viewMode,
    onChange,
    fullWidth = false,
}) => {
    const options: Array<{ id: ExpertMockViewMode; label: string }> = [
        { id: 'day', label: 'Day-Wise' },
        { id: 'subject', label: 'Subject-Wise' },
    ];

    return (
        <div
            role="group"
            aria-label="Switch Expert Mock view mode"
            data-testid="expert-mock-view-toggle"
            className={cn(
                'items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/90 border border-slate-200/80 dark:border-slate-700/70 gap-1',
                fullWidth ? 'grid grid-cols-2 w-full' : 'inline-flex'
            )}
        >
            {options.map((opt) => {
                const active = viewMode === opt.id;
                return (
                    <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        data-testid={`expert-view-toggle-${opt.id}`}
                        onClick={() => {
                            if (active) return;
                            triggerHaptic('light');
                            onChange(opt.id);
                        }}
                        className={cn(
                            'min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-extrabold transition-all active:scale-95 touch-manipulation cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                            active
                                ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs border border-indigo-200/80 dark:border-indigo-700/60'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
                        )}
                    >
                        {opt.label}
                    </button>
                );
            })}
        </div>
    );
};

export interface ExpertMockDayRailProps {
    days: Array<ExpertMockDaySlot<any>>;
    timelineSlots?: Array<ExpertMockTimelineSlot<any>>;
    selectedDayNumber: number;
    selectedOffDayIso?: string | null;
    todayDayNumber: number;
    todayOffDayIsoDate?: string | null;
    isTodayInWindow: boolean;
    onSelectDay: (dayNumber: number) => void;
    onSelectOffDay?: (isoDate: string) => void;
    completedCountByDay?: Map<number, number>;
    activeSearchTerm?: string;
    rightSlot?: React.ReactNode;
}

export const ExpertMockDayRail: React.FC<ExpertMockDayRailProps> = ({
    days,
    timelineSlots,
    selectedDayNumber,
    selectedOffDayIso = null,
    todayDayNumber,
    todayOffDayIsoDate = null,
    isTodayInWindow,
    onSelectDay,
    onSelectOffDay,
    completedCountByDay,
    activeSearchTerm,
    rightSlot,
}) => {
    const railRef = useRef<HTMLDivElement>(null);
    const activeBtnRef = useRef<HTMLButtonElement | null>(null);
    const hasAutoScrolledRef = useRef<boolean>(false);

    const renderedSlots: Array<ExpertMockTimelineSlot<any>> =
        timelineSlots && timelineSlots.length > 0 ? timelineSlots : days;
    const activeSlotKey = selectedOffDayIso ?? String(selectedDayNumber);

    // Progressive-enhancement edge-fade fallback for browsers without scroll-driven animations
    useEffect(() => {
        const rail = railRef.current;
        if (!rail || typeof IntersectionObserver === 'undefined') return;
        const supportsScrollTimeline =
            typeof CSS !== 'undefined' &&
            typeof CSS.supports === 'function' &&
            CSS.supports('animation-timeline', 'scroll()');
        if (supportsScrollTimeline) return;

        const first = rail.firstElementChild;
        const last = rail.lastElementChild;
        if (!first || !last) return;

        const observer = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    const isMore = entry.intersectionRatio < 0.99;
                    if (entry.target === first) {
                        rail.classList.toggle('more-start', isMore);
                    } else if (entry.target === last) {
                        rail.classList.toggle('more-end', isMore);
                    }
                }
            },
            { root: rail, threshold: 0.99, rootMargin: '1px' }
        );

        observer.observe(first);
        observer.observe(last);
        return () => observer.disconnect();
    }, [renderedSlots.length]);

    // Keep active day or weekend off-day visible inside the horizontal scroller
    useEffect(() => {
        const rail = railRef.current;
        const btn = activeBtnRef.current;
        if (!rail || !btn) return;
        const targetLeft = btn.offsetLeft - (rail.clientWidth - btn.offsetWidth) / 2;
        const prefersReduce =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const behavior: ScrollBehavior =
            !hasAutoScrolledRef.current || prefersReduce ? 'auto' : 'smooth';
        hasAutoScrolledRef.current = true;
        if (typeof rail.scrollTo === 'function') {
            rail.scrollTo({ left: Math.max(0, targetLeft), behavior });
        } else {
            rail.scrollLeft = Math.max(0, targetLeft);
        }
    }, [activeSlotKey]);

    const scrollRail = (direction: -1 | 1) => {
        const rail = railRef.current;
        if (!rail) return;
        triggerHaptic('light');
        const prefersReduce =
            typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (typeof rail.scrollBy === 'function') {
            rail.scrollBy({
                left: direction * 280,
                behavior: prefersReduce ? 'auto' : 'smooth',
            });
        } else {
            rail.scrollLeft += direction * 280;
        }
    };

    const selectedSlot =
        renderedSlots.find((s) => s.slotKey === activeSlotKey) ?? renderedSlots[0];
    if (!selectedSlot) return null;

    const selectedDay: ExpertMockDaySlot<any> | null = selectedSlot.isWeekendOff
        ? null
        : (selectedSlot as ExpertMockDaySlot<any>);
    const selectedCompleted = selectedDay
        ? (completedCountByDay?.get(selectedDay.dayNumber) ?? 0)
        : 0;
    const hasSearch = Boolean(activeSearchTerm?.trim());
    const isViewingToday = todayOffDayIsoDate
        ? selectedOffDayIso === todayOffDayIsoDate
        : !selectedOffDayIso && selectedDayNumber === todayDayNumber;

    const handleJumpToday = () => {
        triggerHaptic('light');
        if (todayOffDayIsoDate && onSelectOffDay) {
            onSelectOffDay(todayOffDayIsoDate);
        } else {
            onSelectDay(todayDayNumber);
        }
    };

    return (
        <section
            aria-label="Browse expert mocks day by day"
            data-testid="expert-mock-day-rail-section"
            className="space-y-1.5 pb-1"
        >
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                    <CalendarDays
                        className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0"
                        aria-hidden="true"
                    />
                    <p
                        data-testid="expert-day-selected-summary"
                        className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 truncate"
                    >
                        {hasSearch
                            ? 'Showing search matches across all days'
                            : selectedSlot.isWeekendOff
                              ? `${selectedSlot.offDayKind === 'saturday' ? 'Sat' : 'Sun'} Off · ${selectedSlot.fullDateLabel}`
                              : `Day ${selectedSlot.dayNumber} · ${selectedSlot.fullDateLabel}`}
                    </p>
                    {!hasSearch && selectedSlot.isToday && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-indigo-600 text-white shrink-0">
                            Today
                        </span>
                    )}
                    {!hasSearch && selectedSlot.isWeekendOff && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-amber-500 text-black shrink-0">
                            Revision
                        </span>
                    )}
                    {!hasSearch && selectedDay && selectedDay.totalCount > 0 && (
                        <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60 shrink-0 tabular-nums">
                            {selectedCompleted}/{selectedDay.totalCount} Done
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                    {isTodayInWindow && !isViewingToday && (
                        <button
                            type="button"
                            data-testid="expert-day-jump-today-btn"
                            onClick={handleJumpToday}
                            className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-xl text-xs font-extrabold text-indigo-700 dark:text-indigo-300 bg-white dark:bg-slate-800 border border-slate-300/75 dark:border-slate-700 hover:border-indigo-400 active:scale-95 transition-all touch-manipulation cursor-pointer inline-flex items-center justify-center gap-1 shadow-2xs"
                        >
                            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Today</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => scrollRail(-1)}
                        aria-label="Scroll days left"
                        className="hidden md:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-300/75 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:border-indigo-400 active:scale-95 transition-all touch-manipulation cursor-pointer shadow-2xs"
                    >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => scrollRail(1)}
                        aria-label="Scroll days right"
                        className="hidden md:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-300/75 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:border-indigo-400 active:scale-95 transition-all touch-manipulation cursor-pointer shadow-2xs"
                    >
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    {rightSlot}
                </div>
            </div>

            <div
                ref={railRef}
                role="group"
                aria-label="60-day schedule selector"
                data-h-rail="true"
                data-testid="expert-mock-day-rail"
                className="mf-h-rail mf-h-rail-fade gap-2 py-1 px-0.5 scroll-px-3 overscroll-x-contain"
            >
                {renderedSlots.map((slot) => {
                    if (slot.isWeekendOff) {
                        const isSelected = !hasSearch && selectedOffDayIso === slot.isoDate;
                        const labelDay = slot.offDayKind === 'saturday' ? 'Sat' : 'Sun';
                        return (
                            <button
                                key={slot.slotKey}
                                ref={isSelected ? activeBtnRef : undefined}
                                type="button"
                                aria-pressed={isSelected}
                                aria-label={`${labelDay} Off, ${slot.fullDateLabel}, Revision and Backlog Clearance`}
                                data-testid={`expert-offday-pill-${slot.isoDate}`}
                                onClick={() => {
                                    triggerHaptic('light');
                                    onSelectOffDay?.(slot.isoDate);
                                }}
                                className={cn(
                                    'relative w-[74px] h-[74px] sm:w-[80px] sm:h-[80px] shrink-0 snap-start rounded-2xl border p-2 flex flex-col items-center justify-between text-center transition-all active:scale-95 touch-manipulation cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900',
                                    isSelected
                                        ? 'border-amber-500 dark:border-amber-400 bg-amber-500 text-black shadow-sm ring-2 ring-amber-500/30'
                                        : 'bg-amber-50/85 dark:bg-amber-950/35 border-amber-300/90 dark:border-amber-700/70 text-amber-950 dark:text-amber-100 hover:border-amber-400'
                                )}
                            >
                                {slot.isToday && !isSelected && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900"
                                    />
                                )}
                                <span
                                    className={cn(
                                        'text-[10px] font-black uppercase tracking-wider leading-none',
                                        isSelected
                                            ? 'text-amber-950'
                                            : 'text-amber-700 dark:text-amber-300'
                                    )}
                                >
                                    {labelDay}
                                </span>
                                <span className="text-xs font-black leading-tight whitespace-nowrap">
                                    {slot.shortDateLabel}
                                </span>
                                <span
                                    className={cn(
                                        'inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase leading-none',
                                        isSelected
                                            ? 'bg-black/15 text-black'
                                            : 'bg-amber-200/80 dark:bg-amber-900/70 text-amber-950 dark:text-amber-200'
                                    )}
                                >
                                    Off
                                </span>
                            </button>
                        );
                    }

                    const day = slot as ExpertMockDaySlot<any>;
                    const isSelected =
                        !hasSearch && !selectedOffDayIso && day.dayNumber === selectedDayNumber;
                    const hasTests = day.totalCount > 0;
                    const completedCount = completedCountByDay?.get(day.dayNumber) ?? 0;
                    const isAllDone = hasTests && completedCount >= day.totalCount;
                    const isLockedFuture = hasTests && day.unlockedCount === 0;

                    return (
                        <button
                            key={day.slotKey}
                            ref={isSelected ? activeBtnRef : undefined}
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={`Day ${day.dayNumber}, ${day.fullDateLabel}${
                                hasTests
                                    ? `, ${day.totalCount} ${day.totalCount === 1 ? 'test' : 'tests'} available${
                                          isAllDone ? ', completed' : ''
                                      }`
                                    : ', coming soon'
                            }`}
                            data-testid={`expert-day-pill-${day.dayNumber}`}
                            onClick={() => {
                                triggerHaptic('light');
                                onSelectDay(day.dayNumber);
                            }}
                            className={cn(
                                'relative w-[74px] h-[74px] sm:w-[80px] sm:h-[80px] shrink-0 snap-start rounded-2xl border p-2 flex flex-col items-center justify-between text-center transition-all active:scale-95 touch-manipulation cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900',
                                isSelected
                                    ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-600 dark:bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-500/30'
                                    : hasTests
                                      ? 'bg-white dark:bg-slate-800 border-slate-300/75 dark:border-slate-700/80 text-slate-900 dark:text-white hover:border-indigo-300 dark:hover:border-indigo-600 shadow-xs'
                                      : 'bg-white/75 dark:bg-slate-800/40 border-dashed border-slate-300 dark:border-slate-700/70 text-slate-500 dark:text-slate-400 hover:border-slate-400 dark:hover:border-slate-600'
                            )}
                        >
                            {day.isToday && !isSelected && (
                                <span
                                    aria-hidden="true"
                                    className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-indigo-600 dark:bg-indigo-400 ring-2 ring-white dark:ring-slate-900"
                                />
                            )}

                            <span
                                className={cn(
                                    'text-[10px] font-extrabold uppercase tracking-wider leading-none',
                                    isSelected
                                        ? 'text-indigo-100'
                                        : day.isToday
                                          ? 'text-indigo-600 dark:text-indigo-400'
                                          : 'text-slate-500 dark:text-slate-400'
                                )}
                            >
                                Day {day.dayNumber}
                            </span>

                            <span className="text-xs font-black leading-tight whitespace-nowrap">
                                {day.shortDateLabel}
                            </span>

                            {hasTests ? (
                                <span
                                    data-testid={`expert-day-count-${day.dayNumber}`}
                                    className={cn(
                                        'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9.5px] font-black tabular-nums leading-none',
                                        isSelected
                                            ? 'bg-white/20 text-white'
                                            : isAllDone
                                              ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                                              : isLockedFuture
                                                ? 'bg-sky-100 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300'
                                                : 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300'
                                    )}
                                >
                                    {isLockedFuture && <Lock className="w-2.5 h-2.5" aria-hidden="true" />}
                                    <span>{isAllDone ? 'Done' : `${day.totalCount} ${day.totalCount === 1 ? 'set' : 'sets'}`}</span>
                                </span>
                            ) : (
                                <span
                                    className={cn(
                                        'text-[9px] font-bold leading-none',
                                        isSelected ? 'text-indigo-100' : 'text-slate-400 dark:text-slate-500'
                                    )}
                                >
                                    Soon
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </section>
    );
};

