import React, { useEffect, useRef } from 'react';
import {
    BookOpen,
    Calculator,
    ChevronLeft,
    ChevronRight,
    Feather,
    FlaskConical,
    Landmark,
    Layers,
    LayoutGrid,
    SpellCheck,
    Trophy,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';
import type { ExpertMockTrackBucket, ExpertMockTrackId } from '../utils/expertMockTracks';

interface TrackVisualStyle {
    Icon: React.FC<{ className?: string; 'aria-hidden'?: boolean }>;
    iconBox: string;
    activeCard: string;
    activeDot: string;
    activeBadge: string;
}

const TRACK_VISUALS: Record<ExpertMockTrackId, TrackVisualStyle> = {
    all: {
        Icon: LayoutGrid,
        iconBox: 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200',
        activeCard:
            'border-indigo-600 dark:border-indigo-400 bg-indigo-50/90 dark:bg-indigo-950/60 ring-2 ring-indigo-500/25 shadow-sm',
        activeDot: 'bg-indigo-600 dark:bg-indigo-400',
        activeBadge: 'bg-indigo-600 text-white',
    },
    rc: {
        Icon: BookOpen,
        iconBox: 'bg-violet-100/90 dark:bg-violet-950/80 text-violet-700 dark:text-violet-300',
        activeCard:
            'border-violet-600 dark:border-violet-400 bg-violet-50/90 dark:bg-violet-950/60 ring-2 ring-violet-500/25 shadow-sm',
        activeDot: 'bg-violet-600 dark:bg-violet-400',
        activeBadge: 'bg-violet-600 text-white',
    },
    lit: {
        Icon: Feather,
        iconBox: 'bg-indigo-100/90 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300',
        activeCard:
            'border-indigo-600 dark:border-indigo-400 bg-indigo-50/90 dark:bg-indigo-950/60 ring-2 ring-indigo-500/25 shadow-sm',
        activeDot: 'bg-indigo-600 dark:bg-indigo-400',
        activeBadge: 'bg-indigo-600 text-white',
    },
    grammar: {
        Icon: SpellCheck,
        iconBox: 'bg-sky-100/90 dark:bg-sky-950/80 text-sky-700 dark:text-sky-300',
        activeCard:
            'border-sky-600 dark:border-sky-400 bg-sky-50/90 dark:bg-sky-950/60 ring-2 ring-sky-500/25 shadow-sm',
        activeDot: 'bg-sky-600 dark:bg-sky-400',
        activeBadge: 'bg-sky-600 text-white',
    },
    gs: {
        Icon: Landmark,
        iconBox: 'bg-amber-100/90 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300',
        activeCard:
            'border-amber-600 dark:border-amber-400 bg-amber-50/90 dark:bg-amber-950/60 ring-2 ring-amber-500/25 shadow-sm',
        activeDot: 'bg-amber-600 dark:bg-amber-400',
        activeBadge: 'bg-amber-600 text-white',
    },
    science: {
        Icon: FlaskConical,
        iconBox: 'bg-emerald-100/90 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300',
        activeCard:
            'border-emerald-600 dark:border-emerald-400 bg-emerald-50/90 dark:bg-emerald-950/60 ring-2 ring-emerald-500/25 shadow-sm',
        activeDot: 'bg-emerald-600 dark:bg-emerald-400',
        activeBadge: 'bg-emerald-600 text-white',
    },
    math: {
        Icon: Calculator,
        iconBox: 'bg-rose-100/90 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300',
        activeCard:
            'border-rose-600 dark:border-rose-400 bg-rose-50/90 dark:bg-rose-950/60 ring-2 ring-rose-500/25 shadow-sm',
        activeDot: 'bg-rose-600 dark:bg-rose-400',
        activeBadge: 'bg-rose-600 text-white',
    },
    full_mock: {
        Icon: Trophy,
        iconBox: 'bg-teal-100/90 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300',
        activeCard:
            'border-teal-600 dark:border-teal-400 bg-teal-50/90 dark:bg-teal-950/60 ring-2 ring-teal-500/25 shadow-sm',
        activeDot: 'bg-teal-600 dark:bg-teal-400',
        activeBadge: 'bg-teal-600 text-white',
    },
    other: {
        Icon: Layers,
        iconBox: 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200',
        activeCard:
            'border-slate-600 dark:border-slate-400 bg-slate-100/90 dark:bg-slate-800/80 ring-2 ring-slate-500/25 shadow-sm',
        activeDot: 'bg-slate-600 dark:bg-slate-400',
        activeBadge: 'bg-slate-700 text-white',
    },
};

export interface ExpertMockTrackRailProps {
    buckets: ExpertMockTrackBucket[];
    selectedTrackId: ExpertMockTrackId;
    onSelectTrack: (trackId: ExpertMockTrackId) => void;
    activeSearchTerm?: string;
    searchMatchCountByTrack?: Partial<Record<ExpertMockTrackId, number>>;
    rightSlot?: React.ReactNode;
}

export const ExpertMockTrackRail: React.FC<ExpertMockTrackRailProps> = ({
    buckets,
    selectedTrackId,
    onSelectTrack,
    activeSearchTerm,
    searchMatchCountByTrack,
    rightSlot,
}) => {
    const railRef = useRef<HTMLDivElement>(null);

    // Progressive-enhancement edge-fade fallback for engines without scroll-driven animations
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
    }, [buckets.length]);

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
                left: direction * 260,
                behavior: prefersReduce ? 'auto' : 'smooth',
            });
        } else {
            rail.scrollLeft += direction * 260;
        }
    };

    const selectedBucket = buckets.find((b) => b.id === selectedTrackId) ?? buckets[0];
    const hasSearch = Boolean(activeSearchTerm?.trim());

    if (buckets.length < 2) return null;

    return (
        <section
            aria-label="Filter expert mocks by subject track"
            data-testid="expert-mock-track-rail-section"
            className="space-y-2 pb-1"
        >
            <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Sections
                    {selectedBucket && selectedBucket.id !== 'all' ? (
                        <span className="ml-1.5 normal-case tracking-normal font-bold text-slate-700 dark:text-slate-200">
                            • {selectedBucket.label} ({selectedBucket.subtitle})
                        </span>
                    ) : null}
                </p>

                <div className="flex items-center gap-1 shrink-0">
                    {selectedTrackId !== 'all' && (
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                onSelectTrack('all');
                            }}
                            data-testid="expert-mock-track-clear-btn"
                            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 active:scale-95 transition-all touch-manipulation cursor-pointer inline-flex items-center justify-center"
                        >
                            Show All
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => scrollRail(-1)}
                        aria-label="Scroll section boxes left"
                        className="hidden md:inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300 hover:border-indigo-400 active:scale-95 transition-all touch-manipulation cursor-pointer"
                    >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => scrollRail(1)}
                        aria-label="Scroll section boxes right"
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
                aria-label="Expert mock track filter boxes"
                data-h-rail="true"
                data-testid="expert-mock-track-rail"
                className="mf-h-rail mf-h-rail-fade gap-2.5 py-1 px-0.5 scroll-px-3 overscroll-x-contain touch-pan-x"
            >
                {buckets.map((bucket) => {
                    const isSelected = bucket.id === selectedTrackId;
                    const visual = TRACK_VISUALS[bucket.id] ?? TRACK_VISUALS.other;
                    const Icon = visual.Icon;
                    const searchMatchCount = searchMatchCountByTrack?.[bucket.id] ?? 0;
                    const displayCount = hasSearch ? searchMatchCount : bucket.count;
                    const highlightSearchMatch = hasSearch && !isSelected && searchMatchCount > 0;

                    return (
                        <button
                            key={bucket.id}
                            type="button"
                            aria-pressed={isSelected}
                            data-testid={`expert-track-box-${bucket.id}`}
                            onClick={() => {
                                triggerHaptic('light');
                                onSelectTrack(bucket.id);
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
                                    data-testid={`expert-track-count-${bucket.id}`}
                                    className={cn(
                                        'min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-black tabular-nums inline-flex items-center justify-center leading-none',
                                        highlightSearchMatch
                                            ? 'bg-yellow-200 dark:bg-yellow-300 text-slate-950'
                                            : isSelected
                                              ? visual.activeBadge
                                              : 'bg-slate-100 dark:bg-slate-700/80 text-slate-600 dark:text-slate-300'
                                    )}
                                >
                                    {displayCount}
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
