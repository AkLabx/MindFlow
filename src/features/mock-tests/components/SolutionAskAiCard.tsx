import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Loader2, Mic, Square } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { MindFlowAiIcon } from '@/features/ai/components/MindFlowAiIcon';
import { supabase } from '@/lib/supabase';
import { triggerHaptic } from '@/lib/haptics';
import { sanitizeOutboundAiPrompt } from '@/lib/security/piiScrubber';
import {
    flattenExplanationV4ToText,
    hasV4Explanation,
    resolveQuestionOptionKeyV4,
} from '@/features/quiz/utils/quizV4Adapter';
import type { Question } from '@/types/models';

const LazyQuestionLiveDoubtDialog = lazy(() =>
    import('@/features/ai/components/QuestionLiveDoubtDialog').then((m) => ({
        default: m.QuestionLiveDoubtDialog,
    }))
);

const parseSseLine = (rawLine: string): string => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return '';
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') return '';
    try {
        const parsed = JSON.parse(payload);
        return (
            parsed?.candidates?.[0]?.content?.parts?.[0]?.text ??
            parsed?.delta ??
            parsed?.text ??
            ''
        );
    } catch {
        return '';
    }
};

interface SolutionAskAiCardProps {
    question: Question;
    correctOptionNumber: number | null;
    languageMode: 'bilingual' | 'english' | 'hindi';
    /** Optional user-selected answer for single-question Live Voice Doubt grounding. */
    userSelectedAnswer?: string | null;
    /** Notifies parent runners (e.g. LearningSession) to pause timers/shortcuts while Live Doubt dialog is open. */
    onLiveDoubtOpenChange?: (isOpen: boolean) => void;
}

const buildQuestionGroundContext = (
    question: Question,
    correctOptionNumber: number | null,
    languageMode: 'bilingual' | 'english' | 'hindi',
    doubtPrompt: string
): string => {
    const numberedOptions = (question.options ?? [])
        .map((opt, idx) => `${idx + 1}. ${opt}`)
        .join('\n');
    const optionKey = resolveQuestionOptionKeyV4(question);
    const expText = hasV4Explanation(question)
        ? flattenExplanationV4ToText(
              question.explanation_v4,
              languageMode === 'english' ? 'en' : languageMode === 'hindi' ? 'hi' : 'bilingual',
              question.render_meta?.lang_mode ?? 'BI'
          )
        : typeof question.explanation === 'string'
          ? question.explanation
          : question.explanation?.summary || question.explanation?.analysis_correct || '';

    const correctLine = optionKey.isDeleted
        ? 'Official Key Status: Deleted by Board (excluded from evaluation)'
        : `Correct Option${optionKey.isMultiAccepted ? 's' : ''}: ${
              optionKey.correctOptions.length > 0
                  ? optionKey.correctOptions.join(' / ')
                  : `${correctOptionNumber ? `${correctOptionNumber}. ` : ''}${question.correct}`
          }`;

    const langDirective =
        languageMode === 'hindi'
            ? 'Respond primarily in clear Hindi with English technical terms.'
            : languageMode === 'bilingual'
              ? 'Respond clearly in English (with concise Hindi terms if helpful).'
              : 'Respond clearly in English.';

    return [
        `You are MindFlow AI, an exam tutor helping a student review a mock test question.`,
        langDirective,
        `Keep the explanation crisp, well-structured, and easy to revise on mobile.`,
        ``,
        `Question: ${question.question}`,
        `Options:\n${numberedOptions}`,
        correctLine,
        expText ? `Reference Explanation: ${expText}` : '',
        ``,
        `Student Doubt: ${sanitizeOutboundAiPrompt(doubtPrompt)}`,
    ]
        .filter(Boolean)
        .join('\n');
};

/**
 * Inline MindFlow AI Doubt Card (`SS 2`) rendered directly below solution feedback.
 * Streams real grounded tutor responses from `RUNTIME_CONFIG.CHAT_AI_URL`.
 */
