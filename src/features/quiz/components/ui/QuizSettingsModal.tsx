import React, { useId } from 'react';
import { X, Volume2, Smartphone, Clock, BookOpen, ArrowDownCircle, Lock } from 'lucide-react';
import { useQuizSettingsStore } from '../../stores/useQuizSettingsStore';
import { useSettingsStore } from '../../../../stores/useSettingsStore';
import { SettingsToggle } from './SettingsToggle';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import {
  formatLearningTimerBadge,
  type LearningTimerPolicy,
} from '@/features/mock-tests/utils/learningTimerPolicy';

interface QuizSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  learningTimerPolicy?: LearningTimerPolicy;
}

export function QuizSettingsModal({ isOpen, onClose, learningTimerPolicy }: QuizSettingsModalProps) {
  const titleId = useId();
  const isAdminControlledTimer = Boolean(learningTimerPolicy?.isAdminControlled);
  const {
    isTimerEnabled,
    toggleTimer,
    isExplanationEnabled,
    toggleExplanation,
    autoScrollToExplanation,
    toggleAutoScrollToExplanation,
  } = useQuizSettingsStore();

  // Single Source of Truth for Sound & Haptics (shared with global SettingsPage)
  const { isSoundEnabled, toggleSound, isHapticEnabled, toggleHaptics } = useSettingsStore();

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      ariaLabelledBy={titleId}
      className="max-w-md"
      panelClassName="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl border dark:border-slate-800 w-full overflow-hidden"
    >
      <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50 dark:bg-gray-900/50 dark:bg-slate-900">
        <h2 id={titleId} className="text-lg font-bold text-gray-900 dark:text-white">Quiz Settings</h2>
        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full hover:bg-gray-200 dark:hover:bg-slate-800 text-gray-500 dark:text-gray-400 transition-colors active:scale-95"
          aria-label="Close settings"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-6 space-y-6">
        <div>
          <h3 className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-3">Gameplay</h3>
          <div className="space-y-1">
            {learningTimerPolicy ? (
              <div
                data-testid={
                  isAdminControlledTimer
                    ? 'quiz-settings-admin-timer-lock'
                    : 'quiz-settings-session-timer-policy'
                }
                className="flex items-center justify-between gap-3 py-2.5 px-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/70"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">
                    <Clock className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-800 dark:text-slate-100">
                      Timer
                    </p>
                    <p className="text-[11px] text-gray-500 dark:text-slate-400 leading-tight">
                      {isAdminControlledTimer
                        ? 'Locked by Test Admin for this test'
                        : 'Set when this quiz was created'}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                  {isAdminControlledTimer && <Lock className="w-3 h-3" aria-hidden="true" />}
                  <span>{formatLearningTimerBadge(learningTimerPolicy)}</span>
                </span>
              </div>
            ) : (
              <SettingsToggle
                label="Timer"
                checked={isTimerEnabled}
                onChange={toggleTimer}
                icon={<Clock className="w-4 h-4" />}
              />
            )}
            <SettingsToggle
              label="Show Explanation"
              checked={isExplanationEnabled}
              onChange={toggleExplanation}
              icon={<BookOpen className="w-4 h-4" />}
            />
            {isExplanationEnabled && (
              <SettingsToggle
                label="Auto-Scroll to Explanation"
                checked={autoScrollToExplanation}
                onChange={toggleAutoScrollToExplanation}
                icon={<ArrowDownCircle className="w-4 h-4" />}
              />
            )}
          </div>
          {isExplanationEnabled && (
            <p className="mt-1.5 text-[11px] text-gray-500 dark:text-slate-400 leading-relaxed">
              {autoScrollToExplanation
                ? 'Automatically scrolls down to the explanation right after you answer.'
                : 'Stays on the question and shows a 1-tap “See Explanation ↓” pill instead.'}
            </p>
          )}
        </div>

        <div>
          <h3 className="text-xs font-bold text-gray-400 dark:text-slate-500 uppercase tracking-wider mb-3">Experience</h3>
          <div className="space-y-1">
            <SettingsToggle
              label="Sound Effects"
              checked={isSoundEnabled}
              onChange={toggleSound}
              icon={<Volume2 className="w-4 h-4" />}
            />
            <SettingsToggle
              label="Haptic Feedback"
              checked={isHapticEnabled}
              onChange={toggleHaptics}
              icon={<Smartphone className="w-4 h-4" />}
            />
          </div>
        </div>
      </div>
    </NativeDialog>
  );
}
