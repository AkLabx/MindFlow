import React, { useEffect, useId, useState } from 'react';
import { BookOpen, Timer, X, Loader2, Play, CheckCircle2, ListOrdered } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { InfoHintPopover } from '@/components/ui/InfoHintPopover';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '../../../../utils/cn';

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
  onLaunch: (selectedMode: 'learning' | 'mock', quizName: string, preservePaperOrder?: boolean) => void;
}

/**
 * Post-tap Mode Launch Bottom Sheet (`<NativeDialog variant="bottom-sheet">`).
 * Replaces the cluttered top mode bar with clear plain-language cards + `<InfoHintPopover />`
 * for Learning vs Mock Exam mode, optional Quiz Name input, and 1-tap launch.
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
  const [selectedMode, setSelectedMode] = useState<'learning' | 'mock'>(initialMode);

  useEffect(() => {
    if (isOpen) {
      setSelectedMode(initialMode);
    }
  }, [isOpen, initialMode]);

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
                  Untimed practice — see the right answer and bilingual explanation after every question.
                </span>
              </span>
            </button>
            <div className="pr-1.5 pt-2 shrink-0 flex items-start">
              <InfoHintPopover
                title="Learning Mode"
                purpose="Best for daily revision and concept clarity. Reveals the correct answer and 5-part bilingual explanation immediately after each question with no timer pressure."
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
                  Timed exam simulation — answers stay hidden until you submit for your scorecard & solutions.
                </span>
              </span>
            </button>
            <div className="pr-1.5 pt-2 shrink-0 flex items-start">
              <InfoHintPopover
                title="Mock Exam Mode"
                purpose="Replicates real exam pressure with a live timer. Submit when finished to inspect your accuracy, score breakdown, and question-by-question solutions."
                example="Choose Mock Exam Mode for speed drills before BPSC or SSC CGL exams."
                align="end"
              />
            </div>
          </div>
        </div>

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
            type="text"
            inputMode="text"
            enterKeyHint="done"
            value={quizName}
            onChange={(e) => onQuizNameChange(e.target.value)}
            placeholder="e.g. Polity Preamble PYQ Drill"
            className="w-full min-h-[44px] px-3.5 py-2.5 text-sm border border-slate-300 dark:border-slate-600 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none transition-all bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Launch CTA Footer */}
      <div className="px-4 sm:px-5 py-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        <button
          type="button"
          disabled={isStarting || questionCount === 0}
          onClick={() => {
            triggerHaptic('medium');
            onLaunch(selectedMode, quizName, preservePaperOrder);
          }}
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
