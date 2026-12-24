import React, { useMemo, useState } from 'react';
import {
    ArrowRight,
    BookOpenCheck,
    CalendarCheck2,
    CheckCircle2,
    ListChecks,
    Pause,
    Play,
    RotateCcw,
} from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';
import type { ExpertMockDaySlot, ExpertMockOffDaySlot } from '../utils/expertMockTracks';

type FocusStepId = 'revise' | 'backlog' | 'ready';

export interface WeekendRevisionCardProps {
    offDay: ExpertMockOffDaySlot;
    days: Array<ExpertMockDaySlot<any>>;
    completedCountByDay?: Map<number, number>;
    onJumpToDay: (dayNumber: number) => void;
    onBrowseSubjectWise: () => void;
}

interface BacklogDayItem {
    dayNumber: number;
    shortDateLabel: string;
    totalCount: number;
    completedCount: number;
    remainingCount: number;
}

/**
 * Interactive Saturday & Sunday Revision & Backlog Clearance card.
 *
 * Uses compositor-safe CSS SVG animations (`transform` / `opacity` / `stroke-dashoffset`)
 * gated behind `@media (prefers-reduced-motion: no-preference)` with a WCAG 2.2.2
 * Pause/Play button and real weekly completion/backlog counts.
 */
export const WeekendRevisionCard: React.FC<WeekendRevisionCardProps> = ({
    offDay,
    days,
    completedCountByDay,
    onJumpToDay,
    onBrowseSubjectWise,
}) => {
    const isSaturday = offDay.offDayKind === 'saturday';
    const [activeStep, setActiveStep] = useState<FocusStepId>(isSaturday ? 'revise' : 'backlog');
    const [isPaused, setIsPaused] = useState(false);

    const weekStats = useMemo(() => {
        const coveredSet = new Set(offDay.coveredStudyDays);
        const coveredSlots = days.filter((d) => coveredSet.has(d.dayNumber));
        let totalTests = 0;
        let completedTests = 0;
        const backlogDays: BacklogDayItem[] = [];

        for (const slot of coveredSlots) {
            const done = Math.min(slot.totalCount, completedCountByDay?.get(slot.dayNumber) ?? 0);
            totalTests += slot.totalCount;
            completedTests += done;
            const remaining = Math.max(0, slot.totalCount - done);
            if (remaining > 0) {
                backlogDays.push({
                    dayNumber: slot.dayNumber,
                    shortDateLabel: slot.shortDateLabel,
                    totalCount: slot.totalCount,
                    completedCount: done,
                    remainingCount: remaining,
                });
            }
        }

        const pendingTests = Math.max(0, totalTests - completedTests);
        const completionPct = totalTests > 0 ? Math.round((completedTests / totalTests) * 100) : 0;
        const firstDay = offDay.coveredStudyDays[0] ?? 1;
        const lastDay = offDay.coveredStudyDays[offDay.coveredStudyDays.length - 1] ?? firstDay;
        const rangeLabel = firstDay === lastDay ? `Day ${firstDay}` : `Days ${firstDay}–${lastDay}`;

        return {
            coveredSlots,
            totalTests,
            completedTests,
            pendingTests,
            completionPct,
            backlogDays,
            firstDay,
            lastDay,
            rangeLabel,
        };
    }, [completedCountByDay, days, offDay.coveredStudyDays]);

    const stepDetails: Record<
        FocusStepId,
        {
            label: string;
            shortTitle: string;
            cue: string;
            accentClass: string;
            icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
        }
    > = {
        revise: {
            label: 'Revise',
            shortTitle: `Revise ${weekStats.rangeLabel}`,
            cue:
                weekStats.totalTests > 0
                    ? 'Review wrong answers, saved questions, and weak notes.'
                    : `No tests scheduled yet for ${weekStats.rangeLabel}. Revise core notes.`,
            accentClass: 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800/70',
            icon: BookOpenCheck,
        },
        backlog: {
            label: 'Backlog',
            shortTitle:
                weekStats.pendingTests > 0
                    ? `${weekStats.pendingTests} ${weekStats.pendingTests === 1 ? 'set' : 'sets'} pending`
                    : 'Zero backlog',
            cue:
                weekStats.pendingTests > 0
                    ? `Clear pending tests from ${weekStats.rangeLabel} before Monday.`
                    : weekStats.totalTests > 0
                      ? 'All sets for this week are complete.'
                      : 'Nothing pending yet. Stay ahead with quick revision.',
            accentClass: 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-800/70',
            icon: ListChecks,
        },
        ready: {
            label: 'Reset',
            shortTitle: offDay.nextStudyDayNumber
                ? `Day ${offDay.nextStudyDayNumber} · ${offDay.nextStudyDateLabel ?? 'Next'}`
                : 'Schedule complete',
            cue: offDay.nextStudyDayNumber
                ? `No new tests today. Next set unlocks on Day ${offDay.nextStudyDayNumber}${
                      offDay.nextStudyDateLabel ? ` (${offDay.nextStudyDateLabel})` : ''
                  }.`
                : 'All planned days are complete.',
            accentClass: 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-800/70',
            icon: CalendarCheck2,
        },
    };

    const currentDetail = stepDetails[activeStep];
    const ringRadius = 46;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const progressOffset =
        ringCircumference - (ringCircumference * Math.min(100, Math.max(0, weekStats.completionPct))) / 100;

    const handleSelectStep = (step: FocusStepId) => {
        triggerHaptic('light');
        setActiveStep(step);
    };

    const primaryDayTarget =
        weekStats.backlogDays[0]?.dayNumber ?? weekStats.firstDay;
    const hasBacklog = weekStats.backlogDays.length > 0;
    const primaryLabel = hasBacklog
        ? `Clear Day ${primaryDayTarget} Backlog`
        : weekStats.totalTests > 0
          ? `Review Day ${primaryDayTarget}`
          : `Open Day ${primaryDayTarget}`;

    return (
        <section
            aria-label={`${isSaturday ? 'Saturday' : 'Sunday'} off day for revision and backlog clearance`}
            data-testid="weekend-revision-card"
            className="w-full rounded-3xl bg-white dark:bg-slate-800/95 border border-amber-300/80 dark:border-amber-700/60 shadow-sm overflow-hidden"
        >
            {/* Header Strip */}
            <div className="flex items-start justify-between gap-3 px-4 pt-4 pb-2 sm:px-6 sm:pt-5">
                <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500 text-black">
                            {isSaturday ? 'Saturday Off' : 'Sunday Off'}
                        </span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">
                            Week {offDay.weekNumber} · {weekStats.rangeLabel}
                        </span>
                    </div>
                    <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight leading-snug">
                        {isSaturday ? 'Weekly Revision Day' : 'Backlog Clearance Day'}
                    </h2>
                    <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300">
                        {isSaturday
                            ? `No new tests on ${offDay.shortDateLabel}. Revise ${weekStats.rangeLabel}.`
                            : `No new tests on ${offDay.shortDateLabel}. Finish pending sets for Monday.`}
                    </p>
                </div>

                <button
                    type="button"
                    data-testid="weekend-svg-toggle-motion"
                    aria-label={isPaused ? 'Play animation' : 'Pause animation'}
                    onClick={() => {
                        triggerHaptic('light');
                        setIsPaused((prev) => !prev);
                    }}
                    className="min-h-[44px] min-w-[44px] shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 hover:border-amber-400 inline-flex items-center justify-center active:scale-95 transition-all touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                    {isPaused ? (
                        <Play className="w-4 h-4" aria-hidden="true" />
                    ) : (
                        <Pause className="w-4 h-4" aria-hidden="true" />
                    )}
                </button>
            </div>

            {/* Interactive SVG Scene */}
            <div className="px-3 sm:px-6 pt-1 pb-2 flex flex-col items-center">
                <svg
                    viewBox="0 0 360 196"
                    className="mf-weekend-svg w-full max-w-[360px] h-auto select-none"
                    data-paused={isPaused ? 'true' : 'false'}
                    role="img"
                    aria-label={`Interactive revision cycle showing ${weekStats.completedTests} of ${weekStats.totalTests} tests completed for ${weekStats.rangeLabel}`}
                >
                    <defs>
                        <linearGradient id="mfWkRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#6366f1" />
                            <stop offset="55%" stopColor="#f59e0b" />
                            <stop offset="100%" stopColor="#10b981" />
                        </linearGradient>
                        <radialGradient id="mfWkGlow" cx="50%" cy="50%" r="50%">
                            <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.22" />
                            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
                        </radialGradient>
                    </defs>

                    {/* Soft ambient center glow */}
                    <circle cx="180" cy="96" r="76" fill="url(#mfWkGlow)" className="mf-weekend-pulse" />

                    {/* Outer orbital track */}
                    <g className="mf-weekend-orbit">
                        <circle
                            cx="180"
                            cy="96"
                            r="74"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            strokeDasharray="6 8"
                            className="text-slate-300 dark:text-slate-600"
                        />
                        <circle cx="180" cy="22" r="3.5" fill="#6366f1" />
                        <circle cx="254" cy="96" r="3.5" fill="#f59e0b" />
                        <circle cx="106" cy="96" r="3.5" fill="#10b981" />
                    </g>

                    {/* Connector paths between the 3 interactive nodes */}
                    <path
                        d="M 88 58 Q 130 42 146 66"
                        fill="none"
                        stroke="#6366f1"
                        strokeWidth="2"
                        strokeDasharray="5 5"
                        strokeOpacity={activeStep === 'revise' ? '0.95' : '0.35'}
                        className="mf-weekend-flow"
                    />
                    <path
                        d="M 272 58 Q 230 42 214 66"
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth="2"
                        strokeDasharray="5 5"
                        strokeOpacity={activeStep === 'backlog' ? '0.95' : '0.35'}
                        className="mf-weekend-flow"
                    />
                    <path
                        d="M 180 146 L 180 162"
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="2"
                        strokeDasharray="4 4"
                        strokeOpacity={activeStep === 'ready' ? '0.95' : '0.4'}
                        className="mf-weekend-flow"
                    />

                    {/* Central Progress Ring */}
                    <circle
                        cx="180"
                        cy="96"
                        r={ringRadius}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="9"
                        className="text-slate-100 dark:text-slate-700/80"
                    />
                    <circle
                        cx="180"
                        cy="96"
                        r={ringRadius}
                        fill="none"
                        stroke="url(#mfWkRingGrad)"
                        strokeWidth="9"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={progressOffset}
                        transform="rotate(-90 180 96)"
                        className="transition-[stroke-dashoffset] duration-500 ease-out"
                    />

                    {/* Central Progress Copy */}
                    <text
                        x="180"
                        y="91"
                        textAnchor="middle"
                        className="fill-slate-900 dark:fill-white text-[22px] font-black tabular-nums"
                    >
                        {weekStats.totalTests > 0 ? `${weekStats.completionPct}%` : 'OFF'}
                    </text>
                    <text
                        x="180"
                        y="110"
                        textAnchor="middle"
                        className="fill-slate-500 dark:fill-slate-300 text-[10px] font-extrabold uppercase tracking-wider"
                    >
                        {weekStats.totalTests > 0
                            ? `${weekStats.completedTests}/${weekStats.totalTests} DONE`
                            : 'REVISION'}
                    </text>

                    {/* Node 1: Revise (Left) */}
                    <g
                        className="mf-weekend-float cursor-pointer"
                        onClick={() => handleSelectStep('revise')}
                        aria-hidden="true"
                    >
                        <circle
                            cx="58"
                            cy="68"
                            r={activeStep === 'revise' ? '26' : '22'}
                            className={cn(
                                'transition-all duration-200',
                                activeStep === 'revise'
                                    ? 'fill-indigo-600 stroke-indigo-300'
                                    : 'fill-indigo-50 dark:fill-indigo-950 stroke-indigo-300 dark:stroke-indigo-700'
                            )}
                            strokeWidth="2.5"
                        />
                        <rect
                            x="49"
                            y="60"
                            width="18"
                            height="14"
                            rx="2.5"
                            fill="none"
                            strokeWidth="2"
                            className={activeStep === 'revise' ? 'stroke-white' : 'stroke-indigo-600 dark:stroke-indigo-300'}
                        />
                        <line
                            x1="58"
                            y1="60"
                            x2="58"
                            y2="74"
                            strokeWidth="1.8"
                            className={activeStep === 'revise' ? 'stroke-white' : 'stroke-indigo-600 dark:stroke-indigo-300'}
                        />
                        <text
                            x="58"
                            y="108"
                            textAnchor="middle"
                            className="fill-slate-700 dark:fill-slate-200 text-[10.5px] font-extrabold"
                        >
                            1. Revise
                        </text>
                    </g>

                    {/* Node 2: Backlog (Right) */}
                    <g
                        className="mf-weekend-float mf-weekend-float-delay cursor-pointer"
                        onClick={() => handleSelectStep('backlog')}
                        aria-hidden="true"
                    >
                        <circle
                            cx="302"
                            cy="68"
                            r={activeStep === 'backlog' ? '26' : '22'}
                            className={cn(
                                'transition-all duration-200',
                                activeStep === 'backlog'
                                    ? 'fill-amber-500 stroke-amber-200'
                                    : 'fill-amber-50 dark:fill-amber-950 stroke-amber-300 dark:stroke-amber-700'
                            )}
                            strokeWidth="2.5"
                        />
                        <path
                            d="M 294 64 L 297.5 67.5 L 303 61 M 305.5 64 L 311 64 M 294 72 L 297.5 75.5 L 303 69 M 305.5 72 L 311 72"
                            fill="none"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className={activeStep === 'backlog' ? 'stroke-black' : 'stroke-amber-700 dark:stroke-amber-300'}
                        />
                        <text
                            x="302"
                            y="108"
                            textAnchor="middle"
                            className="fill-slate-700 dark:fill-slate-200 text-[10.5px] font-extrabold"
                        >
                            2. Backlog
                        </text>
                    </g>

                    {/* Node 3: Reset Ready (Bottom) */}
                    <g
                        className="cursor-pointer"
                        onClick={() => handleSelectStep('ready')}
                        aria-hidden="true"
                    >
                        <rect
                            x="126"
                            y="156"
                            width="108"
                            height="30"
                            rx="15"
                            className={cn(
                                'transition-all duration-200',
                                activeStep === 'ready'
                                    ? 'fill-emerald-600 stroke-emerald-300'
                                    : 'fill-emerald-50 dark:fill-emerald-950 stroke-emerald-300 dark:stroke-emerald-700'
                            )}
                            strokeWidth="2"
                        />
                        <text
                            x="180"
                            y="175"
                            textAnchor="middle"
                            className={cn(
                                'text-[10.5px] font-black',
                                activeStep === 'ready'
                                    ? 'fill-white'
                                    : 'fill-emerald-800 dark:fill-emerald-300'
                            )}
                        >
                            3. Mon Ready
                        </text>
                    </g>
                </svg>

                {/* Accessible Interactive Step Selector (mirrors SVG nodes) */}
                <div
                    role="tablist"
                    aria-label="Weekend focus steps"
                    className="grid grid-cols-3 gap-1.5 w-full mt-2"
                >
                    {(['revise', 'backlog', 'ready'] as FocusStepId[]).map((stepId) => {
                        const info = stepDetails[stepId];
                        const Icon = info.icon;
                        const active = activeStep === stepId;
                        return (
                            <button
                                key={stepId}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                data-testid={`weekend-step-${stepId}`}
                                onClick={() => handleSelectStep(stepId)}
                                className={cn(
                                    'min-h-[44px] px-2 py-1.5 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1 transition-all active:scale-95 touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                                    active
                                        ? info.accentClass
                                        : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                                )}
                            >
                                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden={true} />
                                <span>{info.label}</span>
                            </button>
                        );
                    })}
                </div>

                {/* Selected Step Cue */}
                <div
                    role="status"
                    data-testid="weekend-step-cue"
                    className="w-full mt-2.5 px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/70 flex items-start gap-2.5"
                >
                    <RotateCcw
                        className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5"
                        aria-hidden="true"
                    />
                    <div className="min-w-0">
                        <p className="text-xs font-black text-slate-900 dark:text-white leading-tight">
                            {currentDetail.shortTitle}
                        </p>
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                            {currentDetail.cue}
                        </p>
                    </div>
                </div>
            </div>

            {/* Real Weekly Metrics + Pending Day Chips + CTAs */}
            <div className="px-4 pb-4 sm:px-6 sm:pb-5 space-y-3">
                <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/60 px-2.5 py-2 text-center">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                            Done
                        </p>
                        <p className="text-sm font-black text-emerald-900 dark:text-emerald-100 tabular-nums">
                            {weekStats.completedTests}/{weekStats.totalTests}
                        </p>
                    </div>
                    <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-2.5 py-2 text-center">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                            Backlog
                        </p>
                        <p className="text-sm font-black text-amber-950 dark:text-amber-100 tabular-nums">
                            {weekStats.pendingTests}
                        </p>
                    </div>
                    <div className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/60 px-2.5 py-2 text-center">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                            Next Day
                        </p>
                        <p className="text-sm font-black text-indigo-900 dark:text-indigo-100 tabular-nums">
                            {offDay.nextStudyDayNumber ? `Day ${offDay.nextStudyDayNumber}` : 'Done'}
                        </p>
                    </div>
                </div>

                {weekStats.backlogDays.length > 0 ? (
                    <div className="space-y-1.5">
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Pending Days
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                            {weekStats.backlogDays.map((item) => (
                                <button
                                    key={item.dayNumber}
                                    type="button"
                                    data-testid={`weekend-backlog-day-${item.dayNumber}`}
                                    onClick={() => {
                                        triggerHaptic('light');
                                        onJumpToDay(item.dayNumber);
                                    }}
                                    className="min-h-[44px] px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300/80 dark:border-amber-700/70 text-amber-950 dark:text-amber-200 text-xs font-extrabold inline-flex items-center gap-1.5 hover:border-amber-500 active:scale-95 transition-all touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                                >
                                    <span>Day {item.dayNumber}</span>
                                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-black text-[10px] font-black tabular-nums leading-none">
                                        {item.remainingCount} left
                                    </span>
                                </button>
                            ))}
                        </div>
                    </div>
                ) : weekStats.totalTests > 0 ? (
                    <div className="flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-200">
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>All tests in {weekStats.rangeLabel} are done.</span>
                    </div>
                ) : null}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                    <button
                        type="button"
                        data-testid="weekend-primary-cta"
                        onClick={() => {
                            triggerHaptic('medium');
                            onJumpToDay(primaryDayTarget);
                        }}
                        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-500 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    >
                        <span>{primaryLabel}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>

                    {offDay.nextStudyDayNumber ? (
                        <button
                            type="button"
                            data-testid="weekend-next-day-cta"
                            onClick={() => {
                                triggerHaptic('light');
                                onJumpToDay(offDay.nextStudyDayNumber!);
                            }}
                            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-indigo-400 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                            <span>
                                Day {offDay.nextStudyDayNumber}
                                {offDay.nextStudyDateLabel ? ` · ${offDay.nextStudyDateLabel}` : ''}
                            </span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                onBrowseSubjectWise();
                            }}
                            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-indigo-400 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                        >
                            <span>Browse Subject-Wise</span>
                        </button>
                    )}
                </div>
            </div>
        </section>
    );
};
