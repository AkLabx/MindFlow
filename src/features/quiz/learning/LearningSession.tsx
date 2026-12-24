import { useQuizSessionStore } from '../stores/useQuizSessionStore';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { CbtSectionSummary } from '@/features/mock-tests/components/cbt/types';
import { type LearningTimerPolicy } from '@/features/mock-tests/utils/learningTimerPolicy';
import { useNavigate } from 'react-router-dom';
import { triggerHaptic } from '@/lib/haptics';
import { SynapticLoader } from '../../../components/ui/SynapticLoader';
import {
    ArrowRight,
    Bookmark,
    Settings,
    Menu,
    ZoomIn,
    ZoomOut,
    Maximize2,
    Minimize2,
    Clock,
    ChevronLeft,
    Home,
    AlertCircle,
    X,
    Pause,
    Play,
    ChevronDown,
    ChevronUp,
    ChevronsUp,
    Languages,
    ArrowDown,
} from 'lucide-react';
import { Question, InitialFilters } from '../types';
import { QuizQuestionDisplay } from '../components/QuizQuestionDisplay';
import { QuizExplanation } from '../components/QuizExplanation';
import { QuizBreadcrumbs } from '../components/QuizBreadcrumbs';
import { TestTitlePopover } from '../components/TestTitlePopover';
import { ActiveQuestionSwipeStage } from '../components/ActiveQuestionSwipeStage';
import { useActiveQuestionSwipe } from '../hooks/useActiveQuestionSwipe';
import { useExamKeyboardShortcuts } from '../hooks/useExamKeyboardShortcuts';
import { usePreloadQuestionDiagrams } from '../hooks/usePreloadQuestionDiagrams';
import { PinchZoomDiagramDialog } from '../../../components/ui/PinchZoomDiagramDialog';
import { useAuth } from '@/features/auth/context/AuthContext';
import { SolutionAskAiCard } from '@/features/mock-tests/components/SolutionAskAiCard';
import { isPenPaperExamContext } from '@/features/mock-tests/components/cbt/types';
import { Button } from '../../../components/Button/Button';
import { Badge } from '../../../components/ui/Badge';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import { useQuizSounds } from '../hooks/useQuizSounds';
import { ActiveQuizLayout } from '../layouts/ActiveQuizLayout';
import { QuizSettingsModal } from '../components/ui/QuizSettingsModal';
import { useQuizSettingsStore } from '../stores/useQuizSettingsStore';
import { cn } from '../../../utils/cn';
import { QuizNavigationPanel } from '../components/QuizNavigationPanel';
import { APP_CONFIG } from '../../../constants/config';
import { useLearningTimer } from '../hooks/useLearningTimer';
import { NativeDialog } from '../../../components/ui/NativeDialog';
import { AdminQuestionSortControl } from '../components/AdminQuestionSortControl';
import {
    DEFAULT_ADMIN_SORT_CONFIG,
    type AdminQuestionSortConfig,
} from '../utils/questionSortUtils';
import { fetchQuestionsByIds } from '../services/questionService';
import {
    hasDevanagariInExplanation,
    parsePassageQuestion,
} from '../utils/passageParser';

interface LearningSessionProps {
    questions: Question[];
    filters: InitialFilters;
    remainingTimes: Record<string, number>;
    isPaused: boolean;
    quizName?: string;
    testId?: string | null;
    attemptId?: string | null;
    examContext?: any;

    // State from Parent
    currentIndex: number;
    answers: Record<string, string>;
    bookmarks: string[];
    timeTaken: Record<string, number>;
    hiddenOptions: Record<string, string[]>;

    // Actions
    onAnswer: (questionId: string, answer: string, timeTaken: number) => void;
    onNext: () => void;
    onPrev: () => void;
    onJump: (index: number) => void;
    onToggleBookmark: (questionId: string) => void;
    onFiftyFifty: (questionId: string, hiddenOptions: string[]) => void;

    onComplete: (results: {
        answers: Record<string, string>;
        timeTaken: Record<string, number>;
        score: number;
        bookmarks: string[];
    }) => void;
    onGoHome: () => void;
    onPause: (questionId?: string, timeLeft?: number) => void | Promise<void>;
    onResume: () => void;
    onSaveTimer: (questionId: string, time: number) => void;
    modeBadgeLabel?: string;
    learningTimerPolicy?: LearningTimerPolicy;
    pauseBehavior?: 'navigate_dashboard' | 'custom_callback';
    finishButtonLabel?: string;
    initialLanguageMode?: 'bilingual' | 'english' | 'hindi';
    showAdminControls?: boolean;
    onReorderQuestions?: (newOrder: Question[]) => void;
    onQuestionUpdated?: (updatedQuestion: Question) => void;
    onEditModalOpenChange?: (isOpen: boolean) => void;
    adminSortSlot?: React.ReactNode;
    sections?: CbtSectionSummary[];
    paperLabelByQId?: Record<string, string>;
}

const DEFAULT_LEARNING_ZOOM_REM = 0.8;
const MIN_LEARNING_ZOOM_REM = 0.6;
const MAX_LEARNING_ZOOM_REM = 1.4;
const NOOP_ANSWER_SELECT = () => {};

type LearningLanguageMode = 'bilingual' | 'en' | 'hi';

const mapInitialLanguageToViewMode = (
    mode?: 'bilingual' | 'english' | 'hindi'
): LearningLanguageMode => {
    if (mode === 'english') return 'en';
    if (mode === 'hindi') return 'hi';
    return 'bilingual';
};

const EMPTY_SECTIONS: CbtSectionSummary[] = [];

