import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Timer,
  X,
  Loader2,
  Play,
  CheckCircle2,
  ListOrdered,
  Clock,
  TimerOff,
  AlertCircle,
} from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { InfoHintPopover } from '@/components/ui/InfoHintPopover';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '../../../../utils/cn';
import {
  CUSTOM_LEARNING_DEFAULT_TIMED_SECONDS,
  CUSTOM_LEARNING_PRESET_SECONDS,
  CUSTOM_MOCK_MAX_MINUTES,
  CUSTOM_MOCK_MIN_MINUTES,
  CUSTOM_MOCK_PRESET_MINUTES,
  computeAutoMockDurationMinutes,
  formatLearningPresetLabel,
  formatMockPaceLabel,
  validateLearningTimerInput,
  validateMockTimerInput,
  type CustomQuizTimerConfig,
  type LearningTimerInputUnit,
} from '../../utils/customQuizTimer';

export interface CreateQuizModeSheetProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode: 'learning' | 'mock';
  questionCount: number;
  totalMatchingCount: number;
  quizName: string;
  onQuizNameChange: (name: string) => void;
  isStarting: boolean;
  canOfferPaperOrder?: boolean;
  preservePaperOrder?: boolean;
  onPreservePaperOrderChange?: (preserve: boolean) => void;
  onLaunch: (
    selectedMode: 'learning' | 'mock',
    quizName: string,
    preservePaperOrder?: boolean,
    timerConfig?: CustomQuizTimerConfig
  ) => void;
}

const formatSecondsForUnit = (seconds: number, unit: LearningTimerInputUnit): string => {
  if (unit === 'minutes') {
    const mins = Number((seconds / 60).toFixed(2));
    return String(mins);
  }
  return String(Math.round(seconds));
};

/**
 * Post-tap Mode Launch Bottom Sheet (`<NativeDialog variant="bottom-sheet">`).
 * Hosts clear Learning vs Mock Exam mode cards, mode-reactive Custom Timer settings
 * (Learning: No Timer / Per-Question Timer 15s–30m; Mock: Auto / Custom Total Duration 1–360m),
 * optional Official Paper Order switch, optional Quiz Name input, and 1-tap launch.
 */
