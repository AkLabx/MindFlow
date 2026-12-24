import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    ArrowLeft,
    Calendar,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    Clock,
    Edit,
    Eraser,
    FileText,
    Flag,
    Info,
    Languages,
    LayoutGrid,
    Send,
    Strikethrough,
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
import { TestTitlePopover } from '@/features/quiz/components/TestTitlePopover';
import { ActiveQuestionSwipeStage } from '@/features/quiz/components/ActiveQuestionSwipeStage';
import { useActiveQuestionSwipe } from '@/features/quiz/hooks/useActiveQuestionSwipe';
import { useExamKeyboardShortcuts } from '@/features/quiz/hooks/useExamKeyboardShortcuts';
import { usePreloadQuestionDiagrams } from '@/features/quiz/hooks/usePreloadQuestionDiagrams';
import { QuestionReportDialog } from '../QuestionReportDialog';
import { triggerHaptic } from '@/lib/haptics';
import { useAuth } from '@/features/auth';
import { LazyAdminEditQuestionModal } from '@/features/admin/components/LazyAdminEditQuestionModal';
import type { PreparedMockPaletteStatus } from '../../api/mockTestsApi';
import {
    isLanguageTrackSubject,
    stripLanguageTrackStemPrefix,
} from '../../utils/testBlueprint';
import type { Question } from '@/types/models';
import { CbtPauseExitDialog } from './CbtPauseExitDialog';
import {
    getPaletteStatusBadgeLabel,
    isPenPaperExamContext,
    type ExamRunnerSkinProps,
} from './types';
import {
    InstantAnswerReveal,
    resolveInstantOptionVisualState,
} from './InstantAnswerReveal';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

const getPaletteButtonClasses = (
    status: PreparedMockPaletteStatus,
    isCurrent: boolean
): string => {
    const ring = isCurrent
        ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900'
        : '';

    switch (status) {
        case 'answered':
            return `bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-500 ${ring}`;
        case 'answered_and_marked':
            return `bg-indigo-600 text-white border-purple-400 ring-1 ring-purple-400 ${ring}`;
        case 'marked_for_review':
            return `bg-purple-600 text-white border-purple-600 hover:bg-purple-500 ${ring}`;
        case 'not_answered':
            return `bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700 hover:border-rose-400 ${ring}`;
        default:
            return `bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-400 ${ring}`;
    }
};