export const LearningSession: React.FC<LearningSessionProps> = ({
    questions,
    filters,
    remainingTimes,
    isPaused,
    quizName,
    testId = null,
    attemptId = null,
    examContext,
    currentIndex,
    answers,
    bookmarks,
    timeTaken,
    hiddenOptions,
    onAnswer,
    onNext,
    onPrev,
    onJump,
    onToggleBookmark,
    onFiftyFifty,
    onComplete,
    onGoHome,
    onPause,
    onResume,
    onSaveTimer,
    modeBadgeLabel,
    learningTimerPolicy,
    pauseBehavior = 'navigate_dashboard',
    finishButtonLabel,
    initialLanguageMode,
    showAdminControls = true,
    onReorderQuestions,
    onQuestionUpdated,
    onEditModalOpenChange,
    adminSortSlot,
    sections = EMPTY_SECTIONS,
    paperLabelByQId,
}) => {
    const navigate = useNavigate();
    const { user, profile } = useAuth();

    // Global persisted user preferences (SSOT)
    const isSoundEnabled = useSettingsStore((s) => s.isSoundEnabled);
    const isHapticEnabled = useSettingsStore((s) => s.isHapticEnabled);
    const storedLearningZoom = useSettingsStore((s) => s.learningZoomLevel);
    const setStoredLearningZoom = useSettingsStore((s) => s.setLearningZoomLevel);
    const storedLanguageMode = useSettingsStore((s) => s.preferredLanguageMode);
    const setStoredLanguageMode = useSettingsStore((s) => s.setPreferredLanguageMode);

    // Gameplay settings
    const isExplanationEnabled = useQuizSettingsStore((s) => s.isExplanationEnabled);
    const isTimerEnabled = useQuizSettingsStore((s) => s.isTimerEnabled);
    const autoScrollToExplanation = useQuizSettingsStore((s) => s.autoScrollToExplanation);

    const configuredSecondsPerQuestion =
        learningTimerPolicy?.mode === 'untimed'
            ? 0
            : learningTimerPolicy?.mode === 'per_question'
              ? learningTimerPolicy.secondsPerQuestion ?? APP_CONFIG.TIMERS.LEARNING_MODE_DEFAULT
              : APP_CONFIG.TIMERS.LEARNING_MODE_DEFAULT;
    const effectiveTimerEnabled =
        learningTimerPolicy?.mode === 'untimed'
            ? false
            : learningTimerPolicy?.mode === 'per_question'
              ? true
              : isTimerEnabled;

    // Synthesized Sounds (singleton AudioContext)
    const { playTap, playCorrect, playWrong, playTick, playSubmit } = useQuizSounds(isSoundEnabled);

    // UI State (Local)
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isNavOpen, setIsNavOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [zoomedExplanationImageUrl, setZoomedExplanationImageUrl] = useState<string | null>(null);

    const storeReorderActiveQuestions = useQuizSessionStore((s) => s.reorderActiveQuestions);
    const hydrateQuestions = useQuizSessionStore((s) => s.hydrateQuestions);

    useEffect(() => {
        onEditModalOpenChange?.(isEditModalOpen);
        return () => {
            if (isEditModalOpen) onEditModalOpenChange?.(false);
        };
    }, [isEditModalOpen, onEditModalOpenChange]);

    const handleLearningQuestionUpdated = useCallback(
        (updated: Question) => {
            hydrateQuestions([updated]);
            onQuestionUpdated?.(updated);
        },
        [hydrateQuestions, onQuestionUpdated]
    );
    const [collapsedPassageKeys, setCollapsedPassageKeys] = useState<Record<string, boolean>>({});

    const handleTogglePassageCollapse = useCallback((passageKey: string) => {
        if (isHapticEnabled) triggerHaptic('selection');
        setCollapsedPassageKeys((prev) => ({
            ...prev,
            [passageKey]: !prev[passageKey],
        }));
    }, [isHapticEnabled]);
    const effectiveReorderQuestions = onReorderQuestions ?? storeReorderActiveQuestions;
    const [adminSortConfig, setAdminSortConfig] = useState<AdminQuestionSortConfig>(
        DEFAULT_ADMIN_SORT_CONFIG
    );

    const scrollContainerRef = useRef<HTMLElement | null>(null);
    const explanationSectionRef = useRef<HTMLDivElement | null>(null);
    const [showJumpToExplanationPill, setShowJumpToExplanationPill] = useState(false);
    const [showExplanationCoachMark, setShowExplanationCoachMark] = useState(false);
    const coachMarkShownForQRef = useRef<Set<string>>(new Set());
    const [bookmarkSnackbar, setBookmarkSnackbar] = useState<{
        id: number;
        saved: boolean;
    } | null>(null);
    const bookmarkSnackbarTimerRef = useRef<number | null>(null);

    const accountCreatedRaw = user?.created_at || profile?.created_at;
    const accountCreatedMs = accountCreatedRaw ? Date.parse(String(accountCreatedRaw)) : NaN;
    const isAccountUnderOneYear =
        !Number.isFinite(accountCreatedMs) ||
        Date.now() - accountCreatedMs < 365 * 24 * 60 * 60 * 1000;

    useEffect(() => {
        return () => {
            if (bookmarkSnackbarTimerRef.current !== null) {
                window.clearTimeout(bookmarkSnackbarTimerRef.current);
            }
        };
    }, []);

    const handleHydratePlaceholders = useCallback(
        async (ids: string[]): Promise<Question[]> => {
            const hydratedAll: Question[] = [];
            const CHUNK_SIZE = 100;
            for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
                const chunk = ids.slice(i, i + CHUNK_SIZE);
                const fetched = await fetchQuestionsByIds(chunk);
                if (fetched.length > 0) {
                    hydratedAll.push(...fetched);
                }
            }
            if (hydratedAll.length > 0) {
                hydrateQuestions(hydratedAll);
            }
            return hydratedAll;
        },
        [hydrateQuestions]
    );

    const handleLocalAdminSort = useCallback(
        (nextConfig: AdminQuestionSortConfig, sorted: Question[]) => {
            setAdminSortConfig(nextConfig);
            effectiveReorderQuestions(sorted);
            if (sorted.length > 0) {
                onJump(0);
            }
        },
        [effectiveReorderQuestions, onJump]
    );

    const isToolbarExpanded = useQuizSessionStore((s) => s.isToolbarExpanded);
    const toggleToolbar = useQuizSessionStore((s) => s.toggleToolbar);
    const [zoomLevel, setZoomLevelState] = useState<number>(
        storedLearningZoom || DEFAULT_LEARNING_ZOOM_REM
    );
    const zoomLevelRef = useRef<number>(zoomLevel);
    zoomLevelRef.current = zoomLevel;
    const [isFullScreen, setIsFullScreen] = useState(false);
    const [isExitingOnPause, setIsExitingOnPause] = useState(false);
    const [languageMode, setLanguageModeState] = useState<LearningLanguageMode>(() =>
        initialLanguageMode
            ? mapInitialLanguageToViewMode(initialLanguageMode)
            : storedLanguageMode || 'bilingual'
    );
    const languageModeRef = useRef<LearningLanguageMode>(languageMode);
    languageModeRef.current = languageMode;

    const setZoomLevel = useCallback(
        (updater: number | ((prev: number) => number)) => {
            const raw = typeof updater === 'function' ? updater(zoomLevelRef.current) : updater;
            const clamped = Math.max(
                MIN_LEARNING_ZOOM_REM,
                Math.min(MAX_LEARNING_ZOOM_REM, Number(raw.toFixed(2)))
            );
            zoomLevelRef.current = clamped;
            setZoomLevelState(clamped);
            setStoredLearningZoom(clamped);
        },
        [setStoredLearningZoom]
    );

    const setLanguageMode = useCallback(
        (updater: LearningLanguageMode | ((prev: LearningLanguageMode) => LearningLanguageMode)) => {
            const next =
                typeof updater === 'function' ? updater(languageModeRef.current) : updater;
            languageModeRef.current = next;
            setLanguageModeState(next);
            setStoredLanguageMode(next);
        },
        [setStoredLanguageMode]
    );

    useEffect(() => {
        if (initialLanguageMode) {
            setLanguageModeState(mapInitialLanguageToViewMode(initialLanguageMode));
        }
    }, [initialLanguageMode]);

    // Pop-up state for timer expiry
    const [showTimeUpModal, setShowTimeUpModal] = useState(false);

    const currentQuestion = questions[currentIndex];
    const currentQuestionId = currentQuestion?.id ?? '';

    const userAnswer = currentQuestionId ? answers[currentQuestionId] : undefined;
    const isAnswered = !!userAnswer;
    const isTimeOut = userAnswer === 'TIME_UP';
    const currentHiddenOptions = currentQuestionId ? hiddenOptions[currentQuestionId] || [] : [];
    const isFiftyFiftyUsed = currentHiddenOptions.length > 0;

    // Pre-hydrate adjacent (+1 / -1) question & explanation diagrams during idle time
    usePreloadQuestionDiagrams(
        [questions[currentIndex + 1], questions[currentIndex - 1]],
        { includeExplanation: true }
    );

    const questionMountTimeRef = useRef(Date.now());
    const prevAnsweredQuestionRef = useRef<{ qId: string; answered: boolean }>({
        qId: currentQuestionId,
        answered: isAnswered,
    });

    // Auto-scroll question pane to top on question switch (#3) and reset explanation pill/coach-mark
    useEffect(() => {
        if (!currentQuestionId) return;
        questionMountTimeRef.current = Date.now();
        setShowJumpToExplanationPill(false);
        setShowExplanationCoachMark(false);
        prevAnsweredQuestionRef.current = { qId: currentQuestionId, answered: isAnswered };
        if (typeof scrollContainerRef.current?.scrollTo === 'function') {
            scrollContainerRef.current.scrollTo({ top: 0, behavior: 'auto' });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentQuestionId]);

    // Dual-mode Explanation Reveal Scroll (#4):
    // When user answers a question freshly and explanations are enabled:
    // - autoScrollToExplanation === true  -> smoothly scroll to revealed explanation
    // - autoScrollToExplanation === false -> stay on options, show 1-tap "See Explanation ↓" pill,
    //   and display subtle Instagram-Reels-style swipe-up coach-mark on Q1–Q2 (< 1 year account)
    useEffect(() => {
        const prev = prevAnsweredQuestionRef.current;
        const justAnsweredThisQuestion =
            prev.qId === currentQuestionId && !prev.answered && isAnswered;
        prevAnsweredQuestionRef.current = { qId: currentQuestionId, answered: isAnswered };

        if (!justAnsweredThisQuestion || !isExplanationEnabled) return;

        if (autoScrollToExplanation) {
            setShowJumpToExplanationPill(false);
            setShowExplanationCoachMark(false);
            const timer = window.setTimeout(() => {
                if (typeof explanationSectionRef.current?.scrollIntoView === 'function') {
                    explanationSectionRef.current.scrollIntoView({
                        behavior: 'smooth',
                        block: 'start',
                    });
                }
            }, 90);
            return () => window.clearTimeout(timer);
        } else {
            setShowJumpToExplanationPill(true);
            if (
                currentIndex <= 1 &&
                isAccountUnderOneYear &&
                !coachMarkShownForQRef.current.has(currentQuestionId)
            ) {
                coachMarkShownForQRef.current.add(currentQuestionId);
                setShowExplanationCoachMark(true);
            }
        }
    }, [
        autoScrollToExplanation,
        currentIndex,
        currentQuestionId,
        isAccountUnderOneYear,
        isAnswered,
        isExplanationEnabled,
    ]);

    // Auto-dismiss swipe-up coach-mark gracefully after 5 seconds
    useEffect(() => {
        if (!showExplanationCoachMark) return;
        const timer = window.setTimeout(() => {
            setShowExplanationCoachMark(false);
        }, 5000);
        return () => window.clearTimeout(timer);
    }, [showExplanationCoachMark]);

    // Hide "See Explanation ↓" pill & coach-mark automatically when user manually scrolls explanation into view
    useEffect(() => {
        if (!showJumpToExplanationPill && !showExplanationCoachMark) return;
        const scroller = scrollContainerRef.current;
        const target = explanationSectionRef.current;
        if (!scroller) return;

        const handleScroll = () => {
            if (scroller.scrollTop > 36) {
                setShowExplanationCoachMark(false);
            }
            if (target) {
                const scrollerRect = scroller.getBoundingClientRect();
                const targetRect = target.getBoundingClientRect();
                if (targetRect.top <= scrollerRect.bottom - 60) {
                    setShowJumpToExplanationPill(false);
                    setShowExplanationCoachMark(false);
                }
            }
        };

        scroller.addEventListener('scroll', handleScroll, { passive: true });
        return () => scroller.removeEventListener('scroll', handleScroll);
    }, [showJumpToExplanationPill, showExplanationCoachMark]);

    const handleJumpToExplanation = useCallback(() => {
        triggerHaptic('selection');
        playTap();
        setShowJumpToExplanationPill(false);
        setShowExplanationCoachMark(false);
        if (typeof explanationSectionRef.current?.scrollIntoView === 'function') {
            explanationSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, [playTap]);

    const canSwipePrev = currentIndex > 0;
    const canSwipeNext = currentIndex < questions.length - 1;
    const prevQuestionItem = canSwipePrev ? questions[currentIndex - 1] : undefined;
    const nextQuestionItem = canSwipeNext ? questions[currentIndex + 1] : undefined;

    const { viewportRef, trackRef, activePanelRef, touchHandlers } = useActiveQuestionSwipe({
        activeKey: currentQuestionId || `idx-${currentIndex}`,
        canSwipePrev,
        canSwipeNext,
        onPrev: () => {
            setShowTimeUpModal(false);
            onPrev();
        },
        onNext: () => {
            setShowTimeUpModal(false);
            onNext();
        },
        onBlockedNext: () => {
            if (isHapticEnabled) triggerHaptic('selection');
        },
        disabled: isPaused || isSettingsOpen || isNavOpen || isEditModalOpen,
        contentVersion: `${isAnswered}-${languageMode}`,
    });

    // Safety check: if question is undefined, show loader
    if (!currentQuestion) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 p-6 select-none">
                <SynapticLoader size="lg" />
            </div>
        );
    }

    const resolvedExplanationLanguage: 'bilingual' | 'english' | 'hindi' =
        languageMode === 'en' ? 'english' : languageMode === 'hi' ? 'hindi' : 'bilingual';
    const hasHindiContent = Boolean(
        currentQuestion.question_hi ||
            (Array.isArray(currentQuestion.options_hi) && currentQuestion.options_hi.some(Boolean)) ||
            hasDevanagariInExplanation(currentQuestion.explanation)
    );
    const hasActivePassage = Boolean(
        parsePassageQuestion(currentQuestion.question) ||
            parsePassageQuestion(currentQuestion.question_hi)
    );
    const correctNorm = String(currentQuestion.correct ?? '').trim().toLowerCase();
    const correctIdx = (currentQuestion.options ?? []).findIndex(
        (opt) => String(opt ?? '').trim().toLowerCase() === correctNorm
    );
    const correctOptionNumber = correctIdx >= 0 ? correctIdx + 1 : null;

    const allowStrikeThrough = isPenPaperExamContext(
        examContext ?? {
            name: quizName,
            examName: filters?.examName ?? currentQuestion.examName,
        }
    );

    const handleCycleLanguage = useCallback(() => {
        if (isHapticEnabled) triggerHaptic('light');
        playTap();
        setLanguageMode((prev) => {
            if (!hasHindiContent) return prev === 'en' ? 'bilingual' : 'en';
            return prev === 'bilingual' ? 'en' : prev === 'en' ? 'hi' : 'bilingual';
        });
    }, [isHapticEnabled, hasHindiContent, playTap, setLanguageMode]);

    const finishSession = () => {
        let score = 0;
        questions.forEach((q) => {
            if (answers[q.id] === q.correct) score++;
        });

        if (isHapticEnabled) triggerHaptic('success');
        playSubmit();

        if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
        }

        onComplete({
            answers,
            timeTaken: timeTaken || {},
            score,
            bookmarks,
        });
    };

    // Handle Timer Expiry
    const handleTimeUp = useCallback(() => {
        setShowTimeUpModal(true);
        if (isHapticEnabled) triggerHaptic('error');
        onAnswer(currentQuestion.id, 'TIME_UP', 0);
        playWrong();
    }, [currentQuestion.id, playWrong, onAnswer, isHapticEnabled]);

    // Auto-close Time Up Modal after 2 seconds
    useEffect(() => {
        if (showTimeUpModal) {
            const timer = setTimeout(() => {
                setShowTimeUpModal(false);
            }, 2000);
            return () => clearTimeout(timer);
        }
    }, [showTimeUpModal]);

    const rawSavedRemaining = remainingTimes[currentQuestion.id];
    const resolvedInitialTime =
        !effectiveTimerEnabled || configuredSecondsPerQuestion <= 0
            ? 0
            : rawSavedRemaining !== undefined && Number.isFinite(rawSavedRemaining)
              ? Math.min(configuredSecondsPerQuestion, Math.max(0, Math.trunc(rawSavedRemaining)))
              : configuredSecondsPerQuestion;

    // Dedicated Learning Timer
    const { timeLeft, timeLeftRef, formatTime } = useLearningTimer({
        initialTime: resolvedInitialTime,
        questionId: currentQuestion.id,
        isPaused: isPaused || isAnswered || !effectiveTimerEnabled || isEditModalOpen,
        onTimeUp: handleTimeUp,
        onTick: (time) => {
            if (time <= 5 && time > 0) playTick();
        },
    });

    // Save timer when unmounting, pausing, or changing questions (only when countdown is active)
    const onSaveTimerRef = useRef(onSaveTimer);
    onSaveTimerRef.current = onSaveTimer;
    useEffect(() => {
        return () => {
            if (effectiveTimerEnabled && !isAnswered && !isPaused) {
                onSaveTimerRef.current(currentQuestion.id, timeLeftRef.current);
            }
        };
    }, [currentQuestion.id, effectiveTimerEnabled, isAnswered, isPaused]);

    const handlePause = async () => {
        if (isHapticEnabled) triggerHaptic('light');
        playTap();
        const remainingArg = effectiveTimerEnabled ? timeLeftRef.current : undefined;
        if (pauseBehavior === 'custom_callback') {
            await Promise.resolve(onPause(currentQuestion.id, remainingArg));
            return;
        }
        setIsExitingOnPause(true);
        await Promise.resolve(onPause(currentQuestion.id, remainingArg));
        navigate('/dashboard');
    };

    const handleResume = () => {
        if (isHapticEnabled) triggerHaptic('light');
        playTap();
        onResume();
    };

    const handleFiftyFifty = () => {
        const isTimerExpired = effectiveTimerEnabled && timeLeft === 0;
        if (isAnswered || isTimeOut || isFiftyFiftyUsed || isTimerExpired) return;
        if (isHapticEnabled) triggerHaptic('medium');
        playTap();

        const incorrectOptions = currentQuestion.options.filter(
            (opt) => opt !== currentQuestion.correct
        );
        const shuffled = [...incorrectOptions].sort(() => 0.5 - Math.random());
        const countToHide = Math.floor(currentQuestion.options.length / 2);
        const optionsToHide = shuffled.slice(0, countToHide);

        onFiftyFifty(currentQuestion.id, optionsToHide);
    };

    const handleAnswerSelect = useCallback(
        (option: string) => {
            if (isAnswered || !currentQuestionId) return;

            const exactSpentMs = Date.now() - questionMountTimeRef.current;
            onAnswer(currentQuestionId, option, exactSpentMs);

            if (option === currentQuestion?.correct) {
                if (isHapticEnabled) triggerHaptic('success');
                playCorrect();
            } else {
                if (isHapticEnabled) triggerHaptic('error');
                playWrong();
            }
        },
        [currentQuestion?.correct, currentQuestionId, isAnswered, isHapticEnabled, onAnswer, playCorrect, playWrong]
    );

    const handleNextClick = useCallback(() => {
        if (isHapticEnabled) triggerHaptic('light');
        playTap();
        setShowTimeUpModal(false);
        if (currentIndex < questions.length - 1) {
            onNext();
        } else {
            finishSession();
        }
    }, [currentIndex, isHapticEnabled, onNext, playTap, questions.length]);

    const handlePrevClick = useCallback(() => {
        if (isHapticEnabled) triggerHaptic('light');
        playTap();
        setShowTimeUpModal(false);
        if (currentIndex > 0) {
            onPrev();
        }
    }, [currentIndex, isHapticEnabled, onPrev, playTap]);

    const toggleFullScreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
            setIsFullScreen(true);
        } else if (document.exitFullscreen) {
            document.exitFullscreen().catch(() => {});
            setIsFullScreen(false);
        }
    };

    const isCurrentBookmarked = bookmarks.includes(currentQuestion.id);

    const handleTriggerBookmark = useCallback(() => {
        if (isHapticEnabled) triggerHaptic('medium');
        playTap();
        const willSave = !isCurrentBookmarked;
        onToggleBookmark(currentQuestion.id);
        setBookmarkSnackbar({ id: Date.now(), saved: willSave });
        if (bookmarkSnackbarTimerRef.current !== null) {
            window.clearTimeout(bookmarkSnackbarTimerRef.current);
        }
        bookmarkSnackbarTimerRef.current = window.setTimeout(() => {
            setBookmarkSnackbar(null);
            bookmarkSnackbarTimerRef.current = null;
        }, 1800);
    }, [currentQuestion.id, isCurrentBookmarked, isHapticEnabled, onToggleBookmark, playTap]);

    // Keyboard shortcuts (`1–4`/`N`/`P`/`M`/`B`) for desktop & external keyboards
    useExamKeyboardShortcuts({
        disabled:
            isPaused ||
            isSettingsOpen ||
            isNavOpen ||
            isEditModalOpen ||
            Boolean(zoomedExplanationImageUrl) ||
            showTimeUpModal,
        optionCount: currentQuestion.options?.length ?? 0,
        onSelectOption: (optIdx) => {
            if (isAnswered) return;
            const candidate = currentQuestion.options?.[optIdx];
            if (!candidate || currentHiddenOptions.includes(candidate)) return;
            handleAnswerSelect(candidate);
        },
        onNext: () => {
            if (!isAnswered && currentIndex >= questions.length - 1) return;
            handleNextClick();
        },
        onPrev: () => {
            if (currentIndex > 0) {
                handlePrevClick();
            }
        },
        onMark: () => {
            if (isHapticEnabled) triggerHaptic('light');
            playTap();
            setIsNavOpen((prev) => !prev);
        },
        onBookmark: handleTriggerBookmark,
    });

    const compactLangLabel =
        languageMode === 'en' ? 'EN' : languageMode === 'hi' ? 'हिं' : 'EN+हिं';
    const compactModePill =
        modeBadgeLabel?.toLowerCase() === 'learning mode' ? 'Learning' : modeBadgeLabel;

    // --- RENDER ---

    const header = (
        <div className="w-full relative z-20 flex flex-col select-none">
            {/* Primary Quiz Title Bar */}
            <div className="relative flex items-center justify-between gap-1.5 px-2.5 sm:px-4 py-2 bg-indigo-600 dark:bg-indigo-900 text-white w-full pt-[max(0.65rem,env(safe-area-inset-top))]">
                <div className="flex items-center gap-1.5 sm:gap-2 overflow-hidden flex-1 min-w-0">
                    <button
                        type="button"
                        onClick={() => {
                            if (isHapticEnabled) triggerHaptic('light');
                            playTap();
                            onGoHome();
                        }}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-indigo-700 dark:hover:bg-indigo-800 rounded-xl transition-all active:scale-90 touch-manipulation shrink-0 cursor-pointer"
                        title="Go Home"
                        aria-label="Go Home"
                    >
                        <Home className="w-5 h-5 text-white" aria-hidden="true" />
                    </button>

                    <TestTitlePopover
                        title={quizName || 'Learning Session'}
                        badge={modeBadgeLabel || 'Learning Mode'}
                        subtitle={`Question ${currentIndex + 1} of ${questions.length}`}
                        variant="indigo"
                        titleClassName="font-semibold text-white text-sm sm:text-base md:text-lg"
                    />

                    {modeBadgeLabel && (
                        <span
                            data-testid="cbt-instant-mode-badge"
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-400/20 text-emerald-100 border border-emerald-300/40 shrink-0"
                        >
                            <span className="sm:hidden">{compactModePill}</span>
                            <span className="hidden sm:inline">{modeBadgeLabel}</span>
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                    {adminSortSlot ?? (
                        <AdminQuestionSortControl
                            questions={questions}
                            sortConfig={adminSortConfig}
                            onSortChange={handleLocalAdminSort}
                            onHydratePlaceholders={
                                onReorderQuestions ? undefined : handleHydratePlaceholders
                            }
                            variant="indigo"
                        />
                    )}
                    {!isToolbarExpanded && (
                        <button
                            type="button"
                            onClick={handleCycleLanguage}
                            aria-label={`Switch display language (current: ${languageMode})`}
                            data-testid="learning-header-lang-btn"
                            className="min-w-[44px] min-h-[44px] px-2 flex items-center justify-center gap-1 hover:bg-indigo-700 dark:hover:bg-indigo-800 rounded-xl transition-all active:scale-95 touch-manipulation text-xs font-bold text-white cursor-pointer"
                            title="Switch Language"
                        >
                            <Languages className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>{compactLangLabel}</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => {
                            if (isHapticEnabled) triggerHaptic('light');
                            playTap();
                            toggleToolbar();
                        }}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-indigo-700 dark:hover:bg-indigo-800 rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer"
                        title={isToolbarExpanded ? 'Collapse Tools' : 'Expand Tools'}
                        aria-label={isToolbarExpanded ? 'Collapse Tools' : 'Expand Tools'}
                    >
                        {isToolbarExpanded ? (
                            <ChevronUp className="w-5 h-5 text-white" aria-hidden="true" />
                        ) : (
                            <ChevronDown className="w-5 h-5 text-white" aria-hidden="true" />
                        )}
                    </button>
                    <button
                        type="button"
                        onClick={handlePause}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-indigo-700 dark:hover:bg-indigo-800 rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer"
                        title="Pause Quiz"
                        aria-label="Pause Quiz"
                        data-testid="pause-button"
                    >
                        <Pause className="w-5 h-5 fill-current text-white" aria-hidden="true" />
                    </button>
                </div>

                {/* Embedded Timer / Progress Bar */}
                <div className="absolute bottom-0 left-0 w-full h-[3px] bg-black/10 dark:bg-black/20">
                    {effectiveTimerEnabled ? (
                        <div
                            className={cn(
                                'h-full transition-all duration-1000 ease-linear',
                                timeLeft <= 5
                                    ? 'bg-red-400'
                                    : timeLeft <= 15
                                      ? 'bg-amber-400'
                                      : 'bg-white/90'
                            )}
                            style={{
                                width: `${
                                    configuredSecondsPerQuestion > 0
                                        ? Math.min(
                                              100,
                                              Math.max(
                                                  0,
                                                  (timeLeft / configuredSecondsPerQuestion) * 100
                                              )
                                          )
                                        : 100
                                }%`,
                            }}
                        />
                    ) : (
                        <div
                            className="h-full bg-white/90 transition-all duration-1000 ease-linear"
                            style={{ width: '100%' }}
                        />
                    )}
                </div>
            </div>

            {/* Secondary Single-Row Compact Utility Toolbar (Collapsible, Zero Clipping on 360-390px) */}
            <div
                data-testid="learning-utility-toolbar"
                className={cn(
                    'w-full bg-white dark:bg-gray-800 transition-all duration-300 ease-in-out origin-top border-b border-gray-100 dark:border-gray-800',
                    isToolbarExpanded
                        ? 'max-h-24 opacity-100 px-2.5 py-1.5 sm:px-4 sm:py-2.5'
                        : 'max-h-0 opacity-0 overflow-hidden py-0 border-transparent'
                )}
            >
                <div className="flex items-center justify-between gap-2 w-full">
                    {/* Desktop Breadcrumbs */}
                    <div className="hidden sm:block min-w-0 truncate">
                        {filters && (filters.subject?.length > 0 || filters.examName) ? (
                            <QuizBreadcrumbs filters={filters} onGoHome={onGoHome} />
                        ) : (
                            <div />
                        )}
                    </div>

                    {/* Single-Row Compact Tools Group — fits 360–390px smartphones cleanly without cutting icons */}
                    <div className="flex items-center justify-between sm:justify-end gap-1 sm:gap-2 overflow-x-auto no-scrollbar flex-nowrap w-full sm:w-auto">
                        {/* Left pair: Question Counter + Timer */}
                        <div className="flex items-center gap-1.5 shrink-0">
                            <span
                                data-testid="learning-question-counter"
                                className="text-xs font-bold text-gray-600 dark:text-gray-300 tabular-nums whitespace-nowrap shrink-0"
                            >
                                {currentIndex + 1}/{questions.length}
                            </span>

                            {effectiveTimerEnabled ? (
                                <Badge
                                    variant="neutral"
                                    icon={<Clock className="w-3 h-3" />}
                                    className={cn(
                                        'font-mono text-[11px] font-bold tabular-nums px-1.5 py-0.5 justify-center transition-colors shrink-0',
                                        timeLeft <= 5
                                            ? 'bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-900/50 animate-pulse'
                                            : timeLeft <= 15
                                              ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-900/50'
                                              : 'bg-gray-50 dark:bg-gray-900'
                                    )}
                                >
                                    {formatTime(timeLeft)}
                                </Badge>
                            ) : learningTimerPolicy?.mode === 'untimed' ? (
                                <Badge
                                    variant="neutral"
                                    data-testid="learning-untimed-badge"
                                    className="text-[11px] font-bold px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 shrink-0"
                                >
                                    Untimed
                                </Badge>
                            ) : null}
                        </div>

                        {/* Right tools: Single Cycling Language Button + Zoom + Fullscreen + Bookmark */}
                        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                            {/* Single-Button Language Cycler (EN+हिं -> EN -> हिं) */}
                            <button
                                type="button"
                                onClick={handleCycleLanguage}
                                aria-label={`Switch display language (current: ${languageMode})`}
                                data-testid="learning-lang-cycle-btn"
                                title="Tap to switch language (EN+हिं / EN / हिन्दी)"
                                className="min-h-[44px] min-w-[44px] px-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold inline-flex items-center justify-center gap-1 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                            >
                                <Languages className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span className="whitespace-nowrap">{compactLangLabel}</span>
                            </button>

                            {/* Compact Zoom Controls */}
                            <div className="flex items-center border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden bg-gray-50 dark:bg-gray-900 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (isHapticEnabled) triggerHaptic('light');
                                        playTap();
                                        setZoomLevel((z) => z - 0.1);
                                    }}
                                    className="min-w-[40px] sm:min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 active:scale-95 touch-manipulation cursor-pointer"
                                    aria-label="Zoom out"
                                >
                                    <ZoomOut className="w-4 h-4" aria-hidden="true" />
                                </button>
                                <div className="w-px h-4 bg-gray-200 dark:bg-gray-700" />
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (isHapticEnabled) triggerHaptic('light');
                                        playTap();
                                        setZoomLevel((z) => z + 0.1);
                                    }}
                                    className="min-w-[40px] sm:min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300 active:scale-95 touch-manipulation cursor-pointer"
                                    aria-label="Zoom in"
                                >
                                    <ZoomIn className="w-4 h-4" aria-hidden="true" />
                                </button>
                            </div>

                            {/* Fullscreen Toggle */}
                            <button
                                type="button"
                                onClick={() => {
                                    if (isHapticEnabled) triggerHaptic('light');
                                    playTap();
                                    toggleFullScreen();
                                }}
                                data-testid="learning-fullscreen-btn"
                                className="min-w-[44px] min-h-[44px] items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 flex shrink-0 active:scale-95 touch-manipulation cursor-pointer"
                                aria-label="Toggle fullscreen"
                            >
                                {isFullScreen ? (
                                    <Minimize2 className="w-4 h-4" aria-hidden="true" />
                                ) : (
                                    <Maximize2 className="w-4 h-4" aria-hidden="true" />
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {sections.length > 1 && (
                <nav
                    aria-label="Exam Paper Sections"
                    data-testid="learning-part-tabs-rail"
                    data-h-rail="true"
                    className="w-full bg-slate-50 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 overflow-x-auto hide-scrollbar"
                >
                    <div className="px-2.5 sm:px-4 py-1.5 flex items-center gap-1.5 whitespace-nowrap">
                        {sections.map((sec) => {
                            const isActiveTab = sec.indices.includes(currentIndex);
                            return (
                                <button
                                    key={sec.id}
                                    type="button"
                                    data-testid={`learning-part-tab-${sec.id}`}
                                    aria-current={isActiveTab ? 'true' : undefined}
                                    onClick={() => {
                                        if (isHapticEnabled) triggerHaptic('light');
                                        playTap();
                                        onJump(sec.startIndex);
                                    }}
                                    className={cn(
                                        'min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 border',
                                        isActiveTab
                                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                    )}
                                >
                                    <span>{sec.shortName || sec.name}</span>
                                    <span
                                        className={cn(
                                            'px-1.5 py-0.5 rounded-full text-[10px] tabular-nums',
                                            isActiveTab
                                                ? 'bg-white/20 text-white'
                                                : 'bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                                        )}
                                    >
                                        {sec.totalCount}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </nav>
            )}
        </div>
    );

    const footer = (
        <div className="px-2.5 py-2.5 sm:px-4 sm:py-3.5 bg-white dark:bg-gray-800 border-t border-gray-100 dark:border-gray-800 w-full shadow-[0_-8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.2)] select-none">
            <div className="max-w-md mx-auto flex items-center justify-between gap-1.5 sm:gap-2">
                {/* Settings */}
                <button
                    type="button"
                    onClick={() => {
                        if (isHapticEnabled) triggerHaptic('light');
                        playTap();
                        setIsSettingsOpen(true);
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all active:scale-95 touch-manipulation border border-gray-200 dark:border-gray-700 shrink-0 flex items-center justify-center cursor-pointer"
                    title="Settings"
                    aria-label="Quiz Settings"
                >
                    <Settings className="w-5 h-5" aria-hidden="true" />
                </button>

                {/* Menu */}
                <button
                    type="button"
                    onClick={() => {
                        if (isHapticEnabled) triggerHaptic('light');
                        playTap();
                        setIsNavOpen(true);
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-gray-50 dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all active:scale-95 touch-manipulation border border-gray-200 dark:border-gray-700 flex items-center justify-center shrink-0 cursor-pointer"
                    title="Side Panel"
                    aria-label="Question Navigation Map"
                >
                    <Menu className="w-5 h-5" strokeWidth={2.5} aria-hidden="true" />
                </button>

                <div className="w-px h-8 bg-gray-200 dark:bg-gray-700 mx-0.5 shrink-0 hidden sm:block" />

                {/* Previous */}
                <button
                    type="button"
                    onClick={handlePrevClick}
                    disabled={currentIndex === 0}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-gray-50 dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-95 touch-manipulation border border-gray-200 dark:border-gray-700 shrink-0 flex items-center justify-center cursor-pointer"
                    title="Previous Question (P / ←)"
                    aria-label="Previous Question"
                >
                    <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={2.5} aria-hidden="true" />
                </button>

                {/* 50:50 Lifeline Button (Pill) */}
                <button
                    type="button"
                    onClick={handleFiftyFifty}
                    disabled={isAnswered || isTimeOut || isFiftyFiftyUsed}
                    className={cn(
                        'flex-1 min-w-[3.75rem] sm:min-w-[4.5rem] max-w-[5.5rem] min-h-[44px] px-2 sm:px-3 rounded-full font-bold text-xs sm:text-sm text-center transition-all flex items-center justify-center border touch-manipulation cursor-pointer',
                        isAnswered || isTimeOut || isFiftyFiftyUsed
                            ? 'bg-gray-50 dark:bg-gray-800 text-gray-400 dark:text-gray-500 border-gray-200 dark:border-gray-700 cursor-not-allowed'
                            : 'bg-amber-400 hover:bg-amber-500 text-amber-950 border-amber-500/20 shadow-[0_2px_10px_rgba(251,191,36,0.2)] active:scale-95'
                    )}
                    title="50:50 Lifeline"
                >
                    50:50
                </button>

                {/* Next / Finish (allow finishing on last Q once at least 1 answer is recorded) */}
                <button
                    type="button"
                    onClick={handleNextClick}
                    disabled={
                        !isAnswered &&
                        currentIndex >= questions.length - 1 &&
                        Object.keys(answers).length === 0
                    }
                    title={currentIndex === questions.length - 1 ? 'Finish Session (N / →)' : 'Next Question (N / →)'}
                    className={cn(
                        'flex-[2] min-w-[6rem] sm:min-w-[7.5rem] min-h-[44px] px-3 sm:px-4 rounded-xl transition-all font-bold flex items-center justify-center text-sm sm:text-base whitespace-nowrap touch-manipulation cursor-pointer',
                        !isAnswered &&
                            currentIndex >= questions.length - 1 &&
                            Object.keys(answers).length === 0
                            ? 'bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 border border-gray-200 dark:border-gray-700 cursor-not-allowed opacity-70'
                            : isAnswered || currentIndex >= questions.length - 1
                              ? 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-[0_4px_14px_rgba(79,70,229,0.3)] dark:shadow-[0_4px_14px_rgba(79,70,229,0.2)] active:scale-95'
                              : 'bg-white dark:bg-gray-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 active:scale-95'
                    )}
                >
                    {currentIndex === questions.length - 1 ? finishButtonLabel || 'Finish' : 'Next'}
                    <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 ml-1.5 sm:ml-2" strokeWidth={2.5} aria-hidden="true" />
                </button>
            </div>
        </div>
    );

    const overlays = (
        <>
            <QuizSettingsModal
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                learningTimerPolicy={learningTimerPolicy}
            />
            <QuizNavigationPanel
                isOpen={isNavOpen}
                onClose={() => setIsNavOpen(false)}
                questions={questions}
                userAnswers={answers}
                currentQuestionIndex={currentIndex}
                onJumpToQuestion={(idx) => {
                    onJump(idx);
                    setIsNavOpen(false);
                }}
                markedForReview={[]}
                bookmarks={bookmarks}
                onSubmitAndReview={finishSession}
                mode="learning"
                sections={sections}
                onReorderQuestions={effectiveReorderQuestions}
            />

            {/* Instagram-Reels-style subtle swipe-up coach-mark on Q1–Q2 (<1yr account) */}
            {showExplanationCoachMark && isAnswered && isExplanationEnabled && (
                <div
                    role="status"
                    aria-live="polite"
                    data-testid="learning-swipe-up-coachmark"
                    className="fixed bottom-[calc(8.1rem+env(safe-area-inset-bottom,0px))] left-0 right-0 z-40 flex justify-center pointer-events-none px-4 animate-in fade-in slide-in-from-bottom-3 duration-300"
                >
                    <div className="pointer-events-auto inline-flex items-center gap-2 rounded-2xl bg-slate-900/90 dark:bg-slate-800/95 text-white border border-white/15 backdrop-blur-md px-3.5 py-2 shadow-xl text-xs font-semibold">
                        <span
                            aria-hidden="true"
                            className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-indigo-500/30 text-indigo-300 animate-bounce motion-reduce:animate-none"
                        >
                            <ChevronsUp className="w-4 h-4" />
                        </span>
                        <span>Swipe up for explanation</span>
                        <button
                            type="button"
                            onClick={() => setShowExplanationCoachMark(false)}
                            aria-label="Dismiss swipe up hint"
                            className="min-w-[32px] min-h-[32px] -mr-1.5 inline-flex items-center justify-center rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                        >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            )}

            {/* Floating "See Explanation ↓" micro-pill when Auto-Scroll is OFF */}
            {showJumpToExplanationPill && isAnswered && isExplanationEnabled && (
                <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-0 right-0 z-40 flex justify-center pointer-events-none px-4">
                    <button
                        type="button"
                        onClick={handleJumpToExplanation}
                        data-testid="learning-jump-explanation-pill"
                        className="pointer-events-auto min-h-[44px] px-4 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 inline-flex items-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer"
                    >
                        <span>See Explanation</span>
                        <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                </div>
            )}

            {/* Material 3 Floating Pill Snackbar for Question Saved / Unsaved */}
            {bookmarkSnackbar && (
                <div
                    key={bookmarkSnackbar.id}
                    role="status"
                    aria-live="polite"
                    data-testid="bookmark-snackbar-pill"
                    className={cn(
                        'fixed left-0 right-0 z-[45] flex justify-center pointer-events-none px-4 animate-in fade-in slide-in-from-bottom-2 duration-200',
                        showJumpToExplanationPill && isAnswered && isExplanationEnabled
                            ? 'bottom-[calc(8.25rem+env(safe-area-inset-bottom,0px))]'
                            : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))]'
                    )}
                >
                    <div
                        className={cn(
                            'inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold shadow-xl backdrop-blur-md border',
                            bookmarkSnackbar.saved
                                ? 'bg-slate-900/95 dark:bg-slate-800/95 text-white border-emerald-500/45'
                                : 'bg-slate-900/95 dark:bg-slate-800/95 text-white border-amber-500/35'
                        )}
                    >
                        <Bookmark
                            className={cn(
                                'w-3.5 h-3.5 shrink-0',
                                bookmarkSnackbar.saved
                                    ? 'fill-emerald-400 text-emerald-400'
                                    : 'text-amber-300'
                            )}
                            aria-hidden="true"
                        />
                        <span>{bookmarkSnackbar.saved ? 'Question Saved' : 'Question Unsaved'}</span>
                    </div>
                </div>
            )}

            {isFullScreen && (
                <div className="fixed top-4 right-4 z-50">
                    <button
                        type="button"
                        onClick={toggleFullScreen}
                        className="min-h-[44px] bg-black/60 hover:bg-black/75 text-white px-4 py-2 rounded-full text-sm font-bold backdrop-blur-sm flex items-center gap-2 transition-all active:scale-95 cursor-pointer"
                    >
                        <Minimize2 className="w-4 h-4" aria-hidden="true" /> Exit Full Screen
                    </button>
                </div>
            )}

            {showTimeUpModal && (
                <div
                    role="status"
                    aria-live="polite"
                    className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-4 bg-black/20 pointer-events-none"
                >
                    <div className="bg-white dark:bg-gray-800 border border-red-100 shadow-2xl rounded-2xl p-4 flex items-center gap-4 animate-in slide-in-from-bottom-10 pointer-events-auto max-w-sm w-full mx-auto">
                        <div className="bg-red-100 p-3 rounded-full text-red-600">
                            <AlertCircle className="w-6 h-6" aria-hidden="true" />
                        </div>
                        <div>
                            <h3 className="font-bold text-gray-900 dark:text-white">Time's Up!</h3>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                Revealing answer &amp; explanation.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowTimeUpModal(false)}
                            aria-label="Dismiss time up notification"
                            className="ml-auto min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors cursor-pointer"
                        >
                            <X className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>
                </div>
            )}

            {/* Pause Overlay - Top Layer Modal */}
            <NativeDialog
                isOpen={isPaused && !isExitingOnPause && pauseBehavior !== 'custom_callback'}
                onClose={handleResume}
                dismissible={false}
                ariaLabelledBy="learning-paused-title"
                className="max-w-sm"
                panelClassName="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-800 w-full text-center"
                dataTestId="session-paused-overlay"
            >
                <div className="w-16 h-16 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mx-auto mb-4">
                    <Pause className="w-8 h-8 fill-current" aria-hidden="true" />
                </div>
                <h2
                    id="learning-paused-title"
                    className="text-2xl font-bold text-gray-900 dark:text-white mb-2"
                >
                    Quiz Paused
                </h2>
                <p className="text-gray-500 dark:text-gray-400 mb-6">
                    Take a break! Your progress is saved.
                </p>

                <Button
                    onClick={handleResume}
                    size="lg"
                    className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-200"
                >
                    <Play className="w-5 h-5 mr-2 fill-current" aria-hidden="true" /> Resume Quiz
                </Button>
            </NativeDialog>
            <PinchZoomDiagramDialog
                imageUrl={zoomedExplanationImageUrl}
                onClose={() => setZoomedExplanationImageUrl(null)}
                title="Explanation Diagram"
            />
        </>
    );

    const renderLearningQuestionSlide = (
        slideQuestion: Question,
        slideIndex: number,
        isActiveSlide: boolean
    ) => {
        const slideAnswer = answers[slideQuestion.id];
        const slideHiddenOptions = hiddenOptions[slideQuestion.id] || [];
        const slideBookmarked = bookmarks.includes(slideQuestion.id);
        const slideAnswered = Boolean(slideAnswer);
        const slideCorrectNorm = String(slideQuestion.correct ?? '').trim().toLowerCase();
        const slideCorrectIdx = (slideQuestion.options ?? []).findIndex(
            (opt) => String(opt ?? '').trim().toLowerCase() === slideCorrectNorm
        );
        const slideCorrectNumber = slideCorrectIdx >= 0 ? slideCorrectIdx + 1 : null;
        const slideAllowStrike = isPenPaperExamContext(
            examContext ?? {
                name: quizName,
                examName: filters?.examName ?? slideQuestion.examName,
            }
        );

        const slideSection =
            sections.find((sec) => sec.indices.includes(slideIndex)) ?? null;
        const slidePaperLabel =
            paperLabelByQId?.[slideQuestion.id] ?? slideQuestion.paper_label ?? null;

        return (
            <div
                id={isActiveSlide ? 'quiz-card-container' : undefined}
                data-testid={isActiveSlide ? 'learning-session-shell' : undefined}
                className={cn(
                    'pb-8',
                    isActiveSlide &&
                        isPaused &&
                        !isExitingOnPause &&
                        'filter blur-lg transition-all duration-300 select-none pointer-events-none'
                )}
            >
                <QuizQuestionDisplay
                    question={slideQuestion}
                    selectedAnswer={slideAnswer}
                    hiddenOptions={slideHiddenOptions}
                    onAnswerSelect={isActiveSlide ? handleAnswerSelect : NOOP_ANSWER_SELECT}
                    zoomLevel={zoomLevel}
                    isMockMode={false}
                    showAdminControls={showAdminControls}
                    languageMode={languageMode}
                    questionNumber={slideIndex + 1}
                    paperLabel={slidePaperLabel}
                    sectionTitle={slideSection?.shortName || slideSection?.name || null}
                    testId={testId}
                    attemptId={attemptId}
                    allowStrikeThrough={slideAllowStrike}
                    isBookmarked={slideBookmarked}
                    onToggleBookmark={isActiveSlide ? handleTriggerBookmark : undefined}
                    isActiveSlide={isActiveSlide}
                    collapsedPassageKeys={collapsedPassageKeys}
                    onTogglePassageCollapse={handleTogglePassageCollapse}
                    onQuestionUpdated={handleLearningQuestionUpdated}
                    onEditModalOpenChange={setIsEditModalOpen}
                />

                {isActiveSlide && slideAnswered && isExplanationEnabled && (
                    <div
                        ref={explanationSectionRef}
                        data-testid="instant-answer-reveal-panel"
                        className="space-y-4 scroll-mt-4"
                    >
                        <QuizExplanation
                            explanation={slideQuestion.explanation}
                            zoomLevel={zoomLevel}
                            questionId={slideQuestion.id}
                            imageUrl={slideQuestion.explanation_image_url}
                            languageMode={resolvedExplanationLanguage}
                            showAdminUpload={false}
                            onImageClick={setZoomedExplanationImageUrl}
                        />
                        <SolutionAskAiCard
                            question={slideQuestion}
                            correctOptionNumber={slideCorrectNumber}
                            languageMode={resolvedExplanationLanguage}
                        />
                    </div>
                )}
            </div>
        );
    };

    return (
        <ActiveQuizLayout
            header={isFullScreen ? null : header}
            footer={footer}
            overlays={overlays}
            scrollContainerRef={scrollContainerRef}
            contentMaxWidthClass={hasActivePassage ? 'max-w-6xl' : 'max-w-3xl'}
            mainTouchHandlers={touchHandlers}
        >
            <ActiveQuestionSwipeStage
                viewportRef={viewportRef}
                trackRef={trackRef}
                activePanelRef={activePanelRef}
                activeKey={currentQuestion.id}
                prevKey={prevQuestionItem?.id ?? null}
                nextKey={nextQuestionItem?.id ?? null}
                testId="learning-swipe-stage"
                renderPrev={
                    prevQuestionItem
                        ? () => renderLearningQuestionSlide(prevQuestionItem, currentIndex - 1, false)
                        : undefined
                }
                renderActive={() => renderLearningQuestionSlide(currentQuestion, currentIndex, true)}
                renderNext={
                    nextQuestionItem
                        ? () => renderLearningQuestionSlide(nextQuestionItem, currentIndex + 1, false)
                        : undefined
                }
            />
        </ActiveQuizLayout>
    );
};
