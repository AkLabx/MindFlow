import React from 'react';
import { Edit2, Trash2, CheckSquare, Clock, Globe, EyeOff, Copy, Loader2, BarChart3, Sparkles, Lock, Unlock } from 'lucide-react';
import { motion } from 'framer-motion';
import { normalizeMockTestAttemptMode } from '@/features/mock-tests/api/mockTestsApi';
import { formatLearningTimerBadge } from '@/features/mock-tests/utils/learningTimerPolicy';
import { StatusBadge } from './StatusBadge';
import { InfoHintPopover } from '@/components/ui/InfoHintPopover';

interface TestCardProps {
    test: any;
    onEdit: (test: any) => void;
    onDelete: (id: string) => void;
    onTogglePublish?: (test: any) => void;
    onToggleFreeDemo?: (test: any) => void;
    onClone?: (test: any) => void;
    onViewInsights?: (test: any) => void;
    isSelected?: boolean;
    onToggleSelect?: (id: string) => void;
    busyAction?: 'publish' | 'clone' | 'free_demo' | null;
    isDeleteDisabled?: boolean;
}

export const TestCard: React.FC<TestCardProps> = ({
    test,
    onEdit,
    onDelete,
    onTogglePublish,
    onToggleFreeDemo,
    onClone,
    onViewInsights,
    isSelected = false,
    onToggleSelect,
    busyAction = null,
    isDeleteDisabled = false,
}) => {
    const isBusy = Boolean(busyAction);
    const isPublished = Boolean(test.is_published);
    const parentSeries = test.mock_series ?? test.test_series;
    const parentCategory = parentSeries?.mock_categories ?? parentSeries?.exam_categories;
    const attemptMode = normalizeMockTestAttemptMode(test?.attempt_mode);
    const isInstantOnly = attemptMode === 'instant_only';

    return (
        <motion.article
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className={`bg-white dark:bg-slate-800 rounded-2xl p-6 shadow-sm border transition-colors group flex flex-col ${
                isSelected
                    ? 'border-indigo-500 ring-2 ring-indigo-500/20 dark:border-indigo-400'
                    : 'border-slate-200 dark:border-slate-700 hover:border-purple-300 dark:hover:border-purple-700'
            }`}
        >
            <div className="flex justify-between items-start gap-2 mb-4">
                <div className="flex items-center gap-2 shrink-0">
                    {onToggleSelect && (
                        <button
                            type="button"
                            role="checkbox"
                            aria-checked={isSelected}
                            aria-label={`Select ${test.name}`}
                            data-testid={`select-test-${test.id}`}
                            onClick={() => onToggleSelect(test.id)}
                            className={`min-w-[44px] min-h-[44px] -ml-2 rounded-xl flex items-center justify-center transition-all active:scale-95 touch-manipulation ${
                                isSelected
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-slate-100 dark:bg-slate-700/70 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-300'
                            }`}
                        >
                            <CheckSquare className="w-5 h-5" aria-hidden="true" />
                        </button>
                    )}
                    <div className="w-12 h-12 bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 rounded-xl flex items-center justify-center">
                        <CheckSquare className="w-6 h-6" aria-hidden="true" />
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                    {test.is_live && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-black tracking-wide bg-rose-100 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800">
                            LIVE
                        </span>
                    )}
                    {test.is_free_demo && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                            Free Demo
                        </span>
                    )}
                    <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide border ${
                            test.test_type === 'PYQ'
                                ? 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-900/30 dark:text-teal-300 dark:border-teal-800'
                                : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-300 dark:border-indigo-800'
                        }`}
                    >
                        {test.test_type === 'PYQ' ? 'PYQ Paper' : 'Expert Mock'}
                    </span>
                    {isInstantOnly && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800">
                            Instant Answer
                        </span>
                    )}
                    {attemptMode === 'both' && (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide bg-violet-50 text-violet-700 border border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800">
                            Mock + Instant
                        </span>
                    )}
                    <StatusBadge status={isPublished ? 'published' : 'draft'} />
                </div>
            </div>

            <p className="text-xs font-semibold text-purple-600 dark:text-purple-400 uppercase tracking-wider mb-1 line-clamp-1">
                {parentCategory?.name
                    ? `${parentCategory.name} · ${parentSeries?.name}`
                    : (parentSeries?.name || 'Unassigned Series')}
            </p>
            <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-1 line-clamp-1">{test.name}</h3>
            {test.description ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 mb-4 line-clamp-2 min-h-[40px]">{test.description}</p>
            ) : (
                <div className="min-h-[40px] mb-4" />
            )}

            <div className="grid grid-cols-2 gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 mb-6 bg-slate-50 dark:bg-slate-900/50 p-3 rounded-xl">
                {isInstantOnly ? (
                    <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-semibold">
                        <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{formatLearningTimerBadge(test)}</span>
                    </div>
                ) : (
                    <div className="flex items-center gap-2 min-w-0">
                        <Clock className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                            {attemptMode === 'both'
                                ? `${test.duration_minutes} min · Learn: ${formatLearningTimerBadge(test)}`
                                : `${test.duration_minutes} min`}
                        </span>
                    </div>
                )}
                <div>
                    <span className="text-slate-900 dark:text-white font-bold">{test.total_marks}</span> Marks
                </div>
                {(!isInstantOnly || Number(test.passing_marks ?? 0) > 0) && (
                    <div>
                        <span className="text-slate-900 dark:text-white font-bold">
                            {Number(test.passing_marks ?? 0) > 0 ? `Pass: ${test.passing_marks}` : 'No Cutoff'}
                        </span>
                    </div>
                )}
                {(!isInstantOnly || Number(test.negative_marks ?? 0) > 0) && (
                    <div>
                        <span>{Number(test.negative_marks) > 0 ? `-${test.negative_marks} neg` : 'No Negative'}</span>
                    </div>
                )}
                <div className="col-span-2 pt-2 border-t border-slate-200 dark:border-slate-700 mt-1">
                    <span className="text-slate-900 dark:text-white font-bold">{test.question_ids?.length || 0}</span> Questions
                </div>
            </div>

            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-700/50 pt-4 mt-auto">
                <div className="flex flex-wrap items-center gap-1">
                    {onTogglePublish && (
                        <div className="inline-flex items-center gap-0.5">
                            <button
                                type="button"
                                aria-label={`${isPublished ? 'Unpublish' : 'Publish'} ${test.name}`}
                                disabled={isBusy}
                                onClick={() => onTogglePublish(test)}
                                className={`min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation scroll-mb-28 disabled:opacity-60 ${
                                    isPublished
                                        ? 'bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-300 dark:hover:bg-amber-900/50'
                                        : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-300 dark:hover:bg-emerald-900/50'
                                }`}
                            >
                                {busyAction === 'publish' ? (
                                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                ) : isPublished ? (
                                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                                ) : (
                                    <Globe className="w-4 h-4" aria-hidden="true" />
                                )}
                                <span>{isPublished ? 'Unpublish' : 'Publish'}</span>
                            </button>
                            <InfoHintPopover
                                title="Publish / Unpublish Test"
                                purpose="Toggles whether this test is live or Draft. Requires at least 1 valid question and valid marks/dates; students only see it if its Category is Active and Parent Series is Published."
                                align="start"
                            />
                        </div>
                    )}
                    {onToggleFreeDemo && (
                        <button
                            type="button"
                            aria-label={`${test.is_free_demo ? 'Lock paid access for' : 'Mark free demo for'} ${test.name}`}
                            data-testid={`toggle-free-demo-${test.id}`}
                            disabled={isBusy}
                            onClick={() => onToggleFreeDemo(test)}
                            className={`min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation scroll-mb-28 disabled:opacity-60 ${
                                test.is_free_demo
                                    ? 'bg-teal-50 text-teal-700 hover:bg-teal-100 dark:bg-teal-900/30 dark:text-teal-300 dark:hover:bg-teal-900/50'
                                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-700/70 dark:text-slate-200 dark:hover:bg-slate-700'
                            }`}
                        >
                            {busyAction === 'free_demo' ? (
                                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            ) : test.is_free_demo ? (
                                <Unlock className="w-4 h-4" aria-hidden="true" />
                            ) : (
                                <Lock className="w-4 h-4" aria-hidden="true" />
                            )}
                            <span>{test.is_free_demo ? 'Demo' : 'Paid'}</span>
                        </button>
                    )}
                </div>

                <div className="flex flex-wrap items-center gap-1">
                    {onViewInsights && (
                        <div className="inline-flex items-center">
                            <button
                                type="button"
                                aria-label={`View insights for ${test.name}`}
                                onClick={() => onViewInsights(test)}
                                className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-300 dark:hover:bg-indigo-900/50 transition-all active:scale-95 touch-manipulation scroll-mb-28"
                            >
                                <BarChart3 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>Insights</span>
                            </button>
                            <InfoHintPopover
                                title="Test Insights"
                                purpose="Opens student attempt analytics, average score, accuracy, and question-by-question performance for this test."
                                align="end"
                            />
                        </div>
                    )}
                    {onClone && (
                        <div className="inline-flex items-center">
                            <button
                                type="button"
                                aria-label={`Clone ${test.name}`}
                                title="Clone as Draft"
                                disabled={isBusy}
                                onClick={() => onClone(test)}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-purple-600 dark:text-slate-400 dark:hover:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-900/30 rounded-lg transition-all active:scale-95 touch-manipulation scroll-mb-28 disabled:opacity-50"
                            >
                                {busyAction === 'clone' ? (
                                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                ) : (
                                    <Copy className="w-4 h-4" aria-hidden="true" />
                                )}
                            </button>
                            <InfoHintPopover
                                title="Clone Test as Draft"
                                purpose="Duplicates this test's questions and marking scheme as a new unpublished Draft with schedule dates cleared."
                                example="Use Clone to create Mock Test 02 from Mock Test 01."
                                align="end"
                            />
                        </div>
                    )}
                    <button
                        type="button"
                        aria-label={`Edit ${test.name}`}
                        onClick={() => onEdit(test)}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-lg transition-all active:scale-95 touch-manipulation scroll-mb-28"
                    >
                        <Edit2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        aria-label={`Delete ${test.name}`}
                        disabled={isBusy || isDeleteDisabled}
                        onClick={() => onDelete(test.id)}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-all active:scale-95 touch-manipulation scroll-mb-28 disabled:opacity-50"
                    >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                </div>
            </footer>
        </motion.article>
    );
};
