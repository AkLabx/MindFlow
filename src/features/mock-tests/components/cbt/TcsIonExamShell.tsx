import React, { useEffect, useMemo, useState } from 'react';
import {
    AlertTriangle,
    ArrowLeft,
    Check,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    Edit,
    Eraser,
    Flag,
    Languages,
    LayoutGrid,
    PanelRightClose,
    PanelRightOpen,
    Send,
    UserCheck,
    WifiOff,
    X,
    ZoomIn,
    ZoomOut,
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { PinchZoomDiagramDialog } from '@/components/ui/PinchZoomDiagramDialog';
import { formatOptionText, formatQuestionText } from '@/features/quiz/utils/questionFormatter';
import { parsePassageQuestion } from '@/features/quiz/utils/passageParser';
import {
    PASSAGE_STEM_MARKDOWN_CLASS,
    PassageReaderPanel,
    PassageStemDivider,
} from '@/features/quiz/components/PassageReaderPanel';
import {
    isLanguageTrackSubject,
    stripLanguageTrackStemPrefix,
} from '../../utils/testBlueprint';
import { TestTitlePopover } from '@/features/quiz/components/TestTitlePopover';
import { ActiveQuestionSwipeStage } from '@/features/quiz/components/ActiveQuestionSwipeStage';
import { useActiveQuestionSwipe } from '@/features/quiz/hooks/useActiveQuestionSwipe';
import { useExamKeyboardShortcuts } from '@/features/quiz/hooks/useExamKeyboardShortcuts';
import { usePreloadQuestionDiagrams } from '@/features/quiz/hooks/usePreloadQuestionDiagrams';
import { QuestionReportDialog } from '../QuestionReportDialog';
import { triggerHaptic } from '@/lib/haptics';
import { useAuth } from '@/features/auth';
import { LazyAdminEditQuestionModal } from '@/features/admin/components/LazyAdminEditQuestionModal';
import {
    resolveQuestionPaletteStatus,
    type PreparedMockPaletteStatus,
} from '../../api/mockTestsApi';
import type { Question } from '@/types/models';
import { getPaletteStatusBadgeLabel, type ExamRunnerSkinProps } from './types';
import { CbtPauseExitDialog } from './CbtPauseExitDialog';
import {
    InstantAnswerReveal,
    resolveInstantOptionVisualState,
} from './InstantAnswerReveal';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

const getTcsTileClasses = (
    status: PreparedMockPaletteStatus,
    isCurrent: boolean
): string => {
    const ring = isCurrent
        ? 'ring-2 ring-blue-600 ring-offset-2 ring-offset-white dark:ring-offset-slate-900 shadow-md'
        : '';

    switch (status) {
        case 'answered':
            return `bg-emerald-600 text-white border-emerald-700 rounded-t-2xl rounded-b-md ${ring}`;
        case 'not_answered':
            return `bg-rose-600 text-white border-rose-700 rounded-t-md rounded-b-2xl ${ring}`;
        case 'marked_for_review':
            return `bg-purple-600 text-white border-purple-700 rounded-full ${ring}`;
        case 'answered_and_marked':
            return `relative bg-purple-600 text-white border-emerald-400 rounded-full ${ring}`;
        default:
            return `bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-600 rounded-md ${ring}`;
    }
};

export const TcsIonExamShell: React.FC<ExamRunnerSkinProps> = ({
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
    paletteFilter,
    setPaletteFilter,
    sections,
    languageMode,
    onCycleLanguage,
    setLanguageMode,
    hasHindiContent,
    zoomScale,
    setZoomScale,
    studentName,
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
    adminSortSlot,
    isAdminControlsEnabled,
    onQuestionUpdated,
    onEditModalOpenChange,
}) => {
    const { isAdmin } = useAuth();
    const canEditQuestion = Boolean(isAdmin && (isAdminControlsEnabled ?? true));
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isRightPanelCollapsed, setIsRightPanelCollapsed] = useState(false);
    const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
    const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});
    const [zoomedDiagramUrl, setZoomedDiagramUrl] = useState<string | null>(null);
    const [collapsedPassageKeys, setCollapsedPassageKeys] = useState<Record<string, boolean>>({});

    const handleTogglePassageCollapse = (passageKey: string) => {
        triggerHaptic('selection');
        setCollapsedPassageKeys((prev) => ({
            ...prev,
            [passageKey]: !prev[passageKey],
        }));
    };
    const isCurrentReported = Boolean(reportedIds[activeQuestion.id]);
    const canSwipePrev = currentIndex > 0;
    const canSwipeNext = currentIndex < questions.length - 1;
    const prevQuestionItem = canSwipePrev ? questions[currentIndex - 1] : undefined;
    const nextQuestionItem = canSwipeNext ? questions[currentIndex + 1] : undefined;

    usePreloadQuestionDiagrams([nextQuestionItem, prevQuestionItem], {
        includeExplanation: Boolean(isInstantAnswerMode),
    });

    useExamKeyboardShortcuts({
        disabled:
            isPaletteDrawerOpen ||
            isExitDialogOpen ||
            isSubmitDialogOpen ||
            isReportDialogOpen ||
            isEditModalOpen ||
            Boolean(zoomedDiagramUrl),
        optionCount: activeQuestion.options?.length ?? 0,
        onSelectOption: (optIdx) => {
            if (isInstantAnswerMode && Boolean(selectedAnswer)) return;
            const candidate = activeQuestion.options?.[optIdx];
            if (candidate !== undefined) onSelectOption(candidate);
        },
        onNext: onSaveAndNext,
        onPrev: () => {
            if (currentIndex > 0) onPrevious();
        },
        onMark: onToggleMarkForReview,
    });

    const { viewportRef, trackRef, activePanelRef, touchHandlers } = useActiveQuestionSwipe({
        activeKey: activeQuestion.id,
        canSwipePrev,
        canSwipeNext,
        onPrev: onPrevious,
        onNext: onSaveAndNext,
        disabled:
            isPaletteDrawerOpen ||
            isExitDialogOpen ||
            isSubmitDialogOpen ||
            isReportDialogOpen ||
            isEditModalOpen ||
            Boolean(zoomedDiagramUrl),
        contentVersion: `${selectedAnswer ?? ''}-${languageMode}`,
    });

    // Auto-scroll question stage to top & reset zoom modal on question switch (#3)
    useEffect(() => {
        setZoomedDiagramUrl(null);
        if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
            window.scrollTo({ top: 0, behavior: 'auto' });
        }
    }, [activeQuestion.id]);

    const isUrgentTime = attemptState.remainingSeconds <= 300;
    const totalAnsweredCount = paletteCounts.answered + paletteCounts.answeredAndMarked;
    const unansweredCount = Math.max(0, questions.length - totalAnsweredCount);
    const totalMarks = Number(test.total_marks ?? questions.length);
    const negativeMarks = Math.abs(Number(test.negative_marks ?? 0));
    const marksPerQuestion =
        questions.length > 0 && totalMarks > 0
            ? Number((totalMarks / questions.length).toFixed(2))
            : 1;
    const isLastQuestion = currentIndex === questions.length - 1;

    const activeSection = useMemo(
        () =>
            sections.find((sec) => sec.indices.includes(currentIndex)) ??
            sections[0] ??
            null,
        [sections, currentIndex]
    );

    const paletteIndicesToShow = useMemo(() => {
        const baseIndices =
            activeSection && sections.length > 1
                ? activeSection.indices
                : questions.map((_, idx) => idx);

        return baseIndices.filter((idx) => {
            const q = questions[idx];
            if (!q) return false;
            const st = resolveQuestionPaletteStatus(q.id, attemptState);

            if (paletteFilter === 'unanswered') {
                return st === 'not_answered' || st === 'not_visited';
            }
            if (paletteFilter === 'marked') {
                return st === 'marked_for_review' || st === 'answered_and_marked';
            }
            return true;
        });
    }, [activeSection, sections.length, questions, attemptState, paletteFilter]);

    const getStatusForQuestionId = (qId: string): PreparedMockPaletteStatus =>
        resolveQuestionPaletteStatus(qId, attemptState);

    const renderTcsPaletteContent = (headingId?: string) => (
        <div className="flex flex-col h-full bg-sky-50/50 dark:bg-slate-900">
            {/* Candidate Identity Strip */}
            <div
                data-privacy-exclude="true"
                className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800"
            >
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#1e3a5f] text-white flex items-center justify-center shrink-0">
                        <UserCheck className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                        <p
                            id={headingId}
                            className="text-xs font-black text-slate-900 dark:text-white truncate"
                        >
                            {studentName}
                        </p>
                        <p className="text-[11px] font-mono font-bold text-[#1e3a5f] dark:text-sky-300 truncate">
                            {studentId ? `ID: ${studentId}` : 'TCS iON Candidate'}
                        </p>
                    </div>
                </div>
                {headingId && (
                    <button
                        type="button"
                        onClick={() => setIsPaletteDrawerOpen(false)}
                        aria-label="Close Question Palette"
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 active:scale-95 touch-manipulation cursor-pointer"
                    >
                        <X className="w-5 h-5" aria-hidden="true" />
                    </button>
                )}
            </div>

            {/* Classic TCS iON 5-Symbol Legend */}
            <div className="grid grid-cols-2 gap-2 py-3 text-[11px] font-bold border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                    <span
                        aria-hidden="true"
                        className="w-6 h-6 rounded-t-xl rounded-b-sm bg-emerald-600 text-white text-[10px] font-black inline-flex items-center justify-center shrink-0"
                    >
                        {paletteCounts.answered}
                    </span>
                    <span className="leading-tight">Answered</span>
                </div>
                <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                    <span
                        aria-hidden="true"
                        className="w-6 h-6 rounded-t-sm rounded-b-xl bg-rose-600 text-white text-[10px] font-black inline-flex items-center justify-center shrink-0"
                    >
                        {paletteCounts.notAnswered}
                    </span>
                    <span className="leading-tight">Not Answered</span>
                </div>
                <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                    <span
                        aria-hidden="true"
                        className="w-6 h-6 rounded-md bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100 text-[10px] font-black inline-flex items-center justify-center shrink-0"
                    >
                        {paletteCounts.notVisited}
                    </span>
                    <span className="leading-tight">Not Visited</span>
                </div>
                <div className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
                    <span
                        aria-hidden="true"
                        className="w-6 h-6 rounded-full bg-purple-600 text-white text-[10px] font-black inline-flex items-center justify-center shrink-0"
                    >
                        {paletteCounts.markedForReview}
                    </span>
                    <span className="leading-tight">Marked Review</span>
                </div>
                <div className="col-span-2 flex items-center gap-2 text-slate-800 dark:text-slate-200 pt-0.5">
                    <span
                        aria-hidden="true"
                        className="relative w-6 h-6 rounded-full bg-purple-600 text-white text-[10px] font-black inline-flex items-center justify-center shrink-0"
                    >
                        {paletteCounts.answeredAndMarked}
                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border border-white flex items-center justify-center">
                            <Check className="w-2 h-2 text-slate-950" strokeWidth={3} />
                        </span>
                    </span>
                    <span className="leading-tight">
                        Answered &amp; Marked for Review (Evaluated)
                    </span>
                </div>
            </div>

            {/* Section Header + Filter */}
            <div className="pt-3 pb-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-black uppercase tracking-wide text-[#1e3a5f] dark:text-sky-300 truncate">
                        {activeSection ? activeSection.name : 'Question Palette'}
                    </h2>
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
                        {activeSection && sections.length > 1
                            ? `${activeSection.answeredCount + activeSection.answeredAndMarkedCount}/${activeSection.totalCount}`
                            : `${totalAnsweredCount}/${questions.length}`}
                    </span>
                </div>

                <div className="flex items-center gap-1.5" role="group" aria-label="Filter question palette">
                    {(
                        [
                            { id: 'all', label: 'All' },
                            { id: 'unanswered', label: 'Unans' },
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
                                className={`flex-1 min-h-[44px] px-2 rounded-lg text-xs font-bold border transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                    active
                                        ? 'bg-[#1e3a5f] border-[#1e3a5f] text-white'
                                        : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                                }`}
                            >
                                {chip.label}
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* Question Number Tiles */}
            <div className="flex-1 overflow-y-auto pr-1 py-1">
                {paletteIndicesToShow.length === 0 ? (
                    <div className="text-center py-6 px-3 rounded-xl bg-white dark:bg-slate-800/40 border border-dashed border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-500">
                        No questions match this filter.
                    </div>
                ) : (
                    <div className="grid grid-cols-5 gap-2">
                        {paletteIndicesToShow.map((idx) => {
                            const q = questions[idx];
                            const status = getStatusForQuestionId(q.id);
                            const isCurrent = idx === currentIndex;
                            return (
                                <button
                                    key={q.id}
                                    type="button"
                                    onClick={() => onJumpToIndex(idx)}
                                    aria-label={`Question ${idx + 1}, ${getPaletteStatusBadgeLabel(status)}${
                                        isCurrent ? ', current question' : ''
                                    }`}
                                    aria-current={isCurrent ? 'step' : undefined}
                                    className={`min-h-[44px] min-w-[44px] scroll-mb-32 border text-xs font-black inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer ${getTcsTileClasses(
                                        status,
                                        isCurrent
                                    )}`}
                                >
                                    {idx + 1}
                                    {status === 'answered_and_marked' && (
                                        <span
                                            aria-hidden="true"
                                            className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-400 border border-white flex items-center justify-center"
                                        >
                                            <Check className="w-2.5 h-2.5 text-slate-950" strokeWidth={3} />
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            <div className="pt-3 mt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                    type="button"
                    onClick={() => {
                        setIsPaletteDrawerOpen(false);
                        setIsSubmitDialogOpen(true);
                    }}
                    disabled={isSubmitting}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4b] text-white font-black text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer"
                >
                    <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Submit Exam</span>
                </button>
            </div>
        </div>
    );

    const renderTcsQuestionCard = (
        slideQuestion: Question,
        slideIndex: number,
        isActiveSlide: boolean
    ) => {
        const slideSelectedAnswer = isActiveSlide
            ? selectedAnswer
            : attemptState.answers[slideQuestion.id];
        const isLangSubjectWithHindi =
            isLanguageTrackSubject(slideQuestion.subject) &&
            Boolean(slideQuestion.question_hi?.trim());
        const showEnglishStem =
            !isLangSubjectWithHindi && (languageMode !== 'hi' || !slideQuestion.question_hi);
        const showHindiStem =
            isLangSubjectWithHindi ||
            (languageMode !== 'en' && Boolean(slideQuestion.question_hi));
        const parsedEnglishPassage = parsePassageQuestion(slideQuestion.question);
        const parsedHindiPassage = parsePassageQuestion(slideQuestion.question_hi);
        const activePassage = isLangSubjectWithHindi
            ? parsedHindiPassage ?? parsedEnglishPassage
            : showEnglishStem && parsedEnglishPassage
              ? parsedEnglishPassage
              : showHindiStem && parsedHindiPassage
                ? parsedHindiPassage
                : null;
        const isPassageCollapsed = activePassage
            ? Boolean(collapsedPassageKeys[activePassage.passageKey])
            : false;
        const englishStemText =
            parsedEnglishPassage && activePassage
                ? parsedEnglishPassage.questionStem
                : stripLanguageTrackStemPrefix(slideQuestion.question || '');
        const hindiStemText =
            parsedHindiPassage && activePassage
                ? parsedHindiPassage.questionStem
                : stripLanguageTrackStemPrefix(slideQuestion.question_hi || '');

        const stemAndDiagramBlock = (
            <div className="space-y-4">
                {showEnglishStem && (
                    <div
                        data-testid={
                            activePassage && isActiveSlide ? 'passage-question-stem' : undefined
                        }
                        className={
                            activePassage
                                ? 'text-slate-950 dark:text-white leading-relaxed font-bold'
                                : 'text-slate-900 dark:text-white leading-relaxed font-semibold'
                        }
                    >
                        <MarkdownRenderer
                            content={formatQuestionText(englishStemText)}
                            className={activePassage ? PASSAGE_STEM_MARKDOWN_CLASS : undefined}
                        />
                    </div>
                )}

                {showHindiStem && slideQuestion.question_hi && (
                    <div
                        lang="hi"
                        data-testid={
                            activePassage && !showEnglishStem && isActiveSlide
                                ? 'passage-question-stem'
                                : undefined
                        }
                        className={
                            activePassage
                                ? 'text-slate-950 dark:text-white leading-relaxed font-bold font-hindi'
                                : isLangSubjectWithHindi || languageMode === 'hi'
                                  ? 'text-slate-900 dark:text-white leading-relaxed font-semibold font-hindi'
                                  : 'text-slate-800 dark:text-slate-100 leading-relaxed font-hindi border-l-4 border-[#2c5e9e] pl-4'
                        }
                    >
                        <MarkdownRenderer
                            content={formatQuestionText(hindiStemText)}
                            className={activePassage ? PASSAGE_STEM_MARKDOWN_CLASS : undefined}
                        />
                    </div>
                )}

                {slideQuestion.question_image_url && (
                    <button
                        type="button"
                        tabIndex={isActiveSlide ? 0 : -1}
                        onClick={() => setZoomedDiagramUrl(slideQuestion.question_image_url || null)}
                        aria-label={`Zoom diagram for Question ${slideIndex + 1}`}
                        data-testid={isActiveSlide ? 'cbt-question-diagram-btn' : undefined}
                        className="relative group w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 flex justify-center cursor-zoom-in active:scale-[0.99] transition-transform"
                    >
                        <img
                            src={slideQuestion.question_image_url}
                            alt={`Diagram for Question ${slideIndex + 1}`}
                            loading="lazy"
                            className="max-h-72 w-auto mx-auto rounded-lg object-contain"
                        />
                        <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-semibold pointer-events-none">
                            Tap to Zoom
                        </span>
                    </button>
                )}
            </div>
        );

        const optionsGroupBlock = (
            <div
                role="radiogroup"
                aria-label={`Options for Question ${slideIndex + 1}`}
                className="space-y-2.5"
            >
                {slideQuestion.options.map((option, idx) => {
                    const visual = resolveInstantOptionVisualState({
                        isInstantAnswerMode,
                        option,
                        selectedAnswer: slideSelectedAnswer,
                        correctAnswer: slideQuestion.correct,
                    });
                    const isSelected = visual.isSelected;
                    const optionHi = slideQuestion.options_hi?.[idx];
                    const isLangSubjectWithHindiOption =
                        isLanguageTrackSubject(slideQuestion.subject) && Boolean(optionHi?.trim());
                    const showEnglishOption =
                        !isLangSubjectWithHindiOption && (languageMode !== 'hi' || !optionHi);
                    const showHindiOption =
                        isLangSubjectWithHindiOption ||
                        (languageMode !== 'en' &&
                            Boolean(optionHi) &&
                            optionHi!.trim().toLowerCase() !== option.trim().toLowerCase());
                    const letter = OPTION_LETTERS[idx] ?? String(idx + 1);

                    const optionCardClass = visual.isChecked
                        ? visual.isCorrectOption
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-600 text-emerald-950 dark:text-emerald-100 cursor-default'
                            : visual.isSelectedWrong
                              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-600 text-rose-950 dark:text-rose-100 cursor-default'
                              : 'bg-slate-50/40 dark:bg-slate-800/20 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 opacity-75 cursor-default'
                        : isSelected
                          ? 'bg-sky-50 dark:bg-sky-950/40 border-[#1e3a5f] text-slate-900 dark:text-white cursor-pointer'
                          : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 hover:border-[#2c5e9e] text-slate-800 dark:text-slate-100 cursor-pointer';

                    const badgeClass = visual.isChecked
                        ? visual.isCorrectOption
                            ? 'bg-emerald-600 text-white'
                            : visual.isSelectedWrong
                              ? 'bg-rose-600 text-white'
                              : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400'
                        : isSelected
                          ? 'bg-[#1e3a5f] text-white'
                          : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300';

                    return (
                        <button
                            key={`${slideQuestion.id}-opt-${idx}`}
                            type="button"
                            tabIndex={isActiveSlide ? 0 : -1}
                            role="radio"
                            aria-checked={isSelected}
                            disabled={visual.isChecked}
                            onClick={() => {
                                if (isActiveSlide && !visual.isChecked) {
                                    onSelectOption(option);
                                }
                            }}
                            className={`w-full min-h-[52px] scroll-mb-32 text-left p-3.5 rounded-xl border-2 flex items-start gap-3 transition-all active:scale-[0.99] touch-manipulation ${optionCardClass}`}
                        >
                            <span
                                aria-hidden="true"
                                className={`mt-0.5 w-6 h-6 rounded-full text-xs font-black inline-flex items-center justify-center shrink-0 ${badgeClass}`}
                            >
                                {letter}
                            </span>
                            <div className="flex-1 min-w-0 space-y-1">
                                {showEnglishOption && (
                                    <div className="leading-snug font-medium">
                                        <MarkdownRenderer content={formatOptionText(option)} className="!text-current" />
                                    </div>
                                )}
                                {showHindiOption && optionHi && (
                                    <div className="font-hindi text-[0.95em] opacity-85 leading-snug">
                                        <MarkdownRenderer content={formatOptionText(optionHi)} className="!text-current" />
                                    </div>
                                )}
                            </div>
                        </button>
                    );
                })}
            </div>
        );

        return (
            <article
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5"
                style={{ fontSize: `${zoomScale}rem` }}
            >
                {isInstantAnswerMode && (
                    <div className="flex items-center">
                        <span
                            data-testid={isActiveSlide ? 'cbt-instant-mode-badge' : undefined}
                            className="px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-[11px] font-black uppercase tracking-wide"
                        >
                            Instant Answer Mode
                        </span>
                    </div>
                )}

                {activePassage ? (
                    <div
                        className={
                            !isPassageCollapsed
                                ? 'lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start space-y-5 lg:space-y-0'
                                : 'space-y-5'
                        }
                    >
                        <div className={!isPassageCollapsed ? 'lg:col-span-6 min-w-0' : 'min-w-0'}>
                            <PassageReaderPanel
                                parsed={activePassage}
                                isCollapsed={isPassageCollapsed}
                                onToggleCollapse={() =>
                                    handleTogglePassageCollapse(activePassage.passageKey)
                                }
                                layoutVariant={!isPassageCollapsed ? 'split-aside' : 'inline-sticky'}
                                desktopStickyTopClass="lg:top-24"
                                collapsedStickyTopClass="top-16"
                                isActiveSlide={isActiveSlide}
                                themeTone="navy"
                            />
                        </div>
                        <div
                            className={
                                !isPassageCollapsed
                                    ? 'lg:col-span-6 min-w-0 space-y-5 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-5'
                                    : 'min-w-0 space-y-5'
                            }
                        >
                            <PassageStemDivider
                                isActiveSlide={isActiveSlide}
                                className={!isPassageCollapsed ? 'lg:hidden' : undefined}
                            />
                            {stemAndDiagramBlock}
                            {optionsGroupBlock}
                        </div>
                    </div>
                ) : (
                    <>
                        {stemAndDiagramBlock}
                        {optionsGroupBlock}
                    </>
                )}

                {isActiveSlide && isInstantAnswerMode && slideSelectedAnswer && (
                    <InstantAnswerReveal
                        question={slideQuestion}
                        selectedAnswer={slideSelectedAnswer}
                        languageMode={languageMode}
                    />
                )}
            </article>
        );
    };

    return (
        <div
            data-testid="cbt-skin-tcs-ion"
            className="min-h-[100dvh] w-full flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-x-clip"
        >
            {/* Classic TCS iON Navy Header */}
            <header className="sticky top-0 z-30 w-full bg-[#1e3a5f] text-white border-b border-[#142942] pt-[env(safe-area-inset-top,0px)] shadow-sm">
                <div className="max-w-[1440px] mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setIsExitDialogOpen(true);
                            }}
                            aria-label="Pause and exit mock test"
                            data-testid="cbt-pause-exit-btn"
                            className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                        >
                            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline">Pause</span>
                        </button>

                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                                <TestTitlePopover
                                    title={String(test.name ?? 'SSC CGL CBT')}
                                    badge="TCS iON Pattern"
                                    subtitle={`${studentName}${studentId ? ` • ID ${studentId}` : ''}`}
                                    variant="navy"
                                    titleClassName="text-sm sm:text-base font-black text-white"
                                />
                                <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded bg-sky-500/25 border border-sky-300/30 text-[10px] font-black uppercase tracking-wider text-sky-100 shrink-0">
                                    TCS iON Pattern
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        {adminSortSlot}
                        <div
                            role="timer"
                            aria-label="Time remaining"
                            data-testid="cbt-countdown-timer"
                            className={`min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-lg border font-mono font-black text-xs sm:text-sm inline-flex items-center gap-1.5 ${
                                isUrgentTime
                                    ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                                    : 'bg-slate-900/50 border-white/20 text-sky-100'
                            }`}
                        >
                            <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>{formatCountdown(attemptState.remainingSeconds)}</span>
                        </div>

                        <button
                            type="button"
                            onClick={() => setIsPaletteDrawerOpen(true)}
                            aria-label="Open Question Palette"
                            data-testid="open-palette-drawer-btn"
                            className="lg:hidden min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
                        </button>

                        <button
                            type="button"
                            onClick={() => setIsSubmitDialogOpen(true)}
                            disabled={isSubmitting}
                            data-testid="open-submit-dialog-btn"
                            className="min-h-[44px] min-w-[44px] px-3 sm:px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm disabled:opacity-60"
                        >
                            <span>Submit</span>
                        </button>
                    </div>
                </div>

                {/* Section Tabs Bar */}
                <div className="bg-[#eef3f8] dark:bg-slate-900 text-slate-800 dark:text-slate-100 border-t border-slate-200 dark:border-slate-800">
                    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-1.5 flex items-center justify-between gap-2">
                        <div
                            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 flex-1"
                            role="tablist"
                            aria-label="Exam Sections"
                        >
                            {sections.map((sec) => {
                                const isActiveSec = activeSection?.id === sec.id;
                                return (
                                    <button
                                        key={sec.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={isActiveSec}
                                        onClick={() => {
                                            const firstUnvisitedOrFirst =
                                                sec.indices.find(
                                                    (idx) => attemptState.answers[questions[idx]?.id] === undefined
                                                ) ?? sec.startIndex;
                                            onJumpToIndex(firstUnvisitedOrFirst);
                                        }}
                                        className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-black whitespace-nowrap inline-flex items-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer border shrink-0 ${
                                            isActiveSec
                                                ? 'bg-[#2c5e9e] text-white border-[#1e3a5f] shadow-sm'
                                                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-[#2c5e9e]'
                                        }`}
                                    >
                                        <span>{sec.name}</span>
                                        <span
                                            className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                                isActiveSec
                                                    ? 'bg-white/20 text-white'
                                                    : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                                            }`}
                                        >
                                            {sec.answeredCount + sec.answeredAndMarkedCount}/{sec.totalCount}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                            <button
                                type="button"
                                onClick={() => setIsRightPanelCollapsed((c) => !c)}
                                aria-label={isRightPanelCollapsed ? 'Expand question palette' : 'Collapse question palette'}
                                data-testid="tcs-toggle-palette-btn"
                                className="hidden lg:inline-flex min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 items-center justify-center gap-1.5 text-xs font-bold active:scale-95 touch-manipulation cursor-pointer"
                            >
                                {isRightPanelCollapsed ? (
                                    <PanelRightOpen className="w-4 h-4" aria-hidden="true" />
                                ) : (
                                    <PanelRightClose className="w-4 h-4" aria-hidden="true" />
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            </header>

            {isOfflineMode && (
                <div
                    role="status"
                    className="w-full bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 px-4 py-2 text-xs font-bold text-amber-800 dark:text-amber-200 flex items-center justify-center gap-2"
                >
                    <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Offline mode active — responses saved locally.</span>
                </div>
            )}

            {/* Main Split Container */}
            <div className="flex-1 flex w-full max-w-[1440px] mx-auto">
                <main
                    {...touchHandlers}
                    className="flex-1 min-w-0 px-3 sm:px-6 pt-4 pb-32 scroll-mb-32 touch-pan-y"
                >
                    {/* Question Meta & View Language Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3 bg-white dark:bg-slate-900 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-[#1e3a5f] dark:text-sky-300">
                                Question No. {currentIndex + 1} of {questions.length}
                            </span>
                            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                +{marksPerQuestion}
                            </span>
                            <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
                                / {negativeMarks > 0 ? `-${negativeMarks}` : '0'}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                                {getPaletteStatusBadgeLabel(activePaletteStatus)}
                            </span>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap justify-end">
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
                                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 shadow-xs active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                >
                                    <Edit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span className="hidden sm:inline">Edit</span>
                                </button>
                            )}
                            {hasHindiContent && (
                                <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800">
                                    {(['en', 'hi', 'bilingual'] as const).map((mode) => (
                                        <button
                                            key={mode}
                                            type="button"
                                            aria-pressed={languageMode === mode}
                                            onClick={() => setLanguageMode(mode)}
                                            className={`min-h-[44px] min-w-[44px] px-2.5 text-xs font-bold inline-flex items-center justify-center transition-colors cursor-pointer touch-manipulation ${
                                                languageMode === mode
                                                    ? 'bg-[#1e3a5f] text-white'
                                                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                                            }`}
                                        >
                                            {mode === 'en' ? 'EN' : mode === 'hi' ? 'हिन्दी' : 'EN+हिं'}
                                        </button>
                                    ))}
                                </div>
                            )}
                            {!hasHindiContent && (
                                <button
                                    type="button"
                                    onClick={onCycleLanguage}
                                    aria-label="Language toggle"
                                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1 active:scale-95 touch-manipulation cursor-pointer"
                                >
                                    <Languages className="w-4 h-4" aria-hidden="true" />
                                    <span>EN</span>
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setZoomScale((z) => Math.max(0.9, Number((z - 0.1).toFixed(2))))}
                                aria-label="Decrease question text size"
                                className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer"
                            >
                                <ZoomOut className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setZoomScale((z) => Math.min(1.3, Number((z + 0.1).toFixed(2))))}
                                aria-label="Increase question text size"
                                className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer"
                            >
                                <ZoomIn className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    triggerHaptic('light');
                                    setIsReportDialogOpen(true);
                                }}
                                aria-label={isCurrentReported ? 'Question issue reported' : 'Report an issue with this question'}
                                title={isCurrentReported ? 'Reported — tap to update' : 'Report Question Issue'}
                                data-testid="quiz-report-question-btn"
                                className={`relative min-h-[44px] min-w-[44px] rounded-lg border inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer ${
                                    isCurrentReported
                                        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-600 dark:text-amber-400'
                                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-amber-400 hover:text-amber-600'
                                }`}
                            >
                                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                                {isCurrentReported && (
                                    <span
                                        aria-hidden="true"
                                        className="absolute top-2 right-2 w-2 h-2 rounded-full bg-amber-500"
                                    />
                                )}
                            </button>
                        </div>
                    </div>

                    {/* Question Stem & Options (1:1 Horizontal Swipe Stage) */}
                    <ActiveQuestionSwipeStage
                        viewportRef={viewportRef}
                        trackRef={trackRef}
                        activePanelRef={activePanelRef}
                        activeKey={activeQuestion.id}
                        prevKey={prevQuestionItem?.id ?? null}
                        nextKey={nextQuestionItem?.id ?? null}
                        testId="tcs-swipe-stage"
                        renderPrev={
                            prevQuestionItem
                                ? () => renderTcsQuestionCard(prevQuestionItem, currentIndex - 1, false)
                                : undefined
                        }
                        renderActive={() => renderTcsQuestionCard(activeQuestion, currentIndex, true)}
                        renderNext={
                            nextQuestionItem
                                ? () => renderTcsQuestionCard(nextQuestionItem, currentIndex + 1, false)
                                : undefined
                        }
                    />
                </main>

                {/* Collapsible Right TCS iON Question Palette */}
                {!isRightPanelCollapsed && (
                    <aside
                        aria-label="Question Palette"
                        className="hidden lg:flex lg:flex-col lg:w-80 lg:shrink-0 border-l border-slate-200 dark:border-slate-800 bg-sky-50/50 dark:bg-slate-900 p-4 pb-28 sticky top-[7.5rem] h-[calc(100dvh-7.5rem)]"
                    >
                        {renderTcsPaletteContent()}
                    </aside>
                )}
            </div>

            {/* Viewport-Fixed TCS iON Bottom Action Strip */}
            <footer className="fixed bottom-0 left-0 right-0 z-30 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-3 px-3 sm:px-6 shadow-[0_-4px_20px_-6px_rgba(15,23,42,0.12)]">
                <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                        <button
                            type="button"
                            onClick={onPrevious}
                            disabled={currentIndex === 0}
                            aria-label="Previous question"
                            title="Previous question (P / ←)"
                            className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1 active:scale-95 touch-manipulation cursor-pointer disabled:opacity-40"
                        >
                            <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline">Previous</span>
                        </button>

                        <button
                            type="button"
                            aria-pressed={isCurrentMarked}
                            onClick={onToggleMarkForReview}
                            title={isCurrentMarked ? 'Unmark review (M)' : 'Mark for review (M)'}
                            data-testid="cbt-mark-review-btn"
                            className={`min-h-[44px] min-w-[44px] px-2.5 sm:px-4 py-2 rounded-lg border font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                isCurrentMarked
                                    ? 'bg-purple-600 border-purple-700 text-white'
                                    : 'bg-white dark:bg-slate-900 border-purple-300 dark:border-purple-700 text-purple-700 dark:text-purple-300'
                            }`}
                        >
                            <Flag className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>{isCurrentMarked ? 'Marked' : 'Mark Review'}</span>
                        </button>

                        <button
                            type="button"
                            aria-label="Clear response"
                            onClick={onClearResponse}
                            disabled={!selectedAnswer || Boolean(isInstantAnswerMode)}
                            data-testid="cbt-clear-response-btn"
                            className="min-h-[44px] min-w-[44px] px-2.5 sm:px-4 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-rose-600 dark:text-rose-400 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer disabled:opacity-40"
                        >
                            <Eraser className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="hidden xs:inline sm:inline">Clear Response</span>
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={onSaveAndNext}
                        title={isLastQuestion ? 'Review & Submit (N / →)' : 'Save & Next (N / →)'}
                        data-testid="cbt-save-next-btn"
                        className="min-h-[44px] min-w-[44px] px-4 sm:px-6 py-2.5 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 shadow-sm"
                    >
                        <span>
                            {isLastQuestion
                                ? unansweredCount > 0
                                    ? `Review & Submit (${unansweredCount} Left)`
                                    : 'Review & Submit'
                                : 'Save & Next'}
                        </span>
                        {!isLastQuestion && <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />}
                    </button>
                </div>
            </footer>

            {/* Mobile Right Drawer */}
            <NativeDialog
                isOpen={isPaletteDrawerOpen}
                onClose={() => setIsPaletteDrawerOpen(false)}
                variant="drawer-right"
                ariaLabelledBy="tcs-mobile-palette-title"
                dataTestId="cbt-palette-drawer"
                panelClassName="h-full w-full bg-sky-50/50 dark:bg-slate-900 p-4 flex flex-col"
            >
                {renderTcsPaletteContent('tcs-mobile-palette-title')}
            </NativeDialog>

            {/* Pause & Exit Dialog */}
            <CbtPauseExitDialog
                isOpen={isExitDialogOpen}
                onClose={() => setIsExitDialogOpen(false)}
                onConfirmPauseAndExit={onConfirmPauseAndExit}
                answeredCount={totalAnsweredCount}
                remainingSecondsFormatted={formatCountdown(attemptState.remainingSeconds)}
                title="Pause & Exit SSC CGL Exam?"
                subtitle={`${totalAnsweredCount} responses and ${formatCountdown(attemptState.remainingSeconds)} remaining are saved locally.`}
                accentTone="navy"
                continueLabel="Cancel"
                exitLabel="Pause & Exit"
                currentMode="mock"
            />

            {/* TCS iON Section Summary Submit Dialog */}
            <NativeDialog
                isOpen={isSubmitDialogOpen}
                onClose={() => !isSubmitting && setIsSubmitDialogOpen(false)}
                role="alertdialog"
                dismissible={!isSubmitting}
                ariaLabelledBy="cbt-submit-dialog-title"
                dataTestId="cbt-submit-dialog"
                className="max-w-lg"
                panelClassName="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl space-y-5"
            >
                <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                        {paletteCounts.notAnswered + paletteCounts.notVisited > 0 ? (
                            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                        ) : (
                            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                        )}
                    </div>
                    <div>
                        <h2 id="cbt-submit-dialog-title" className="text-lg font-black text-slate-900 dark:text-white">
                            Exam Summary (TCS iON)
                        </h2>
                        <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                            Review your section-wise question counts before final submission.
                        </p>
                    </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-black">
                            <tr>
                                <th className="px-3 py-2">Section</th>
                                <th className="px-2 py-2 text-center">Qs</th>
                                <th className="px-2 py-2 text-center text-emerald-700 dark:text-emerald-400">Ans</th>
                                <th className="px-2 py-2 text-center text-rose-700 dark:text-rose-400">Unans</th>
                                <th className="px-2 py-2 text-center text-purple-700 dark:text-purple-400">Marked</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {sections.map((sec) => (
                                <tr key={sec.id}>
                                    <td className="px-3 py-2 font-bold text-slate-900 dark:text-slate-100">
                                        {sec.name}
                                    </td>
                                    <td className="px-2 py-2 text-center font-semibold">{sec.totalCount}</td>
                                    <td className="px-2 py-2 text-center font-black text-emerald-700 dark:text-emerald-400">
                                        {sec.answeredCount + sec.answeredAndMarkedCount}
                                    </td>
                                    <td className="px-2 py-2 text-center font-black text-rose-700 dark:text-rose-400">
                                        {sec.notAnsweredCount + sec.notVisitedCount}
                                    </td>
                                    <td
                                        className="px-2 py-2 text-center font-bold text-purple-700 dark:text-purple-400"
                                        title="Marked only (unanswered)"
                                    >
                                        {sec.markedCount}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {paletteCounts.answeredAndMarked > 0 && (
                    <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/50 rounded-xl px-3 py-2">
                        {paletteCounts.answeredAndMarked} Answered &amp; Marked{' '}
                        {paletteCounts.answeredAndMarked === 1 ? 'question is' : 'questions are'}{' '}
                        included under Ans and evaluated. Marked column shows unanswered marked items only.
                    </p>
                )}

                <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => setIsSubmitDialogOpen(false)}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-sm active:scale-95 touch-manipulation cursor-pointer"
                    >
                        No, Return to Exam
                    </button>
                    <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => onConfirmSubmit(false)}
                        data-testid="cbt-confirm-submit-btn"
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm active:scale-95 touch-manipulation cursor-pointer disabled:opacity-60"
                    >
                        {isSubmitting ? 'Submitting...' : 'Yes, Submit Exam'}
                    </button>
                </div>
            </NativeDialog>

            <QuestionReportDialog
                isOpen={isReportDialogOpen}
                onClose={() => setIsReportDialogOpen(false)}
                question={activeQuestion}
                questionNumber={currentIndex + 1}
                testId={test?.id ? String(test.id) : null}
                attemptId={attemptState?.attemptId ?? null}
                alreadyReported={isCurrentReported}
                onSubmitted={(res) => {
                    setReportedIds((prev) => ({ ...prev, [res.questionId]: true }));
                }}
            />
            <PinchZoomDiagramDialog
                imageUrl={zoomedDiagramUrl}
                onClose={() => setZoomedDiagramUrl(null)}
                title="Question Diagram"
            />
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
