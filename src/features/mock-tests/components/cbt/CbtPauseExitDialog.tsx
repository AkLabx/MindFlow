import React from 'react';
import { PauseCircle } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';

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
    currentMode?: 'mock' | 'instant';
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
    continueLabel = 'Cancel',
    exitLabel = 'Pause & Exit',
    variant = 'alertdialog',
    ariaLabelledBy = 'cbt-exit-dialog-title',
    dataTestId = 'cbt-exit-dialog',
    currentMode = 'mock',
}) => {
    const isLearning = currentMode === 'instant';
    const resolvedSubtitle =
        subtitle ??
        (isLearning
            ? 'Your answers and per-question timing are saved safely. You can resume anytime from where you left off.'
            : `Your ${answeredCount} answered responses and ${remainingSecondsFormatted} remaining time are saved safely so you can resume anytime.`);

    return (
        <NativeDialog
            isOpen={isOpen}
            onClose={onClose}
            role={variant === 'alertdialog' ? 'alertdialog' : 'dialog'}
            variant="center"
            dismissible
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

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
                <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-sm transition-all active:scale-95 touch-manipulation cursor-pointer"
                >
                    {continueLabel}
                </button>
                <button
                    type="button"
                    onClick={onConfirmPauseAndExit}
                    data-testid="cbt-confirm-exit-btn"
                    className={`min-h-[44px] px-5 py-2.5 rounded-xl text-white font-black text-sm transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm ${ACCENT_BUTTON_CLASSES[accentTone]}`}
                >
                    {exitLabel}
                </button>
            </div>
        </NativeDialog>
    );
};
