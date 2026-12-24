import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/features/auth';
import { hasAdminRole } from '@/utils/user';
import { usePaidScreenSecurity } from '@/lib/nativeScreenSecurity';
import { SynapticLoader } from '@/components/ui/SynapticLoader';
import { EmptyState } from '../components/EmptyState';
import {
    UnifiedSolutionViewerView,
    type SolutionFilterMode,
    type SolutionLanguageMode,
} from '../components/UnifiedSolutionViewerView';
import {
    MockQuestionPeerStat,
    PreparedMockCompletedAttemptDetail,
    fetchMockTestQuestionStats,
    fetchPreparedMockAttemptById,
    fetchPreparedMockTestQuestions,
    fetchTestDetails,
    getCachedMockTestQuestionStatsSnapshot,
    getCachedPreparedMockAttemptByIdSnapshot,
    getCachedPreparedTestQuestionsSnapshot,
    getCachedTestDetailsSnapshot,
    readPreparedMockAttemptByIdIndexedDBCache,
    readTestDetailsIndexedDBCache,
} from '../api/mockTestsApi';
import {
    resolveActiveTestPaperSlice,
    resolveEffectiveMeritTotalMarks,
} from '../utils/testBlueprint';
import type { Question } from '@/types/models';

const yieldToMainThread = async (): Promise<void> => {
    const navScheduler = (globalThis as any)?.scheduler;
    if (navScheduler && typeof navScheduler.yield === 'function') {
        await navScheduler.yield();
        return;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

export type { SolutionFilterMode };

export const PreparedMockSolutionPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { testId, attemptId } = useParams<{ testId: string; attemptId: string }>();
    const { user, profile, isAdmin } = useAuth();
    const userId = user?.id ?? '';
    const isAdminUser = hasAdminRole(isAdmin, profile);

    const routeState = (location.state ?? null) as {
        initialQuestionId?: string;
        initialFilter?: SolutionFilterMode;
        initialLanguage?: SolutionLanguageMode;
        returnTo?: string;
        resultReturnTo?: string;
    } | null;

    const [test, setTest] = useState<any>(() =>
        testId ? getCachedTestDetailsSnapshot(testId, Date.now(), { includeScheduled: isAdminUser }) : null
    );
    const isPaidSolutionProtected = Boolean(
        test &&
        !test?.is_free_demo &&
        (test?.series_is_premium || Number(test?.series_price_inr ?? 0) > 0 || test?.is_free === false)
    );
    usePaidScreenSecurity(isPaidSolutionProtected);
    const [attempt, setAttempt] = useState<PreparedMockCompletedAttemptDetail | null>(() =>
        attemptId ? getCachedPreparedMockAttemptByIdSnapshot(attemptId) : null
    );
    const [questions, setQuestions] = useState<Question[]>(() => {
        if (!testId || !attemptId) return [];
        const syncAttempt = getCachedPreparedMockAttemptByIdSnapshot(attemptId);
        if (!syncAttempt) return [];
        const syncTest = getCachedTestDetailsSnapshot(testId, Date.now(), {
            includeScheduled: isAdminUser,
        });
        return syncTest
            ? getCachedPreparedTestQuestionsSnapshot(testId, syncTest.question_ids) ?? []
            : [];
    });
    const [peerStatsByQId, setPeerStatsByQId] = useState<Record<string, MockQuestionPeerStat>>(
        () => (testId ? getCachedMockTestQuestionStatsSnapshot(testId) ?? {} : {})
    );

    const [loading, setLoading] = useState<boolean>(
        () => !test || !attempt || questions.length === 0
    );
    const [loadError, setLoadError] = useState<string | null>(null);

    const isMountedRef = useRef<boolean>(true);
    const seqRef = useRef<number>(0);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const loadSolutionData = useCallback(async () => {
        if (!testId || !attemptId) {
            setLoadError('Missing mock test or attempt identifier.');
            setLoading(false);
            return;
        }

        const seq = ++seqRef.current;
        setLoadError(null);

        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

        fetchMockTestQuestionStats(testId)
            .then((stats) => {
                if (isMountedRef.current && seqRef.current === seq && Object.keys(stats).length > 0) {
                    setPeerStatsByQId(stats);
                }
            })
            .catch(() => {});

        const hydrateAttempt = async () => {
            let localAttempt = getCachedPreparedMockAttemptByIdSnapshot(attemptId);
            if (localAttempt) setAttempt(localAttempt);
            else {
                localAttempt = await readPreparedMockAttemptByIdIndexedDBCache(attemptId);
                if (localAttempt && isMountedRef.current && seqRef.current === seq) {
                    setAttempt(localAttempt);
                }
            }
            if (!localAttempt || isOnline) {
                try {
                    const liveAttempt = await fetchPreparedMockAttemptById(testId, attemptId, userId);
                    if (isMountedRef.current && seqRef.current === seq) {
                        setAttempt(liveAttempt);
                    }
                    return { data: liveAttempt, error: null as any };
                } catch (err: any) {
                    return { data: localAttempt, error: localAttempt ? null : err };
                }
            }
            return { data: localAttempt, error: null as any };
        };

        const hydrateTest = async () => {
            let localTest = getCachedTestDetailsSnapshot(testId, Date.now(), {
                includeScheduled: isAdminUser,
            });
            if (localTest) setTest(localTest);
            else {
                localTest = await readTestDetailsIndexedDBCache(testId, Date.now(), {
                    includeScheduled: isAdminUser,
                });
                if (localTest && isMountedRef.current && seqRef.current === seq) {
                    setTest(localTest);
                }
            }
            if (!localTest || isOnline) {
                try {
                    const liveTest = await fetchTestDetails(testId, Date.now(), {
                        includeScheduled: isAdminUser,
                    });
                    if (isMountedRef.current && seqRef.current === seq) {
                        setTest(liveTest);
                    }
                    return { data: liveTest, error: null as any };
                } catch (err: any) {
                    return { data: localTest, error: localTest ? null : err };
                }
            }
            return { data: localTest, error: null as any };
        };

        const [attemptRes, testRes] = await Promise.all([hydrateAttempt(), hydrateTest()]);
        if (!isMountedRef.current || seqRef.current !== seq) return;

        const resolvedAttempt = attemptRes.data;
        const resolvedTest = testRes.data;

        if (!resolvedAttempt) {
            setLoadError(attemptRes.error?.message || 'Could not load attempt details.');
            setLoading(false);
            return;
        }
        if (!resolvedTest && testRes.error) {
            setLoadError(testRes.error?.message || 'Could not load mock test details.');
            setLoading(false);
            return;
        }

        if (resolvedTest && Array.isArray(resolvedTest.question_ids)) {
            const syncQuestions = getCachedPreparedTestQuestionsSnapshot(
                testId,
                resolvedTest.question_ids
            );
            if (syncQuestions && syncQuestions.length > 0) {
                setQuestions(syncQuestions);
            }
            try {
                const qList = await fetchPreparedMockTestQuestions(
                    testId,
                    resolvedTest.question_ids,
                    {
                        attemptId: resolvedAttempt.id,
                        attemptMode: resolvedAttempt.attempt_mode,
                        requireSolutions: true,
                        isAdmin: isAdminUser,
                    }
                );
                if (isMountedRef.current && seqRef.current === seq) {
                    setQuestions(qList);
                }
            } catch (err: any) {
                if (!syncQuestions && isMountedRef.current && seqRef.current === seq) {
                    setLoadError(err?.message || 'Could not load mock test questions.');
                }
            }
        }

        if (isMountedRef.current && seqRef.current === seq) {
            setLoading(false);
        }

        await yieldToMainThread();
    }, [attemptId, isAdminUser, testId, userId]);

    useEffect(() => {
        loadSolutionData();
    }, [loadSolutionData]);

    const handleBackToResultSolutions = useCallback(() => {
        const nextState = {
            initialTab: 'solutions' as const,
            ...(routeState?.resultReturnTo ? { returnTo: routeState.resultReturnTo } : {}),
        };
        if (
            routeState?.returnTo &&
            typeof routeState.returnTo === 'string' &&
            routeState.returnTo.startsWith('/') &&
            !routeState.returnTo.startsWith('//')
        ) {
            navigate(routeState.returnTo, { state: nextState });
            return;
        }
        if (testId && attemptId) {
            navigate(ROUTES.TEST_SERIES.RESULT(testId, attemptId), {
                state: nextState,
            });
            return;
        }
        navigate(ROUTES.TEST_SERIES.ROOT);
    }, [attemptId, navigate, routeState?.resultReturnTo, routeState?.returnTo, testId]);

    const userAnswers = useMemo(() => attempt?.answers ?? {}, [attempt?.answers]);
    const userTimes = useMemo(
        () => attempt?.time_spent_by_question ?? {},
        [attempt?.time_spent_by_question]
    );

    const activePaperSlice = useMemo(
        () =>
            test
                ? resolveActiveTestPaperSlice(
                      test,
                      questions,
                      attempt?.selected_language_track
                  )
                : null,
        [attempt?.selected_language_track, questions, test]
    );

    const activeQuestions = useMemo(
        () =>
            activePaperSlice && activePaperSlice.activeQuestions.length > 0
                ? activePaperSlice.activeQuestions
                : questions,
        [activePaperSlice, questions]
    );

    const handleQuestionUpdated = useCallback((updatedQuestion: Question) => {
        setQuestions((prev) =>
            prev.map((q) => (q.id === updatedQuestion.id ? { ...q, ...updatedQuestion } : q))
        );
    }, []);

    if (loading) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-white dark:bg-slate-950 p-6 gap-4">
                <SynapticLoader />
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
                    Loading detailed solution viewer...
                </p>
                <button
                    type="button"
                    onClick={handleBackToResultSolutions}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 active:scale-95 touch-manipulation cursor-pointer"
                >
                    Back
                </button>
            </div>
        );
    }

    if (loadError || !attempt || !test || questions.length === 0) {
        return (
            <div className="min-h-[100dvh] w-full bg-white dark:bg-slate-950 p-4 sm:p-8 flex items-center justify-center">
                <div className="max-w-md w-full">
                    <EmptyState
                        title="Solution Unavailable"
                        description={
                            loadError ||
                            'We could not locate this test attempt solution. Please return to the result hub or retry.'
                        }
                        icon={<AlertTriangle className="w-8 h-8 text-amber-500" aria-hidden="true" />}
                        actionLabel="Back to Result"
                        onAction={handleBackToResultSolutions}
                        secondaryActionLabel="Retry"
                        onSecondaryAction={loadSolutionData}
                    />
                </div>
            </div>
        );
    }

    return (
        <UnifiedSolutionViewerView
            sessionKey={attemptId || testId || 'prepared-mock-solution'}
            title={test.name || 'Detailed Solution'}
            questions={activeQuestions}
            userAnswers={userAnswers}
            timeSpentSecondsByQId={userTimes}
            totalMarks={
                resolveEffectiveMeritTotalMarks(test) ||
                Number(test.total_marks ?? activeQuestions.length)
            }
            negativeMarks={Number(test.negative_marks ?? 0)}
            passingMarks={Number(test.passing_marks ?? 0)}
            sections={activePaperSlice?.sections}
            paperLabelByQId={activePaperSlice?.paperLabelByQId}
            selectedLanguageTrack={
                attempt.selected_language_track ?? activePaperSlice?.selectedTrackId ?? null
            }
            test={test}
            peerStatsByQId={peerStatsByQId}
            showPeerStats={true}
            testId={testId ?? null}
            attemptId={attemptId ?? null}
            initialQuestionId={routeState?.initialQuestionId}
            initialFilter={routeState?.initialFilter}
            initialLanguage={routeState?.initialLanguage}
            onBack={handleBackToResultSolutions}
            onQuestionUpdated={handleQuestionUpdated}
        />
    );
};
