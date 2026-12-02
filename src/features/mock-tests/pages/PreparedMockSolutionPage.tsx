import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
    AlertTriangle,
    ArrowLeft,
    Bookmark,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    EyeOff,
    Grid,
    HelpCircle,
    Languages,
    RotateCcw,
    Sparkles,
    ThumbsDown,
    ThumbsUp,
    Users,
    X,
    XCircle,
    ZoomIn,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/features/auth';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { useNotification } from '@/hooks/useNotification';
import { useBookmarkStore } from '@/features/quiz/stores/useBookmarkStore';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import { syncService } from '@/lib/syncService';
import { triggerHaptic } from '@/lib/haptics';
import { telemetry } from '@/lib/telemetry/telemetryService';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { QuizExplanation } from '@/features/quiz/components/QuizExplanation';
import { AiExplanationButton } from '@/features/quiz/components/AiExplanationButton';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { KeyboardAwareBottomBar } from '@/components/ui/KeyboardAwareBottomBar';
import { SynapticLoader } from '@/components/ui/SynapticLoader';
import { EmptyState } from '../components/EmptyState';
import { PaceSmileyBadge } from '../components/PaceSmileyBadge';
import { QuestionReportDialog } from '../components/QuestionReportDialog';
import {
    MockQuestionPeerStat,
    PreparedMockCompletedAttemptDetail,
    computePreparedMockScore,
    fetchMockTestQuestionStats,
    fetchPreparedMockAttemptById,
    fetchPreparedMockTestQuestions,
    fetchQuestionSolutionFeedback,
    fetchTestDetails,
    getCachedMockTestQuestionStatsSnapshot,
    getCachedPreparedMockAttemptByIdSnapshot,
    getCachedPreparedTestQuestionsSnapshot,
    getCachedQuestionSolutionFeedbackSnapshot,
    getCachedTestDetailsSnapshot,
    isQuestionOvertime,
    readPreparedMockAttemptByIdIndexedDBCache,
    readTestDetailsIndexedDBCache,
    upsertQuestionSolutionFeedback,
} from '../api/mockTestsApi';
import type { Question } from '@/types/models';

export type SolutionFilterMode =
    | 'all'
    | 'incorrect'
    | 'overtime'
    | 'unanswered'
    | 'saved'
    | 'correct';

type LanguageMode = 'bilingual' | 'english' | 'hindi';