export const CreateQuizModeSheet: React.FC<CreateQuizModeSheetProps> = ({
  isOpen,
  onClose,
  initialMode,
  questionCount,
  totalMatchingCount,
  quizName,
  onQuizNameChange,
  isStarting,
  canOfferPaperOrder = false,
  preservePaperOrder = false,
  onPreservePaperOrderChange,
  onLaunch,
}) => {
  const titleId = useId();
  const learningInputId = useId();
  const learningHintId = useId();
  const learningErrorId = useId();
  const mockInputId = useId();
  const mockHintId = useId();
  const mockErrorId = useId();

  const learningInputRef = useRef<HTMLInputElement | null>(null);
  const mockInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  const autoMockMinutes = useMemo(
    () => computeAutoMockDurationMinutes(questionCount),
    [questionCount]
  );

  const [selectedMode, setSelectedMode] = useState<'learning' | 'mock'>(initialMode);

  // Learning Mode Timer state (default: No Timer / Untimed)
  const [learningTimerMode, setLearningTimerMode] = useState<'untimed' | 'per_question'>('untimed');
  const [learningUnit, setLearningUnit] = useState<LearningTimerInputUnit>('seconds');
  const [learningDurationDraft, setLearningDurationDraft] = useState<string>(
    String(CUSTOM_LEARNING_DEFAULT_TIMED_SECONDS)
  );
  const [learningTimerError, setLearningTimerError] = useState<string | null>(null);

  // Mock Mode Timer state (default: auto-calculated minutes)
  const [mockDurationDraft, setMockDurationDraft] = useState<string>(String(autoMockMinutes));
  const [mockTimerError, setMockTimerError] = useState<string | null>(null);

  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    wasOpenRef.current = isOpen;
    if (justOpened) {
      setSelectedMode(initialMode);
      setLearningTimerMode('untimed');
      setLearningUnit('seconds');
      setLearningDurationDraft(String(CUSTOM_LEARNING_DEFAULT_TIMED_SECONDS));
      setLearningTimerError(null);
      setMockDurationDraft(String(autoMockMinutes));
      setMockTimerError(null);
    }
  }, [isOpen, initialMode, autoMockMinutes]);

  const parsedLearningPreview = useMemo(
    () => validateLearningTimerInput(learningDurationDraft, learningUnit),
    [learningDurationDraft, learningUnit]
  );

  const parsedMockPreview = useMemo(
    () => validateMockTimerInput(mockDurationDraft),
    [mockDurationDraft]
  );

  const mockPaceLabel = useMemo(() => {
    if (!parsedMockPreview.valid || !parsedMockPreview.minutes) return '';
    return formatMockPaceLabel(parsedMockPreview.minutes, Math.max(1, questionCount));
  }, [parsedMockPreview, questionCount]);

  const isAutoMockSelected =
    parsedMockPreview.valid && parsedMockPreview.minutes === autoMockMinutes;

  const handleLearningUnitChange = (nextUnit: LearningTimerInputUnit) => {
    if (nextUnit === learningUnit) return;
    triggerHaptic('light');
    const currentCheck = validateLearningTimerInput(learningDurationDraft, learningUnit);
    setLearningUnit(nextUnit);
    if (currentCheck.valid && currentCheck.seconds !== null) {
      setLearningDurationDraft(formatSecondsForUnit(currentCheck.seconds, nextUnit));
      setLearningTimerError(null);
    }
  };

  const handleLearningPresetSelect = (presetSeconds: number) => {
    triggerHaptic('light');
    setLearningTimerMode('per_question');
    setLearningDurationDraft(formatSecondsForUnit(presetSeconds, learningUnit));
    setLearningTimerError(null);
  };

  const handleMockPresetSelect = (minutes: number) => {
    triggerHaptic('light');
    setMockDurationDraft(String(minutes));
    setMockTimerError(null);
  };

  const handleLaunchClick = () => {
    if (selectedMode === 'learning') {
      if (learningTimerMode === 'per_question') {
        const check = validateLearningTimerInput(learningDurationDraft, learningUnit);
        if (!check.valid || check.seconds === null) {
          setLearningTimerError(check.error || 'Enter a valid per-question duration.');
          learningInputRef.current?.focus();
          return;
        }
        setLearningTimerError(null);
        triggerHaptic('medium');
        onLaunch(selectedMode, quizName, preservePaperOrder, {
          learningTimerMode: 'per_question',
          learningSecondsPerQuestion: check.seconds,
        });
        return;
      }

      setLearningTimerError(null);
      triggerHaptic('medium');
      onLaunch(selectedMode, quizName, preservePaperOrder, {
        learningTimerMode: 'untimed',
        learningSecondsPerQuestion: null,
      });
      return;
    }

    // Mock Exam Mode
    const mockCheck = validateMockTimerInput(mockDurationDraft);
    if (!mockCheck.valid || mockCheck.seconds === null) {
      setMockTimerError(mockCheck.error || 'Enter a valid total exam duration in minutes.');
      mockInputRef.current?.focus();
      return;
    }

    setMockTimerError(null);
    triggerHaptic('medium');
    onLaunch(selectedMode, quizName, preservePaperOrder, {
      mockTotalDurationSeconds: mockCheck.seconds,
    });
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="bottom-sheet"
      ariaLabelledBy={titleId}
      dataTestId="create-quiz-mode-sheet"
      panelClassName="w-full max-w-lg mx-auto bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden"
    >
      {/* Drag Handle Pill */}
      <div className="flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
        <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
      </div>

      {/* Header */}
      <div className="px-4 sm:px-5 pt-1 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2
              id={titleId}
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight truncate"
            >
              Choose Quiz Mode
            </h2>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 tabular-nums shrink-0">
              {questionCount} Qs
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {totalMatchingCount > questionCount
              ? canOfferPaperOrder && preservePaperOrder
                ? `Selecting first ${questionCount} of ${totalMatchingCount} in official paper order (Q.1 → Q.N)`
                : `Randomly picking ${questionCount} of ${totalMatchingCount} matching questions`
              : canOfferPaperOrder && preservePaperOrder
                ? `Includes all ${questionCount} matching questions in official paper order`
                : `Includes all ${questionCount} matching questions`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onClose();
          }}
          aria-label="Close mode selector"
          className="min-w-[44px] min-h-[44px] -mr-1.5 inline-flex items-center justify-center rounded-full text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer transition-colors"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 space-y-4">
        {/* Mode Selection Cards */}
        <div className="space-y-2.5" role="group" aria-label="Quiz modes">
          {/* Learning Mode Card */}
          <div
            className={cn(
              'relative rounded-2xl border-2 transition-all flex items-stretch',
              selectedMode === 'learning'
                ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/35 shadow-sm'
                : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/60 hover:border-indigo-300 dark:hover:border-indigo-700'
            )}
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setSelectedMode('learning');
                setMockTimerError(null);
              }}
              aria-pressed={selectedMode === 'learning'}
              className="flex-1 min-h-[76px] p-3.5 text-left flex items-start gap-3 active:scale-[0.99] touch-manipulation cursor-pointer rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                  selectedMode === 'learning'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300'
                )}
              >
                <BookOpen className="w-5 h-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Learning Mode
                  </span>
                  {selectedMode === 'learning' && (
                    <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                  )}
                </span>
                <span className="block text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-0.5">
                  Practice untimed or with a custom per-question timer — instant answer &amp; bilingual explanation.
                </span>
              </span>
            </button>
            <div className="pr-1.5 pt-2 shrink-0 flex items-start">
              <InfoHintPopover
                title="Learning Mode"
                purpose="Best for daily revision and concept clarity. Practice untimed or set a per-question countdown, with immediate 5-part bilingual explanations after each question."
                example="Choose Learning Mode when studying a new Topic or PYQ shift for the first time."
                align="end"
              />
            </div>
          </div>

          {/* Mock Exam Mode Card */}
          <div
            className={cn(
              'relative rounded-2xl border-2 transition-all flex items-stretch',
              selectedMode === 'mock'
                ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/35 shadow-sm'
                : 'border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800/60 hover:border-emerald-300 dark:hover:border-emerald-700'
            )}
          >
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setSelectedMode('mock');
                setLearningTimerError(null);
              }}
              aria-pressed={selectedMode === 'mock'}
              className="flex-1 min-h-[76px] p-3.5 text-left flex items-start gap-3 active:scale-[0.99] touch-manipulation cursor-pointer rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5',
                  selectedMode === 'mock'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300'
                )}
              >
                <Timer className="w-5 h-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                    Mock Exam Mode
                  </span>
                  {selectedMode === 'mock' && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  )}
                </span>
                <span className="block text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-0.5">
                  Timed exam simulation with customizable total duration — answers stay hidden until you submit.
                </span>
              </span>
            </button>
            <div className="pr-1.5 pt-2 shrink-0 flex items-start">
              <InfoHintPopover
                title="Mock Exam Mode"
                purpose="Replicates real exam pressure with a live total countdown. Starts with an auto-calculated duration you can override anytime before launch."
                example="Choose Mock Exam Mode for timed drills before BPSC or SSC CGL exams."
                align="end"
              />
            </div>
          </div>
        </div>

        {/* Mode-Reactive Timer Configuration */}
        {selectedMode === 'learning' ? (
          <fieldset
            data-testid="learning-timer-config"
            className="rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <legend className="text-xs font-extrabold uppercase tracking-wider text-indigo-800 dark:text-indigo-300 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Learning Timer</span>
              </legend>
              <span
                data-testid="learning-timer-summary-badge"
                className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-indigo-200/80 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 tabular-nums"
              >
                {learningTimerMode === 'untimed'
                  ? 'No Timer'
                  : parsedLearningPreview.valid && parsedLearningPreview.seconds
                    ? `${formatLearningPresetLabel(parsedLearningPreview.seconds)} / Q`
                    : 'Custom'}
              </span>
            </div>

            {/* 2-Way Mode Toggle: No Timer vs Per-Question Timer */}
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Learning mode timer type">
              <button
                type="button"
                data-testid="learning-timer-untimed-btn"
                aria-pressed={learningTimerMode === 'untimed'}
                onClick={() => {
                  triggerHaptic('light');
                  setLearningTimerMode('untimed');
                  setLearningTimerError(null);
                }}
                className={cn(
                  'min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all active:scale-95 touch-manipulation cursor-pointer',
                  learningTimerMode === 'untimed'
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                )}
              >
                <TimerOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>No Timer</span>
              </button>

              <button
                type="button"
                data-testid="learning-timer-per-question-btn"
                aria-pressed={learningTimerMode === 'per_question'}
                onClick={() => {
                  triggerHaptic('light');
                  setLearningTimerMode('per_question');
                }}
                className={cn(
                  'min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all active:scale-95 touch-manipulation cursor-pointer',
                  learningTimerMode === 'per_question'
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                )}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Per-Question</span>
              </button>
            </div>

            {/* Per-Question Presets + Custom Seconds/Minutes Input */}
            {learningTimerMode === 'per_question' && (
              <div className="space-y-2.5 pt-0.5">
                <div
                  className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-0.5"
                  role="group"
                  aria-label="Quick per-question timer presets"
                >
                  {CUSTOM_LEARNING_PRESET_SECONDS.map((presetSec) => {
                    const isSelected =
                      parsedLearningPreview.valid && parsedLearningPreview.seconds === presetSec;
                    return (
                      <button
                        key={presetSec}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleLearningPresetSelect(presetSec)}
                        className={cn(
                          'shrink-0 min-h-[44px] min-w-[48px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-all active:scale-95 touch-manipulation cursor-pointer tabular-nums',
                          isSelected
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                        )}
                      >
                        {formatLearningPresetLabel(presetSec)}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label
                    htmlFor={learningInputId}
                    className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
                  >
                    Custom time per question
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={learningInputRef}
                      id={learningInputId}
                      name="learningTimerDuration"
                      data-testid="learning-timer-custom-input"
                      type="text"
                      inputMode={learningUnit === 'minutes' ? 'decimal' : 'numeric'}
                      enterKeyHint="done"
                      autoComplete="off"
                      value={learningDurationDraft}
                      aria-invalid={learningTimerError ? 'true' : 'false'}
                      aria-describedby={learningTimerError ? learningErrorId : learningHintId}
                      onChange={(e) => {
                        setLearningDurationDraft(e.target.value);
                        if (learningTimerError) {
                          const nextCheck = validateLearningTimerInput(e.target.value, learningUnit);
                          if (nextCheck.valid) setLearningTimerError(null);
                        }
                      }}
                      onBlur={() => {
                        const check = validateLearningTimerInput(learningDurationDraft, learningUnit);
                        setLearningTimerError(check.valid ? null : check.error || 'Invalid duration.');
                      }}
                      placeholder={learningUnit === 'minutes' ? 'e.g. 1.5' : 'e.g. 45'}
                      className={cn(
                        'flex-1 min-w-0 min-h-[44px] px-3.5 py-2 text-base sm:text-sm font-bold rounded-xl border outline-none transition-all bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums',
                        learningTimerError
                          ? 'border-rose-500 focus:ring-2 focus:ring-rose-500/40'
                          : 'border-slate-300 dark:border-slate-600 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500'
                      )}
                    />

                    <div
                      className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5 shrink-0"
                      role="group"
                      aria-label="Duration unit"
                    >
                      <button
                        type="button"
                        data-testid="learning-timer-unit-sec"
                        aria-pressed={learningUnit === 'seconds'}
                        onClick={() => handleLearningUnitChange('seconds')}
                        className={cn(
                          'min-h-[40px] min-w-[48px] px-2.5 rounded-lg text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer',
                          learningUnit === 'seconds'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                        )}
                      >
                        Sec
                      </button>
                      <button
                        type="button"
                        data-testid="learning-timer-unit-min"
                        aria-pressed={learningUnit === 'minutes'}
                        onClick={() => handleLearningUnitChange('minutes')}
                        className={cn(
                          'min-h-[40px] min-w-[48px] px-2.5 rounded-lg text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer',
                          learningUnit === 'minutes'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300 hover:text-indigo-600'
                        )}
                      >
                        Min
                      </button>
                    </div>
                  </div>

                  {learningTimerError ? (
                    <p
                      id={learningErrorId}
                      role="alert"
                      aria-live="polite"
                      data-testid="learning-timer-error"
                      className="mt-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{learningTimerError}</span>
                    </p>
                  ) : (
                    <p
                      id={learningHintId}
                      className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400"
                    >
                      Allowed range: 15 seconds to 30 minutes per question.
                    </p>
                  )}
                </div>
              </div>
            )}
          </fieldset>
        ) : (
          <fieldset
            data-testid="mock-timer-config"
            className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <legend className="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Total Exam Duration</span>
              </legend>
              <div className="flex items-center gap-1.5">
                {mockPaceLabel && (
                  <span
                    data-testid="mock-timer-pace-badge"
                    className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-white dark:bg-slate-800 border border-emerald-200/80 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 tabular-nums"
                  >
                    {mockPaceLabel}
                  </span>
                )}
              </div>
            </div>

            {/* Auto Reset Chip + Quick Presets */}
            <div
              className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-0.5"
              role="group"
              aria-label="Quick mock exam duration presets"
            >
              <button
                type="button"
                data-testid="mock-timer-auto-btn"
                aria-pressed={isAutoMockSelected}
                onClick={() => handleMockPresetSelect(autoMockMinutes)}
                className={cn(
                  'shrink-0 min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-all active:scale-95 touch-manipulation cursor-pointer tabular-nums',
                  isAutoMockSelected
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:border-emerald-400'
                )}
              >
                Auto ({autoMockMinutes}m)
              </button>

              {CUSTOM_MOCK_PRESET_MINUTES.filter((m) => m !== autoMockMinutes).map((mins) => {
                const isSelected = parsedMockPreview.valid && parsedMockPreview.minutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleMockPresetSelect(mins)}
                    className={cn(
                      'shrink-0 min-h-[44px] min-w-[48px] px-3 py-1.5 rounded-xl text-xs font-bold border transition-all active:scale-95 touch-manipulation cursor-pointer tabular-nums',
                      isSelected
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-300 dark:hover:border-emerald-700'
                    )}
                  >
                    {mins}m
                  </button>
                );
              })}
            </div>

            {/* Custom Total Minutes Input */}
            <div>
              <label
                htmlFor={mockInputId}
                className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5"
              >
                Custom total duration (minutes)
              </label>
              <div className="relative flex items-center">
                <input
                  ref={mockInputRef}
                  id={mockInputId}
                  name="mockTimerDuration"
                  data-testid="mock-timer-custom-input"
                  type="text"
                  inputMode="numeric"
                  enterKeyHint="done"
                  autoComplete="off"
                  value={mockDurationDraft}
                  aria-invalid={mockTimerError ? 'true' : 'false'}
                  aria-describedby={mockTimerError ? mockErrorId : mockHintId}
                  onChange={(e) => {
                    setMockDurationDraft(e.target.value);
                    if (mockTimerError) {
                      const nextCheck = validateMockTimerInput(e.target.value);
                      if (nextCheck.valid) setMockTimerError(null);
                    }
                  }}
                  onBlur={() => {
                    const check = validateMockTimerInput(mockDurationDraft);
                    setMockTimerError(check.valid ? null : check.error || 'Invalid duration.');
                  }}
                  placeholder={`e.g. ${autoMockMinutes}`}
                  className={cn(
                    'w-full min-h-[44px] pl-3.5 pr-16 py-2 text-base sm:text-sm font-bold rounded-xl border outline-none transition-all bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums',
                    mockTimerError
                      ? 'border-rose-500 focus:ring-2 focus:ring-rose-500/40'
                      : 'border-slate-300 dark:border-slate-600 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500'
                  )}
                />
                <span
                  aria-hidden="true"
                  className="absolute right-3.5 text-xs font-bold text-slate-500 dark:text-slate-400 pointer-events-none"
                >
                  mins
                </span>
              </div>

              {mockTimerError ? (
                <p
                  id={mockErrorId}
                  role="alert"
                  aria-live="polite"
                  data-testid="mock-timer-error"
                  className="mt-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{mockTimerError}</span>
                </p>
              ) : (
                <p
                  id={mockHintId}
                  className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400"
                >
                  Auto default: {autoMockMinutes} {autoMockMinutes === 1 ? 'min' : 'mins'} (30s/Q). Allowed: {CUSTOM_MOCK_MIN_MINUTES}–{CUSTOM_MOCK_MAX_MINUTES} mins.
                </p>
              )}
            </div>
          </fieldset>
        )}

        {/* Optional Official Paper Order Switch */}
        {canOfferPaperOrder && onPreservePaperOrderChange && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 p-3 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                <ListOrdered className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
                  Official Paper Order (Q.1 → Q.N)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  Keep exact booklet Part &amp; question sequence instead of shuffling
                </p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preservePaperOrder}
              aria-label="Official Paper Order"
              data-testid="create-quiz-paper-order-switch"
              onClick={() => {
                triggerHaptic('light');
                onPreservePaperOrderChange(!preservePaperOrder);
              }}
              className={cn(
                'min-h-[44px] min-w-[44px] inline-flex items-center justify-center shrink-0 touch-manipulation cursor-pointer'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'w-11 h-6 rounded-full p-0.5 inline-flex items-center transition-colors',
                  preservePaperOrder
                    ? 'bg-indigo-600 justify-end'
                    : 'bg-slate-300 dark:bg-slate-600 justify-start'
                )}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs block" />
              </span>
            </button>
          </div>
        )}

        {/* Optional Quiz Name Input */}
        <div>
          <label
            htmlFor="create-quiz-name-input"
            className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
          >
            Quiz Name <span className="font-normal text-slate-400">(Optional)</span>
          </label>
          <input
            id="create-quiz-name-input"
            name="quizName"
            type="text"
            inputMode="text"
            enterKeyHint="done"
            value={quizName}
            onChange={(e) => onQuizNameChange(e.target.value)}
            placeholder="e.g. Polity Preamble PYQ Drill"
            className="w-full min-h-[44px] px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Launch CTA Footer */}
      <div className="px-4 sm:px-5 py-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        <button
          type="button"
          data-testid="create-quiz-launch-btn"
          disabled={isStarting || questionCount === 0}
          onClick={handleLaunchClick}
          className={cn(
            'w-full min-h-[48px] rounded-xl font-bold text-sm text-white shadow-lg flex items-center justify-center gap-2 transition-all active:scale-[0.98] touch-manipulation cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
            selectedMode === 'learning'
              ? 'bg-indigo-600 hover:bg-indigo-700 shadow-indigo-500/20'
              : 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20'
          )}
        >
          {isStarting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Creating Quiz...</span>
            </>
          ) : (
            <>
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>
                {selectedMode === 'learning'
                  ? `Start Learning Quiz (${questionCount} Qs)`
                  : `Start Mock Exam (${questionCount} Qs)`}
              </span>
            </>
          )}
        </button>
      </div>
    </NativeDialog>
  );
};
