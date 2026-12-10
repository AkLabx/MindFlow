import React, { useState } from 'react';
import { AlertCircle, BookOpen, Calendar, ChevronDown, Clock, SlidersHorizontal, Sparkles, Timer } from 'lucide-react';
import { InfoHintPopover } from '@/components/ui/InfoHintPopover';
import {
    LEARNING_TIMER_PRESETS_SECONDS,
    formatLearningTimerBadge,
    formatLearningTimerDuration,
    formatLearningTimerLongLabel,
    parseAdminMinutesToSeconds,
    secondsToAdminMinutesInput,
} from '@/features/mock-tests/utils/learningTimerPolicy';
import {
    ERROR_BORDER_CLASS,
    EXAM_PRESETS,
    INPUT_BASE_CLASS,
    VALID_BORDER_CLASS,
    isInstantOnlyAttemptMode,
    type ExamPreset,
    type FieldKey,
    type StepNumber,
    type TestBuilderValidation,
    type TestFormState,
} from './testBuilderTypesAndHelpers';

export interface TimingScheduleStepProps {
    formData: TestFormState;
    setFormData: React.Dispatch<React.SetStateAction<TestFormState>>;
    validation: TestBuilderValidation;
    showFieldError: (key: FieldKey, step: StepNumber) => boolean;
    markTouched: (key: FieldKey) => void;
    stepHeadingRef: React.RefObject<HTMLHeadingElement | null>;
    fieldRefs: React.MutableRefObject<Partial<Record<FieldKey, HTMLInputElement | HTMLSelectElement | null>>>;
    onApplyPreset: (preset: ExamPreset) => void;
    onNextStep: () => void;
}

