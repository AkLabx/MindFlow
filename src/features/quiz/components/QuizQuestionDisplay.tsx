import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { MarkdownRenderer } from '../../../components/ui/MarkdownRenderer';
import { copyTextToClipboard } from '@/utils/clipboard';
import { formatQuestionText } from '../utils/questionFormatter';
import { resolveQuestionLanguagePresentation } from '../utils/questionLanguagePolicy';
import {
    PASSAGE_STEM_MARKDOWN_CLASS,
    PassageReaderPanel,
    PassageStemDivider,
} from './PassageReaderPanel';
import { Question } from '../types';
import { QuizOption } from './QuizOption';
import { getSubjectAccent } from '../constants/subjectAccents';
import { getBiText, getBiTextParts, resolveQuestionOptionKeyV4 } from '../utils/quizV4Adapter';
import { resolveInlineWhyCorrect } from '../utils/optionRationalePolicy';
import type { OptionIdV4 } from '@/types/quizV4';
import { AiExplanationButton } from './AiExplanationButton';
import {
    Clock,
    Hash,
    Calendar,
    FileText,
    Volume2,
    Square,
    Copy,
    Check,
    Download,
    Edit,
    AlertTriangle,
    Bookmark,
    Info,
    MoreHorizontal,
    X,
} from 'lucide-react';
import { useTextToSpeech } from '../hooks/useTextToSpeech';
import { useNotification } from '../../../hooks/useNotification';
import { useAuth } from '../../../features/auth/context/AuthContext';
import { LazyAdminEditQuestionModal } from '../../../features/admin/components/LazyAdminEditQuestionModal';
import { AdminQuestionImage } from './AdminQuestionImage';
import { QuestionReportDialog } from '@/features/mock-tests/components/QuestionReportDialog';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { PinchZoomDiagramDialog } from '@/components/ui/PinchZoomDiagramDialog';
import { triggerHaptic } from '@/lib/haptics';

/**
 * The core component for displaying a single quiz question.
 *
 * Includes:
 * - Compact single-row header: Q# badge on left + Exam Info popover (`ⓘ`),
 *   and right-aligned Copy / Download (with confirm modal) / Ask AI / Native TTS Speaker / Bookmark / Report (`!`).
 * - Admin-only internal v1_id badge & Edit shortcut.
 * - Full-width bilingual question stem without side TTS icon crowding.
 * - Memoized answer options grid (with optional BPSC/UPPSC strike-through elimination).
 */
