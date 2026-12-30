import React, { useId, useState } from 'react';
import { Check, ChevronDown, Layers, Target, X } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { CANONICAL_EXAMS, CanonicalExam } from '../../constants/examRegistry';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { triggerHaptic } from '@/lib/haptics';

interface ExamScopeBarProps {
  scopedExam: CanonicalExam | null;
  isAllExams: boolean;
  onSelectAllExams: () => void;
  onSelectExam: (examId: string) => void;
  compact?: boolean;
}

/**
 * Simple, high-contrast active exam reminder bar with 1-tap bottom-sheet switcher.
 * Preserves `useExamContextStore.activeExamId` without polluting `pinnedExamIds`.
 */
export const ExamScopeBar: React.FC<ExamScopeBarProps> = ({
  scopedExam,
  isAllExams,
  onSelectAllExams,
  onSelectExam,
  compact = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const titleId = useId();
  const activeExamId = useExamContextStore((s) => s.activeExamId);

  const displayLabel = isAllExams
    ? 'All Exams'
    : scopedExam?.displayName ?? 'Select Exam';

  return (
    <>
      <div
        className={`flex items-center justify-between gap-3 rounded-2xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800/60 shadow-2xs ${
          compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/60 dark:border-indigo-800/40 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            {isAllExams ? <Layers className="w-4 h-4" /> : <Target className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400 leading-tight">
              Showing Questions For
            </p>
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate leading-tight">
              {displayLabel}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            setIsOpen(true);
          }}
          className="min-h-[44px] px-3.5 inline-flex items-center gap-1 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/50 text-xs font-bold shrink-0 active:scale-95 transition-all cursor-pointer touch-manipulation"
        >
          Switch
          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>

      <NativeDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        variant="bottom-sheet"
        ariaLabelledBy={titleId}
        panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl shadow-2xl p-5 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] flex flex-col gap-3 max-h-[82dvh] overflow-y-auto no-scrollbar overscroll-contain"
      >
        <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-1 mb-1" />

        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-lg font-bold text-slate-900 dark:text-white">
              Choose Exam Filter
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Counts and topics update immediately
            </p>
          </div>
          <button
            type="button"
            aria-label="Close exam selector"
            onClick={() => {
              triggerHaptic('light');
              setIsOpen(false);
            }}
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-90 transition-all cursor-pointer touch-manipulation shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col gap-2 mt-1">
          <button
            type="button"
            aria-pressed={isAllExams}
            onClick={() => {
              triggerHaptic('light');
              onSelectAllExams();
              setIsOpen(false);
            }}
            className={`w-full min-h-[52px] px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-left transition-all active:scale-[0.98] cursor-pointer touch-manipulation ${
              isAllExams
                ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Layers className="w-5 h-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight">All Exams</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                  Show every question in the bank
                </p>
              </div>
            </div>
            {isAllExams && <Check className="w-5 h-5 shrink-0 text-indigo-600 dark:text-indigo-400" />}
          </button>

          {CANONICAL_EXAMS.map((exam) => {
            const isSelected = !isAllExams && activeExamId === exam.id;
            return (
              <button
                key={exam.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  triggerHaptic('light');
                  onSelectExam(exam.id);
                  setIsOpen(false);
                }}
                className={`w-full min-h-[52px] px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-left transition-all active:scale-[0.98] cursor-pointer touch-manipulation ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Target className="w-5 h-5 shrink-0 text-indigo-600 dark:text-indigo-400" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold leading-tight truncate">{exam.displayName}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-tight mt-0.5 truncate">
                      {exam.subtitle}
                    </p>
                  </div>
                </div>
                {isSelected && <Check className="w-5 h-5 shrink-0 text-indigo-600 dark:text-indigo-400" />}
              </button>
            );
          })}
        </div>
      </NativeDialog>
    </>
  );
};
