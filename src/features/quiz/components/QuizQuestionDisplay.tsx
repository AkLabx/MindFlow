import React, { useEffect, useState } from 'react';
import { MarkdownRenderer } from '../../../components/ui/MarkdownRenderer';
import { formatQuestionText } from '../utils/questionFormatter';
import { Question } from '../types';
import { QuizOption } from './QuizOption';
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
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { useTextToSpeech } from '../hooks/useTextToSpeech';
import { useNotification } from '../../../hooks/useNotification';
import { useAuth } from '../../../features/auth/context/AuthContext';
import { AdminEditQuestionModal } from '../../../features/admin/components/AdminEditQuestionModal';
import { AdminQuestionImage } from './AdminQuestionImage';
import { QuestionReportDialog } from '@/features/mock-tests/components/QuestionReportDialog';
import { triggerHaptic } from '@/lib/haptics';

/**
 * The core component for displaying a single quiz question.
 *
 * Includes:
 * - Admin-only internal v1_id badge & Edit shortcut.
 * - Student-facing Report Question Issue trigger (`<AlertTriangle />`) reusing `QuestionReportDialog`.
 * - Bilingual question stem with clean multi-language Native TTS playback.
 * - Memoized answer options grid (with optional BPSC/UPPSC strike-through elimination).
 */
