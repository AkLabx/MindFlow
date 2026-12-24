import React, { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
    Check,
    Copy,
    Download,
    FileText,
    Loader2,
    Share2,
    ShieldCheck,
    Sparkles,
    X,
} from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { useNotification } from '@/hooks/useNotification';
import { triggerHaptic } from '@/lib/haptics';
import { telemetry } from '@/lib/telemetry';
import type { Question } from '@/types/models';
import type { ResolvedExamSection } from '../utils/testBlueprint';
import {
    buildAiAnalysisExportTextAsync,
    buildSafeAiExportFilename,
    copyAiAnalysisText,
    exportAiAnalysisFile,
    getAiExportScopeCounts,
    type AiExportScope,
} from '../utils/resultAiExport';

export interface ResultAiExportDialogProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    subtitle?: string;
    attemptMode?: 'mock' | 'instant' | null;
    completedAtIso?: string | null;
    questions: Question[];
    userAnswers: Record<string, string>;
    timeSpentSecondsByQId: Record<string, number>;
    totalTimeSeconds?: number | null;
    totalMarks: number;
    negativeMarks?: number;
    passingMarks?: number;
    serverScore?: number | null;
    serverAccuracy?: number | null;
    serverIsQualified?: boolean | null;
    sections?: ResolvedExamSection[];
    selectedLanguageTrack?: string | null;
    test?: any;
}

