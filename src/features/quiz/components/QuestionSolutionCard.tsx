import React from 'react';
import { Bookmark } from 'lucide-react';
import { Card } from '../../../components/ui/Card';
import { Question } from '../../../types/models';
import { QuizExplanation } from './QuizExplanation';
import { AdminQuestionImage } from './AdminQuestionImage';
import { MarkdownRenderer } from '../../../components/ui/MarkdownRenderer';
import { formatQuestionText } from '../utils/questionFormatter';
import { hasV4Explanation, resolveQuestionOptionKeyV4 } from '../utils/quizV4Adapter';
import {
    resolveQuestionLanguagePresentation,
    type AnyLanguageMode,
} from '../utils/questionLanguagePolicy';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import { cn } from '../../../utils/cn';

export interface QuestionSolutionCardProps {
    question: Question;
    displayIndex: number;
    userAnswer?: string;
    isBookmarked?: boolean;
    languageMode?: AnyLanguageMode;
}

export const QuestionSolutionCard: React.FC<QuestionSolutionCardProps> = ({
    question,
    displayIndex,
    userAnswer,
    isBookmarked,
    languageMode,
}) => {
    const preferredLanguageMode = useSettingsStore((s) => s.preferredLanguageMode);
    const presentation = resolveQuestionLanguagePresentation(
        question,
        languageMode ?? preferredLanguageMode
    );
    const optionKey = resolveQuestionOptionKeyV4(question);
    const isDeleted = optionKey.isDeleted;
    const isUnattempted = !userAnswer;
    const isCorrect = !isDeleted && !isUnattempted && optionKey.isAnswerCorrect(userAnswer);

    return (
        <Card className={cn(
            "p-5 rounded-2xl border bg-white dark:bg-slate-900 shadow-sm",
            isDeleted || isUnattempted ? "border-slate-200 dark:border-slate-800"
                        : isCorrect ? "border-emerald-200 dark:border-emerald-900/50"
                                    : "border-rose-200 dark:border-rose-900/50"
        )}>
            <div className="flex justify-between items-start mb-4">
                <div className="flex items-center gap-3 flex-wrap">
                    <span className={cn(
                        "px-2.5 py-1 rounded-md text-xs font-bold uppercase tracking-wider",
                        isDeleted ? "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-700/60"
                                  : isUnattempted ? "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                                                  : isCorrect ? "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400"
                                                              : "bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400"
                    )}>
                        {isDeleted ? 'Official Key: Deleted' : isUnattempted ? 'Unattempted (0)' : isCorrect ? 'Correct (+1)' : 'Incorrect (-0.5)'}
                    </span>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Q.{displayIndex} • {question.subject || question.classification?.subject || 'General'}
                    </span>
                </div>
                {isBookmarked && (
                    <Bookmark className="w-5 h-5 text-indigo-500 dark:text-indigo-400 fill-current shrink-0" />
                )}
            </div>

            <div className="text-slate-800 dark:text-slate-200 font-medium mb-4 leading-relaxed selectable-text space-y-2">
                {presentation.showEnglishStem && (
                    <MarkdownRenderer content={formatQuestionText(presentation.englishStemText || question.question)} />
                )}
                {presentation.showHindiStem && question.question_hi && (
                    <div
                        lang="hi"
                        className={cn(
                            'font-hindi leading-relaxed',
                            presentation.showEnglishStem &&
                                'text-slate-700 dark:text-slate-300 border-l-2 border-indigo-200 dark:border-indigo-800 pl-3'
                        )}
                    >
                        <MarkdownRenderer content={formatQuestionText(presentation.hindiStemText || question.question_hi)} />
                    </div>
                )}
            </div>

            {/* Question Statement Visual / Diagram */}
            {question.id && (
                <div className="mb-5">
                    <AdminQuestionImage
                        questionId={question.id}
                        kind="question"
                        initialImageUrl={question.question_image_url}
                    />
                </div>
            )}

            <div className="space-y-3">
                {question.options.map((opt, optIdx) => {
                    const isUserChoice = opt === userAnswer;
                    const isCorrectOption = !isDeleted && optionKey.isAnswerCorrect(opt);

                    let optionClass = "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300";
                    let tagLabel = null;

                    if (isCorrectOption) {
                        optionClass = "border-emerald-300 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-900/20 text-emerald-800 dark:text-emerald-200";
                        tagLabel = (
                            <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                                {optionKey.isMultiAccepted ? 'Accepted' : 'Correct'}
                            </span>
                        );
                    } else if (isUserChoice && isDeleted) {
                        optionClass = "border-amber-200 dark:border-amber-700/60 bg-amber-50/50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200";
                        tagLabel = <span className="text-xs font-bold text-amber-700 dark:text-amber-300">Your Choice</span>;
                    } else if (isUserChoice && !isCorrect) {
                        optionClass = "border-rose-300 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-900/20 text-rose-800 dark:text-rose-200";
                        tagLabel = <span className="text-xs font-bold text-rose-600 dark:text-rose-400">Your Choice</span>;
                    }

                    const letter = String.fromCharCode(65 + optIdx); // A, B, C, D
                    const optHi = question.options_hi?.[optIdx];
                    const optDisplay = presentation.getOptionDisplay(opt, optHi);

                    return (
                        <div key={optIdx} className={cn(
                            "flex items-center justify-between gap-2 p-3.5 rounded-xl border transition-all",
                            optionClass
                        )}>
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                                <span className="font-bold opacity-70 shrink-0">({letter})</span>
                                <div className="min-w-0 flex-1 space-y-0.5">
                                    {optDisplay.showEnglishOption && (
                                        <span className="block font-medium">{opt}</span>
                                    )}
                                    {optDisplay.showHindiOption && optHi && (
                                        <span
                                            lang="hi"
                                            className={cn(
                                                'block font-hindi',
                                                optDisplay.showEnglishOption
                                                    ? 'text-[0.92em] opacity-85'
                                                    : 'font-medium'
                                            )}
                                        >
                                            {optHi}
                                        </span>
                                    )}
                                </div>
                            </div>
                            {tagLabel}
                        </div>
                    );
                })}
            </div>

            {(question.explanation || hasV4Explanation(question) || question.explanation_image_url) && (
                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
                    <QuizExplanation
                        question={question}
                        explanation={question.explanation}
                        questionId={question.id}
                        imageUrl={question.explanation_image_url}
                        languageMode={presentation.explanationLanguageMode}
                    />
                </div>
            )}
        </Card>
    );
};
