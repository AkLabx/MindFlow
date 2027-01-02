import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Bookmark,
    Check,
    ChevronDown,
    Download,
    Edit,
    Filter,
    Menu,
    ThumbsDown,
    ThumbsUp,
    X,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { useAuth } from '@/features/auth';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useNotification } from '@/hooks/useNotification';
import { useBookmarkStore } from '@/features/quiz/stores/useBookmarkStore';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import { syncService } from '@/lib/syncService';
import { triggerHaptic } from '@/lib/haptics';
import { isHorizontalScrollTarget, tagHorizontalScrollRegions } from '@/lib/touchScrollGuard';
import { telemetry } from '@/lib/telemetry/telemetryService';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { QuizExplanation } from '@/features/quiz/components/QuizExplanation';
import { formatOptionText, formatQuestionText } from '@/features/quiz/utils/questionFormatter';
import { resolveQuestionLanguagePresentation } from '@/features/quiz/utils/questionLanguagePolicy';
import {
    getBiTextParts,
    hasV4Explanation,
    resolveQuestionOptionKeyV4,
} from '@/features/quiz/utils/quizV4Adapter';
import {
    resolveInlineWhyCorrect,
    resolveOptionRationaleVisibility,
} from '@/features/quiz/utils/optionRationalePolicy';
import { getSubjectAccent } from '@/features/quiz/constants/subjectAccents';
import type { OptionIdV4, UiLangMode } from '@/types/quizV4';
import {
    PASSAGE_STEM_MARKDOWN_CLASS,
    PassageReaderPanel,
    PassageStemDivider,
} from '@/features/quiz/components/PassageReaderPanel';
import { KeyboardAwareBottomBar } from '@/components/ui/KeyboardAwareBottomBar';
import { PinchZoomDiagramDialog } from '@/components/ui/PinchZoomDiagramDialog';
import { useExamKeyboardShortcuts } from '@/features/quiz/hooks/useExamKeyboardShortcuts';
import { usePreloadQuestionDiagrams } from '@/features/quiz/hooks/usePreloadQuestionDiagrams';
import { PaceSmileyBadge } from './PaceSmileyBadge';
import { QuestionReportDialog } from './QuestionReportDialog';
import { LazyAdminEditQuestionModal } from '@/features/admin/components/LazyAdminEditQuestionModal';
import {
    EMPTY_SOLUTION_FILTER,
    SolutionFilterCounts,
    SolutionFilterCriteria,
    SolutionFiltersSheet,
} from './SolutionFiltersSheet';
import { QuestionMapDrawer } from './QuestionMapDrawer';
import { ResultAiExportDialog } from './ResultAiExportDialog';
import { SolutionAskAiCard } from './SolutionAskAiCard';
import { type UnifiedPeerStatItem } from './UnifiedResultHubView';
import {
    classifyQuestionPace,
    computePreparedMockScore,
    fetchQuestionSolutionFeedback,
    getCachedQuestionSolutionFeedbackSnapshot,
    isQuestionOvertime,
    resolvePaceSmileyStatus,
    upsertQuestionSolutionFeedback,
} from '../api/mockTestsApi';
import {
    type ResolvedExamSection,
} from '../utils/testBlueprint';
import type { Question } from '@/types/models';

export type SolutionFilterMode =
    | 'all'
    | 'incorrect'
    | 'overtime'
    | 'unanswered'
    | 'saved'
    | 'correct'
    | 'fast_correct'
    | 'slow_correct'
    | 'fast_wrong'
    | 'slow_wrong';

export type SolutionLanguageMode = 'bilingual' | 'english' | 'hindi';

const SOLUTION_OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export interface UnifiedSolutionViewerViewProps {
    sessionKey: string;
    title: string;
    questions: Question[];
    userAnswers: Record<string, string>;
    timeSpentSecondsByQId: Record<string, number>;
    totalMarks: number;
    negativeMarks?: number;
    passingMarks?: number;
    sections?: ResolvedExamSection[];
    paperLabelByQId?: Record<string, string>;
    selectedLanguageTrack?: string | null;
    test?: any;
    peerStatsByQId?: Record<string, UnifiedPeerStatItem>;
    showPeerStats?: boolean;
    testId?: string | null;
    attemptId?: string | null;
    initialQuestionId?: string;
    initialFilter?: SolutionFilterMode;
    initialLanguage?: SolutionLanguageMode;
    onBack: () => void;
    onQuestionUpdated?: (updatedQuestion: Question) => void;
}

const AXIS_LOCK_THRESHOLD_PX = 8;
const VERTICAL_BIAS_RATIO = 1.15;
const EDGE_RUBBER_BAND_FACTOR = 0.28;
const COMMIT_WIDTH_RATIO = 0.2;
const FLICK_VELOCITY_PX_PER_MS = 0.4;
const TRANSITION_DURATION_MS = 260;
const TRANSITION_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

