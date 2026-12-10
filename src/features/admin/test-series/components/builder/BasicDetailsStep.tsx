import React from 'react';
import { AlertCircle, FileText } from 'lucide-react';
import { InfoHintPopover } from '@/components/ui/InfoHintPopover';
import { normalizeShiftSlot, type ShiftSlot } from '@/features/mock-tests/utils/shiftMetadata';
import {
    ERROR_BORDER_CLASS,
    INPUT_BASE_CLASS,
    VALID_BORDER_CLASS,
    applySeriesDefaultsToTestForm,
    type FieldKey,
    type StepNumber,
    type TestBuilderValidation,
    type TestFormState,
} from './testBuilderTypesAndHelpers';

export interface BasicDetailsStepProps {
    formData: TestFormState;
    setFormData: React.Dispatch<React.SetStateAction<TestFormState>>;
    isEditMode: boolean;
    series: any[];
    seriesLoading: boolean;
    groupedSeries: [string, any[]][];
    validation: TestBuilderValidation;
    showFieldError: (key: FieldKey, step: StepNumber) => boolean;
    markTouched: (key: FieldKey) => void;
    stepHeadingRef: React.RefObject<HTMLHeadingElement | null>;
    fieldRefs: React.MutableRefObject<Partial<Record<FieldKey, HTMLInputElement | HTMLSelectElement | null>>>;
    onNextStep: () => void;
}

