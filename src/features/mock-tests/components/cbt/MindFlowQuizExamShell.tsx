import React, { useEffect, useRef, useState } from 'react';
import { isHorizontalScrollTarget, tagHorizontalScrollRegions } from '@/lib/touchScrollGuard';
import {
    AlertTriangle,
    Calendar,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    Edit,
    Eraser,
    FileText,
    Flag,
    Hash,
    Languages,
    Menu,
    Pause,
    Send,
    Sparkles,
    WifiOff,
    X,
    XCircle,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { formatOptionText, formatQuestionText } from '@/features/quiz/utils/questionFormatter';
import { resolveQuestionLanguagePresentation } from '@/features/quiz/utils/questionLanguagePolicy';
import {
    PASSAGE_STEM_MARKDOWN_CLASS,
    PassageReaderPanel,
    PassageStemDivider,
} from '@/features/quiz/components/PassageReaderPanel';
import { useNotification } from '@/hooks/useNotification';
import { triggerHaptic } from '@/lib/haptics';
import { useAuth } from '@/features/auth';
import { LazyAdminEditQuestionModal } from '@/features/admin/components/LazyAdminEditQuestionModal';
import type { PreparedMockPaletteStatus } from '../../api/mockTestsApi';
import { getPaletteStatusBadgeLabel, type ExamRunnerSkinProps } from './types';
import { CbtPauseExitDialog } from './CbtPauseExitDialog';
import {
    InstantAnswerReveal,
    resolveInstantOptionVisualState,
} from './InstantAnswerReveal';

const getMindFlowPaletteClasses = (
    status: PreparedMockPaletteStatus,
    isCurrent: boolean
): string => {
    const ring = isCurrent
        ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900 scale-105'
        : '';

    switch (status) {
        case 'answered':
            return `bg-emerald-500 text-white border-emerald-600 shadow-xs ${ring}`;
        case 'answered_and_marked':
            return `bg-indigo-600 text-white border-purple-400 ring-1 ring-purple-400 ${ring}`;
        case 'marked_for_review':
            return `bg-purple-600 text-white border-purple-700 ${ring}`;
        case 'not_answered':
            return `bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700 ${ring}`;
        default:
            return `bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400 ${ring}`;
    }
};

/**
 * MindFlow Quiz (App Native) CBT Interface Skin (`mindflow_quiz`).
 * Brings MindFlow's distraction-free custom quiz experience (`MockSession` + `QuizOption` ergonomics)
 * into every Mock Test Series as an optional selectable interface.
 */
export const MindFlowQuizExamShell: React.FC<ExamRunnerSkinProps> = ({
    test,
    questions,
    attemptState,
    currentIndex,
    activeQuestion,
    selectedAnswer,
    isCurrentMarked,
    isInstantAnswerMode = false,
    activePaletteStatus,
    paletteCounts,
    filteredPaletteItems,
    paletteFilter,
    setPaletteFilter,
    sections,
    languageMode,
    onCycleLanguage,
    hasHindiContent,
    zoomScale,
    setZoomScale,
    studentId,
    isOfflineMode,
    isSubmitting,
    isPaletteDrawerOpen,
    setIsPaletteDrawerOpen,
    isExitDialogOpen,
    setIsExitDialogOpen,
    isSubmitDialogOpen,
    setIsSubmitDialogOpen,
    formatCountdown,
    onSelectOption,
    onToggleMarkForReview,
    onClearResponse,
    onSaveAndNext,
    onPrevious,
    onJumpToIndex,
    onConfirmPauseAndExit,
    onConfirmSubmit,
    isAdminControlsEnabled,
    onQuestionUpdated,
    onEditModalOpenChange,
}) => {
    const { isAdmin } = useAuth();
    const { showToast } = useNotification();
    const canEditQuestion = Boolean(isAdmin && (isAdminControlsEnabled ?? true));
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [collapsedPassageKeys, setCollapsedPassageKeys] = useState<Record<string, boolean>>({});
    const activeLangView = resolveQuestionLanguagePresentation(activeQuestion, languageMode);
    const isActivePassageCollapsed = activeLangView.activePassage
        ? Boolean(collapsedPassageKeys[activeLangView.activePassage.passageKey])
        : false;
    const isUrgentTime = attemptState.remainingSeconds <= 300;
    const totalAnsweredCount = paletteCounts.answered + paletteCounts.answeredAndMarked;
    const totalMarks = Number(test.total_marks ?? questions.length);
    const negativeMarks = Math.abs(Number(test.negative_marks ?? 0));
    const marksPerQuestion =
        questions.length > 0 && totalMarks > 0
            ? Number((totalMarks / questions.length).toFixed(2))
            : 1;
    const isLastQuestion = currentIndex === questions.length - 1;
    const progressPercent =
        questions.length > 0 ? Math.min(100, ((currentIndex + 1) / questions.length) * 100) : 0;

    const activeCardRef = useRef<HTMLElement | null>(null);

    useEffect(() => {
        tagHorizontalScrollRegions(activeCardRef.current);
    }, [activeQuestion?.id, languageMode]);

    // DEC-0012 2D axis-locked touch swipe for effortless mobile question navigation
    const touchRef = useRef<{
        startX: number;
        startY: number;
        locked: 'x' | 'y' | null;
        ignore: boolean;
    } | null>(null);

    const handleTouchStart = (e: React.TouchEvent<HTMLElement>) => {
        if (e.touches.length !== 1 || isEditModalOpen) return;
        const target = e.target as HTMLElement | null;
        const hasHorizontalOverflow = isHorizontalScrollTarget(e.target);
        const isInteractiveControl = Boolean(target?.closest('button, a, input, textarea, select'));
        const shouldIgnore = hasHorizontalOverflow || isInteractiveControl;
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
            if (dx < 0 && !isLastQuestion) {
                triggerHaptic('light');
                onSaveAndNext();
            } else if (dx > 0 && currentIndex > 0) {
                triggerHaptic('light');
                onPrevious();
            }
        }
    };

    const handleTouchCancel = () => {
        touchRef.current = null;
    };

    const renderPaletteBody = (headingId?: string) => (
        <div className="flex flex-col h-full">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                    <h2
                        id={headingId}
                        className="text-base font-black text-slate-900 dark:text-white tracking-tight"
                    >
                        MindFlow Navigator
                    </h2>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {totalAnsweredCount} of {questions.length} answered
                    </p>
                </div>
                {headingId && (
                    <button
                        type="button"
                        onClick={() => setIsPaletteDrawerOpen(false)}
                        aria-label="Close Question Palette"
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-all active:scale-95 touch-manipulation cursor-pointer"
                    >
                        <X className="w-5 h-5" aria-hidden="true" />
                    </button>
                )}
            </div>

            <div className="grid grid-cols-2 gap-2 py-3 text-[11px] font-bold">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="w-3 h-3 rounded-full bg-emerald-500 shrink-0" />
                    <span>Answered ({paletteCounts.answered})</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="w-3 h-3 rounded-full bg-rose-200 dark:bg-rose-900 border border-rose-400 shrink-0" />
                    <span>Skipped ({paletteCounts.notAnswered})</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="w-3 h-3 rounded-full bg-purple-600 shrink-0" />
                    <span>Review ({paletteCounts.markedForReview})</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="w-3 h-3 rounded-full bg-indigo-600 ring-1 ring-purple-400 shrink-0" />
                    <span>Ans + Review ({paletteCounts.answeredAndMarked})</span>
                </div>
            </div>

            <div className="flex items-center gap-2 pb-3" role="group" aria-label="Filter question palette">
                {(
                    [
                        { id: 'all', label: 'All' },
                        { id: 'unanswered', label: 'Unanswered' },
                        { id: 'marked', label: 'Marked' },
                    ] as const
                ).map((chip) => {
                    const active = paletteFilter === chip.id;
                    return (
                        <button
                            key={chip.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setPaletteFilter(chip.id)}
                            className={`flex-1 min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-bold border transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                active
                                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-sm'
                                    : 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-400'
                            }`}
                        >
                            {chip.label}
                        </button>
                    );
                })}
            </div>

            <div className="flex-1 overflow-y-auto pr-1 py-1">
                {filteredPaletteItems.length === 0 ? (
                    <div className="text-center py-8 px-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            No questions match this filter.
                        </p>
                    </div>
                ) : (
                    <div className="grid grid-cols-5 gap-2">
                        {filteredPaletteItems.map(({ question, index, status }) => {
                            const isCurrent = index === currentIndex;
                            return (
                                <button
                                    key={question.id}
                                    type="button"
                                    onClick={() => onJumpToIndex(index)}
                                    aria-label={`Question ${index + 1}, ${getPaletteStatusBadgeLabel(status)}${
                                        isCurrent ? ', current question' : ''
                                    }`}
                                    aria-current={isCurrent ? 'step' : undefined}
                                    className={`min-h-[44px] min-w-[44px] scroll-mb-32 rounded-xl border text-xs font-black inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer ${getMindFlowPaletteClasses(
                                        status,
                                        isCurrent
                                    )}`}
                                >
                                    {index + 1}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="pt-4 mt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                    type="button"
                    onClick={() => {
                        setIsPaletteDrawerOpen(false);
                        setIsSubmitDialogOpen(true);
                    }}
                    disabled={isSubmitting}
                    className="w-full min-h-[44px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm disabled:opacity-60"
                >
                    <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Submit Test</span>
                </button>
            </div>
        </div>
    );

    return (
        <div
            data-testid="cbt-skin-mindflow-quiz"
            className="min-h-[100dvh] w-full flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-x-clip"
        >
            {/* Signature MindFlow Quiz Top Bar (`MockSession` Dark Slate + Progress Bar) */}
            <header className="sticky top-0 z-30 w-full bg-slate-900 text-white shadow-md pt-[env(safe-area-inset-top,0px)]">
                <div className="max-w-5xl mx-auto px-3 sm:px-5 h-14 sm:h-16 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setIsExitDialogOpen(true);
                            }}
                            aria-label="Pause and exit mock test"
                            data-testid="cbt-pause-exit-btn"
                            className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                        >
                            <Pause className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline">Pause</span>
                        </button>

                        <div className="min-w-0 flex-1 sm:flex-initial">
                            <div className="flex items-center gap-1.5 min-w-0">
                                <Sparkles className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden="true" />
                                <h1 className="text-xs sm:text-sm font-black truncate text-white">
                                    {test.name}
                                </h1>
                            </div>
                            <p className="text-[11px] font-semibold text-slate-400 truncate">
                                Q {currentIndex + 1}/{questions.length} • {totalAnsweredCount} Done
                                {studentId ? ` • ${studentId}` : ''}
                            </p>
                        </div>
                    </div>

                    {/* Centered Glowing Countdown Pill */}
                    <div
                        role="timer"
                        aria-label="Time remaining"
                        data-testid="cbt-countdown-timer"
                        className={`min-h-[40px] px-3 py-1.5 rounded-xl font-mono font-black text-sm sm:text-base border inline-flex items-center gap-1.5 shrink-0 ${
                            isUrgentTime
                                ? 'text-rose-300 border-rose-700 bg-rose-950/70 animate-pulse'
                                : 'text-emerald-400 border-slate-700 bg-slate-800'
                        }`}
                    >
                        <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{formatCountdown(attemptState.remainingSeconds)}</span>
                    </div>

                    {/* Right Utility Controls */}
                    <div className="flex items-center gap-1.5 shrink-0">
                        {hasHindiContent && (
                            <button
                                type="button"
                                onClick={() => {
                                    if (
                                        activeLangView.isEnglishLocked &&
                                        languageMode === 'en' &&
                                        !isInstantAnswerMode
                                    ) {
                                        showToast({
                                            variant: 'info',
                                            title: 'English Section',
                                            message:
                                                'English questions stay in English; other sections will show in Hindi.',
                                            duration: 2400,
                                        });
                                    }
                                    onCycleLanguage();
                                }}
                                aria-label={`Switch display language (current: ${languageMode})`}
                                className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1 transition-all active:scale-95 touch-manipulation cursor-pointer"
                            >
                                <Languages className="w-4 h-4 shrink-0 text-indigo-400" aria-hidden="true" />
                                <span className="hidden md:inline">
                                    {languageMode === 'bilingual'
                                        ? 'EN+हिं'
                                        : languageMode === 'en'
                                          ? 'EN'
                                          : 'हिं'}
                                </span>
                            </button>
                        )}

                        <div className="hidden sm:flex items-center border border-slate-700 rounded-xl overflow-hidden bg-slate-800">
                            <button
                                type="button"
                                onClick={() =>
                                    setZoomScale((z) => Math.max(0.9, Number((z - 0.1).toFixed(2))))
                                }
                                aria-label="Decrease question text size"
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                            >
                                <ZoomOut className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <div className="w-px h-4 bg-slate-700" />
                            <button
                                type="button"
                                onClick={() =>
                                    setZoomScale((z) => Math.min(1.3, Number((z + 0.1).toFixed(2))))
                                }
                                aria-label="Increase question text size"
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
                            >
                                <ZoomIn className="w-4 h-4" aria-hidden="true" />
                            </button>
                        </div>

                        <button
                            type="button"
                            onClick={() => setIsSubmitDialogOpen(true)}
                            disabled={isSubmitting}
                            data-testid="open-submit-dialog-btn"
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-xs disabled:opacity-60"
                        >
                            <span>Submit</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setIsPaletteDrawerOpen(true)}
                            aria-label="Open Question Palette"
                            data-testid="open-palette-drawer-btn"
                            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <Menu className="w-5 h-5" aria-hidden="true" />
                        </button>
                    </div>
                </div>

                {/* MindFlow Signature Smooth Progress Strip */}
                <div className="w-full h-1 bg-slate-800 overflow-hidden">
                    <div
                        className="h-full bg-gradient-to-r from-indigo-500 via-violet-500 to-emerald-400 transition-all duration-300"
                        style={{ width: `${progressPercent}%` }}
                    />
                </div>
            </header>

            {isOfflineMode && (
                <div
                    role="status"
                    className="w-full bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800/70 px-4 py-2 text-xs font-bold text-amber-800 dark:text-amber-200 flex items-center justify-center gap-2"
                >
                    <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Offline mode active — answers &amp; timer continue saving locally.</span>
                </div>
            )}

            {/* Section Pills Strip (when paper spans multiple subjects/sections) */}
            {sections.length > 1 && (
                <div className="w-full bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800">
                    <div
                        data-h-rail="true"
                        className="max-w-3xl mx-auto px-3 sm:px-5 py-2 flex items-center gap-2 overflow-x-auto no-scrollbar mf-touch-pan-both"
                    >
                        {sections.map((sec) => {
                            const isActiveSection = sec.indices.includes(currentIndex);
                            const secDone = sec.answeredCount + sec.answeredAndMarkedCount;
                            return (
                                <button
                                    key={sec.id}
                                    type="button"
                                    onClick={() => onJumpToIndex(sec.startIndex)}
                                    className={`min-h-[44px] px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition-all active:scale-95 touch-manipulation cursor-pointer border ${
                                        isActiveSection
                                            ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                                            : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                    }`}
                                >
                                    {sec.name} ({secDone}/{sec.totalCount})
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Centered Distraction-Free MindFlow Native Quiz Stage */}
            <main
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={handleTouchCancel}
                className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 pb-32 scroll-mb-32"
            >
                <article
                    ref={activeCardRef}
                    id="quiz-card-container"
                    className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/90 dark:border-slate-800 p-4 sm:p-7 shadow-sm space-y-6"
                    style={{ fontSize: `${zoomScale}rem` }}
                >
                    {/* MindFlow Quiz Metadata Strip (`QuizQuestionDisplay` style) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-black">
                                Q {currentIndex + 1} / {questions.length}
                            </span>
                            {activeQuestion.subject && (
                                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold">
                                    {activeQuestion.subject}
                                </span>
                            )}
                            {isInstantAnswerMode
                                ? activeLangView.englishExplanationCueLabel && (
                                      <span
                                          data-testid="english-explanation-cue-badge"
                                          className="inline-flex items-center px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800/60 text-sky-700 dark:text-sky-300 text-[10px] sm:text-[11px] font-bold whitespace-nowrap"
                                      >
                                          {activeLangView.englishExplanationCueLabel}
                                      </span>
                                  )
                                : activeLangView.englishMockBadgeLabel && (
                                      <span
                                          data-testid="english-only-section-badge"
                                          className="inline-flex items-center px-2 py-0.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800/60 text-sky-700 dark:text-sky-300 text-[10px] sm:text-[11px] font-bold whitespace-nowrap"
                                      >
                                          {activeLangView.englishMockBadgeLabel}
                                      </span>
                                  )}
                            {(activeQuestion.examName || activeQuestion.sourceInfo?.examName) && (
                                <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 font-semibold">
                                    <FileText className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    <span>
                                        {activeQuestion.examName || activeQuestion.sourceInfo?.examName}{' '}
                                        {activeQuestion.examYear || activeQuestion.sourceInfo?.examYear || ''}
                                    </span>
                                </span>
                            )}
                            {(activeQuestion.examDateShift || activeQuestion.sourceInfo?.examDateShift) && (
                                <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                                    <Calendar className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    <span>
                                        {activeQuestion.examDateShift ||
                                            activeQuestion.sourceInfo?.examDateShift}
                                    </span>
                                </span>
                            )}
                        </div>

                        <div className="flex items-center gap-1.5">
                            {canEditQuestion && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        triggerHaptic('light');
                                        setIsEditModalOpen(true);
                                    }}
                                    aria-label="Edit Question"
                                    title="Edit Question"
                                    data-testid="cbt-admin-edit-btn"
                                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 shadow-xs active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                >
                                    <Edit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span className="hidden sm:inline">Edit</span>
                                </button>
                            )}
                            {isInstantAnswerMode && (
                                <span
                                    data-testid="cbt-instant-mode-badge"
                                    className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-black text-[10px] uppercase tracking-wide"
                                >
                                    Instant Mode
                                </span>
                            )}
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 font-bold text-[11px]">
                                +{marksPerQuestion}
                            </span>
                            {negativeMarks > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 font-bold text-[11px]">
                                    -{negativeMarks}
                                </span>
                            )}
                            <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-400 font-mono">
                                <Hash className="w-3 h-3" aria-hidden="true" />
                                {String(activeQuestion.v1_id || activeQuestion.id).slice(0, 8)}
                            </span>
                        </div>
                    </div>

                    {/* Question Stem & Optional RC Passage */}
                    {activeLangView.activePassage && (
                        <>
                            <PassageReaderPanel
                                parsed={activeLangView.activePassage}
                                isCollapsed={isActivePassageCollapsed}
                                onToggleCollapse={() => {
                                    triggerHaptic('selection');
                                    const key = activeLangView.activePassage!.passageKey;
                                    setCollapsedPassageKeys((prev) => ({
                                        ...prev,
                                        [key]: !prev[key],
                                    }));
                                }}
                                layoutVariant="inline-sticky"
                                desktopStickyTopClass="lg:top-20"
                                collapsedStickyTopClass="top-16"
                                isActiveSlide={true}
                                themeTone="indigo"
                            />
                            <PassageStemDivider isActiveSlide={true} />
                        </>
                    )}
                    <div className="space-y-4">
                        {activeLangView.showEnglishStem && (
                            <div
                                data-testid={
                                    activeLangView.activePassage ? 'passage-question-stem' : undefined
                                }
                                className="text-slate-900 dark:text-white leading-relaxed font-poppins font-medium selectable-text"
                            >
                                <MarkdownRenderer
                                    content={formatQuestionText(activeLangView.englishStemText)}
                                    className={
                                        activeLangView.activePassage
                                            ? PASSAGE_STEM_MARKDOWN_CLASS
                                            : undefined
                                    }
                                />
                            </div>
                        )}

                        {activeLangView.showHindiStem && activeQuestion.question_hi && (
                            <div
                                lang="hi"
                                className="text-slate-800 dark:text-slate-100 leading-relaxed font-hindi border-l-4 border-indigo-200 dark:border-indigo-800 pl-4 selectable-text"
                            >
                                <MarkdownRenderer
                                    content={formatQuestionText(activeLangView.hindiStemText)}
                                    className={
                                        activeLangView.activePassage
                                            ? PASSAGE_STEM_MARKDOWN_CLASS
                                            : undefined
                                    }
                                />
                            </div>
                        )}

                        {activeQuestion.question_image_url && (
                            <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2">
                                <img
                                    src={activeQuestion.question_image_url}
                                    alt={`Diagram for Question ${currentIndex + 1}`}
                                    loading="lazy"
                                    className="max-h-72 w-auto mx-auto rounded-xl object-contain"
                                />
                            </div>
                        )}
                    </div>

                    {/* MindFlow `QuizOption` Radio Cards */}
                    <div
                        role="radiogroup"
                        aria-label={`Options for Question ${currentIndex + 1}`}
                        className="space-y-3"
                    >
                        {activeQuestion.options.map((option, idx) => {
                            const visual = resolveInstantOptionVisualState({
                                isInstantAnswerMode,
                                option,
                                selectedAnswer,
                                correctAnswer: activeQuestion.correct,
                                question: activeQuestion,
                            });
                            const isSelected = visual.isSelected;
                            const optionHi = activeQuestion.options_hi?.[idx];
                            const { showEnglishOption, showHindiOption } =
                                activeLangView.getOptionDisplay(option, optionHi);

                            const cardToneClass = visual.isChecked
                                ? visual.isCorrectOption
                                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-600 ring-1 ring-emerald-500 text-emerald-950 dark:text-emerald-100 font-medium cursor-default'
                                    : visual.isSelectedWrong
                                      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-600 ring-1 ring-rose-500 text-rose-950 dark:text-rose-100 font-medium cursor-default'
                                      : 'bg-white/60 dark:bg-slate-800/30 border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-400 opacity-75 cursor-default'
                                : isSelected
                                  ? 'bg-indigo-50 dark:bg-indigo-900/25 border-indigo-600 ring-1 ring-indigo-600 text-indigo-900 dark:text-indigo-200 font-medium shadow-xs cursor-pointer'
                                  : 'bg-white dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-indigo-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer';

                            return (
                                <button
                                    key={`${activeQuestion.id}-mf-opt-${idx}`}
                                    type="button"
                                    role="radio"
                                    aria-checked={isSelected}
                                    disabled={visual.isChecked}
                                    onClick={() => {
                                        if (!visual.isChecked) {
                                            onSelectOption(option);
                                        }
                                    }}
                                    className={`w-full min-h-[56px] scroll-mb-32 text-left p-3.5 sm:p-4 rounded-2xl border-2 transition-all duration-150 flex items-center gap-3.5 sm:gap-4 group active:scale-[0.98] touch-manipulation ${cardToneClass}`}
                                >
                                    <div className="shrink-0">
                                        {visual.isChecked && visual.isCorrectOption ? (
                                            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                        ) : visual.isChecked && visual.isSelectedWrong ? (
                                            <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                                        ) : isSelected ? (
                                            <div className="w-5 h-5 rounded-full border-[5px] border-indigo-600 dark:border-indigo-400" />
                                        ) : (
                                            <div className="w-5 h-5 rounded-full border-2 border-slate-300 dark:border-slate-600 group-hover:border-indigo-400 transition-colors" />
                                        )}
                                    </div>

                                    <div className="flex-1 min-w-0 space-y-1">
                                        {showEnglishOption && (
                                            <div className="leading-snug font-poppins selectable-text">
                                                <MarkdownRenderer
                                                    content={formatOptionText(option)}
                                                    className="!text-current"
                                                />
                                            </div>
                                        )}
                                        {showHindiOption && optionHi && (
                                            <div
                                                lang="hi"
                                                className="font-hindi opacity-85 text-[0.95em] leading-snug selectable-text"
                                            >
                                                <MarkdownRenderer
                                                    content={formatOptionText(optionHi)}
                                                    className="!text-current"
                                                />
                                            </div>
                                        )}
                                    </div>
                                </button>
                            );
                        })}
                    </div>

                    {isInstantAnswerMode && selectedAnswer && (
                        <InstantAnswerReveal
                            question={activeQuestion}
                            selectedAnswer={selectedAnswer}
                            languageMode={languageMode}
                        />
                    )}
                </article>
            </main>

            {/* Fixed Bottom Action Bar (`MockSession` Ergonomics + Safe Area) */}
            <footer className="fixed bottom-0 left-0 right-0 z-30 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-3 px-3 sm:px-6 shadow-[0_-4px_16px_-4px_rgba(15,23,42,0.08)]">
                <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onPrevious}
                            disabled={currentIndex === 0}
                            aria-label="Previous question"
                            className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1 hover:border-indigo-400 transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            <ChevronLeft className="w-5 h-5 shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline">Prev</span>
                        </button>

                        <button
                            type="button"
                            aria-pressed={isCurrentMarked}
                            onClick={onToggleMarkForReview}
                            aria-label={isCurrentMarked ? 'Unmark review' : 'Mark for Review'}
                            data-testid="cbt-mark-review-btn"
                            className={`min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl border font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                isCurrentMarked
                                    ? 'bg-purple-100 dark:bg-purple-950/60 border-purple-400 dark:border-purple-700 text-purple-700 dark:text-purple-300'
                                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-purple-400'
                            }`}
                        >
                            <Flag
                                className={`w-4 h-4 shrink-0 ${isCurrentMarked ? 'fill-current' : ''}`}
                                aria-hidden="true"
                            />
                            <span className="hidden sm:inline">
                                {isCurrentMarked ? 'Marked' : 'Review'}
                            </span>
                        </button>

                        {selectedAnswer && !isInstantAnswerMode && (
                            <button
                                type="button"
                                onClick={onClearResponse}
                                aria-label="Clear selected response"
                                data-testid="cbt-clear-response-btn"
                                className="min-h-[44px] px-3 py-2 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1 transition-all active:scale-95 touch-manipulation cursor-pointer"
                            >
                                <Eraser className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>Clear</span>
                            </button>
                        )}
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            if (isLastQuestion) {
                                setIsSubmitDialogOpen(true);
                            } else {
                                onSaveAndNext();
                            }
                        }}
                        data-testid="cbt-save-next-btn"
                        className="min-h-[44px] px-5 sm:px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-md shadow-indigo-500/20 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                    >
                        <span>{isLastQuestion ? 'Submit Test' : 'Save & Next'}</span>
                        {!isLastQuestion && (
                            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                        )}
                    </button>
                </div>
            </footer>

            {/* Slide-Over Question Navigator Drawer */}
            <NativeDialog
                isOpen={isPaletteDrawerOpen}
                onClose={() => setIsPaletteDrawerOpen(false)}
                variant="drawer-right"
                ariaLabelledBy="mindflow-palette-drawer-title"
                dataTestId="cbt-palette-drawer"
                panelClassName="h-full w-full bg-white dark:bg-slate-900 p-5 flex flex-col"
            >
                {renderPaletteBody('mindflow-palette-drawer-title')}
            </NativeDialog>

            {/* Pause & Exit Confirmation Dialog */}
            <CbtPauseExitDialog
                isOpen={isExitDialogOpen}
                onClose={() => setIsExitDialogOpen(false)}
                onConfirmPauseAndExit={onConfirmPauseAndExit}
                answeredCount={totalAnsweredCount}
                remainingSecondsFormatted={formatCountdown(attemptState.remainingSeconds)}
                title="Pause & Exit Mock Test?"
                accentTone="indigo"
                continueLabel="Cancel"
                exitLabel="Pause & Exit"
                currentMode="mock"
            />

            {/* Submit Test Confirmation Dialog */}
            <NativeDialog
                isOpen={isSubmitDialogOpen}
                onClose={() => !isSubmitting && setIsSubmitDialogOpen(false)}
                role="alertdialog"
                dismissible={!isSubmitting}
                ariaLabelledBy="cbt-submit-dialog-title"
                dataTestId="cbt-submit-dialog"
                className="max-w-md"
                panelClassName="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5"
            >
                <div className="flex items-start gap-3">
                    <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                            paletteCounts.notAnswered + paletteCounts.notVisited > 0
                                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                        }`}
                    >
                        {paletteCounts.notAnswered + paletteCounts.notVisited > 0 ? (
                            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
                        ) : (
                            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                        )}
                    </div>
                    <div>
                        <h2
                            id="cbt-submit-dialog-title"
                            className="text-lg font-black text-slate-900 dark:text-white"
                        >
                            Submit Mock Test?
                        </h2>
                        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                            Once submitted, this attempt will be scored and locked in your attempt
                            history.
                        </p>
                    </div>
                </div>

                <dl className="grid grid-cols-2 gap-2.5 text-center">
                    <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/50 p-3">
                        <dd className="text-lg font-black text-emerald-700 dark:text-emerald-300">
                            {totalAnsweredCount}
                        </dd>
                        <dt className="text-[11px] font-bold uppercase text-emerald-700/80 dark:text-emerald-400">
                            Answered
                        </dt>
                    </div>
                    <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/70 dark:border-rose-800/50 p-3">
                        <dd className="text-lg font-black text-rose-700 dark:text-rose-300">
                            {paletteCounts.notAnswered}
                        </dd>
                        <dt className="text-[11px] font-bold uppercase text-rose-700/80 dark:text-rose-400">
                            Not Answered
                        </dt>
                    </div>
                    <div className="rounded-2xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200/70 dark:border-purple-800/50 p-3">
                        <dd className="text-lg font-black text-purple-700 dark:text-purple-300">
                            {paletteCounts.markedForReview + paletteCounts.answeredAndMarked}
                        </dd>
                        <dt className="text-[11px] font-bold uppercase text-purple-700/80 dark:text-purple-400">
                            Marked Review
                        </dt>
                    </div>
                    <div className="rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3">
                        <dd className="text-lg font-black text-slate-800 dark:text-slate-100">
                            {paletteCounts.notVisited}
                        </dd>
                        <dt className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                            Not Visited
                        </dt>
                    </div>
                </dl>

                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2">
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => setIsSubmitDialogOpen(false)}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-sm transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-50"
                    >
                        Return to Test
                    </button>
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => onConfirmSubmit(false)}
                        data-testid="cbt-confirm-submit-btn"
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm disabled:opacity-60"
                    >
                        {isSubmitting ? 'Submitting...' : 'Confirm & Submit'}
                    </button>
                </div>
            </NativeDialog>
            <LazyAdminEditQuestionModal
                isAdmin={canEditQuestion}
                isOpen={isEditModalOpen}
                onClose={() => setIsEditModalOpen(false)}
                question={activeQuestion}
                onQuestionUpdated={onQuestionUpdated}
                onOpenChange={onEditModalOpenChange}
            />
        </div>
    );
};
