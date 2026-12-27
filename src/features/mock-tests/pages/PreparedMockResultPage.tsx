import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/features/auth';
import { hasAdminRole } from '@/utils/user';
import { triggerHaptic } from '@/lib/haptics';
import { syncService } from '@/lib/syncService';
import { usePaidScreenSecurity } from '@/lib/nativeScreenSecurity';
import { DB_TABLES } from '@/config/dbTables';
import { SynapticLoader } from '@/components/ui/SynapticLoader';
import { EmptyState } from '../components/EmptyState';
import {
    UnifiedResultHubView,
    type QuestionFilterMode,
    type ResultTabId,
} from '../components/UnifiedResultHubView';
import {
    MockQuestionPeerStat,
    PreparedMockCompletedAttemptDetail,
    type StudentAttemptMode,
    fetchMockTestQuestionStats,
    fetchPreparedMockAttemptById,
    fetchPreparedMockTestQuestions,
    fetchTestDetails,
    getCachedMockTestQuestionStatsSnapshot,
    getCachedPreparedMockAttemptByIdSnapshot,
    getCachedPreparedTestQuestionsSnapshot,
    getCachedTestDetailsSnapshot,
    getCachedUserTestAttemptsSnapshot,
    isMockSeriesPaid,
    normalizeMockTestAttemptMode,
    normalizeStudentAttemptMode,
    readLocalActiveAttemptsForTest,
    readPreparedMockAttemptByIdIndexedDBCache,
    readTestDetailsIndexedDBCache,
} from '../api/mockTestsApi';
import {
    resolveActiveTestPaperSlice,
    resolveEffectiveMeritTotalMarks,
} from '../utils/testBlueprint';
import type { Question } from '@/types/models';

