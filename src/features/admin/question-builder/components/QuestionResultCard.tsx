import React, { useMemo, useState } from 'react';
import { QuestionLightweight } from '../types/questionBuilder.types';
import { Eye, Check, ChevronDown, Image as ImageIcon, Layers } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import type { QuestionBilingualExtra, QuestionTestUsageRef } from '../api/questionBuilderApi';
import { flattenExplanationV4ToText, hasV4Explanation } from '@/features/quiz/utils/quizV4Adapter';
import {
    extractOptionLabelText,
    resolveCorrectOptionIndex,
    stripHtmlPlainText,
} from '../utils/questionBuilderFilterEngine';

interface Props {
    question: QuestionLightweight;
    isSelected: boolean;
    isLeftSelected?: boolean;
    onToggleSelect: (id: string, checked: boolean) => void;
    onToggleLeftSelect?: (id: string, checked: boolean) => void;
    onPreview: (id: string) => void;
    density?: 'compact' | 'detailed';
    languageView?: 'en' | 'hi' | 'bilingual';
    usageRefs?: QuestionTestUsageRef[];
    bilingualExtra?: QuestionBilingualExtra;
    isKeyboardFocused?: boolean;
}

export const QuestionResultCard: React.FC<Props> = ({
    question,
    isSelected,
    isLeftSelected,
    onToggleSelect,
    onToggleLeftSelect,
    onPreview,
    density = 'compact',
    languageView = 'en',
    usageRefs,
    bilingualExtra,
    isKeyboardFocused = false,
}) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const showDetails = density === 'detailed' || isExpanded;

    // Check for quality warnings
    const v4Candidate = {
        schema_version: question.schema_version === 4 ? (4 as const) : undefined,
        explanation_v4: question.explanation_v4,
    };
    const hasExplanation =
        question.schema_version === 4 ||
        hasV4Explanation(v4Candidate) ||
        !!question.explanation?.summary ||
        !!question.explanation?.analysis_correct ||
        !!question.explanation?.analysis_incorrect ||
        !!question.explanation?.fact;
    const hasOptions = Array.isArray(question.options) && question.options.length > 0;
    const hasCorrect = !!question.correct;

    const warnings = [];
    if (!hasExplanation) warnings.push("No explanation");
    if (!hasOptions && question.questionType !== 'Subjective') warnings.push("No options");
    if (!hasCorrect) warnings.push("No correct answer");

    const hindiStem = bilingualExtra?.question_hi ?? question.question_hi ?? null;
    const hindiOptions = bilingualExtra?.options_hi ?? question.options_hi ?? null;
    const imageUrl = bilingualExtra?.question_image_url ?? question.question_image_url ?? null;
    const optionList = useMemo(
        () => (Array.isArray(question.options) ? question.options : []),
        [question.options]
    );
    const correctOptionIdx = useMemo(
        () => resolveCorrectOptionIndex(optionList, question.correct),
        [optionList, question.correct]
    );
    const explanationSummary = useMemo(() => {
        const legacyText = question.explanation?.summary || question.explanation?.fact || '';
        if (legacyText) return stripHtmlPlainText(legacyText, 220);
        if (
            hasV4Explanation({
                schema_version: question.schema_version === 4 ? (4 as const) : undefined,
                explanation_v4: question.explanation_v4,
            })
        ) {
            return stripHtmlPlainText(
                flattenExplanationV4ToText(question.explanation_v4, 'en', 'BI'),
                220
            );
        }
        return '';
    }, [question.explanation, question.explanation_v4, question.schema_version]);

    return (
        <div
            data-question-card-id={question.id}
            className={`p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-700/50 transition-all flex gap-3 [content-visibility:auto] [contain-intrinsic-size:auto_110px]
            ${isSelected ? 'bg-indigo-50/50 dark:bg-indigo-900/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'}
            ${isLeftSelected ? 'bg-blue-50/40 dark:bg-blue-900/10' : ''}
            ${isKeyboardFocused ? 'ring-2 ring-inset ring-indigo-500/70' : ''}
            `}
        >
            <div className="flex flex-col gap-1 items-center">
                {/* Left panel bulk select checkbox */}
                {onToggleLeftSelect && !isSelected && (
                    <label
                        className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        title="Select for bulk add"
                    >
                        <input
                            type="checkbox"
                            aria-label="Select question for bulk add"
                            checked={isLeftSelected || false}
                            onChange={(e) => onToggleLeftSelect(question.id, e.target.checked)}
                            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 cursor-pointer dark:border-slate-600 dark:bg-slate-800 transition-colors"
                        />
                    </label>
                )}

                {/* Direct Add/Remove button */}
                <div className="relative flex items-center justify-center mt-auto">
                    <button
                        type="button"
                        onClick={() => onToggleSelect(question.id, !isSelected)}
                        aria-label={isSelected ? 'Remove question from test' : 'Add question to test'}
                        aria-pressed={isSelected}
                        title={isSelected ? 'Remove from test' : 'Add to test'}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-all active:scale-95 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                        <span
                            className={`w-6 h-6 rounded-md flex items-center justify-center transition-colors ${
                                isSelected
                                    ? 'bg-indigo-600 text-white shadow-sm'
                                    : 'border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-transparent hover:border-indigo-400 hover:text-indigo-200'
                            }`}
                        >
                            <Check className="w-4 h-4" aria-hidden="true" />
                        </span>
                    </button>
                </div>
            </div>

            <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center gap-2 flex-wrap text-xs font-medium text-slate-500 dark:text-slate-400">
                    <span className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-700 dark:text-slate-300">
                        {question.v1_id || 'NO-ID'}
                    </span>
                    {(question.paper_question_no != null || question.paper_label) && (
                        <span
                            title={question.paper_part || 'Official Paper Question Order'}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200 text-[10px] font-bold tabular-nums"
                        >
                            {question.paper_label || `Q.${question.paper_question_no}`}
                            {question.paper_part ? ` · ${question.paper_part.split(':')[0]}` : ''}
                        </span>
                    )}
                    {question.subject && <span>• {question.subject}</span>}
                    {question.subTopic && <span>• {question.subTopic}</span>}
                    {question.difficulty && <span>• {question.difficulty}</span>}
                    {question.examName && <span>• {question.examName} {question.examYear}</span>}
                    {question.examDateShift && <span>• {question.examDateShift}</span>}

                    {usageRefs && usageRefs.length > 0 && (
                        <span
                            title={`Used in: ${usageRefs.map(u => u.testName).join(', ')}`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200 text-[10px] font-bold"
                        >
                            <Layers className="w-2.5 h-2.5" aria-hidden="true" />
                            Used in {usageRefs.length}
                        </span>
                    )}

                    {imageUrl && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300 text-[10px] font-bold">
                            <ImageIcon className="w-2.5 h-2.5" aria-hidden="true" />
                            Diagram
                        </span>
                    )}

                    {isSelected && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 text-[10px] ml-auto font-bold uppercase tracking-wide">
                            Added
                        </span>
                    )}
                </div>

                {languageView === 'hi' ? (
                    <div className={`text-sm text-slate-900 dark:text-white ${showDetails ? '' : 'line-clamp-3'}`}>
                        {hindiStem ? (
                            <MarkdownRenderer content={hindiStem} className="prose-sm font-hindi" />
                        ) : (
                            <div className="space-y-1">
                                <span className="text-[10px] uppercase font-bold text-amber-600 dark:text-amber-400">Hindi N/A — showing English</span>
                                <MarkdownRenderer content={question.question} className="prose-sm" />
                            </div>
                        )}
                    </div>
                ) : languageView === 'bilingual' ? (
                    <div className={`space-y-1.5 text-sm text-slate-900 dark:text-white ${showDetails ? '' : 'line-clamp-4'}`}>
                        <MarkdownRenderer content={question.question} className="prose-sm" />
                        {hindiStem && (
                            <div className="pt-1.5 border-t border-dashed border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                                <MarkdownRenderer content={hindiStem} className="prose-sm font-hindi" />
                            </div>
                        )}
                    </div>
                ) : (
                    <div className={`text-sm text-slate-900 dark:text-white ${showDetails ? '' : 'line-clamp-3'}`}>
                        <MarkdownRenderer content={question.question} className="prose-sm" />
                    </div>
                )}

                {showDetails && optionList.length > 0 && (
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                        {optionList.map((opt, idx) => {
                            const letter = String.fromCharCode(65 + idx);
                            const isCorrectOpt = idx === correctOptionIdx;
                            const optText = extractOptionLabelText(opt);
                            const hiOptText =
                                Array.isArray(hindiOptions) && hindiOptions[idx]
                                    ? extractOptionLabelText(hindiOptions[idx])
                                    : '';
                            return (
                                <div
                                    key={idx}
                                    className={`px-2.5 py-1.5 rounded-lg border flex items-start gap-1.5 ${
                                        isCorrectOpt
                                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-200 font-semibold'
                                            : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                    }`}
                                >
                                    <span className="font-mono font-bold shrink-0">{letter}.</span>
                                    <span className="min-w-0 break-words">
                                        {languageView === 'hi' && hiOptText ? hiOptText : optText}
                                        {languageView === 'bilingual' && hiOptText && (
                                            <span className="block text-[11px] text-slate-500 dark:text-slate-400 font-hindi">
                                                {hiOptText}
                                            </span>
                                        )}
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                )}

                {showDetails && explanationSummary && (
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 px-2.5 py-1.5 rounded-lg border border-slate-200/70 dark:border-slate-700/60 leading-relaxed">
                        <strong className="text-slate-700 dark:text-slate-200">Explanation:</strong>{' '}
                        {explanationSummary}
                    </p>
                )}

                {Array.isArray(question.tags) && question.tags.length > 0 && showDetails && (
                    <div className="flex flex-wrap gap-1 mt-2">
                        {question.tags.slice(0, 6).map(tag => (
                            <span
                                key={tag}
                                className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-medium"
                            >
                                #{tag}
                            </span>
                        ))}
                    </div>
                )}

                <div className="flex items-center flex-wrap gap-2 mt-2">
                    <button
                        type="button"
                        onClick={e => {
                            e.stopPropagation();
                            setIsExpanded(prev => !prev);
                        }}
                        aria-expanded={showDetails}
                        className="min-h-[44px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 transition-colors"
                    >
                        <span>{showDetails ? 'Hide Options' : `Options (${optionList.length})`}</span>
                        {question.correct && (
                            <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                                · Ans {question.correct}
                            </span>
                        )}
                        <ChevronDown
                            className={`w-3 h-3 transition-transform ${showDetails ? 'rotate-180' : ''}`}
                            aria-hidden="true"
                        />
                    </button>

                    {warnings.map(w => (
                        <span key={w} className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800/50">
                            ⚠ {w}
                        </span>
                    ))}
                </div>
            </div>

            <div className="flex flex-col items-center justify-start">
                <button
                    type="button"
                    aria-label="Preview question"
                    onClick={(e) => {
                        e.stopPropagation();
                        onPreview(question.id);
                    }}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-all active:scale-95"
                    title="Preview Question"
                >
                    <Eye className="w-5 h-5" aria-hidden="true" />
                </button>
            </div>
        </div>
    );
};
