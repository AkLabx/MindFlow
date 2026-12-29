import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    AlertTriangle,
    ArrowLeftRight,
    Award,
    BarChart3,
    CalendarClock,
    CheckCircle2,
    CheckSquare,
    Clock,
    Lock,
    PlayCircle,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { triggerHaptic } from '@/lib/haptics';
import { telemetry } from '@/lib/telemetry';
import { cn } from '@/utils/cn';
import {
    MockTestAccessResolution,
    StudentAttemptMode,
    normalizeMockTestAttemptMode,
    normalizeMockTestType,
} from '../api/mockTestsApi';
import { extractShiftBadgeInfo, type ShiftSlot } from '../utils/shiftMetadata';
import {
    formatLearningTimerBadge,
    normalizeLearningTimerPolicy,
} from '../utils/learningTimerPolicy';
import { TestModeChooserDialog } from './TestModeChooserDialog';

export interface MockTestListCardProps {
    test: any;
    index?: number;
    access: MockTestAccessResolution;
    seriesName?: string;
    trackChip?: { label: string; className: string } | null;
    hideTypeBadge?: boolean;
    isSeriesPyq?: boolean;
    isInProgress?: boolean;
    inProgressAttemptId?: string | null;
    completedAttemptId?: string | null;
    mockInProgressAttemptId?: string | null;
    instantInProgressAttemptId?: string | null;
    mockCompletedAttemptId?: string | null;
    instantCompletedAttemptId?: string | null;
    lockedAttemptMode?: StudentAttemptMode | null;
    bestScore?: number | null;
    isAttempted?: boolean;
    returnTo: string;
    offscreenOptimize?: boolean;
    bypassScheduleLock?: boolean;
    highlightQuery?: string;
    onUnlock?: (test: any) => void;
}