const formatClockDuration = (seconds: number | null | undefined): string => {
    if (seconds == null || !Number.isFinite(Number(seconds)) || Number(seconds) < 0) {
        return '--:--';
    }
    const whole = Math.round(Number(seconds));
    const hrs = Math.floor(whole / 3600);
    const mins = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`;
    return `${pad(mins)}:${pad(secs)}`;
};

const yieldToMainThread = async (): Promise<void> => {
    const navScheduler = (globalThis as any)?.scheduler;
    if (navScheduler && typeof navScheduler.yield === 'function') {
        await navScheduler.yield();
        return;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

export const PreparedMockSolutionPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { testId, attemptId } = useParams<{ testId: string; attemptId: string }>();
    const { user } = useAuth();
    const userId = user?.id ?? '';

    const setHideGlobalFooter = useLayoutStore((s) => s.setHideGlobalFooter);
    const { showToast } = useNotification();
    const bookmarks = useBookmarkStore((s) => s.bookmarks);
    const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark);
    const loadBookmarks = useBookmarkStore((s) => s.loadBookmarks);

    const routeState = (location.state ?? null) as {
        initialQuestionId?: string;
        initialFilter?: SolutionFilterMode;
        initialLanguage?: LanguageMode;
        returnTo?: string;
        resultReturnTo?: string;
    } | null;

    useEffect(() => {
        setHideGlobalFooter(true);
        return () => setHideGlobalFooter(false);
    }, [setHideGlobalFooter]);

    // Hydrate saved bookmarks from IndexedDB + remote
    useEffect(() => {
        let cancelled = false;
        const hydrateBookmarks = async () => {
            const idSet = new Set<string>();
            try {
                const localBookmarks = (await db.getAllBookmarks?.()) ?? [];
                for (const b of localBookmarks) {
                    if (b?.id) idSet.add(b.id);
                    if (b?.v1_id) idSet.add(b.v1_id);
                }
            } catch {
                // Ignore IDB unavailability
            }

            if (
                userId &&
                (typeof navigator === 'undefined' || navigator.onLine !== false) &&
                typeof (supabase as { from?: unknown })?.from === 'function'
            ) {
                try {
                    const { data: remoteRows } = await supabase
                        .from('user_bookmarks')
                        .select('question_id')
                        .eq('user_id', userId);
                    if (Array.isArray(remoteRows)) {
                        for (const row of remoteRows) {
                            if (row?.question_id) idSet.add(String(row.question_id));
                        }
                    }
                } catch {
                    // Offline or mocked environment
                }
            }

            if (!cancelled && idSet.size > 0) {
                const merged = new Set<string>([...useBookmarkStore.getState().bookmarks, ...idSet]);
                loadBookmarks(Array.from(merged));
            }
        };

        hydrateBookmarks();
        return () => {
            cancelled = true;
        };
    }, [loadBookmarks, userId]);

    // Synchronous 0ms caches
    const [test, setTest] = useState<any>(() =>
        testId ? getCachedTestDetailsSnapshot(testId) : null
    );
    const [attempt, setAttempt] = useState<PreparedMockCompletedAttemptDetail | null>(() =>
        attemptId ? getCachedPreparedMockAttemptByIdSnapshot(attemptId) : null
    );
    const [questions, setQuestions] = useState<Question[]>(() => {
        if (!testId) return [];
        const syncTest = getCachedTestDetailsSnapshot(testId);
        return syncTest
            ? getCachedPreparedTestQuestionsSnapshot(testId, syncTest.question_ids) ?? []
            : [];
    });
    const [peerStatsByQId, setPeerStatsByQId] = useState<Record<string, MockQuestionPeerStat>>(
        () => (testId ? getCachedMockTestQuestionStatsSnapshot(testId) ?? {} : {})
    );
    const [feedbackByQId, setFeedbackByQId] = useState<Record<string, boolean>>(() =>
        userId ? getCachedQuestionSolutionFeedbackSnapshot(userId) : {}
    );

    const [loading, setLoading] = useState<boolean>(
        () => !test || !attempt || questions.length === 0
    );
    const [loadError, setLoadError] = useState<string | null>(null);

    // Interactive Solution Viewer Controls
    const [filterMode, setFilterMode] = useState<SolutionFilterMode>(
        routeState?.initialFilter ?? 'all'
    );
    const [languageMode, setLanguageMode] = useState<LanguageMode>(
        routeState?.initialLanguage ?? 'bilingual'
    );
    const [activeQuestionId, setActiveQuestionId] = useState<string | null>(
        routeState?.initialQuestionId ?? null
    );
    const [isPaletteOpen, setIsPaletteOpen] = useState<boolean>(false);
    const [isReportOpen, setIsReportOpen] = useState<boolean>(false);
    const [reportedQuestionIds, setReportedQuestionIds] = useState<Record<string, boolean>>({});
    const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

    // Session-only Temporary Reattempt Mode (NEVER written to DB/localStorage)
    const [isReattemptMode, setIsReattemptMode] = useState<boolean>(false);
    const [tempReattemptAnswers, setTempReattemptAnswers] = useState<Record<string, string>>({});
    const [eliminatedByQuestion, setEliminatedByQuestion] = useState<Record<string, string[]>>({});
    const [submittingVoteForQ, setSubmittingVoteForQ] = useState<string | null>(null);

    const isMountedRef = useRef<boolean>(true);
    const seqRef = useRef<number>(0);
    const contentAreaRef = useRef<HTMLDivElement>(null);
    const numberPillRefs = useRef<Record<string, HTMLButtonElement | null>>({});

    // 2D axis-locked mobile swipe ref
    const touchRef = useRef<{
        startX: number;
        startY: number;
        locked: 'x' | 'y' | null;
        ignore: boolean;
    } | null>(null);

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

        let resolvedAttempt = getCachedPreparedMockAttemptByIdSnapshot(attemptId);
        if (resolvedAttempt) setAttempt(resolvedAttempt);
        else {
            resolvedAttempt = await readPreparedMockAttemptByIdIndexedDBCache(attemptId);
            if (resolvedAttempt && isMountedRef.current && seqRef.current === seq) {
                setAttempt(resolvedAttempt);
            }
        }

        try {
            if (!resolvedAttempt || (typeof navigator !== 'undefined' && navigator.onLine !== false)) {
                const liveAttempt = await fetchPreparedMockAttemptById(testId, attemptId, userId);
                if (isMountedRef.current && seqRef.current === seq) {
                    resolvedAttempt = liveAttempt;
                    setAttempt(liveAttempt);
                }
            }
        } catch (err: any) {
            if (!resolvedAttempt && isMountedRef.current && seqRef.current === seq) {
                setLoadError(err?.message || 'Could not load attempt details.');
                setLoading(false);
                return;
            }
        }

        let resolvedTest = getCachedTestDetailsSnapshot(testId);
        if (resolvedTest) setTest(resolvedTest);
        else {
            resolvedTest = await readTestDetailsIndexedDBCache(testId);
            if (resolvedTest && isMountedRef.current && seqRef.current === seq) {
                setTest(resolvedTest);
            }
        }

        try {
            if (!resolvedTest || (typeof navigator !== 'undefined' && navigator.onLine !== false)) {
                const liveTest = await fetchTestDetails(testId);
                if (isMountedRef.current && seqRef.current === seq) {
                    resolvedTest = liveTest;
                    setTest(liveTest);
                }
            }
        } catch (err: any) {
            if (!resolvedTest && isMountedRef.current && seqRef.current === seq) {
                setLoadError(err?.message || 'Could not load mock test details.');
                setLoading(false);
                return;
            }
        }

        let hydratedQuestions: Question[] = [];
        if (resolvedTest && Array.isArray(resolvedTest.question_ids)) {
            const syncQuestions = getCachedPreparedTestQuestionsSnapshot(
                testId,
                resolvedTest.question_ids
            );
            if (syncQuestions && syncQuestions.length > 0) {
                hydratedQuestions = syncQuestions;
                setQuestions(syncQuestions);
            }
            try {
                const qList = await fetchPreparedMockTestQuestions(
                    testId,
                    resolvedTest.question_ids
                );
                if (isMountedRef.current && seqRef.current === seq) {
                    hydratedQuestions = qList;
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

        // Cooperative yield before hydrating secondary peer stats & feedback
        await yieldToMainThread();
        if (!isMountedRef.current || seqRef.current !== seq) return;

        fetchMockTestQuestionStats(testId)
            .then((stats) => {
                if (isMountedRef.current && seqRef.current === seq && Object.keys(stats).length > 0) {
                    setPeerStatsByQId(stats);
                }
            })
            .catch(() => {});

        if (userId && hydratedQuestions.length > 0) {
            fetchQuestionSolutionFeedback(
                userId,
                hydratedQuestions.map((q) => q.id)
            )
                .then((fb) => {
                    if (isMountedRef.current && seqRef.current === seq) {
                        setFeedbackByQId((prev) => ({ ...prev, ...fb }));
                    }
                })
                .catch(() => {});
        }
    }, [attemptId, testId, userId]);

    useEffect(() => {
        loadSolutionData();
    }, [loadSolutionData]);

    const userAnswers = useMemo(() => attempt?.answers ?? {}, [attempt?.answers]);
    const userTimes = useMemo(
        () => attempt?.time_spent_by_question ?? {},
        [attempt?.time_spent_by_question]
    );

    const savedIdSet = useMemo(() => new Set(bookmarks), [bookmarks]);
    const isQuestionSaved = useCallback(
        (q: Question | undefined | null): boolean =>
            Boolean(q && (savedIdSet.has(q.id) || (q.v1_id && savedIdSet.has(q.v1_id)))),
        [savedIdSet]
    );

    const scoreSummary = useMemo(() => {
        if (!test || questions.length === 0) return null;
        return computePreparedMockScore({
            questions,
            answers: userAnswers,
            totalMarks: Number(test.total_marks ?? questions.length),
            negativeMarks: Number(test.negative_marks ?? 0),
            passingMarks: Number(test.passing_marks ?? 0),
        });
    }, [questions, test, userAnswers]);

    const globalIndexById = useMemo(() => {
        const map = new Map<string, number>();
        questions.forEach((q, idx) => map.set(q.id, idx));
        return map;
    }, [questions]);

    const filterCounts = useMemo(() => {
        let correct = 0;
        let incorrect = 0;
        let overtime = 0;
        let unanswered = 0;
        let saved = 0;
        for (const q of questions) {
            if (isQuestionSaved(q)) saved += 1;
            const ans = userAnswers[q.id];
            const hasAnswered = Boolean(ans && String(ans).trim() !== '');
            if (!hasAnswered) {
                unanswered += 1;
            } else if (
                String(ans).trim().toLowerCase() === String(q.correct ?? '').trim().toLowerCase()
            ) {
                correct += 1;
            } else {
                incorrect += 1;
            }
            const userSecs = userTimes[q.id];
            const avgSecs = peerStatsByQId[q.id]?.avg_time_seconds;
            if (isQuestionOvertime(userSecs, avgSecs)) {
                overtime += 1;
            }
        }
        return {
            all: questions.length,
            correct,
            incorrect,
            overtime,
            unanswered,
            saved,
        };
    }, [isQuestionSaved, peerStatsByQId, questions, userAnswers, userTimes]);

    const filteredQuestions = useMemo(() => {
        if (filterMode === 'all') return questions;
        return questions.filter((q) => {
            if (filterMode === 'saved') return isQuestionSaved(q);
            if (filterMode === 'overtime') {
                return isQuestionOvertime(userTimes[q.id], peerStatsByQId[q.id]?.avg_time_seconds);
            }
            const ans = userAnswers[q.id];
            const hasAnswered = Boolean(ans && String(ans).trim() !== '');
            const isCorrect =
                hasAnswered &&
                String(ans).trim().toLowerCase() === String(q.correct ?? '').trim().toLowerCase();

            if (filterMode === 'correct') return isCorrect;
            if (filterMode === 'incorrect') return hasAnswered && !isCorrect;
            if (filterMode === 'unanswered') return !hasAnswered;
            return true;
        });
    }, [filterMode, isQuestionSaved, peerStatsByQId, questions, userAnswers, userTimes]);

    const activeFilteredIndex = useMemo(() => {
        if (filteredQuestions.length === 0) return -1;
        if (activeQuestionId) {
            const idx = filteredQuestions.findIndex((q) => q.id === activeQuestionId);
            if (idx >= 0) return idx;
        }
        return 0;
    }, [activeQuestionId, filteredQuestions]);

    const activeQuestion =
        activeFilteredIndex >= 0 ? filteredQuestions[activeFilteredIndex] : undefined;

    // Ensure activeQuestionId snaps to valid question inside active filter
    useEffect(() => {
        if (filteredQuestions.length === 0) return;
        if (!activeQuestionId || !filteredQuestions.some((q) => q.id === activeQuestionId)) {
            setActiveQuestionId(filteredQuestions[0].id);
        }
    }, [activeQuestionId, filteredQuestions]);

    // Auto-center active number pill in horizontal scrollable bar
    useEffect(() => {
        if (!activeQuestion?.id) return;
        const btn = numberPillRefs.current[activeQuestion.id];
        if (btn && typeof btn.scrollIntoView === 'function') {
            try {
                btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            } catch {
                // Ignore JSDOM / older WebView scroll options
            }
        }
    }, [activeQuestion?.id, filterMode]);

    // Tag horizontally scrollable KaTeX blocks so 2D swipe yields cleanly
    useEffect(() => {
        if (!contentAreaRef.current) return;
        const nodes = contentAreaRef.current.querySelectorAll('.katex-display, table');
        nodes.forEach((node) => {
            node.setAttribute('data-h-rail', 'true');
            node.classList.add('touch-pan-x');
        });
    }, [activeQuestion?.id, languageMode, isReattemptMode, tempReattemptAnswers]);

    // Prefetch adjacent question/explanation images for snappy swipe transitions
    useEffect(() => {
        if (activeFilteredIndex < 0 || typeof Image === 'undefined') return;
        const nextQ = filteredQuestions[activeFilteredIndex + 1];
        if (!nextQ) return;
        const timer = setTimeout(() => {
            if (nextQ.question_image_url) {
                const img = new Image();
                img.src = nextQ.question_image_url;
            }
            if (nextQ.explanation_image_url) {
                const expImg = new Image();
                expImg.src = nextQ.explanation_image_url;
            }
        }, 120);
        return () => clearTimeout(timer);
    }, [activeFilteredIndex, filteredQuestions]);

    const handleBackToResultSolutions = useCallback(() => {
        triggerHaptic('light');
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

    const handleSelectQuestion = useCallback((qId: string) => {
        triggerHaptic('light');
        setActiveQuestionId(qId);
    }, []);

    const handleGoPrev = useCallback(() => {
        if (activeFilteredIndex <= 0) return;
        triggerHaptic('light');
        setActiveQuestionId(filteredQuestions[activeFilteredIndex - 1].id);
    }, [activeFilteredIndex, filteredQuestions]);

    const handleGoNext = useCallback(() => {
        if (activeFilteredIndex < 0 || activeFilteredIndex >= filteredQuestions.length - 1) return;
        triggerHaptic('light');
        setActiveQuestionId(filteredQuestions[activeFilteredIndex + 1].id);
    }, [activeFilteredIndex, filteredQuestions]);

    const handleToggleSaveQuestion = useCallback(
        (q: Question) => {
            const wasSaved = isQuestionSaved(q);
            triggerHaptic('light');
            toggleBookmark(q);
            if (
                wasSaved &&
                userId &&
                (typeof navigator === 'undefined' || navigator.onLine !== false) &&
                typeof syncService?.removeBookmark === 'function'
            ) {
                syncService.removeBookmark(userId, q.id, q.v1_id).catch(() => {});
            }
            showToast({
                title: wasSaved ? 'Removed from Saved' : 'Question Saved',
                message: wasSaved
                    ? 'Removed from your Saved Questions list.'
                    : 'Added to Saved Questions for quick revision.',
                variant: 'success',
                duration: 2000,
            });
        },
        [isQuestionSaved, showToast, toggleBookmark, userId]
    );

    const handleCycleLanguage = useCallback(() => {
        triggerHaptic('light');
        setLanguageMode((prev) =>
            prev === 'bilingual' ? 'english' : prev === 'english' ? 'hindi' : 'bilingual'
        );
    }, []);

    const handleToggleReattemptMode = useCallback(() => {
        triggerHaptic('medium');
        setIsReattemptMode((prev) => {
            const next = !prev;
            if (!next) {
                // Turning OFF clears temporary session state and restores full solution immediately
                setTempReattemptAnswers({});
                setEliminatedByQuestion({});
            }
            telemetry.emit('solution_reattempt_toggled', {
                enabled: next,
                testId: testId ?? null,
            });
            return next;
        });
    }, [testId]);

    const handleSelectTempOption = useCallback((questionId: string, optionText: string) => {
        triggerHaptic('light');
        setTempReattemptAnswers((prev) => ({
            ...prev,
            [questionId]: optionText,
        }));
    }, []);

    const handleToggleEliminateOption = useCallback((questionId: string, optionText: string) => {
        triggerHaptic('light');
        setEliminatedByQuestion((prev) => {
            const current = prev[questionId] ?? [];
            const exists = current.includes(optionText);
            return {
                ...prev,
                [questionId]: exists
                    ? current.filter((item) => item !== optionText)
                    : [...current, optionText],
            };
        });
    }, []);

    const handleSolutionHelpfulVote = useCallback(
        async (questionId: string, isHelpful: boolean) => {
            if (!userId || submittingVoteForQ === questionId) return;
            triggerHaptic('light');
            setSubmittingVoteForQ(questionId);
            setFeedbackByQId((prev) => ({ ...prev, [questionId]: isHelpful }));

            try {
                const { feedbackMap } = await upsertQuestionSolutionFeedback({
                    userId,
                    questionId,
                    isHelpful,
                });
                if (isMountedRef.current) {
                    setFeedbackByQId(feedbackMap);
                }
                showToast({
                    variant: 'success',
                    title: 'Feedback Saved',
                    message: isHelpful
                        ? 'Glad this explanation helped!'
                        : 'Thanks! We will improve this explanation.',
                    duration: 2000,
                });
            } catch (err: any) {
                showToast({
                    variant: 'error',
                    title: 'Could Not Save Vote',
                    message: err?.message || 'Please check your connection and try again.',
                });
            } finally {
                if (isMountedRef.current) {
                    setSubmittingVoteForQ(null);
                }
            }
        },
        [showToast, submittingVoteForQ, userId]
    );

    // 2D axis-locked mobile swipe handlers
    const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
        if (e.touches.length !== 1) return;
        const target = e.target as HTMLElement | null;
        const shouldIgnore = Boolean(
            target?.closest('[data-h-rail="true"], .katex-display, pre, table, button, a, input, textarea')
        );
        touchRef.current = {
            startX: e.touches[0].clientX,
            startY: e.touches[0].clientY,
            locked: null,
            ignore: shouldIgnore,
        };
    };

    const handleTouchMove = (e: React.TouchEvent<HTMLElement>) => {
        const st = touchRef.current;
        if (!st || st.ignore || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - st.startX;
        const dy = e.touches[0].clientY - st.startY;
        if (!st.locked && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
            st.locked = Math.abs(dy) > Math.abs(dx) ? 'y' : 'x';
        }
    };

    const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
        const st = touchRef.current;
        touchRef.current = null;
        if (!st || st.ignore || st.locked === 'y' || e.changedTouches.length === 0) return;
        const dx = e.changedTouches[0].clientX - st.startX;
        const dy = e.changedTouches[0].clientY - st.startY;
        if (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            if (dx < 0) {
                handleGoNext();
            } else {
                handleGoPrev();
            }
        }
    };

    if (loading) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
                <SynapticLoader />
                <p className="mt-4 text-sm font-semibold text-slate-600 dark:text-slate-400">
                    Loading detailed solution viewer...
                </p>
            </div>
        );
    }

    if (loadError || !attempt || !test || questions.length === 0) {
        return (
            <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 p-4 sm:p-8 flex items-center justify-center">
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

    const marksPerQ = scoreSummary?.marksPerQuestion ?? 1;
    const negMarks = scoreSummary?.negativeMarks ?? 0;

    const getNumberPillClasses = (q: Question, isCurrent: boolean): string => {
        let colorClasses =
            'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700';

        if (isReattemptMode) {
            const tempAns = tempReattemptAnswers[q.id];
            if (tempAns) {
                const isTempCorrect =
                    String(tempAns).trim().toLowerCase() ===
                    String(q.correct ?? '').trim().toLowerCase();
                colorClasses = isTempCorrect
                    ? 'bg-emerald-500 text-white border-emerald-600'
                    : 'bg-rose-500 text-white border-rose-600';
            }
        } else {
            const ans = userAnswers[q.id];
            const hasAns = Boolean(ans && String(ans).trim() !== '');
            if (hasAns) {
                const isCorrect =
                    String(ans).trim().toLowerCase() ===
                    String(q.correct ?? '').trim().toLowerCase();
                colorClasses = isCorrect
                    ? 'bg-emerald-500 text-white border-emerald-600'
                    : 'bg-rose-500 text-white border-rose-600';
            }
        }

        const activeRing = isCurrent
            ? 'ring-2 ring-indigo-600 ring-offset-2 dark:ring-offset-slate-900 scale-105 shadow-md'
            : 'opacity-90 hover:opacity-100';

        return `${colorClasses} ${activeRing}`;
    };

    const langShortLabel =
        languageMode === 'bilingual' ? 'BI' : languageMode === 'english' ? 'EN' : 'HI';

    const activeGlobalIndex = activeQuestion
        ? (globalIndexById.get(activeQuestion.id) ?? activeFilteredIndex)
        : 0;
    const activeGlobalNumber = activeGlobalIndex + 1;

    const activeTempAns = activeQuestion ? tempReattemptAnswers[activeQuestion.id] : undefined;
    const activeRealAns = activeQuestion ? userAnswers[activeQuestion.id] : undefined;
    const showRealSolutionAndAttempt =
        !isReattemptMode || Boolean(activeTempAns && activeTempAns.trim() !== '');

    const activeSaved = isQuestionSaved(activeQuestion);
    const activeReported = Boolean(activeQuestion && reportedQuestionIds[activeQuestion.id]);
    const activePeerStat = activeQuestion ? peerStatsByQId[activeQuestion.id] : undefined;
    const activeUserTime = activeQuestion ? userTimes[activeQuestion.id] : undefined;
    const activeOvertime = isQuestionOvertime(activeUserTime, activePeerStat?.avg_time_seconds);
    const activeHasValidTime =
        activeUserTime !== null &&
        activeUserTime !== undefined &&
        Number.isFinite(Number(activeUserTime)) &&
        Number(activeUserTime) > 0 &&
        Boolean(activeRealAns && String(activeRealAns).trim() !== '');

    const activePaceStatus: 'fast' | 'slow' | 'neutral' = activeHasValidTime
        ? activeOvertime
            ? 'slow'
            : 'fast'
        : 'neutral';

    const activeHelpfulVote =
        activeQuestion && typeof feedbackByQId[activeQuestion.id] === 'boolean'
            ? feedbackByQId[activeQuestion.id]
            : null;

    return (
        <div
            data-testid="dedicated-solution-page"
            className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 flex flex-col overflow-x-clip pb-28 transition-colors duration-300"
        >
            {/* Sticky Edge-to-Edge Android-Native Header + Filters + Scrollable Q# Bar */}
            <header className="sticky top-0 z-30 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-2xs pt-[env(safe-area-inset-top)]">
                {/* Top App Bar */}
                <div className="max-w-4xl mx-auto px-2 sm:px-4 h-14 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                            type="button"
                            onClick={handleBackToResultSolutions}
                            aria-label="Back to solutions list"
                            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer shrink-0"
                        >
                            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                        </button>
                        <div className="min-w-0">
                            <h1 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate leading-tight">
                                {test.name || 'Detailed Solution'}
                            </h1>
                            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                                {filteredQuestions.length > 0
                                    ? `Q${activeGlobalNumber} (${activeFilteredIndex + 1} of ${filteredQuestions.length})`
                                    : 'No matches'}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                        <button
                            type="button"
                            onClick={handleCycleLanguage}
                            aria-label={`Switch solution language (current: ${languageMode})`}
                            title={`Language: ${languageMode}`}
                            data-testid="solution-language-toggle"
                            className="min-h-[44px] px-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-black inline-flex items-center gap-1 active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <Languages className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                            <span>{langShortLabel}</span>
                        </button>

                        {activeQuestion && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => handleToggleSaveQuestion(activeQuestion)}
                                    aria-pressed={activeSaved}
                                    aria-label={activeSaved ? 'Remove bookmark' : 'Bookmark question'}
                                    data-testid="solution-bookmark-toggle"
                                    className={`min-h-[44px] min-w-[44px] rounded-xl border inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer transition-colors ${
                                        activeSaved
                                            ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-300'
                                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                    }`}
                                >
                                    <Bookmark
                                        className={`w-4 h-4 ${activeSaved ? 'fill-amber-500 text-amber-500' : ''}`}
                                        aria-hidden="true"
                                    />
                                </button>

                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setIsReportOpen(true);
                                    }}
                                    aria-label="Report question issue"
                                    title="Report an issue with this question"
                                    data-testid="solution-report-btn"
                                    className={`relative min-h-[44px] min-w-[44px] rounded-xl border inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer transition-colors ${
                                        activeReported
                                            ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-300'
                                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-amber-600'
                                    }`}
                                >
                                    <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                                    {activeReported && (
                                        <span
                                            aria-hidden="true"
                                            className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500"
                                        />
                                    )}
                                </button>
                            </>
                        )}

                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setIsPaletteOpen(true);
                            }}
                            aria-label="Open question palette"
                            data-testid="solution-palette-open-btn"
                            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <Grid className="w-4 h-4" aria-hidden="true" />
                        </button>
                    </div>
                </div>

                {/* Horizontal Filter Chips */}
                <div
                    data-h-rail="true"
                    className="max-w-4xl mx-auto px-3 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-pan-x overscroll-x-contain"
                >
                    {(
                        [
                            { id: 'all', label: `All (${filterCounts.all})` },
                            { id: 'incorrect', label: `Incorrect (${filterCounts.incorrect})` },
                            { id: 'overtime', label: `Overtime (${filterCounts.overtime})` },
                            { id: 'unanswered', label: `Unattempted (${filterCounts.unanswered})` },
                            { id: 'saved', label: `Saved (${filterCounts.saved})` },
                            { id: 'correct', label: `Correct (${filterCounts.correct})` },
                        ] as const
                    ).map((chip) => (
                        <button
                            key={chip.id}
                            type="button"
                            aria-pressed={filterMode === chip.id}
                            data-testid={`solution-filter-${chip.id}`}
                            onClick={() => {
                                triggerHaptic('light');
                                setFilterMode(chip.id);
                            }}
                            className={`min-h-[40px] px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                filterMode === chip.id
                                    ? 'bg-indigo-600 text-white shadow-xs'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                        >
                            {chip.label}
                        </button>
                    ))}
                </div>

                {/* Left-to-Right Scrollable Color-Coded Number Strip (Green / Red / Gray) */}
                {filteredQuestions.length > 0 && (
                    <div
                        data-h-rail="true"
                        data-testid="solution-number-strip"
                        role="navigation"
                        aria-label="Question numbers"
                        className="max-w-4xl mx-auto px-3 py-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-2 overflow-x-auto no-scrollbar touch-pan-x overscroll-x-contain"
                    >
                        {filteredQuestions.map((q) => {
                            const gNum = (globalIndexById.get(q.id) ?? 0) + 1;
                            const isCurrent = activeQuestion?.id === q.id;
                            return (
                                <button
                                    key={q.id}
                                    ref={(el) => {
                                        numberPillRefs.current[q.id] = el;
                                    }}
                                    type="button"
                                    data-testid={`solution-num-pill-${gNum}`}
                                    aria-current={isCurrent ? 'step' : undefined}
                                    aria-label={`Question ${gNum}`}
                                    onClick={() => handleSelectQuestion(q.id)}
                                    className={`min-w-[44px] h-[44px] px-2 rounded-full border text-xs font-black inline-flex items-center justify-center shrink-0 transition-all active:scale-95 touch-manipulation cursor-pointer tabular-nums ${getNumberPillClasses(
                                        q,
                                        isCurrent
                                    )}`}
                                >
                                    {gNum}
                                </button>
                            );
                        })}
                    </div>
                )}
            </header>

            {/* Main Edge-to-Edge Swipeable Content Area */}
            <main
                ref={contentAreaRef}
                data-testid="solution-swipe-viewport"
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                className="flex-1 w-full max-w-4xl mx-auto px-3 sm:px-6 pt-4"
            >
                {activeQuestion ? (
                    <article
                        key={activeQuestion.id}
                        className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5"
                    >
                        {/* Top Metadata & Peer Analytics Strip */}
                        <div className="space-y-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-black bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-800/50">
                                        Question {activeGlobalNumber}
                                    </span>
                                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                        {activeQuestion.subject ||
                                            activeQuestion.classification?.subject ||
                                            'General'}
                                    </span>
                                </div>

                                {!isReattemptMode ? (
                                    (() => {
                                        const isAnswered = Boolean(
                                            activeRealAns && String(activeRealAns).trim() !== ''
                                        );
                                        const isCorrect =
                                            isAnswered &&
                                            String(activeRealAns).trim().toLowerCase() ===
                                                String(activeQuestion.correct ?? '')
                                                    .trim()
                                                    .toLowerCase();

                                        if (isCorrect) {
                                            return (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                                    <span>Correct (+{marksPerQ.toFixed(2)})</span>
                                                </span>
                                            );
                                        }
                                        if (isAnswered) {
                                            return (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                                    <span>Incorrect (-{negMarks.toFixed(2)})</span>
                                                </span>
                                            );
                                        }
                                        return (
                                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-extrabold bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                                                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                                <span>Unattempted (0)</span>
                                            </span>
                                        );
                                    })()
                                ) : (
                                    <span
                                        data-testid="reattempt-active-pill"
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-extrabold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800"
                                    >
                                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>Reattempt Mode (Temporary)</span>
                                    </span>
                                )}
                            </div>

                            {/* Peer Accuracy + Average Time Pace Row */}
                            {!isReattemptMode && (
                                <div
                                    data-testid="solution-peer-stats-bar"
                                    className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 sm:px-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 text-xs"
                                >
                                    <div className="flex items-center gap-2 font-bold text-slate-700 dark:text-slate-200">
                                        <PaceSmileyBadge status={activePaceStatus} size={22} />
                                        <span className="tabular-nums">
                                            Your Time:{' '}
                                            <strong
                                                className={
                                                    activePaceStatus === 'fast'
                                                        ? 'text-emerald-600 dark:text-emerald-400'
                                                        : activePaceStatus === 'slow'
                                                          ? 'text-rose-600 dark:text-rose-400'
                                                          : 'text-slate-600 dark:text-slate-300'
                                                }
                                            >
                                                {activeHasValidTime
                                                    ? formatClockDuration(activeUserTime)
                                                    : '--:--'}
                                            </strong>
                                        </span>
                                        {activePeerStat?.avg_time_seconds !== null &&
                                            activePeerStat?.avg_time_seconds !== undefined && (
                                                <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                                                    • Avg: {formatClockDuration(activePeerStat.avg_time_seconds)}
                                                </span>
                                            )}
                                        {activeOvertime && (
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                                                Overtime
                                            </span>
                                        )}
                                    </div>

                                    <div className="inline-flex items-center gap-1.5 font-bold text-slate-600 dark:text-slate-300">
                                        <Users className="w-3.5 h-3.5 text-sky-500 shrink-0" aria-hidden="true" />
                                        <span>
                                            {activePeerStat
                                                ? `${activePeerStat.correct_percentage}% got it right`
                                                : 'Peer accuracy collecting'}
                                        </span>
                                    </div>
                                </div>
                            )}

                            {isReattemptMode && !activeTempAns && (
                                <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800/50 text-xs font-semibold text-indigo-900 dark:text-indigo-200">
                                    Actual attempt &amp; solution are hidden while Reattempt Mode is ON. Tap any option below to test yourself (temporary in-session practice — not saved to database).
                                </div>
                            )}
                        </div>

                        {/* Question Stem */}
                        <div className="space-y-3">
                            {(languageMode === 'bilingual' || languageMode === 'english') && (
                                <div className="text-slate-900 dark:text-slate-100 font-medium text-base leading-relaxed selectable-text">
                                    <MarkdownRenderer content={activeQuestion.question} />
                                </div>
                            )}

                            {(languageMode === 'bilingual' || languageMode === 'hindi') &&
                                activeQuestion.question_hi && (
                                    <div className="p-3.5 rounded-2xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-800/30 text-slate-800 dark:text-slate-200 text-sm font-medium leading-relaxed">
                                        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1">
                                            Hindi Translation
                                        </div>
                                        <div lang="hi">
                                            <MarkdownRenderer content={activeQuestion.question_hi} />
                                        </div>
                                    </div>
                                )}

                            {activeQuestion.question_image_url && (
                                <button
                                    type="button"
                                    onClick={() => setZoomedImageUrl(activeQuestion.question_image_url!)}
                                    aria-label="Zoom question diagram"
                                    className="group relative w-full my-2 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex justify-center p-2 cursor-zoom-in"
                                >
                                    <img
                                        src={activeQuestion.question_image_url}
                                        alt="Question Diagram"
                                        className="max-h-72 object-contain rounded-xl"
                                        loading="lazy"
                                    />
                                    <span className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-bold inline-flex items-center gap-1 opacity-90 group-hover:opacity-100">
                                        <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>Zoom</span>
                                    </span>
                                </button>
                            )}
                        </div>

                        {/* Options List */}
                        <div className="space-y-2.5">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    Options
                                </span>
                                {isReattemptMode && activeTempAns && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            triggerHaptic('light');
                                            setTempReattemptAnswers((prev) => {
                                                const copy = { ...prev };
                                                delete copy[activeQuestion.id];
                                                return copy;
                                            });
                                        }}
                                        className="min-h-[36px] px-2.5 rounded-lg text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 cursor-pointer"
                                    >
                                        Retry this question
                                    </button>
                                )}
                            </div>

                            {activeQuestion.options.map((opt, idx) => {
                                const optLetter = String.fromCharCode(65 + idx);
                                const hindiOpt = activeQuestion.options_hi?.[idx];
                                const isCorrectOpt =
                                    String(opt).trim().toLowerCase() ===
                                    String(activeQuestion.correct ?? '').trim().toLowerCase();

                                const eliminatedList = eliminatedByQuestion[activeQuestion.id] ?? [];
                                const isEliminated =
                                    isReattemptMode && eliminatedList.includes(opt);

                                if (isReattemptMode && !activeTempAns) {
                                    return (
                                        <div
                                            key={idx}
                                            className={`flex items-stretch gap-2 rounded-2xl border transition-all ${
                                                isEliminated
                                                    ? 'opacity-45 bg-slate-100 dark:bg-slate-900/30 border-slate-200 dark:border-slate-800'
                                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-indigo-400 shadow-2xs'
                                            }`}
                                        >
                                            <button
                                                type="button"
                                                data-testid={`reattempt-option-${idx}`}
                                                onClick={() =>
                                                    handleSelectTempOption(activeQuestion.id, opt)
                                                }
                                                className="flex-1 min-h-[52px] p-3.5 sm:p-4 text-left flex items-start gap-3 active:scale-[0.99] touch-manipulation cursor-pointer"
                                            >
                                                <span className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 flex items-center justify-center text-xs font-black shrink-0">
                                                    {optLetter}
                                                </span>
                                                <div
                                                    className={`space-y-1 min-w-0 flex-1 text-sm font-medium leading-snug ${
                                                        isEliminated ? 'line-through' : ''
                                                    }`}
                                                >
                                                    <div>{opt}</div>
                                                    {languageMode === 'bilingual' && hindiOpt && (
                                                        <div
                                                            lang="hi"
                                                            className="text-xs text-slate-600 dark:text-slate-400 font-normal"
                                                        >
                                                            {hindiOpt}
                                                        </div>
                                                    )}
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                aria-pressed={isEliminated}
                                                aria-label={
                                                    isEliminated
                                                        ? `Restore option ${optLetter}`
                                                        : `Rule out option ${optLetter}`
                                                }
                                                title="Strike out / eliminate option"
                                                onClick={() =>
                                                    handleToggleEliminateOption(
                                                        activeQuestion.id,
                                                        opt
                                                    )
                                                }
                                                className="min-w-[44px] min-h-[44px] px-2 flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 border-l border-slate-100 dark:border-slate-800 cursor-pointer"
                                            >
                                                <EyeOff className="w-4 h-4" aria-hidden="true" />
                                            </button>
                                        </div>
                                    );
                                }

                                const displayedUserChoice = isReattemptMode
                                    ? activeTempAns
                                    : activeRealAns;
                                const isSelected =
                                    Boolean(displayedUserChoice) &&
                                    String(displayedUserChoice).trim().toLowerCase() ===
                                        String(opt).trim().toLowerCase();

                                let optStyles =
                                    'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-800 dark:text-slate-200';
                                let badge: React.ReactNode = null;

                                if (isCorrectOpt) {
                                    optStyles =
                                        'border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-100';
                                    badge = (
                                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-200 dark:bg-emerald-900 text-emerald-800 dark:text-emerald-200">
                                            Correct Answer
                                        </span>
                                    );
                                } else if (isSelected && !isCorrectOpt) {
                                    optStyles =
                                        'border-rose-300 dark:border-rose-700 bg-rose-50/70 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100';
                                    badge = (
                                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-200 dark:bg-rose-900 text-rose-800 dark:text-rose-200">
                                            {isReattemptMode ? 'Your Try' : 'Your Choice'}
                                        </span>
                                    );
                                }

                                return (
                                    <div
                                        key={idx}
                                        className={`p-3.5 sm:p-4 rounded-2xl border transition-all flex items-start justify-between gap-3 ${optStyles}`}
                                    >
                                        <div className="flex items-start gap-3 min-w-0 flex-1">
                                            <span
                                                className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                                                    isCorrectOpt
                                                        ? 'bg-emerald-600 text-white'
                                                        : isSelected
                                                          ? 'bg-rose-600 text-white'
                                                          : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
                                                }`}
                                            >
                                                {optLetter}
                                            </span>
                                            <div className="space-y-1 min-w-0 flex-1 text-sm font-medium leading-snug">
                                                <div>{opt}</div>
                                                {languageMode === 'bilingual' && hindiOpt && (
                                                    <div
                                                        lang="hi"
                                                        className="text-xs text-slate-600 dark:text-slate-400 font-normal"
                                                    >
                                                        {hindiOpt}
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {badge && <div className="shrink-0">{badge}</div>}
                                    </div>
                                );
                            })}
                        </div>

                        {/* Detailed Explanation + Helpfulness Feedback + Ask AI */}
                        {showRealSolutionAndAttempt && (
                            <div
                                data-testid="solution-explanation-section"
                                className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4"
                            >
                                {(activeQuestion.explanation ||
                                    (activeQuestion as any).explanation_hi) && (
                                    <div className="space-y-3">
                                        <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-sm">
                                            <Sparkles className="w-4 h-4" aria-hidden="true" />
                                            <span>Detailed Solution &amp; Explanation</span>
                                        </div>

                                        {activeQuestion.explanation && (
                                            <QuizExplanation
                                                explanation={activeQuestion.explanation}
                                                languageMode={languageMode}
                                                questionId={activeQuestion.id}
                                                imageUrl={activeQuestion.explanation_image_url}
                                            />
                                        )}

                                        {(languageMode === 'bilingual' ||
                                            languageMode === 'hindi') &&
                                            (activeQuestion as any).explanation_hi && (
                                                <div className="p-4 rounded-2xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-900/40 text-slate-800 dark:text-slate-200 text-sm leading-relaxed">
                                                    <strong className="block text-xs uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1">
                                                        Hindi Explanation
                                                    </strong>
                                                    <div lang="hi">
                                                        <MarkdownRenderer
                                                            content={
                                                                (activeQuestion as any).explanation_hi
                                                            }
                                                        />
                                                    </div>
                                                </div>
                                            )}
                                    </div>
                                )}

                                {/* Was this solution helpful? + Ask MindFlow AI */}
                                <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                            Was this solution helpful?
                                        </span>
                                        <button
                                            type="button"
                                            data-testid="solution-helpful-yes-btn"
                                            aria-pressed={activeHelpfulVote === true}
                                            aria-label="Solution was helpful"
                                            disabled={submittingVoteForQ === activeQuestion.id}
                                            onClick={() =>
                                                handleSolutionHelpfulVote(activeQuestion.id, true)
                                            }
                                            className={`min-h-[44px] min-w-[44px] px-3 rounded-xl border inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                                activeHelpfulVote === true
                                                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-300'
                                            }`}
                                        >
                                            <ThumbsUp className="w-4 h-4" aria-hidden="true" />
                                            <span>Yes</span>
                                        </button>

                                        <button
                                            type="button"
                                            data-testid="solution-helpful-no-btn"
                                            aria-pressed={activeHelpfulVote === false}
                                            aria-label="Solution was not helpful"
                                            disabled={submittingVoteForQ === activeQuestion.id}
                                            onClick={() =>
                                                handleSolutionHelpfulVote(activeQuestion.id, false)
                                            }
                                            className={`min-h-[44px] min-w-[44px] px-3 rounded-xl border inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                                activeHelpfulVote === false
                                                    ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-700 text-rose-700 dark:text-rose-300'
                                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-300'
                                            }`}
                                        >
                                            <ThumbsDown className="w-4 h-4" aria-hidden="true" />
                                            <span>No</span>
                                        </button>
                                    </div>

                                    <AiExplanationButton
                                        question={activeQuestion}
                                        selectedAnswer={
                                            isReattemptMode ? activeTempAns : activeRealAns
                                        }
                                        triggerVariant="compact-pill"
                                        triggerLabel="Ask MindFlow AI"
                                    />
                                </div>
                            </div>
                        )}
                    </article>
                ) : (
                    <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 text-center border border-slate-200 dark:border-slate-800 space-y-3">
                        <p className="text-slate-600 dark:text-slate-300 font-semibold text-sm">
                            {filterMode === 'saved'
                                ? 'No saved questions in this test yet.'
                                : filterMode === 'overtime'
                                  ? 'Awesome speed! Zero overtime questions detected.'
                                  : filterMode === 'unanswered'
                                    ? 'You attempted every question in this test!'
                                    : filterMode === 'incorrect'
                                      ? 'Great! Zero incorrect answers in this test.'
                                      : 'No questions match this filter.'}
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setFilterMode('all');
                            }}
                            className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold active:scale-95 touch-manipulation cursor-pointer"
                        >
                            Show All Questions ({questions.length})
                        </button>
                    </div>
                )}
            </main>

            {/* Fixed Android Native Bottom Bar with Prev / Reattempt Mode Toggle / Next */}
            <KeyboardAwareBottomBar
                hasGlobalFooter={false}
                fullWidth
                className="z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
            >
                <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
                    <button
                        type="button"
                        disabled={activeFilteredIndex <= 0}
                        onClick={handleGoPrev}
                        aria-label="Previous question"
                        data-testid="solution-prev-btn"
                        className="min-h-[44px] px-3 sm:px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 touch-manipulation cursor-pointer shrink-0"
                    >
                        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                        <span className="hidden sm:inline">Previous</span>
                    </button>

                    <button
                        type="button"
                        role="switch"
                        aria-checked={isReattemptMode}
                        data-testid="reattempt-mode-switch"
                        onClick={handleToggleReattemptMode}
                        className={`min-h-[44px] px-3.5 py-2 rounded-2xl border inline-flex items-center gap-2.5 text-xs font-extrabold transition-all active:scale-95 touch-manipulation cursor-pointer ${
                            isReattemptMode
                                ? 'bg-indigo-600 border-indigo-600 text-white shadow-md shadow-indigo-600/20'
                                : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                        }`}
                    >
                        <span className="whitespace-nowrap">Reattempt Mode</span>
                        <span
                            aria-hidden="true"
                            className={`w-9 h-5 rounded-full p-0.5 inline-flex items-center transition-colors ${
                                isReattemptMode
                                    ? 'bg-white/30 justify-end'
                                    : 'bg-slate-300 dark:bg-slate-600 justify-start'
                            }`}
                        >
                            <span className="w-4 h-4 rounded-full bg-white shadow-xs block" />
                        </span>
                    </button>

                    <button
                        type="button"
                        disabled={
                            activeFilteredIndex < 0 ||
                            activeFilteredIndex >= filteredQuestions.length - 1
                        }
                        onClick={handleGoNext}
                        aria-label="Next question"
                        data-testid="solution-next-btn"
                        className="min-h-[44px] px-3 sm:px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 touch-manipulation cursor-pointer shrink-0 shadow-sm"
                    >
                        <span className="hidden sm:inline">Next</span>
                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                </div>
            </KeyboardAwareBottomBar>

            {/* Quick-Jump Question Palette Dialog */}
            <NativeDialog
                isOpen={isPaletteOpen}
                onClose={() => setIsPaletteOpen(false)}
                variant="drawer-right"
                ariaLabelledBy="solution-palette-title"
                panelClassName="h-full w-full bg-white dark:bg-slate-900 p-5 flex flex-col"
            >
                <div className="space-y-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                        <h2
                            id="solution-palette-title"
                            className="text-sm font-black text-slate-900 dark:text-white"
                        >
                            Jump to Question
                        </h2>
                        <button
                            type="button"
                            onClick={() => setIsPaletteOpen(false)}
                            aria-label="Close question palette"
                            className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center cursor-pointer"
                        >
                            <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                            Correct
                        </span>
                        <span className="flex items-center gap-1 text-rose-600 dark:text-rose-400">
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                            Incorrect
                        </span>
                        <span className="flex items-center gap-1 text-slate-500">
                            <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-700 inline-block" />
                            Unattempted
                        </span>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto py-4">
                    <div className="grid grid-cols-5 gap-2.5">
                        {filteredQuestions.map((q) => {
                            const gNum = (globalIndexById.get(q.id) ?? 0) + 1;
                            const isCurrent = activeQuestion?.id === q.id;
                            return (
                                <button
                                    key={q.id}
                                    type="button"
                                    onClick={() => {
                                        handleSelectQuestion(q.id);
                                        setIsPaletteOpen(false);
                                    }}
                                    className={`h-11 rounded-xl border font-black text-xs inline-flex items-center justify-center transition-all active:scale-95 cursor-pointer ${getNumberPillClasses(
                                        q,
                                        isCurrent
                                    )}`}
                                >
                                    {gNum}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </NativeDialog>

            {/* Diagram Zoom Lightbox */}
            <NativeDialog
                isOpen={Boolean(zoomedImageUrl)}
                onClose={() => setZoomedImageUrl(null)}
                variant="center"
                ariaLabel="Zoomed question diagram"
                className="max-w-3xl"
                panelClassName="bg-white dark:bg-slate-900 rounded-3xl p-4 shadow-2xl space-y-3"
            >
                <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Diagram Preview
                    </span>
                    <button
                        type="button"
                        onClick={() => setZoomedImageUrl(null)}
                        aria-label="Close diagram preview"
                        className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center cursor-pointer"
                    >
                        <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                </div>
                {zoomedImageUrl && (
                    <div className="max-h-[75dvh] overflow-auto flex items-center justify-center bg-slate-100 dark:bg-slate-950 rounded-2xl p-3">
                        <img
                            src={zoomedImageUrl}
                            alt="Zoomed Question Diagram"
                            className="max-w-full max-h-[70dvh] object-contain rounded-xl"
                        />
                    </div>
                )}
            </NativeDialog>

            {/* Report Question Issue Sheet */}
            <QuestionReportDialog
                isOpen={isReportOpen}
                onClose={() => setIsReportOpen(false)}
                question={activeQuestion ?? null}
                questionNumber={activeGlobalNumber}
                testId={testId}
                attemptId={attemptId}
                alreadyReported={activeReported}
                onSubmitted={({ questionId }) => {
                    setReportedQuestionIds((prev) => ({ ...prev, [questionId]: true }));
                }}
            />
        </div>
    );
};
