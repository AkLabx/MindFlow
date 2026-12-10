import React from 'react';
import { AlertCircle, CheckCircle2, Edit2, Send, XCircle } from 'lucide-react';
import { InfoHintPopover } from '@/components/ui/InfoHintPopover';
import {
    formatLearningTimerBadge,
    formatLearningTimerLongLabel,
} from '@/features/mock-tests/utils/learningTimerPolicy';
import type { StepNumber, TestBuilderValidation, TestFormState } from './testBuilderTypesAndHelpers';

export interface ReviewPublishStepProps {
    formData: TestFormState;
    setFormData: React.Dispatch<React.SetStateAction<TestFormState>>;
    seriesLabel: string;
    validation: TestBuilderValidation;
    submitAttempted: boolean;
    submitError: string | null;
    stepHeadingRef: React.RefObject<HTMLHeadingElement | null>;
    errorSummaryRef: React.RefObject<HTMLDivElement | null>;
    missingQuestionsBanner: React.ReactNode;
    onGoToStep: (step: StepNumber) => void;
}

export const ReviewPublishStep: React.FC<ReviewPublishStepProps> = ({
    formData,
    setFormData,
    seriesLabel,
    validation,
    submitAttempted,
    submitError,
    stepHeadingRef,
    errorSummaryRef,
    missingQuestionsBanner,
    onGoToStep,
}) => (
    <section className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center gap-2">
            <Send className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2
                ref={stepHeadingRef}
                tabIndex={-1}
                className="text-xl font-bold text-slate-900 dark:text-white outline-none"
            >
                4. Review &amp; Publish
            </h2>
        </div>

        {missingQuestionsBanner}

        {((submitAttempted &&
            (validation.hasFieldErrors || (formData.is_published && !validation.canPublish))) ||
            submitError) && (
            <div
                ref={errorSummaryRef}
                tabIndex={-1}
                role="alert"
                className="p-4 rounded-2xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm space-y-1 outline-none"
            >
                <div className="flex items-center gap-2 font-semibold">
                    <XCircle className="w-4 h-4 shrink-0" />
                    <span>{submitError || 'Please resolve the following before saving:'}</span>
                </div>
                {submitAttempted && (
                    <ul className="list-disc list-inside text-xs space-y-0.5 pl-1">
                        {Object.values(validation.fieldErrors).map((err, i) => (
                            <li key={`s4-fe-${i}`}>{err}</li>
                        ))}
                        {formData.is_published &&
                            validation.publishErrors.map((err, i) => (
                                <li key={`s4-pe-${i}`}>{err}</li>
                            ))}
                    </ul>
                )}
            </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Card 1: Basic Details */}
            <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Basic Details
                    </h3>
                    <button
                        type="button"
                        onClick={() => onGoToStep(1)}
                        className="min-h-[44px] px-2.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-lg inline-flex items-center gap-1 transition-all active:scale-95"
                    >
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                </div>
                <dl className="text-xs space-y-2 text-slate-600 dark:text-slate-300">
                    <div>
                        <dt className="text-slate-400">Name</dt>
                        <dd className="font-semibold text-slate-900 dark:text-white line-clamp-2">
                            {formData.name.trim() || '—'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-400">Category · Series</dt>
                        <dd className="font-medium">{seriesLabel}</dd>
                    </div>
                    <div>
                        <dt className="text-slate-400">Description</dt>
                        <dd className="line-clamp-2">
                            {formData.description.trim() || 'No description'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-400">Source Type</dt>
                        <dd className="font-semibold">
                            {formData.test_type === 'PYQ' ? 'Previous Year Paper (PYQ)' : 'Expert Mock'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-400">Attempt Mode</dt>
                        <dd className="font-semibold" data-testid="review-attempt-mode-label">
                            {formData.attempt_mode === 'instant_only'
                                ? 'Instant Answer Mode Only'
                                : formData.attempt_mode === 'both'
                                  ? 'Both Modes (Student Chooses)'
                                  : 'Mock Test Mode Only'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-400">Display Order</dt>
                        <dd className="font-medium">{formData.display_order || '0'}</dd>
                    </div>
                </dl>
            </div>

            {/* Card 2: Timing / Scoring & Schedule */}
            <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        {formData.attempt_mode === 'instant_only'
                            ? 'Scoring & Schedule'
                            : 'Timing & Schedule'}
                    </h3>
                    <button
                        type="button"
                        onClick={() => onGoToStep(2)}
                        className="min-h-[44px] px-2.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-lg inline-flex items-center gap-1 transition-all active:scale-95"
                    >
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                </div>
                <dl className="text-xs space-y-2 text-slate-600 dark:text-slate-300">
                    <div className="grid grid-cols-2 gap-2">
                        {formData.attempt_mode === 'instant_only' ? (
                            <div>
                                <dt className="text-slate-400">Learning Timer</dt>
                                <dd
                                    data-testid="review-untimed-learning-label"
                                    className="font-semibold text-emerald-700 dark:text-emerald-300"
                                >
                                    {formData.learning_timer_mode === 'per_question'
                                        ? `${formatLearningTimerBadge({
                                              mode: 'per_question',
                                              secondsPerQuestion: validation.parsed.learningQuestionTimeSeconds,
                                          })} (Instant Learning)`
                                        : 'Untimed (Instant Learning)'}
                                </dd>
                            </div>
                        ) : (
                            <div>
                                <dt className="text-slate-400">
                                    {formData.attempt_mode === 'both' ? 'Mock Duration' : 'Duration'}
                                </dt>
                                <dd className="font-semibold text-slate-900 dark:text-white">
                                    {formData.duration_minutes} mins
                                </dd>
                            </div>
                        )}
                        {formData.attempt_mode === 'both' && (
                            <div>
                                <dt className="text-slate-400">Learning Timer</dt>
                                <dd
                                    data-testid="review-both-learning-timer-label"
                                    className="font-semibold text-emerald-700 dark:text-emerald-300"
                                >
                                    {formData.learning_timer_mode === 'per_question'
                                        ? formatLearningTimerLongLabel({
                                              mode: 'per_question',
                                              secondsPerQuestion: validation.parsed.learningQuestionTimeSeconds,
                                          })
                                        : 'No Timer (Untimed)'}
                                </dd>
                            </div>
                        )}
                        <div>
                            <dt className="text-slate-400">Total Marks</dt>
                            <dd className="font-semibold text-slate-900 dark:text-white">
                                {formData.total_marks}
                                {formData.scoring_mode === 'qualifying_plus_merit' &&
                                formData.merit_total_marks
                                    ? ` (${formData.merit_total_marks} Merit)`
                                    : ''}
                            </dd>
                        </div>
                        {(formData.attempt_mode !== 'instant_only' || Number(formData.passing_marks) > 0) && (
                            <div>
                                <dt className="text-slate-400">Passing Marks</dt>
                                <dd className="font-semibold text-slate-900 dark:text-white">
                                    {Number(formData.passing_marks) > 0
                                        ? formData.passing_marks
                                        : '0 (Off)'}
                                </dd>
                            </div>
                        )}
                        {(formData.attempt_mode !== 'instant_only' || Number(formData.negative_marks) > 0) && (
                            <div>
                                <dt className="text-slate-400">Negative Marks</dt>
                                <dd className="font-semibold text-slate-900 dark:text-white">
                                    {Number(formData.negative_marks) > 0
                                        ? `-${formData.negative_marks}`
                                        : '0 (None)'}
                                </dd>
                            </div>
                        )}
                    </div>
                    <div>
                        <dt className="text-slate-400">Release Window</dt>
                        <dd className="font-medium">
                            {formData.release_date
                                ? new Date(formData.release_date).toLocaleString()
                                : 'Immediate'}
                        </dd>
                    </div>
                    <div>
                        <dt className="text-slate-400">Expiry Window</dt>
                        <dd className="font-medium">
                            {formData.expiry_date
                                ? new Date(formData.expiry_date).toLocaleString()
                                : 'No expiry'}
                        </dd>
                    </div>
                </dl>
            </div>

            {/* Card 3: Selected Questions */}
            <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Questions
                    </h3>
                    <button
                        type="button"
                        onClick={() => onGoToStep(3)}
                        className="min-h-[44px] px-2.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-lg inline-flex items-center gap-1 transition-all active:scale-95"
                    >
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                </div>
                <div className="py-2">
                    <p className="text-3xl font-bold text-slate-900 dark:text-white">
                        {formData.question_ids.length}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Questions ordered and ready for exam delivery.
                    </p>
                    {formData.sections.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                            {formData.sections.map(sec => (
                                <span
                                    key={sec.id}
                                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800"
                                >
                                    {sec.shortTitle}: {sec.questionIds.length} Qs
                                    {sec.role === 'qualifying' ? ' (Qualifying)' : ''}
                                </span>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>

        {/* Publish Readiness Panel */}
        <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
            <div className="flex items-center gap-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Publish Readiness
                </h3>
                <InfoHintPopover
                    title="Publish Readiness & Save Draft vs Publish"
                    purpose="Save Draft stores your test safely without showing it to students. Publish makes the test live—students see it ONLY when Category is Active + Parent Series is Published + Test is Published + Schedule Window is active."
                    studentVisibility="Draft tests stay hidden in CMS; live tests appear inside the Series page for students."
                    example="Save Draft while curating questions, then toggle Publish Test when all checks pass."
                    align="start"
                />
            </div>

            <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 p-4 rounded-xl space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div className="space-y-2">
                        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                            {!validation.fieldErrors.name && !validation.fieldErrors.series_id ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            ) : (
                                <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                            )}
                            <span>Test Information</span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                            {!validation.fieldErrors.duration_minutes &&
                            !validation.fieldErrors.learning_question_time_minutes ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            ) : (
                                <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                            )}
                            <span>
                                {formData.attempt_mode === 'instant_only'
                                    ? formData.learning_timer_mode === 'per_question'
                                        ? `Learning Timer (${formatLearningTimerBadge({
                                              mode: 'per_question',
                                              secondsPerQuestion: validation.parsed.learningQuestionTimeSeconds,
                                          })})`
                                        : 'Session Mode (Untimed Instant Learning)'
                                    : formData.attempt_mode === 'both'
                                      ? `Mock (${
                                            Number.isFinite(validation.parsed.durationMinutes)
                                                ? `${validation.parsed.durationMinutes}m`
                                                : '—'
                                        }) · Learn (${formatLearningTimerBadge({
                                            mode: formData.learning_timer_mode,
                                            secondsPerQuestion: validation.parsed.learningQuestionTimeSeconds,
                                        })})`
                                      : `Duration (${
                                            Number.isFinite(validation.parsed.durationMinutes)
                                                ? `${validation.parsed.durationMinutes}m`
                                                : '—'
                                        })`}
                            </span>
                        </div>
                    </div>
                    <div className="space-y-2">
                        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                            {!validation.fieldErrors.total_marks &&
                            !validation.fieldErrors.passing_marks &&
                            !validation.fieldErrors.negative_marks ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            ) : (
                                <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                            )}
                            <span>
                                Marking (
                                {Number.isFinite(validation.parsed.totalMarks)
                                    ? validation.parsed.totalMarks
                                    : '—'}
                                M · Pass{' '}
                                {Number.isFinite(validation.parsed.passingMarks)
                                    ? validation.parsed.passingMarks
                                    : '—'}
                                )
                            </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                            {validation.publishErrors.length === 0 ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                            ) : (
                                <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                            )}
                            <span>Questions ({formData.question_ids.length})</span>
                        </div>
                    </div>
                </div>

                {(validation.hasFieldErrors ||
                    validation.publishErrors.length > 0 ||
                    validation.warnings.length > 0) && (
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
                        {Object.values(validation.fieldErrors).map((msg, i) => (
                            <div
                                key={`r-fe-${i}`}
                                className="flex items-start gap-2 text-sm text-red-600 dark:text-red-400 font-medium"
                            >
                                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                <span>{msg}</span>
                            </div>
                        ))}
                        {validation.publishErrors.map((msg, i) => (
                            <div
                                key={`r-pe-${i}`}
                                className="flex items-start gap-2 text-sm text-red-600 dark:text-red-400 font-medium"
                            >
                                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                <span>{msg}</span>
                            </div>
                        ))}
                        {validation.warnings.map((msg, i) => (
                            <div
                                key={`r-warn-${i}`}
                                className="flex items-start gap-2 text-sm text-amber-600 dark:text-amber-400"
                            >
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                                <span>{msg}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div
                className={`flex items-center justify-between p-4 rounded-xl border ${
                    formData.is_published
                        ? 'bg-indigo-50 border-indigo-200 dark:bg-indigo-900/20 dark:border-indigo-800'
                        : 'bg-slate-50 border-slate-200 dark:bg-slate-900/50 dark:border-slate-700'
                }`}
            >
                <div>
                    <label
                        htmlFor="test-publish-toggle"
                        className="font-medium text-slate-900 dark:text-white flex items-center gap-2 cursor-pointer"
                    >
                        <span>Publish Test</span>
                        {!validation.canPublish && (
                            <AlertCircle className="w-4 h-4 text-amber-500" />
                        )}
                    </label>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        {!validation.canPublish
                            ? 'Cannot publish until all critical issues are resolved. You can still save as a Draft.'
                            : 'Ready to be visible to students.'}
                    </p>
                </div>
                <label
                    className={`relative inline-flex items-center min-h-[44px] min-w-[44px] justify-center ${
                        validation.canPublish || formData.is_published
                            ? 'cursor-pointer'
                            : 'cursor-not-allowed opacity-50'
                    }`}
                >
                    <input
                        id="test-publish-toggle"
                        name="is_published"
                        type="checkbox"
                        disabled={!validation.canPublish && !formData.is_published}
                        checked={formData.is_published}
                        onChange={e =>
                            setFormData(prev => ({
                                ...prev,
                                is_published: e.target.checked,
                            }))
                        }
                        className="sr-only peer"
                    />
                    <div className="relative w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-indigo-600" />
                </label>
            </div>
        </div>
    </section>
);
