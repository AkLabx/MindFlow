import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Bookmark,
    Check,
    Filter,
    Menu,
    ThumbsDown,
    ThumbsUp,
    X,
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
import { formatOptionText } from '@/features/quiz/utils/questionFormatter';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { KeyboardAwareBottomBar } from '@/components/ui/KeyboardAwareBottomBar';
import { SynapticLoader } from '@/components/ui/SynapticLoader';
import { EmptyState } from '../components/EmptyState';
import { PaceSmileyBadge } from '../components/PaceSmileyBadge';
import { QuestionReportDialog } from '../components/QuestionReportDialog';
import {
    EMPTY_SOLUTION_FILTER,
    SolutionFilterCounts,
    SolutionFilterCriteria,
    SolutionFiltersSheet,
} from '../components/SolutionFiltersSheet';
import { QuestionMapDrawer } from '../components/QuestionMapDrawer';
import { SolutionAskAiCard } from '../components/SolutionAskAiCard';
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
    resolvePaceSmileyStatus,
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

const AXIS_LOCK_THRESHOLD_PX = 8;
const VERTICAL_BIAS_RATIO = 1.15;
const EDGE_RUBBER_BAND_FACTOR = 0.28;
const COMMIT_WIDTH_RATIO = 0.20;
const FLICK_VELOCITY_PX_PER_MS = 0.40;
const TRANSITION_DURATION_MS = 260;
const TRANSITION_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

const mapLegacyFilterToCriteria = (
    initialFilter?: SolutionFilterMode
): SolutionFilterCriteria => {
    if (!initialFilter || initialFilter === 'all') return EMPTY_SOLUTION_FILTER;
    if (initialFilter === 'overtime') {
        return { statuses: [], onlyOvertime: true };
    }
    return { statuses: [initialFilter], onlyOvertime: false };
};

const formatCompactSeconds = (seconds: number | null | undefined): string => {
    if (seconds == null || !Number.isFinite(Number(seconds)) || Number(seconds) <= 0) {
        return '--';
    }
    const whole = Math.round(Number(seconds));
    if (whole < 60) return `${whole}sec`;
    const mins = Math.floor(whole / 60);
    const secs = whole % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
};

const formatMarkValue = (val: number): string => {
    const abs = Math.abs(Number.isFinite(val) ? val : 0);
    if (abs < 0.001) return '0.0';
    const rounded = Math.round(abs * 100) / 100;
    if (Number.isInteger(rounded) || Math.round(rounded * 10) / 10 === rounded) {
        return rounded.toFixed(1);
    }
    return rounded.toFixed(2);
};