const renderHighlightedText = (text: string, query?: string): React.ReactNode => {
    const trimmed = query?.trim() ?? '';
    if (!trimmed || !text) return text;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${escaped})`, 'gi');
    const parts = text.split(regex);
    if (parts.length <= 1) return text;
    const lowerTrimmed = trimmed.toLowerCase();
    return parts.map((part, idx) =>
        part.toLowerCase() === lowerTrimmed ? (
            <mark
                key={idx}
                data-testid="search-match-highlight"
                className="bg-yellow-200 dark:bg-yellow-300 text-slate-950 rounded-xs px-0.5 font-extrabold"
            >
                {part}
            </mark>
        ) : (
            <React.Fragment key={idx}>{part}</React.Fragment>
        )
    );
};

const SHIFT_BADGE_CLASSES: Record<ShiftSlot, string> = {
    morning:
        'bg-sky-50 dark:bg-sky-950/70 text-sky-900 dark:text-sky-200 border border-sky-200/90 dark:border-sky-800/70',
    afternoon:
        'bg-amber-50 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border border-amber-200/90 dark:border-amber-800/70',
    evening:
        'bg-violet-50 dark:bg-violet-950/70 text-violet-900 dark:text-violet-200 border border-violet-200/90 dark:border-violet-800/70',
};

const MockTestListCardComponent: React.FC<MockTestListCardProps> = ({
    test,
    index,
    access,
    seriesName,
    trackChip,
    hideTypeBadge = false,
    isSeriesPyq = false,
    isInProgress = false,
    inProgressAttemptId,
    completedAttemptId,
    mockInProgressAttemptId,
    instantInProgressAttemptId,
    mockCompletedAttemptId,
    instantCompletedAttemptId,
    lockedAttemptMode = null,
    bestScore,
    isAttempted = false,
    returnTo,
    offscreenOptimize = false,
    bypassScheduleLock = false,
    highlightQuery,
    onUnlock,
}) => {
    const navigate = useNavigate();
    const [isModeChooserOpen, setIsModeChooserOpen] = useState(false);

    const testId = String(test?.id ?? '');
    const testName = String(test?.name ?? 'Untitled Test');
    const isTestPyq =
        test?.test_type !== undefined && test?.test_type !== null && String(test.test_type).trim() !== ''
            ? normalizeMockTestType(test.test_type) === 'PYQ'
            : isSeriesPyq;
    const releaseMs = test?.release_date ? Date.parse(String(test.release_date)) : NaN;
    const isFutureRelease = Number.isFinite(releaseMs) && releaseMs > Date.now();
    const isUpcomingLocked =
        !bypassScheduleLock && (Boolean(test?.is_upcoming_locked) || isFutureRelease);
    const unlockDateLabel = Number.isFinite(releaseMs)
        ? new Intl.DateTimeFormat('en-IN', {
              day: 'numeric',
              month: 'short',
              timeZone: 'Asia/Kolkata',
          }).format(new Date(releaseMs))
        : null;
    const unlockText = unlockDateLabel ? `Unlocks ${unlockDateLabel}` : 'Upcoming';
    const testAttemptMode = normalizeMockTestAttemptMode(test?.attempt_mode);
    const learningTimerPolicy = normalizeLearningTimerPolicy(test);
    const questionCount =
        typeof test?.question_count === 'number'
            ? test.question_count
            : Array.isArray(test?.question_ids)
              ? test.question_ids.length
              : 0;
    const durationMinutes = Number(test?.duration_minutes ?? 0);
    const totalMarks = Number(test?.total_marks ?? 0);
    const negativeMarks = Number(test?.negative_marks ?? 0);

    const shiftInfo = extractShiftBadgeInfo(test);
    const shiftText = shiftInfo
        ? shiftInfo.timing
            ? `${shiftInfo.slotLabel} • ${shiftInfo.timing}`
            : shiftInfo.shiftLabel
              ? `${shiftInfo.slotLabel} • ${shiftInfo.shiftLabel}`
              : shiftInfo.slotLabel
        : null;

    const effectiveLockedMode: StudentAttemptMode | null =
        lockedAttemptMode && testAttemptMode === 'both' ? lockedAttemptMode : null;

    const allowedMockIpId =
        testAttemptMode === 'instant_only' || effectiveLockedMode === 'instant'
            ? null
            : (mockInProgressAttemptId ?? null);
    const allowedInstantIpId =
        testAttemptMode === 'mock_only' || effectiveLockedMode === 'mock'
            ? null
            : (instantInProgressAttemptId ?? null);
    const effectiveInProgressId = effectiveLockedMode
        ? effectiveLockedMode === 'mock'
            ? allowedMockIpId
            : allowedInstantIpId
        : (allowedMockIpId ?? allowedInstantIpId ?? (inProgressAttemptId ?? null));
    const effectiveCompletedId = effectiveLockedMode
        ? effectiveLockedMode === 'mock'
            ? (mockCompletedAttemptId ?? null)
            : (instantCompletedAttemptId ?? null)
        : (completedAttemptId ??
          (testAttemptMode === 'instant_only'
              ? (instantCompletedAttemptId ?? null)
              : (mockCompletedAttemptId ?? instantCompletedAttemptId ?? null)));

    const showInProgress = effectiveLockedMode
        ? Boolean(effectiveInProgressId)
        : Boolean(isInProgress || effectiveInProgressId);
    const hasCompleted = Boolean(effectiveCompletedId || isAttempted || bestScore != null);
    const showSwitchModeButton =
        !isUpcomingLocked &&
        access.unlocked &&
        !effectiveLockedMode &&
        testAttemptMode === 'both' &&
        Boolean(effectiveInProgressId || hasCompleted);

    const primaryInProgressMode =
        effectiveLockedMode ??
        (allowedMockIpId && !allowedInstantIpId
            ? 'mock'
            : allowedInstantIpId && !allowedMockIpId
              ? 'instant'
              : testAttemptMode === 'instant_only'
                ? 'instant'
                : testAttemptMode === 'mock_only'
                  ? 'mock'
                  : undefined);

    const handleOpenDetails = () => {
        if (isUpcomingLocked || !testId) return;
        triggerHaptic('light');
        navigate(ROUTES.TEST_SERIES.TEST(testId), {
            state: { returnTo },
        });
    };

    const handlePrimaryCta = () => {
        if (isUpcomingLocked) return;
        if (!access.unlocked) {
            triggerHaptic('light');
            onUnlock?.(test);
            return;
        }
        if (effectiveInProgressId && testId) {
            triggerHaptic('medium');
            telemetry.emit('resume_quiz', { quizId: testId });
            navigate(ROUTES.TEST_SERIES.EXAM_RUNNER(testId), {
                state: {
                    returnTo,
                    resumeAttemptId: effectiveInProgressId,
                    ...(effectiveLockedMode ? { attemptMode: effectiveLockedMode } : {}),
                },
            });
            return;
        }
        if (effectiveCompletedId && testId) {
            triggerHaptic('light');
            navigate(ROUTES.TEST_SERIES.RESULT(testId, effectiveCompletedId), {
                state: { returnTo },
            });
            return;
        }
        if (testId) {
            triggerHaptic('medium');
            navigate(ROUTES.TEST_SERIES.EXAM_RUNNER(testId), {
                state: {
                    returnTo,
                    startFresh: true,
                    ...(effectiveLockedMode ? { attemptMode: effectiveLockedMode } : {}),
                },
            });
            return;
        }
        handleOpenDetails();
    };

    return (
        <article
            data-testid={`mock-test-card-${testId}`}
            className={cn(
                'w-full rounded-2xl p-4 sm:p-5 shadow-sm border transition-shadow flex flex-col sm:flex-row sm:items-center justify-between gap-3.5',
                isUpcomingLocked
                    ? 'bg-slate-50/90 dark:bg-slate-800/75 border-slate-300/75 dark:border-slate-700/70'
                    : 'bg-white dark:bg-slate-800 hover:shadow-md border-slate-300/80 dark:border-slate-700/70',
                offscreenOptimize && '[content-visibility:auto] [contain-intrinsic-size:auto_170px]'
            )}
        >
            <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    {typeof index === 'number' && index >= 0 && (
                        <span
                            data-testid={`mock-test-index-badge-${testId}`}
                            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono font-black tracking-tight bg-amber-500 dark:bg-amber-400 text-black border border-amber-600/50 dark:border-amber-300/70 shadow-2xs"
                        >
                            #{String(index + 1).padStart(2, '0')}
                        </span>
                    )}

                    {trackChip && (
                        <span
                            data-testid={`mock-test-track-chip-${testId}`}
                            className={cn(
                                'inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider',
                                trackChip.className
                            )}
                        >
                            {trackChip.label}
                        </span>
                    )}

                    {!hideTypeBadge && (
                        <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider ${
                                isTestPyq
                                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/60'
                                    : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60'
                            }`}
                        >
                            {isTestPyq ? 'PYQ Paper' : 'Expert Mock'}
                        </span>
                    )}

                    {seriesName && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 max-w-full truncate">
                            {seriesName}
                        </span>
                    )}

                    {shiftInfo && shiftText && (
                        <span
                            data-testid={`mock-test-shift-badge-${testId}`}
                            className={cn(
                                'inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold',
                                SHIFT_BADGE_CLASSES[shiftInfo.slot]
                            )}
                        >
                            {renderHighlightedText(shiftText, highlightQuery)}
                        </span>
                    )}

                    {access.reason === 'free_demo' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wide bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
                            Free Demo
                        </span>
                    )}

                    {isUpcomingLocked && (
                        <span
                            data-testid={`mock-test-unlock-badge-${testId}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wide bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 border border-sky-200/80 dark:border-sky-800/60"
                        >
                            <CalendarClock className="w-3 h-3" aria-hidden="true" />
                            {unlockText}
                        </span>
                    )}

                    {bypassScheduleLock && isFutureRelease && (
                        <span
                            data-testid={`mock-test-admin-preview-badge-${testId}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wide bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border border-emerald-200/80 dark:border-emerald-800/60"
                        >
                            <CalendarClock className="w-3 h-3" aria-hidden="true" />
                            Admin Open • {unlockText}
                        </span>
                    )}

                    {!isUpcomingLocked && !access.unlocked && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wide bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50">
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            Locked
                        </span>
                    )}

                    {!isUpcomingLocked && allowedMockIpId && (testAttemptMode === 'both' || Boolean(allowedInstantIpId)) && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50">
                            Mock Paused
                        </span>
                    )}
                    {!isUpcomingLocked && allowedInstantIpId && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
                            Learning Paused
                        </span>
                    )}
                    {!isUpcomingLocked &&
                    !(allowedMockIpId && (testAttemptMode === 'both' || Boolean(allowedInstantIpId))) &&
                    !allowedInstantIpId &&
                    showInProgress ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/50">
                            In Progress
                        </span>
                    ) : !isUpcomingLocked &&
                      !(allowedMockIpId && (testAttemptMode === 'both' || Boolean(allowedInstantIpId))) &&
                      !allowedInstantIpId &&
                      bestScore !== null &&
                      bestScore !== undefined ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            Best: {bestScore}
                            {totalMarks > 0 ? `/${totalMarks}` : ''}
                        </span>
                    ) : !isUpcomingLocked && hasCompleted ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            Attempted
                        </span>
                    ) : null}
                </div>

                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-snug">
                    {isUpcomingLocked ? (
                        <span className="block py-1 text-slate-700 dark:text-slate-200 line-clamp-2">
                            {renderHighlightedText(testName, highlightQuery)}
                        </span>
                    ) : (
                        <button
                            type="button"
                            onClick={handleOpenDetails}
                            className="w-full min-h-[44px] py-1 text-left hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors line-clamp-2 cursor-pointer touch-manipulation focus-visible:outline-2 focus-visible:outline-indigo-500 rounded-lg"
                        >
                            {renderHighlightedText(testName, highlightQuery)}
                        </button>
                    )}
                </h3>

                <dl className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                    {effectiveLockedMode === 'instant' ? (
                        <div
                            data-testid={`mock-test-learning-timer-${testId}`}
                            className="flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-md text-emerald-700 dark:text-emerald-300"
                        >
                            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <dt className="sr-only">Learning Timer</dt>
                            <dd>{formatLearningTimerBadge(learningTimerPolicy)}</dd>
                        </div>
                    ) : testAttemptMode !== 'instant_only' ? (
                        <>
                            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-700/50 px-2.5 py-1 rounded-md">
                                <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                                <dt className="sr-only">Duration</dt>
                                <dd>{durationMinutes}m</dd>
                            </div>
                            {!effectiveLockedMode &&
                                testAttemptMode === 'both' &&
                                learningTimerPolicy.mode === 'per_question' && (
                                    <div
                                        data-testid={`mock-test-learning-timer-${testId}`}
                                        className="flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-md text-emerald-700 dark:text-emerald-300"
                                    >
                                        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                        <dt className="sr-only">Learning Timer</dt>
                                        <dd>Learn: {formatLearningTimerBadge(learningTimerPolicy)}</dd>
                                    </div>
                                )}
                        </>
                    ) : learningTimerPolicy.mode === 'per_question' ? (
                        <div
                            data-testid={`mock-test-learning-timer-${testId}`}
                            className="flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-md text-emerald-700 dark:text-emerald-300"
                        >
                            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <dt className="sr-only">Learning Timer</dt>
                            <dd>{formatLearningTimerBadge(learningTimerPolicy)}</dd>
                        </div>
                    ) : null}
                    <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-700/50 px-2.5 py-1 rounded-md">
                        <CheckSquare className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                        <dt className="sr-only">Questions</dt>
                        <dd>{questionCount} Qs</dd>
                    </div>
                    <div className="flex items-center gap-1 bg-amber-50 dark:bg-amber-900/20 px-2.5 py-1 rounded-md text-amber-800 dark:text-amber-300">
                        <Award className="w-3.5 h-3.5" aria-hidden="true" />
                        <dt className="sr-only">Total Marks</dt>
                        <dd>{totalMarks} Marks</dd>
                    </div>
                    {negativeMarks > 0 && (
                        <div className="flex items-center gap-1 bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 px-2.5 py-1 rounded-md">
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                            <dt className="sr-only">Negative Marking</dt>
                            <dd>-{negativeMarks} Neg</dd>
                        </div>
                    )}
                </dl>
            </div>

            <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 shrink-0">
                {isUpcomingLocked ? (
                    <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        data-testid={`mock-test-upcoming-cta-${testId}`}
                        className="w-full sm:w-auto min-h-[44px] min-w-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-700/70 border border-slate-200 dark:border-slate-600 text-slate-600 dark:text-slate-300 font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                    >
                        <CalendarClock className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{unlockText}</span>
                    </button>
                ) : !access.unlocked ? (
                    <button
                        type="button"
                        onClick={handlePrimaryCta}
                        className="w-full sm:w-auto min-h-[44px] min-w-[44px] scroll-mb-28 active:scale-95 touch-manipulation cursor-pointer bg-amber-500 hover:bg-amber-400 text-slate-950 px-5 py-2.5 rounded-xl font-black text-sm inline-flex items-center justify-center gap-1.5 transition-all"
                    >
                        <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Unlock</span>
                        <span className="sr-only"> {testName}</span>
                    </button>
                ) : effectiveInProgressId ? (
                    <button
                        type="button"
                        onClick={handlePrimaryCta}
                        className="flex-1 sm:flex-initial min-h-[44px] min-w-[44px] scroll-mb-28 active:scale-95 touch-manipulation cursor-pointer bg-indigo-600 hover:bg-indigo-500 text-white px-5 py-2.5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-1.5 shadow-xs transition-all"
                    >
                        <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Resume Test</span>
                        <span className="sr-only"> {testName}</span>
                    </button>
                ) : effectiveCompletedId ? (
                    <button
                        type="button"
                        onClick={handlePrimaryCta}
                        className="flex-1 sm:flex-initial min-h-[44px] min-w-[44px] scroll-mb-28 active:scale-95 touch-manipulation cursor-pointer bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2.5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-1.5 shadow-xs transition-all"
                    >
                        <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>View Result</span>
                        <span className="sr-only"> {testName}</span>
                    </button>
                ) : (
                    <button
                        type="button"
                        onClick={handlePrimaryCta}
                        className="w-full sm:w-auto min-h-[44px] min-w-[44px] scroll-mb-28 active:scale-95 touch-manipulation cursor-pointer bg-slate-900 hover:bg-indigo-600 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white px-5 py-2.5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-1.5 shadow-xs transition-all"
                    >
                        <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Start Test</span>
                        <span className="sr-only"> {testName}</span>
                    </button>
                )}

                {showSwitchModeButton && (
                    <button
                        type="button"
                        data-testid={`mock-test-switch-mode-${testId}`}
                        onClick={() => {
                            triggerHaptic('light');
                            setIsModeChooserOpen(true);
                        }}
                        className="min-h-[44px] min-w-[44px] scroll-mb-28 active:scale-95 touch-manipulation cursor-pointer px-3.5 py-2.5 rounded-xl bg-violet-50 hover:bg-violet-100 dark:bg-violet-950/60 dark:hover:bg-violet-900/50 border border-violet-200 dark:border-violet-800/60 text-violet-700 dark:text-violet-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all"
                    >
                        <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Switch Mode</span>
                        <span className="sr-only"> for {testName}</span>
                    </button>
                )}
            </div>

            {showSwitchModeButton && (
                <TestModeChooserDialog
                    isOpen={isModeChooserOpen}
                    onClose={() => setIsModeChooserOpen(false)}
                    testId={testId}
                    testName={testName}
                    returnTo={returnTo}
                    testAttemptPolicy={testAttemptMode}
                    learningTimerMode={learningTimerPolicy.mode}
                    learningQuestionTimeSeconds={learningTimerPolicy.secondsPerQuestion}
                    mockInProgressAttemptId={allowedMockIpId}
                    instantInProgressAttemptId={allowedInstantIpId}
                    mockCompletedAttemptId={mockCompletedAttemptId ?? null}
                    instantCompletedAttemptId={instantCompletedAttemptId ?? null}
                    activeMode={primaryInProgressMode ?? null}
                />
            )}
        </article>
    );
};

export const MockTestListCard = React.memo(MockTestListCardComponent);
MockTestListCard.displayName = 'MockTestListCard';
