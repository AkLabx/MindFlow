import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Send, X } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { triggerHaptic } from '@/lib/haptics';
import { useNotification } from '@/hooks/useNotification';
import { telemetry } from '@/lib/telemetry/telemetryService';
import type { Question } from '@/types/models';
import {
    QUESTION_REPORT_REASONS,
    submitQuestionReport,
} from '../api/mockTestsApi';

export interface QuestionReportDialogProps {
    isOpen: boolean;
    onClose: () => void;
    question: Question | null;
    questionNumber: number;
    testId?: string | null;
    attemptId?: string | null;
    alreadyReported?: boolean;
    onSubmitted?: (result: {
        questionId: string;
        reason: string;
        id: string;
        deduplicated: boolean;
    }) => void;
}

export const QuestionReportDialog: React.FC<QuestionReportDialogProps> = ({
    isOpen,
    onClose,
    question,
    questionNumber,
    testId,
    attemptId,
    alreadyReported = false,
    onSubmitted,
}) => {
    const { showToast } = useNotification();
    const [selectedReason, setSelectedReason] = useState<string>(QUESTION_REPORT_REASONS[0]);
    const [customNote, setCustomNote] = useState<string>('');
    const [submitting, setSubmitting] = useState<boolean>(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [submittedSuccess, setSubmittedSuccess] = useState<boolean>(false);

    useEffect(() => {
        if (isOpen) {
            setSelectedReason(QUESTION_REPORT_REASONS[0]);
            setCustomNote('');
            setErrorMessage(null);
            setSubmittedSuccess(false);
            setSubmitting(false);
        }
    }, [isOpen, question?.id]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!question?.id || submitting) return;

        // Sanitize control characters & enforce <=500 char ceiling (#28)
        const sanitizedNote = customNote
            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
            .trim()
            .slice(0, 500);

        if (selectedReason === 'Other' && sanitizedNote.length < 3) {
            setErrorMessage('Please describe the issue briefly in the note field below.');
            return;
        }

        triggerHaptic('light');
        setSubmitting(true);
        setErrorMessage(null);

        try {
            const result = await submitQuestionReport({
                questionId: question.id,
                reason: selectedReason,
                customNote: sanitizedNote || null,
                testId: testId ?? null,
                attemptId: attemptId ?? null,
                questionNumber,
            });

            telemetry.emit('question_reported', {
                questionNumber,
                reason: selectedReason,
                deduplicated: result.deduplicated,
            });

            setSubmittedSuccess(true);
            onSubmitted?.({
                questionId: question.id,
                reason: selectedReason,
                id: result.id,
                deduplicated: result.deduplicated,
            });

            showToast({
                variant: 'success',
                title: result.deduplicated ? 'Report Updated' : 'Issue Reported',
                message: result.deduplicated
                    ? 'Your existing open report for this issue was updated for Admin review.'
                    : 'Thank you! Our academic team will review and fix this question.',
            });

            onClose();
        } catch (err: any) {
            const msg =
                err?.message ||
                'Could not submit question report. Please check your connection and try again.';
            setErrorMessage(msg);
        } finally {
            setSubmitting(false);
        }
    };

    const subjectLabel =
        (question as any)?.subject ||
        (question as any)?.classification?.subject ||
        'General Studies';

    return (
        <NativeDialog
            isOpen={isOpen}
            onClose={onClose}
            variant="bottom-sheet"
            ariaLabelledBy="question-report-dialog-title"
            dataTestId="question-report-dialog"
            className="sm:max-w-lg"
            panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[90dvh]"
        >
            <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                        <h2
                            id="question-report-dialog-title"
                            className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight"
                        >
                            Report Question Issue
                        </h2>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                            Question #{questionNumber} • {subjectLabel}
                        </p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close report dialog"
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer shrink-0"
                >
                    <X className="w-4 h-4" aria-hidden="true" />
                </button>
            </div>

            <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
                {alreadyReported && !submittedSuccess && (
                    <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 flex items-center gap-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>You already submitted a report in this session. Selecting the same reason updates your note cleanly.</span>
                    </div>
                )}

                <div>
                    <p className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
                        Select Issue Category
                    </p>
                    <div
                        role="radiogroup"
                        aria-label="Question issue category"
                        className="flex flex-wrap gap-2"
                    >
                        {QUESTION_REPORT_REASONS.map((reason) => {
                            const active = selectedReason === reason;
                            return (
                                <button
                                    key={reason}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    data-testid={`report-reason-${reason.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setSelectedReason(reason);
                                        setErrorMessage(null);
                                    }}
                                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold border transition-all active:scale-95 touch-manipulation cursor-pointer text-left ${
                                        active
                                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/20'
                                            : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                    }`}
                                >
                                    {reason}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div>
                    <div className="flex items-center justify-between mb-1.5">
                        <label
                            htmlFor="question-report-custom-note"
                            className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400"
                        >
                            Additional Details {selectedReason === 'Other' ? '(Required)' : '(Optional)'}
                        </label>
                        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums">
                            {customNote.length}/500
                        </span>
                    </div>
                    <textarea
                        id="question-report-custom-note"
                        data-testid="question-report-note-input"
                        value={customNote}
                        maxLength={500}
                        rows={3}
                        onChange={(e) => {
                            setCustomNote(e.target.value);
                            if (errorMessage) setErrorMessage(null);
                        }}
                        placeholder="Describe what looks wrong (e.g., Hindi option C typo, diagram cropped, calculation step error)..."
                        className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                    />
                </div>

                {errorMessage && (
                    <div
                        role="alert"
                        className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs font-semibold text-rose-700 dark:text-rose-300"
                    >
                        {errorMessage}
                    </div>
                )}

                <div className="flex items-center justify-end gap-2.5 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={submitting}
                        className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-bold active:scale-95 touch-manipulation cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        type="submit"
                        disabled={submitting || !question?.id}
                        data-testid="submit-question-report-btn"
                        className="min-h-[44px] flex-1 sm:flex-initial px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-sm shadow-indigo-600/20 active:scale-95 touch-manipulation cursor-pointer"
                    >
                        {submitting ? (
                            <>
                                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                                <span>Submitting...</span>
                            </>
                        ) : (
                            <>
                                <Send className="w-4 h-4" aria-hidden="true" />
                                <span>Submit Report</span>
                            </>
                        )}
                    </button>
                </div>
            </form>
        </NativeDialog>
    );
};
