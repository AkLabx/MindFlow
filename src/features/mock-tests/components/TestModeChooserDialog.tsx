import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, BarChart3, Clock, PlayCircle, Sparkles, X } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/features/auth';
import { triggerHaptic } from '@/lib/haptics';
import { telemetry } from '@/lib/telemetry';
import {
    getCachedUserTestAttemptsSnapshot,
    normalizeMockTestAttemptMode,
    normalizeStudentAttemptMode,
    readLocalActiveAttemptsForTest,
    type MockTestAttemptMode,
    type StudentAttemptMode,
} from '../api/mockTestsApi';
import {
    formatLearningTimerBadge,
    formatLearningTimerHintText,
    normalizeLearningTimerPolicy,
    type LearningTimerMode,
} from '../utils/learningTimerPolicy';

export interface TestModeChooserDialogProps {
    isOpen: boolean;
    onClose: () => void;
    testId: string;
    testName: string;
    returnTo: string;
    testAttemptPolicy?: MockTestAttemptMode | null;
    learningTimerMode?: LearningTimerMode | null;
    learningQuestionTimeSeconds?: number | null;
    mockInProgressAttemptId?: string | null;
    instantInProgressAttemptId?: string | null;
    mockCompletedAttemptId?: string | null;
    instantCompletedAttemptId?: string | null;
    activeMode?: StudentAttemptMode | null;
}

