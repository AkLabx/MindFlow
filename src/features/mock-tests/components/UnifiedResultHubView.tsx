import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowLeft,
    ArrowLeftRight,
    BarChart2,
    Bookmark,
    BookOpen,
    CheckCircle2,
    ChevronRight,
    Clock,
    Download,
    Gauge,
    Grid,
    HelpCircle,
    Languages,
    MinusCircle,
    PlayCircle,
    RotateCcw,
    Sparkles,
    Target,
    Trophy,
    X,
    XCircle,
} from 'lucide-react';
import { useAuth } from '@/features/auth';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useBookmarkStore } from '@/features/quiz/stores/useBookmarkStore';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import { syncService } from '@/lib/syncService';
import { triggerHaptic } from '@/lib/haptics';
import { AiExplanationButton } from '@/features/quiz/components/AiExplanationButton';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { SwipeableTabViewport, type SwipeableTabItem } from '@/components/ui/SwipeableTabViewport';
import { PaceSmileyBadge } from './PaceSmileyBadge';
import { ResultAiExportDialog } from './ResultAiExportDialog';
import { TestLeaderboardCard } from './TestLeaderboardCard';
import {
    hasAnySwitchableHindiContent,
    resolveQuestionLanguagePresentation,
    toExplanationLanguageMode,
} from '@/features/quiz/utils/questionLanguagePolicy';
import { resolveQuestionOptionKeyV4 } from '@/features/quiz/utils/quizV4Adapter';
import {
    classifyQuestionPace,
    computePreparedMockScore,
    computePreparedMockSubjectBreakdown,
    isQuestionOvertime,
    normalizeMockTestAttemptMode,
    resolvePaceSmileyStatus,
    type PreparedMockSubjectBreakdown,
} from '../api/mockTestsApi';
import {
    type ResolvedExamSection,
} from '../utils/testBlueprint';
import {
    formatLearningTimerBadge,
    formatLearningTimerLongLabel,
    normalizeLearningTimerPolicy,
} from '../utils/learningTimerPolicy';
import type { Question } from '@/types/models';

export type ResultTabId = 'analysis' | 'solutions' | 'leaderboard';
export type QuestionFilterMode =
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

const SOLUTIONS_BATCH_SIZE = 25;

const PACE_QUADRANT_LABELS: Partial<Record<QuestionFilterMode, string>> = {
    fast_correct: 'Fast & Accurate',
    slow_correct: 'Slow & Correct',
    fast_wrong: 'Rushed & Wrong',
    slow_wrong: 'Slow & Wrong',
};

export interface UnifiedPeerStatItem {
    avg_time_seconds?: number | null;
    correct_percentage?: number | null;
}

export interface UnifiedResultHubViewProps {
    title: string;
    subtitle?: string;
    sectionLabel?: string;
    completedAtIso?: string | null;
    questions: Question[];
    userAnswers: Record<string, string>;
    timeSpentSecondsByQId: Record<string, number>;
    totalTimeSeconds: number | null | undefined;
    totalMarks: number;
    negativeMarks?: number;
    passingMarks?: number;
    showLeaderboard?: boolean;
    cutoffBadgeMode?: 'exam' | 'custom_summary';
    test?: any;
    attemptId?: string | null;
    attemptMode?: 'mock' | 'instant' | null;
    serverScore?: number | null;
    serverAccuracy?: number | null;
    serverIsQualified?: boolean | null;
    sections?: ResolvedExamSection[];
    paperLabelByQId?: Record<string, string>;
    selectedLanguageTrack?: string | null;
    peerStatsByQId?: Record<string, UnifiedPeerStatItem>;
    initialTab?: ResultTabId;
    backAriaLabel?: string;
    onBack: () => void;
    onReattempt: () => void;
    onSwitchMode?: (targetMode: 'mock' | 'instant') => void;
    onOpenSolution: (
        questionId?: string,
        overrideFilter?: QuestionFilterMode,
        overrideLanguage?: 'bilingual' | 'english' | 'hindi'
    ) => void;
}