export const PreparedMockResultPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { testId, attemptId } = useParams<{ testId: string; attemptId: string }>();
    const { user, profile, isAdmin } = useAuth();
    const userId = user?.id ?? '';
    const isAdminUser = hasAdminRole(isAdmin, profile);

    const [test, setTest] = useState<any>(() =>
        testId ? getCachedTestDetailsSnapshot(testId, Date.now(), { includeScheduled: isAdminUser }) : null
    );
    const activeSeries =
        test?.[DB_TABLES.MOCK.SERIES] ?? test?.mock_series ?? test?.test_series ?? null;
    const isPaidResultProtected = Boolean(
        test &&
            !test?.is_free_demo &&
            (activeSeries
                ? isMockSeriesPaid(activeSeries)
                : test?.series_is_premium !== undefined || test?.series_price_inr !== undefined
                  ? Boolean(test?.series_is_premium) || Number(test?.series_price_inr ?? 0) > 0
                  : test?.is_free === false)
    );
    usePaidScreenSecurity(isPaidResultProtected);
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

    const [loading, setLoading] = useState<boolean>(
        () => !test || !attempt || questions.length === 0
    );
    const [loadError, setLoadError] = useState<string | null>(null);
    const [peerStatsByQId, setPeerStatsByQId] = useState<Record<string, MockQuestionPeerStat>>(
        () => (testId ? getCachedMockTestQuestionStatsSnapshot(testId) ?? {} : {})
    );

    const requestedInitialTab = (location.state as { initialTab?: ResultTabId } | null)?.initialTab;

    const isMountedRef = useRef<boolean>(true);
    const seqRef = useRef<number>(0);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const loadResultData = useCallback(async () => {
        if (!testId || !attemptId) {
            setLoadError('Missing mock test or attempt identifier.');
            setLoading(false);
            return;
        }

        const seq = ++seqRef.current;
        setLoadError(null);

        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

        // Kick off peer stats in parallel as soon as testId is known (PERF-06)
        fetchMockTestQuestionStats(testId)
            .then((stats) => {
                if (isMountedRef.current && seqRef.current === seq && Object.keys(stats).length > 0) {
                    setPeerStatsByQId(stats);
                }
            })
            .catch(() => {});

        // Parallelize attempt + test hydration & live fetches (eliminates sequential waterfall)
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
            setLoadError(attemptRes.error?.message || 'Could not load your attempt details.');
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
                        requireSolutions: !resolvedAttempt.pending_server_score,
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
    }, [attemptId, isAdminUser, testId, userId]);

    useEffect(() => {
        loadResultData();
    }, [loadResultData]);

    const handleBack = useCallback(() => {
        triggerHaptic();
        const state = location.state as { returnTo?: unknown; from?: unknown } | null;
        const candidate = state?.returnTo ?? state?.from;
        if (typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//')) {
            navigate(candidate);
            return;
        }
        // UX-26: Match useHardwareBackButton fallback order (TEST -> SERIES -> ROOT)
        if (testId) {
            navigate(ROUTES.TEST_SERIES.TEST(testId));
            return;
        }
        const resolvedSeriesId = String(
            test?.series_id ?? test?.mock_series?.id ?? test?.test_series?.id ?? ''
        ).trim();
        if (resolvedSeriesId) {
            navigate(ROUTES.TEST_SERIES.SERIES(resolvedSeriesId));
            return;
        }
        navigate(ROUTES.TEST_SERIES.ROOT);
    }, [location.state, navigate, test, testId]);

    const handleSwitchMode = useCallback(
        (targetMode: StudentAttemptMode) => {
            triggerHaptic('medium');
            if (!testId) return;
            const state = location.state as { returnTo?: unknown; from?: unknown } | null;
            const candidate = state?.returnTo ?? state?.from;
            const resolvedSeriesId = String(
                test?.series_id ?? test?.mock_series?.id ?? test?.test_series?.id ?? ''
            ).trim();
            const returnTo =
                typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//')
                    ? candidate
                    : resolvedSeriesId
                      ? ROUTES.TEST_SERIES.SERIES(resolvedSeriesId)
                      : ROUTES.TEST_SERIES.TEST(testId);

            let pausedTargetId: string | null = null;
            if (userId) {
                const localTarget = readLocalActiveAttemptsForTest(testId, userId).find(
                    (a) => normalizeStudentAttemptMode(a.attemptMode) === targetMode
                );
                if (localTarget?.attemptId) {
                    pausedTargetId = localTarget.attemptId;
                } else {
                    const cachedTarget = (getCachedUserTestAttemptsSnapshot(testId, userId) ?? []).find(
                        (a) =>
                            a.status === 'in_progress' &&
                            normalizeStudentAttemptMode(a.attempt_mode) === targetMode
                    );
                    if (cachedTarget?.id) {
                        pausedTargetId = cachedTarget.id;
                    }
                }
            }

            navigate(ROUTES.TEST_SERIES.EXAM_RUNNER(testId), {
                state: pausedTargetId
                    ? {
                          returnTo,
                          resumeAttemptId: pausedTargetId,
                          attemptMode: targetMode,
                      }
                    : {
                          returnTo,
                          startFresh: true,
                          attemptMode: targetMode,
                      },
            });
        },
        [location.state, navigate, test, testId, userId]
    );

    const handleReattempt = useCallback(() => {
        triggerHaptic();
        if (!testId) return;
        const state = location.state as { returnTo?: unknown; from?: unknown } | null;
        const candidate = state?.returnTo ?? state?.from;
        const resolvedSeriesId = String(
            test?.series_id ?? test?.mock_series?.id ?? test?.test_series?.id ?? ''
        ).trim();
        const returnTo =
            typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//')
                ? candidate
                : resolvedSeriesId
                  ? ROUTES.TEST_SERIES.SERIES(resolvedSeriesId)
                  : ROUTES.TEST_SERIES.TEST(testId);
        const testPolicy = normalizeMockTestAttemptMode(test?.attempt_mode);
        const preferredRetakeMode =
            testPolicy === 'both'
                ? normalizeStudentAttemptMode(attempt?.attempt_mode)
                : testPolicy === 'instant_only'
                  ? 'instant'
                  : 'mock';
        navigate(ROUTES.TEST_SERIES.EXAM_RUNNER(testId), {
            state: {
                returnTo,
                startFresh: true,
                attemptMode: preferredRetakeMode,
            },
        });
    }, [attempt?.attempt_mode, location.state, navigate, test, testId]);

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

    const openDedicatedSolution = useCallback(
        (
            questionId?: string,
            overrideFilter?: QuestionFilterMode,
            overrideLanguage?: 'bilingual' | 'english' | 'hindi'
        ) => {
            if (!testId || !attemptId) return;
            triggerHaptic('light');
            const locState = location.state as { returnTo?: unknown; from?: unknown } | null;
            const preservedResultReturnTo =
                typeof (locState?.returnTo ?? locState?.from) === 'string'
                    ? String(locState?.returnTo ?? locState?.from)
                    : undefined;
            navigate(ROUTES.TEST_SERIES.SOLUTION(testId, attemptId), {
                state: {
                    initialQuestionId: questionId ?? activeQuestions[0]?.id,
                    initialFilter: overrideFilter ?? 'all',
                    ...(overrideLanguage ? { initialLanguage: overrideLanguage } : {}),
                    returnTo: ROUTES.TEST_SERIES.RESULT(testId, attemptId),
                    ...(preservedResultReturnTo
                        ? { resultReturnTo: preservedResultReturnTo }
                        : {}),
                },
            });
        },
        [activeQuestions, attemptId, location.state, navigate, testId]
    );

    const userAnswers = useMemo(() => attempt?.answers ?? {}, [attempt?.answers]);
    const userTimes = useMemo(
        () => attempt?.time_spent_by_question ?? {},
        [attempt?.time_spent_by_question]
    );

    const handleRetryOfflineSync = useCallback(async () => {
        triggerHaptic('light');
        await syncService.flushOfflineQueue().catch(() => {});
        await loadResultData();
    }, [loadResultData]);

    if (loading && (!attempt || !test || questions.length === 0)) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-950 gap-4">
                <SynapticLoader size="lg" />
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300 animate-pulse">
                    Calculating score &amp; preparing solution review...
                </p>
                <button
                    type="button"
                    onClick={handleBack}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 active:scale-95 touch-manipulation cursor-pointer"
                >
                    Back
                </button>
            </div>
        );
    }

    if (attempt?.pending_server_score) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 bg-slate-50 dark:bg-slate-950">
                <EmptyState
                    title="Submitted Offline — Pending Sync"
                    description="Your answers are safely saved on this device. Reconnect to the internet to calculate your official server-verified score and unlock full solutions."
                    actionLabel="Retry Sync"
                    onAction={handleRetryOfflineSync}
                    secondaryActionLabel="Return to Test Details"
                    onSecondaryAction={handleBack}
                />
            </div>
        );
    }

    if (loadError || !test || !attempt || questions.length === 0) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-4 bg-slate-50 dark:bg-slate-950">
                <EmptyState
                    title="Scorecard Unavailable"
                    description={loadError || 'Could not find attempt details for this mock test.'}
                    actionLabel="Return to Test Details"
                    onAction={handleBack}
                />
            </div>
        );
    }

    return (
        <UnifiedResultHubView
            title={test.name || 'Mock Test'}
            sectionLabel={test.series_name || 'All Questions'}
            completedAtIso={attempt.end_time || attempt.created_at}
            questions={activeQuestions}
            userAnswers={userAnswers}
            timeSpentSecondsByQId={userTimes}
            totalTimeSeconds={attempt.time_taken_seconds}
            totalMarks={
                resolveEffectiveMeritTotalMarks(test) ||
                Number(test.total_marks ?? activeQuestions.length)
            }
            negativeMarks={Number(test.negative_marks ?? 0)}
            passingMarks={Number(test.passing_marks ?? 0)}
            showLeaderboard={true}
            cutoffBadgeMode="exam"
            test={test}
            attemptId={attempt.id}
            attemptMode={attempt.attempt_mode}
            serverScore={attempt.status === 'completed' ? attempt.score : null}
            serverAccuracy={attempt.status === 'completed' ? attempt.accuracy : null}
            serverIsQualified={
                attempt.status === 'completed' && typeof attempt.is_qualified === 'boolean'
                    ? attempt.is_qualified
                    : null
            }
            sections={activePaperSlice?.sections}
            paperLabelByQId={activePaperSlice?.paperLabelByQId}
            selectedLanguageTrack={
                attempt.selected_language_track ?? activePaperSlice?.selectedTrackId ?? null
            }
            peerStatsByQId={peerStatsByQId}
            initialTab={requestedInitialTab}
            backAriaLabel="Back to test details"
            onBack={handleBack}
            onReattempt={handleReattempt}
            onSwitchMode={handleSwitchMode}
            onOpenSolution={openDedicatedSolution}
        />
    );
};