export const TestModeChooserDialog: React.FC<TestModeChooserDialogProps> = ({
    isOpen,
    onClose,
    testId,
    testName,
    returnTo,
    testAttemptPolicy = 'both',
    learningTimerMode = 'untimed',
    learningQuestionTimeSeconds = null,
    mockInProgressAttemptId = null,
    instantInProgressAttemptId = null,
    mockCompletedAttemptId = null,
    instantCompletedAttemptId = null,
    activeMode = null,
}) => {
    const navigate = useNavigate();
    const { user } = useAuth();
    const userId = user?.id ?? null;

    const policy = normalizeMockTestAttemptMode(testAttemptPolicy);
    const learningTimerPolicy = useMemo(
        () =>
            normalizeLearningTimerPolicy({
                attempt_mode: policy,
                learning_timer_mode: learningTimerMode,
                learning_question_time_seconds: learningQuestionTimeSeconds,
            }),
        [policy, learningTimerMode, learningQuestionTimeSeconds]
    );
    const allowMock = policy !== 'instant_only';
    const allowInstant = policy !== 'mock_only';

    const resolvedState = useMemo(() => {
        if (!isOpen || !testId) {
            return {
                mockInProgressId: mockInProgressAttemptId,
                instantInProgressId: instantInProgressAttemptId,
                mockCompletedId: mockCompletedAttemptId,
                instantCompletedId: instantCompletedAttemptId,
            };
        }

        let resolvedMockIp = mockInProgressAttemptId;
        let resolvedInstantIp = instantInProgressAttemptId;
        let resolvedMockComp = mockCompletedAttemptId;
        let resolvedInstantComp = instantCompletedAttemptId;

        if (userId) {
            for (const local of readLocalActiveAttemptsForTest(testId, userId)) {
                const mode = normalizeStudentAttemptMode(local.attemptMode);
                if (mode === 'instant' && !resolvedInstantIp) {
                    resolvedInstantIp = local.attemptId;
                } else if (mode === 'mock' && !resolvedMockIp) {
                    resolvedMockIp = local.attemptId;
                }
            }

            const cachedAttempts = getCachedUserTestAttemptsSnapshot(testId, userId) ?? [];
            for (const attempt of cachedAttempts) {
                const mode = normalizeStudentAttemptMode(attempt.attempt_mode);
                if (attempt.status === 'in_progress') {
                    if (mode === 'instant' && !resolvedInstantIp) {
                        resolvedInstantIp = attempt.id;
                    } else if (mode === 'mock' && !resolvedMockIp) {
                        resolvedMockIp = attempt.id;
                    }
                } else if (attempt.status === 'completed') {
                    if (mode === 'instant' && !resolvedInstantComp) {
                        resolvedInstantComp = attempt.id;
                    } else if (mode === 'mock' && !resolvedMockComp) {
                        resolvedMockComp = attempt.id;
                    }
                }
            }
        }

        return {
            mockInProgressId: resolvedMockIp,
            instantInProgressId: resolvedInstantIp,
            mockCompletedId: resolvedMockComp,
            instantCompletedId: resolvedInstantComp,
        };
    }, [
        isOpen,
        testId,
        userId,
        mockInProgressAttemptId,
        instantInProgressAttemptId,
        mockCompletedAttemptId,
        instantCompletedAttemptId,
    ]);

    const handleLaunchMode = (mode: StudentAttemptMode, resumeAttemptId: string | null) => {
        if (!testId) return;
        triggerHaptic('medium');
        if (activeMode && activeMode !== mode) {
            telemetry.emit('attempt_mode_switched', {
                testId,
                fromMode: activeMode,
                toMode: mode,
                resumedExisting: Boolean(resumeAttemptId),
            });
        } else if (resumeAttemptId) {
            telemetry.emit('resume_quiz', {
                quizId: testId,
            });
        }
        onClose();
        navigate(ROUTES.TEST_SERIES.EXAM_RUNNER(testId), {
            state: resumeAttemptId
                ? {
                      returnTo,
                      resumeAttemptId,
                      attemptMode: mode,
                  }
                : {
                      returnTo,
                      startFresh: true,
                      attemptMode: mode,
                  },
        });
    };

    const handleViewResult = (attemptId: string) => {
        if (!testId || !attemptId) return;
        triggerHaptic('light');
        onClose();
        navigate(ROUTES.TEST_SERIES.RESULT(testId, attemptId), {
            state: { returnTo },
        });
    };

    return (
        <NativeDialog
            isOpen={isOpen}
            onClose={onClose}
            variant="bottom-sheet"
            dismissible
            ariaLabelledBy={`mode-chooser-title-${testId}`}
            dataTestId={`mode-chooser-dialog-${testId}`}
            panelClassName="p-5 sm:p-6 space-y-4 bg-white dark:bg-slate-900"
        >
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-violet-600 dark:text-violet-400">
                        <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Choose Mode</span>
                    </div>
                    <h2
                        id={`mode-chooser-title-${testId}`}
                        className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug line-clamp-2"
                    >
                        {testName}
                    </h2>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Mock Exam and Learning Mode save progress independently — switching never overwrites your other attempt.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={() => {
                        triggerHaptic('light');
                        onClose();
                    }}
                    aria-label="Close mode chooser"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center shrink-0 transition-all active:scale-95 touch-manipulation cursor-pointer"
                >
                    <X className="w-5 h-5" aria-hidden="true" />
                </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {allowMock && (
                    <div
                        data-testid="mode-chooser-mock-card"
                        className="rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 flex flex-col justify-between gap-3"
                    >
                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-950 dark:text-indigo-100">
                                    <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                                    Timed Mock Exam
                                </span>
                                {resolvedState.mockInProgressId ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                                        Mock Paused
                                    </span>
                                ) : resolvedState.mockCompletedId ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-200">
                                        Completed
                                    </span>
                                ) : activeMode === 'instant' ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-indigo-600 text-white">
                                        Switch Target
                                    </span>
                                ) : null}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                {resolvedState.mockInProgressId
                                    ? 'Resume right where you paused with your saved CBT timer.'
                                    : 'Real exam timer, negative marking & official Leaderboard rank.'}
                            </p>
                        </div>

                        <div className="space-y-2">
                            <button
                                type="button"
                                data-testid="mode-chooser-mock-cta"
                                onClick={() => handleLaunchMode('mock', resolvedState.mockInProgressId ?? null)}
                                className="w-full min-h-[44px] min-w-[44px] scroll-mb-28 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 touch-manipulation cursor-pointer"
                            >
                                <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>
                                    {resolvedState.mockInProgressId ? 'Resume Mock Exam' : 'Start Mock Exam'}
                                </span>
                            </button>

                            {resolvedState.mockCompletedId && !resolvedState.mockInProgressId && (
                                <button
                                    type="button"
                                    onClick={() => handleViewResult(resolvedState.mockCompletedId!)}
                                    className="w-full min-h-[44px] min-w-[44px] scroll-mb-28 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer"
                                >
                                    <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>View Mock Result</span>
                                </button>
                            )}
                        </div>
                    </div>
                )}

                {allowInstant && (
                    <div
                        data-testid="mode-chooser-instant-card"
                        className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 flex flex-col justify-between gap-3"
                    >
                        <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-950 dark:text-emerald-100">
                                    <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                    Learning Mode
                                </span>
                                {resolvedState.instantInProgressId ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                                        Learning Paused
                                    </span>
                                ) : resolvedState.instantCompletedId ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
                                        Practiced
                                    </span>
                                ) : activeMode === 'mock' ? (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-emerald-600 text-white">
                                        Switch Target
                                    </span>
                                ) : null}
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                {resolvedState.instantInProgressId
                                    ? `Continue your paused Learning Mode session (${formatLearningTimerBadge(learningTimerPolicy)}).`
                                    : formatLearningTimerHintText(learningTimerPolicy)}
                            </p>
                        </div>

                        <div className="space-y-2">
                            <button
                                type="button"
                                data-testid="mode-chooser-instant-cta"
                                onClick={() =>
                                    handleLaunchMode('instant', resolvedState.instantInProgressId ?? null)
                                }
                                className="w-full min-h-[44px] min-w-[44px] scroll-mb-28 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 touch-manipulation cursor-pointer"
                            >
                                <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>
                                    {resolvedState.instantInProgressId
                                        ? 'Resume Learning Mode'
                                        : 'Start Learning Mode'}
                                </span>
                            </button>

                            {resolvedState.instantCompletedId && !resolvedState.instantInProgressId && (
                                <button
                                    type="button"
                                    onClick={() => handleViewResult(resolvedState.instantCompletedId!)}
                                    className="w-full min-h-[44px] min-w-[44px] scroll-mb-28 px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700 text-emerald-700 dark:text-emerald-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer"
                                >
                                    <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span>View Learning Summary</span>
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </NativeDialog>
    );
};