export const TimingScheduleStep: React.FC<TimingScheduleStepProps> = ({
    formData,
    setFormData,
    validation,
    showFieldError,
    markTouched,
    stepHeadingRef,
    fieldRefs,
    onApplyPreset,
    onNextStep,
}) => {
    const isInstantOnly = isInstantOnlyAttemptMode(formData.attempt_mode);
    const isBothModes = formData.attempt_mode === 'both';
    const supportsLearningMode = isInstantOnly || isBothModes;
    const parsedLearningInput = parseAdminMinutesToSeconds(formData.learning_question_time_minutes);
    const activeLearningPolicy =
        formData.learning_timer_mode === 'per_question'
            ? {
                  mode: 'per_question' as const,
                  secondsPerQuestion: parsedLearningInput.valid ? parsedLearningInput.seconds : null,
              }
            : { mode: 'untimed' as const, secondsPerQuestion: null };
    const learningTimerBadgeLabel =
        activeLearningPolicy.mode === 'per_question' && activeLearningPolicy.secondsPerQuestion
            ? formatLearningTimerBadge(activeLearningPolicy)
            : 'Untimed Self-Paced';
    const [showOptionalInstantRules, setShowOptionalInstantRules] = useState(
        () => Number(formData.passing_marks) > 0 || Number(formData.negative_marks) > 0
    );

    return (
        <section className="max-w-4xl mx-auto bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700 pb-3">
                <div className="flex items-center gap-2">
                    {isInstantOnly ? (
                        <BookOpen className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                        <Clock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                    )}
                    <h2
                        ref={stepHeadingRef}
                        tabIndex={-1}
                        className="text-xl font-bold text-slate-900 dark:text-white outline-none"
                    >
                        {isInstantOnly
                            ? '2. Scoring & Schedule (Instant Learning)'
                            : '2. Timing, Marking & Schedule'}
                    </h2>
                </div>
                {isInstantOnly && (
                    <span
                        data-testid="instant-mode-untimed-pill"
                        className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60"
                    >
                        {learningTimerBadgeLabel}
                    </span>
                )}
            </div>

            <form
                id="step-2-form"
                noValidate
                onSubmit={e => {
                    e.preventDefault();
                    onNextStep();
                }}
                className="space-y-8"
            >
                {isInstantOnly ? (
                    <div
                        data-testid="instant-mode-timing-banner"
                        className="rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/25 border border-emerald-200 dark:border-emerald-800/60 p-4 space-y-3"
                    >
                        <div className="flex items-start justify-between gap-3 flex-wrap">
                            <div className="space-y-1">
                                <p className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                                    {formData.learning_timer_mode === 'per_question' && activeLearningPolicy.secondsPerQuestion
                                        ? `Fixed Per-Question Timer Active (${formatLearningTimerBadge(activeLearningPolicy)})`
                                        : 'Untimed Instant Learning Mode Active'}
                                </p>
                                <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                                    {formData.learning_timer_mode === 'per_question' && activeLearningPolicy.secondsPerQuestion
                                        ? `Each question gives ${formatLearningTimerDuration(activeLearningPolicy.secondsPerQuestion)} to answer before auto-locking as Time Up. Mock exam penalty and passing cutoff remain optional below.`
                                        : 'No per-question or overall countdown timer is active, and mock penalty/passing cutoff are off by default so learners can check solutions calmly.'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowOptionalInstantRules(v => !v)}
                                aria-expanded={showOptionalInstantRules}
                                data-testid="toggle-optional-instant-rules"
                                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-xs font-bold text-emerald-800 dark:text-emerald-200 inline-flex items-center gap-1.5 hover:bg-emerald-100/50 dark:hover:bg-emerald-900/40 transition-all active:scale-95 shrink-0"
                            >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                <span>
                                    {showOptionalInstantRules
                                        ? 'Hide Optional Cutoff / Penalty'
                                        : 'Customize Cutoff / Penalty (Optional)'}
                                </span>
                                <ChevronDown
                                    className={`w-3.5 h-3.5 transition-transform ${
                                        showOptionalInstantRules ? 'rotate-180' : ''
                                    }`}
                                />
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {isBothModes && (
                            <div
                                data-testid="both-modes-timing-note"
                                className="rounded-xl bg-violet-50/70 dark:bg-violet-950/25 border border-violet-200 dark:border-violet-800/60 px-4 py-3 text-xs text-violet-900 dark:text-violet-200 font-medium"
                            >
                                <strong>Both Modes Selected:</strong> Duration countdown, passing cutoff, and negative marking apply in <strong>Timed Mock Mode</strong>. <strong>Learning Mode</strong> uses{' '}
                                <strong>
                                    {activeLearningPolicy.mode === 'per_question' && activeLearningPolicy.secondsPerQuestion
                                        ? formatLearningTimerLongLabel(activeLearningPolicy)
                                        : 'No Timer (Untimed)'}
                                </strong>.
                            </div>
                        )}
                        {/* Preset Bar */}
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1 mr-1">
                                <Sparkles className="w-3.5 h-3.5 text-indigo-500" /> Exam Presets:
                                <InfoHintPopover
                                    title="Exam Presets"
                                    purpose="One-tap fills Duration, Total Marks, Passing Marks, and Negative Marking to match standard exam blueprints."
                                    example="Tap BPSC Prelims for 120m · 150M · Pass 95 · -0.33."
                                    align="start"
                                />
                            </span>
                            {EXAM_PRESETS.map(preset => (
                                <button
                                    key={preset.id}
                                    type="button"
                                    onClick={() => onApplyPreset(preset)}
                                    className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-indigo-50/60 dark:hover:bg-indigo-900/20 text-left transition-all active:scale-95 touch-manipulation scroll-mb-28"
                                >
                                    <span className="block text-xs font-bold text-slate-800 dark:text-slate-100">
                                        {preset.label}
                                    </span>
                                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                        {preset.summary}
                                    </span>
                                </button>
                            ))}
                        </div>
                    </>
                )}

                {supportsLearningMode && (
                    <fieldset
                        data-testid="learning-timer-policy-section"
                        className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 sm:p-5 space-y-4"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                                <Timer className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                                <legend className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                                    Learning Mode Timer Control
                                </legend>
                                <InfoHintPopover
                                    title="Learning Mode Timer Control"
                                    purpose="Control whether Learning Mode runs completely without any timer (Untimed) or gives a fixed countdown per question."
                                    studentVisibility="Displayed on test cards, mode chooser, instructions, and strictly enforced inside Learning Mode."
                                    example="Choose No Timer for calm conceptual revision, or 1.5m / Q for timed question drills."
                                    align="start"
                                />
                            </div>
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                {activeLearningPolicy.mode === 'per_question' && activeLearningPolicy.secondsPerQuestion
                                    ? `Current: ${formatLearningTimerBadge(activeLearningPolicy)}`
                                    : 'Current: No Timer (Untimed)'}
                            </span>
                        </div>

                        <div
                            role="radiogroup"
                            aria-label="Learning Mode Timer Policy"
                            className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                        >
                            {(
                                [
                                    {
                                        value: 'untimed',
                                        label: 'No Timer (Untimed)',
                                        hint: 'No per-question countdown & no overall time limit — calm self-paced study.',
                                        activeClasses:
                                            'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/20',
                                    },
                                    {
                                        value: 'per_question',
                                        label: 'Fixed Per-Question Timer',
                                        hint: 'Set exact minutes/seconds per question; unanswered timeout locks as Time Up.',
                                        activeClasses:
                                            'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/20',
                                    },
                                ] as const
                            ).map(opt => {
                                const isSelected = formData.learning_timer_mode === opt.value;
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        role="radio"
                                        aria-checked={isSelected}
                                        data-testid={`learning-timer-mode-${opt.value}`}
                                        onClick={() =>
                                            setFormData(prev => ({
                                                ...prev,
                                                learning_timer_mode: opt.value,
                                                learning_question_time_minutes:
                                                    opt.value === 'per_question' &&
                                                    (!prev.learning_question_time_minutes ||
                                                        !parseAdminMinutesToSeconds(prev.learning_question_time_minutes).valid)
                                                        ? '1'
                                                        : prev.learning_question_time_minutes,
                                            }))
                                        }
                                        className={`min-h-[56px] px-4 py-3 rounded-xl border text-left transition-all active:scale-95 touch-manipulation scroll-mb-28 flex flex-col justify-center ${
                                            isSelected
                                                ? opt.activeClasses
                                                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                                        }`}
                                    >
                                        <span className="text-xs sm:text-sm font-bold leading-snug">
                                            {opt.label}
                                        </span>
                                        <span
                                            className={`text-[11px] leading-tight mt-0.5 ${
                                                isSelected
                                                    ? 'text-white/90'
                                                    : 'text-slate-500 dark:text-slate-400'
                                            }`}
                                        >
                                            {opt.hint}
                                        </span>
                                    </button>
                                );
                            })}
                        </div>

                        {formData.learning_timer_mode === 'per_question' && (
                            <div className="space-y-3 pt-1">
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 mr-1">
                                        Quick Presets:
                                    </span>
                                    {LEARNING_TIMER_PRESETS_SECONDS.map(secs => {
                                        const presetMins = secondsToAdminMinutesInput(secs);
                                        const isActivePreset =
                                            parsedLearningInput.valid && parsedLearningInput.seconds === secs;
                                        return (
                                            <button
                                                key={secs}
                                                type="button"
                                                data-testid={`learning-timer-preset-${secs}`}
                                                onClick={() => {
                                                    markTouched('learning_question_time_minutes');
                                                    setFormData(prev => ({
                                                        ...prev,
                                                        learning_question_time_minutes: presetMins,
                                                    }));
                                                }}
                                                className={`min-h-[44px] px-3 py-1.5 rounded-xl border text-xs font-bold transition-all active:scale-95 touch-manipulation ${
                                                    isActivePreset
                                                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                                                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                                }`}
                                            >
                                                {secs < 60
                                                    ? `${secs}s (${presetMins}m)`
                                                    : formatLearningTimerDuration(secs)}
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="max-w-sm">
                                    <div className="flex items-center gap-1 mb-1">
                                        <label
                                            htmlFor="test-learning-question-minutes"
                                            className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                                        >
                                            Time per Question (mins) *
                                        </label>
                                        <InfoHintPopover
                                            title="Time per Question (Minutes)"
                                            purpose="Sets the countdown per question in minutes (supports decimals like 0.5 for 30s or 1.5 for 90s; range 0.25m to 30m)."
                                            example="Enter 2 for 2 minutes (120s) per question."
                                            align="start"
                                        />
                                    </div>
                                    <div className="flex items-center gap-2.5">
                                        <input
                                            ref={el => {
                                                fieldRefs.current.learning_question_time_minutes = el;
                                            }}
                                            id="test-learning-question-minutes"
                                            data-testid="learning-question-minutes-input"
                                            name="learning_question_time_minutes"
                                            type="number"
                                            inputMode="decimal"
                                            min="0.25"
                                            max="30"
                                            step="0.5"
                                            required
                                            value={formData.learning_question_time_minutes}
                                            onChange={e =>
                                                setFormData(prev => ({
                                                    ...prev,
                                                    learning_question_time_minutes: e.target.value,
                                                }))
                                            }
                                            onBlur={() => markTouched('learning_question_time_minutes')}
                                            aria-invalid={
                                                showFieldError('learning_question_time_minutes', 2)
                                                    ? 'true'
                                                    : 'false'
                                            }
                                            aria-describedby={
                                                showFieldError('learning_question_time_minutes', 2)
                                                    ? 'test-learning-question-minutes-error'
                                                    : 'test-learning-question-minutes-preview'
                                            }
                                            className={`${INPUT_BASE_CLASS} ${
                                                showFieldError('learning_question_time_minutes', 2)
                                                    ? ERROR_BORDER_CLASS
                                                    : VALID_BORDER_CLASS
                                            }`}
                                        />
                                        {parsedLearningInput.valid && parsedLearningInput.seconds && (
                                            <span
                                                id="test-learning-question-minutes-preview"
                                                className="px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 text-xs font-bold whitespace-nowrap"
                                            >
                                                = {parsedLearningInput.seconds}s / Q
                                            </span>
                                        )}
                                    </div>
                                    {showFieldError('learning_question_time_minutes', 2) && (
                                        <p
                                            id="test-learning-question-minutes-error"
                                            role="alert"
                                            className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1"
                                        >
                                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                            <span>{validation.fieldErrors.learning_question_time_minutes}</span>
                                        </p>
                                    )}
                                </div>
                            </div>
                        )}
                    </fieldset>
                )}

                <fieldset className="space-y-4">
                    <legend className="text-base font-bold text-slate-800 dark:text-slate-200 pb-1">
                        {isInstantOnly ? 'Scoring Configuration' : 'Timing & Marking Scheme'}
                    </legend>

                    <div
                        className={`grid grid-cols-1 gap-4 ${
                            isInstantOnly
                                ? showOptionalInstantRules
                                    ? 'sm:grid-cols-3'
                                    : 'sm:grid-cols-2 max-w-2xl'
                                : 'sm:grid-cols-2 lg:grid-cols-4'
                        }`}
                    >
                        {!isInstantOnly && (
                            <div>
                                <div className="flex items-center gap-1 mb-1">
                                    <label
                                        htmlFor="test-duration"
                                        className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                                    >
                                        Duration (mins) *
                                    </label>
                                    <InfoHintPopover
                                        title="Duration (Minutes)"
                                        purpose="Total countdown time allowed for the CBT exam runner before auto-submission."
                                        studentVisibility="Shown on test instructions and the live CBT countdown timer."
                                        example="120 for a 2-hour BPSC full mock."
                                        align="start"
                                    />
                                </div>
                                <input
                                    ref={el => {
                                        fieldRefs.current.duration_minutes = el;
                                    }}
                                    id="test-duration"
                                    name="duration_minutes"
                                    type="number"
                                    inputMode="numeric"
                                    min="1"
                                    step="1"
                                    required
                                    value={formData.duration_minutes}
                                    onChange={e =>
                                        setFormData(prev => ({
                                            ...prev,
                                            duration_minutes: e.target.value,
                                        }))
                                    }
                                    onBlur={() => markTouched('duration_minutes')}
                                    aria-invalid={
                                        showFieldError('duration_minutes', 2) ? 'true' : 'false'
                                    }
                                    aria-describedby={
                                        showFieldError('duration_minutes', 2)
                                            ? 'test-duration-error'
                                            : undefined
                                    }
                                    className={`${INPUT_BASE_CLASS} ${
                                        showFieldError('duration_minutes', 2)
                                            ? ERROR_BORDER_CLASS
                                            : VALID_BORDER_CLASS
                                    }`}
                                />
                                {showFieldError('duration_minutes', 2) && (
                                    <p
                                        id="test-duration-error"
                                        className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1"
                                    >
                                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                        <span>{validation.fieldErrors.duration_minutes}</span>
                                    </p>
                                )}
                            </div>
                        )}

                        <div>
                            <div className="flex items-center justify-between gap-1 mb-1">
                                <div className="flex items-center gap-1">
                                    <label
                                        htmlFor="test-total-marks"
                                        className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                                    >
                                        Total Marks *
                                    </label>
                                    <InfoHintPopover
                                        title="Total Marks"
                                        purpose="Maximum possible score for the test. Marks per question = Total Marks ÷ Question Count."
                                        studentVisibility="Shown on test card, instructions, and final Scorecard."
                                        example="150 marks for 150 questions (1 mark each)."
                                        align="start"
                                    />
                                </div>
                                {formData.question_ids.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setFormData(prev => ({
                                                ...prev,
                                                total_marks: String(prev.question_ids.length),
                                            }))
                                        }
                                        className="min-h-[44px] px-2 text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline active:scale-95"
                                    >
                                        Match {formData.question_ids.length} Qs
                                    </button>
                                )}
                            </div>
                            <input
                                ref={el => {
                                    fieldRefs.current.total_marks = el;
                                }}
                                id="test-total-marks"
                                name="total_marks"
                                type="number"
                                inputMode="decimal"
                                min="0.01"
                                step="any"
                                required
                                value={formData.total_marks}
                                onChange={e =>
                                    setFormData(prev => ({
                                        ...prev,
                                        total_marks: e.target.value,
                                    }))
                                }
                                onBlur={() => markTouched('total_marks')}
                                aria-invalid={showFieldError('total_marks', 2) ? 'true' : 'false'}
                                aria-describedby={
                                    showFieldError('total_marks', 2)
                                        ? 'test-total-marks-error'
                                        : undefined
                                }
                                className={`${INPUT_BASE_CLASS} ${
                                    showFieldError('total_marks', 2)
                                        ? ERROR_BORDER_CLASS
                                        : VALID_BORDER_CLASS
                                }`}
                            />
                            {showFieldError('total_marks', 2) && (
                                <p
                                    id="test-total-marks-error"
                                    className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1"
                                >
                                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                    <span>{validation.fieldErrors.total_marks}</span>
                                </p>
                            )}
                        </div>

                        {(!isInstantOnly || showOptionalInstantRules) && (
                            <>
                                <div>
                                    <div className="flex items-center justify-between gap-1 mb-1">
                                        <div className="flex items-center gap-1">
                                            <label
                                                htmlFor="test-passing-marks"
                                                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                                            >
                                                Passing Marks {!isInstantOnly && '*'}
                                            </label>
                                            <InfoHintPopover
                                                title="Passing Marks"
                                                purpose="Cutoff score (between 0 and Total Marks) used to mark Pass/Fail status on student scorecards. Set 0 to disable cutoff."
                                                studentVisibility="Displayed on the test overview and result verdict."
                                                example="95 out of 150 for BPSC Prelims."
                                                align="center"
                                            />
                                        </div>
                                        {Number(formData.passing_marks) > 0 && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setFormData(prev => ({ ...prev, passing_marks: '0' }))
                                                }
                                                className="min-h-[44px] px-2 text-[11px] font-semibold text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400"
                                            >
                                                Off (0)
                                            </button>
                                        )}
                                    </div>
                                    <input
                                        ref={el => {
                                            fieldRefs.current.passing_marks = el;
                                        }}
                                        id="test-passing-marks"
                                        name="passing_marks"
                                        type="number"
                                        inputMode="decimal"
                                        min="0"
                                        step="any"
                                        required={!isInstantOnly}
                                        value={formData.passing_marks}
                                        onChange={e =>
                                            setFormData(prev => ({
                                                ...prev,
                                                passing_marks: e.target.value,
                                            }))
                                        }
                                        onBlur={() => markTouched('passing_marks')}
                                        aria-invalid={
                                            showFieldError('passing_marks', 2) ? 'true' : 'false'
                                        }
                                        aria-describedby={
                                            showFieldError('passing_marks', 2)
                                                ? 'test-passing-marks-error'
                                                : undefined
                                        }
                                        className={`${INPUT_BASE_CLASS} ${
                                            showFieldError('passing_marks', 2)
                                                ? ERROR_BORDER_CLASS
                                                : VALID_BORDER_CLASS
                                        }`}
                                    />
                                    {showFieldError('passing_marks', 2) && (
                                        <p
                                            id="test-passing-marks-error"
                                            className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1"
                                        >
                                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                            <span>{validation.fieldErrors.passing_marks}</span>
                                        </p>
                                    )}
                                </div>

                                <div>
                                    <div className="flex items-center justify-between gap-1 mb-1">
                                        <div className="flex items-center gap-1">
                                            <label
                                                htmlFor="test-negative-marks"
                                                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                                            >
                                                Negative Marks {!isInstantOnly && '*'}
                                            </label>
                                            <InfoHintPopover
                                                title="Negative Marking"
                                                purpose="Marks deducted per wrong answer (set 0 for no negative marking)."
                                                studentVisibility="Displayed on test details and deducted automatically during scoring."
                                                example="0.33 for 1/3rd penalty or 0.25 for 1/4th penalty."
                                                align="end"
                                            />
                                        </div>
                                        {Number(formData.negative_marks) > 0 && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setFormData(prev => ({ ...prev, negative_marks: '0' }))
                                                }
                                                className="min-h-[44px] px-2 text-[11px] font-semibold text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400"
                                            >
                                                None (0)
                                            </button>
                                        )}
                                    </div>
                                    <input
                                        ref={el => {
                                            fieldRefs.current.negative_marks = el;
                                        }}
                                        id="test-negative-marks"
                                        name="negative_marks"
                                        type="number"
                                        inputMode="decimal"
                                        min="0"
                                        step="0.01"
                                        required={!isInstantOnly}
                                        value={formData.negative_marks}
                                        onChange={e =>
                                            setFormData(prev => ({
                                                ...prev,
                                                negative_marks: e.target.value,
                                            }))
                                        }
                                        onBlur={() => markTouched('negative_marks')}
                                        aria-invalid={
                                            showFieldError('negative_marks', 2) ? 'true' : 'false'
                                        }
                                        aria-describedby={
                                            showFieldError('negative_marks', 2)
                                                ? 'test-negative-marks-error'
                                                : undefined
                                        }
                                        className={`${INPUT_BASE_CLASS} ${
                                            showFieldError('negative_marks', 2)
                                                ? ERROR_BORDER_CLASS
                                                : VALID_BORDER_CLASS
                                        }`}
                                    />
                                    {showFieldError('negative_marks', 2) && (
                                        <p
                                            id="test-negative-marks-error"
                                            className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1"
                                        >
                                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                            <span>{validation.fieldErrors.negative_marks}</span>
                                        </p>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                </fieldset>

                <fieldset className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-700">
                    <legend className="text-base font-bold text-slate-800 dark:text-slate-200 pb-1">
                        Paper Evaluation Blueprint (Standard vs Qualifying + Merit)
                    </legend>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label
                                htmlFor="test-scoring-mode"
                                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                            >
                                Scoring Mode
                            </label>
                            <select
                                id="test-scoring-mode"
                                data-testid="scoring-mode-select"
                                value={formData.scoring_mode}
                                onChange={e => {
                                    const nextMode =
                                        e.target.value === 'qualifying_plus_merit'
                                            ? 'qualifying_plus_merit'
                                            : 'standard';
                                    setFormData(prev => ({
                                        ...prev,
                                        scoring_mode: nextMode,
                                        merit_total_marks:
                                            nextMode === 'qualifying_plus_merit' && !prev.merit_total_marks
                                                ? '120'
                                                : nextMode === 'standard'
                                                  ? ''
                                                  : prev.merit_total_marks,
                                    }));
                                }}
                                className={`${INPUT_BASE_CLASS} ${VALID_BORDER_CLASS}`}
                            >
                                <option value="standard">Standard (All Parts Count in Score)</option>
                                <option value="qualifying_plus_merit">
                                    Qualifying + Merit (BPSC TRE: Part-I Qualifying, II+III Merit)
                                </option>
                            </select>
                        </div>

                        {formData.scoring_mode === 'qualifying_plus_merit' && (
                            <div>
                                <div className="flex items-center gap-1 mb-1">
                                    <label
                                        htmlFor="test-merit-total-marks"
                                        className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                                    >
                                        Merit Total Marks *
                                    </label>
                                    <InfoHintPopover
                                        title="Merit Total Marks"
                                        purpose="Maximum merit score counted for rank & leaderboard (excludes Qualifying Part-I marks)."
                                        example="120 Merit Marks (Part-II 40 + Part-III 80) out of 150 Paper Marks for BPSC TRE."
                                        align="end"
                                    />
                                </div>
                                <input
                                    ref={el => {
                                        fieldRefs.current.merit_total_marks = el;
                                    }}
                                    id="test-merit-total-marks"
                                    name="merit_total_marks"
                                    type="number"
                                    inputMode="decimal"
                                    min="1"
                                    step="any"
                                    value={formData.merit_total_marks}
                                    onChange={e =>
                                        setFormData(prev => ({
                                            ...prev,
                                            merit_total_marks: e.target.value,
                                        }))
                                    }
                                    onBlur={() => markTouched('merit_total_marks')}
                                    aria-invalid={showFieldError('merit_total_marks', 2) ? 'true' : 'false'}
                                    className={`${INPUT_BASE_CLASS} ${
                                        showFieldError('merit_total_marks', 2)
                                            ? ERROR_BORDER_CLASS
                                            : VALID_BORDER_CLASS
                                    }`}
                                />
                                {showFieldError('merit_total_marks', 2) && (
                                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1">
                                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                        <span>{validation.fieldErrors.merit_total_marks}</span>
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                </fieldset>

            <fieldset className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-700">
                <legend className="text-base font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-slate-500" />
                    <span>Schedule Window (Optional)</span>
                </legend>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-1">
                                <label
                                    htmlFor="test-release-date"
                                    className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                                >
                                    Release Date
                                </label>
                                <InfoHintPopover
                                    title="Release Date (Schedule Window)"
                                    purpose="Optional date/time when a Published test opens to students. Leave blank for immediate access."
                                    studentVisibility="Before Release Date, published tests are locked/hidden outside their schedule window."
                                    align="start"
                                />
                            </div>
                            {formData.release_date && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setFormData(prev => ({ ...prev, release_date: '' }))
                                    }
                                    className="min-h-[44px] px-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline active:scale-95 touch-manipulation scroll-mb-28"
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                        <input
                            ref={el => {
                                fieldRefs.current.release_date = el;
                            }}
                            id="test-release-date"
                            name="release_date"
                            type="datetime-local"
                            value={formData.release_date}
                            onChange={e =>
                                setFormData(prev => ({
                                    ...prev,
                                    release_date: e.target.value,
                                }))
                            }
                            onBlur={() => markTouched('release_date')}
                            aria-invalid={
                                showFieldError('release_date', 2) ? 'true' : 'false'
                            }
                            className={`${INPUT_BASE_CLASS} ${
                                showFieldError('release_date', 2)
                                    ? ERROR_BORDER_CLASS
                                    : VALID_BORDER_CLASS
                            }`}
                        />
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                            Leave blank to make available immediately once published.
                        </p>
                    </div>

                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <div className="flex items-center gap-1">
                                <label
                                    htmlFor="test-expiry-date"
                                    className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                                >
                                    Expiry Date
                                </label>
                                <InfoHintPopover
                                    title="Expiry Date"
                                    purpose="Optional cutoff timestamp (must be after Release Date) when new student attempts close."
                                    studentVisibility="After Expiry Date, students can no longer start new attempts."
                                    align="end"
                                />
                            </div>
                            {formData.expiry_date && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        setFormData(prev => ({ ...prev, expiry_date: '' }))
                                    }
                                    className="min-h-[44px] px-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline active:scale-95 touch-manipulation scroll-mb-28"
                                >
                                    Clear
                                </button>
                            )}
                        </div>
                        <input
                            ref={el => {
                                fieldRefs.current.expiry_date = el;
                            }}
                            id="test-expiry-date"
                            name="expiry_date"
                            type="datetime-local"
                            value={formData.expiry_date}
                            onChange={e =>
                                setFormData(prev => ({
                                    ...prev,
                                    expiry_date: e.target.value,
                                }))
                            }
                            onBlur={() => markTouched('expiry_date')}
                            aria-invalid={showFieldError('expiry_date', 2) ? 'true' : 'false'}
                            aria-describedby={
                                showFieldError('expiry_date', 2)
                                    ? 'test-expiry-date-error'
                                    : undefined
                            }
                            className={`${INPUT_BASE_CLASS} ${
                                showFieldError('expiry_date', 2)
                                    ? ERROR_BORDER_CLASS
                                    : VALID_BORDER_CLASS
                            }`}
                        />
                        {showFieldError('expiry_date', 2) ? (
                            <p
                                id="test-expiry-date-error"
                                className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1"
                            >
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{validation.fieldErrors.expiry_date}</span>
                            </p>
                        ) : (
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                                Optional cutoff after which new attempts are closed.
                            </p>
                        )}
                    </div>
                </div>

                {/* Demo Access & Live Test Strip Controls */}
                <div className="pt-4 border-t border-slate-100 dark:border-slate-700/60 space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div className="flex items-center justify-between p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-800/50">
                            <div>
                                <label
                                    htmlFor="test-free-demo-toggle"
                                    className="font-bold text-sm text-slate-900 dark:text-white cursor-pointer"
                                >
                                    Free Demo Test
                                </label>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    Always unlocked in paid series for previewing.
                                </p>
                            </div>
                            <label className="relative inline-flex items-center min-h-[44px] min-w-[44px] justify-center cursor-pointer">
                                <input
                                    id="test-free-demo-toggle"
                                    name="is_free_demo"
                                    type="checkbox"
                                    checked={formData.is_free_demo}
                                    onChange={e =>
                                        setFormData(prev => ({
                                            ...prev,
                                            is_free_demo: e.target.checked,
                                        }))
                                    }
                                    className="sr-only peer"
                                />
                                <div className="relative w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-emerald-300 dark:peer-focus:ring-emerald-800 rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-emerald-600" />
                            </label>
                        </div>

                        <div className="flex items-center justify-between p-4 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/70 dark:border-rose-800/50">
                            <div>
                                <label
                                    htmlFor="test-live-toggle"
                                    className="font-bold text-sm text-slate-900 dark:text-white cursor-pointer"
                                >
                                    Feature in Live Test Strip
                                </label>
                                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                    Highlights test inside the bottom Live Test drawer.
                                </p>
                            </div>
                            <label className="relative inline-flex items-center min-h-[44px] min-w-[44px] justify-center cursor-pointer">
                                <input
                                    id="test-live-toggle"
                                    name="is_live"
                                    type="checkbox"
                                    checked={formData.is_live}
                                    onChange={e =>
                                        setFormData(prev => ({
                                            ...prev,
                                            is_live: e.target.checked,
                                        }))
                                    }
                                    className="sr-only peer"
                                />
                                <div className="relative w-11 h-6 bg-slate-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-rose-300 dark:peer-focus:ring-rose-800 rounded-full peer dark:bg-slate-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-slate-600 peer-checked:bg-rose-600" />
                            </label>
                        </div>
                    </div>

                    {formData.is_live && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-rose-50/40 dark:bg-rose-950/15 border border-rose-200/60 dark:border-rose-800/40">
                            <div>
                                <label
                                    htmlFor="test-live-start-at"
                                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                                >
                                    Live Window Start (Optional)
                                </label>
                                <input
                                    id="test-live-start-at"
                                    type="datetime-local"
                                    value={formData.live_start_at}
                                    onChange={e =>
                                        setFormData(prev => ({
                                            ...prev,
                                            live_start_at: e.target.value,
                                        }))
                                    }
                                    className={`${INPUT_BASE_CLASS} ${VALID_BORDER_CLASS}`}
                                />
                            </div>
                            <div>
                                <label
                                    htmlFor="test-live-end-at"
                                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1"
                                >
                                    Live Window End (Optional)
                                </label>
                                <input
                                    ref={el => {
                                        fieldRefs.current.live_end_at = el;
                                    }}
                                    id="test-live-end-at"
                                    type="datetime-local"
                                    value={formData.live_end_at}
                                    onChange={e =>
                                        setFormData(prev => ({
                                            ...prev,
                                            live_end_at: e.target.value,
                                        }))
                                    }
                                    onBlur={() => markTouched('live_end_at')}
                                    aria-invalid={showFieldError('live_end_at', 2) ? 'true' : 'false'}
                                    aria-describedby={
                                        showFieldError('live_end_at', 2)
                                            ? 'test-live-end-error'
                                            : undefined
                                    }
                                    className={`${INPUT_BASE_CLASS} ${
                                        showFieldError('live_end_at', 2)
                                            ? ERROR_BORDER_CLASS
                                            : VALID_BORDER_CLASS
                                    }`}
                                />
                                {showFieldError('live_end_at', 2) && (
                                    <p
                                        id="test-live-end-error"
                                        className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1"
                                    >
                                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                        <span>{validation.fieldErrors.live_end_at}</span>
                                    </p>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </fieldset>
        </form>
    </section>
    );
};