const formatCompactClock = (seconds: number | null | undefined): string => {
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

const toCompactQuestionPreview = (rawText?: string | null): string => {
    if (!rawText) return '';
    return String(rawText)
        .replace(/<[^>]+>/g, ' ')
        .replace(/[*_`#>]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

const formatDuration = (seconds: number | null | undefined): string => {
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—';
    const whole = Math.round(seconds);
    const hrs = Math.floor(whole / 3600);
    const mins = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
};

const formatDate = (isoString?: string | null): string => {
    if (!isoString) return 'Recently';
    const parsed = Date.parse(isoString);
    if (Number.isNaN(parsed)) return 'Recently';
    try {
        return new Intl.DateTimeFormat('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(parsed));
    } catch {
        return 'Recently';
    }
};

export const UnifiedResultHubView: React.FC<UnifiedResultHubViewProps> = ({
    title,
    subtitle,
    sectionLabel,
    completedAtIso,
    questions,
    userAnswers,
    timeSpentSecondsByQId,
    totalTimeSeconds,
    totalMarks,
    negativeMarks = 0,
    passingMarks = 0,
    showLeaderboard = true,
    cutoffBadgeMode = 'exam',
    test,
    attemptId,
    attemptMode,
    serverScore = null,
    serverAccuracy = null,
    serverIsQualified = null,
    sections,
    paperLabelByQId,
    selectedLanguageTrack,
    peerStatsByQId = {},
    initialTab,
    backAriaLabel = 'Back to test details',
    onBack,
    onReattempt,
    onSwitchMode,
    onOpenSolution,
}) => {
    const { user } = useAuth();
    const setHideGlobalFooter = useLayoutStore((s) => s.setHideGlobalFooter);
    const showToast = useNotificationStore((s) => s.showToast);
    const bookmarks = useBookmarkStore((s) => s.bookmarks);
    const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark);
    const loadBookmarks = useBookmarkStore((s) => s.loadBookmarks);
    const userId = user?.id ?? '';

    const tabs: SwipeableTabItem[] = useMemo(
        () =>
            showLeaderboard
                ? [
                      { id: 'analysis', label: 'Analysis' },
                      { id: 'solutions', label: 'Solutions' },
                      { id: 'leaderboard', label: 'Leaderboard' },
                  ]
                : [
                      { id: 'analysis', label: 'Analysis' },
                      { id: 'solutions', label: 'Solutions' },
                  ],
        [showLeaderboard]
    );

    const resolveValidTab = (candidate?: ResultTabId): ResultTabId => {
        if (candidate === 'solutions') return 'solutions';
        if (candidate === 'leaderboard' && showLeaderboard) return 'leaderboard';
        return 'analysis';
    };

    const [viewMode, setViewMode] = useState<ResultTabId>(() => resolveValidTab(initialTab));
    const [filterMode, setFilterMode] = useState<QuestionFilterMode>('all');
    const [solutionsLangMode, setSolutionsLangMode] = useState<'bilingual' | 'en' | 'hi'>('bilingual');
    const [visibleSolutionsCount, setVisibleSolutionsCount] = useState<number>(SOLUTIONS_BATCH_SIZE);
    const [activeAiQuestion, setActiveAiQuestion] = useState<Question | null>(null);
    const [isPaletteOpen, setIsPaletteOpen] = useState<boolean>(false);
    const [isAiExportOpen, setIsAiExportOpen] = useState<boolean>(false);
    const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        setVisibleSolutionsCount(SOLUTIONS_BATCH_SIZE);
    }, [filterMode, viewMode]);

    useEffect(() => {
        if (initialTab) {
            setViewMode(resolveValidTab(initialTab));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialTab, showLeaderboard]);

    useEffect(() => {
        setHideGlobalFooter(true);
        return () => setHideGlobalFooter(false);
    }, [setHideGlobalFooter]);

    // Hydrate saved question IDs from IndexedDB and cloud bookmarks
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
                // Ignore IndexedDB unavailability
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
        window.addEventListener('mindflow-sync-complete', hydrateBookmarks);
        return () => {
            cancelled = true;
            window.removeEventListener('mindflow-sync-complete', hydrateBookmarks);
        };
    }, [loadBookmarks, userId]);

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

    const subjectBreakdown: PreparedMockSubjectBreakdown[] = useMemo(
        () =>
            computePreparedMockSubjectBreakdown(
                questions,
                userAnswers,
                scoreSummary.marksPerQuestion,
                scoreSummary.negativeMarks,
                timeSpentSecondsByQId,
                sections
            ),
        [
            questions,
            scoreSummary.marksPerQuestion,
            scoreSummary.negativeMarks,
            sections,
            timeSpentSecondsByQId,
            userAnswers,
        ]
    );

    const savedIdSet = useMemo(() => new Set(bookmarks), [bookmarks]);
    const isQuestionSaved = (q: Question | undefined | null): boolean =>
        Boolean(q && (savedIdSet.has(q.id) || (q.v1_id && savedIdSet.has(q.v1_id))));

    const handleToggleSaveQuestion = (q: Question) => {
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
            duration: 2200,
        });
    };

    const hasTimingBaseline = useMemo(
        () =>
            Object.values(peerStatsByQId).some(
                (stat) => stat?.avg_time_seconds != null && Number(stat.avg_time_seconds) > 0
            ),
        [peerStatsByQId]
    );

    const globalIndexById = useMemo(() => {
        const map = new Map<string, number>();
        questions.forEach((q, idx) => map.set(q.id, idx));
        return map;
    }, [questions]);
    const questionById = useMemo(() => {
        const map = new Map<string, Question>();
        questions.forEach((q) => map.set(q.id, q));
        return map;
    }, [questions]);

    const filteredQuestions = useMemo(() => {
        if (filterMode === 'all') return questions;
        return questions.filter((q) => {
            if (filterMode === 'saved') return isQuestionSaved(q);
            if (filterMode === 'overtime') {
                return isQuestionOvertime(
                    timeSpentSecondsByQId[q.id],
                    peerStatsByQId[q.id]?.avg_time_seconds
                );
            }
            const optionKey = resolveQuestionOptionKeyV4(q);
            const ans = userAnswers[q.id];
            const hasAnswered = Boolean(ans && String(ans).trim() !== '');
            const isCorrect = hasAnswered && !optionKey.isDeleted && optionKey.isAnswerCorrect(ans);
            if (
                filterMode === 'fast_correct' ||
                filterMode === 'slow_correct' ||
                filterMode === 'fast_wrong' ||
                filterMode === 'slow_wrong'
            ) {
                return (
                    classifyQuestionPace({
                        selectedAnswer: ans,
                        correctAnswer: q.correct,
                        userSeconds: timeSpentSecondsByQId[q.id],
                        avgSeconds: peerStatsByQId[q.id]?.avg_time_seconds,
                        isCorrectOverride: isCorrect,
                        isDeleted: optionKey.isDeleted,
                    }) === filterMode
                );
            }

            if (optionKey.isDeleted) return false;
            if (filterMode === 'correct') return isCorrect;
            if (filterMode === 'incorrect') return hasAnswered && !isCorrect;
            if (filterMode === 'unanswered') return !hasAnswered;
            return true;
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [filterMode, bookmarks, peerStatsByQId, questions, timeSpentSecondsByQId, userAnswers]);

    useEffect(() => {
        if (viewMode !== 'solutions') return;
        const sentinel = loadMoreSentinelRef.current;
        if (!sentinel || typeof IntersectionObserver === 'undefined') return;
        if (visibleSolutionsCount >= filteredQuestions.length) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    setVisibleSolutionsCount((prev) =>
                        Math.min(filteredQuestions.length, prev + SOLUTIONS_BATCH_SIZE)
                    );
                }
            },
            { rootMargin: '240px' }
        );
        observer.observe(sentinel);
        return () => observer.disconnect();
    }, [filteredQuestions.length, viewMode, visibleSolutionsCount]);

    const visibleFilteredQuestions = useMemo(
        () => filteredQuestions.slice(0, visibleSolutionsCount),
        [filteredQuestions, visibleSolutionsCount]
    );

    const hasAnyHindiInQuestions = useMemo(
        () => hasAnySwitchableHindiContent(questions, { includeExplanations: false }),
        [questions]
    );
    const selectedSolutionLanguage = toExplanationLanguageMode(solutionsLangMode);

    const paceSummary = useMemo(() => {
        let fastCorrect = 0;
        let slowCorrect = 0;
        let fastWrong = 0;
        let slowWrong = 0;
        let unmeasured = 0;
        let unattempted = 0;
        for (const q of questions) {
            const optionKey = resolveQuestionOptionKeyV4(q);
            const ans = userAnswers[q.id];
            const cat = classifyQuestionPace({
                selectedAnswer: ans,
                correctAnswer: q.correct,
                userSeconds: timeSpentSecondsByQId[q.id],
                avgSeconds: peerStatsByQId[q.id]?.avg_time_seconds,
                isCorrectOverride: !optionKey.isDeleted && optionKey.isAnswerCorrect(ans),
                isDeleted: optionKey.isDeleted,
            });
            if (cat === 'fast_correct') fastCorrect += 1;
            else if (cat === 'slow_correct') slowCorrect += 1;
            else if (cat === 'fast_wrong') fastWrong += 1;
            else if (cat === 'slow_wrong') slowWrong += 1;
            else if (cat === 'unmeasured') unmeasured += 1;
            else unattempted += 1;
        }
        return { fastCorrect, slowCorrect, fastWrong, slowWrong, unmeasured, unattempted };
    }, [peerStatsByQId, questions, timeSpentSecondsByQId, userAnswers]);

    const jumpToSolutionsWithFilter = (nextFilter: QuestionFilterMode) => {
        triggerHaptic('light');
        setFilterMode(nextFilter);
        setViewMode('solutions');
        if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    const filterCounts = useMemo(() => {
        let correct = 0;
        let incorrect = 0;
        let overtime = 0;
        let unanswered = 0;
        let saved = 0;
        for (const q of questions) {
            if (isQuestionSaved(q)) saved += 1;
            const optionKey = resolveQuestionOptionKeyV4(q);
            const ans = userAnswers[q.id];
            if (!optionKey.isDeleted) {
                if (!ans || String(ans).trim() === '') {
                    unanswered += 1;
                } else if (optionKey.isAnswerCorrect(ans)) {
                    correct += 1;
                } else {
                    incorrect += 1;
                }
            }
            if (
                isQuestionOvertime(
                    timeSpentSecondsByQId[q.id],
                    peerStatsByQId[q.id]?.avg_time_seconds
                )
            ) {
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
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [bookmarks, peerStatsByQId, questions, timeSpentSecondsByQId, userAnswers]);

    const handleSelectTab = (tabId: ResultTabId, btnEl?: HTMLButtonElement) => {
        triggerHaptic('light');
        setViewMode(tabId);
        if (btnEl && typeof btnEl.scrollIntoView === 'function') {
            btnEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
    };

    const marksPerQ = scoreSummary.marksPerQuestion;
    const negMarks = scoreSummary.negativeMarks;
    const hasAuthoritativeServerScore =
        serverScore !== null && serverScore !== undefined && Number.isFinite(Number(serverScore));
    const displayScore = hasAuthoritativeServerScore ? Number(serverScore) : scoreSummary.score;
    const displayAccuracy =
        serverAccuracy !== null &&
        serverAccuracy !== undefined &&
        Number.isFinite(Number(serverAccuracy))
            ? Number(serverAccuracy)
            : scoreSummary.accuracy;
    const displayIsQualified =
        typeof serverIsQualified === 'boolean' ? serverIsQualified : scoreSummary.isQualified;
    const passed =
        passingMarks > 0 && hasAuthoritativeServerScore
            ? displayScore >= passingMarks
            : scoreSummary.passed;
    const scoreReconciledNote =
        hasAuthoritativeServerScore && Math.abs(displayScore - scoreSummary.score) > 0.01;
    const isQualifyingPlusMerit = scoreSummary.scoringMode === 'qualifying_plus_merit';
    const primaryQualifyingSection = scoreSummary.qualifyingSections?.[0] ?? null;
    const normalizedAttemptMode: 'mock' | 'instant' | null =
        attemptMode === 'instant' ? 'instant' : attemptMode === 'mock' ? 'mock' : null;
    const isLearningResult = normalizedAttemptMode === 'instant';
    const learningTimerPolicy = useMemo(() => normalizeLearningTimerPolicy(test), [test]);
    const testAttemptPolicy = test?.attempt_mode
        ? normalizeMockTestAttemptMode(test.attempt_mode)
        : 'mock_only';
    const canSwitchResultMode = Boolean(
        onSwitchMode && testAttemptPolicy === 'both' && normalizedAttemptMode
    );

    const renderAnalysisTab = () => (
        <div className="space-y-6">
            {/* Hero Scorecard Banner */}
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-900 via-slate-900 to-indigo-950 text-white p-6 sm:p-8 shadow-xl border border-indigo-500/20">
                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                    <div>
                        <div className="flex flex-wrap items-center gap-2 mb-3">
                            {normalizedAttemptMode && (
                                <span
                                    data-testid="result-attempt-mode-badge"
                                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider border ${
                                        isLearningResult
                                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35'
                                            : 'bg-indigo-500/25 text-indigo-200 border-indigo-400/35'
                                    }`}
                                >
                                    {isLearningResult && (
                                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                                    )}
                                    {isLearningResult ? 'Learning Mode' : 'Mock Exam Mode'}
                                </span>
                            )}

                            {cutoffBadgeMode === 'custom_summary' ? (
                                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider bg-indigo-500/25 text-indigo-200 border border-indigo-400/35">
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    {subtitle || 'Completed'}
                                </span>
                            ) : isLearningResult ? (
                                <span
                                    data-testid="result-practice-framing-badge"
                                    className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold tracking-wide bg-white/10 text-emerald-100 border border-white/15"
                                >
                                    Self-Paced Practice · Unranked
                                </span>
                            ) : isQualifyingPlusMerit && primaryQualifyingSection ? (
                                <>
                                    <span
                                        data-testid="result-qualifying-badge"
                                        className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider border ${
                                            displayIsQualified
                                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                                                : 'bg-rose-500/25 text-rose-200 border-rose-400/40'
                                        }`}
                                    >
                                        {displayIsQualified ? (
                                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                        ) : (
                                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                        )}
                                        {displayIsQualified
                                            ? `Part-I Qualified (${primaryQualifyingSection.score}/${primaryQualifyingSection.maxMarks})`
                                            : `Part-I Not Qualified (${primaryQualifyingSection.score}/${primaryQualifyingSection.maxMarks})`}
                                    </span>
                                    <span className="text-xs text-slate-300">
                                        (Min: {primaryQualifyingSection.qualifyingMinMarks ?? 9} marks)
                                    </span>
                                </>
                            ) : (
                                <>
                                    <span
                                        className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider ${
                                            passed
                                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                        }`}
                                    >
                                        {passed ? (
                                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                        ) : (
                                            <Target className="w-3.5 h-3.5" aria-hidden="true" />
                                        )}
                                        {passed ? 'Passed Cutoff' : 'Below Cutoff'}
                                    </span>
                                    {passingMarks > 0 ? (
                                        <span className="text-xs text-slate-300 whitespace-nowrap">
                                            (Cutoff: {passingMarks} marks)
                                        </span>
                                    ) : null}
                                </>
                            )}
                        </div>

                        {isLearningResult ? (
                            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300/90 mb-0.5">
                                Practice Score
                            </p>
                        ) : isQualifyingPlusMerit ? (
                            <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-300 mb-0.5">
                                Merit Score (Part-II + Part-III)
                            </p>
                        ) : null}
                        <div className="flex items-baseline gap-2 flex-wrap">
                            <span className="text-4xl sm:text-5xl font-black tracking-tight text-white">
                                {displayScore}
                            </span>
                            <span className="text-lg sm:text-xl font-bold text-slate-400">
                                / {scoreSummary.totalMarks} Marks
                            </span>
                            {scoreReconciledNote && (
                                <span
                                    data-testid="server-scored-note"
                                    className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/25 text-indigo-100 border border-indigo-400/30"
                                >
                                    Official submission score
                                </span>
                            )}
                            {isQualifyingPlusMerit &&
                                typeof scoreSummary.rawTotalScore === 'number' &&
                                typeof scoreSummary.rawTotalMarks === 'number' && (
                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/10 text-slate-200 border border-white/15">
                                        Total Paper: {scoreSummary.rawTotalScore} / {scoreSummary.rawTotalMarks}
                                    </span>
                                )}
                            {selectedLanguageTrack && (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/25 text-indigo-200 border border-indigo-400/30 capitalize">
                                    Lang: {selectedLanguageTrack}
                                </span>
                            )}
                        </div>

                        {isQualifyingPlusMerit && !displayIsQualified && !isLearningResult && (
                            <p
                                data-testid="tre-not-qualified-banner"
                                className="mt-2.5 text-xs text-rose-200 bg-rose-950/60 border border-rose-500/30 rounded-xl px-3 py-2 leading-relaxed"
                            >
                                Official rule: Part-II &amp; Part-III merit marks are not evaluated unless you score at least{' '}
                                <strong>{primaryQualifyingSection?.qualifyingMinMarks ?? 9}</strong> marks (30%) in Part-I Language. Your Merit practice score and solutions remain open below.
                            </p>
                        )}

                        <p className="mt-2 text-xs sm:text-sm text-slate-300">
                            {isLearningResult
                                ? `${learningTimerPolicy.mode === 'per_question' ? `${formatLearningTimerBadge(learningTimerPolicy)} Learning Session` : 'Untimed Learning Session'} • Progress saved independently from Mock Exams`
                                : `Marking Scheme: +${marksPerQ.toFixed(2)} for correct • ${
                                      negMarks > 0
                                          ? `-${negMarks.toFixed(2)} negative for wrong`
                                          : 'Zero negative'
                                  }`}
                        </p>
                        {(scoreSummary.deletedCount ?? 0) > 0 && (
                            <div
                                data-testid="result-prorata-summary-pill"
                                className="mt-2.5 inline-flex flex-wrap items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-300/35 px-3 py-1 text-[11px] font-bold text-amber-100"
                            >
                                <span>Official Key: {scoreSummary.deletedCount} deleted excluded</span>
                                <span aria-hidden="true">•</span>
                                <span>
                                    {scoreSummary.validQuestions ?? Math.max(0, questions.length - (scoreSummary.deletedCount ?? 0))} valid
                                    {!isLearningResult &&
                                    typeof scoreSummary.effectiveMarksPerQuestion === 'number' &&
                                    scoreSummary.effectiveMarksPerQuestion > 0
                                        ? ` · +${scoreSummary.effectiveMarksPerQuestion.toFixed(2)}${
                                              (scoreSummary.effectiveNegativeMarks ?? 0) > 0
                                                  ? ` / -${(scoreSummary.effectiveNegativeMarks ?? 0).toFixed(2)}`
                                                  : ''
                                          } (Pro-Rata)`
                                        : ''}
                                </span>
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:w-72">
                        <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3 border border-white/10">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                                Accuracy
                            </div>
                            <div className="mt-1 text-2xl font-black text-indigo-300">
                                {displayAccuracy}%
                            </div>
                        </div>
                        <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3 border border-white/10">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                                Time Taken
                            </div>
                            <div className="mt-1 text-2xl font-black text-white truncate">
                                {formatDuration(totalTimeSeconds)}
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {canSwitchResultMode && (
                <div
                    data-testid="result-cross-mode-banner"
                    className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isLearningResult
                            ? 'bg-indigo-50/90 dark:bg-indigo-950/35 border-indigo-200/80 dark:border-indigo-800/60'
                            : 'bg-emerald-50/90 dark:bg-emerald-950/35 border-emerald-200/80 dark:border-emerald-800/60'
                    }`}
                >
                    <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                            {isLearningResult
                                ? 'Ready to test yourself under exam conditions?'
                                : `Want ${learningTimerPolicy.mode === 'per_question' ? `${formatLearningTimerLongLabel(learningTimerPolicy)} revision` : 'untimed revision'} with instant explanations?`}
                        </p>
                        <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5">
                            {isLearningResult
                                ? 'Take Timed Mock Exam to earn your official Leaderboard rank.'
                                : 'Practice this test in Learning Mode without affecting your Mock Leaderboard score.'}
                        </p>
                    </div>
                    <button
                        type="button"
                        data-testid={
                            isLearningResult
                                ? 'result-switch-to-mock-btn'
                                : 'result-switch-to-instant-btn'
                        }
                        onClick={() => {
                            triggerHaptic('medium');
                            onSwitchMode?.(isLearningResult ? 'mock' : 'instant');
                        }}
                        className={`min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 ${
                            isLearningResult
                                ? 'bg-indigo-600 hover:bg-indigo-500'
                                : 'bg-emerald-600 hover:bg-emerald-500'
                        }`}
                    >
                        {isLearningResult ? (
                            <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        ) : (
                            <ArrowLeftRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                            {isLearningResult
                                ? 'Try Timed Mock Mode'
                                : 'Practice in Learning Mode'}
                        </span>
                    </button>
                </div>
            )}

            {/* 3 Metric Tiles (Correct, Incorrect, Skipped) */}
            <div className="grid grid-cols-3 gap-3">
                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-emerald-100 dark:border-emerald-900/40 shadow-sm flex flex-col items-center text-center">
                    <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2">
                        <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Correct
                    </span>
                    <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                        {scoreSummary.correctCount}
                    </span>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-rose-100 dark:border-rose-900/40 shadow-sm flex flex-col items-center text-center">
                    <div className="w-8 h-8 rounded-full bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-2">
                        <XCircle className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Incorrect
                    </span>
                    <span className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1">
                        {scoreSummary.wrongCount}
                    </span>
                </div>

                <div className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col items-center text-center">
                    <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mb-2">
                        <HelpCircle className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                        Skipped
                    </span>
                    <span className="text-2xl font-black text-slate-700 dark:text-slate-300 mt-1">
                        {scoreSummary.unansweredCount}
                    </span>
                </div>
            </div>

            {/* Score & Negative-Marking Breakdown Card (compact, avoids duplicating Hero score) */}
            <div
                data-testid="analysis-negative-marking-card"
                className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3.5"
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                        <MinusCircle className="w-5 h-5 text-rose-500" aria-hidden="true" />
                        <span>Score Breakdown</span>
                    </h2>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {negMarks > 0
                            ? `-${negMarks.toFixed(2)} / wrong`
                            : 'Zero negative marking'}
                    </span>
                </div>

                <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                    <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 p-3">
                        <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                            Positive
                        </div>
                        <div className="mt-1 text-base sm:text-xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                            +{scoreSummary.positiveMarks.toFixed(2)}
                        </div>
                        <div className="text-[10px] sm:text-[11px] text-emerald-700/80 dark:text-emerald-400/80 tabular-nums">
                            {scoreSummary.correctCount} × +{marksPerQ.toFixed(2)}
                        </div>
                    </div>

                    <div className="rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50 p-3">
                        <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                            Penalty
                        </div>
                        <div className="mt-1 text-base sm:text-xl font-black text-rose-700 dark:text-rose-300 tabular-nums">
                            {scoreSummary.negativeDeduction > 0
                                ? `-${scoreSummary.negativeDeduction.toFixed(2)}`
                                : '0.00'}
                        </div>
                        <div className="text-[10px] sm:text-[11px] text-rose-700/80 dark:text-rose-400/80 tabular-nums">
                            {negMarks > 0
                                ? `${scoreSummary.wrongCount} × -${negMarks.toFixed(2)}`
                                : `${scoreSummary.wrongCount} wrong`}
                        </div>
                    </div>

                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 p-3">
                        <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 flex items-center gap-1">
                            <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                            <span>Pace / Q</span>
                        </div>
                        <div className="mt-1 text-base sm:text-xl font-black text-slate-800 dark:text-slate-100 tabular-nums">
                            {totalTimeSeconds != null && scoreSummary.attemptedCount > 0
                                ? formatDuration(totalTimeSeconds / scoreSummary.attemptedCount)
                                : formatDuration(
                                      totalTimeSeconds != null && scoreSummary.totalQuestions > 0
                                          ? totalTimeSeconds / scoreSummary.totalQuestions
                                          : null
                                  )}
                        </div>
                        <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {scoreSummary.attemptedCount}/{scoreSummary.totalQuestions} done
                        </div>
                    </div>
                </div>

                {scoreSummary.totalQuestions > 0 && (
                    <div className="space-y-1.5 pt-1">
                        <div
                            role="img"
                            aria-label={`Question distribution: ${scoreSummary.correctCount} correct, ${scoreSummary.wrongCount} incorrect, ${scoreSummary.unansweredCount} unattempted`}
                            className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex"
                        >
                            <div
                                className="h-full bg-emerald-500 transition-all duration-500"
                                style={{
                                    width: `${(scoreSummary.correctCount / scoreSummary.totalQuestions) * 100}%`,
                                }}
                            />
                            <div
                                className="h-full bg-rose-500 transition-all duration-500"
                                style={{
                                    width: `${(scoreSummary.wrongCount / scoreSummary.totalQuestions) * 100}%`,
                                }}
                            />
                            <div
                                className="h-full bg-slate-300 dark:bg-slate-600 transition-all duration-500"
                                style={{
                                    width: `${(scoreSummary.unansweredCount / scoreSummary.totalQuestions) * 100}%`,
                                }}
                            />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            <span>
                                Attempt Rate:{' '}
                                <strong className="text-slate-800 dark:text-slate-200">
                                    {Math.round(
                                        (scoreSummary.attemptedCount / scoreSummary.totalQuestions) *
                                            100
                                    )}
                                    %
                                </strong>
                            </span>
                            <span>
                                Saved for Revision:{' '}
                                <strong className="text-amber-600 dark:text-amber-400">
                                    {filterCounts.saved}
                                </strong>
                            </span>
                        </div>
                    </div>
                )}
            </div>

            {/* Subject-Wise Performance Breakdown */}
            <div
                data-testid="analysis-subject-breakdown"
                className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-sm"
            >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                        <BarChart2 className="w-5 h-5 text-indigo-500" aria-hidden="true" />
                        <span>
                            {sections && sections.length > 0
                                ? 'Part & Subject Performance'
                                : 'Subject-Wise Performance'}
                        </span>
                    </h2>
                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {subjectBreakdown.length}{' '}
                        {subjectBreakdown.length === 1 ? 'Section' : 'Sections'} • Time vs Accuracy
                    </span>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {subjectBreakdown.map((sb) => (
                        <div key={sb.sectionId || sb.subject} className="py-4 first:pt-0 last:pb-0 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                                        {sb.subject}
                                    </span>
                                    {sb.sectionRole === 'qualifying' && (
                                        <span
                                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                                                sb.qualified
                                                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                                    : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                                            }`}
                                        >
                                            {sb.qualified ? 'Qualifying · Passed' : `Qualifying · Min ${sb.qualifyingMinMarks ?? 9}`}
                                        </span>
                                    )}
                                    {sb.sectionRole === 'merit' && (
                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                            Merit
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-2 text-right">
                                    <span className="text-sm font-extrabold text-indigo-600 dark:text-indigo-400">
                                        {sb.marks} / {sb.maxMarks} Marks
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                                        {sb.accuracy}% acc
                                    </span>
                                </div>
                            </div>

                            <div className="space-y-1">
                                <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden flex" aria-hidden="true">
                                    <div
                                        className={`h-full rounded-full transition-all duration-500 ${
                                            sb.accuracy >= 70
                                                ? 'bg-emerald-500'
                                                : sb.accuracy >= 40
                                                  ? 'bg-indigo-500'
                                                  : 'bg-rose-500'
                                        }`}
                                        style={{
                                            width: `${Math.max(0, Math.min(100, sb.accuracy))}%`,
                                        }}
                                    />
                                </div>
                            </div>

                            {sb.timeSpentSeconds !== null && (
                                <div className="space-y-1">
                                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                        <span className="inline-flex items-center gap-1">
                                            <Clock className="w-3 h-3 text-sky-500" aria-hidden="true" />
                                            <span>
                                                Time Spent: {formatDuration(sb.timeSpentSeconds)}
                                            </span>
                                        </span>
                                        <span>
                                            {sb.timeSharePercent !== null
                                                ? `${sb.timeSharePercent}% share`
                                                : ''}
                                            {sb.avgSecondsPerQuestion !== null
                                                ? ` • Avg ${sb.avgSecondsPerQuestion}s/Q`
                                                : ''}
                                        </span>
                                    </div>
                                    <div className="w-full bg-slate-100 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden flex">
                                        <div
                                            className="h-full rounded-full bg-sky-500 transition-all duration-500"
                                            style={{
                                                width: `${Math.max(
                                                    0,
                                                    Math.min(100, sb.timeSharePercent ?? 0)
                                                )}%`,
                                            }}
                                        />
                                    </div>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span>
                                        Total: <strong>{sb.totalQuestions}</strong>
                                    </span>
                                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                        +{sb.positiveMarks.toFixed(2)}
                                    </span>
                                    {negMarks > 0 && (
                                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                            -{sb.negativeDeduction.toFixed(2)} neg
                                        </span>
                                    )}
                                </div>
                                <div className="flex items-center gap-3">
                                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                        ✓ {sb.correctCount}
                                    </span>
                                    <span className="text-rose-600 dark:text-rose-400 font-bold">
                                        ✗ {sb.wrongCount}
                                    </span>
                                    <span className="text-slate-500 font-medium">
                                        ○ {sb.unansweredCount}
                                    </span>
                                    {(() => {
                                        const sectionTargetId = sb.sectionId
                                            ? sections?.find((s) => s.id === sb.sectionId)?.questionIds[0]
                                            : undefined;
                                        const firstInSubject =
                                            (sectionTargetId
                                                ? questions.find((q) => q.id === sectionTargetId)
                                                : undefined) ||
                                            questions.find(
                                                (q) =>
                                                    String(
                                                        q.subject ||
                                                            q.classification?.subject ||
                                                            'General Studies'
                                                    ).trim() === sb.subject
                                            );
                                        if (!firstInSubject) return null;
                                        return (
                                            <button
                                                type="button"
                                                aria-label={`Review ${sb.subject} solutions`}
                                                onClick={() => onOpenSolution(firstInSubject.id, 'all')}
                                                className="min-h-[44px] min-w-[44px] px-2.5 py-1 rounded-lg text-[11px] font-extrabold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 inline-flex items-center justify-center gap-0.5 active:scale-95 touch-manipulation cursor-pointer"
                                            >
                                                <span>Review</span>
                                                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                                            </button>
                                        );
                                    })()}
                                </div>
                            </div>

                            {Array.isArray(sb.subRows) && sb.subRows.length > 0 && (
                                <div className="mt-2 pt-2 border-t border-dashed border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
                                    {sb.subRows.map((sub) => (
                                        <span
                                            key={sub.subject}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                                        >
                                            <span>{sub.subject}:</span>
                                            <strong className="text-slate-900 dark:text-white">
                                                {sub.marks}/{sub.maxMarks}
                                            </strong>
                                            <span className="text-slate-400">({sub.accuracy}%)</span>
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            {/* Speed vs Accuracy Pace Insights */}
            <div
                data-testid="analysis-pace-matrix"
                className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3"
            >
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                        <Gauge className="w-5 h-5 text-sky-500" aria-hidden="true" />
                        <span>Speed vs Accuracy Insights</span>
                    </h2>
                    {filterCounts.overtime > 0 && (
                        <button
                            type="button"
                            onClick={() => onOpenSolution(undefined, 'overtime')}
                            className="min-h-[44px] px-3.5 py-1.5 rounded-full bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-extrabold inline-flex items-center gap-1 active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <span>Review {filterCounts.overtime} Overtime</span>
                            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                    )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <button
                        type="button"
                        data-testid="pace-quadrant-fast-correct"
                        onClick={() => jumpToSolutionsWithFilter('fast_correct')}
                        className="min-h-[68px] p-3 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-left active:scale-95 transition-transform cursor-pointer"
                    >
                        <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            Fast &amp; Accurate
                        </div>
                        <div className="text-xl font-black text-emerald-800 dark:text-emerald-200 mt-0.5 tabular-nums">
                            {paceSummary.fastCorrect}
                        </div>
                    </button>
                    <button
                        type="button"
                        data-testid="pace-quadrant-slow-correct"
                        onClick={() => jumpToSolutionsWithFilter('slow_correct')}
                        className="min-h-[68px] p-3 rounded-2xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 text-left active:scale-95 transition-transform cursor-pointer"
                    >
                        <div className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                            Slow &amp; Correct
                        </div>
                        <div className="text-xl font-black text-amber-800 dark:text-amber-200 mt-0.5 tabular-nums">
                            {paceSummary.slowCorrect}
                        </div>
                    </button>
                    <button
                        type="button"
                        data-testid="pace-quadrant-fast-wrong"
                        onClick={() => jumpToSolutionsWithFilter('fast_wrong')}
                        className="min-h-[68px] p-3 rounded-2xl border border-orange-200/80 dark:border-orange-800/60 bg-orange-50/70 dark:bg-orange-950/30 text-left active:scale-95 transition-transform cursor-pointer"
                    >
                        <div className="text-[11px] font-bold text-orange-700 dark:text-orange-300">
                            Rushed &amp; Wrong
                        </div>
                        <div className="text-xl font-black text-orange-800 dark:text-orange-200 mt-0.5 tabular-nums">
                            {paceSummary.fastWrong}
                        </div>
                    </button>
                    <button
                        type="button"
                        data-testid="pace-quadrant-slow-wrong"
                        onClick={() => jumpToSolutionsWithFilter('slow_wrong')}
                        className="min-h-[68px] p-3 rounded-2xl border border-rose-200/80 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 text-left active:scale-95 transition-transform cursor-pointer"
                    >
                        <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                            Slow &amp; Wrong
                        </div>
                        <div className="text-xl font-black text-rose-800 dark:text-rose-200 mt-0.5 tabular-nums">
                            {paceSummary.slowWrong}
                        </div>
                    </button>
                </div>
                {paceSummary.unmeasured > 0 && (
                    <p
                        data-testid="pace-unmeasured-note"
                        className="text-[11px] font-medium text-slate-500 dark:text-slate-400"
                    >
                        {paceSummary.unmeasured} answered{' '}
                        {paceSummary.unmeasured === 1 ? 'question is' : 'questions are'} excluded
                        from speed quadrants (timing or peer baseline unavailable).
                    </p>
                )}
            </div>

            {/* Quick Jump CTAs to Solutions & Optional Leaderboard */}
            <div className={`grid grid-cols-1 ${showLeaderboard ? 'sm:grid-cols-2' : ''} gap-3`}>
                <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 flex flex-col justify-between gap-3">
                    <div>
                        <h3 className="font-bold text-indigo-950 dark:text-indigo-200 text-sm">
                            Want to understand your mistakes?
                        </h3>
                        <p className="text-xs text-indigo-800/80 dark:text-indigo-300/80 mt-0.5">
                            Inspect step-by-step bilingual explanations 1-by-1.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic();
                            setViewMode('solutions');
                        }}
                        className="min-h-[44px] w-full px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md transition-all active:scale-95 touch-manipulation flex items-center justify-center gap-2 cursor-pointer"
                    >
                        <BookOpen className="w-4 h-4" aria-hidden="true" />
                        <span>Review Solutions</span>
                    </button>
                </div>

                {showLeaderboard && (
                    <div className="p-4 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50 flex flex-col justify-between gap-3">
                        <div>
                            <h3 className="font-bold text-amber-950 dark:text-amber-200 text-sm">
                                Check where you stand
                            </h3>
                            <p className="text-xs text-amber-800/80 dark:text-amber-300/80 mt-0.5">
                                Compare your score &amp; accuracy against the Top 50 aspirants.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic();
                                setViewMode('leaderboard');
                            }}
                            className="min-h-[44px] w-full px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm shadow-sm transition-all active:scale-95 touch-manipulation flex items-center justify-center gap-2 cursor-pointer"
                        >
                            <Trophy className="w-4 h-4" aria-hidden="true" />
                            <span>View Leaderboard</span>
                        </button>
                    </div>
                )}
            </div>

            {/* Export Test & Summary for External AI Chatbots (Gemini / ChatGPT / Claude) */}
            <div className="p-4 rounded-2xl bg-slate-900 dark:bg-slate-900 border border-slate-800 dark:border-slate-700/80 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                <div className="min-w-0">
                    <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden="true" />
                        <span>Analyze with Your Own AI</span>
                    </h3>
                    <p className="text-xs text-slate-300 mt-0.5">
                        Export your score summary, questions, attempts &amp; correct answers as a ready-to-paste .txt file for Gemini, ChatGPT, or Claude.
                    </p>
                </div>
                <button
                    type="button"
                    data-testid="analysis-export-ai-btn"
                    onClick={() => {
                        triggerHaptic('light');
                        setIsAiExportOpen(true);
                    }}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Export for AI (.txt)</span>
                </button>
            </div>
        </div>
    );

    const renderSolutionsTab = () => (
        <div data-testid="solutions-compact-list" className="space-y-4">
            <div className="flex items-center gap-2">
                <div
                    data-h-rail="true"
                    data-testid="solutions-filter-chips"
                    className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar touch-pan-x overscroll-x-contain py-1"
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
                    ).map((fc) => (
                        <button
                            key={fc.id}
                            type="button"
                            aria-pressed={filterMode === fc.id}
                            onClick={() => {
                                triggerHaptic('light');
                                setFilterMode(fc.id);
                            }}
                            className={`min-h-[44px] px-4 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                filterMode === fc.id
                                    ? 'bg-sky-600 text-white shadow-sm'
                                    : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300/70 dark:hover:bg-slate-700'
                            }`}
                        >
                            {fc.label}
                        </button>
                    ))}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    {hasAnyHindiInQuestions && (
                        <button
                            type="button"
                            data-testid="solutions-list-lang-toggle"
                            aria-label={`Switch solution list language (current: ${solutionsLangMode})`}
                            onClick={() => {
                                triggerHaptic('light');
                                setSolutionsLangMode((prev) =>
                                    prev === 'bilingual' ? 'en' : prev === 'en' ? 'hi' : 'bilingual'
                                );
                            }}
                            className="min-h-[44px] min-w-[44px] px-2.5 inline-flex items-center justify-center gap-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer shrink-0 shadow-2xs"
                        >
                            <Languages className="w-3.5 h-3.5 text-indigo-500 shrink-0" aria-hidden="true" />
                            <span className="whitespace-nowrap">
                                {solutionsLangMode === 'bilingual'
                                    ? 'EN+हिं'
                                    : solutionsLangMode === 'en'
                                      ? 'EN'
                                      : 'हिं'}
                            </span>
                        </button>
                    )}

                    <button
                        type="button"
                        data-testid="solutions-export-ai-btn"
                        onClick={() => {
                            triggerHaptic('light');
                            setIsAiExportOpen(true);
                        }}
                        aria-label="Export test for AI analysis"
                        title="Export for AI (.txt)"
                        className="min-h-[44px] min-w-[44px] px-2.5 inline-flex items-center justify-center gap-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-indigo-600 dark:text-indigo-400 text-[11px] font-bold hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors active:scale-95 touch-manipulation cursor-pointer shrink-0 shadow-2xs"
                    >
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span className="hidden sm:inline">AI Export</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setIsPaletteOpen(true);
                        }}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors active:scale-95 touch-manipulation cursor-pointer shrink-0 shadow-2xs"
                        aria-label="Open Question Palette Grid"
                        title="Jump to Question"
                    >
                        <Grid className="w-4 h-4" aria-hidden="true" />
                    </button>
                </div>
            </div>

            {PACE_QUADRANT_LABELS[filterMode] && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800/60 text-xs font-bold text-indigo-800 dark:text-indigo-200">
                    <span>Pace filter: {PACE_QUADRANT_LABELS[filterMode]}</span>
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setFilterMode('all');
                        }}
                        className="min-h-[44px] px-2.5 -my-2 -mr-2 rounded-lg text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 inline-flex items-center gap-1 cursor-pointer"
                    >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Clear</span>
                    </button>
                </div>
            )}

            <div className="flex items-center justify-between gap-2 px-0.5">
                <div>
                    <div className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200">
                        {sectionLabel && sectionLabel !== 'TEST' ? sectionLabel : 'All Questions'}
                    </div>
                    <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {filteredQuestions.length}{' '}
                        {filteredQuestions.length === 1 ? 'Question' : 'Questions'}
                    </div>
                </div>
                {filteredQuestions.length > 0 && (
                    <button
                        type="button"
                        data-testid="open-full-solution-viewer-btn"
                        onClick={() =>
                            onOpenSolution(
                                filteredQuestions[0].id,
                                filterMode,
                                selectedSolutionLanguage
                            )
                        }
                        className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 text-xs font-extrabold inline-flex items-center gap-1 active:scale-95 touch-manipulation cursor-pointer"
                    >
                        <span>Full Solution Viewer</span>
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                )}
            </div>

            {filteredQuestions.length > 0 ? (
                <div className="space-y-3">
                    {visibleFilteredQuestions.map((q) => {
                        const globalNumber = (globalIndexById.get(q.id) ?? 0) + 1;
                        const optionKey = resolveQuestionOptionKeyV4(q);
                        const selectedOption = userAnswers[q.id];
                        const isAnswered = Boolean(
                            selectedOption && String(selectedOption).trim() !== ''
                        );
                        const isCorrect =
                            isAnswered && !optionKey.isDeleted && optionKey.isAnswerCorrect(selectedOption);
                        const isSaved = isQuestionSaved(q);
                        const qTimeSecs = timeSpentSecondsByQId[q.id];
                        const peerStat = peerStatsByQId[q.id];
                        const hasValidTime =
                            qTimeSecs !== null &&
                            qTimeSecs !== undefined &&
                            Number.isFinite(Number(qTimeSecs)) &&
                            Number(qTimeSecs) > 0 &&
                            isAnswered;
                        const hasPeerAvg =
                            peerStat?.avg_time_seconds != null &&
                            Number.isFinite(Number(peerStat.avg_time_seconds)) &&
                            Number(peerStat.avg_time_seconds) > 0;
                        const paceStatus = resolvePaceSmileyStatus({
                            userSeconds: qTimeSecs,
                            avgSeconds: peerStat?.avg_time_seconds,
                            isAnswered,
                        });
                        const paceLabel =
                            hasValidTime && !hasPeerAvg
                                ? showLeaderboard
                                    ? 'Peer pace baseline collecting'
                                    : 'Pace baseline collecting'
                                : undefined;

                        const qBadgeClass = isCorrect
                            ? 'bg-emerald-500 text-white'
                            : isAnswered
                              ? 'bg-rose-500 text-white'
                              : 'bg-slate-400 dark:bg-slate-600 text-white';

                        const langView = resolveQuestionLanguagePresentation(q, solutionsLangMode);
                        const cleanStemEn = toCompactQuestionPreview(langView.englishStemText);
                        const cleanStemHi = toCompactQuestionPreview(langView.hindiStemText);
                        const showHiPreview =
                            langView.showHindiStem && !langView.showEnglishStem && Boolean(cleanStemHi);
                        const stemPreview = showHiPreview
                            ? cleanStemHi
                            : cleanStemEn || cleanStemHi || `Question #${globalNumber}`;
                        const showSecondaryHiPreview =
                            langView.showEnglishStem &&
                            langView.showHindiStem &&
                            Boolean(cleanStemEn) &&
                            Boolean(cleanStemHi) &&
                            cleanStemHi !== cleanStemEn;
                        const pLabel = paperLabelByQId?.[q.id] || q.paper_label;

                        return (
                            <article
                                key={q.id}
                                data-testid={`compact-solution-card-${globalNumber}`}
                                onClick={() => {
                                    if (
                                        typeof window !== 'undefined' &&
                                        typeof window.getSelection === 'function'
                                    ) {
                                        const sel = window.getSelection();
                                        if (
                                            sel &&
                                            !sel.isCollapsed &&
                                            sel.toString().trim().length > 0
                                        ) {
                                            return;
                                        }
                                    }
                                    onOpenSolution(q.id, filterMode, selectedSolutionLanguage);
                                }}
                                className="bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/90 dark:border-slate-800 shadow-2xs hover:border-indigo-300 dark:hover:border-indigo-700 transition-all cursor-pointer space-y-3"
                                style={{
                                    contentVisibility: 'auto',
                                    containIntrinsicSize: '164px',
                                }}
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2.5 min-w-0 flex-wrap text-xs text-slate-500 dark:text-slate-400">
                                        <span
                                            className={`w-7 h-7 rounded-full text-xs font-black inline-flex items-center justify-center shrink-0 tabular-nums ${qBadgeClass}`}
                                        >
                                            {globalNumber}
                                        </span>
                                        {pLabel && pLabel !== `Q.${globalNumber}` && (
                                            <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/70 text-[10px] font-extrabold text-indigo-700 dark:text-indigo-300 shrink-0">
                                                {pLabel}
                                            </span>
                                        )}
                                        {/* UX-21: Show PaceSmileyBadge only when timed & baseline exists; omit blank smiley when untimed */}
                                        {hasValidTime ? (
                                            <>
                                                {hasPeerAvg && (
                                                    <PaceSmileyBadge
                                                        status={paceStatus}
                                                        size={20}
                                                        label={paceLabel}
                                                    />
                                                )}
                                                <span
                                                    data-pace-status={hasPeerAvg ? undefined : 'neutral'}
                                                    title={
                                                        hasPeerAvg
                                                            ? undefined
                                                            : 'Peer average timing is still collecting'
                                                    }
                                                    className="font-semibold text-slate-600 dark:text-slate-300 tabular-nums"
                                                >
                                                    {formatCompactClock(qTimeSecs)}
                                                </span>
                                            </>
                                        ) : (
                                            <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                                                {isAnswered ? 'Untimed' : 'Skipped'}
                                            </span>
                                        )}
                                        {showLeaderboard && (
                                            <>
                                                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                                    |
                                                </span>
                                                <span className="font-medium text-slate-600 dark:text-slate-400 truncate">
                                                    {peerStat?.correct_percentage != null
                                                        ? `${peerStat.correct_percentage}% got it right`
                                                        : 'Peer % collecting'}
                                                </span>
                                            </>
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        data-testid={`solution-card-bookmark-${globalNumber}`}
                                        aria-pressed={isSaved}
                                        aria-label={
                                            isSaved ? 'Remove from Saved Questions' : 'Save Question'
                                        }
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            handleToggleSaveQuestion(q);
                                        }}
                                        className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                    >
                                        <Bookmark
                                            className={`w-4 h-4 ${
                                                isSaved
                                                    ? 'fill-amber-500 text-amber-500'
                                                    : 'text-slate-400 dark:text-slate-500'
                                            }`}
                                            aria-hidden="true"
                                        />
                                    </button>
                                </div>

                                <div className="space-y-1 selectable-text">
                                    <p
                                        lang={showHiPreview ? 'hi' : undefined}
                                        className="text-sm font-medium text-slate-800 dark:text-slate-100 leading-snug line-clamp-2"
                                    >
                                        {stemPreview}
                                    </p>
                                    {showSecondaryHiPreview && (
                                        <p
                                            lang="hi"
                                            className="text-xs font-medium text-slate-600 dark:text-slate-400 leading-snug line-clamp-1 font-hindi"
                                        >
                                            {cleanStemHi}
                                        </p>
                                    )}
                                </div>

                                <div className="flex items-center justify-between gap-3 pt-0.5">
                                    <button
                                        type="button"
                                        data-testid={`view-solution-card-btn-${globalNumber}`}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onOpenSolution(q.id, filterMode, selectedSolutionLanguage);
                                        }}
                                        className="min-h-[44px] -ml-1 px-1 text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 text-xs font-extrabold inline-flex items-center gap-0.5 active:scale-95 touch-manipulation cursor-pointer"
                                    >
                                        <span>View solution</span>
                                        <ChevronRight className="w-4 h-4" aria-hidden="true" />
                                    </button>

                                    {/* PERF-03: Lightweight button delegating to single lifted AiExplanationButton dialog */}
                                    <button
                                        type="button"
                                        data-testid={`ask-ai-pill-${q.id}`}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            triggerHaptic('light');
                                            setActiveAiQuestion(q);
                                        }}
                                        className="min-h-[44px] px-3.5 py-1.5 rounded-full border border-indigo-200 dark:border-indigo-700/60 bg-white dark:bg-slate-800/90 text-indigo-700 dark:text-indigo-300 text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs hover:border-indigo-400 dark:hover:border-indigo-500 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                        title="Get AI Explanation"
                                    >
                                        <Sparkles className="w-3.5 h-3.5 text-sky-500 shrink-0" aria-hidden="true" />
                                        <span>Ask MindFlow AI</span>
                                    </button>
                                </div>
                            </article>
                        );
                    })}

                    {visibleSolutionsCount < filteredQuestions.length && (
                        <div ref={loadMoreSentinelRef} className="pt-2 flex justify-center">
                            <button
                                type="button"
                                data-testid="solutions-load-more-btn"
                                onClick={() => {
                                    triggerHaptic('light');
                                    setVisibleSolutionsCount((prev) =>
                                        Math.min(filteredQuestions.length, prev + SOLUTIONS_BATCH_SIZE)
                                    );
                                }}
                                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-extrabold hover:border-indigo-400 active:scale-95 touch-manipulation cursor-pointer shadow-2xs"
                            >
                                Load More ({filteredQuestions.length - visibleSolutionsCount} remaining)
                            </button>
                        </div>
                    )}
                </div>
            ) : (
                <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 text-center border border-slate-200 dark:border-slate-800 space-y-3">
                    <p className="text-slate-600 dark:text-slate-300 font-semibold text-sm">
                        {filterMode === 'saved'
                            ? 'No saved questions in this test yet. Tap Save on any question to revise it later.'
                            : filterMode === 'overtime'
                              ? hasTimingBaseline
                                  ? 'Great speed! Zero overtime questions detected in this attempt.'
                                  : showLeaderboard
                                    ? 'Peer average timing is still collecting for this test. Overtime detection will appear once peer benchmarks are ready.'
                                    : 'Average timing baseline is still collecting. Overtime detection will appear once pacing data is available.'
                              : filterMode === 'unanswered'
                                ? 'Great! You attempted every question in this test.'
                                : filterMode === 'incorrect'
                                  ? 'Awesome! Zero incorrect answers in this test.'
                                  : `No questions match the current filter (${filterMode}).`}
                    </p>
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic();
                            setFilterMode('all');
                        }}
                        className="min-h-[44px] inline-flex items-center justify-center px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold active:scale-95 touch-manipulation transition-all cursor-pointer"
                    >
                        Show All Questions ({filterCounts.all})
                    </button>
                </div>
            )}
        </div>
    );

    const renderLeaderboardTab = () => (
        <div className="space-y-4">
            {attemptMode === 'instant' && (
                <div
                    role="status"
                    data-testid="instant-mode-leaderboard-notice"
                    className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/35 px-4 py-3 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                    <div>
                        <p className="font-extrabold">Instant Answer Mode Attempt</p>
                        <p className="mt-0.5 text-xs opacity-90">
                            Your score and solutions are saved in your Review &amp; Continue Learning history. Competitive leaderboards rank only standard Timed Mock Test Mode attempts.
                        </p>
                    </div>
                    {canSwitchResultMode && (
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('medium');
                                onSwitchMode?.('mock');
                            }}
                            className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                        >
                            <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Attempt Mock Mode</span>
                        </button>
                    )}
                </div>
            )}
            {test && (
                <TestLeaderboardCard
                    tests={[test]}
                    fixedTestId={test.id}
                    limit={50}
                    refreshKey={attemptId ?? undefined}
                />
            )}
        </div>
    );

    return (
        <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-x-clip">
            <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 pt-[env(safe-area-inset-top,0px)]">
                <div className="max-w-4xl mx-auto px-4 pt-3 pb-2 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <button
                            type="button"
                            onClick={onBack}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 -ml-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors active:scale-95 touch-manipulation shrink-0 cursor-pointer"
                            aria-label={backAriaLabel}
                        >
                            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                        </button>
                        <div className="min-w-0">
                            <h1 className="text-base sm:text-lg font-black truncate text-slate-900 dark:text-white">
                                {title}
                            </h1>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                Result Hub • {formatDate(completedAtIso)}
                            </p>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setIsAiExportOpen(true);
                            }}
                            data-testid="result-export-ai-btn"
                            aria-label="Export test for AI analysis"
                            title="Export for AI (.txt)"
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 transition-colors active:scale-95 touch-manipulation shrink-0 cursor-pointer"
                        >
                            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline">Export AI</span>
                        </button>

                        <button
                            type="button"
                            onClick={onReattempt}
                            data-testid="result-retake-btn"
                            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 dark:text-indigo-300 transition-colors active:scale-95 touch-manipulation shrink-0 cursor-pointer"
                        >
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Retake</span>
                        </button>
                    </div>
                </div>

                <div className="max-w-4xl mx-auto px-4">
                    <div
                        role="tablist"
                        aria-label="Result sections"
                        className="flex items-center gap-1 sm:gap-3 border-t border-slate-100 dark:border-slate-800/80"
                    >
                        {tabs.map((tab) => {
                            const isSelected = viewMode === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    id={`result-tab-${tab.id}`}
                                    type="button"
                                    role="tab"
                                    aria-selected={isSelected}
                                    aria-controls={`result-panel-${tab.id}`}
                                    onClick={(e) =>
                                        handleSelectTab(tab.id as ResultTabId, e.currentTarget)
                                    }
                                    className={`flex-1 sm:flex-none min-h-[44px] min-w-[44px] px-3 sm:px-4 py-2 text-xs sm:text-sm font-extrabold whitespace-nowrap border-b-2 transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                        isSelected
                                            ? 'border-indigo-600 dark:border-indigo-400 text-indigo-600 dark:text-indigo-400'
                                            : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </header>

            <div className="flex-1 max-w-4xl mx-auto w-full p-4 sm:p-6 pb-20 scroll-mb-20">
                <SwipeableTabViewport
                    tabs={tabs}
                    activeTabId={viewMode}
                    onTabChange={(tabId) => setViewMode(tabId as ResultTabId)}
                    ariaLabel="Result Panels"
                    tabIdPrefix="result-tab"
                    panelIdPrefix="result-panel"
                    renderPanel={(tabId) => {
                        if (tabId === 'analysis') return renderAnalysisTab();
                        if (tabId === 'solutions' || !showLeaderboard) return renderSolutionsTab();
                        return renderLeaderboardTab();
                    }}
                />
            </div>

            <NativeDialog
                isOpen={isPaletteOpen}
                onClose={() => setIsPaletteOpen(false)}
                variant="drawer-right"
                ariaLabelledBy="quick-jump-palette-title"
                panelClassName="h-full w-full bg-white dark:bg-slate-900 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col"
            >
                <div className="space-y-4">
                    <div className="space-y-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2">
                            <h2
                                id="quick-jump-palette-title"
                                className="text-sm font-black tracking-tight text-slate-900 dark:text-white"
                            >
                                Jump to Question
                            </h2>
                            <button
                                type="button"
                                onClick={() => {
                                    triggerHaptic();
                                    setIsPaletteOpen(false);
                                }}
                                aria-label="Close question palette"
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors active:scale-95 touch-manipulation cursor-pointer"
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
                                Wrong
                            </span>
                            <span className="flex items-center gap-1 text-slate-400">
                                <span className="w-2.5 h-2.5 rounded-full bg-slate-300 dark:bg-slate-700 inline-block" />
                                Unattempted
                            </span>
                            <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                                <Bookmark className="w-3 h-3 fill-amber-500 text-amber-500" aria-hidden="true" />
                                Saved
                            </span>
                        </div>
                    </div>

                    {sections && sections.length > 0 ? (
                        <div className="max-h-[70vh] overflow-y-auto pr-1 space-y-4">
                            {sections.map((sec) => {
                                const secQuestions = sec.questionIds
                                    .map((id) => questionById.get(id))
                                    .filter((item): item is Question => Boolean(item));
                                if (secQuestions.length === 0) return null;
                                return (
                                    <div key={sec.id} className="space-y-2">
                                        <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300 px-0.5">
                                            <span className="truncate">{sec.title}</span>
                                            <span className="tabular-nums shrink-0 text-slate-400">
                                                {secQuestions.length} Qs
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
                                            {secQuestions.map((q) => {
                                                const gIdx = (globalIndexById.get(q.id) ?? 0) + 1;
                                                const optionKey = resolveQuestionOptionKeyV4(q);
                                                const ans = userAnswers[q.id];
                                                const isAnswered = Boolean(ans && String(ans).trim() !== '');
                                                const isCorrect =
                                                    isAnswered &&
                                                    !optionKey.isDeleted &&
                                                    optionKey.isAnswerCorrect(ans);
                                                const qSaved = isQuestionSaved(q);

                                                let btnStyle =
                                                    'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
                                                if (optionKey.isDeleted) {
                                                    btnStyle =
                                                        'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold';
                                                } else if (isCorrect) {
                                                    btnStyle = 'bg-emerald-500 text-white font-black';
                                                } else if (isAnswered) {
                                                    btnStyle = 'bg-rose-500 text-white font-black';
                                                }

                                                return (
                                                    <button
                                                        key={q.id}
                                                        type="button"
                                                        onClick={() => {
                                                            setIsPaletteOpen(false);
                                                            onOpenSolution(
                                                                q.id,
                                                                'all',
                                                                selectedSolutionLanguage
                                                            );
                                                        }}
                                                        className={`relative h-11 min-h-[44px] min-w-[44px] rounded-xl text-xs font-bold transition-all active:scale-95 touch-manipulation flex items-center justify-center cursor-pointer ${btnStyle}`}
                                                    >
                                                        <span>{gIdx}</span>
                                                        {qSaved && (
                                                            <span
                                                                aria-label="Saved"
                                                                className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-amber-400 border-2 border-white dark:border-slate-900"
                                                            />
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="grid grid-cols-5 sm:grid-cols-6 gap-2 max-h-[70vh] overflow-y-auto pr-1">
                            {questions.map((q, idx) => {
                                const optionKey = resolveQuestionOptionKeyV4(q);
                                const ans = userAnswers[q.id];
                                const isAnswered = Boolean(ans && String(ans).trim() !== '');
                                const isCorrect =
                                    isAnswered &&
                                    !optionKey.isDeleted &&
                                    optionKey.isAnswerCorrect(ans);
                                const qSaved = isQuestionSaved(q);

                                let btnStyle =
                                    'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300';
                                if (optionKey.isDeleted) {
                                    btnStyle =
                                        'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 font-bold';
                                } else if (isCorrect) {
                                    btnStyle = 'bg-emerald-500 text-white font-black';
                                } else if (isAnswered) {
                                    btnStyle = 'bg-rose-500 text-white font-black';
                                }

                                return (
                                    <button
                                        key={q.id}
                                        type="button"
                                        onClick={() => {
                                            setIsPaletteOpen(false);
                                            onOpenSolution(
                                                q.id,
                                                'all',
                                                selectedSolutionLanguage
                                            );
                                        }}
                                        className={`relative h-11 min-h-[44px] min-w-[44px] rounded-xl text-xs font-bold transition-all active:scale-95 touch-manipulation flex items-center justify-center cursor-pointer ${btnStyle}`}
                                    >
                                        <span>{idx + 1}</span>
                                        {qSaved && (
                                            <span
                                                aria-label="Saved"
                                                className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-amber-400 border-2 border-white dark:border-slate-900"
                                            />
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
            </NativeDialog>
            {/* PERF-03: Single lifted AI Explanation dialog instance shared across all 150 cards */}
            {activeAiQuestion && (
                <AiExplanationButton
                    key={activeAiQuestion.id}
                    question={activeAiQuestion}
                    selectedAnswer={userAnswers[activeAiQuestion.id]}
                    languageMode={solutionsLangMode}
                    open={true}
                    hideTrigger={true}
                    onOpenChange={(nextOpen) => {
                        if (!nextOpen) setActiveAiQuestion(null);
                    }}
                />
            )}

            <ResultAiExportDialog
                isOpen={isAiExportOpen}
                onClose={() => setIsAiExportOpen(false)}
                title={title}
                subtitle={subtitle}
                attemptMode={normalizedAttemptMode}
                completedAtIso={completedAtIso}
                questions={questions}
                userAnswers={userAnswers}
                timeSpentSecondsByQId={timeSpentSecondsByQId}
                totalTimeSeconds={totalTimeSeconds}
                totalMarks={totalMarks}
                negativeMarks={negativeMarks}
                passingMarks={passingMarks}
                serverScore={serverScore}
                serverAccuracy={serverAccuracy}
                serverIsQualified={serverIsQualified}
                sections={sections}
                selectedLanguageTrack={selectedLanguageTrack}
                test={test}
            />
        </div>
    );
};