export const SolutionAskAiCard: React.FC<SolutionAskAiCardProps> = React.memo(({
    question,
    correctOptionNumber,
    languageMode,
    userSelectedAnswer = null,
    onLiveDoubtOpenChange,
}) => {
    const [customDoubt, setCustomDoubt] = useState('');
    const [activePromptLabel, setActivePromptLabel] = useState<string | null>(null);
    const [responseText, setResponseText] = useState('');
    const [isStreaming, setIsStreaming] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const [isLiveDoubtOpen, setIsLiveDoubtOpen] = useState(false);
    const [liveDoubtStatus, setLiveDoubtStatus] = useState<{
        connectionState: string;
        isSpeaking: boolean;
        isMuted: boolean;
    } | null>(null);
    const abortRef = useRef<AbortController | null>(null);
    const streamRafRef = useRef<number | null>(null);
    const onLiveDoubtOpenChangeRef = useRef(onLiveDoubtOpenChange);
    onLiveDoubtOpenChangeRef.current = onLiveDoubtOpenChange;

    const setLiveDoubtOpenSynced = (next: boolean) => {
        setIsLiveDoubtOpen(next);
        onLiveDoubtOpenChangeRef.current?.(next);
    };

    const cancelPendingStreamRaf = () => {
        if (streamRafRef.current !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(streamRafRef.current);
            streamRafRef.current = null;
        }
    };

    const chips = useMemo(() => {
        const optionLabel =
            typeof correctOptionNumber === 'number' &&
            Number.isFinite(correctOptionNumber) &&
            correctOptionNumber >= 1 &&
            correctOptionNumber <= 26
                ? String.fromCharCode(64 + Math.trunc(correctOptionNumber))
                : null;
        return [
            optionLabel ? `Why is ${optionLabel} correct?` : 'Why is this correct?',
            'Why are other options traps?',
            '5-sec memory trick',
            'Shortcut trick',
            'Explain step by step',
            'Similar question',
        ];
    }, [correctOptionNumber]);

    // Cancel any active stream and reset card state when switching questions
    useEffect(() => {
        abortRef.current?.abort();
        abortRef.current = null;
        cancelPendingStreamRaf();
        setCustomDoubt('');
        setActivePromptLabel(null);
        setResponseText('');
        setIsStreaming(false);
        setErrorMessage(null);
        setIsLiveDoubtOpen(false);
        onLiveDoubtOpenChangeRef.current?.(false);
    }, [question.id]);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            abortRef.current?.abort();
            cancelPendingStreamRaf();
            onLiveDoubtOpenChangeRef.current?.(false);
        };
    }, []);

    const handleStopStreaming = () => {
        triggerHaptic('light');
        abortRef.current?.abort();
        abortRef.current = null;
        cancelPendingStreamRaf();
        setIsStreaming(false);
    };

    const submitPrompt = async (promptText: string) => {
        // Strip control characters and enforce <=500 char ceiling (#28)
        const trimmed = promptText
            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
            .trim()
            .slice(0, 500);
        if (!trimmed) return;

        triggerHaptic('light');
        abortRef.current?.abort();
        cancelPendingStreamRaf();
        const controller = new AbortController();
        abortRef.current = controller;

        setActivePromptLabel(trimmed);
        setResponseText('');
        setErrorMessage(null);

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            setIsStreaming(false);
            setErrorMessage('You appear to be offline. Reconnect and tap Retry to ask MindFlow AI.');
            return;
        }

        setIsStreaming(true);

        try {
            const { data } = await supabase.auth.getSession();
            const token = data?.session?.access_token;
            if (!token) {
                throw new Error('Please sign in to ask MindFlow AI.');
            }

            const groundedPrompt = buildQuestionGroundContext(
                question,
                correctOptionNumber,
                languageMode,
                trimmed
            );

            const { RUNTIME_CONFIG } = await import('@/lib/runtimeConfig');
            const chatUrl =
                RUNTIME_CONFIG?.CHAT_AI_URL ||
                `${(supabase as any)?.supabaseUrl ?? ''}/functions/v1/chat-ai`;

            const response = await fetch(chatUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                },
                body: JSON.stringify({
                    messages: [{ role: 'user', content: groundedPrompt }],
                    requestedModel: 'gemini-3.1-flash-lite',
                }),
                signal: controller.signal,
            });

            if (!response.ok) {
                throw new Error(`MindFlow AI returned status ${response.status}.`);
            }

            const reader = response.body?.getReader();
            if (!reader) {
                const rawJson = await response.json().catch(() => null);
                const text =
                    rawJson?.candidates?.[0]?.content?.parts?.[0]?.text ||
                    rawJson?.text ||
                    '';
                if (!text) throw new Error('Empty response from MindFlow AI.');
                if (!controller.signal.aborted) {
                    setResponseText(text);
                }
                return;
            }

            const decoder = new TextDecoder();
            let buffer = '';
            let accumulated = '';

            const scheduleStreamRender = (snapshot: string) => {
                if (typeof requestAnimationFrame !== 'function') {
                    if (!controller.signal.aborted) setResponseText(snapshot);
                    return;
                }
                if (streamRafRef.current !== null) return;
                streamRafRef.current = requestAnimationFrame(() => {
                    streamRafRef.current = null;
                    if (!controller.signal.aborted) {
                        setResponseText(snapshot);
                    }
                });
            };

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (controller.signal.aborted) return;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() ?? '';

                for (const rawLine of lines) {
                    const chunk = parseSseLine(rawLine);
                    if (chunk) {
                        accumulated += chunk;
                        scheduleStreamRender(accumulated);
                    }
                }
            }

            // Flush remaining decoder bytes and any trailing SSE line without a newline
            buffer += decoder.decode();
            if (buffer.trim()) {
                for (const trailingLine of buffer.split('\n')) {
                    const chunk = parseSseLine(trailingLine);
                    if (chunk) {
                        accumulated += chunk;
                    }
                }
            }

            cancelPendingStreamRaf();
            if (accumulated && !controller.signal.aborted) {
                setResponseText(accumulated);
            }

            if (!accumulated && !controller.signal.aborted) {
                setErrorMessage('Could not generate a response. Please try again.');
            }
        } catch (err: any) {
            if (controller.signal.aborted || err?.name === 'AbortError') return;
            setErrorMessage(
                err?.message || 'Unable to reach MindFlow AI right now. Please try again.'
            );
        } finally {
            cancelPendingStreamRaf();
            if (!controller.signal.aborted) {
                setIsStreaming(false);
            }
        }
    };

    const handleFormSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!customDoubt.trim() || isStreaming) return;
        const nextPrompt = customDoubt;
        setCustomDoubt('');
        void submitPrompt(nextPrompt);
    };

    return (
        <section
            data-testid="solution-ask-ai-card"
            aria-label="Ask MindFlow AI"
            className="rounded-2xl bg-indigo-50/75 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 p-4 space-y-3.5"
        >
            <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                        <MindFlowAiIcon variant="tutor" size="sm" state="waving" />
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            Still confused? Ask MindFlow AI
                        </h3>
                    </div>
                    <button
                        type="button"
                        data-testid="solution-ask-live-btn"
                        aria-pressed={isLiveDoubtOpen}
                        onClick={() => {
                            triggerHaptic('medium');
                            if (isLiveDoubtOpen) {
                                setLiveDoubtStatus(null);
                                setLiveDoubtOpenSynced(false);
                            } else {
                                setLiveDoubtOpenSynced(true);
                            }
                        }}
                        aria-label={
                            isLiveDoubtOpen
                                ? 'Stop live voice doubt with MindFlow AI'
                                : 'Ask MindFlow AI live by voice about this question'
                        }
                        className={
                            isLiveDoubtOpen
                                ? 'min-h-[44px] px-3.5 py-2 rounded-full bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-600 text-white text-xs font-extrabold inline-flex items-center gap-2 shadow-md ring-2 ring-emerald-300/70 active:scale-95 transition-all touch-manipulation shrink-0 cursor-pointer'
                                : 'min-h-[44px] px-3.5 py-2 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm active:scale-95 transition-all touch-manipulation shrink-0 cursor-pointer'
                        }
                    >
                        {isLiveDoubtOpen ? (
                            <>
                                <span className="inline-flex items-center gap-0.5 h-4" aria-hidden="true">
                                    {[0, 140, 280, 90].map((delayMs, i) => (
                                        <span
                                            key={i}
                                            className="mf-live-btn-wave-bar w-0.5 rounded-full bg-white"
                                            style={{
                                                height: liveDoubtStatus?.isMuted ? '4px' : i % 2 === 0 ? '12px' : '16px',
                                                animationDelay: `${delayMs}ms`,
                                                animationPlayState: liveDoubtStatus?.isMuted ? 'paused' : 'running',
                                            }}
                                        />
                                    ))}
                                </span>
                                <span>
                                    {liveDoubtStatus?.connectionState === 'connecting'
                                        ? 'Connecting…'
                                        : liveDoubtStatus?.isSpeaking
                                          ? 'Speaking…'
                                          : liveDoubtStatus?.isMuted
                                            ? 'Muted'
                                            : 'Live · Stop'}
                                </span>
                            </>
                        ) : (
                            <>
                                <span className="relative inline-flex items-center justify-center">
                                    <Mic className="w-3.5 h-3.5 stroke-[2.4]" aria-hidden="true" />
                                    <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                                </span>
                                <span>Ask Live</span>
                            </>
                        )}
                    </button>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                    Spot distractor traps, get 5-second memory tricks, type a doubt, or talk live
                </p>
            </div>

            {/* 4 Quick Prompt Chips */}
            <div className="flex flex-wrap gap-2">
                {chips.map((chipLabel) => (
                    <button
                        key={chipLabel}
                        type="button"
                        disabled={isStreaming}
                        onClick={() => void submitPrompt(chipLabel)}
                        className="min-h-[44px] px-3.5 py-2 rounded-full bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-50 dark:hover:bg-indigo-950/60 active:scale-95 transition-all disabled:opacity-60 touch-manipulation cursor-pointer"
                    >
                        {chipLabel}
                    </button>
                ))}
            </div>

            {/* Custom Doubt Input Pill */}
            <form
                onSubmit={handleFormSubmit}
                className="flex items-center gap-2 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 pl-4 pr-1.5 py-1.5 shadow-2xs focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15"
            >
                <input
                    type="text"
                    value={customDoubt}
                    maxLength={500}
                    onChange={(e) => setCustomDoubt(e.target.value)}
                    placeholder="Ask your own doubt..."
                    aria-label="Ask your own doubt"
                    data-testid="solution-ai-doubt-input"
                    className="flex-1 min-w-0 min-h-[44px] bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-hidden scroll-mb-24"
                />
                <button
                    type="submit"
                    disabled={!customDoubt.trim() || isStreaming}
                    aria-label="Send doubt to MindFlow AI"
                    data-testid="solution-ai-send-btn"
                    className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 dark:disabled:bg-indigo-900 text-white inline-flex items-center justify-center shrink-0 transition-colors active:scale-95 touch-manipulation cursor-pointer"
                >
                    {isStreaming ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                        <ArrowUp className="w-4 h-4" aria-hidden="true" />
                    )}
                </button>
            </form>

            {/* Live AI Response Area */}
            {(activePromptLabel || responseText || errorMessage || isStreaming) && (
                <div
                    data-testid="solution-ai-response-box"
                    className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900/60 p-3.5 space-y-2"
                >
                    {(activePromptLabel || isStreaming) && (
                        <div className="flex items-center justify-between gap-2">
                            {activePromptLabel ? (
                                <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 truncate">
                                    {activePromptLabel}
                                </div>
                            ) : (
                                <span />
                            )}
                            {isStreaming && (
                                <button
                                    type="button"
                                    onClick={handleStopStreaming}
                                    data-testid="solution-ai-stop-btn"
                                    aria-label="Stop AI response"
                                    className="min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 active:scale-95 touch-manipulation cursor-pointer"
                                >
                                    <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                                    <span>Stop</span>
                                </button>
                            )}
                        </div>
                    )}
                    {isStreaming && !responseText && (
                        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
                            <span>MindFlow AI is thinking...</span>
                        </div>
                    )}
                    {responseText && (
                        <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed selectable-text">
                            <MarkdownRenderer content={responseText} />
                        </div>
                    )}
                    {errorMessage && (
                        <div
                            role="alert"
                            className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs text-rose-700 dark:text-rose-200 font-medium"
                        >
                            <span>{errorMessage}</span>
                            {activePromptLabel && (
                                <button
                                    type="button"
                                    onClick={() => void submitPrompt(activePromptLabel)}
                                    data-testid="solution-ai-retry-btn"
                                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-700 text-rose-700 dark:text-rose-200 font-bold shrink-0 active:scale-95 touch-manipulation cursor-pointer"
                                >
                                    Retry
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
            {isLiveDoubtOpen && (
                <Suspense fallback={null}>
                    <LazyQuestionLiveDoubtDialog
                        isOpen={isLiveDoubtOpen}
                        onClose={() => {
                            setLiveDoubtStatus(null);
                            setLiveDoubtOpenSynced(false);
                        }}
                        question={question}
                        userSelectedAnswer={userSelectedAnswer}
                        correctOptionNumber={correctOptionNumber}
                        languageMode={languageMode}
                        onStatusChange={setLiveDoubtStatus}
                    />
                </Suspense>
            )}
        </section>
    );
});
SolutionAskAiCard.displayName = 'SolutionAskAiCard';
