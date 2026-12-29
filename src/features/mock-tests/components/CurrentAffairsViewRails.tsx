import React, { useEffect, useRef } from 'react';
import {
    Award,
    BookMarked,
    Building2,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    FileSpreadsheet,
    Globe2,
    Landmark,
    Layers,
    LayoutGrid,
    Leaf,
    MapPin,
    Medal,
    Scale,
    ScrollText,
    ShieldCheck,
    Sparkles,
    TrendingUp,
    Trophy,
    UserCheck,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';
import type {
    CurrentAffairsMonthBucket,
    CurrentAffairsTopicBucket,
    CurrentAffairsTopicId,
    CurrentAffairsViewMode,
} from '../utils/currentAffairsViews';

export interface CurrentAffairsViewToggleProps {
    viewMode: CurrentAffairsViewMode;
    onChange: (mode: CurrentAffairsViewMode) => void;
    monthCount?: number;
    topicCount?: number;
    fullWidth?: boolean;
    testIdPrefix?: string;
}

/**
 * Tactile 1-tap Month-Wise | Topic-Wise segmented switcher.
 * Meets WCAG 1.4.1 (non-color active cue via surface + border + underline accent)
 * and Android >=44x44px touch target ergonomics.
 */
export const CurrentAffairsViewToggle: React.FC<CurrentAffairsViewToggleProps> = ({
    viewMode,
    onChange,
    monthCount,
    topicCount,
    fullWidth = false,
    testIdPrefix = 'ca-view',
}) => {
    const options: Array<{
        id: CurrentAffairsViewMode;
        label: string;
        count?: number;
        Icon: React.FC<{ className?: string; 'aria-hidden'?: boolean }>;
    }> = [
        { id: 'month', label: 'Month-Wise', count: monthCount, Icon: CalendarDays },
        { id: 'topic', label: 'Topic-Wise', count: topicCount, Icon: Layers },
    ];

    return (
        <div
            role="group"
            aria-label="Switch Current Affairs test format"
            data-testid={`${testIdPrefix}-mode-toggle`}
            className={cn(
                'items-center p-1 rounded-xl bg-slate-200/75 dark:bg-slate-800/95 border border-slate-300/75 dark:border-slate-700/80 gap-1',
                fullWidth ? 'grid grid-cols-2 w-full' : 'inline-grid grid-cols-2'
            )}
        >
            {options.map((opt) => {
                const active = viewMode === opt.id;
                const Icon = opt.Icon;
                return (
                    <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        data-testid={`${testIdPrefix}-toggle-${opt.id}`}
                        onClick={() => {
                            if (active) return;
                            triggerHaptic('light');
                            onChange(opt.id);
                        }}
                        className={cn(
                            'relative min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-extrabold transition-all active:scale-95 touch-manipulation cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                            active
                                ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs border border-indigo-300/80 dark:border-indigo-600/70'
                                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-transparent'
                        )}
                    >
                        {active && (
                            <span
                                aria-hidden="true"
                                className="absolute bottom-0 left-3 right-3 h-[2.5px] rounded-t-full bg-indigo-600 dark:bg-indigo-400"
                            />
                        )}
                        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                        <span>{opt.label}</span>
                        {typeof opt.count === 'number' && opt.count > 0 && (
                            <span
                                className={cn(
                                    'px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums leading-none',
                                    active
                                        ? 'bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300'
                                        : 'bg-slate-300/60 dark:bg-slate-700/80 text-slate-600 dark:text-slate-300'
                                )}
                            >
                                {opt.count}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
};

interface TopicVisualStyle {
    Icon: React.FC<{ className?: string; 'aria-hidden'?: boolean }>;
    iconBox: string;
    activeCard: string;
    activeDot: string;
    activeBadge: string;
}

const CA_TOPIC_VISUALS: Record<CurrentAffairsTopicId, TopicVisualStyle> = {
    all: {
        Icon: LayoutGrid,
        iconBox: 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200',
        activeCard:
            'border-indigo-600 dark:border-indigo-400 bg-indigo-50/90 dark:bg-indigo-950/60 ring-2 ring-indigo-500/25 shadow-sm',
        activeDot: 'bg-indigo-600 dark:bg-indigo-400',
        activeBadge: 'bg-indigo-600 text-white',
    },
    schemes: {
        Icon: ScrollText,
        iconBox: 'bg-indigo-100/90 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300',
        activeCard:
            'border-indigo-600 dark:border-indigo-400 bg-indigo-50/90 dark:bg-indigo-950/60 ring-2 ring-indigo-500/25 shadow-sm',
        activeDot: 'bg-indigo-600 dark:bg-indigo-400',
        activeBadge: 'bg-indigo-600 text-white',
    },
    governance: {
        Icon: Scale,
        iconBox: 'bg-violet-100/90 dark:bg-violet-950/80 text-violet-700 dark:text-violet-300',
        activeCard:
            'border-violet-600 dark:border-violet-400 bg-violet-50/90 dark:bg-violet-950/60 ring-2 ring-violet-500/25 shadow-sm',
        activeDot: 'bg-violet-600 dark:bg-violet-400',
        activeBadge: 'bg-violet-600 text-white',
    },
    infra: {
        Icon: Building2,
        iconBox: 'bg-sky-100/90 dark:bg-sky-950/80 text-sky-700 dark:text-sky-300',
        activeCard:
            'border-sky-600 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/60 ring-2 ring-sky-500/25 shadow-sm',
        activeDot: 'bg-sky-600 dark:bg-sky-400',
        activeBadge: 'bg-sky-600 text-white',
    },
    economy: {
        Icon: TrendingUp,
        iconBox: 'bg-emerald-100/90 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300',
        activeCard:
            'border-emerald-600 dark:border-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/60 ring-2 ring-emerald-500/25 shadow-sm',
        activeDot: 'bg-emerald-600 dark:bg-emerald-400',
        activeBadge: 'bg-emerald-600 text-white',
    },
    budget: {
        Icon: Landmark,
        iconBox: 'bg-amber-100/90 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300',
        activeCard:
            'border-amber-600 dark:border-amber-400 bg-amber-50/90 dark:bg-amber-950/60 ring-2 ring-amber-500/25 shadow-sm',
        activeDot: 'bg-amber-600 dark:bg-amber-400',
        activeBadge: 'bg-amber-600 text-white',
    },
    survey: {
        Icon: FileSpreadsheet,
        iconBox: 'bg-teal-100/90 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300',
        activeCard:
            'border-teal-600 dark:border-teal-400 bg-teal-50/90 dark:bg-teal-950/60 ring-2 ring-teal-500/25 shadow-sm',
        activeDot: 'bg-teal-600 dark:bg-teal-400',
        activeBadge: 'bg-teal-600 text-white',
    },
    districts: {
        Icon: MapPin,
        iconBox: 'bg-cyan-100/90 dark:bg-cyan-950/80 text-cyan-700 dark:text-cyan-300',
        activeCard:
            'border-cyan-600 dark:border-cyan-400 bg-cyan-50/90 dark:bg-cyan-950/60 ring-2 ring-cyan-500/25 shadow-sm',
        activeDot: 'bg-cyan-600 dark:bg-cyan-400',
        activeBadge: 'bg-cyan-600 text-white',
    },
    appointments: {
        Icon: UserCheck,
        iconBox: 'bg-fuchsia-100/90 dark:bg-fuchsia-950/80 text-fuchsia-700 dark:text-fuchsia-300',
        activeCard:
            'border-fuchsia-600 dark:border-fuchsia-400 bg-fuchsia-50/90 dark:bg-fuchsia-950/60 ring-2 ring-fuchsia-500/25 shadow-sm',
        activeDot: 'bg-fuchsia-600 dark:bg-fuchsia-400',
        activeBadge: 'bg-fuchsia-600 text-white',
    },
    awards: {
        Icon: Award,
        iconBox: 'bg-orange-100/90 dark:bg-orange-950/80 text-orange-700 dark:text-orange-300',
        activeCard:
            'border-orange-600 dark:border-orange-400 bg-orange-50/90 dark:bg-orange-950/60 ring-2 ring-orange-500/25 shadow-sm',
        activeDot: 'bg-orange-600 dark:bg-orange-400',
        activeBadge: 'bg-orange-600 text-white',
    },
    sports: {
        Icon: Trophy,
        iconBox: 'bg-rose-100/90 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300',
        activeCard:
            'border-rose-600 dark:border-rose-400 bg-rose-50/90 dark:bg-rose-950/60 ring-2 ring-rose-500/25 shadow-sm',
        activeDot: 'bg-rose-600 dark:bg-rose-400',
        activeBadge: 'bg-rose-600 text-white',
    },
    env_culture: {
        Icon: Leaf,
        iconBox: 'bg-lime-100/90 dark:bg-lime-950/80 text-lime-800 dark:text-lime-300',
        activeCard:
            'border-lime-600 dark:border-lime-400 bg-lime-50/90 dark:bg-lime-950/60 ring-2 ring-lime-500/25 shadow-sm',
        activeDot: 'bg-lime-600 dark:bg-lime-400',
        activeBadge: 'bg-lime-700 text-white',
    },
    nat_polity: {
        Icon: BookMarked,
        iconBox: 'bg-blue-100/90 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300',
        activeCard:
            'border-blue-600 dark:border-blue-400 bg-blue-50/90 dark:bg-blue-950/60 ring-2 ring-blue-500/25 shadow-sm',
        activeDot: 'bg-blue-600 dark:bg-blue-400',
        activeBadge: 'bg-blue-600 text-white',
    },
    intl_defence: {
        Icon: ShieldCheck,
        iconBox: 'bg-red-100/90 dark:bg-red-950/80 text-red-700 dark:text-red-300',
        activeCard:
            'border-red-600 dark:border-red-400 bg-red-50/90 dark:bg-red-950/60 ring-2 ring-red-500/25 shadow-sm',
        activeDot: 'bg-red-600 dark:bg-red-400',
        activeBadge: 'bg-red-600 text-white',
    },
    econ_sci_env: {
        Icon: Globe2,
        iconBox: 'bg-emerald-100/90 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300',
        activeCard:
            'border-emerald-600 dark:border-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/60 ring-2 ring-emerald-500/25 shadow-sm',
        activeDot: 'bg-emerald-600 dark:bg-emerald-400',
        activeBadge: 'bg-emerald-600 text-white',
    },
    awards_sports_nat: {
        Icon: Medal,
        iconBox: 'bg-amber-100/90 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300',
        activeCard:
            'border-amber-600 dark:border-amber-400 bg-amber-50/90 dark:bg-amber-950/60 ring-2 ring-amber-500/25 shadow-sm',
        activeDot: 'bg-amber-600 dark:bg-amber-400',
        activeBadge: 'bg-amber-600 text-white',
    },
    other: {
        Icon: Sparkles,
        iconBox: 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200',
        activeCard:
            'border-slate-600 dark:border-slate-400 bg-slate-100/90 dark:bg-slate-800/80 ring-2 ring-slate-500/25 shadow-sm',
        activeDot: 'bg-slate-600 dark:bg-slate-400',
        activeBadge: 'bg-slate-700 text-white',
    },
};

function useHorizontalRailFadeFallback(
    railRef: React.RefObject<HTMLDivElement | null>,
    itemCount: number
) {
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
    }, [railRef, itemCount]);
}

function scrollRailHorizontally(rail: HTMLDivElement | null, direction: -1 | 1) {
    if (!rail) return;
    triggerHaptic('light');
    const prefersReduce =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof rail.scrollBy === 'function') {
        rail.scrollBy({
            left: direction * 260,
            behavior: prefersReduce ? 'auto' : 'smooth',
        });
    } else {
        rail.scrollLeft += direction * 260;
    }
}

export interface CurrentAffairsMonthRailProps {
    buckets: CurrentAffairsMonthBucket[];
    selectedMonthId: string;
    onSelectMonth: (monthId: string) => void;
    activeSearchTerm?: string;
    searchMatchCountByMonth?: Record<string, number>;
    rightSlot?: React.ReactNode;
}

export const CurrentAffairsMonthRail: React.FC<CurrentAffairsMonthRailProps> = ({
    buckets,
    selectedMonthId,
    onSelectMonth,
    activeSearchTerm,
    searchMatchCountByMonth,
    rightSlot,
}) => {
    const railRef = useRef<HTMLDivElement>(null);
    const activeBtnRef = useRef<HTMLButtonElement | null>(null);
    const hasAutoScrolledRef = useRef<boolean>(false);

    useHorizontalRailFadeFallback(railRef, buckets.length);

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
    }, [selectedMonthId]);

    if (buckets.length < 2) return null;

    const selectedBucket = buckets.find((b) => b.id === selectedMonthId) ?? buckets[0];
    const hasSearch = Boolean(activeSearchTerm?.trim());

    return (
        <section
            aria-label="Filter current affairs tests by month or period"
            data-testid="ca-month-rail-section"
            className="space-y-1.5 pb-1"
        >
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                    <CalendarDays
                        className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0"
                        aria-hidden="true"
                    />
                    <p
                        data-testid="ca-month-selected-summary"
                        className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 truncate"
                    >
                        {hasSearch
                            ? 'Showing search matches across all periods'
                            : selectedBucket.fullLabel}
                    </p>
                    {!hasSearch && selectedBucket.questionCount > 0 && (
                        <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 shrink-0 tabular-nums">
                            {selectedBucket.questionCount} Qs
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                    {selectedMonthId !== 'all' && (
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                onSelectMonth('all');
                            }}
                            data-testid="ca-month-clear-btn"
                            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 active:scale-95 transition-all touch-manipulation cursor-pointer inline-flex items-center justify-center"
                        >
                            Show All
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => scrollRailHorizontally(railRef.current, -1)}
                        aria-label="Scroll months left"
                        className="hidden md:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-300/75 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:border-indigo-400 active:scale-95 transition-all touch-manipulation cursor-pointer shadow-2xs"
                    >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => scrollRailHorizontally(railRef.current, 1)}
                        aria-label="Scroll months right"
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
                aria-label="Month and period filter pills"
                data-h-rail="true"
                data-testid="ca-month-rail"
                className="mf-h-rail mf-h-rail-fade gap-2 py-1 px-0.5 scroll-px-3 overscroll-x-contain"
            >
                {buckets.map((bucket) => {
                    const isSelected = !hasSearch && bucket.id === selectedMonthId;
                    const isSpecial = bucket.id === 'specials';
                    const searchMatchCount = searchMatchCountByMonth?.[bucket.id] ?? 0;
                    const highlightSearchMatch = hasSearch && !isSelected && searchMatchCount > 0;
                    const badgeLabel = hasSearch
                        ? `${searchMatchCount} ${searchMatchCount === 1 ? 'hit' : 'hits'}`
                        : bucket.count === 1
                          ? `${bucket.questionCount} Qs`
                          : `${bucket.count} sets`;

                    return (
                        <button
                            key={bucket.id}
                            ref={isSelected ? activeBtnRef : undefined}
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={`${bucket.fullLabel}, ${bucket.count} ${bucket.count === 1 ? 'test' : 'tests'}, ${bucket.questionCount} questions`}
                            data-testid={`ca-month-pill-${bucket.id}`}
                            onClick={() => {
                                triggerHaptic('light');
                                onSelectMonth(bucket.id);
                            }}
                            className={cn(
                                'relative w-[78px] h-[74px] sm:w-[84px] sm:h-[78px] shrink-0 snap-start rounded-2xl border p-2 flex flex-col items-center justify-between text-center transition-all active:scale-95 touch-manipulation cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900',
                                isSelected
                                    ? isSpecial
                                        ? 'border-amber-500 dark:border-amber-400 bg-amber-500 text-black shadow-sm ring-2 ring-amber-500/30'
                                        : 'border-indigo-600 dark:border-indigo-400 bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-500/30'
                                    : isSpecial
                                      ? 'bg-amber-50/90 dark:bg-amber-950/35 border-amber-300/90 dark:border-amber-700/70 text-amber-950 dark:text-amber-100 hover:border-amber-400 shadow-xs'
                                      : 'bg-white dark:bg-slate-800 border-slate-300/75 dark:border-slate-700/80 text-slate-900 dark:text-white hover:border-indigo-300 dark:hover:border-indigo-600 shadow-xs'
                            )}
                        >
                            {isSelected && (
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'absolute top-0 left-3.5 right-3.5 h-[3px] rounded-b-full',
                                        isSpecial ? 'bg-black/35' : 'bg-white/75'
                                    )}
                                />
                            )}

                            <span
                                className={cn(
                                    'text-[10px] font-extrabold uppercase tracking-wider leading-none',
                                    isSelected
                                        ? isSpecial
                                            ? 'text-amber-950'
                                            : 'text-indigo-100'
                                        : isSpecial
                                          ? 'text-amber-700 dark:text-amber-300'
                                          : 'text-slate-500 dark:text-slate-400'
                                )}
                            >
                                {bucket.shortTop}
                            </span>

                            <span className="text-xs font-black leading-tight whitespace-nowrap truncate max-w-full">
                                {bucket.label}
                            </span>

                            <span
                                data-testid={`ca-month-count-${bucket.id}`}
                                className={cn(
                                    'inline-flex items-center px-1.5 py-0.5 rounded-full text-[9.5px] font-black tabular-nums leading-none',
                                    highlightSearchMatch
                                        ? 'bg-yellow-200 dark:bg-yellow-300 text-slate-950'
                                        : isSelected
                                          ? isSpecial
                                              ? 'bg-black/15 text-black'
                                              : 'bg-white/20 text-white'
                                          : isSpecial
                                            ? 'bg-amber-200/80 dark:bg-amber-900/70 text-amber-950 dark:text-amber-200'
                                            : 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300'
                                )}
                            >
                                {badgeLabel}
                            </span>
                        </button>
                    );
                })}
            </div>
        </section>
    );
};

export interface CurrentAffairsTopicRailProps {
    buckets: CurrentAffairsTopicBucket[];
    selectedTopicId: CurrentAffairsTopicId;
    onSelectTopic: (topicId: CurrentAffairsTopicId) => void;
    activeSearchTerm?: string;
    searchMatchCountByTopic?: Partial<Record<CurrentAffairsTopicId, number>>;
    rightSlot?: React.ReactNode;
}

export const CurrentAffairsTopicRail: React.FC<CurrentAffairsTopicRailProps> = ({
    buckets,
    selectedTopicId,
    onSelectTopic,
    activeSearchTerm,
    searchMatchCountByTopic,
    rightSlot,
}) => {
    const railRef = useRef<HTMLDivElement>(null);
    const activeBtnRef = useRef<HTMLButtonElement | null>(null);
    const hasAutoScrolledRef = useRef<boolean>(false);

    useHorizontalRailFadeFallback(railRef, buckets.length);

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
    }, [selectedTopicId]);

    if (buckets.length < 2) return null;

    const selectedBucket = buckets.find((b) => b.id === selectedTopicId) ?? buckets[0];
    const hasSearch = Boolean(activeSearchTerm?.trim());

    return (
        <section
            aria-label="Filter current affairs tests by topic"
            data-testid="ca-topic-rail-section"
            className="space-y-1.5 pb-1"
        >
            <div className="flex items-center justify-between gap-2">
                <p
                    data-testid="ca-topic-selected-summary"
                    className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate"
                >
                    Topics
                    {selectedBucket && selectedBucket.id !== 'all' ? (
                        <span className="ml-1.5 normal-case tracking-normal font-bold text-slate-700 dark:text-slate-200">
                            • {selectedBucket.label} ({selectedBucket.questionCount} Qs)
                        </span>
                    ) : (
                        <span className="ml-1.5 normal-case tracking-normal font-bold text-slate-700 dark:text-slate-200">
                            • All ({selectedBucket?.questionCount ?? 0} Qs)
                        </span>
                    )}
                </p>

                <div className="flex items-center gap-1 shrink-0">
                    {selectedTopicId !== 'all' && (
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                onSelectTopic('all');
                            }}
                            data-testid="ca-topic-clear-btn"
                            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 active:scale-95 transition-all touch-manipulation cursor-pointer inline-flex items-center justify-center"
                        >
                            Show All
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => scrollRailHorizontally(railRef.current, -1)}
                        aria-label="Scroll topic boxes left"
                        className="hidden md:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-300/75 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:border-indigo-400 active:scale-95 transition-all touch-manipulation cursor-pointer shadow-2xs"
                    >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => scrollRailHorizontally(railRef.current, 1)}
                        aria-label="Scroll topic boxes right"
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
                aria-label="Current affairs topic filter boxes"
                data-h-rail="true"
                data-testid="ca-topic-rail"
                className="mf-h-rail mf-h-rail-fade gap-2.5 py-1 px-0.5 scroll-px-3 overscroll-x-contain"
            >
                {buckets.map((bucket) => {
                    const isSelected = bucket.id === selectedTopicId;
                    const visual = CA_TOPIC_VISUALS[bucket.id] ?? CA_TOPIC_VISUALS.other;
                    const Icon = visual.Icon;
                    const searchMatchCount = searchMatchCountByTopic?.[bucket.id] ?? 0;
                    const displayBadge = hasSearch
                        ? searchMatchCount
                        : bucket.id === 'all'
                          ? bucket.count
                          : `${bucket.questionCount}Q`;
                    const highlightSearchMatch = hasSearch && !isSelected && searchMatchCount > 0;

                    return (
                        <button
                            key={bucket.id}
                            ref={isSelected ? activeBtnRef : undefined}
                            type="button"
                            aria-pressed={isSelected}
                            aria-label={`${bucket.label}, ${bucket.subtitle}, ${bucket.count} ${bucket.count === 1 ? 'test' : 'tests'}, ${bucket.questionCount} questions`}
                            data-testid={`ca-topic-box-${bucket.id}`}
                            onClick={() => {
                                triggerHaptic('light');
                                onSelectTopic(bucket.id);
                            }}
                            className={cn(
                                'relative w-[88px] h-[88px] sm:w-[96px] sm:h-[96px] shrink-0 snap-start rounded-2xl border p-2.5 flex flex-col items-start justify-between text-left transition-all active:scale-95 touch-manipulation cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-slate-900',
                                isSelected
                                    ? visual.activeCard
                                    : 'bg-white dark:bg-slate-800 border-slate-300/75 dark:border-slate-700/80 hover:border-slate-400 dark:hover:border-slate-600 shadow-xs'
                            )}
                        >
                            {isSelected && (
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'absolute top-0 left-3 right-3 h-[3px] rounded-b-full',
                                        visual.activeDot
                                    )}
                                />
                            )}

                            <div className="w-full flex items-start justify-between gap-1">
                                <span
                                    className={cn(
                                        'w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0',
                                        visual.iconBox
                                    )}
                                >
                                    <Icon className="w-4 h-4" aria-hidden={true} />
                                </span>

                                <span
                                    data-testid={`ca-topic-count-${bucket.id}`}
                                    className={cn(
                                        'min-w-[22px] h-5 px-1.5 rounded-full text-[9.5px] font-black tabular-nums inline-flex items-center justify-center leading-none',
                                        highlightSearchMatch
                                            ? 'bg-yellow-200 dark:bg-yellow-300 text-slate-950'
                                            : isSelected
                                              ? visual.activeBadge
                                              : 'bg-slate-100 dark:bg-slate-700/80 text-slate-600 dark:text-slate-300'
                                    )}
                                >
                                    {displayBadge}
                                </span>
                            </div>

                            <div className="w-full min-w-0">
                                <span
                                    className={cn(
                                        'block text-xs font-extrabold leading-tight truncate',
                                        isSelected
                                            ? 'text-slate-950 dark:text-white'
                                            : 'text-slate-800 dark:text-slate-100'
                                    )}
                                >
                                    {bucket.label}
                                </span>
                                <span className="block text-[9.5px] font-semibold text-slate-500 dark:text-slate-400 leading-tight truncate mt-0.5">
                                    {bucket.subtitle}
                                </span>
                            </div>
                        </button>
                    );
                })}
            </div>
        </section>
    );
};
