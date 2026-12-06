import { useQuizSessionStore } from '../stores/useQuizSessionStore';

import React, { useState, useEffect, useCallback, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { triggerHaptic } from '@/lib/haptics';
import { SynapticLoader } from '../../../components/ui/SynapticLoader';
import { useAnalyticsStore } from '../stores/useAnalyticsStore';
import { useBookmarkStore } from '../stores/useBookmarkStore';
import { quizEngine } from '../engine';
import { ArrowRight, Star, Settings, Menu, ZoomIn, ZoomOut, Maximize2, Minimize2, Clock, ChevronLeft, Home, AlertCircle, X, Pause, Play, Percent, ChevronDown, ChevronUp, Languages } from 'lucide-react';
import { Question, InitialFilters } from '../types';
import { QuizQuestionDisplay } from '../components/QuizQuestionDisplay';
import { QuizExplanation } from '../components/QuizExplanation';
import { QuizBreadcrumbs } from '../components/QuizBreadcrumbs';
import { SolutionAskAiCard } from '@/features/mock-tests/components/SolutionAskAiCard';
import { Button } from '../../../components/Button/Button';
import { Badge } from '../../../components/ui/Badge';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import { useQuizSounds } from '@/features/quiz';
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

interface LearningSessionProps {
    questions: Question[];
    filters: InitialFilters;
    remainingTimes: Record<string, number>;
    isPaused: boolean;
    quizName?: string;

    // State from Parent
    currentIndex: number;
    answers: Record<string, string>;
    bookmarks: string[];
    timeTaken: Record<string, number>; // Add this if needed for completion
    hiddenOptions: Record<string, string[]>;

    // Actions
    onAnswer: (questionId: string, answer: string, timeTaken: number) => void;
    onNext: () => void;
    onPrev: () => void;
    onJump: (index: number) => void;
    onToggleBookmark: (questionId: string) => void;
    onFiftyFifty: (questionId: string, hiddenOptions: string[]) => void;

    onComplete: (results: { answers: Record<string, string>, timeTaken: Record<string, number>, score: number, bookmarks: string[] }) => void;
    onGoHome: () => void;
    onPause: (questionId?: string, timeLeft?: number) => void | Promise<void>;
    onResume: () => void;
    onSaveTimer: (questionId: string, time: number) => void;
    modeBadgeLabel?: string;
    pauseBehavior?: 'navigate_dashboard' | 'custom_callback';
    finishButtonLabel?: string;
    initialLanguageMode?: 'bilingual' | 'english' | 'hindi';
    showAdminControls?: boolean;
    onReorderQuestions?: (newOrder: Question[]) => void;
    adminSortSlot?: React.ReactNode;
}

const DEFAULT_LEARNING_ZOOM_REM = 0.8;
const MIN_LEARNING_ZOOM_REM = 0.6;
const MAX_LEARNING_ZOOM_REM = 1.4;

type LearningLanguageMode = 'bilingual' | 'en' | 'hi';

const mapInitialLanguageToViewMode = (
    mode?: 'bilingual' | 'english' | 'hindi'
): LearningLanguageMode => {
    if (mode === 'english') return 'en';
    if (mode === 'hindi') return 'hi';
    return 'bilingual';
};

export const LearningSession: React.FC<LearningSessionProps> = ({
    questions,
    filters,
    remainingTimes,
    isPaused,
    quizName,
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
    pauseBehavior = 'navigate_dashboard',
    finishButtonLabel,
    initialLanguageMode = 'bilingual',
    showAdminControls = true,
    onReorderQuestions,
    adminSortSlot,
}) => {
    const navigate = useNavigate();
    const analyticsStore = useAnalyticsStore();
    const bookmarkStore = useBookmarkStore();
    // UI State (Local)
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isNavOpen, setIsNavOpen] = useState(false);
    const storeReorderActiveQuestions = useQuizSessionStore(s => s.reorderActiveQuestions);
    const hydrateQuestions = useQuizSessionStore(s => s.hydrateQuestions);
    const effectiveReorderQuestions = onReorderQuestions ?? storeReorderActiveQuestions;
    const [adminSortConfig, setAdminSortConfig] = useState<AdminQuestionSortConfig>(
        DEFAULT_ADMIN_SORT_CONFIG
    );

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
    const isToolbarExpanded = useQuizSessionStore(s => s.isToolbarExpanded);
    const toggleToolbar = useQuizSessionStore(s => s.toggleToolbar);
    const [zoomLevel, setZoomLevel] = useState(DEFAULT_LEARNING_ZOOM_REM);
    const [isFullScreen, setIsFullScreen] = useState(false);
    const [isExitingOnPause, setIsExitingOnPause] = useState(false);
    const [languageMode, setLanguageMode] = useState<LearningLanguageMode>(() =>
        mapInitialLanguageToViewMode(initialLanguageMode)
    );

    useEffect(() => {
        setLanguageMode(mapInitialLanguageToViewMode(initialLanguageMode));
    }, [initialLanguageMode]);

    // Pop-up state for timer expiry
    const [showTimeUpModal, setShowTimeUpModal] = useState(false);

    const currentQuestion = questions[currentIndex];

    // Safety check: if question is undefined, we shouldn't attempt to render
    if (!currentQuestion) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 p-6 select-none">
                <SynapticLoader size="lg" />
            </div>
        );
    }

    const userAnswer = answers[currentQuestion.id];
    const questionMountTimeRef = React.useRef(Date.now());

    React.useEffect(() => {
        questionMountTimeRef.current = Date.now();
    }, [currentQuestion.id]);

    // Check if question is conceptually "done"
    const isAnswered = !!userAnswer;
    const isTimeOut = userAnswer === 'TIME_UP';
    const currentHiddenOptions = hiddenOptions[currentQuestion.id] || [];
    const isFiftyFiftyUsed = currentHiddenOptions.length > 0;
    const resolvedExplanationLanguage: 'bilingual' | 'english' | 'hindi' =
        languageMode === 'en' ? 'english' : languageMode === 'hi' ? 'hindi' : 'bilingual';
    const hasHindiContent = Boolean(
        currentQuestion.question_hi ||
            (Array.isArray(currentQuestion.options_hi) && currentQuestion.options_hi.some(Boolean))
    );
    const correctNorm = String(currentQuestion.correct ?? '').trim().toLowerCase();
    const correctIdx = (currentQuestion.options ?? []).findIndex(
        (opt) => String(opt ?? '').trim().toLowerCase() === correctNorm
    );
    const correctOptionNumber = correctIdx >= 0 ? correctIdx + 1 : null;

    const progress = ((currentIndex + 1) / questions.length) * 100;

    // New Synthesized Sounds
    const isSoundEnabledLocal = useQuizSettingsStore(state => state.isSoundEnabled);
    const { playCorrect, playWrong, playTick } = useQuizSounds(isSoundEnabledLocal);
    const isHapticEnabled = useQuizSettingsStore(state => state.isHapticEnabled);
    const isSoundEnabled = useQuizSettingsStore(state => state.isSoundEnabled);
    const isExplanationEnabled = useQuizSettingsStore(state => state.isExplanationEnabled);
    const isTimerEnabled = useQuizSettingsStore(state => state.isTimerEnabled);

    const handleCycleLanguage = useCallback(() => {
        if (isHapticEnabled) triggerHaptic('light');
        setLanguageMode((prev) => {
            if (!hasHindiContent) return prev === 'en' ? 'bilingual' : 'en';
            return prev === 'bilingual' ? 'en' : prev === 'en' ? 'hi' : 'bilingual';
        });
    }, [isHapticEnabled, hasHindiContent]);


    const finishSession = () => {
        let score = 0;
        questions.forEach(q => {
            if (answers[q.id] === q.correct) score++;
        });

        if (document.fullscreenElement && document.exitFullscreen) {
            document.exitFullscreen().catch(() => { });
        }

        onComplete({
            answers,
            timeTaken: timeTaken || {},
            score,
            bookmarks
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

    // Dedicated Learning Timer
    const { timeLeft, timeLeftRef, formatTime } = useLearningTimer({
        initialTime: remainingTimes[currentQuestion.id] ?? APP_CONFIG.TIMERS.LEARNING_MODE_DEFAULT,
        questionId: currentQuestion.id,
        isPaused: isPaused || isAnswered || !isTimerEnabled,
        onTimeUp: handleTimeUp,
        onTick: (time) => {
            // Play tick sound in last 5 seconds
            if (time <= 5 && time > 0) playTick();
        }
    });

    // Save timer when unmounting or changing questions (ref avoids infinite loop if parent passes inline callback)
    const onSaveTimerRef = React.useRef(onSaveTimer);
    onSaveTimerRef.current = onSaveTimer;
    useEffect(() => {
        return () => {
            if (!isAnswered && !isPaused) {
                onSaveTimerRef.current(currentQuestion.id, timeLeftRef.current);
            }
        };
    }, [currentQuestion.id, isAnswered, isPaused]);

    const handlePause = async () => {
        if (isHapticEnabled) triggerHaptic('light');
        if (pauseBehavior === 'custom_callback') {
            await Promise.resolve(onPause(currentQuestion.id, timeLeftRef.current));
            return;
        }
        // Durable instant pause: await ONLY fast local IndexedDB durability (~2-8ms)
        // + optimistic cache update inside onPause, then exit immediately without blocking on cloud sync
        setIsExitingOnPause(true);
        await Promise.resolve(onPause(currentQuestion.id, timeLeftRef.current));
        navigate('/dashboard');
    };

    const handleResume = () => {
        if (isHapticEnabled) triggerHaptic('light');
        onResume();
    };

    const handleFiftyFifty = () => {
        // Local timeout check to prevent clicking right as it times out
        if (isAnswered || isTimeOut || isFiftyFiftyUsed || timeLeft === 0) return;
        if (isHapticEnabled) triggerHaptic('medium');

        // Identify incorrect options
        const incorrectOptions = currentQuestion.options.filter(opt => opt !== currentQuestion.correct);

        // Shuffle incorrect options
        const shuffled = [...incorrectOptions].sort(() => 0.5 - Math.random());

        // Determine how many to hide (half of total options)
        const countToHide = Math.floor(currentQuestion.options.length / 2);

        // Select options to hide
        const optionsToHide = shuffled.slice(0, countToHide);

        onFiftyFifty(currentQuestion.id, optionsToHide);
    };

    const handleAnswerSelect = (option: string) => {
        if (isAnswered) return;

        // Calculate exact ms time spent on this question
        const exactSpentMs = Date.now() - questionMountTimeRef.current;

        onAnswer(currentQuestion.id, option, exactSpentMs);

        if (option === currentQuestion.correct) {
            if (isHapticEnabled) triggerHaptic('success');
            playCorrect();
        } else {
            if (isHapticEnabled) triggerHaptic('error');
            playWrong();
        }
    };

    const handleNextClick = () => {
        if (isHapticEnabled) triggerHaptic('light');
        setShowTimeUpModal(false);
        if (currentIndex < questions.length - 1) {
            onNext();
        } else {
            finishSession();
        }
    };

    const handlePrevClick = () => {
        if (isHapticEnabled) triggerHaptic('light');
        setShowTimeUpModal(false);
        if (currentIndex > 0) {
            onPrev();
        }
    };

    const toggleFullScreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(err => {
                console.error(`Error attempting to enable full-screen mode: ${err.message}`);
            });
            setIsFullScreen(true);
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
                setIsFullScreen(false);
            }
        }
    };

    // --- RENDER ---

    
    const header = (
        <div className="w-full relative z-20 flex flex-col select-none">
            {/* Primary Quiz Title Bar */}
            <div className="relative flex items-center justify-between px-3 sm:px-4 py-2.5 bg-indigo-600 dark:bg-indigo-900 text-white w-full pt-[max(0.75rem,env(safe-area-inset-top))]">
                <div className="flex items-center gap-2 overflow-hidden flex-1">
                    <button
                        onClick={() => {
                            if (isHapticEnabled) triggerHaptic('light');
                            onGoHome();
                        }}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-indigo-700 dark:hover:bg-indigo-800 rounded-xl transition-all active:scale-90 touch-manipulation shrink-0"
                        title="Go Home"
                    >
                        <Home className="w-5 h-5 text-white" />
                    </button>
                    <h1 className="font-semibold text-white truncate pr-2 text-base md:text-lg">
                        {quizName || 'Learning Session'}
                    </h1>
                    {modeBadgeLabel && (
                        <span
                            data-testid="cbt-instant-mode-badge"
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-400/20 text-emerald-100 border border-emerald-300/40 shrink-0"
                        >
                            {modeBadgeLabel}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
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
                            <span>{languageMode === 'en' ? 'EN' : languageMode === 'hi' ? 'हिं' : 'EN+हिं'}</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => {
                            if (isHapticEnabled) triggerHaptic('light');
                            toggleToolbar();
                        }}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-indigo-700 dark:hover:bg-indigo-800 rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer"
                        title={isToolbarExpanded ? 'Collapse Tools' : 'Expand Tools'}
                    >
                        {isToolbarExpanded ? <ChevronUp className="w-5 h-5 text-white" /> : <ChevronDown className="w-5 h-5 text-white" />}
                    </button>
                    <button
                        type="button"
                        onClick={handlePause}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-indigo-700 dark:hover:bg-indigo-800 rounded-xl transition-all active:scale-95 touch-manipulation ml-0.5 cursor-pointer"
                        title="Pause Quiz"
                        data-testid="pause-button"
                    >
                        <Pause className="w-5 h-5 fill-current text-white" />
                    </button>
                </div>
                
                {/* Embedded Timer / Progress Bar */}
                <div className="absolute bottom-0 left-0 w-full h-[3px] bg-black/10 dark:bg-black/20">
                    {isTimerEnabled ? (
                        <div
                            className={cn(
                                "h-full transition-all duration-1000 ease-linear",
                                timeLeft <= 5 ? "bg-red-400" :
                                timeLeft <= 15 ? "bg-amber-400" :
                                "bg-white/90"
                            )}
                            style={{ width: `${(timeLeft / APP_CONFIG.TIMERS.LEARNING_MODE_DEFAULT) * 100}%` }}
                        />
                    ) : (
                        <div className="h-full bg-white/90 transition-all duration-1000 ease-linear" style={{ width: '100%' }} />
                    )}
                </div>
            </div>

            {/* Secondary Utility Row (Collapsible) */}
            <div className={cn(
                "w-full bg-white dark:bg-gray-800 transition-all duration-300 ease-in-out origin-top border-b border-gray-100 dark:border-gray-800",
                isToolbarExpanded ? "max-h-28 opacity-100 p-2.5 sm:p-3.5" : "max-h-0 opacity-0 overflow-hidden py-0 border-transparent"
            )}>
                <div className="flex items-center justify-between w-full">
                    <div className="flex-1 flex flex-col">
                        <div className="flex items-center justify-between">
                            {/* Desktop Breadcrumbs (if filters exist, or just placeholder to keep layout) */}
                            <div className="hidden sm:block">
                                {filters && (filters.subject?.length > 0 || filters.examName) ? <QuizBreadcrumbs filters={filters} onGoHome={onGoHome} /> : <div />}
                            </div>

                            {/* Tools Group */}
                            <div className="flex items-center gap-2 ml-auto sm:ml-0 overflow-x-auto no-scrollbar flex-nowrap w-full sm:w-auto">
                                {/* Question Counter */}
                                <span className="text-xs font-bold text-gray-500 dark:text-gray-400 min-w-[3rem] shrink-0 mr-1">{currentIndex + 1} / {questions.length}</span>
                                {/* Timer Badge */}
                                {isTimerEnabled && (
                                    <Badge
                                        variant="neutral"
                                        icon={<Clock className="w-3.5 h-3.5" />}
                                        className={cn(
                                            "font-mono font-bold tabular-nums min-w-[4rem] justify-center transition-colors shrink-0",
                                            timeLeft <= 5 ? "bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 border-red-200 dark:border-red-900/50 animate-pulse" :
                                            timeLeft <= 15 ? "bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-900/50" :
                                            "bg-gray-50 dark:bg-gray-900"
                                        )}
                                    >
                                        {formatTime(timeLeft)}
                                    </Badge>
                                )}

                                {/* Language Toggle (TCS iON / Eduquity parity) */}
                                <div
                                    role="group"
                                    aria-label="Display language"
                                    data-testid="learning-lang-toggle"
                                    className="inline-flex items-center rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden bg-gray-50 dark:bg-gray-900 shrink-0"
                                >
                                    {(['en', 'hi', 'bilingual'] as const).map((mode) => (
                                        <button
                                            key={mode}
                                            type="button"
                                            aria-pressed={languageMode === mode}
                                            data-testid={`learning-lang-${mode}`}
                                            disabled={mode === 'hi' && !hasHindiContent}
                                            onClick={() => {
                                                if (isHapticEnabled) triggerHaptic('light');
                                                setLanguageMode(mode);
                                            }}
                                            className={cn(
                                                'min-h-[44px] min-w-[44px] px-2.5 text-xs font-bold inline-flex items-center justify-center transition-colors active:scale-95 touch-manipulation cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                                                languageMode === mode
                                                    ? 'bg-indigo-600 text-white'
                                                    : 'text-gray-700 dark:text-gray-200 hover:bg-gray-200/70 dark:hover:bg-gray-800'
                                            )}
                                        >
                                            {mode === 'en' ? 'EN' : mode === 'hi' ? 'हिन्दी' : 'EN+हिं'}
                                        </button>
                                    ))}
                                </div>

                                {/* Zoom Controls */}
                                <div className="flex items-center border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden bg-gray-50 dark:bg-gray-900 shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (isHapticEnabled) triggerHaptic('light');
                                            setZoomLevel(z => Math.max(MIN_LEARNING_ZOOM_REM, Number((z - 0.1).toFixed(2))));
                                        }}
                                        className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 active:scale-95 touch-manipulation cursor-pointer"
                                        aria-label="Zoom out"
                                    >
                                        <ZoomOut className="w-4 h-4" />
                                    </button>
                                    <div className="w-px h-4 bg-gray-200 dark:bg-gray-700"></div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (isHapticEnabled) triggerHaptic('light');
                                            setZoomLevel(z => Math.min(MAX_LEARNING_ZOOM_REM, Number((z + 0.1).toFixed(2))));
                                        }}
                                        className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-500 dark:text-gray-400 active:scale-95 touch-manipulation cursor-pointer"
                                        aria-label="Zoom in"
                                    >
                                        <ZoomIn className="w-4 h-4" />
                                    </button>
                                </div>

                                {/* Fullscreen Toggle */}
                                <button
                                    onClick={() => {
                                        if (isHapticEnabled) triggerHaptic('light');
                                        toggleFullScreen();
                                    }}
                                    className="min-w-[38px] min-h-[38px] items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 flex shrink-0 active:scale-90 touch-manipulation"
                                    aria-label="Toggle fullscreen"
                                >
                                    {isFullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                                </button>

                                {/* Bookmark */}
                                <button
                                    onClick={() => {
                                        if (isHapticEnabled) triggerHaptic('medium');
                                        onToggleBookmark(currentQuestion.id);
                                    }}
                                    className={cn(
                                        "min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl border transition-all shrink-0 ml-1 active:scale-90 touch-manipulation",
                                        bookmarks.includes(currentQuestion.id)
                                            ? "bg-amber-100 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-500"
                                            : "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"
                                    )}
                                    aria-label="Toggle bookmark"
                                >
                                    <Star className={cn("w-4 h-4", bookmarks.includes(currentQuestion.id) && "fill-current")} />
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );

    const footer = (
        <div className="px-2.5 py-2.5 sm:px-4 sm:py-3.5 bg-white dark:bg-gray-800 border-t border-gray-100 dark:border-gray-800 w-full shadow-[0_-8px_30px_rgba(0,0,0,0.04)] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.2)] select-none">
            <div className="max-w-md mx-auto flex items-center justify-between gap-1.5 sm:gap-2">

                {/* Settings */}
                <button
                    onClick={() => {
                        if (isHapticEnabled) triggerHaptic('light');
                        setIsSettingsOpen(true);
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-gray-50 dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all active:scale-95 touch-manipulation border border-gray-200 dark:border-gray-700 shrink-0 flex items-center justify-center"
                    title="Settings"
                >
                    <Settings className="w-5 h-5" />
                </button>

                {/* Menu */}
                <button
                    onClick={() => {
                        if (isHapticEnabled) triggerHaptic('light');
                        setIsNavOpen(true);
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-gray-50 dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-all active:scale-95 touch-manipulation border border-gray-200 dark:border-gray-700 flex items-center justify-center shrink-0"
                    title="Side Panel"
                >
                    <Menu className="w-5 h-5" strokeWidth={2.5} />
                </button>

                <div className="w-px h-8 bg-gray-200 dark:bg-gray-700 mx-0.5 shrink-0 hidden sm:block"></div>

                {/* Previous */}
                <button
                    onClick={handlePrevClick}
                    disabled={currentIndex === 0}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-gray-50 dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 disabled:opacity-40 disabled:cursor-not-allowed transition-all active:scale-95 touch-manipulation border border-gray-200 dark:border-gray-700 shrink-0 flex items-center justify-center"
                    title="Previous Question"
                >
                    <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={2.5} />
                </button>

                {/* 50:50 Lifeline Button (Pill) */}
                <button
                    onClick={handleFiftyFifty}
                    disabled={isAnswered || isTimeOut || isFiftyFiftyUsed}
                    className={cn(
                        "flex-1 min-w-[3.75rem] sm:min-w-[4.5rem] max-w-[5.5rem] min-h-[44px] px-2 sm:px-3 rounded-full font-bold text-xs sm:text-sm text-center transition-all flex items-center justify-center border touch-manipulation",
                        (isAnswered || isTimeOut || isFiftyFiftyUsed)
                            ? "bg-gray-50 dark:bg-gray-800 text-gray-400 dark:text-gray-500 border-gray-200 dark:border-gray-700 cursor-not-allowed"
                            : "bg-amber-400 hover:bg-amber-500 text-amber-950 border-amber-500/20 shadow-[0_2px_10px_rgba(251,191,36,0.2)] active:scale-95"
                    )}
                    title="50:50 Lifeline"
                >
                    50:50
                </button>

                {/* Next */}
                <button
                    onClick={handleNextClick}
                    disabled={!isAnswered}
                    className={cn(
                        "flex-[2] min-w-[6rem] sm:min-w-[7.5rem] min-h-[44px] px-3 sm:px-4 rounded-xl transition-all font-bold flex items-center justify-center text-sm sm:text-base whitespace-nowrap touch-manipulation",
                        !isAnswered
                            ? "bg-gray-100 dark:bg-gray-800 text-gray-400 dark:text-gray-500 border border-gray-200 dark:border-gray-700 cursor-not-allowed opacity-70"
                            : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-[0_4px_14px_rgba(79,70,229,0.3)] dark:shadow-[0_4px_14px_rgba(79,70,229,0.2)] active:scale-95"
                    )}
                >
                    {currentIndex === questions.length - 1 ? (finishButtonLabel || 'Finish') : 'Next'}
                    <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 ml-1.5 sm:ml-2" strokeWidth={2.5} />
                </button>
            </div>
        </div>
    );

    const overlays = (
        <>
            <QuizSettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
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
                mode='learning'
                onReorderQuestions={effectiveReorderQuestions}
            />

            {isFullScreen && (
                <div className="fixed top-4 right-4 z-50">
                    <button
                        onClick={toggleFullScreen}
                        className="bg-black/50 hover:bg-black/70 text-white px-4 py-2 rounded-full text-sm font-bold backdrop-blur-sm flex items-center gap-2 transition-all"
                    >
                        <Minimize2 className="w-4 h-4" /> Exit Full Screen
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
                            <AlertCircle className="w-6 h-6" />
                        </div>
                        <div>
                            <h3 className="font-bold text-gray-900 dark:text-white">Time's Up!</h3>
                            <p className="text-xs text-gray-500 dark:text-gray-400">Revealing answer & explanation.</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setShowTimeUpModal(false)}
                            aria-label="Dismiss time up notification"
                            className="ml-auto min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-gray-400 hover:text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>
            )}

            {/* Pause Overlay - Top Layer Modal (hidden when immediately exiting on Pause) */}
            <NativeDialog
                isOpen={isPaused && !isExitingOnPause}
                onClose={handleResume}
                dismissible={false}
                ariaLabelledBy="learning-paused-title"
                className="max-w-sm"
                panelClassName="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-800 w-full text-center"
                dataTestId="session-paused-overlay"
            >
                <div className="w-16 h-16 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mx-auto mb-4">
                    <Pause className="w-8 h-8 fill-current" />
                </div>
                <h2 id="learning-paused-title" className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Quiz Paused</h2>
                <p className="text-gray-500 dark:text-gray-400 mb-6">Take a break! Your progress is saved.</p>

                <Button
                    onClick={handleResume}
                    size="lg"
                    className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-200"
                >
                    <Play className="w-5 h-5 mr-2 fill-current" /> Resume Quiz
                </Button>
            </NativeDialog>
        </>
    );

    return (
        <ActiveQuizLayout
            header={isFullScreen ? null : header}
            footer={footer}
            overlays={overlays}
        >
            <div
                id="quiz-card-container"
                data-testid="learning-session-shell"
                className={cn("pb-8", isPaused && !isExitingOnPause && "filter blur-lg transition-all duration-300 select-none pointer-events-none")}
            >
                <QuizQuestionDisplay
                    question={currentQuestion}
                    selectedAnswer={userAnswer}
                    hiddenOptions={currentHiddenOptions}
                    onAnswerSelect={handleAnswerSelect}
                    zoomLevel={zoomLevel}
                    isMockMode={false}
                    showAdminControls={showAdminControls}
                    languageMode={languageMode}
                />

                {isAnswered && isExplanationEnabled && (
                    <div data-testid="instant-answer-reveal-panel" className="space-y-4">
                        <QuizExplanation
                            explanation={currentQuestion.explanation}
                            zoomLevel={zoomLevel}
                            questionId={currentQuestion.id}
                            imageUrl={currentQuestion.explanation_image_url}
                            languageMode={resolvedExplanationLanguage}
                            showAdminUpload={false}
                        />
                        <SolutionAskAiCard
                            question={currentQuestion}
                            correctOptionNumber={correctOptionNumber}
                            languageMode={resolvedExplanationLanguage}
                        />
                    </div>
                )}
            </div>
        </ActiveQuizLayout>
    );
};
