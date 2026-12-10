import React from 'react';
import { ArrowLeftRight, PauseCircle } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { triggerHaptic } from '@/lib/haptics';

export interface CbtPauseExitDialogProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirmPauseAndExit: () => void;
    answeredCount: number;
    remainingSecondsFormatted?: string;
    title?: string;
    subtitle?: string;
    accentTone?: 'indigo' | 'navy' | 'teal' | 'emerald';
    continueLabel?: string;
    exitLabel?: string;
    variant?: 'alertdialog' | 'dialog';
    ariaLabelledBy?: string;
    dataTestId?: string;
    canSwitchMode?: boolean;
    currentMode?: 'mock' | 'instant';
    otherModeHasPausedAttempt?: boolean;
    isSwitchingMode?: boolean;
    onSwitchAttemptMode?: () => void;
    learningTimerLabel?: string;
}

const ACCENT_ICON_CLASSES: Record<NonNullable<CbtPauseExitDialogProps['accentTone']>, string> = {
    indigo: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400',
    navy: 'bg-sky-50 dark:bg-sky-950/60 text-[#1e3a5f] dark:text-sky-300',
    teal: 'bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400',
    emerald: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400',
};

const ACCENT_BUTTON_CLASSES: Record<NonNullable<CbtPauseExitDialogProps['accentTone']>, string> = {
    indigo: 'bg-indigo-600 hover:bg-indigo-500',
    navy: 'bg-[#1e3a5f] hover:bg-[#162d4b]',
    teal: 'bg-teal-600 hover:bg-teal-500',
    emerald: 'bg-emerald-600 hover:bg-emerald-500',
};

export const CbtPauseExitDialog: React.FC<CbtPauseExitDialogProps> = ({
    isOpen,
    onClose,
    onConfirmPauseAndExit,
    answeredCount,
    remainingSecondsFormatted = '',
    title = 'Pause & Exit Mock Test?',
    subtitle,
    accentTone = 'indigo',
    continueLabel = 'Continue Test',
    exitLabel = 'Save & Exit',
    variant = 'alertdialog',
    ariaLabelledBy = 'cbt-exit-dialog-title',
    dataTestId = 'cbt-exit-dialog',
    canSwitchMode = false,
    currentMode = 'mock',
    otherModeHasPausedAttempt = false,
    isSwitchingMode = false,
    onSwitchAttemptMode,
    learningTimerLabel,
}) => {
    const isLearning = currentMode === 'instant';
    const resolvedSubtitle =
        subtitle ??
        (isLearning
            ? 'Your answers and per-question timing are saved safely. You can resume anytime from where you left off.'
            : `Your ${answeredCount} answered responses and ${remainingSecondsFormatted} remaining time are saved safely so you can resume anytime.`);

    const switchButtonLabel = isSwitchingMode
        ? 'Switching Mode...'
        : isLearning
          ? otherModeHasPausedAttempt
              ? 'Save & Resume Mock Exam'
              : 'Save & Switch to Mock Exam'
          : otherModeHasPausedAttempt
            ? 'Save & Resume Learning Mode'
            : 'Save & Switch to Learning Mode';

    const switchHelperText = isLearning
        ? otherModeHasPausedAttempt
            ? 'Saves Learning progress & resumes your paused Mock timer.'
            : 'Saves Learning progress & opens Mock Exam pre-flight.'
        : otherModeHasPausedAttempt
          ? 'Pauses your Mock timer safely & resumes paused Learning Mode.'
          : learningTimerLabel
            ? `Pauses your Mock timer safely & opens Learning Mode (${learningTimerLabel}).`
            : 'Pauses your Mock timer safely & opens untimed Learning Mode.';

    return (
        <NativeDialog
            isOpen={isOpen}
            onClose={() => {
                if (!isSwitchingMode) onClose();
            }}
            role={variant === 'alertdialog' ? 'alertdialog' : 'dialog'}
            variant="center"
            dismissible={!isSwitchingMode}
            ariaLabelledBy={ariaLabelledBy}
            dataTestId={dataTestId}
            className="max-w-md"
            panelClassName="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5"
        >
            <div className="flex items-start gap-3">
                <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${ACCENT_ICON_CLASSES[accentTone]}`}
                >
                    <PauseCircle className="w-6 h-6" aria-hidden="true" />
                </div>
                <div>
                    <h2
                        id={ariaLabelledBy}
                        className="text-lg font-black text-slate-900 dark:text-white"
                    >
                        {title}
                    </h2>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                        {resolvedSubtitle}
                    </p>
                </div>
            </div>

            {canSwitchMode && onSwitchAttemptMode && (
                <div className="rounded-2xl border border-violet-200/80 dark:border-violet-800/60 bg-violet-50/70 dark:bg-violet-950/30 p-3.5 space-y-2">
                    <button
                        type="button"
                        disabled={isSwitchingMode}
                        onClick={() => {
                            triggerHaptic('medium');
                            onSwitchAttemptMode();
                        }}
                        data-testid="cbt-pause-switch-mode-btn"
                        className="w-full min-h-[44px] min-w-[44px] px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-xs transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-60"
                    >
                        <ArrowLeftRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{switchButtonLabel}</span>
                    </button>
                    <p className="text-[11px] font-medium text-violet-900/80 dark:text-violet-200/85 text-center leading-snug">
                        {switchHelperText}
                    </p>
                </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
                <button
                    type="button"
                    disabled={isSwitchingMode}
                    onClick={onClose}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-sm transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-60"
                >
                    {continueLabel}
                </button>
                <button
                    type="button"
                    disabled={isSwitchingMode}
                    onClick={onConfirmPauseAndExit}
                    data-testid="cbt-confirm-exit-btn"
                    className={`min-h-[44px] px-5 py-2.5 rounded-xl text-white font-black text-sm transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm disabled:opacity-60 ${ACCENT_BUTTON_CLASSES[accentTone]}`}
                >
                    {exitLabel}
                </button>
            </div>
        </NativeDialog>
    );
};