const yieldToMainThread = async (): Promise<void> => {
    const navScheduler = (globalThis as any)?.scheduler;
    if (navScheduler && typeof navScheduler.yield === 'function') {
        await navScheduler.yield();
        return;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

const prefersReducedMotion = (): boolean =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    const [filterCriteria, setFilterCriteria] = useState<SolutionFilterCriteria>(() =>
        mapLegacyFilterToCriteria(routeState?.initialFilter)
    );
    const [languageMode, setLanguageMode] = useState<LanguageMode>(
        routeState?.initialLanguage ?? 'bilingual'
    );
    const [activeQuestionId, setActiveQuestionId] = useState<string | null>(
        routeState?.initialQuestionId ?? null
    );
    const [isFiltersOpen, setIsFiltersOpen] = useState<boolean>(false);
    const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
    const [isReportOpen, setIsReportOpen] = useState<boolean>(false);
    const [reportedQuestionIds, setReportedQuestionIds] = useState<Record<string, boolean>>({});
    const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

    // Session-only Temporary Reattempt & Collapse States (NEVER written to DB/localStorage)
    const [isReattemptMode, setIsReattemptMode] = useState<boolean>(false);
    const [tempReattemptAnswers, setTempReattemptAnswers] = useState<Record<string, string>>({});
    const [reattemptRevealedByQ, setReattemptRevealedByQ] = useState<Record<string, boolean>>({});
    const [solutionCollapsedByQ, setSolutionCollapsedByQ] = useState<Record<string, boolean>>({});
    const [submittingVoteForQ, setSubmittingVoteForQ] = useState<string | null>(null);

    // Reset volatile session-only UI state whenever switching to another attemptId
    useEffect(() => {
        setIsReattemptMode(false);
        setTempReattemptAnswers({});
        setReattemptRevealedByQ({});
        setSolutionCollapsedByQ({});
        setReportedQuestionIds({});
        setZoomedImageUrl(null);
    }, [attemptId]);

    const isMountedRef = useRef<boolean>(true);
    const seqRef = useRef<number>(0);
    const viewportRef = useRef<HTMLElement>(null);
    const trackRef = useRef<HTMLDivElement>(null);
    const activePanelRef = useRef<HTMLDivElement>(null);
    const numberPillRefs = useRef<Record<string, HTMLButtonElement | null>>({});
    const transitionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const rafIdRef = useRef<number | null>(null);
    const isAnimatingRef = useRef<boolean>(false);

    const swipeRef = useRef<{
        startX: number;
        startY: number;
        startTime: number;
        locked: 'x' | 'y' | null;
        ignore: boolean;
        dx: number;
        dy: number;
        width: number;
    } | null>(null);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            if (transitionTimeoutRef.current) clearTimeout(transitionTimeoutRef.current);
            if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(rafIdRef.current);
            }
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
    const hasPeerTimingBaseline = useMemo(
        () =>
            Object.values(peerStatsByQId).some(
                (stat) => stat?.avg_time_seconds != null && Number(stat.avg_time_seconds) > 0
            ),
        [peerStatsByQId]
    );

    const realStatusByQId = useMemo(() => {
        const map = new Map<string, 'correct' | 'incorrect' | 'unanswered'>();
        for (const q of questions) {
            const ans = userAnswers[q.id];
            const hasAns = Boolean(ans && String(ans).trim() !== '');
            if (!hasAns) {
                map.set(q.id, 'unanswered');
            } else {
                const isCorrect =
                    String(ans).trim().toLowerCase() === String(q.correct ?? '').trim().toLowerCase();
                map.set(q.id, isCorrect ? 'correct' : 'incorrect');
            }
        }
        return map;
    }, [questions, userAnswers]);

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

    const filterCounts = useMemo<SolutionFilterCounts>(() => {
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
        const { statuses, onlyOvertime } = filterCriteria;
        if (statuses.length === 0 && !onlyOvertime) return questions;

        return questions.filter((q) => {
            if (onlyOvertime && !isQuestionOvertime(userTimes[q.id], peerStatsByQId[q.id]?.avg_time_seconds)) {
                return false;
            }
            if (statuses.length === 0) return true;

            const ans = userAnswers[q.id];
            const hasAnswered = Boolean(ans && String(ans).trim() !== '');
            const isCorrect =
                hasAnswered &&
                String(ans).trim().toLowerCase() === String(q.correct ?? '').trim().toLowerCase();

            return statuses.some((st) => {
                if (st === 'saved') return isQuestionSaved(q);
                if (st === 'correct') return isCorrect;
                if (st === 'incorrect') return hasAnswered && !isCorrect;
                if (st === 'unanswered') return !hasAnswered;
                return false;
            });
        });
    }, [filterCriteria, isQuestionSaved, peerStatsByQId, questions, userAnswers, userTimes]);

    const filteredQuestionIdSet = useMemo(
        () => new Set(filteredQuestions.map((q) => q.id)),
        [filteredQuestions]
    );

    const activeFilterCount =
        filterCriteria.statuses.length + (filterCriteria.onlyOvertime ? 1 : 0);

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
    const prevQuestion =
        activeFilteredIndex > 0 ? filteredQuestions[activeFilteredIndex - 1] : undefined;
    const nextQuestion =
        activeFilteredIndex >= 0 && activeFilteredIndex < filteredQuestions.length - 1
            ? filteredQuestions[activeFilteredIndex + 1]
            : undefined;

    // Snap activeQuestionId to a valid question inside the filtered set
    useEffect(() => {
        if (filteredQuestions.length === 0) return;
        if (!activeQuestionId || !filteredQuestions.some((q) => q.id === activeQuestionId)) {
            setActiveQuestionId(filteredQuestions[0].id);
        }
    }, [activeQuestionId, filteredQuestions]);

    // Reset track transform cleanly after activeQuestion changes & reset active scroll to top
    useLayoutEffect(() => {
        isAnimatingRef.current = false;
        if (transitionTimeoutRef.current) {
            clearTimeout(transitionTimeoutRef.current);
            transitionTimeoutRef.current = null;
        }
        if (trackRef.current) {
            trackRef.current.style.transition = 'none';
            trackRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
        }
        if (activePanelRef.current) {
            activePanelRef.current.scrollTop = 0;
        }
    }, [activeQuestion?.id]);

    // Auto-center active number pill in horizontal scrollable bar
    useEffect(() => {
        if (!activeQuestion?.id) return;
        const btn = numberPillRefs.current[activeQuestion.id];
        if (btn && typeof btn.scrollIntoView === 'function') {
            try {
                btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            } catch {
                // Ignore JSDOM scrollIntoView option errors
            }
        }
    }, [activeQuestion?.id, filterCriteria]);

    // Tag horizontally scrollable KaTeX/table blocks inside active panel so 1:1 swipe yields cleanly
    useEffect(() => {
        if (!activePanelRef.current) return;
        const nodes = activePanelRef.current.querySelectorAll('.katex-display, table');
        nodes.forEach((node) => {
            node.setAttribute('data-h-rail', 'true');
            node.classList.add('touch-pan-x');
        });
    }, [activeQuestion?.id, languageMode, isReattemptMode, tempReattemptAnswers, reattemptRevealedByQ]);

    // Prefetch adjacent question & explanation diagrams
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

    const commitSlideTo = useCallback(
        (direction: -1 | 1) => {
            const target = direction === -1 ? nextQuestion : prevQuestion;
            if (!target) return;

            const track = trackRef.current;
            const width = viewportRef.current?.clientWidth ?? 0;

            if (!track || width <= 0 || prefersReducedMotion()) {
                setActiveQuestionId(target.id);
                return;
            }

            if (isAnimatingRef.current) return;
            isAnimatingRef.current = true;
            track.style.transition = `transform ${TRANSITION_DURATION_MS}ms ${TRANSITION_EASING}`;
            track.style.transform = `translate3d(${direction * width}px, 0px, 0px)`;

            let finished = false;
            const finalize = () => {
                if (finished) return;
                finished = true;
                if (transitionTimeoutRef.current) {
                    clearTimeout(transitionTimeoutRef.current);
                    transitionTimeoutRef.current = null;
                }
                track.removeEventListener('transitionend', finalize);
                setActiveQuestionId(target.id);
            };

            track.addEventListener('transitionend', finalize, { once: true });
            transitionTimeoutRef.current = setTimeout(finalize, TRANSITION_DURATION_MS + 40);
        },
        [nextQuestion, prevQuestion]
    );

    const handleSelectQuestion = useCallback((qId: string) => {
        triggerHaptic('light');
        setActiveQuestionId(qId);
    }, []);

    const handleGoPrev = useCallback(() => {
        if (!prevQuestion) return;
        triggerHaptic('light');
        commitSlideTo(1);
    }, [commitSlideTo, prevQuestion]);

    const handleGoNext = useCallback(() => {
        if (!nextQuestion) return;
        triggerHaptic('light');
        commitSlideTo(-1);
    }, [commitSlideTo, nextQuestion]);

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
                setTempReattemptAnswers({});
                setReattemptRevealedByQ({});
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

    const handleSolutionHelpfulVote = useCallback(
        async (questionId: string, isHelpful: boolean) => {
            if (!userId || submittingVoteForQ === questionId) return;
            triggerHaptic('light');
            const hadPrev = Object.prototype.hasOwnProperty.call(feedbackByQId, questionId);
            const prevValue = feedbackByQId[questionId];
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
                if (isMountedRef.current) {
                    setFeedbackByQId((prev) => {
                        const rolled = { ...prev };
                        if (hadPrev) {
                            rolled[questionId] = prevValue;
                        } else {
                            delete rolled[questionId];
                        }
                        return rolled;
                    });
                }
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
        [feedbackByQId, showToast, submittingVoteForQ, userId]
    );

    // 1:1 Horizontal Gesture Swipe Physics (`1.8`)
    const applyTrackOffset = (offsetPx: number) => {
        if (!trackRef.current) return;
        const update = () => {
            if (trackRef.current) {
                trackRef.current.style.transition = 'none';
                trackRef.current.style.transform = `translate3d(${offsetPx}px, 0px, 0px)`;
            }
        };
        if (typeof requestAnimationFrame === 'function') {
            if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(rafIdRef.current);
            }
            rafIdRef.current = requestAnimationFrame(update);
        } else {
            update();
        }
    };

    const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
        if (e.touches.length !== 1 || isAnimatingRef.current) return;
        const target = e.target as HTMLElement | null;
        const hContainer = target?.closest(
            '[data-h-rail="true"], .katex-display, pre, table'
        ) as HTMLElement | null;
        const hasHorizontalOverflow = Boolean(
            hContainer && hContainer.scrollWidth > hContainer.clientWidth + 2
        );
        const isFormField = Boolean(
            target?.closest('input, textarea, select, [contenteditable="true"]')
        );
        const shouldIgnore = hasHorizontalOverflow || isFormField;
        swipeRef.current = {
            startX: e.touches[0].clientX,
            startY: e.touches[0].clientY,
            startTime: typeof performance !== 'undefined' ? performance.now() : Date.now(),
            locked: null,
            ignore: shouldIgnore,
            dx: 0,
            dy: 0,
            width: viewportRef.current?.clientWidth || 360,
        };
    };

    const handleTouchMove = (e: React.TouchEvent<HTMLElement>) => {
        const st = swipeRef.current;
        if (!st || st.ignore || e.touches.length !== 1) return;

        const rawDx = e.touches[0].clientX - st.startX;
        const rawDy = e.touches[0].clientY - st.startY;
        st.dx = rawDx;
        st.dy = rawDy;

        if (!st.locked) {
            if (Math.abs(rawDx) < AXIS_LOCK_THRESHOLD_PX && Math.abs(rawDy) < AXIS_LOCK_THRESHOLD_PX) {
                return;
            }
            if (Math.abs(rawDy) * VERTICAL_BIAS_RATIO > Math.abs(rawDx)) {
                st.locked = 'y';
                return;
            }
            st.locked = 'x';
        }

        if (st.locked !== 'x') return;

        let effectiveDx = rawDx;
        if ((rawDx > 0 && !prevQuestion) || (rawDx < 0 && !nextQuestion)) {
            effectiveDx = rawDx * EDGE_RUBBER_BAND_FACTOR;
        }
        applyTrackOffset(effectiveDx);
    };

    const handleTouchEnd = (e: React.TouchEvent<HTMLElement>) => {
        const st = swipeRef.current;
        swipeRef.current = null;
        if (!st || st.ignore || st.locked === 'y') return;

        const endX = e.changedTouches[0]?.clientX ?? st.startX + st.dx;
        const endY = e.changedTouches[0]?.clientY ?? st.startY + st.dy;
        const dx = endX - st.startX;
        const dy = endY - st.startY;
        const elapsed = Math.max(
            1,
            (typeof performance !== 'undefined' ? performance.now() : Date.now()) - st.startTime
        );
        const velocity = dx / elapsed;
        const width = st.width || 360;

        const hasHorizontalIntent =
            st.locked === 'x' ||
            (Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * VERTICAL_BIAS_RATIO);

        const shouldGoNext =
            hasHorizontalIntent &&
            Boolean(nextQuestion) &&
            (dx <= -width * COMMIT_WIDTH_RATIO || (dx < -24 && velocity <= -FLICK_VELOCITY_PX_PER_MS));

        const shouldGoPrev =
            hasHorizontalIntent &&
            Boolean(prevQuestion) &&
            (dx >= width * COMMIT_WIDTH_RATIO || (dx > 24 && velocity >= FLICK_VELOCITY_PX_PER_MS));

        if (shouldGoNext) {
            triggerHaptic('light');
            commitSlideTo(-1);
            return;
        }
        if (shouldGoPrev) {
            triggerHaptic('light');
            commitSlideTo(1);
            return;
        }

        // Snap back smoothly to 0
        if (trackRef.current && (viewportRef.current?.clientWidth ?? 0) > 0) {
            trackRef.current.style.transition = `transform ${TRANSITION_DURATION_MS}ms ${TRANSITION_EASING}`;
            trackRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
        }
    };

    const handleTouchCancel = () => {
        swipeRef.current = null;
        if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(rafIdRef.current);
            rafIdRef.current = null;
        }
        if (trackRef.current) {
            trackRef.current.style.transition =
                (viewportRef.current?.clientWidth ?? 0) > 0
                    ? `transform ${TRANSITION_DURATION_MS}ms ${TRANSITION_EASING}`
                    : 'none';
            trackRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
        }
    };

    if (loading) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-white dark:bg-slate-950 p-6">
                <SynapticLoader />
                <p className="mt-4 text-sm font-semibold text-slate-600 dark:text-slate-400">
                    Loading detailed solution viewer...
                </p>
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

    const marksPerQ = scoreSummary?.marksPerQuestion ?? 1;
    const negMarks = scoreSummary?.negativeMarks ?? 0;

    /**
     * Option A: Always compute circle/pill color from the real test attempt status
     * (Green = correct, Red = wrong, Gray = unattempted).
     */
    const getRealAttemptStatus = (q: Question): 'correct' | 'incorrect' | 'unanswered' => {
        const cached = realStatusByQId.get(q.id);
        if (cached) return cached;
        const ans = userAnswers[q.id];
        const hasAns = Boolean(ans && String(ans).trim() !== '');
        if (!hasAns) return 'unanswered';
        const isCorrect =
            String(ans).trim().toLowerCase() === String(q.correct ?? '').trim().toLowerCase();
        return isCorrect ? 'correct' : 'incorrect';
    };

    const getAttemptCircleClasses = (status: 'correct' | 'incorrect' | 'unanswered'): string => {
        if (status === 'correct') return 'bg-emerald-500 text-white';
        if (status === 'incorrect') return 'bg-rose-500 text-white';
        return 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200';
    };

    const activeGlobalNumber = activeQuestion
        ? (globalIndexById.get(activeQuestion.id) ?? activeFilteredIndex) + 1
        : 0;
    const activeReported = Boolean(activeQuestion && reportedQuestionIds[activeQuestion.id]);

    const renderQuestionSlide = (q: Question, isActiveSlide: boolean) => {
        const gNum = (globalIndexById.get(q.id) ?? 0) + 1;
        const realStatus = getRealAttemptStatus(q);
        const realAns = userAnswers[q.id];
        const tempAns = tempReattemptAnswers[q.id];
        const manualReveal = Boolean(reattemptRevealedByQ[q.id]);

        const isRevealed =
            !isReattemptMode ||
            Boolean(tempAns && tempAns.trim() !== '') ||
            manualReveal;

        const isSolutionExpanded = isRevealed && !solutionCollapsedByQ[q.id];

        const saved = isQuestionSaved(q);
        const reported = Boolean(reportedQuestionIds[q.id]);
        const peerStat = peerStatsByQId[q.id];
        const userTime = userTimes[q.id];
        const overtime = isQuestionOvertime(userTime, peerStat?.avg_time_seconds);
        const isRealAnswered = Boolean(realAns && String(realAns).trim() !== '');
        const hasValidTime =
            userTime !== null &&
            userTime !== undefined &&
            Number.isFinite(Number(userTime)) &&
            Number(userTime) > 0 &&
            isRealAnswered;

        const paceStatus = resolvePaceSmileyStatus({
            userSeconds: userTime,
            avgSeconds: peerStat?.avg_time_seconds,
            isAnswered: isRealAnswered,
        });
        const paceLabel =
            hasValidTime && peerStat?.avg_time_seconds == null
                ? 'Peer pace baseline collecting'
                : undefined;

        const positiveCls =
            realStatus === 'correct'
                ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                : 'text-slate-400 dark:text-slate-500 font-medium';
        const negativeCls =
            realStatus === 'incorrect'
                ? 'text-rose-600 dark:text-rose-400 font-bold'
                : 'text-slate-400 dark:text-slate-500 font-medium';

        const correctOptIdx = q.options.findIndex(
            (opt) =>
                String(opt).trim().toLowerCase() === String(q.correct ?? '').trim().toLowerCase()
        );
        const correctOptionNumber = correctOptIdx >= 0 ? correctOptIdx + 1 : null;
        const helpfulVote = typeof feedbackByQId[q.id] === 'boolean' ? feedbackByQId[q.id] : null;

        return (
            <div
                aria-hidden={!isActiveSlide}
                className={isActiveSlide ? 'w-full' : 'w-full pointer-events-none select-none'}
            >
                {/* 1.1 / 1.5 / 1.6 / 1.10 / 1.11 Compact Meta Row */}
                <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span
                            data-testid={isActiveSlide ? 'question-meta-circle' : undefined}
                            className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-xs font-bold shrink-0 tabular-nums ${getAttemptCircleClasses(
                                realStatus
                            )}`}
                        >
                            {gNum}
                        </span>

                        <div
                            data-testid={isActiveSlide ? 'solution-pace-indicator' : undefined}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums shrink-0"
                            title={overtime ? 'Overtime vs peer average' : paceLabel}
                        >
                            <PaceSmileyBadge status={paceStatus} size={20} label={paceLabel} />
                            <span>{hasValidTime ? formatCompactSeconds(userTime) : '--'}</span>
                        </div>

                        <span aria-hidden="true" className="h-4 w-px bg-slate-200 dark:bg-slate-700" />

                        <div
                            data-testid={isActiveSlide ? 'question-marks-pair' : undefined}
                            className="inline-flex items-center gap-1.5 text-xs tabular-nums shrink-0"
                        >
                            <span className={positiveCls}>+{formatMarkValue(marksPerQ)}</span>
                            <span className={negativeCls}>-{formatMarkValue(negMarks)}</span>
                        </div>
                    </div>

                    {/* 1.1 Question-Card Actions: Report (!) & Bookmark/Save */}
                    <div className="flex items-center shrink-0">
                        <button
                            type="button"
                            tabIndex={isActiveSlide ? 0 : -1}
                            onClick={() => {
                                triggerHaptic('light');
                                setIsReportOpen(true);
                            }}
                            aria-label="Report question issue"
                            data-testid={isActiveSlide ? 'solution-report-btn' : undefined}
                            className={`relative min-h-[44px] min-w-[44px] inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer ${
                                reported
                                    ? 'text-amber-500'
                                    : 'text-slate-400 hover:text-amber-500 dark:text-slate-500 dark:hover:text-amber-400'
                            }`}
                        >
                            <AlertTriangle className="w-[18px] h-[18px]" aria-hidden="true" />
                            {reported && (
                                <span
                                    aria-hidden="true"
                                    className="absolute top-2.5 right-2.5 w-1.5 h-1.5 rounded-full bg-amber-500"
                                />
                            )}
                        </button>

                        <button
                            type="button"
                            tabIndex={isActiveSlide ? 0 : -1}
                            onClick={() => handleToggleSaveQuestion(q)}
                            aria-pressed={saved}
                            aria-label={saved ? 'Remove bookmark' : 'Bookmark question'}
                            data-testid={isActiveSlide ? 'solution-bookmark-toggle' : undefined}
                            className={`min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer ${
                                saved
                                    ? 'text-indigo-600 dark:text-indigo-400'
                                    : 'text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300'
                            }`}
                        >
                            <Bookmark
                                className={`w-[18px] h-[18px] ${
                                    saved ? 'fill-indigo-600 dark:fill-indigo-400' : ''
                                }`}
                                aria-hidden="true"
                            />
                        </button>
                    </div>
                </div>

                {/* Question Stem */}
                <div className="px-4 pb-4 space-y-2.5 border-b border-slate-100 dark:border-slate-800">
                    {(languageMode !== 'hindi' || !q.question_hi) && (
                        <div className="text-[15px] text-slate-900 dark:text-slate-100 leading-relaxed selectable-text">
                            <MarkdownRenderer content={q.question} />
                        </div>
                    )}

                    {(languageMode === 'bilingual' || languageMode === 'hindi') && q.question_hi && (
                        <div
                            lang="hi"
                            className={`text-sm leading-relaxed ${
                                languageMode === 'hindi'
                                    ? 'text-[15px] text-slate-900 dark:text-slate-100'
                                    : 'text-slate-700 dark:text-slate-300 pt-1 border-t border-dashed border-slate-100 dark:border-slate-800'
                            }`}
                        >
                            <MarkdownRenderer content={q.question_hi} />
                        </div>
                    )}

                    {q.question_image_url && (
                        <button
                            type="button"
                            tabIndex={isActiveSlide ? 0 : -1}
                            onClick={() => setZoomedImageUrl(q.question_image_url!)}
                            aria-label="Zoom question diagram"
                            className="group relative w-full my-1.5 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex justify-center p-2 cursor-zoom-in"
                        >
                            <img
                                src={q.question_image_url}
                                alt="Question Diagram"
                                className="max-h-64 object-contain rounded-lg"
                                loading="lazy"
                            />
                            <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full bg-slate-900/75 text-white text-[11px] font-semibold inline-flex items-center gap-1">
                                <ZoomIn className="w-3 h-3" aria-hidden="true" />
                                <span>Zoom</span>
                            </span>
                        </button>
                    )}
                </div>

                {/* Options Area */}
                <div className="px-4 py-4 bg-slate-50/75 dark:bg-slate-900/40 space-y-2.5">
                    {q.options.map((opt, idx) => {
                        const optionNum = idx + 1;
                        const hindiOpt = q.options_hi?.[idx];
                        const showEnglishOption = languageMode !== 'hindi' || !hindiOpt;
                        const showHindiOption =
                            languageMode !== 'english' &&
                            Boolean(hindiOpt) &&
                            hindiOpt!.trim().toLowerCase() !== String(opt).trim().toLowerCase();

                        if (!isRevealed) {
                            return (
                                <button
                                    key={idx}
                                    type="button"
                                    tabIndex={isActiveSlide ? 0 : -1}
                                    data-testid={
                                        isActiveSlide ? `reattempt-option-${idx}` : undefined
                                    }
                                    onClick={() => handleSelectTempOption(q.id, opt)}
                                    className="w-full min-h-[52px] px-3.5 py-3.5 rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 text-left flex items-start gap-3 shadow-2xs hover:border-indigo-400 active:scale-[0.99] transition-all touch-manipulation cursor-pointer"
                                >
                                    <span className="text-sm font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0 mt-0.5">
                                        {optionNum}.
                                    </span>
                                    <div className="min-w-0 flex-1 space-y-1 text-sm text-slate-900 dark:text-slate-100 leading-snug">
                                        {showEnglishOption && (
                                            <MarkdownRenderer
                                                content={formatOptionText(opt)}
                                                className="!text-current [&_p]:mb-0"
                                            />
                                        )}
                                        {showHindiOption && hindiOpt && (
                                            <div
                                                lang="hi"
                                                className={
                                                    showEnglishOption
                                                        ? 'text-xs text-slate-600 dark:text-slate-400'
                                                        : 'text-sm text-slate-900 dark:text-slate-100'
                                                }
                                            >
                                                <MarkdownRenderer
                                                    content={formatOptionText(hindiOpt)}
                                                    className="!text-current [&_p]:mb-0"
                                                />
                                            </div>
                                        )}
                                    </div>
                                </button>
                            );
                        }

                        const isCorrectOpt =
                            String(opt).trim().toLowerCase() ===
                            String(q.correct ?? '').trim().toLowerCase();
                        const displayedChoice = isReattemptMode ? tempAns : realAns;
                        const isSelectedWrong =
                            Boolean(displayedChoice) &&
                            String(displayedChoice).trim().toLowerCase() ===
                                String(opt).trim().toLowerCase() &&
                            !isCorrectOpt;

                        const rowCls = isCorrectOpt
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-400/90 dark:border-emerald-700 text-slate-900 dark:text-emerald-50'
                            : isSelectedWrong
                              ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-400/90 dark:border-rose-700 text-slate-900 dark:text-rose-50'
                              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200';

                        return (
                            <div
                                key={idx}
                                className={`w-full min-h-[52px] px-3.5 py-3.5 rounded-lg border flex items-center justify-between gap-3 ${rowCls}`}
                            >
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                    <span className="text-sm font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0 mt-0.5">
                                        {optionNum}.
                                    </span>
                                    <div className="min-w-0 flex-1 space-y-1 text-sm leading-snug">
                                        {showEnglishOption && (
                                            <MarkdownRenderer
                                                content={formatOptionText(opt)}
                                                className="!text-current [&_p]:mb-0"
                                            />
                                        )}
                                        {showHindiOption && hindiOpt && (
                                            <div
                                                lang="hi"
                                                className={
                                                    showEnglishOption
                                                        ? 'text-xs text-slate-600 dark:text-slate-400'
                                                        : 'text-sm'
                                                }
                                            >
                                                <MarkdownRenderer
                                                    content={formatOptionText(hindiOpt)}
                                                    className="!text-current [&_p]:mb-0"
                                                />
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {isCorrectOpt && (
                                    <Check
                                        className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0"
                                        aria-label="Correct option"
                                    />
                                )}
                                {isSelectedWrong && (
                                    <X
                                        className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0"
                                        aria-label="Your incorrect choice"
                                    />
                                )}
                            </div>
                        );
                    })}
                </div>

                {/* 1.9 Reattempt Mode Unrevealed State (SS 6) */}
                {!isRevealed ? (
                    <div className="px-4 pt-3.5 pb-6 space-y-3 bg-white dark:bg-slate-950">
                        <button
                            type="button"
                            tabIndex={isActiveSlide ? 0 : -1}
                            data-testid={isActiveSlide ? 'reattempt-view-solution-btn' : undefined}
                            onClick={() => {
                                triggerHaptic('light');
                                setReattemptRevealedByQ((prev) => ({ ...prev, [q.id]: true }));
                                setSolutionCollapsedByQ((prev) => ({ ...prev, [q.id]: false }));
                            }}
                            className="w-full min-h-[46px] rounded-lg border border-indigo-500 dark:border-indigo-400 text-indigo-600 dark:text-indigo-400 font-semibold text-sm hover:bg-indigo-50 dark:hover:bg-indigo-950/30 active:scale-[0.99] transition-all cursor-pointer"
                        >
                            View Solution
                        </button>
                        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                            Re-attempt mode is ON. Turn OFF the Re-attempt mode or re-attempt the
                            question to see the solutions.
                        </p>
                    </div>
                ) : (
                    <>
                        {/* Summary Strip: Correct Answer Is & Peer % */}
                        <div
                            data-testid={isActiveSlide ? 'solution-summary-bar' : undefined}
                            className="px-4 py-3.5 bg-white dark:bg-slate-950 border-t border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-sm"
                        >
                            <div className="font-bold text-slate-900 dark:text-white">
                                Correct Answer Is:{' '}
                                <span className="font-extrabold">
                                    {correctOptionNumber ?? String(q.correct ?? '')}
                                </span>
                            </div>
                            <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium tabular-nums">
                                {peerStat
                                    ? `${peerStat.correct_percentage}% got this right`
                                    : 'Peer stats collecting'}
                            </div>
                        </div>

                        {/* Expandable SOLUTION + Feedback + Ask MindFlow AI (heavy KaTeX deferred on off-screen neighbors) */}
                        {isSolutionExpanded && isActiveSlide && (
                            <div
                                data-testid={
                                    isActiveSlide ? 'solution-explanation-section' : undefined
                                }
                                className="bg-white dark:bg-slate-950"
                            >
                                <div className="px-4 pt-4 pb-5 space-y-4">
                                    <h2 className="text-xs font-extrabold tracking-wider uppercase text-slate-600 dark:text-slate-400">
                                        SOLUTION
                                    </h2>

                                    {q.explanation && (
                                        <QuizExplanation
                                            explanation={q.explanation}
                                            languageMode={languageMode}
                                            questionId={q.id}
                                            imageUrl={q.explanation_image_url}
                                            showAdminUpload={false}
                                            onImageClick={setZoomedImageUrl}
                                        />
                                    )}

                                    {(languageMode === 'bilingual' || languageMode === 'hindi') &&
                                        (q as any).explanation_hi && (
                                            <div className="p-3.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-900/40 text-slate-800 dark:text-slate-200 text-sm leading-relaxed">
                                                <strong className="block text-[11px] uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1">
                                                    Hindi Explanation
                                                </strong>
                                                <div lang="hi">
                                                    <MarkdownRenderer
                                                        content={(q as any).explanation_hi}
                                                    />
                                                </div>
                                            </div>
                                        )}
                                </div>

                                {/* Was this solution helpful? (SS 2) */}
                                <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                                    <span className="text-sm text-slate-500 dark:text-slate-400 font-medium">
                                        Was this solution helpful?
                                    </span>
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            tabIndex={isActiveSlide ? 0 : -1}
                                            data-testid={
                                                isActiveSlide ? 'solution-helpful-yes-btn' : undefined
                                            }
                                            aria-pressed={helpfulVote === true}
                                            aria-label="Solution was helpful"
                                            disabled={submittingVoteForQ === q.id}
                                            onClick={() => handleSolutionHelpfulVote(q.id, true)}
                                            className={`min-h-[44px] min-w-[44px] rounded-lg inline-flex items-center justify-center transition-colors active:scale-95 touch-manipulation cursor-pointer ${
                                                helpfulVote === true
                                                    ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40'
                                                    : 'text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300'
                                            }`}
                                        >
                                            <ThumbsUp className="w-5 h-5" aria-hidden="true" />
                                        </button>

                                        <button
                                            type="button"
                                            tabIndex={isActiveSlide ? 0 : -1}
                                            data-testid={
                                                isActiveSlide ? 'solution-helpful-no-btn' : undefined
                                            }
                                            aria-pressed={helpfulVote === false}
                                            aria-label="Solution was not helpful"
                                            disabled={submittingVoteForQ === q.id}
                                            onClick={() => handleSolutionHelpfulVote(q.id, false)}
                                            className={`min-h-[44px] min-w-[44px] rounded-lg inline-flex items-center justify-center transition-colors active:scale-95 touch-manipulation cursor-pointer ${
                                                helpfulVote === false
                                                    ? 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40'
                                                    : 'text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300'
                                            }`}
                                        >
                                            <ThumbsDown className="w-5 h-5" aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>

                                {/* Inline Ask MindFlow AI Card (SS 2) */}
                                {isActiveSlide && (
                                    <div className="px-4 pb-4">
                                        <SolutionAskAiCard
                                            question={q}
                                            correctOptionNumber={correctOptionNumber}
                                            languageMode={languageMode}
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Full-width Outlined Hide / View Solution Toggle */}
                        <div className="px-4 py-4 bg-white dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800">
                            <button
                                type="button"
                                tabIndex={isActiveSlide ? 0 : -1}
                                data-testid={
                                    isActiveSlide ? 'solution-visibility-toggle-btn' : undefined
                                }
                                onClick={() => {
                                    triggerHaptic('light');
                                    setSolutionCollapsedByQ((prev) => ({
                                        ...prev,
                                        [q.id]: !prev[q.id],
                                    }));
                                }}
                                className="w-full min-h-[46px] rounded-lg border border-indigo-500/80 dark:border-indigo-400/80 text-indigo-600 dark:text-indigo-400 text-sm font-semibold hover:bg-indigo-50 dark:hover:bg-indigo-950/30 active:scale-[0.99] transition-all cursor-pointer"
                            >
                                {isSolutionExpanded ? 'Hide Solution' : 'View Solution'}
                            </button>
                        </div>
                    </>
                )}
            </div>
        );
    };

    return (
        <div
            data-testid="dedicated-solution-page"
            className="h-[100dvh] w-full bg-white dark:bg-slate-950 flex flex-col overflow-hidden"
        >
            {/* 1.1 Minimal Dark Slate Top App Bar */}
            <header className="shrink-0 z-30 w-full bg-slate-900 text-white pt-[env(safe-area-inset-top)]">
                <div className="w-full h-14 px-1.5 sm:px-3 flex items-center justify-between gap-1.5">
                    <button
                        type="button"
                        onClick={handleBackToResultSolutions}
                        aria-label="Back to solutions list"
                        className="min-h-[44px] min-w-[44px] rounded-xl text-white hover:bg-white/10 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer shrink-0"
                    >
                        <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                    </button>

                    <h1 className="flex-1 min-w-0 text-sm sm:text-base font-bold text-white truncate">
                        {test.name || 'Detailed Solution'}
                    </h1>

                    <div className="flex items-center shrink-0">
                        <button
                            type="button"
                            onClick={handleCycleLanguage}
                            aria-label={`Switch solution language (current: ${languageMode})`}
                            title={`Language: ${languageMode}`}
                            data-testid="solution-language-toggle"
                            className="min-h-[44px] min-w-[44px] rounded-xl text-white hover:bg-white/10 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <span
                                aria-hidden="true"
                                className="inline-flex items-center border border-white/80 rounded px-1 py-0.5 text-[10px] font-extrabold leading-none tracking-tight gap-0.5"
                            >
                                <span>E</span>
                                <span className="border-l border-white/60 pl-0.5">अ</span>
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setIsDrawerOpen(true);
                            }}
                            aria-label="Open question map drawer"
                            data-testid="solution-palette-open-btn"
                            className="min-h-[44px] min-w-[44px] rounded-xl text-white hover:bg-white/10 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <Menu className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </header>

            {/* 1.2 & 1.3 Compact Scrollable Q# Strip with Synced Connector Pointer + Pinned Rectangular Filters Tab */}
            <div className="shrink-0 z-20 w-full bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-stretch">
                <div
                    data-h-rail="true"
                    data-testid="solution-number-strip"
                    role="navigation"
                    aria-label="Question numbers"
                    className="flex-1 min-w-0 flex items-stretch gap-1 px-2 overflow-x-auto hide-scrollbar mf-h-rail touch-pan-x overscroll-x-contain"
                >
                    {filteredQuestions.map((q) => {
                        const gNum = (globalIndexById.get(q.id) ?? 0) + 1;
                        const isCurrent = activeQuestion?.id === q.id;
                        const status = getRealAttemptStatus(q);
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
                                className="relative min-w-[44px] min-h-[46px] pb-1.5 flex items-center justify-center shrink-0 touch-manipulation cursor-pointer"
                            >
                                <span
                                    className={`w-[30px] h-[30px] rounded-full text-xs font-bold inline-flex items-center justify-center tabular-nums transition-transform active:scale-90 ${getAttemptCircleClasses(
                                        status
                                    )} ${
                                        isCurrent
                                            ? 'ring-2 ring-indigo-600/35 dark:ring-indigo-400/50'
                                            : 'opacity-90'
                                    }`}
                                >
                                    {gNum}
                                </span>

                                {/* 1.3 Synced Connector Pointer Triangle */}
                                {isCurrent && (
                                    <span
                                        data-testid="active-pill-pointer"
                                        aria-hidden="true"
                                        className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 flex items-end justify-center"
                                    >
                                        <span className="w-0 h-0 border-x-[6px] border-x-transparent border-b-[6px] border-b-slate-200 dark:border-b-slate-800 relative">
                                            <span className="w-0 h-0 border-x-[5px] border-x-transparent border-b-[5px] border-b-white dark:border-b-slate-950 absolute -left-[5px] top-[1px]" />
                                        </span>
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {/* Pinned Rectangular White Filters Tab */}
                <div className="shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 flex items-center">
                    <button
                        type="button"
                        data-testid="solution-filters-open-btn"
                        aria-label="Open filters"
                        onClick={() => {
                            triggerHaptic('light');
                            setIsFiltersOpen(true);
                        }}
                        className="relative min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs active:scale-95 touch-manipulation cursor-pointer"
                    >
                        <Filter className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>Filters</span>
                        {activeFilterCount > 0 && (
                            <span
                                data-testid="filters-active-badge"
                                className="w-4 h-4 rounded-full bg-indigo-600 text-white text-[10px] font-bold inline-flex items-center justify-center"
                            >
                                {activeFilterCount}
                            </span>
                        )}
                    </button>
                </div>
            </div>

            {/* 1.4 & 1.8 True 100% Edge-to-Edge Real 1:1 Gesture Swipe Workspace */}
            <main
                ref={viewportRef}
                data-testid="solution-swipe-viewport"
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={handleTouchCancel}
                className="flex-1 w-full bg-white dark:bg-slate-950 relative overflow-hidden"
            >
                {activeQuestion ? (
                    <div
                        ref={trackRef}
                        data-testid="solution-swipe-track"
                        className="relative w-full h-full will-change-transform"
                    >
                        {prevQuestion && (
                            <div
                                key={`prev-${prevQuestion.id}`}
                                style={{ transform: 'translate3d(-100%, 0, 0)' }}
                                className="absolute inset-0 w-full h-full overflow-y-auto overscroll-y-contain pb-24"
                            >
                                {renderQuestionSlide(prevQuestion, false)}
                            </div>
                        )}

                        <div
                            ref={activePanelRef}
                            key={`active-${activeQuestion.id}`}
                            className="absolute inset-0 w-full h-full overflow-y-auto overscroll-y-contain pb-24"
                        >
                            {renderQuestionSlide(activeQuestion, true)}
                        </div>

                        {nextQuestion && (
                            <div
                                key={`next-${nextQuestion.id}`}
                                style={{ transform: 'translate3d(100%, 0, 0)' }}
                                className="absolute inset-0 w-full h-full overflow-y-auto overscroll-y-contain pb-24"
                            >
                                {renderQuestionSlide(nextQuestion, false)}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center space-y-3">
                        <p className="text-slate-600 dark:text-slate-300 font-semibold text-sm">
                            No questions match the selected filters.
                        </p>
                        <button
                            type="button"
                            data-testid="solution-reset-filters-btn"
                            onClick={() => {
                                triggerHaptic('light');
                                setFilterCriteria(EMPTY_SOLUTION_FILTER);
                            }}
                            className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold active:scale-95 touch-manipulation cursor-pointer"
                        >
                            Show All Questions ({questions.length})
                        </button>
                    </div>
                )}
            </main>

            {/* Fixed Android Native Bottom Footer: Reattempt Switch + Circular Indigo Nav Arrows */}
            <KeyboardAwareBottomBar
                hasGlobalFooter={false}
                fullWidth
                className="z-30 shadow-none bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-4 py-2"
            >
                <div className="w-full flex items-center justify-between gap-3">
                    <button
                        type="button"
                        role="switch"
                        aria-checked={isReattemptMode}
                        data-testid="reattempt-mode-switch"
                        onClick={handleToggleReattemptMode}
                        className="min-h-[44px] py-1 inline-flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 active:opacity-80 touch-manipulation cursor-pointer"
                    >
                        <span className="whitespace-nowrap">Reattempt Mode</span>
                        <span
                            aria-hidden="true"
                            className={`w-11 h-6 rounded-full p-0.5 inline-flex items-center transition-colors ${
                                isReattemptMode
                                    ? 'bg-indigo-600 justify-end'
                                    : 'bg-slate-300 dark:bg-slate-600 justify-start'
                            }`}
                        >
                            <span className="w-5 h-5 rounded-full bg-white shadow-xs block" />
                        </span>
                    </button>

                    <div className="flex items-center gap-3 shrink-0">
                        <button
                            type="button"
                            disabled={!prevQuestion}
                            onClick={handleGoPrev}
                            aria-label="Previous question"
                            data-testid="solution-prev-btn"
                            className="w-11 h-11 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 dark:disabled:bg-indigo-900/60 text-white inline-flex items-center justify-center shadow-sm active:scale-95 transition-all disabled:cursor-not-allowed touch-manipulation cursor-pointer"
                        >
                            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                        </button>

                        <button
                            type="button"
                            disabled={!nextQuestion}
                            onClick={handleGoNext}
                            aria-label="Next question"
                            data-testid="solution-next-btn"
                            className="w-11 h-11 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 dark:disabled:bg-indigo-900/60 text-white inline-flex items-center justify-center shadow-sm active:scale-95 transition-all disabled:cursor-not-allowed touch-manipulation cursor-pointer"
                        >
                            <ArrowRight className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </KeyboardAwareBottomBar>

            {/* Bottom Sheet Filters (SS 3) */}
            <SolutionFiltersSheet
                isOpen={isFiltersOpen}
                onClose={() => setIsFiltersOpen(false)}
                activeFilter={filterCriteria}
                counts={filterCounts}
                hasPeerTimingBaseline={hasPeerTimingBaseline}
                onApply={(next) => {
                    setFilterCriteria(next);
                    telemetry.emit('solution_filters_applied', {
                        statuses: next.statuses,
                        onlyOvertime: next.onlyOvertime,
                        testId: testId ?? null,
                    });
                }}
            />

            {/* Slide-Over Question Map Drawer (SS 4 & SS 5) */}
            <QuestionMapDrawer
                isOpen={isDrawerOpen}
                onClose={() => setIsDrawerOpen(false)}
                questions={questions}
                filteredQuestionIds={filteredQuestionIdSet}
                activeQuestionId={activeQuestion?.id ?? null}
                userAnswers={userAnswers}
                isQuestionSaved={isQuestionSaved}
                globalIndexById={globalIndexById}
                onSelectQuestion={handleSelectQuestion}
            />

            {/* Diagram Zoom Lightbox */}
            <NativeDialog
                isOpen={Boolean(zoomedImageUrl)}
                onClose={() => setZoomedImageUrl(null)}
                variant="center"
                ariaLabelledBy="solution-diagram-preview-title"
                className="max-w-3xl"
                panelClassName="bg-white dark:bg-slate-900 rounded-3xl p-4 shadow-2xl space-y-3"
            >
                <div className="flex items-center justify-between">
                    <h2
                        id="solution-diagram-preview-title"
                        className="text-xs font-black uppercase tracking-wider text-slate-600 dark:text-slate-300"
                    >
                        Diagram Preview
                    </h2>
                    <button
                        type="button"
                        onClick={() => setZoomedImageUrl(null)}
                        aria-label="Close diagram preview"
                        className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center active:scale-95 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-indigo-500 touch-manipulation cursor-pointer"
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