const mapLegacyFilterToCriteria = (
    initialFilter?: SolutionFilterMode
): SolutionFilterCriteria => {
    if (!initialFilter || initialFilter === 'all') return EMPTY_SOLUTION_FILTER;
    if (initialFilter === 'overtime') {
        return { statuses: [], onlyOvertime: true };
    }
    if (
        initialFilter === 'fast_correct' ||
        initialFilter === 'slow_correct' ||
        initialFilter === 'fast_wrong' ||
        initialFilter === 'slow_wrong'
    ) {
        return { statuses: [], onlyOvertime: false, paceQuadrant: initialFilter };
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

const prefersReducedMotion = (): boolean =>
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const UnifiedSolutionViewerView: React.FC<UnifiedSolutionViewerViewProps> = ({
    sessionKey,
    title,
    questions,
    userAnswers,
    timeSpentSecondsByQId,
    totalMarks,
    negativeMarks = 0,
    passingMarks = 0,
    sections,
    paperLabelByQId,
    selectedLanguageTrack = null,
    test = null,
    peerStatsByQId = {},
    showPeerStats = true,
    testId = null,
    attemptId = null,
    initialQuestionId,
    initialFilter,
    initialLanguage,
    onBack,
    onQuestionUpdated,
}) => {
    const { user, isAdmin } = useAuth();
    const userId = user?.id ?? '';

    const setHideGlobalFooter = useLayoutStore((s) => s.setHideGlobalFooter);
    const zoomLevel = useSettingsStore((s) => s.learningZoomLevel ?? 0.8);
    const setStoredZoomLevel = useSettingsStore((s) => s.setLearningZoomLevel);
    const adjustZoomLevel = useCallback(
        (delta: number) => {
            triggerHaptic('light');
            const next = Math.round(Math.min(1.6, Math.max(0.7, zoomLevel + delta)) * 10) / 10;
            setStoredZoomLevel(next);
        },
        [setStoredZoomLevel, zoomLevel]
    );
    const { showToast } = useNotification();
    const bookmarks = useBookmarkStore((s) => s.bookmarks);
    const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark);
    const loadBookmarks = useBookmarkStore((s) => s.loadBookmarks);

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

    const [feedbackByQId, setFeedbackByQId] = useState<Record<string, boolean>>(() =>
        userId ? getCachedQuestionSolutionFeedbackSnapshot(userId) : {}
    );

    useEffect(() => {
        let cancelled = false;
        if (!userId || questions.length === 0) return;
        fetchQuestionSolutionFeedback(
            userId,
            questions.map((q) => q.id)
        )
            .then((fb) => {
                if (!cancelled) {
                    setFeedbackByQId((prev) => ({ ...prev, ...fb }));
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [questions, userId]);

    const [filterCriteria, setFilterCriteria] = useState<SolutionFilterCriteria>(() =>
        mapLegacyFilterToCriteria(initialFilter)
    );
    const [languageMode, setLanguageMode] = useState<SolutionLanguageMode>(
        initialLanguage ?? 'bilingual'
    );
    const [activeQuestionId, setActiveQuestionId] = useState<string | null>(
        initialQuestionId ?? null
    );
    const [isFiltersOpen, setIsFiltersOpen] = useState<boolean>(false);
    const [isDrawerOpen, setIsDrawerOpen] = useState<boolean>(false);
    const [isReportOpen, setIsReportOpen] = useState<boolean>(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
    const [isAiExportOpen, setIsAiExportOpen] = useState<boolean>(false);
    const [reportedQuestionIds, setReportedQuestionIds] = useState<Record<string, boolean>>({});
    const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

    // Session-only Temporary Reattempt & Collapse States (NEVER written to DB/localStorage)
    const [isReattemptMode, setIsReattemptMode] = useState<boolean>(false);
    const [tempReattemptAnswers, setTempReattemptAnswers] = useState<Record<string, string>>({});
    const [reattemptRevealedByQ, setReattemptRevealedByQ] = useState<Record<string, boolean>>({});
    const [solutionCollapsedByQ, setSolutionCollapsedByQ] = useState<Record<string, boolean>>({});
    const [collapsedPassageKeys, setCollapsedPassageKeys] = useState<Record<string, boolean>>({});
    const [peekedDistractorsByQ, setPeekedDistractorsByQ] = useState<
        Record<string, Record<number, boolean>>
    >({});
    const [submittingVoteForQ, setSubmittingVoteForQ] = useState<string | null>(null);

    const handleToggleDistractorPeek = useCallback((questionId: string, optionIdx: number) => {
        triggerHaptic('selection');
        setPeekedDistractorsByQ((prev) => {
            const currentForQ = prev[questionId] ?? {};
            return {
                ...prev,
                [questionId]: {
                    ...currentForQ,
                    [optionIdx]: !currentForQ[optionIdx],
                },
            };
        });
    }, []);

    const handleTogglePassageCollapse = useCallback((passageKey: string) => {
        triggerHaptic('light');
        setCollapsedPassageKeys((prev) => ({
            ...prev,
            [passageKey]: !prev[passageKey],
        }));
    }, []);

    useEffect(() => {
        setIsReattemptMode(false);
        setTempReattemptAnswers({});
        setReattemptRevealedByQ({});
        setSolutionCollapsedByQ({});
        setCollapsedPassageKeys({});
        setPeekedDistractorsByQ({});
        setReportedQuestionIds({});
        setZoomedImageUrl(null);
    }, [sessionKey]);

    const isMountedRef = useRef<boolean>(true);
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

    const hasTimingBaseline = useMemo(
        () =>
            Object.values(peerStatsByQId).some(
                (stat) => stat?.avg_time_seconds != null && Number(stat.avg_time_seconds) > 0
            ),
        [peerStatsByQId]
    );

    const realStatusByQId = useMemo(() => {
        const map = new Map<string, 'correct' | 'incorrect' | 'unanswered' | 'deleted'>();
        for (const q of questions) {
            const key = resolveQuestionOptionKeyV4(q);
            if (key.isDeleted) {
                map.set(q.id, 'deleted');
                continue;
            }
            const ans = userAnswers[q.id];
            const hasAns = Boolean(ans && String(ans).trim() !== '');
            if (!hasAns) {
                map.set(q.id, 'unanswered');
            } else {
                map.set(q.id, key.isAnswerCorrect(ans) ? 'correct' : 'incorrect');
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

    const scoreSummary = useMemo(
        () =>
            computePreparedMockScore({
                questions,
                answers: userAnswers,
                totalMarks,
                negativeMarks,
                passingMarks,
                test,
                selectedLanguageTrack,
            }),
        [negativeMarks, passingMarks, questions, selectedLanguageTrack, test, totalMarks, userAnswers]
    );

    const globalIndexById = useMemo(() => {
        const map = new Map<string, number>();
        questions.forEach((q, idx) => map.set(q.id, idx));
        return map;
    }, [questions]);

    const sectionTitleById = useMemo(() => {
        const map = new Map<string, string>();
        if (Array.isArray(sections)) {
            for (const sec of sections) {
                for (const qId of sec.questionIds) {
                    map.set(qId, sec.shortTitle || sec.title);
                }
            }
        }
        return map;
    }, [sections]);

    const filterCounts = useMemo<SolutionFilterCounts>(() => {
        let correct = 0;
        let incorrect = 0;
        let overtime = 0;
        let unanswered = 0;
        let saved = 0;
        for (const q of questions) {
            if (isQuestionSaved(q)) saved += 1;
            const key = resolveQuestionOptionKeyV4(q);
            if (!key.isDeleted) {
                const ans = userAnswers[q.id];
                const hasAnswered = Boolean(ans && String(ans).trim() !== '');
                if (!hasAnswered) {
                    unanswered += 1;
                } else if (key.isAnswerCorrect(ans)) {
                    correct += 1;
                } else {
                    incorrect += 1;
                }
            }
            const userSecs = timeSpentSecondsByQId[q.id];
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
    }, [isQuestionSaved, peerStatsByQId, questions, timeSpentSecondsByQId, userAnswers]);

    const filteredQuestions = useMemo(() => {
        const { statuses, onlyOvertime, paceQuadrant } = filterCriteria;
        if (statuses.length === 0 && !onlyOvertime && !paceQuadrant) return questions;

        return questions.filter((q) => {
            if (
                paceQuadrant &&
                classifyQuestionPace({
                    selectedAnswer: userAnswers[q.id],
                    correctAnswer: q.correct,
                    userSeconds: timeSpentSecondsByQId[q.id],
                    avgSeconds: peerStatsByQId[q.id]?.avg_time_seconds,
                }) !== paceQuadrant
            ) {
                return false;
            }
            if (
                onlyOvertime &&
                !isQuestionOvertime(
                    timeSpentSecondsByQId[q.id],
                    peerStatsByQId[q.id]?.avg_time_seconds
                )
            ) {
                return false;
            }
            if (statuses.length === 0) return true;

            const key = resolveQuestionOptionKeyV4(q);
            const ans = userAnswers[q.id];
            const hasAnswered = Boolean(ans && String(ans).trim() !== '');
            const isCorrect = !key.isDeleted && hasAnswered && key.isAnswerCorrect(ans);

            return statuses.some((st) => {
                if (st === 'saved') return isQuestionSaved(q);
                if (st === 'correct') return isCorrect;
                if (st === 'incorrect') return !key.isDeleted && hasAnswered && !isCorrect;
                if (st === 'unanswered') return !key.isDeleted && !hasAnswered;
                return false;
            });
        });
    }, [
        filterCriteria,
        isQuestionSaved,
        peerStatsByQId,
        questions,
        timeSpentSecondsByQId,
        userAnswers,
    ]);

    const filteredQuestionIdSet = useMemo(
        () => new Set(filteredQuestions.map((q) => q.id)),
        [filteredQuestions]
    );

    const activeFilterCount =
        filterCriteria.statuses.length +
        (filterCriteria.onlyOvertime ? 1 : 0) +
        (filterCriteria.paceQuadrant ? 1 : 0);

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

    useEffect(() => {
        if (filteredQuestions.length === 0) return;
        if (!activeQuestionId || !filteredQuestions.some((q) => q.id === activeQuestionId)) {
            setActiveQuestionId(filteredQuestions[0].id);
        }
    }, [activeQuestionId, filteredQuestions]);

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

    useEffect(() => {
        tagHorizontalScrollRegions(activePanelRef.current);
    }, [
        activeQuestion?.id,
        languageMode,
        isReattemptMode,
        tempReattemptAnswers,
        reattemptRevealedByQ,
    ]);

    usePreloadQuestionDiagrams([nextQuestion, prevQuestion], {
        includeExplanation: true,
    });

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

    const isActiveSlideRevealed = Boolean(
        activeQuestion &&
            (!isReattemptMode ||
                Boolean(tempReattemptAnswers[activeQuestion.id]?.trim()) ||
                reattemptRevealedByQ[activeQuestion.id])
    );

    useExamKeyboardShortcuts({
        disabled:
            isFiltersOpen ||
            isDrawerOpen ||
            isReportOpen ||
            isEditModalOpen ||
            isAiExportOpen ||
            Boolean(zoomedImageUrl) ||
            !activeQuestion,
        optionCount: activeQuestion?.options?.length ?? 0,
        onSelectOption: (optIdx) => {
            if (!activeQuestion || !isReattemptMode || isActiveSlideRevealed) return;
            const candidate = activeQuestion.options?.[optIdx];
            if (candidate !== undefined) {
                handleSelectTempOption(activeQuestion.id, candidate);
            }
        },
        onNext: handleGoNext,
        onPrev: handleGoPrev,
        onMark: () => {
            triggerHaptic('light');
            setIsDrawerOpen((prev) => !prev);
        },
        onBookmark: () => {
            if (activeQuestion) {
                handleToggleSaveQuestion(activeQuestion);
            }
        },
    });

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
        if (e.touches.length !== 1 || isAnimatingRef.current || isEditModalOpen) return;
        if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
                swipeRef.current = null;
                return;
            }
        }
        const target = e.target as HTMLElement | null;
        const hasHorizontalOverflow = isHorizontalScrollTarget(e.target);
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
        if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed && sel.toString().trim().length > 0) {
                swipeRef.current = null;
                if (trackRef.current) {
                    trackRef.current.style.transition = 'none';
                    trackRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
                }
                return;
            }
        }

        const rawDx = e.touches[0].clientX - st.startX;
        const rawDy = e.touches[0].clientY - st.startY;
        st.dx = rawDx;
        st.dy = rawDy;

        if (!st.locked) {
            if (
                Math.abs(rawDx) < AXIS_LOCK_THRESHOLD_PX &&
                Math.abs(rawDy) < AXIS_LOCK_THRESHOLD_PX
            ) {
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
            (dx <= -width * COMMIT_WIDTH_RATIO ||
                (dx < -24 && velocity <= -FLICK_VELOCITY_PX_PER_MS));

        const shouldGoPrev =
            hasHorizontalIntent &&
            Boolean(prevQuestion) &&
            (dx >= width * COMMIT_WIDTH_RATIO ||
                (dx > 24 && velocity >= FLICK_VELOCITY_PX_PER_MS));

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

    const marksPerQ = scoreSummary.marksPerQuestion;
    const negMarks = scoreSummary.negativeMarks;

    const getRealAttemptStatus = (q: Question): 'correct' | 'incorrect' | 'unanswered' | 'deleted' => {
        const cached = realStatusByQId.get(q.id);
        if (cached) return cached;
        const key = resolveQuestionOptionKeyV4(q);
        if (key.isDeleted) return 'deleted';
        const ans = userAnswers[q.id];
        const hasAns = Boolean(ans && String(ans).trim() !== '');
        if (!hasAns) return 'unanswered';
        return key.isAnswerCorrect(ans) ? 'correct' : 'incorrect';
    };

    const getAttemptCircleClasses = (status: 'correct' | 'incorrect' | 'unanswered' | 'deleted'): string => {
        if (status === 'deleted') return 'bg-slate-300 dark:bg-slate-600 text-slate-800 dark:text-slate-100';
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
            !isReattemptMode || Boolean(tempAns && tempAns.trim() !== '') || manualReveal;

        const isSolutionExpanded = isRevealed && !solutionCollapsedByQ[q.id];

        const saved = isQuestionSaved(q);
        const reported = Boolean(reportedQuestionIds[q.id]);
        const peerStat = peerStatsByQId[q.id];
        const userTime = timeSpentSecondsByQId[q.id];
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
                ? 'Pace baseline collecting'
                : undefined;

        const positiveCls =
            realStatus === 'correct'
                ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                : 'text-slate-400 dark:text-slate-500 font-medium';
        const negativeCls =
            realStatus === 'incorrect'
                ? 'text-rose-600 dark:text-rose-400 font-bold'
                : 'text-slate-400 dark:text-slate-500 font-medium';

        const optionKey = resolveQuestionOptionKeyV4(q);
        const subjectMeta = getSubjectAccent(q.subject ?? q.classification?.subject);
        const effectiveLangMode = q.render_meta?.lang_mode ?? subjectMeta.defaultLangMode;
        const rationaleUiLang: UiLangMode =
            languageMode === 'english' ? 'en' : languageMode === 'hindi' ? 'hi' : 'bilingual';
        const correctOptIndices = optionKey.isDeleted
            ? []
            : q.options.reduce<number[]>((acc, opt, idx) => {
                  if (optionKey.isAnswerCorrect(opt)) acc.push(idx);
                  return acc;
              }, []);
        const correctOptIdx = correctOptIndices[0] ?? -1;
        const correctOptionNumber = correctOptIdx >= 0 ? correctOptIdx + 1 : null;
        const firstCorrectOptionId =
            correctOptIdx >= 0 ? (String.fromCharCode(97 + correctOptIdx) as OptionIdV4) : null;
        const inlineWhyCorrect =
            isRevealed && !optionKey.isDeleted
                ? resolveInlineWhyCorrect(q, firstCorrectOptionId, rationaleUiLang, effectiveLangMode)
                : { value: null, sourcedFromV4Hook: false, sourcedFromV3Summary: false };
        const whyCorrectParts = inlineWhyCorrect.value
            ? getBiTextParts(inlineWhyCorrect.value, rationaleUiLang, effectiveLangMode, false)
            : { primary: '', secondary: null };
        const correctOptionLetter = optionKey.isDeleted
            ? 'Deleted by Board'
            : correctOptIndices.length > 0
              ? correctOptIndices
                    .map((idx) => SOLUTION_OPTION_LETTERS[idx] ?? String(idx + 1))
                    .join(', ')
              : null;
        const paperLabel =
            paperLabelByQId?.[q.id] ||
            q.paper_label ||
            (typeof q.paper_question_no === 'number' && q.paper_question_no > 0
                ? `Q.${q.paper_question_no}`
                : null);
        const partShortTitle = sectionTitleById.get(q.id);
        const langView = resolveQuestionLanguagePresentation(q, languageMode);
        const {
            showEnglishStem,
            showHindiStem,
            activePassage,
            englishStemText,
            hindiStemText,
            englishExplanationCueLabel,
            getOptionDisplay,
        } = langView;
        const isPassageCollapsed = activePassage
            ? Boolean(collapsedPassageKeys[activePassage.passageKey])
            : false;
        const helpfulVote = typeof feedbackByQId[q.id] === 'boolean' ? feedbackByQId[q.id] : null;

        const stemBlock = (
            <div
                style={{ fontSize: `${zoomLevel}rem` }}
                className={
                    activePassage
                        ? 'pb-4 space-y-2.5 border-b border-slate-100 dark:border-slate-800 transition-all duration-200 ease-out'
                        : 'px-4 pb-4 space-y-2.5 border-b border-slate-100 dark:border-slate-800 transition-all duration-200 ease-out'
                }
            >
                <div className="space-y-2.5 selectable-text">
                    {showEnglishStem && (
                        <div
                            data-testid={
                                activePassage && isActiveSlide ? 'passage-question-stem' : undefined
                            }
                            className={
                                activePassage
                                    ? 'text-[1em] text-slate-950 dark:text-white font-bold leading-relaxed'
                                    : 'text-[1em] text-slate-900 dark:text-slate-100 leading-relaxed'
                            }
                        >
                            <MarkdownRenderer
                                content={formatQuestionText(englishStemText)}
                                className={activePassage ? PASSAGE_STEM_MARKDOWN_CLASS : undefined}
                            />
                        </div>
                    )}

                    {showHindiStem && q.question_hi && (
                        <div
                            lang="hi"
                            data-testid={
                                activePassage && !showEnglishStem && isActiveSlide
                                    ? 'passage-question-stem'
                                    : undefined
                            }
                            className={
                                activePassage
                                    ? 'text-[1em] text-slate-950 dark:text-white font-bold leading-relaxed'
                                    : `leading-relaxed ${
                                          !showEnglishStem || languageMode === 'hindi'
                                              ? 'text-[1em] text-slate-900 dark:text-slate-100'
                                              : 'text-[0.94em] text-slate-700 dark:text-slate-300 pt-1 border-t border-dashed border-slate-100 dark:border-slate-800'
                                      }`
                            }
                        >
                            <MarkdownRenderer
                                content={formatQuestionText(hindiStemText)}
                                className={activePassage ? PASSAGE_STEM_MARKDOWN_CLASS : undefined}
                            />
                        </div>
                    )}
                </div>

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
        );

        const optionsAndSolutionBlock = (
            <>
                <div
                    style={{ fontSize: `${zoomLevel}rem` }}
                    className={
                        activePassage
                            ? 'py-4 px-3 rounded-xl bg-slate-50/75 dark:bg-slate-900/40 space-y-2.5 transition-all duration-200 ease-out'
                            : 'px-4 py-4 bg-slate-50/75 dark:bg-slate-900/40 space-y-2.5 transition-all duration-200 ease-out'
                    }
                >
                    {q.options.map((opt, idx) => {
                        const optionLetter = SOLUTION_OPTION_LETTERS[idx] ?? String(idx + 1);
                        const hindiOpt = q.options_hi?.[idx];
                        const { showEnglishOption, showHindiOption } = getOptionDisplay(opt, hindiOpt);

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
                                    <span
                                        aria-hidden="true"
                                        className="w-6 h-6 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-extrabold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center shrink-0 mt-0.5"
                                    >
                                        {optionLetter}
                                    </span>
                                    <div className="min-w-0 flex-1 space-y-1 text-[1em] text-slate-900 dark:text-slate-100 leading-snug">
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
                                                        ? 'text-[0.92em] text-slate-600 dark:text-slate-400'
                                                        : 'text-[1em] text-slate-900 dark:text-slate-100'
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

                        const isCorrectOpt = !optionKey.isDeleted && optionKey.isAnswerCorrect(opt);
                        const displayedChoice = isReattemptMode ? tempAns : realAns;
                        const isSelectedOpt =
                            !optionKey.isDeleted &&
                            Boolean(displayedChoice) &&
                            String(displayedChoice).trim().toLowerCase() ===
                                String(opt).trim().toLowerCase();
                        const isSelectedWrong = isSelectedOpt && !isCorrectOpt;
                        const optId = String.fromCharCode(97 + idx) as OptionIdV4;
                        const whyWrong =
                            !isCorrectOpt && !optionKey.isDeleted
                                ? q.options_why_wrong?.[optId] ?? null
                                : null;
                        const whyWrongParts = whyWrong
                            ? getBiTextParts(whyWrong, rationaleUiLang, effectiveLangMode, false)
                            : { primary: '', secondary: null };
                        const isPeekOpen = Boolean(peekedDistractorsByQ[q.id]?.[idx]);
                        const rationaleVisibility = resolveOptionRationaleVisibility({
                            isAnswered: true,
                            isMockMode: false,
                            isDeleted: optionKey.isDeleted,
                            isCorrect: isCorrectOpt,
                            isSelected: isSelectedOpt,
                            hasWhyCorrect: Boolean(whyCorrectParts.primary),
                            hasWhyWrong: Boolean(whyWrongParts.primary),
                            isPeekOpen,
                        });
                        const peekCueLabel =
                            rationaleUiLang === 'hi'
                                ? isPeekOpen
                                    ? 'छिपाएँ'
                                    : 'क्यों गलत?'
                                : isPeekOpen
                                  ? 'Hide'
                                  : 'Why wrong?';

                        const rowCls = isCorrectOpt
                            ? 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-400/90 dark:border-emerald-700 text-slate-900 dark:text-emerald-50'
                            : isSelectedWrong
                              ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-400/90 dark:border-rose-700 text-slate-900 dark:text-rose-50'
                              : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-200';

                        const letterBadgeCls = isCorrectOpt
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : isSelectedWrong
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300';

                        const cardInner = (
                            <>
                                <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-start gap-3 min-w-0 flex-1 selectable-text">
                                        <span
                                            aria-hidden="true"
                                            className={`w-6 h-6 rounded-md border text-xs font-extrabold inline-flex items-center justify-center shrink-0 mt-0.5 ${letterBadgeCls}`}
                                        >
                                            {optionLetter}
                                        </span>
                                        <div className="min-w-0 flex-1 space-y-1 text-[1em] leading-snug">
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
                                                            ? 'text-[0.92em] text-slate-600 dark:text-slate-400'
                                                            : 'text-[1em]'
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
                                    {rationaleVisibility.canPeekWrong && (
                                        <span
                                            data-testid={
                                                isActiveSlide
                                                    ? `solution-peek-toggle-${idx}`
                                                    : undefined
                                            }
                                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[0.72em] font-semibold text-slate-600 dark:text-slate-300 shrink-0 select-none"
                                        >
                                            <span>{peekCueLabel}</span>
                                            <ChevronDown
                                                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                                                    isPeekOpen ? 'rotate-180' : ''
                                                }`}
                                                aria-hidden="true"
                                            />
                                        </span>
                                    )}
                                </div>

                                {rationaleVisibility.showWhyCorrect && whyCorrectParts.primary && (
                                    <div
                                        data-testid={
                                            isActiveSlide ? `solution-why-correct-${idx}` : undefined
                                        }
                                        className="mt-2.5 pt-2 border-t border-emerald-200/80 dark:border-emerald-800/60 text-emerald-950/90 dark:text-emerald-100/95 text-[0.84em] leading-relaxed selectable-text"
                                    >
                                        <MarkdownRenderer
                                            content={whyCorrectParts.primary}
                                            className="!text-current [&_p]:mb-0"
                                        />
                                        {whyCorrectParts.secondary && (
                                            <div
                                                lang="hi"
                                                className="mt-1 text-[0.8em] leading-[1.68] opacity-90"
                                            >
                                                <MarkdownRenderer
                                                    content={whyCorrectParts.secondary}
                                                    className="!text-current [&_p]:mb-0"
                                                />
                                            </div>
                                        )}
                                    </div>
                                )}

                                {rationaleVisibility.showWhyWrong && whyWrongParts.primary && (
                                    <div
                                        data-testid={
                                            isActiveSlide ? `solution-why-wrong-${idx}` : undefined
                                        }
                                        className={`mt-2.5 pt-2 border-t text-[0.84em] leading-relaxed selectable-text ${
                                            isSelectedWrong
                                                ? 'border-rose-200/80 dark:border-rose-800/60 text-rose-900/90 dark:text-rose-200/90'
                                                : 'border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300'
                                        }`}
                                    >
                                        <MarkdownRenderer
                                            content={whyWrongParts.primary}
                                            className="!text-current [&_p]:mb-0"
                                        />
                                        {whyWrongParts.secondary && (
                                            <div
                                                lang="hi"
                                                className="mt-1 text-[0.8em] leading-[1.68] opacity-85"
                                            >
                                                <MarkdownRenderer
                                                    content={whyWrongParts.secondary}
                                                    className="!text-current [&_p]:mb-0"
                                                />
                                            </div>
                                        )}
                                    </div>
                                )}
                            </>
                        );

                        if (rationaleVisibility.canPeekWrong) {
                            return (
                                <button
                                    key={idx}
                                    type="button"
                                    tabIndex={isActiveSlide ? 0 : -1}
                                    aria-expanded={isPeekOpen}
                                    data-testid={
                                        isActiveSlide ? `solution-option-card-${idx}` : undefined
                                    }
                                    onClick={() => handleToggleDistractorPeek(q.id, idx)}
                                    className={`w-full min-h-[52px] px-3.5 py-3.5 rounded-xl border text-left transition-all active:scale-[0.99] touch-manipulation cursor-pointer hover:border-slate-300 dark:hover:border-slate-600 ${rowCls} ${
                                        isPeekOpen ? '' : 'opacity-85 hover:opacity-100'
                                    }`}
                                >
                                    {cardInner}
                                </button>
                            );
                        }

                        return (
                            <div
                                key={idx}
                                data-testid={isActiveSlide ? `solution-option-card-${idx}` : undefined}
                                className={`w-full min-h-[52px] px-3.5 py-3.5 rounded-xl border ${rowCls}`}
                            >
                                {cardInner}
                            </div>
                        );
                    })}
                </div>

                {!isRevealed ? (
                    <div
                        className={
                            activePassage
                                ? 'pt-3.5 pb-6 space-y-3 bg-white dark:bg-slate-950'
                                : 'px-4 pt-3.5 pb-6 space-y-3 bg-white dark:bg-slate-950'
                        }
                    >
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
                        <div
                            data-testid={isActiveSlide ? 'solution-summary-bar' : undefined}
                            className={
                                activePassage
                                    ? 'py-3.5 bg-white dark:bg-slate-950 border-t border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-sm'
                                    : 'px-4 py-3.5 bg-white dark:bg-slate-950 border-t border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-sm'
                            }
                        >
                            <div className="font-bold text-slate-900 dark:text-white selectable-text">
                                Correct Answer Is:{' '}
                                <span className="font-extrabold">
                                    {correctOptionLetter ?? String(q.correct ?? '')}
                                </span>
                            </div>
                            {showPeerStats && (
                                <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium tabular-nums">
                                    {peerStat?.correct_percentage != null
                                        ? `${peerStat.correct_percentage}% got this right`
                                        : 'Peer stats collecting'}
                                </div>
                            )}
                        </div>

                        {isSolutionExpanded && isActiveSlide && (
                            <div
                                data-testid={
                                    isActiveSlide ? 'solution-explanation-section' : undefined
                                }
                                className="bg-white dark:bg-slate-950"
                            >
                                <div className={activePassage ? 'pt-4 pb-5 space-y-4' : 'px-4 pt-4 pb-5 space-y-4'}>
                                    <div className="flex items-center justify-between gap-2">
                                        <h2 className="text-xs font-extrabold tracking-wider uppercase text-slate-600 dark:text-slate-400">
                                            SOLUTION
                                        </h2>
                                        <button
                                            type="button"
                                            tabIndex={isActiveSlide ? 0 : -1}
                                            data-testid={
                                                isActiveSlide ? 'solution-header-collapse-btn' : undefined
                                            }
                                            onClick={() => {
                                                triggerHaptic('light');
                                                setSolutionCollapsedByQ((prev) => ({
                                                    ...prev,
                                                    [q.id]: !prev[q.id],
                                                }));
                                            }}
                                            className="min-h-[44px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 text-xs font-bold hover:bg-indigo-50 dark:hover:bg-indigo-950/30 active:scale-95 transition-all touch-manipulation cursor-pointer"
                                        >
                                            Hide
                                        </button>
                                    </div>

                                    {(q.explanation || hasV4Explanation(q)) && (
                                        <QuizExplanation
                                            question={q}
                                            explanation={q.explanation}
                                            zoomLevel={zoomLevel}
                                            languageMode={languageMode}
                                            questionId={q.id}
                                            imageUrl={q.explanation_image_url}
                                            showAdminUpload={false}
                                            onImageClick={setZoomedImageUrl}
                                            hideHook={inlineWhyCorrect.sourcedFromV4Hook}
                                            hideSummary={inlineWhyCorrect.sourcedFromV3Summary}
                                        />
                                    )}

                                    {!hasV4Explanation(q) &&
                                        (languageMode === 'bilingual' || languageMode === 'hindi') &&
                                        (q as any).explanation_hi && (
                                            <div className="p-3.5 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/50 dark:border-amber-900/40 text-slate-800 dark:text-slate-200 text-sm leading-relaxed selectable-text">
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

                                <div
                                    className={
                                        activePassage
                                            ? 'py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3'
                                            : 'px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3'
                                    }
                                >
                                    <span className="text-sm text-slate-500 dark:text-slate-400 font-medium">
                                        Was this solution helpful?
                                    </span>
                                    <div className="flex items-center gap-1">
                                        <button
                                            type="button"
                                            tabIndex={isActiveSlide ? 0 : -1}
                                            data-testid={
                                                isActiveSlide
                                                    ? 'solution-helpful-yes-btn'
                                                    : undefined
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
                                                isActiveSlide
                                                    ? 'solution-helpful-no-btn'
                                                    : undefined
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

                                {isActiveSlide && (
                                    <div className={activePassage ? 'pb-4' : 'px-4 pb-4'}>
                                        <SolutionAskAiCard
                                            question={q}
                                            correctOptionNumber={correctOptionNumber}
                                            languageMode={languageMode}
                                            userSelectedAnswer={
                                                isReattemptMode ? (tempAns ?? realAns ?? null) : (realAns ?? null)
                                            }
                                        />
                                    </div>
                                )}
                            </div>
                        )}

                        <div
                            className={
                                activePassage
                                    ? 'py-4 bg-white dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800'
                                    : 'px-4 py-4 bg-white dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800'
                            }
                        >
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
            </>
        );

        return (
            <div
                aria-hidden={!isActiveSlide}
                className={isActiveSlide ? 'w-full' : 'w-full pointer-events-none select-none'}
            >
                <div className={activePassage ? 'mx-auto w-full max-w-6xl' : 'w-full'}>
                    <div className="px-4 pt-3 pb-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span
                                data-testid={isActiveSlide ? 'question-meta-circle' : undefined}
                                className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-xs font-bold shrink-0 tabular-nums ${getAttemptCircleClasses(
                                    realStatus
                                )}`}
                            >
                                {gNum}
                            </span>

                            {paperLabel && paperLabel !== `Q.${gNum}` && (
                                <span
                                    data-testid={isActiveSlide ? 'solution-paper-label' : undefined}
                                    className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/70 text-[11px] font-extrabold text-indigo-700 dark:text-indigo-300 shrink-0"
                                >
                                    {paperLabel}
                                </span>
                            )}

                            {partShortTitle && (
                                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                                    {partShortTitle}
                                </span>
                            )}

                            <div
                                data-testid={isActiveSlide ? 'solution-pace-indicator' : undefined}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums shrink-0"
                                title={overtime ? 'Overtime vs average pace' : paceLabel}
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

                            {englishExplanationCueLabel && (
                                <span
                                    data-testid={
                                        isActiveSlide ? 'english-explanation-cue-badge' : undefined
                                    }
                                    className="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800/60 text-[10px] font-bold text-sky-700 dark:text-sky-300 whitespace-nowrap shrink-0"
                                >
                                    {englishExplanationCueLabel}
                                </span>
                            )}
                        </div>

                        <div className="flex items-center shrink-0">
                            {isAdmin && (
                                <button
                                    type="button"
                                    tabIndex={isActiveSlide ? 0 : -1}
                                    onClick={() => {
                                        if (!isActiveSlide) return;
                                        triggerHaptic('light');
                                        setIsEditModalOpen(true);
                                    }}
                                    aria-label="Edit Question"
                                    title="Edit Question"
                                    data-testid={isActiveSlide ? 'solution-admin-edit-btn' : undefined}
                                    className="min-h-[44px] min-w-[44px] px-2 sm:px-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 shadow-xs active:scale-95 transition-all touch-manipulation cursor-pointer shrink-0 mr-1"
                                >
                                    <Edit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span className="hidden sm:inline">Edit</span>
                                </button>
                            )}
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

                    {activePassage ? (
                        <div
                            className={
                                !isPassageCollapsed
                                    ? 'px-4 pt-2 pb-4 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start space-y-4 lg:space-y-0'
                                    : 'px-4 pt-2 pb-4 space-y-4'
                            }
                        >
                            <div
                                className={
                                    !isPassageCollapsed ? 'lg:col-span-6 min-w-0' : 'min-w-0'
                                }
                            >
                                <PassageReaderPanel
                                    parsed={activePassage}
                                    isCollapsed={isPassageCollapsed}
                                    onToggleCollapse={() =>
                                        handleTogglePassageCollapse(activePassage.passageKey)
                                    }
                                    layoutVariant={
                                        !isPassageCollapsed ? 'split-aside' : 'inline-sticky'
                                    }
                                    desktopStickyTopClass="lg:top-4"
                                    collapsedStickyTopClass="top-0"
                                    isActiveSlide={isActiveSlide}
                                    themeTone="indigo"
                                />
                            </div>
                            <div
                                className={
                                    !isPassageCollapsed
                                        ? 'lg:col-span-6 min-w-0 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-5 space-y-3'
                                        : 'min-w-0 space-y-3'
                                }
                            >
                                <PassageStemDivider
                                    className={!isPassageCollapsed ? 'lg:hidden mt-0' : 'mt-0'}
                                />
                                {stemBlock}
                                {optionsAndSolutionBlock}
                            </div>
                        </div>
                    ) : (
                        <>
                            {stemBlock}
                            {optionsAndSolutionBlock}
                        </>
                    )}
                </div>
            </div>
        );
    };

    return (
        <div
            data-testid="dedicated-solution-page"
            className="h-[100dvh] w-full bg-white dark:bg-slate-950 flex flex-col overflow-hidden"
        >
            <header className="shrink-0 z-30 w-full bg-slate-900 text-white pt-[env(safe-area-inset-top)]">
                <div className="w-full h-14 px-1.5 sm:px-3 flex items-center justify-between gap-1.5">
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            onBack();
                        }}
                        aria-label="Back to solutions list"
                        className="min-h-[44px] min-w-[44px] rounded-xl text-white hover:bg-white/10 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer shrink-0"
                    >
                        <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                    </button>

                    <h1 className="flex-1 min-w-0 text-sm sm:text-base font-bold text-white truncate">
                        {title}
                    </h1>

                    <div className="flex items-center shrink-0">
                        <button
                            type="button"
                            onClick={() => adjustZoomLevel(-0.1)}
                            disabled={zoomLevel <= 0.7}
                            aria-label="Zoom out solution text"
                            title="Zoom out text"
                            data-testid="solution-zoom-out-btn"
                            className="min-h-[44px] min-w-[44px] rounded-xl text-white hover:bg-white/10 disabled:opacity-40 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <ZoomOut className="w-[18px] h-[18px]" aria-hidden="true" />
                        </button>

                        <button
                            type="button"
                            onClick={() => adjustZoomLevel(0.1)}
                            disabled={zoomLevel >= 1.6}
                            aria-label="Zoom in solution text"
                            title="Zoom in text"
                            data-testid="solution-zoom-in-btn"
                            className="min-h-[44px] min-w-[44px] rounded-xl text-white hover:bg-white/10 disabled:opacity-40 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <ZoomIn className="w-[18px] h-[18px]" aria-hidden="true" />
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setIsAiExportOpen(true);
                            }}
                            aria-label="Export test for AI analysis"
                            title="Export for AI (.txt)"
                            data-testid="solution-export-ai-btn"
                            className="min-h-[44px] min-w-[44px] rounded-xl text-white hover:bg-white/10 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <Download className="w-[18px] h-[18px]" aria-hidden="true" />
                        </button>

                        <button
                            type="button"
                            onClick={handleCycleLanguage}
                            aria-label={`Switch solution language (current: ${languageMode})`}
                            title={`Language: ${languageMode}`}
                            data-testid="solution-language-toggle"
                            className="min-h-[44px] min-w-[44px] px-2 rounded-xl text-white hover:bg-white/10 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <span
                                aria-hidden="true"
                                className="inline-flex items-center border border-white/80 rounded px-1.5 py-0.5 text-[10px] font-extrabold leading-none tracking-tight whitespace-nowrap"
                            >
                                {languageMode === 'bilingual'
                                    ? 'EN+हिं'
                                    : languageMode === 'english'
                                      ? 'EN'
                                      : 'हिं'}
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

            <div className="shrink-0 z-20 w-full bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-stretch">
                <div
                    data-h-rail="true"
                    data-testid="solution-number-strip"
                    role="navigation"
                    aria-label="Question numbers"
                    className="flex-1 min-w-0 flex items-stretch gap-1 px-2 overflow-x-auto hide-scrollbar mf-h-rail mf-touch-pan-both overscroll-x-contain"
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
                                style={{
                                    contentVisibility: 'auto',
                                    containIntrinsicSize: '44px 46px',
                                }}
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

            <KeyboardAwareBottomBar
                hasGlobalFooter={false}
                fullWidth
                className="z-30 shadow-none bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-4 py-2"
            >
                <div className="w-full flex items-center justify-between gap-3">
                    <div className="min-w-0 flex flex-col">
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
                        {isReattemptMode && (
                            <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 -mt-1.5 pb-1">
                                Practice locally — original result unchanged
                            </span>
                        )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                        <button
                            type="button"
                            disabled={!prevQuestion}
                            onClick={handleGoPrev}
                            aria-label="Previous question"
                            title="Previous question (P / ←)"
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
                            title="Next question (N / →)"
                            data-testid="solution-next-btn"
                            className="w-11 h-11 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 dark:disabled:bg-indigo-900/60 text-white inline-flex items-center justify-center shadow-sm active:scale-95 transition-all disabled:cursor-not-allowed touch-manipulation cursor-pointer"
                        >
                            <ArrowRight className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            </KeyboardAwareBottomBar>

            <SolutionFiltersSheet
                isOpen={isFiltersOpen}
                onClose={() => setIsFiltersOpen(false)}
                activeFilter={filterCriteria}
                counts={filterCounts}
                hasPeerTimingBaseline={hasTimingBaseline}
                onApply={(next) => {
                    setFilterCriteria(next);
                    telemetry.emit('solution_filters_applied', {
                        statuses: next.statuses,
                        onlyOvertime: next.onlyOvertime,
                        testId: testId ?? null,
                    });
                }}
            />

            <QuestionMapDrawer
                isOpen={isDrawerOpen}
                onClose={() => setIsDrawerOpen(false)}
                questions={questions}
                filteredQuestionIds={filteredQuestionIdSet}
                activeQuestionId={activeQuestion?.id ?? null}
                userAnswers={userAnswers}
                isQuestionSaved={isQuestionSaved}
                globalIndexById={globalIndexById}
                sections={sections}
                paperLabelByQId={paperLabelByQId}
                onSelectQuestion={handleSelectQuestion}
            />

            <PinchZoomDiagramDialog
                imageUrl={zoomedImageUrl}
                onClose={() => setZoomedImageUrl(null)}
                title="Diagram Preview"
                dataTestId="solution-diagram-pinch-dialog"
            />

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

            <LazyAdminEditQuestionModal
                isAdmin={Boolean(isAdmin)}
                isOpen={isEditModalOpen}
                onClose={() => setIsEditModalOpen(false)}
                question={activeQuestion ?? null}
                onQuestionUpdated={onQuestionUpdated}
            />

            <ResultAiExportDialog
                isOpen={isAiExportOpen}
                onClose={() => setIsAiExportOpen(false)}
                title={title}
                questions={questions}
                userAnswers={userAnswers}
                timeSpentSecondsByQId={timeSpentSecondsByQId}
                totalMarks={totalMarks}
                negativeMarks={negativeMarks}
                passingMarks={passingMarks}
                sections={sections}
                selectedLanguageTrack={selectedLanguageTrack}
                test={test}
            />
        </div>
    );
};