export const BasicDetailsStep: React.FC<BasicDetailsStepProps> = ({
    formData,
    setFormData,
    isEditMode,
    series,
    seriesLoading,
    groupedSeries,
    validation,
    showFieldError,
    markTouched,
    stepHeadingRef,
    fieldRefs,
    onNextStep,
}) => (
    <section className="max-w-4xl mx-auto bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-700 pb-3">
            <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <h2
                ref={stepHeadingRef}
                tabIndex={-1}
                className="text-xl font-bold text-slate-900 dark:text-white outline-none"
            >
                1. Basic Details &amp; Classification
            </h2>
        </div>

        <form
            id="step-1-form"
            noValidate
            onSubmit={e => {
                e.preventDefault();
                onNextStep();
            }}
            className="space-y-6"
        >
            <fieldset className="space-y-5">
                <legend className="sr-only">Basic Details &amp; Classification</legend>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                        <div className="flex items-center gap-1 mb-1">
                            <label
                                htmlFor="test-name"
                                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                            >
                                Test Name *
                            </label>
                            <InfoHintPopover
                                title="Test Name"
                                purpose="Official title of this mock test."
                                studentVisibility="Shown on Test Series cards, CBT Exam Runner header, and Scorecards."
                                example="70th BPSC Full Length Mock 01"
                                align="start"
                            />
                        </div>
                        <input
                            ref={el => {
                                fieldRefs.current.name = el;
                            }}
                            id="test-name"
                            name="name"
                            type="text"
                            required
                            value={formData.name}
                            onChange={e =>
                                setFormData(prev => ({ ...prev, name: e.target.value }))
                            }
                            onBlur={() => markTouched('name')}
                            aria-invalid={showFieldError('name', 1) ? 'true' : 'false'}
                            aria-describedby={
                                showFieldError('name', 1) ? 'test-name-error' : undefined
                            }
                            placeholder="e.g. 70th BPSC Full Length Mock 01"
                            className={`${INPUT_BASE_CLASS} ${
                                showFieldError('name', 1) ? ERROR_BORDER_CLASS : VALID_BORDER_CLASS
                            }`}
                        />
                        {showFieldError('name', 1) && (
                            <p
                                id="test-name-error"
                                className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1"
                            >
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{validation.fieldErrors.name}</span>
                            </p>
                        )}
                    </div>

                    <div>
                        <div className="flex items-center gap-1 mb-1">
                            <label
                                htmlFor="test-series"
                                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                            >
                                Series *
                            </label>
                            <InfoHintPopover
                                title="Parent Test Series"
                                purpose="Places this mock test inside a specific Test Series (grouped by Exam Category)."
                                studentVisibility="The test appears inside this Series detail page once both Series and Test are published."
                                example="Choose 'BPSC -> 70th BPSC Prelims Series'."
                                align="start"
                            />
                        </div>
                        <select
                            ref={el => {
                                fieldRefs.current.series_id = el;
                            }}
                            id="test-series"
                            name="series_id"
                            required
                            disabled={seriesLoading}
                            value={formData.series_id}
                            onChange={e => {
                                const nextSeriesId = e.target.value;
                                const matchedSeries = series.find(s => s.id === nextSeriesId);
                                setFormData(prev =>
                                    !isEditMode && matchedSeries
                                        ? applySeriesDefaultsToTestForm(prev, matchedSeries, {
                                              series_id: nextSeriesId,
                                          })
                                        : { ...prev, series_id: nextSeriesId }
                                );
                            }}
                            onBlur={() => markTouched('series_id')}
                            aria-invalid={showFieldError('series_id', 1) ? 'true' : 'false'}
                            aria-describedby={
                                showFieldError('series_id', 1) ? 'test-series-error' : undefined
                            }
                            className={`${INPUT_BASE_CLASS} ${
                                showFieldError('series_id', 1) ? ERROR_BORDER_CLASS : VALID_BORDER_CLASS
                            }`}
                        >
                            <option value="" disabled>
                                {seriesLoading ? 'Loading test series...' : 'Select a test series'}
                            </option>
                            {groupedSeries.map(([categoryName, items]) => (
                                <optgroup key={categoryName} label={categoryName}>
                                    {items.map(s => (
                                        <option key={s.id} value={s.id}>
                                            {s.name}
                                        </option>
                                    ))}
                                </optgroup>
                            ))}
                        </select>
                        {!seriesLoading && series.length === 0 && (
                            <p className="mt-1.5 text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                    No Test Series found. Create a Test Series in the Series tab first.
                                </span>
                            </p>
                        )}
                        {showFieldError('series_id', 1) && (
                            <p
                                id="test-series-error"
                                className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1"
                            >
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>{validation.fieldErrors.series_id}</span>
                            </p>
                        )}
                    </div>
                </div>

                <div>
                    <label
                        htmlFor="test-description"
                        className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                        Description
                    </label>
                    <textarea
                        id="test-description"
                        name="description"
                        rows={4}
                        value={formData.description}
                        onChange={e =>
                            setFormData(prev => ({ ...prev, description: e.target.value }))
                        }
                        placeholder="Syllabus coverage, instructions, or difficulty note shown to students..."
                        className={`${INPUT_BASE_CLASS} ${VALID_BORDER_CLASS}`}
                    />
                </div>

                <div className="max-w-xs">
                    <div className="flex items-center gap-1 mb-1">
                        <label
                            htmlFor="test-display-order"
                            className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                        >
                            Display Order
                        </label>
                        <InfoHintPopover
                            title="Display Order"
                            purpose="Sort position of this test within its Test Series (whole number 0 or higher)."
                            studentVisibility="Lower numbers appear higher in the student's series test list."
                            example="Use 1 for Mock 01, 2 for Mock 02."
                            align="start"
                        />
                    </div>
                    <input
                        ref={el => {
                            fieldRefs.current.display_order = el;
                        }}
                        id="test-display-order"
                        name="display_order"
                        type="number"
                        inputMode="numeric"
                        min="0"
                        step="1"
                        value={formData.display_order}
                        onChange={e =>
                            setFormData(prev => ({ ...prev, display_order: e.target.value }))
                        }
                        onBlur={() => markTouched('display_order')}
                        aria-invalid={showFieldError('display_order', 1) ? 'true' : 'false'}
                        aria-describedby={
                            showFieldError('display_order', 1)
                                ? 'test-display-order-error'
                                : undefined
                        }
                        className={`${INPUT_BASE_CLASS} ${
                            showFieldError('display_order', 1)
                                ? ERROR_BORDER_CLASS
                                : VALID_BORDER_CLASS
                        }`}
                    />
                    {showFieldError('display_order', 1) && (
                        <p
                            id="test-display-order-error"
                            className="mt-1.5 text-xs text-red-600 dark:text-red-400 flex items-center gap-1"
                        >
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{validation.fieldErrors.display_order}</span>
                        </p>
                    )}
                </div>

                <div>
                    <div className="flex items-center gap-1 mb-1">
                        <span className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                            Test Source Type
                        </span>
                        <InfoHintPopover
                            title="Test Source Type (Expert Mock vs PYQ)"
                            purpose="Identifies whether this paper is an Expert Curated Mock or a Previous Year Paper (PYQ). Automatically defaults from the parent Test Series when creating a new test."
                            studentVisibility="Displays a PYQ Paper or Expert Mock badge on test cards and routes the test into the matching hub section."
                            example="Select Previous Year Paper (PYQ) for an authentic 69th BPSC Prelims paper."
                            align="start"
                        />
                    </div>
                    <div
                        role="group"
                        aria-label="Test Source Type"
                        className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                    >
                        {(
                            [
                                { value: 'MOCK', label: 'Expert Mock' },
                                { value: 'PYQ', label: 'Previous Year Paper (PYQ)' },
                            ] as const
                        ).map(opt => {
                            const isSelected = formData.test_type === opt.value;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    aria-pressed={isSelected}
                                    onClick={() =>
                                        setFormData(prev => ({ ...prev, test_type: opt.value }))
                                    }
                                    className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs font-bold transition-all active:scale-95 touch-manipulation scroll-mb-28 text-center ${
                                        isSelected
                                            ? opt.value === 'PYQ'
                                                ? 'bg-teal-600 text-white border-teal-600 shadow-sm shadow-teal-600/20'
                                                : 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/20'
                                            : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                                    }`}
                                >
                                    {opt.label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div>
                    <div className="flex items-center gap-1 mb-1.5">
                        <span className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                            Student Attempt Mode
                        </span>
                        <InfoHintPopover
                            title="Student Attempt Mode"
                            purpose="Controls whether candidates take a standard timed exam, practice in Instant Answer Learning Mode with live answer locking & explanations, or choose and switch between both."
                            studentVisibility="Defaults to your Test Series policy. When 'Both Modes' is selected, students keep independent Mock & Learning progress and can switch anytime."
                            example="Select Both Modes to let learners choose between Timed Exam and Instant Answer practice."
                            align="start"
                        />
                    </div>
                    <div
                        role="radiogroup"
                        aria-label="Student Attempt Mode"
                        className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
                    >
                        {(
                            [
                                {
                                    value: 'mock_only',
                                    label: 'Mock Test Mode Only',
                                    hint: 'Standard timed CBT; score & solutions after submission',
                                    activeClasses:
                                        'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/20',
                                },
                                {
                                    value: 'instant_only',
                                    label: 'Instant Answer Mode Only',
                                    hint: 'Instant check & explanation · set Untimed or Per-Q timer in Step 2',
                                    activeClasses:
                                        'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-600/20',
                                },
                                {
                                    value: 'both',
                                    label: 'Both Modes (Student Chooses)',
                                    hint: 'Timed Mock + Learning Mode (Untimed or Fixed Per-Q timer)',
                                    activeClasses:
                                        'bg-violet-600 text-white border-violet-600 shadow-sm shadow-violet-600/20',
                                },
                            ] as const
                        ).map(opt => {
                            const isSelected = formData.attempt_mode === opt.value;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    role="radio"
                                    aria-checked={isSelected}
                                    data-testid={`admin-attempt-mode-${opt.value}`}
                                    onClick={() =>
                                        setFormData(prev => {
                                            const nextMode = opt.value;
                                            if (nextMode === 'instant_only') {
                                                return {
                                                    ...prev,
                                                    attempt_mode: nextMode,
                                                    duration_minutes: '0',
                                                    passing_marks: '0',
                                                    negative_marks: '0',
                                                };
                                            }
                                            return {
                                                ...prev,
                                                attempt_mode: nextMode,
                                                duration_minutes:
                                                    !prev.duration_minutes ||
                                                    Number(prev.duration_minutes) <= 0
                                                        ? '60'
                                                        : prev.duration_minutes,
                                                passing_marks:
                                                    prev.attempt_mode === 'instant_only' &&
                                                    Number(prev.passing_marks) === 0
                                                        ? '33'
                                                        : prev.passing_marks,
                                                negative_marks:
                                                    prev.attempt_mode === 'instant_only' &&
                                                    Number(prev.negative_marks) === 0
                                                        ? '0.25'
                                                        : prev.negative_marks,
                                            };
                                        })
                                    }
                                    className={`min-h-[56px] px-3.5 py-2.5 rounded-xl border text-left transition-all active:scale-95 touch-manipulation scroll-mb-28 flex flex-col justify-center ${
                                        isSelected
                                            ? opt.activeClasses
                                            : 'bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                                    }`}
                                >
                                    <span className="text-xs font-bold leading-snug">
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
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                        <div className="flex items-center gap-1 mb-1">
                            <label
                                htmlFor="test-shift-slot"
                                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                            >
                                Shift Slot (Optional)
                            </label>
                            <InfoHintPopover
                                title="Exam Shift Slot"
                                purpose="Optional shift classification (Morning, Afternoon, or Evening) used for PYQ shift badges and sorting."
                                studentVisibility="Shown as a clean shift pill on PYQ paper cards."
                                example="Select Morning for Shift-1 (09:00 AM - 10:00 AM)."
                                align="start"
                            />
                        </div>
                        <select
                            id="test-shift-slot"
                            name="shift_slot"
                            value={formData.shift_slot}
                            onChange={e =>
                                setFormData(prev => ({
                                    ...prev,
                                    shift_slot: (normalizeShiftSlot(e.target.value) ?? '') as ShiftSlot | '',
                                }))
                            }
                            className={`${INPUT_BASE_CLASS} ${VALID_BORDER_CLASS}`}
                        >
                            <option value="">None</option>
                            <option value="morning">Morning</option>
                            <option value="afternoon">Afternoon</option>
                            <option value="evening">Evening</option>
                        </select>
                    </div>

                    <div>
                        <div className="flex items-center gap-1 mb-1">
                            <label
                                htmlFor="test-shift-timing"
                                className="block text-sm font-medium text-slate-700 dark:text-slate-300"
                            >
                                Shift Timing (Optional)
                            </label>
                            <InfoHintPopover
                                title="Shift Timing"
                                purpose="Optional human-readable exam window label shown alongside the shift badge."
                                studentVisibility="Displayed next to the shift slot pill on PYQ cards."
                                example="09:00 AM - 10:30 AM"
                                align="start"
                            />
                        </div>
                        <input
                            id="test-shift-timing"
                            name="shift_timing"
                            type="text"
                            value={formData.shift_timing}
                            onChange={e =>
                                setFormData(prev => ({ ...prev, shift_timing: e.target.value }))
                            }
                            placeholder="e.g. 10:00 AM or 09:00 AM - 10:30 AM"
                            className={`${INPUT_BASE_CLASS} ${VALID_BORDER_CLASS}`}
                        />
                    </div>
                </div>
            </fieldset>
        </form>
    </section>
);