export const QuizQuestionDisplay = React.memo(function QuizQuestionDisplay({
    question,
    selectedAnswer,
    hiddenOptions = [],
    onAnswerSelect,
    zoomLevel,
    isMockMode = false,
    userTime,
    showAdminControls = true,
    languageMode = 'bilingual',
    questionNumber = 1,
    testId = null,
    attemptId = null,
    allowStrikeThrough = false,
    isBookmarked = false,
    onToggleBookmark,
    isActiveSlide = true,
    paperLabel,
    sectionTitle,
    collapsedPassageKeys,
    onTogglePassageCollapse,
    onQuestionUpdated,
    onEditModalOpenChange,
    hideAiButton = false,
}: {
    question: Question;
    selectedAnswer?: string;
    hiddenOptions?: string[];
    onAnswerSelect: (answer: string) => void;
    zoomLevel: number;
    isMockMode?: boolean;
    userTime?: number;
    showAdminControls?: boolean;
    languageMode?: 'bilingual' | 'en' | 'hi';
    questionNumber?: number;
    testId?: string | null;
    attemptId?: string | null;
    allowStrikeThrough?: boolean;
    isBookmarked?: boolean;
    onToggleBookmark?: () => void;
    isActiveSlide?: boolean;
    paperLabel?: string | null;
    sectionTitle?: string | null;
    collapsedPassageKeys?: Record<string, boolean>;
    onTogglePassageCollapse?: (passageKey: string) => void;
    onQuestionUpdated?: (updatedQuestion: Question) => void;
    onEditModalOpenChange?: (isOpen: boolean) => void;
    /** Hide redundant top AI button when parent mounts inline SolutionAskAiCard (UX-15). */
    hideAiButton?: boolean;
}) {
    const isAnswered = !!selectedAnswer;
    const { speak, stop, isPlaying, isLoading, error } = useTextToSpeech();
    const { showToast } = useNotification();
    const [isCopied, setIsCopied] = useState(false);
    const { isAdmin } = useAuth();
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
    const [isDownloadConfirmOpen, setIsDownloadConfirmOpen] = useState(false);
    const [isDownloading, setIsDownloading] = useState(false);
    const [isMetaInfoOpen, setIsMetaInfoOpen] = useState(false);
    const [isMobileUtilsOpen, setIsMobileUtilsOpen] = useState(false);
    const [zoomedDiagramUrl, setZoomedDiagramUrl] = useState<string | null>(null);
    const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});
    const [struckByQuestion, setStruckByQuestion] = useState<Record<string, string[]>>({});
    const [localCollapsedPassageKeys, setLocalCollapsedPassageKeys] = useState<
        Record<string, boolean>
    >({});

    const effectiveCollapsedPassageKeys = collapsedPassageKeys ?? localCollapsedPassageKeys;
    const handleTogglePassage = React.useCallback(
        (passageKey: string) => {
            if (onTogglePassageCollapse) {
                onTogglePassageCollapse(passageKey);
                return;
            }
            triggerHaptic('selection');
            setLocalCollapsedPassageKeys((prev) => ({
                ...prev,
                [passageKey]: !prev[passageKey],
            }));
        },
        [onTogglePassageCollapse]
    );

    const metaPopoverId = useId();
    const mobileUtilsMenuRef = useRef<HTMLDivElement | null>(null);
    const downloadTitleId = useId();
    const metaPopoverRef = useRef<HTMLDivElement | null>(null);
    const metaTriggerRef = useRef<HTMLButtonElement | null>(null);
    const supportsNativePopover =
        typeof HTMLElement !== 'undefined' &&
        typeof (HTMLElement.prototype as unknown as { showPopover?: () => void }).showPopover === 'function';

    const currentStruckOptions = struckByQuestion[question.id] ?? [];
    const isCurrentReported = Boolean(reportedIds[question.id]);

    // Close info popover, utility menu & diagram preview on question switch
    useEffect(() => {
        setIsMetaInfoOpen(false);
        setIsMobileUtilsOpen(false);
        setIsDownloadConfirmOpen(false);
        setZoomedDiagramUrl(null);
    }, [question.id]);

    useEffect(() => {
        if (!isMobileUtilsOpen) return;
        const onPointerDown = (e: MouseEvent | TouchEvent) => {
            if (
                mobileUtilsMenuRef.current &&
                !mobileUtilsMenuRef.current.contains(e.target as Node)
            ) {
                setIsMobileUtilsOpen(false);
            }
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsMobileUtilsOpen(false);
        };
        document.addEventListener('mousedown', onPointerDown);
        document.addEventListener('touchstart', onPointerDown, { passive: true });
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
            document.removeEventListener('touchstart', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [isMobileUtilsOpen]);

    // Top-Layer native Popover lifecycle for Question Exam Info
    useEffect(() => {
        if (!isMetaInfoOpen) return;

        if (supportsNativePopover && metaPopoverRef.current) {
            const el = metaPopoverRef.current as HTMLDivElement & {
                showPopover?: () => void;
                hidePopover?: () => void;
            };
            const handleToggle = (ev: Event) => {
                const nextState = (ev as unknown as { newState?: string }).newState;
                if (nextState === 'closed') setIsMetaInfoOpen(false);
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
            if (e.key === 'Escape') setIsMetaInfoOpen(false);
        };
        const handlePointerDown = (e: MouseEvent | TouchEvent) => {
            const target = e.target as Node | null;
            if (
                target &&
                !metaPopoverRef.current?.contains(target) &&
                !metaTriggerRef.current?.contains(target)
            ) {
                setIsMetaInfoOpen(false);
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
    }, [isMetaInfoOpen, supportsNativePopover]);

    const handleToggleStrike = React.useCallback(
        (optionValue: string) => {
            triggerHaptic('selection');
            setStruckByQuestion((prev) => {
                const existing = prev[question.id] ?? [];
                const next = existing.includes(optionValue)
                    ? existing.filter((o) => o !== optionValue)
                    : [...existing, optionValue];
                return { ...prev, [question.id]: next };
            });
        },
        [question.id]
    );

    const handleSelectOptionClean = React.useCallback(
        (optionValue: string) => {
            // If user selects an option they had previously struck out, un-strike it cleanly
            setStruckByQuestion((prev) => {
                const existing = prev[question.id];
                if (!existing || !existing.includes(optionValue)) return prev;
                return {
                    ...prev,
                    [question.id]: existing.filter((o) => o !== optionValue),
                };
            });
            onAnswerSelect(optionValue);
        },
        [onAnswerSelect, question.id]
    );

    const stripHtmlRegex = React.useCallback((html?: string) => {
        if (!html) return '';
        return html.replace(/<[^>]*>?/gm, '');
    }, []);

    const langView = useMemo(
        () => resolveQuestionLanguagePresentation(question, languageMode),
        [question, languageMode]
    );

    // Privacy-safe copy: contains only question & options (never student email/ID)
    const formatCopyText = React.useCallback(
        (questionToCopy: Question) => {
            const copyLang = resolveQuestionLanguagePresentation(questionToCopy, 'bilingual');
            let text = `${stripHtmlRegex(questionToCopy.question)}\n`;
            if (!copyLang.isEnglishLocked && questionToCopy.question_hi) {
                text += `${stripHtmlRegex(questionToCopy.question_hi)}\n`;
            }

            text += '\n';

            questionToCopy.options.forEach((opt, idx) => {
                text += `${idx + 1}. ${stripHtmlRegex(opt)}\n`;
                const optHi = questionToCopy.options_hi?.[idx];
                if (
                    !copyLang.isEnglishLocked &&
                    optHi &&
                    optHi.trim().toLowerCase() !== String(opt ?? '').trim().toLowerCase()
                ) {
                    text += `   ${stripHtmlRegex(optHi)}\n`;
                }
            });

            return text.trim();
        },
        [stripHtmlRegex]
    );

    const executeDownload = React.useCallback(async () => {
        setIsDownloading(true);
        setIsDownloadConfirmOpen(false);
        try {
            // Allow dialog to dismiss cleanly before html2canvas captures the question card
            await new Promise((resolve) => setTimeout(resolve, 80));

            const container = document.getElementById('quiz-card-container');
            if (!container) {
                showToast({
                    variant: 'error',
                    message: 'Could not find element to capture',
                    duration: 2000,
                });
                return;
            }

            const originalMaxHeight = container.style.maxHeight;
            const originalOverflow = container.style.overflow;

            container.style.maxHeight = 'none';
            container.style.overflow = 'visible';

            await new Promise((resolve) => setTimeout(resolve, 50));

            const { default: html2canvas } = await import('html2canvas');
            const canvas = await html2canvas(container, {
                useCORS: true,
                scale: 2,
                backgroundColor: document.documentElement.classList.contains('dark')
                    ? '#1e293b'
                    : '#ffffff',
                windowWidth: container.scrollWidth,
                windowHeight: container.scrollHeight,
                ignoreElements: (el) => el.getAttribute?.('data-privacy-exclude') === 'true',
            });

            container.style.maxHeight = originalMaxHeight;
            container.style.overflow = originalOverflow;

            const image = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            link.href = image;
            link.download = `MindFlow-Question-${questionNumber}.png`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            showToast({
                variant: 'success',
                message: 'Question screenshot downloaded successfully',
                duration: 2200,
            });
        } catch {
            showToast({ variant: 'error', message: 'Failed to download image', duration: 2000 });
        } finally {
            setIsDownloading(false);
        }
    }, [questionNumber, showToast]);

    const handleCopy = React.useCallback(async () => {
        const textToCopy = formatCopyText(question);
        const copied = await copyTextToClipboard(textToCopy);
        if (copied) {
            setIsCopied(true);
            showToast({
                variant: 'success',
                message: 'Copied question and options successfully',
                duration: 1800,
            });
            setTimeout(() => {
                setIsCopied(false);
            }, 2000);
        } else {
            showToast({
                variant: 'error',
                message: 'Failed to copy',
                duration: 2000,
            });
        }
    }, [question, formatCopyText, showToast]);

    const handleSpeakQuestion = React.useCallback(() => {
        triggerHaptic('selection');
        if (isPlaying) {
            stop();
            return;
        }
        // Always matches SSOT language policy (English-subject questions read aloud in English)
        void speak(langView.ttsText, { lang: langView.ttsLang });
    }, [isPlaying, langView.ttsLang, langView.ttsText, speak, stop]);

    // Stop any playing audio when the question changes to prevent bleed-over
    useEffect(() => {
        stop();
    }, [question.id, stop]);

    // Show toast on TTS error
    useEffect(() => {
        if (error) {
            showToast({ variant: 'error', message: error, duration: 3000 });
        }
    }, [error, showToast]);

    const {
        showEnglishStem: showEnglishBlock,
        showHindiStem: showHindiBlock,
        activePassage,
        englishStemText,
        hindiStemText,
        isEnglishLocked,
        isHindiTrackLocked,
        englishExplanationCueLabel,
        englishMockBadgeLabel,
    } = langView;
    const isPassageCollapsed = activePassage
        ? Boolean(effectiveCollapsedPassageKeys[activePassage.passageKey])
        : false;
    const examName = question.examName || question.sourceInfo?.examName || '';
    const examYear = question.examYear || question.sourceInfo?.examYear || '';
    const examDateShift = question.examDateShift || question.sourceInfo?.examDateShift || '';
    const hasExamMeta = Boolean(examName || examYear || examDateShift);
    const speakerAriaLabel =
        langView.ttsLang === 'hi-IN'
            ? 'Read question aloud in Hindi'
            : 'Read question aloud in English';

    const renderSpeakerButton = (ariaLabel: string) => (
        <button
            type="button"
            tabIndex={isActiveSlide ? 0 : -1}
            onClick={handleSpeakQuestion}
            disabled={isLoading}
            data-testid={isActiveSlide ? 'quiz-tts-btn' : undefined}
            aria-label={isPlaying ? 'Stop reading question' : ariaLabel}
            className={`min-w-[44px] min-h-[44px] -mx-1 flex items-center justify-center rounded-xl transition-all cursor-pointer touch-manipulation shrink-0 ${
                isPlaying
                    ? 'text-red-600 dark:text-red-400 bg-red-100 dark:bg-red-950/50'
                    : 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
            } active:scale-95`}
            title={isPlaying ? 'Stop reading' : ariaLabel}
        >
            {isLoading ? (
                <svg
                    className="animate-spin w-4 h-4 text-current"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                >
                    <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                    />
                    <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                </svg>
            ) : isPlaying ? (
                <Square className="w-4 h-4 fill-current" aria-hidden="true" />
            ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
            )}
        </button>
    );

    const showPostAnswerTools = isAnswered && !isMockMode;
    const optionKey = useMemo(() => resolveQuestionOptionKeyV4(question), [question]);
    const subjectMeta = useMemo(
        () => getSubjectAccent(question.subject ?? question.classification?.subject),
        [question.subject, question.classification?.subject]
    );
    const effectiveLangMode = question.render_meta?.lang_mode ?? subjectMeta.defaultLangMode;
    const rationaleUiLang = isHindiTrackLocked ? 'hi' : languageMode;
    const firstCorrectOptionId =
        !isMockMode && isAnswered && !optionKey.isDeleted
            ? (optionKey.correctIds[0] as OptionIdV4 | undefined) ?? null
            : null;
    const inlineWhyCorrect = useMemo(
        () =>
            !isMockMode && isAnswered && !optionKey.isDeleted
                ? resolveInlineWhyCorrect(
                      question,
                      firstCorrectOptionId,
                      rationaleUiLang,
                      effectiveLangMode
                  )
                : { value: null, sourcedFromV4Hook: false, sourcedFromV3Summary: false },
        [
            effectiveLangMode,
            firstCorrectOptionId,
            isAnswered,
            isMockMode,
            optionKey.isDeleted,
            question,
            rationaleUiLang,
        ]
    );
    const stemBlocks = Array.isArray(question.stem_blocks) ? question.stem_blocks : [];

    const questionStemBlock = (
        <div className="space-y-3.5">
            {showEnglishBlock && (
                <div className="flex justify-between items-start gap-2.5">
                    <div
                        data-testid={
                            activePassage && isActiveSlide ? 'passage-question-stem' : undefined
                        }
                        className={
                            activePassage
                                ? 'flex-1 selectable-text relative z-10 min-w-0 font-poppins text-slate-950 dark:text-white font-bold'
                                : 'text-gray-900 dark:text-white leading-relaxed font-poppins flex-1 selectable-text relative z-10 min-w-0'
                        }
                    >
                        <MarkdownRenderer
                            content={formatQuestionText(englishStemText)}
                            className={activePassage ? PASSAGE_STEM_MARKDOWN_CLASS : undefined}
                        />
                    </div>

                    {userTime !== undefined && (
                        <div className="flex items-center gap-1 text-[0.7em] font-bold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-full whitespace-nowrap select-none self-start shrink-0">
                            <Clock className="w-3 h-3" aria-hidden="true" /> {userTime}s
                        </div>
                    )}
                </div>
            )}

            {/* Question Diagram / Image (Maps, Figures, PYQ Visuals) */}
            {(question.question_image_url || (isAdmin && showAdminControls && isActiveSlide)) && (
                <div className="mb-2">
                    {showAdminControls && isActiveSlide ? (
                        <AdminQuestionImage
                            questionId={question.id}
                            kind="question"
                            initialImageUrl={question.question_image_url}
                        />
                    ) : question.question_image_url ? (
                        <button
                            type="button"
                            tabIndex={isActiveSlide ? 0 : -1}
                            onClick={() => setZoomedDiagramUrl(question.question_image_url || null)}
                            aria-label={`Zoom diagram for Question ${questionNumber}`}
                            data-testid={isActiveSlide ? 'quiz-question-diagram-btn' : undefined}
                            className="relative group w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 p-2 flex justify-center cursor-zoom-in active:scale-[0.99] transition-transform"
                        >
                            <img
                                src={question.question_image_url}
                                alt="Question diagram"
                                className="max-h-72 object-contain rounded-lg"
                                loading="lazy"
                            />
                            <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-full bg-slate-900/75 text-white text-[11px] font-semibold pointer-events-none">
                                Tap to Zoom
                            </span>
                        </button>
                    ) : null}
                </div>
            )}

            {/* Hindi Translation */}
            {showHindiBlock && question.question_hi && (
                <div className="flex items-start gap-2.5 group">
                    <div
                        lang="hi"
                        data-testid={
                            activePassage && !showEnglishBlock && isActiveSlide
                                ? 'passage-question-stem'
                                : undefined
                        }
                        className={
                            activePassage
                                ? 'flex-1 min-w-0 font-hindi text-slate-950 dark:text-white font-bold leading-relaxed selectable-text'
                                : languageMode === 'hi'
                                  ? 'flex-1 min-w-0 text-gray-900 dark:text-white font-hindi leading-relaxed selectable-text'
                                  : 'flex-1 min-w-0 text-gray-800 dark:text-gray-100 font-hindi leading-relaxed border-l-4 border-indigo-100 dark:border-indigo-900/30 pl-3.5 selectable-text'
                        }
                    >
                        <MarkdownRenderer
                            content={formatQuestionText(hindiStemText)}
                            className={activePassage ? PASSAGE_STEM_MARKDOWN_CLASS : undefined}
                        />
                    </div>
                    {languageMode === 'hi' && userTime !== undefined && (
                        <div className="flex items-center gap-1 text-[0.7em] font-bold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-full whitespace-nowrap select-none self-start shrink-0">
                            <Clock className="w-3 h-3" aria-hidden="true" /> {userTime}s
                        </div>
                    )}
                </div>
            )}

            {/* Structured v4 Stem Blocks (Statement / Match Table / Image) */}
            {stemBlocks.length > 0 && (
                <div data-testid={isActiveSlide ? 'quiz-stem-blocks' : undefined} className="space-y-2.5">
                    {stemBlocks.map((block, bIdx) => {
                        if (block.type === 'statements' && Array.isArray(block.items) && block.items.length > 0) {
                            return (
                                <ol
                                    key={`sb-${bIdx}`}
                                    className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/45 px-3.5 py-3 space-y-1.5 list-none m-0 selectable-text"
                                >
                                    {block.items.map((item, iIdx) => {
                                        const parts = getBiTextParts(item, languageMode, effectiveLangMode, true);
                                        if (!parts.primary) return null;
                                        return (
                                            <li key={iIdx} className="flex items-start gap-2 text-[0.92em] leading-relaxed text-slate-800 dark:text-slate-200">
                                                <span className="font-bold text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                                                    {iIdx + 1}.
                                                </span>
                                                <div className="min-w-0 flex-1">
                                                    <MarkdownRenderer content={parts.primary} className="!text-current [&_p]:mb-0" />
                                                    {parts.secondary && (
                                                        <div lang="hi" className="text-[0.92em] text-slate-600 dark:text-slate-300 mt-0.5 leading-[1.68]">
                                                            <MarkdownRenderer content={parts.secondary} className="!text-current [&_p]:mb-0" />
                                                        </div>
                                                    )}
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ol>
                            );
                        }
                        if (block.type === 'table' && (block.columns?.length || block.rows?.length)) {
                            return (
                                <div
                                    key={`sb-${bIdx}`}
                                    data-h-rail="true"
                                    role="region"
                                    aria-label="Question comparison table"
                                    className="mf-table-scroll mf-touch-pan-both overflow-x-auto overscroll-x-contain rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                                >
                                    <table className="mf-touch-pan-both w-full border-collapse text-left text-[0.88em]">
                                        {block.columns?.length > 0 && (
                                            <thead className="bg-slate-100/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
                                                <tr>
                                                    {block.columns.map((col, cIdx) => (
                                                        <th key={cIdx} scope="col" className="px-3 py-2 font-semibold text-slate-700 dark:text-slate-200">
                                                            <MarkdownRenderer
                                                                content={getBiText(col, languageMode, effectiveLangMode, true)}
                                                                className="!text-current [&_p]:mb-0"
                                                            />
                                                        </th>
                                                    ))}
                                                </tr>
                                            </thead>
                                        )}
                                        <tbody>
                                            {(block.rows || []).map((row, rIdx) => (
                                                <tr key={rIdx} className="border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                                                    {(row || []).map((cell, cIdx) => (
                                                        <td key={cIdx} className="px-3 py-2 text-slate-700 dark:text-slate-300 align-top">
                                                            <MarkdownRenderer
                                                                content={getBiText(cell, languageMode, effectiveLangMode, true)}
                                                                className="!text-current [&_p]:mb-0"
                                                            />
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            );
                        }
                        if (block.type === 'image' && /^(https?:\/\/|\/(?!\/)|data:image\/(?!svg\+xml))/i.test(String(block.url ?? '').trim())) {
                            const altText = getBiText(block.alt, languageMode, effectiveLangMode, true) || 'Question visual';
                            return (
                                <button
                                    key={`sb-${bIdx}`}
                                    type="button"
                                    tabIndex={isActiveSlide ? 0 : -1}
                                    onClick={() => setZoomedDiagramUrl(block.url.trim())}
                                    aria-label={`Zoom visual: ${altText}`}
                                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 p-2 flex justify-center cursor-zoom-in active:scale-[0.99] transition-transform"
                                >
                                    <img src={block.url.trim()} alt={altText} className="max-h-72 object-contain rounded-lg" loading="lazy" />
                                </button>
                            );
                        }
                        return null;
                    })}
                </div>
            )}
        </div>
    );

    const optionsGridBlock = (
        <div className="grid gap-3">
            {question.options.map((option, index) => {
                const optionId = String.fromCharCode(97 + index) as OptionIdV4;
                const isOptionCorrect =
                    !isMockMode && !optionKey.isDeleted && optionKey.isAnswerCorrect(option);
                const safeWhyWrong =
                    !isMockMode && isAnswered && !optionKey.isDeleted && !isOptionCorrect
                        ? question.options_why_wrong?.[optionId] ?? null
                        : null;
                const safeWhyCorrect =
                    !isMockMode && isAnswered && !optionKey.isDeleted && isOptionCorrect
                        ? inlineWhyCorrect.value
                        : null;
                return (
                    <QuizOption
                        key={`${question.id}-opt-${index}`}
                        option={option}
                        option_hi={question.options_hi?.[index]}
                        optionIndex={index}
                        isSelected={selectedAnswer === option}
                        isCorrect={isOptionCorrect}
                        isAnswered={isAnswered}
                        isHidden={hiddenOptions.includes(option)}
                        isMockMode={isMockMode}
                        languageMode={languageMode}
                        forceEnglishOnly={isEnglishLocked}
                        forceHindiOnly={isHindiTrackLocked}
                        allowStrikeThrough={allowStrikeThrough}
                        isStruckThrough={currentStruckOptions.includes(option)}
                        whyCorrect={safeWhyCorrect}
                        whyWrong={safeWhyWrong}
                        isDeletedKey={optionKey.isDeleted}
                        langMode={effectiveLangMode}
                        onToggleStrikeThrough={() => handleToggleStrike(option)}
                        onClick={() => handleSelectOptionClean(option)}
                    />
                );
            })}
        </div>
    );

    return (
        <div
            className="space-y-4 sm:space-y-5 transition-all duration-200 ease-out"
            style={{ fontSize: `${zoomLevel}rem` }}
        >
            {/* Subtle Subject Accent Hairline */}
            <div
                aria-hidden="true"
                data-testid={isActiveSlide ? 'quiz-subject-accent-hairline' : undefined}
                className="h-[3px] w-full rounded-full opacity-85"
                style={{ backgroundColor: subjectMeta.hex }}
            />
            {/* Compact Single-Row Question Metadata & Action Toolbar */}
            <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-gray-100 dark:border-gray-800 text-[0.75rem] text-gray-500 dark:text-slate-400 font-medium select-none">
                <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1">
                    {/* Compact Question Number Badge on Far Left */}
                    <span
                        data-testid={isActiveSlide ? 'quiz-question-number-badge' : undefined}
                        className="inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 shrink-0"
                    >
                        Q{questionNumber}
                        {paperLabel && paperLabel !== `Q.${questionNumber}` ? ` · ${paperLabel}` : ''}
                    </span>
                    {sectionTitle && (
                        <span className="hidden xs:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 truncate max-w-[110px]">
                            {sectionTitle}
                        </span>
                    )}
                    {optionKey.isDeleted && (
                        <span
                            data-testid={isActiveSlide ? 'official-key-deleted-badge' : undefined}
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-600 whitespace-nowrap shrink-0"
                        >
                            Official Key: Deleted
                        </span>
                    )}
                    {!isMockMode && optionKey.isMultiAccepted && (
                        <span
                            data-testid={isActiveSlide ? 'official-key-multi-badge' : undefined}
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-700/60 whitespace-nowrap shrink-0"
                        >
                            Multiple Accepted
                        </span>
                    )}
                    {isMockMode
                        ? englishMockBadgeLabel && (
                              <span
                                  data-testid={
                                      isActiveSlide ? 'english-only-section-badge' : undefined
                                  }
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60 whitespace-nowrap shrink-0"
                              >
                                  {englishMockBadgeLabel}
                              </span>
                          )
                        : englishExplanationCueLabel && (
                              <span
                                  data-testid={
                                      isActiveSlide ? 'english-explanation-cue-badge' : undefined
                                  }
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60 whitespace-nowrap shrink-0"
                              >
                                  {englishExplanationCueLabel}
                              </span>
                          )}

                    {/* Internal Question ID strictly restricted to Admins (hidden on narrow mobile to keep single-row clearance) */}
                    {isAdmin && (
                        <span
                            data-testid={isActiveSlide ? 'admin-question-v1-id' : undefined}
                            data-privacy-exclude="true"
                            className="hidden sm:inline-flex items-center gap-1 bg-gray-50 dark:bg-gray-900 px-1.5 py-0.5 rounded text-gray-500 dark:text-gray-400 font-mono shrink-0"
                        >
                            <Hash className="w-3 h-3" aria-hidden="true" />{' '}
                            {question.v1_id || question.id}
                        </span>
                    )}

                    {/* Compact Exam Meta + Top-Layer Info Popover */}
                    {(hasExamMeta || isAdmin) && (
                        <div className="relative min-w-0 flex items-center">
                            <button
                                ref={metaTriggerRef}
                                type="button"
                                tabIndex={isActiveSlide ? 0 : -1}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    triggerHaptic('selection');
                                    setIsMetaInfoOpen((prev) => !prev);
                                }}
                                aria-haspopup="dialog"
                                aria-expanded={isMetaInfoOpen}
                                aria-controls={isMetaInfoOpen ? metaPopoverId : undefined}
                                aria-label="View exam and shift details"
                                title="View full exam & shift details"
                                data-testid={isActiveSlide ? 'question-meta-info-trigger' : undefined}
                                className="min-w-[44px] min-h-[44px] -mx-1 px-1.5 rounded-xl inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/40 transition-colors active:scale-95 touch-manipulation cursor-pointer max-w-full"
                            >
                                {examName && (
                                    <span
                                        className={
                                            showPostAnswerTools
                                                ? 'hidden sm:inline truncate max-w-[140px] md:max-w-[200px] text-[11px] font-semibold'
                                                : 'truncate max-w-[92px] sm:max-w-[180px] text-[11px] font-semibold'
                                        }
                                    >
                                        {examName}
                                        {examYear ? ` ${examYear}` : ''}
                                    </span>
                                )}
                                <Info className="w-3.5 h-3.5 shrink-0 opacity-85" aria-hidden="true" />
                            </button>

                            {isActiveSlide && isMetaInfoOpen && (
                                <div
                                    ref={metaPopoverRef}
                                    id={metaPopoverId}
                                    {...(supportsNativePopover ? { popover: 'auto' as any } : {})}
                                    role="dialog"
                                    aria-label="Question exam metadata"
                                    data-testid="question-meta-info-panel"
                                    className={
                                        supportsNativePopover
                                            ? 'w-[min(calc(100vw-2rem),22rem)] m-auto rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shadow-2xl p-4 backdrop:bg-black/20'
                                            : 'fixed top-20 left-4 right-4 mx-auto w-[min(calc(100vw-2rem),22rem)] z-[70] rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shadow-2xl p-4'
                                    }
                                >
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="space-y-2 min-w-0">
                                            <p className="text-[11px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                                                Question Source
                                            </p>
                                            {examName && (
                                                <div className="flex items-start gap-2 text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                                                    <FileText className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" aria-hidden="true" />
                                                    <span className="break-words">
                                                        {examName}
                                                        {examYear ? ` • ${examYear}` : ''}
                                                    </span>
                                                </div>
                                            )}
                                            {examDateShift && (
                                                <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                                                    <Calendar className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                                                    <span className="break-words">{examDateShift}</span>
                                                </div>
                                            )}
                                            {(question.subject || question.topic) && (
                                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                                    {[question.subject, question.topic].filter(Boolean).join(' • ')}
                                                </p>
                                            )}
                                            {isAdmin && (
                                                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                                    ID: {question.v1_id || question.id}
                                                </p>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setIsMetaInfoOpen(false)}
                                            aria-label="Close exam details"
                                            className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                        >
                                            <X className="w-4 h-4" aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* Show Shift Inline on Desktop when unanswered or plenty of space */}
                    {examDateShift && !showPostAnswerTools && (
                        <span className="hidden md:inline-flex items-center gap-1 text-gray-400 dark:text-slate-500 border-l border-gray-200 dark:border-gray-700 pl-2 truncate max-w-[160px]">
                            <Calendar className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{examDateShift}</span>
                        </span>
                    )}
                </div>

                {/* Right Action Cluster: [Copy, Download, Ask AI] (when answered) + Speaker + Bookmark + Report (!) */}
                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                    {isAdmin && showAdminControls && (
                        <button
                            type="button"
                            tabIndex={isActiveSlide ? 0 : -1}
                            onClick={(e) => {
                                e.stopPropagation();
                                triggerHaptic('light');
                                setIsEditModalOpen(true);
                            }}
                            data-testid={isActiveSlide ? 'quiz-admin-edit-btn' : undefined}
                            aria-label="Edit Question"
                            className="inline-flex min-h-[44px] min-w-[44px] -mx-1 sm:mx-0 items-center justify-center gap-1 text-[11px] font-bold uppercase tracking-wider text-white bg-indigo-600 hover:bg-indigo-700 px-2 sm:px-2.5 py-1 rounded-xl shadow-sm active:scale-95 transition-all touch-manipulation cursor-pointer shrink-0 mr-0.5 sm:mr-1"
                            title="Edit Question"
                        >
                            <Edit className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span className="hidden xs:inline sm:inline">Edit</span>
                        </button>
                    )}

                    {showPostAnswerTools && (
                        <>
                            {/* Desktop inline Copy & Download controls */}
                            <button
                                type="button"
                                tabIndex={isActiveSlide ? 0 : -1}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    triggerHaptic('light');
                                    void handleCopy();
                                }}
                                data-testid={isActiveSlide ? 'quiz-copy-btn' : undefined}
                                className="hidden sm:flex min-w-[44px] min-h-[44px] items-center justify-center text-gray-500 dark:text-gray-300 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                title="Copy Question & Options"
                                aria-label="Copy question and options"
                            >
                                {isCopied ? (
                                    <Check className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                                ) : (
                                    <Copy className="w-4 h-4" aria-hidden="true" />
                                )}
                            </button>

                            <button
                                type="button"
                                tabIndex={isActiveSlide ? 0 : -1}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    triggerHaptic('light');
                                    setIsDownloadConfirmOpen(true);
                                }}
                                disabled={isDownloading}
                                data-testid={isActiveSlide ? 'quiz-download-btn' : undefined}
                                className="hidden sm:flex min-w-[44px] min-h-[44px] items-center justify-center text-gray-500 dark:text-gray-300 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 disabled:opacity-50"
                                title="Download Question Screenshot"
                                aria-label="Download question screenshot"
                            >
                                <Download className="w-4 h-4" aria-hidden="true" />
                            </button>

                            {/* Mobile ⋯ popover consolidating secondary Copy & Download utilities (UX-15) */}
                            {isActiveSlide && (
                                <div ref={mobileUtilsMenuRef} className="relative sm:hidden">
                                    <button
                                        type="button"
                                        aria-haspopup="menu"
                                        aria-expanded={isMobileUtilsOpen}
                                        aria-label="More question actions"
                                        data-testid="quiz-more-utils-btn"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            triggerHaptic('light');
                                            setIsMobileUtilsOpen((prev) => !prev);
                                        }}
                                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-500 dark:text-gray-300 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                    >
                                        <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                    {isMobileUtilsOpen && (
                                        <div
                                            role="menu"
                                            data-testid="quiz-more-utils-menu"
                                            className="absolute right-0 mt-1 w-48 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-50"
                                        >
                                            <button
                                                type="button"
                                                role="menuitem"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setIsMobileUtilsOpen(false);
                                                    void handleCopy();
                                                }}
                                                className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2.5 cursor-pointer"
                                            >
                                                {isCopied ? (
                                                    <Check className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                                                ) : (
                                                    <Copy className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden="true" />
                                                )}
                                                <span>Copy Question</span>
                                            </button>
                                            <button
                                                type="button"
                                                role="menuitem"
                                                disabled={isDownloading}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    setIsMobileUtilsOpen(false);
                                                    setIsDownloadConfirmOpen(true);
                                                }}
                                                className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2.5 disabled:opacity-50 cursor-pointer"
                                            >
                                                <Download className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden="true" />
                                                <span>Save Screenshot</span>
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {isActiveSlide && !hideAiButton && (
                                <AiExplanationButton
                                    key={question.id}
                                    question={question}
                                    selectedAnswer={selectedAnswer}
                                    languageMode={languageMode}
                                    triggerVariant="compact-pill"
                                    triggerLabel={
                                        <>
                                            <span className="sm:hidden">AI</span>
                                            <span className="hidden sm:inline">Ask AI Tutor</span>
                                        </>
                                    }
                                    triggerClassName="min-h-[44px] min-w-[44px] px-2 sm:px-3 py-1 rounded-full bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 shadow-xs hover:brightness-105 active:scale-95 transition-all touch-manipulation cursor-pointer shrink-0"
                                />
                            )}
                        </>
                    )}

                    {/* Native TTS Speaker Icon (moved from question stem to free reading width) */}
                    {renderSpeakerButton(speakerAriaLabel)}

                    {/* Save Question (Bookmark) Icon — directly beside Report (!) */}
                    {onToggleBookmark && (
                        <button
                            type="button"
                            tabIndex={isActiveSlide ? 0 : -1}
                            onClick={(e) => {
                                e.stopPropagation();
                                onToggleBookmark();
                            }}
                            data-testid={isActiveSlide ? 'learning-bookmark-btn' : undefined}
                            aria-pressed={isBookmarked}
                            aria-label={isBookmarked ? 'Remove saved question' : 'Save question'}
                            title={isBookmarked ? 'Saved Question' : 'Save Question'}
                            className={`min-w-[44px] min-h-[44px] -mx-1 flex items-center justify-center rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 ${
                                isBookmarked
                                    ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/50'
                                    : 'text-gray-400 dark:text-slate-500 hover:text-amber-500 hover:bg-amber-50/70 dark:hover:bg-amber-950/30'
                            }`}
                        >
                            <Bookmark
                                className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`}
                                aria-hidden="true"
                            />
                        </button>
                    )}

                    {/* Report Question Issue (far right) */}
                    <button
                        type="button"
                        tabIndex={isActiveSlide ? 0 : -1}
                        onClick={(e) => {
                            e.stopPropagation();
                            triggerHaptic('light');
                            setIsReportDialogOpen(true);
                        }}
                        aria-label={isCurrentReported ? 'Question issue reported' : 'Report an issue with this question'}
                        title={isCurrentReported ? 'Reported — tap to update' : 'Report Question Issue'}
                        data-testid={isActiveSlide ? 'quiz-report-question-btn' : undefined}
                        className={`relative min-w-[44px] min-h-[44px] -mr-1.5 flex items-center justify-center rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 ${
                            isCurrentReported
                                ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40'
                                : 'text-gray-400 dark:text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50/70 dark:hover:bg-amber-950/30'
                        }`}
                    >
                        <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                        {isCurrentReported && (
                            <span
                                aria-hidden="true"
                                className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-gray-900"
                            />
                        )}
                    </button>
                </div>
            </div>

            {/* Passage + Question Text + Options Area */}
            {activePassage ? (
                <div
                    className={
                        !isPassageCollapsed
                            ? 'lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start space-y-4 lg:space-y-0'
                            : 'space-y-4'
                    }
                >
                    <div className={!isPassageCollapsed ? 'lg:col-span-6 min-w-0' : 'min-w-0'}>
                        <PassageReaderPanel
                            parsed={activePassage}
                            isCollapsed={isPassageCollapsed}
                            onToggleCollapse={() => handleTogglePassage(activePassage.passageKey)}
                            layoutVariant={!isPassageCollapsed ? 'split-aside' : 'inline-sticky'}
                            desktopStickyTopClass="lg:top-4"
                            collapsedStickyTopClass="top-0"
                            isActiveSlide={isActiveSlide}
                            themeTone="indigo"
                        />
                    </div>

                    <div
                        className={
                            !isPassageCollapsed
                                ? 'lg:col-span-6 min-w-0 space-y-4 lg:border-l lg:border-slate-200 dark:lg:border-slate-800 lg:pl-5'
                                : 'min-w-0 space-y-4'
                        }
                    >
                        <PassageStemDivider
                            isActiveSlide={isActiveSlide}
                            className={!isPassageCollapsed ? 'lg:hidden' : undefined}
                        />
                        {questionStemBlock}
                        {optionsGridBlock}
                    </div>
                </div>
            ) : (
                <>
                    {questionStemBlock}
                    {optionsGridBlock}
                </>
            )}

            <LazyAdminEditQuestionModal
                isAdmin={Boolean(isActiveSlide && isAdmin && showAdminControls)}
                isOpen={isEditModalOpen}
                onClose={() => setIsEditModalOpen(false)}
                question={question}
                onQuestionUpdated={onQuestionUpdated}
                onOpenChange={onEditModalOpenChange}
            />

            {isActiveSlide && (
                <QuestionReportDialog
                    isOpen={isReportDialogOpen}
                    onClose={() => setIsReportDialogOpen(false)}
                    question={question}
                    questionNumber={questionNumber}
                    testId={testId}
                    attemptId={attemptId}
                    alreadyReported={isCurrentReported}
                    onSubmitted={(res) => {
                        setReportedIds((prev) => ({ ...prev, [res.questionId]: true }));
                    }}
                />
            )}

            {isActiveSlide && (
                <NativeDialog
                    isOpen={isDownloadConfirmOpen}
                    onClose={() => setIsDownloadConfirmOpen(false)}
                    role="alertdialog"
                    variant="center"
                    ariaLabelledBy={downloadTitleId}
                    dataTestId="quiz-download-confirm-dialog"
                    className="max-w-sm"
                    panelClassName="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-4"
                >
                    <div
                        data-privacy-exclude="true"
                        className="space-y-4"
                    >
                        <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                                <Download className="w-5 h-5" aria-hidden="true" />
                            </div>
                            <div>
                                <h2
                                    id={downloadTitleId}
                                    className="text-base font-black text-slate-900 dark:text-white"
                                >
                                    Download Question Screenshot?
                                </h2>
                                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                                    This saves an image containing Question {questionNumber}, its options, and the currently visible explanation to your device.
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-2.5 pt-1">
                            <button
                                type="button"
                                onClick={() => setIsDownloadConfirmOpen(false)}
                                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs sm:text-sm active:scale-95 transition-all touch-manipulation cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={() => void executeDownload()}
                                data-testid="quiz-download-confirm-btn"
                                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs sm:text-sm active:scale-95 transition-all touch-manipulation cursor-pointer"
                            >
                                Yes, Download
                            </button>
                        </div>
                    </div>
                </NativeDialog>
            )}
            {isActiveSlide && (
                <PinchZoomDiagramDialog
                    imageUrl={zoomedDiagramUrl}
                    onClose={() => setZoomedDiagramUrl(null)}
                    title="Question Diagram"
                />
            )}
        </div>
    );
});
QuizQuestionDisplay.displayName = 'QuizQuestionDisplay';