export const BpscDefaultExamShell: React.FC<ExamRunnerSkinProps> = ({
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
    paperLabelByQId,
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
    adminSortSlot,
    isAdminControlsEnabled,
    onQuestionUpdated,
    onEditModalOpenChange,
}) => {
    const { isAdmin } = useAuth();
    const canEditQuestion = Boolean(isAdmin && (isAdminControlsEnabled ?? true));
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
    const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});
    const [struckByQuestion, setStruckByQuestion] = useState<Record<string, string[]>>({});
    const [zoomedDiagramUrl, setZoomedDiagramUrl] = useState<string | null>(null);
    const [collapsedPassageKeys, setCollapsedPassageKeys] = useState<Record<string, boolean>>({});
    const [isSourceInfoOpen, setIsSourceInfoOpen] = useState(false);

    const sourcePopoverId = useId();
    const sourcePopoverRef = useRef<HTMLDivElement | null>(null);
    const sourceTriggerRef = useRef<HTMLButtonElement | null>(null);
    const supportsNativePopover =
        typeof HTMLElement !== 'undefined' &&
        typeof (HTMLElement.prototype as unknown as { showPopover?: () => void }).showPopover === 'function';

    const handleTogglePassageCollapse = (passageKey: string) => {
        triggerHaptic('selection');
        setCollapsedPassageKeys((prev) => ({
            ...prev,
            [passageKey]: !prev[passageKey],
        }));
    };

    // Auto-scroll question stage to top & dismiss stale zoom/info modals on question switch (#3)
    useEffect(() => {
        setZoomedDiagramUrl(null);
        setIsSourceInfoOpen(false);
        if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
            window.scrollTo({ top: 0, behavior: 'auto' });
        }
    }, [activeQuestion.id]);

    // Top-Layer native Popover lifecycle for Question Source & Info (`ⓘ`)
    useEffect(() => {
        if (!isSourceInfoOpen) return;

        if (supportsNativePopover && sourcePopoverRef.current) {
            const el = sourcePopoverRef.current as HTMLDivElement & {
                showPopover?: () => void;
                hidePopover?: () => void;
            };
            const handleToggle = (ev: Event) => {
                const nextState = (ev as unknown as { newState?: string }).newState;
                if (nextState === 'closed') setIsSourceInfoOpen(false);
            };
            el.addEventListener('toggle', handleToggle);
            try {
                el.showPopover?.();
            } catch {
                // Ignore if already open or unsupported
            }
            return () => {
                el.removeEventListener('toggle', handleToggle);
                try {
                    el.hidePopover?.();
                } catch {
                    // Ignore
                }
            };
        }

        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsSourceInfoOpen(false);
        };
        const handlePointerDown = (e: MouseEvent | TouchEvent) => {
            const target = e.target as Node | null;
            if (
                target &&
                !sourcePopoverRef.current?.contains(target) &&
                !sourceTriggerRef.current?.contains(target)
            ) {
                setIsSourceInfoOpen(false);
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('touchstart', handlePointerDown, { passive: true });
        return () => {
            document.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('touchstart', handlePointerDown);
        };
    }, [isSourceInfoOpen, supportsNativePopover]);

    const allowStrikeThrough = isPenPaperExamContext(test);
    const currentStruckOptions = struckByQuestion[activeQuestion.id] ?? [];
    const isCurrentReported = Boolean(reportedIds[activeQuestion.id]);
    const canSwipePrev = currentIndex > 0;
    const canSwipeNext = currentIndex < questions.length - 1;
    const prevQuestionItem = canSwipePrev ? questions[currentIndex - 1] : undefined;
    const nextQuestionItem = canSwipeNext ? questions[currentIndex + 1] : undefined;

    usePreloadQuestionDiagrams([nextQuestionItem, prevQuestionItem], {
        includeExplanation: Boolean(isInstantAnswerMode),
    });

    const handleToggleStrike = (optionValue: string) => {
        triggerHaptic('selection');
        setStruckByQuestion((prev) => {
            const existing = prev[activeQuestion.id] ?? [];
            const next = existing.includes(optionValue)
                ? existing.filter((o) => o !== optionValue)
                : [...existing, optionValue];
            return { ...prev, [activeQuestion.id]: next };
        });
    };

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
            if (candidate === undefined) return;
            if (currentStruckOptions.includes(candidate)) {
                handleToggleStrike(candidate);
            }
            onSelectOption(candidate);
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
    const hasStructuredSections = sections.length > 1;
    const activePaperLabel =
        paperLabelByQId?.[activeQuestion.id] ?? activeQuestion.paper_label ?? null;

    const filteredIndexSet = useMemo(
        () => new Set(filteredPaletteItems.map((item) => item.index)),
        [filteredPaletteItems]
    );
    const paletteItemByIndex = useMemo(
        () => new Map(filteredPaletteItems.map((item) => [item.index, item])),
        [filteredPaletteItems]
    );

    const renderPaletteBody = (headingId?: string) => (
        <div className="flex flex-col h-full">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                    <h2
                        id={headingId}
                        className="text-base font-black text-slate-900 dark:text-white tracking-tight"
                    >
                        Question Palette
                    </h2>
                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {totalAnsweredCount} of {questions.length} answered
                        {paletteCounts.answeredAndMarked > 0
                            ? ` (incl. ${paletteCounts.answeredAndMarked} marked)`
                            : ''}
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

            {/* 5-State Legend */}
            <div className="grid grid-cols-2 gap-2 py-3 text-[11px] font-bold">
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="w-3 h-3 rounded-sm bg-emerald-600 shrink-0" />
                    <span>Answered ({paletteCounts.answered})</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="w-3 h-3 rounded-sm bg-rose-200 dark:bg-rose-900 border border-rose-400 shrink-0" />
                    <span>Not Answered ({paletteCounts.notAnswered})</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="w-3 h-3 rounded-sm bg-purple-600 shrink-0" />
                    <span>Marked ({paletteCounts.markedForReview})</span>
                </div>
                <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                    <span className="relative w-3.5 h-3.5 rounded-sm bg-indigo-600 ring-1 ring-purple-400 shrink-0">
                        <span
                            aria-hidden="true"
                            className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 border border-white dark:border-slate-900"
                        />
                    </span>
                    <span>Ans &amp; Marked ({paletteCounts.answeredAndMarked})</span>
                </div>
                <div className="col-span-2 flex items-center gap-2 text-slate-500 dark:text-slate-400">
                    <span className="w-3 h-3 rounded-sm bg-slate-200 dark:bg-slate-700 shrink-0" />
                    <span>Not Visited ({paletteCounts.notVisited})</span>
                </div>
            </div>

            {/* Palette Filter Chips */}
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

            {/* Scrollable Question Grid */}
            <div className="flex-1 overflow-y-auto pr-1 py-1 space-y-4">
                {filteredPaletteItems.length === 0 ? (
                    <div className="text-center py-8 px-3 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-dashed border-slate-200 dark:border-slate-700">
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                            No questions match this filter.
                        </p>
                    </div>
                ) : hasStructuredSections ? (
                    sections.map((sec) => {
                        const secItems = sec.indices
                            .filter((idx) => filteredIndexSet.has(idx))
                            .map((idx) => paletteItemByIndex.get(idx)!)
                            .filter(Boolean);
                        if (secItems.length === 0) return null;
                        return (
                            <div key={sec.id} className="space-y-2">
                                <div className="flex items-center justify-between gap-2 px-1">
                                    <span className="text-[11px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 truncate">
                                        {sec.name}
                                    </span>
                                    <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                                        {sec.answeredCount + sec.answeredAndMarkedCount}/{sec.totalCount}
                                    </span>
                                </div>
                                <div className="grid grid-cols-5 gap-2">
                                    {secItems.map(({ question, index, status }) => {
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
                                                className={`relative min-h-[44px] min-w-[44px] scroll-mb-32 rounded-xl border text-xs font-black inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer ${getPaletteButtonClasses(
                                                    status,
                                                    isCurrent
                                                )}`}
                                            >
                                                {index + 1}
                                                {status === 'answered_and_marked' && (
                                                    <span
                                                        aria-hidden="true"
                                                        className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-400 border border-white dark:border-slate-900"
                                                    />
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })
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
                                    className={`relative min-h-[44px] min-w-[44px] scroll-mb-32 rounded-xl border text-xs font-black inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer ${getPaletteButtonClasses(
                                        status,
                                        isCurrent
                                    )}`}
                                >
                                    {index + 1}
                                    {status === 'answered_and_marked' && (
                                        <span
                                            aria-hidden="true"
                                            className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-400 border border-white dark:border-slate-900"
                                        />
                                    )}
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Sidebar Submit Action */}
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

    const renderBpscQuestionCard = (
        slideQuestion: Question,
        slideIndex: number,
        isActiveSlide: boolean
    ) => {
        const slideSelectedAnswer = isActiveSlide
            ? selectedAnswer
            : attemptState.answers[slideQuestion.id];
        const slideStruckOptions = struckByQuestion[slideQuestion.id] ?? [];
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
                                  : 'text-slate-800 dark:text-slate-100 leading-relaxed font-hindi border-l-4 border-indigo-200 dark:border-indigo-800 pl-4'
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
                        className="relative group w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 flex justify-center cursor-zoom-in active:scale-[0.99] transition-transform"
                    >
                        <img
                            src={slideQuestion.question_image_url}
                            alt={`Diagram for Question ${slideIndex + 1}`}
                            loading="lazy"
                            className="max-h-72 w-auto mx-auto rounded-xl object-contain"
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
                className="space-y-3"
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

                    const isStruck =
                        allowStrikeThrough &&
                        !visual.isChecked &&
                        !isSelected &&
                        slideStruckOptions.includes(option);

                    const optionCardClass = visual.isChecked
                        ? visual.isCorrectOption
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-600 ring-1 ring-emerald-500 text-emerald-950 dark:text-emerald-100 cursor-default'
                            : visual.isSelectedWrong
                              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-600 ring-1 ring-rose-500 text-rose-950 dark:text-rose-100 cursor-default'
                              : 'bg-slate-50/40 dark:bg-slate-800/20 border-slate-200 dark:border-slate-700/70 text-slate-600 dark:text-slate-400 opacity-75 cursor-default'
                        : isSelected
                          ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 ring-1 ring-indigo-600 text-indigo-950 dark:text-indigo-100 cursor-pointer'
                          : isStruck
                            ? 'bg-slate-50/50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 opacity-55 line-through cursor-pointer'
                            : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/80 hover:border-indigo-400 text-slate-800 dark:text-slate-100 cursor-pointer';

                    const badgeClass = visual.isChecked
                        ? visual.isCorrectOption
                            ? 'bg-emerald-600 text-white'
                            : visual.isSelectedWrong
                              ? 'bg-rose-600 text-white'
                              : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400'
                        : isSelected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300';

                    return (
                        <div
                            key={`${slideQuestion.id}-opt-${idx}`}
                            className="flex items-stretch gap-1.5"
                        >
                            <button
                                type="button"
                                tabIndex={isActiveSlide ? 0 : -1}
                                role="radio"
                                aria-checked={isSelected}
                                disabled={visual.isChecked}
                                onClick={() => {
                                    if (isActiveSlide && !visual.isChecked) {
                                        if (currentStruckOptions.includes(option)) {
                                            handleToggleStrike(option);
                                        }
                                        onSelectOption(option);
                                    }
                                }}
                                className={`flex-1 min-w-0 min-h-[56px] scroll-mb-32 text-left p-3.5 sm:p-4 rounded-2xl border-2 flex items-start gap-3.5 transition-all active:scale-[0.99] touch-manipulation ${optionCardClass}`}
                            >
                                <span
                                    aria-hidden="true"
                                    className={`mt-0.5 w-7 h-7 rounded-lg text-xs font-black inline-flex items-center justify-center shrink-0 transition-colors ${badgeClass}`}
                                >
                                    {letter}
                                </span>

                                <div className="flex-1 min-w-0 space-y-1">
                                    {showEnglishOption && (
                                        <div className="leading-snug font-medium">
                                            <MarkdownRenderer
                                                content={formatOptionText(option)}
                                                className="!text-current"
                                            />
                                        </div>
                                    )}
                                    {showHindiOption && optionHi && (
                                        <div className="font-hindi text-[0.95em] opacity-85 leading-snug">
                                            <MarkdownRenderer
                                                content={formatOptionText(optionHi)}
                                                className="!text-current"
                                            />
                                        </div>
                                    )}
                                </div>
                            </button>

                            {allowStrikeThrough && !visual.isChecked && (
                                <button
                                    type="button"
                                    tabIndex={isActiveSlide ? 0 : -1}
                                    onClick={() => isActiveSlide && handleToggleStrike(option)}
                                    aria-pressed={isStruck}
                                    aria-label={
                                        isStruck
                                            ? `Restore option ${letter}`
                                            : `Strike through option ${letter}`
                                    }
                                    title={isStruck ? 'Restore option' : 'Strike through option'}
                                    data-testid={
                                        isActiveSlide ? `option-strikethrough-btn-${idx}` : undefined
                                    }
                                    className={`min-w-[44px] min-h-[44px] px-2 rounded-2xl border-2 inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 ${
                                        isStruck
                                            ? 'bg-slate-200 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 hover:border-slate-400 hover:text-slate-700'
                                    }`}
                                >
                                    <Strikethrough className="w-4 h-4" aria-hidden="true" />
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>
        );

        return (
            <article
                className="bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-6 shadow-sm space-y-4 sm:space-y-6"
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
                                ? 'lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start space-y-3 lg:space-y-0'
                                : 'space-y-3.5 sm:space-y-5'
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
                                themeTone="indigo"
                            />
                        </div>
                        <div
                            className={
                                !isPassageCollapsed
                                    ? 'lg:col-span-6 min-w-0 space-y-4 sm:space-y-5 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-5'
                                    : 'min-w-0 space-y-4 sm:space-y-5'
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
        <div className="min-h-[100dvh] w-full flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-x-clip">
            {/* Sticky Immersive CBT Header */}
            <header className="sticky top-0 z-30 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 pt-[env(safe-area-inset-top,0px)]">
                <div className="max-w-7xl mx-auto px-2.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-3">
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setIsExitDialogOpen(true);
                            }}
                            aria-label="Pause and exit mock test"
                            data-testid="cbt-pause-exit-btn"
                            className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                        >
                            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="hidden sm:inline">Pause</span>
                        </button>

                        <div className="min-w-0 flex-1">
                            <TestTitlePopover
                                title={String(test.name ?? 'Mock Test')}
                                subtitle={`${totalAnsweredCount}/${questions.length} Answered${studentId ? ` • ${studentId}` : ''}`}
                                variant="light"
                                titleClassName="text-xs sm:text-base font-black text-slate-900 dark:text-white"
                            />
                            {studentId && (
                                <p
                                    data-privacy-exclude="true"
                                    className="hidden sm:block text-[11px] font-bold text-slate-500 dark:text-slate-400 truncate -mt-1.5"
                                >
                                    {studentId}
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                        <div
                            role="timer"
                            aria-label="Time remaining"
                            data-testid="cbt-countdown-timer"
                            className={`min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-xl border font-mono font-black text-xs sm:text-sm inline-flex items-center gap-1.5 ${
                                isUrgentTime
                                    ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-600 dark:text-rose-300 animate-pulse'
                                    : 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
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
                            className="lg:hidden min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <LayoutGrid className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="sr-only sm:not-sr-only">Palette</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setIsSubmitDialogOpen(true)}
                            disabled={isSubmitting}
                            data-testid="open-submit-dialog-btn"
                            className="min-h-[44px] min-w-[44px] px-3 sm:px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm disabled:opacity-60"
                        >
                            <Send className="w-4 h-4 shrink-0 hidden sm:inline" aria-hidden="true" />
                            <span>Submit</span>
                        </button>
                    </div>
                </div>

                {/* Sticky Part Tabs Bar (BPSC TRE / Multi-Part Exam Papers) */}
                {hasStructuredSections && (
                    <nav
                        aria-label="Exam Paper Sections"
                        data-testid="bpsc-part-tabs-rail"
                        data-h-rail="true"
                        className="w-full border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/70 overflow-x-auto hide-scrollbar"
                    >
                        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-1.5 flex items-center gap-1.5 whitespace-nowrap">
                            {sections.map((sec) => {
                                const isActiveTab = activeSection?.id === sec.id;
                                const answeredInSec = sec.answeredCount + sec.answeredAndMarkedCount;
                                return (
                                    <button
                                        key={sec.id}
                                        type="button"
                                        data-testid={`bpsc-part-tab-${sec.id}`}
                                        aria-current={isActiveTab ? 'true' : undefined}
                                        onClick={() => {
                                            triggerHaptic('light');
                                            onJumpToIndex(sec.startIndex);
                                        }}
                                        className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 border ${
                                            isActiveTab
                                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                        }`}
                                    >
                                        <span>{sec.shortName || sec.name}</span>
                                        <span
                                            className={`px-1.5 py-0.5 rounded-full text-[10px] tabular-nums ${
                                                isActiveTab
                                                    ? 'bg-white/20 text-white'
                                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                                            }`}
                                        >
                                            {answeredInSec}/{sec.totalCount}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>
                    </nav>
                )}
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

            {/* Split Workspace: Question Stage + Desktop Sidebar */}
            <div className="flex-1 flex w-full max-w-7xl mx-auto">
                <main
                    {...touchHandlers}
                    className="flex-1 min-w-0 px-3 sm:px-6 lg:px-8 pt-2 sm:pt-5 pb-32 scroll-mb-32 touch-pan-y"
                >
                    {/* Compact Question Toolbar (zero overlap at 390px) */}
                    <div
                        role="toolbar"
                        aria-label="Question controls and metadata"
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-2 mb-2.5 sm:mb-4 pb-2 sm:pb-3 border-b border-slate-200 dark:border-slate-800"
                    >
                        <div className="flex flex-nowrap items-center gap-1 sm:gap-2 min-w-0 flex-1">
                            <span className="inline-flex items-center px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] sm:text-xs font-black whitespace-nowrap shrink-0">
                                <span aria-hidden="true" className="sm:hidden">
                                    Q{currentIndex + 1}/{questions.length}
                                </span>
                                <span className="sr-only sm:not-sr-only">
                                    Question {currentIndex + 1} of {questions.length}
                                    {activePaperLabel && activePaperLabel !== `Q.${currentIndex + 1}`
                                        ? ` (${activePaperLabel})`
                                        : ''}
                                </span>
                            </span>
                            {activeSection && hasStructuredSections && (
                                <span
                                    data-testid="cbt-active-section-pill"
                                    className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 ${
                                        activeSection.role === 'qualifying'
                                            ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                            : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                    }`}
                                >
                                    {activeSection.shortName || activeSection.name}
                                    {activeSection.role === 'qualifying' ? ' · Qualifying' : ''}
                                </span>
                            )}
                            {activeQuestion.subject && (
                                <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold whitespace-nowrap shrink-0">
                                    {activeQuestion.subject}
                                </span>
                            )}
                            <span className="inline-flex items-center px-1.5 sm:px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-[11px] font-bold whitespace-nowrap shrink-0">
                                +{marksPerQuestion}/{negativeMarks > 0 ? `-${negativeMarks}` : '0'}
                            </span>
                            <span
                                className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 ${
                                    activePaletteStatus === 'answered'
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                        : activePaletteStatus === 'answered_and_marked'
                                          ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                                          : activePaletteStatus === 'marked_for_review'
                                            ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300'
                                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                            >
                                {getPaletteStatusBadgeLabel(activePaletteStatus)}
                            </span>

                            {(activeQuestion.examName ||
                                activeQuestion.examYear ||
                                activeQuestion.examDateShift ||
                                activeQuestion.subject) && (
                                <div className="relative flex items-center shrink-0">
                                    <button
                                        ref={sourceTriggerRef}
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            triggerHaptic('selection');
                                            setIsSourceInfoOpen((prev) => !prev);
                                        }}
                                        aria-haspopup="dialog"
                                        aria-expanded={isSourceInfoOpen}
                                        aria-controls={isSourceInfoOpen ? sourcePopoverId : undefined}
                                        aria-label="View question source and details"
                                        title="View question source & details"
                                        data-testid="cbt-question-source-info-btn"
                                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/40 active:scale-95 transition-all touch-manipulation cursor-pointer shrink-0"
                                    >
                                        <Info className="w-4 h-4" aria-hidden="true" />
                                    </button>

                                    {isSourceInfoOpen && (
                                        <div
                                            ref={sourcePopoverRef}
                                            id={sourcePopoverId}
                                            {...(supportsNativePopover ? { popover: 'auto' as any } : {})}
                                            role="dialog"
                                            aria-label="Question source details"
                                            data-testid="cbt-question-source-info-panel"
                                            className={
                                                supportsNativePopover
                                                    ? 'w-[min(calc(100vw-2rem),22rem)] m-auto rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shadow-2xl p-4 backdrop:bg-black/20'
                                                    : 'fixed top-20 left-4 right-4 mx-auto w-[min(calc(100vw-2rem),22rem)] z-[70] rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shadow-2xl p-4'
                                            }
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="space-y-2 min-w-0">
                                                    <p className="text-[11px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                                                        Question Source &amp; Status
                                                    </p>
                                                    {(activeQuestion.examName || activeQuestion.examYear) && (
                                                        <div className="flex items-start gap-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                                            <FileText className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" aria-hidden="true" />
                                                            <span className="break-words">
                                                                {activeQuestion.examName || 'Mock Bank'}
                                                                {activeQuestion.examYear ? ` • ${activeQuestion.examYear}` : ''}
                                                            </span>
                                                        </div>
                                                    )}
                                                    {activeQuestion.examDateShift && (
                                                        <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                                                            <Calendar className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                                                            <span className="break-words">{activeQuestion.examDateShift}</span>
                                                        </div>
                                                    )}
                                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                        {[
                                                            activeQuestion.subject,
                                                            getPaletteStatusBadgeLabel(activePaletteStatus),
                                                        ]
                                                            .filter(Boolean)
                                                            .join(' • ')}
                                                    </p>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setIsSourceInfoOpen(false)}
                                                    aria-label="Close source details"
                                                    className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                                >
                                                    <X className="w-4 h-4" aria-hidden="true" />
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                            {adminSortSlot}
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
                                    className="min-h-[44px] min-w-[44px] px-2 sm:px-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 shadow-xs transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                >
                                    <Edit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                    <span className="hidden sm:inline">Edit</span>
                                </button>
                            )}
                            {hasHindiContent && (
                                <button
                                    type="button"
                                    onClick={onCycleLanguage}
                                    aria-label={`Switch display language (current: ${languageMode})`}
                                    className="min-h-[44px] min-w-[44px] px-2 sm:px-3 py-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 hover:border-indigo-400 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 whitespace-nowrap"
                                >
                                    <Languages className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                                    <span>
                                        {languageMode === 'bilingual'
                                            ? 'EN+हिं'
                                            : languageMode === 'en'
                                              ? 'EN'
                                              : 'हिं'}
                                    </span>
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setZoomScale((z) => Math.max(0.9, Number((z - 0.1).toFixed(2))))}
                                aria-label="Decrease question text size"
                                className="min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center hover:border-indigo-400 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                            >
                                <ZoomOut className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                                type="button"
                                onClick={() => setZoomScale((z) => Math.min(1.3, Number((z + 0.1).toFixed(2))))}
                                aria-label="Increase question text size"
                                className="min-h-[44px] min-w-[44px] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center hover:border-indigo-400 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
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
                                className={`relative min-h-[44px] min-w-[44px] rounded-xl border inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 ${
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

                    {/* Question Card (1:1 Horizontal Swipe Stage) */}
                    <ActiveQuestionSwipeStage
                        viewportRef={viewportRef}
                        trackRef={trackRef}
                        activePanelRef={activePanelRef}
                        activeKey={activeQuestion.id}
                        prevKey={prevQuestionItem?.id ?? null}
                        nextKey={nextQuestionItem?.id ?? null}
                        testId="bpsc-swipe-stage"
                        renderPrev={
                            prevQuestionItem
                                ? () => renderBpscQuestionCard(prevQuestionItem, currentIndex - 1, false)
                                : undefined
                        }
                        renderActive={() => renderBpscQuestionCard(activeQuestion, currentIndex, true)}
                        renderNext={
                            nextQuestionItem
                                ? () => renderBpscQuestionCard(nextQuestionItem, currentIndex + 1, false)
                                : undefined
                        }
                    />
                </main>

                {/* Persistent Desktop Question Palette Sidebar */}
                <aside
                    aria-label="Question Palette"
                    className="hidden lg:flex lg:flex-col lg:w-80 lg:shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 pb-28 sticky top-24 h-[calc(100dvh-6rem)]"
                >
                    {renderPaletteBody()}
                </aside>
            </div>

            {/* Viewport-Fixed Bottom CBT Action Bar */}
            <footer className="fixed bottom-0 left-0 right-0 z-30 w-full bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-3 px-3 sm:px-6 shadow-[0_-4px_20px_-6px_rgba(15,23,42,0.12)]">
                <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onPrevious}
                            disabled={currentIndex === 0}
                            aria-label="Previous question"
                            title="Previous question (P / ←)"
                            className="min-h-[44px] min-w-[44px] px-3 sm:px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 hover:border-indigo-400 transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            <ChevronLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Prev</span>
                        </button>

                        <button
                            type="button"
                            aria-pressed={isCurrentMarked}
                            onClick={onToggleMarkForReview}
                            aria-label={isCurrentMarked ? 'Unmark review' : 'Mark for Review'}
                            title={isCurrentMarked ? 'Unmark review (M)' : 'Mark for Review (M)'}
                            data-testid="cbt-mark-review-btn"
                            className={`min-h-[44px] min-w-[44px] px-3 sm:px-4 py-2 rounded-xl border font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                isCurrentMarked
                                    ? 'bg-purple-600 border-purple-600 text-white shadow-sm'
                                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-purple-400'
                            }`}
                        >
                            <Flag className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="hidden xs:inline sm:inline">
                                {isCurrentMarked ? 'Marked' : 'Mark'}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={onClearResponse}
                            disabled={!selectedAnswer || Boolean(isInstantAnswerMode)}
                            aria-label="Clear selected response"
                            data-testid="cbt-clear-response-btn"
                            className="min-h-[44px] min-w-[44px] px-3 sm:px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 hover:border-rose-400 transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            <Eraser className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Clear</span>
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={onSaveAndNext}
                        title={isLastQuestion ? 'Review & Submit (N / →)' : 'Save & Next (N / →)'}
                        data-testid="cbt-save-next-btn"
                        className="min-h-[44px] min-w-[44px] px-4 sm:px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm shrink-0"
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

            {/* Mobile Slide-Over Question Palette Drawer (Top-Layer NativeDialog) */}
            <NativeDialog
                isOpen={isPaletteDrawerOpen}
                onClose={() => setIsPaletteDrawerOpen(false)}
                variant="drawer-right"
                ariaLabelledBy="mobile-palette-drawer-title"
                dataTestId="cbt-palette-drawer"
                panelClassName="h-full w-full bg-white dark:bg-slate-900 p-5 flex flex-col"
            >
                {renderPaletteBody('mobile-palette-drawer-title')}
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
                            {paletteCounts.answered}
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
                            {paletteCounts.markedForReview}
                        </dd>
                        <dt className="text-[11px] font-bold uppercase text-purple-700/80 dark:text-purple-400">
                            Marked Only
                        </dt>
                    </div>
                    <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/50 p-3">
                        <dd className="text-lg font-black text-indigo-700 dark:text-indigo-300">
                            {paletteCounts.answeredAndMarked}
                        </dd>
                        <dt className="text-[11px] font-bold uppercase text-indigo-700/80 dark:text-indigo-400">
                            Ans &amp; Marked
                        </dt>
                    </div>
                    <div className="col-span-2 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-2.5 flex items-center justify-center gap-2">
                        <dd className="text-base font-black text-slate-800 dark:text-slate-100 tabular-nums">
                            {paletteCounts.notVisited}
                        </dd>
                        <dt className="text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                            Not Visited
                        </dt>
                    </div>
                </dl>
                {paletteCounts.answeredAndMarked > 0 && (
                    <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/50 rounded-xl px-3 py-2">
                        {paletteCounts.answeredAndMarked} Answered &amp; Marked{' '}
                        {paletteCounts.answeredAndMarked === 1 ? 'question counts' : 'questions count'}{' '}
                        toward your final score ({totalAnsweredCount}/{questions.length} total answered).
                    </p>
                )}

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