export function QuizQuestionDisplay({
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
}) {
    const isAnswered = !!selectedAnswer;
    const { speak, stop, isPlaying, isLoading, error } = useTextToSpeech();
    const { showToast } = useNotification();
    const [isCopied, setIsCopied] = useState(false);
    const { isAdmin } = useAuth();
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
    const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});
    const [struckByQuestion, setStruckByQuestion] = useState<Record<string, string[]>>({});

    const currentStruckOptions = struckByQuestion[question.id] ?? [];
    const isCurrentReported = Boolean(reportedIds[question.id]);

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

    // Privacy-safe copy: contains only question & options (never student email/ID)
    const formatCopyText = React.useCallback(
        (questionToCopy: Question) => {
            let text = `${stripHtmlRegex(questionToCopy.question)}\n`;
            if (questionToCopy.question_hi) {
                text += `${stripHtmlRegex(questionToCopy.question_hi)}\n`;
            }

            text += '\n';

            questionToCopy.options.forEach((opt, idx) => {
                text += `${idx + 1}. ${stripHtmlRegex(opt)}\n`;
                if (questionToCopy.options_hi && questionToCopy.options_hi[idx]) {
                    text += `   ${stripHtmlRegex(questionToCopy.options_hi[idx])}\n`;
                }
            });

            return text.trim();
        },
        [stripHtmlRegex]
    );

    const handleDownload = React.useCallback(async () => {
        try {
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

            showToast({ variant: 'success', message: 'Downloaded successfully', duration: 2000 });
        } catch {
            showToast({ variant: 'error', message: 'Failed to download image', duration: 2000 });
        }
    }, [questionNumber, showToast]);

    const handleCopy = React.useCallback(async () => {
        try {
            const textToCopy = formatCopyText(question);
            await navigator.clipboard.writeText(textToCopy);
            setIsCopied(true);
            showToast({
                variant: 'success',
                message: 'Copied successfully',
                duration: 1000,
            });
            setTimeout(() => {
                setIsCopied(false);
            }, 2000);
        } catch {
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
        // Choose clean question stem & language matching the user's active view mode
        const useHindi =
            Boolean(question.question_hi) &&
            (languageMode === 'hi' || languageMode === 'bilingual');
        const rawSource = useHindi ? question.question_hi || '' : question.question || '';
        const targetLang = useHindi ? 'hi-IN' : 'en-IN';
        void speak(rawSource, { lang: targetLang });
    }, [isPlaying, languageMode, question.question, question.question_hi, speak, stop]);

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

    const showEnglishBlock = languageMode !== 'hi' || !question.question_hi;
    const showHindiBlock = languageMode !== 'en' && Boolean(question.question_hi);

    const renderSpeakerButton = (ariaLabel: string) => (
        <div className="shrink-0">
            <button
                type="button"
                onClick={handleSpeakQuestion}
                disabled={isLoading}
                data-testid="quiz-tts-btn"
                aria-label={isPlaying ? 'Stop reading question' : ariaLabel}
                className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-all shadow-sm border cursor-pointer touch-manipulation ${
                    isPlaying
                        ? 'text-red-600 dark:text-red-400 bg-red-100 dark:bg-red-950/50 border-red-200 dark:border-red-800 hover:bg-red-200 shadow-red-100'
                        : 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 shadow-indigo-100'
                } active:scale-95`}
                title={isPlaying ? 'Stop reading' : ariaLabel}
            >
                {isLoading ? (
                    <svg
                        className="animate-spin w-5 h-5 text-current"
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
                    <Volume2 className="w-5 h-5" aria-hidden="true" />
                )}
            </button>
        </div>
    );

    return (
        <div
            className="space-y-6 transition-all duration-200 ease-out"
            style={{ fontSize: `${zoomLevel}rem` }}
        >
            {/* Metadata Header */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-gray-100 dark:border-gray-800 text-[0.75rem] text-gray-400 dark:text-slate-500 font-medium select-none">
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                    {/* Internal Question ID strictly restricted to Admins */}
                    {isAdmin && (
                        <span
                            data-testid="admin-question-v1-id"
                            data-privacy-exclude="true"
                            className="flex items-center gap-1 bg-gray-50 dark:bg-gray-900 px-1.5 py-0.5 rounded text-gray-500 dark:text-gray-400 font-mono"
                        >
                            <Hash className="w-3 h-3" aria-hidden="true" />{' '}
                            {question.v1_id || question.id}
                        </span>
                    )}
                    {(question.examName || question.sourceInfo?.examName) && (
                        <span className="flex items-center gap-1 text-indigo-500 dark:text-indigo-400">
                            <FileText className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>
                                {question.examName || question.sourceInfo?.examName}{' '}
                                {question.examYear || question.sourceInfo?.examYear}
                            </span>
                        </span>
                    )}
                    {(question.examDateShift || question.sourceInfo?.examDateShift) && (
                        <span className="flex items-center gap-1 text-gray-400 dark:text-slate-500 border-l border-gray-200 dark:border-gray-700 pl-2">
                            <Calendar className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{question.examDateShift || question.sourceInfo?.examDateShift}</span>
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                    {isAdmin && showAdminControls && (
                        <button
                            type="button"
                            onClick={(e) => {
                                e.stopPropagation();
                                setIsEditModalOpen(true);
                            }}
                            className="min-h-[36px] flex items-center gap-1 text-[0.65rem] font-bold uppercase tracking-wider text-white bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1 rounded-lg shadow-sm active:scale-95 transition-all cursor-pointer"
                            title="Edit Question"
                        >
                            <Edit className="w-3 h-3" aria-hidden="true" /> Edit
                        </button>
                    )}

                    {/* Report Question Issue (reuses Solution page QuestionReportDialog) */}
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            triggerHaptic('light');
                            setIsReportDialogOpen(true);
                        }}
                        aria-label={isCurrentReported ? 'Question issue reported' : 'Report an issue with this question'}
                        title={isCurrentReported ? 'Reported — tap to update' : 'Report Question Issue'}
                        data-testid="quiz-report-question-btn"
                        className={`relative min-w-[44px] min-h-[44px] -my-2 -mr-1.5 flex items-center justify-center rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer ${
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

            {/* Question Text Area */}
            <div className="space-y-4">
                {showEnglishBlock && (
                    <div className="flex justify-between items-start gap-3">
                        <div
                            className="text-gray-900 dark:text-white leading-relaxed font-poppins flex-1 selectable-text relative z-10 min-w-0"
                            onMouseDown={(e) => e.stopPropagation()}
                            onTouchStart={(e) => e.stopPropagation()}
                        >
                            <MarkdownRenderer content={formatQuestionText(question.question)} />
                        </div>

                        {userTime !== undefined && (
                            <div className="flex items-center gap-1 text-[0.7em] font-bold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-full whitespace-nowrap select-none self-start">
                                <Clock className="w-3 h-3" aria-hidden="true" /> {userTime}s
                            </div>
                        )}

                        {/* Show Speaker button beside English stem when Hindi block is hidden */}
                        {!showHindiBlock && renderSpeakerButton('Read question aloud in English')}
                    </div>
                )}

                {/* Question Diagram / Image (Maps, Figures, PYQ Visuals) */}
                {(question.question_image_url || (isAdmin && showAdminControls)) && (
                    <div className="mb-3">
                        {showAdminControls ? (
                            <AdminQuestionImage
                                questionId={question.id}
                                kind="question"
                                initialImageUrl={question.question_image_url}
                            />
                        ) : question.question_image_url ? (
                            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 p-2 flex justify-center">
                                <img
                                    src={question.question_image_url}
                                    alt="Question diagram"
                                    className="max-h-72 object-contain rounded-lg"
                                    loading="lazy"
                                />
                            </div>
                        ) : null}
                    </div>
                )}

                {/* AI Explanation Button & Copy/Download Controls - Learning Mode */}
                {isAnswered && !isMockMode && (
                    <div className="flex justify-end items-center gap-2 -mt-2 mb-2">
                        <button
                            type="button"
                            onClick={handleCopy}
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center mt-3 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 rounded-full hover:bg-gray-50 dark:hover:bg-gray-700 transition-all shadow-sm active:scale-95 touch-manipulation cursor-pointer"
                            title="Copy Question & Options"
                            aria-label="Copy text"
                        >
                            {isCopied ? (
                                <Check className="w-4 h-4 text-green-500" aria-hidden="true" />
                            ) : (
                                <Copy className="w-4 h-4" aria-hidden="true" />
                            )}
                        </button>
                        <button
                            type="button"
                            onClick={handleDownload}
                            className="min-w-[44px] min-h-[44px] flex items-center justify-center mt-3 px-3 py-2 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 rounded-full hover:bg-gray-50 dark:hover:bg-gray-700 transition-all shadow-sm active:scale-95 touch-manipulation cursor-pointer"
                            title="Download Question Card"
                            aria-label="Download file"
                        >
                            <Download className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <AiExplanationButton
                            key={question.id}
                            question={question}
                            selectedAnswer={selectedAnswer}
                            languageMode={languageMode}
                        />
                    </div>
                )}

                {/* Hindi Translation & TTS Control */}
                {showHindiBlock && question.question_hi && (
                    <div className="flex items-start gap-3 group">
                        <div
                            lang="hi"
                            className={
                                languageMode === 'hi'
                                    ? 'flex-1 min-w-0 text-gray-900 dark:text-white font-hindi leading-relaxed selectable-text'
                                    : 'flex-1 min-w-0 text-gray-800 dark:text-gray-100 font-hindi leading-relaxed border-l-4 border-indigo-100 dark:border-indigo-900/30 pl-4 selectable-text'
                            }
                            onMouseDown={(e) => e.stopPropagation()}
                            onTouchStart={(e) => e.stopPropagation()}
                        >
                            <MarkdownRenderer content={formatQuestionText(question.question_hi)} />
                        </div>
                        {languageMode === 'hi' && userTime !== undefined && (
                            <div className="flex items-center gap-1 text-[0.7em] font-bold text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-800 px-2 py-1 rounded-full whitespace-nowrap select-none self-start">
                                <Clock className="w-3 h-3" aria-hidden="true" /> {userTime}s
                            </div>
                        )}
                        {renderSpeakerButton('Read question aloud in Hindi')}
                    </div>
                )}
            </div>

            {/* Options Grid */}
            <div className="grid gap-3">
                {question.options.map((option, index) => (
                    <QuizOption
                        key={`${question.id}-opt-${index}`}
                        option={option}
                        option_hi={question.options_hi?.[index]}
                        optionIndex={index}
                        isSelected={selectedAnswer === option}
                        isCorrect={option === question.correct}
                        isAnswered={isAnswered}
                        isHidden={hiddenOptions.includes(option)}
                        isMockMode={isMockMode}
                        languageMode={languageMode}
                        allowStrikeThrough={allowStrikeThrough}
                        isStruckThrough={currentStruckOptions.includes(option)}
                        onToggleStrikeThrough={() => handleToggleStrike(option)}
                        onClick={() => handleSelectOptionClean(option)}
                    />
                ))}
            </div>

            {isAdmin && showAdminControls && (
                <AdminEditQuestionModal
                    isOpen={isEditModalOpen}
                    onClose={() => setIsEditModalOpen(false)}
                    question={question}
                />
            )}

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
        </div>
    );
}
