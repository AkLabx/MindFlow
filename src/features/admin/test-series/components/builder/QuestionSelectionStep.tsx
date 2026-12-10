import React from 'react';
import { ListChecks, Loader2 } from 'lucide-react';
import { InfoHintPopover } from '@/components/ui/InfoHintPopover';
import { MAX_PREPARED_MOCK_QUESTIONS } from '@/features/quiz/services/quizCreationService';
import {
    formatLearningTimerBadge,
    parseAdminMinutesToSeconds,
} from '@/features/mock-tests/utils/learningTimerPolicy';
import { QuestionBuilder } from '../../../question-builder/components';
import type { MockTestSectionConfig } from '@/features/mock-tests/utils/testBlueprint';
import type { TestFormState } from './testBuilderTypesAndHelpers';

export interface QuestionSelectionStepProps {
    testId?: string;
    builderSessionKey: number;
    formData: TestFormState;
    checkingMissingQuestions: boolean;
    stepHeadingRef: React.RefObject<HTMLHeadingElement | null>;
    missingQuestionsBanner: React.ReactNode;
    onQuestionIdsChange: (newIds: string[]) => void;
    onSectionsChange?: (sections: MockTestSectionConfig[]) => void;
    onSyncTotalMarksToCount?: (count: number) => void;
}

/**
 * Step 3 workspace. Kept strictly OUTSIDE any `<form>` so QuestionBuilder buttons/inputs
 * never trigger implicit form submission (`DEC-0014`).
 */
export const QuestionSelectionStep: React.FC<QuestionSelectionStepProps> = ({
    testId,
    builderSessionKey,
    formData,
    checkingMissingQuestions,
    stepHeadingRef,
    missingQuestionsBanner,
    onQuestionIdsChange,
    onSectionsChange,
    onSyncTotalMarksToCount,
}) => (
    <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 sm:px-6 shadow-sm">
            <div className="flex items-center gap-2">
                <ListChecks className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                <h2
                    ref={stepHeadingRef}
                    tabIndex={-1}
                    className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white outline-none"
                >
                    3. Select &amp; Order Questions
                </h2>
                <InfoHintPopover
                    title={`Question Selection (Up to ${MAX_PREPARED_MOCK_QUESTIONS} Qs)`}
                    purpose={`Pick individual questions, use Quick Pick (1–${MAX_PREPARED_MOCK_QUESTIONS}) on the left, or paste UUIDs. Student CBT runner supports up to ${MAX_PREPARED_MOCK_QUESTIONS} questions per prepared mock test.`}
                    example="Filter by BPSC and use Quick Pick 150 to populate a full Prelims paper in seconds."
                    align="start"
                />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                {checkingMissingQuestions && (
                    <span className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Verifying bank...</span>
                    </span>
                )}
                <span className="px-3 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                    {formData.question_ids.length} / {MAX_PREPARED_MOCK_QUESTIONS} Selected
                </span>
                <span className="px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                    {(() => {
                        const parsedLearning = parseAdminMinutesToSeconds(
                            formData.learning_question_time_minutes
                        );
                        const learnBadge = formatLearningTimerBadge({
                            attempt_mode: formData.attempt_mode,
                            learning_timer_mode: formData.learning_timer_mode,
                            learning_question_time_seconds: parsedLearning.seconds,
                        });
                        if (formData.attempt_mode === 'instant_only') {
                            return `${learnBadge} Learning · ${formData.total_marks || '—'} Marks`;
                        }
                        if (formData.attempt_mode === 'both') {
                            return `${formData.duration_minutes || '—'}m Mock · Learn: ${learnBadge} · ${formData.total_marks || '—'} Marks`;
                        }
                        return `${formData.duration_minutes || '—'}m · ${formData.total_marks || '—'} Marks`;
                    })()}
                </span>
                {onSyncTotalMarksToCount &&
                    formData.question_ids.length > 0 &&
                    Math.round(Number(formData.total_marks)) !== formData.question_ids.length && (
                        <button
                            type="button"
                            onClick={() => onSyncTotalMarksToCount(formData.question_ids.length)}
                            data-testid="sync-total-marks-btn"
                            className="min-h-[44px] px-3 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 border border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-xs font-bold transition-all active:scale-95"
                        >
                            Set Total Marks = {formData.question_ids.length} (1/Q)
                        </button>
                    )}
            </div>
        </div>

        {missingQuestionsBanner}

        <div className="min-h-[calc(100dvh-12rem)]">
            <QuestionBuilder
                key={`${testId ?? 'new'}-${builderSessionKey}`}
                initialQuestionIds={formData.question_ids}
                sections={formData.sections}
                scoringMode={formData.scoring_mode}
                onChange={onQuestionIdsChange}
                onSectionsChange={onSectionsChange}
                currentTestId={testId}
            />
        </div>
    </section>
);
