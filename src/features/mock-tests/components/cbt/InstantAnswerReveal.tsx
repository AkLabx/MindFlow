import React, { useState } from 'react';
import { CheckCircle2, Lock, XCircle } from 'lucide-react';
import type { Question } from '@/types/models';
import { QuizExplanation } from '@/features/quiz/components/QuizExplanation';
import { resolveQuestionOptionKeyV4 } from '@/features/quiz/utils/quizV4Adapter';
import { PinchZoomDiagramDialog } from '@/components/ui/PinchZoomDiagramDialog';
import type { LanguageViewMode } from './types';

const normalizeOptionValue = (value: string | undefined | null): string =>
    String(value ?? '').trim();

export interface InstantOptionVisualState {
    isChecked: boolean;
    isSelected: boolean;
    isCorrectOption: boolean;
    isSelectedCorrect: boolean;
    isSelectedWrong: boolean;
    isDeletedKey?: boolean;
}

/**
 * Resolves per-option visual feedback state when Instant Answer Mode has locked the question.
 */
export const resolveInstantOptionVisualState = (params: {
    isInstantAnswerMode?: boolean;
    option: string;
    selectedAnswer: string | undefined;
    correctAnswer: string | undefined;
    question?: Partial<Question> | null;
}): InstantOptionVisualState => {
    const selectedNorm = normalizeOptionValue(params.selectedAnswer);
    const optionNorm = normalizeOptionValue(params.option);
    const isSelected = Boolean(selectedNorm) && selectedNorm === optionNorm;
    const isChecked = Boolean(params.isInstantAnswerMode && selectedNorm);

    if (params.question) {
        const optionKey = resolveQuestionOptionKeyV4(params.question);
        if (optionKey.isDeleted) {
            return {
                isChecked,
                isSelected,
                isCorrectOption: false,
                isSelectedCorrect: false,
                isSelectedWrong: false,
                isDeletedKey: true,
            };
        }
        const isCorrectOption = Boolean(optionNorm) && optionKey.isAnswerCorrect(optionNorm);
        return {
            isChecked,
            isSelected,
            isCorrectOption,
            isSelectedCorrect: isChecked && isSelected && isCorrectOption,
            isSelectedWrong: isChecked && isSelected && !isCorrectOption,
            isDeletedKey: false,
        };
    }

    const correctNorm = normalizeOptionValue(params.correctAnswer);
    const isCorrectOption = Boolean(correctNorm) && optionNorm === correctNorm;

    return {
        isChecked,
        isSelected,
        isCorrectOption,
        isSelectedCorrect: isChecked && isSelected && isCorrectOption,
        isSelectedWrong: isChecked && isSelected && !isCorrectOption,
        isDeletedKey: false,
    };
};

/**
 * Shared Instant Answer feedback panel + bilingual QuizExplanation rendered directly under options
 * in Instant Answer Mode (`showAdminUpload={false}`, `DEC-0052`).
 */
export const InstantAnswerReveal: React.FC<{
    question: Question;
    selectedAnswer: string | undefined;
    languageMode: LanguageViewMode;
}> = React.memo(({ question, selectedAnswer, languageMode }) => {
    const [zoomedDiagramUrl, setZoomedDiagramUrl] = useState<string | null>(null);
    const selectedNorm = normalizeOptionValue(selectedAnswer);
    if (!selectedNorm) return null;

    const optionKey = resolveQuestionOptionKeyV4(question);
    const isCorrect = optionKey.isAnswerCorrect(selectedNorm);
    const correctDisplay = optionKey.correctOptions.join(' / ') || normalizeOptionValue(question.correct);
    const explanationLangMode =
        languageMode === 'en'
            ? 'english'
            : languageMode === 'hi'
              ? 'hindi'
              : 'bilingual';

    return (
        <section
            aria-live="polite"
            data-testid="instant-answer-reveal-panel"
            className="mt-5 space-y-3 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-900/70 p-4"
        >
            {optionKey.isDeleted ? (
                <div
                    data-testid="instant-answer-deleted-banner"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 border bg-slate-100 dark:bg-slate-800/80 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100"
                >
                    <span className="text-sm font-black">Official Key: Deleted</span>
                    <span className="text-[11px] font-bold opacity-80">Excluded from accuracy</span>
                </div>
            ) : (
                <div
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 border ${
                        isCorrect
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                            : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200'
                    }`}
                >
                    <div className="flex items-center gap-2">
                        {isCorrect ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                        ) : (
                            <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" aria-hidden="true" />
                        )}
                        <span className="text-sm font-black">
                            {isCorrect ? 'Correct Answer!' : 'Incorrect Answer'}
                        </span>
                        {optionKey.isMultiAccepted && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200">
                                Multiple Accepted
                            </span>
                        )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold opacity-85">
                        <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        Answer Locked
                    </span>
                </div>
            )}

            {!optionKey.isDeleted && !isCorrect && correctDisplay && (
                <p className="text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-300 px-1">
                    Correct Option{optionKey.isMultiAccepted ? 's' : ''}:{' '}
                    <span className="underline decoration-emerald-500/50">{correctDisplay}</span>
                </p>
            )}

            <QuizExplanation
                question={question}
                explanation={question.explanation}
                questionId={question.id}
                imageUrl={question.explanation_image_url}
                languageMode={explanationLangMode}
                showAdminUpload={false}
                onImageClick={setZoomedDiagramUrl}
            />

            <PinchZoomDiagramDialog
                imageUrl={zoomedDiagramUrl}
                onClose={() => setZoomedDiagramUrl(null)}
                title="Explanation Diagram"
            />
        </section>
    );
});
InstantAnswerReveal.displayName = 'InstantAnswerReveal';