export const ResultAiExportDialog: React.FC<ResultAiExportDialogProps> = ({
    isOpen,
    onClose,
    title,
    subtitle,
    attemptMode,
    completedAtIso,
    questions,
    userAnswers,
    timeSpentSecondsByQId,
    totalTimeSeconds,
    totalMarks,
    negativeMarks = 0,
    passingMarks = 0,
    serverScore = null,
    serverAccuracy = null,
    serverIsQualified = null,
    sections,
    selectedLanguageTrack = null,
    test = null,
}) => {
    const { showToast } = useNotification();
    const isNative = Capacitor.isNativePlatform();

    const scopeCounts = useMemo(
        () => getAiExportScopeCounts(questions, userAnswers),
        [questions, userAnswers]
    );

    const [scope, setScope] = useState<AiExportScope>('all');
    const [includeExplanations, setIncludeExplanations] = useState<boolean>(false);
    const [busyAction, setBusyAction] = useState<'download' | 'copy' | null>(null);
    const [justCopied, setJustCopied] = useState<boolean>(false);

    const effectiveScope: AiExportScope =
        scope === 'mistakes_and_skipped' && scopeCounts.mistakesAndSkipped === 0 ? 'all' : scope;

    const selectedQuestionCount =
        effectiveScope === 'mistakes_and_skipped'
            ? scopeCounts.mistakesAndSkipped
            : scopeCounts.all;

    // Lightweight estimate (~420 bytes/Q without explanations, ~1100 bytes/Q with explanations)
    const estimatedKb = Math.max(
        1,
        Math.round(
            (1200 + selectedQuestionCount * (includeExplanations ? 1150 : 450)) / 1024
        )
    );

    const buildText = () =>
        buildAiAnalysisExportTextAsync({
            title,
            subtitle,
            attemptMode,
            completedAtIso,
            questions,
            userAnswers,
            timeSpentSecondsByQId,
            totalTimeSeconds,
            totalMarks,
            negativeMarks,
            passingMarks,
            serverScore,
            serverAccuracy,
            serverIsQualified,
            sections,
            selectedLanguageTrack,
            test,
            scope: effectiveScope,
            includeExplanations,
        });

    const handleDownload = async () => {
        if (busyAction || selectedQuestionCount === 0) return;
        triggerHaptic('medium');
        setBusyAction('download');
        try {
            const content = await buildText();
            const filename = buildSafeAiExportFilename(title, effectiveScope);
            const result = await exportAiAnalysisFile({ content, filename, title });

            if (result.method === 'cancelled') {
                return;
            }

            telemetry.emit('result_ai_export_triggered', {
                action: 'download',
                scope: effectiveScope,
                questionCount: selectedQuestionCount,
                includeExplanations,
            });

            if (result.method === 'clipboard_fallback') {
                showToast({
                    variant: 'success',
                    title: 'Copied to Clipboard',
                    message: 'File share unavailable — full AI analysis text copied instead.',
                });
            } else if (result.method === 'native_share') {
                showToast({
                    variant: 'success',
                    title: 'Export Ready',
                    message: 'Share or save the .txt file to Gemini, ChatGPT, or Claude.',
                });
            } else {
                showToast({
                    variant: 'success',
                    title: 'Downloaded .txt File',
                    message: `${filename} ready to upload to Gemini, ChatGPT, or Claude.`,
                });
            }
            onClose();
        } catch (err: any) {
            showToast({
                variant: 'error',
                title: 'Export Failed',
                message: err?.message || 'Could not export test file. Try Copy for AI instead.',
            });
        } finally {
            setBusyAction(null);
        }
    };

    const handleCopy = async () => {
        if (busyAction || selectedQuestionCount === 0) return;
        triggerHaptic('medium');
        setBusyAction('copy');
        try {
            const content = await buildText();
            await copyAiAnalysisText(content);
            setJustCopied(true);
            telemetry.emit('result_ai_export_triggered', {
                action: 'copy',
                scope: effectiveScope,
                questionCount: selectedQuestionCount,
                includeExplanations,
            });
            showToast({
                variant: 'success',
                title: 'Copied for AI',
                message: 'Paste directly into Gemini, ChatGPT, or Claude for deep analysis.',
            });
            window.setTimeout(() => setJustCopied(false), 1800);
        } catch (err: any) {
            showToast({
                variant: 'error',
                title: 'Copy Failed',
                message: err?.message || 'Could not copy text to clipboard.',
            });
        } finally {
            setBusyAction(null);
        }
    };

    return (
        <NativeDialog
            isOpen={isOpen}
            onClose={() => !busyAction && onClose()}
            variant="bottom-sheet"
            dismissible={!busyAction}
            ariaLabelledBy="ai-export-dialog-title"
            dataTestId="result-ai-export-dialog"
            className="sm:max-w-lg"
            panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl space-y-4"
        >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                        <Sparkles className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                        <h2
                            id="ai-export-dialog-title"
                            className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight"
                        >
                            Export for AI Analysis
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Upload or paste into Gemini, ChatGPT, or Claude for personalized coaching.
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                        triggerHaptic('light');
                        onClose();
                    }}
                    aria-label="Close export dialog"
                    className="min-h-[44px] min-w-[44px] -mt-1 -mr-1 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors active:scale-95 touch-manipulation cursor-pointer shrink-0"
                >
                    <X className="w-5 h-5" aria-hidden="true" />
                </button>
            </div>

            {/* Scope Picker */}
            <div className="space-y-1.5">
                <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Questions to Include
                </p>
                <div
                    role="radiogroup"
                    aria-label="Export question scope"
                    className="grid grid-cols-2 gap-2"
                >
                    <button
                        type="button"
                        role="radio"
                        aria-checked={effectiveScope === 'all'}
                        data-testid="ai-export-scope-all"
                        onClick={() => {
                            triggerHaptic('light');
                            setScope('all');
                        }}
                        className={`min-h-[54px] px-3.5 py-2.5 rounded-2xl border-2 text-left transition-all active:scale-95 touch-manipulation cursor-pointer ${
                            effectiveScope === 'all'
                                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-950 dark:text-indigo-100'
                                : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                        }`}
                    >
                        <span className="block text-xs sm:text-sm font-black">All Questions</span>
                        <span className="block text-[11px] opacity-75 tabular-nums">
                            {scopeCounts.all} Qs · Full paper
                        </span>
                    </button>

                    <button
                        type="button"
                        role="radio"
                        aria-checked={effectiveScope === 'mistakes_and_skipped'}
                        disabled={scopeCounts.mistakesAndSkipped === 0}
                        data-testid="ai-export-scope-mistakes"
                        onClick={() => {
                            triggerHaptic('light');
                            setScope('mistakes_and_skipped');
                        }}
                        className={`min-h-[54px] px-3.5 py-2.5 rounded-2xl border-2 text-left transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            effectiveScope === 'mistakes_and_skipped'
                                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-950 dark:text-indigo-100'
                                : 'bg-slate-50/70 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                        }`}
                    >
                        <span className="block text-xs sm:text-sm font-black">Wrong &amp; Skipped</span>
                        <span className="block text-[11px] opacity-75 tabular-nums">
                            {scopeCounts.mistakesAndSkipped} Qs · Focused
                        </span>
                    </button>
                </div>
            </div>

            {/* Optional Include Explanations Switch */}
            <button
                type="button"
                role="switch"
                aria-checked={includeExplanations}
                data-testid="ai-export-include-explanations-toggle"
                onClick={() => {
                    triggerHaptic('light');
                    setIncludeExplanations((prev) => !prev);
                }}
                className="w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-3 text-left transition-colors active:scale-[0.99] touch-manipulation cursor-pointer"
            >
                <div className="min-w-0">
                    <span className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                        Include Official Explanations
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Keep OFF for a smaller file so your AI explains cleanly in its own style.
                    </span>
                </div>
                <span
                    aria-hidden="true"
                    className={`w-11 h-6 rounded-full p-0.5 inline-flex items-center transition-colors shrink-0 ${
                        includeExplanations
                            ? 'bg-indigo-600 justify-end'
                            : 'bg-slate-300 dark:bg-slate-600 justify-start'
                    }`}
                >
                    <span className="w-5 h-5 rounded-full bg-white shadow-xs block" />
                </span>
            </button>

            {/* What's Inside + Privacy Pill */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 p-3 space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <div className="flex items-center justify-between gap-2 font-bold text-slate-800 dark:text-slate-100">
                    <span className="inline-flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-indigo-500 shrink-0" aria-hidden="true" />
                        <span>AI-Ready Prompt + Summary + {selectedQuestionCount} English Qs</span>
                    </span>
                    <span className="tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        ~{estimatedKb} KB .txt
                    </span>
                </div>
                <p className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Privacy-safe: excludes your email, phone, and Student ID.</span>
                </p>
            </div>

            {/* Action Buttons */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                    type="button"
                    disabled={Boolean(busyAction) || selectedQuestionCount === 0}
                    onClick={handleDownload}
                    data-testid="ai-export-download-btn"
                    className="min-h-[48px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-50"
                >
                    {busyAction === 'download' ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                    ) : isNative ? (
                        <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    ) : (
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{isNative ? 'Share / Save .txt' : 'Download .txt'}</span>
                </button>

                <button
                    type="button"
                    disabled={Boolean(busyAction) || selectedQuestionCount === 0}
                    onClick={handleCopy}
                    data-testid="ai-export-copy-btn"
                    className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-50"
                >
                    {busyAction === 'copy' ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                    ) : justCopied ? (
                        <Check className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                    ) : (
                        <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{justCopied ? 'Copied!' : 'Copy for AI'}</span>
                </button>
            </div>
        </NativeDialog>
    );
};
