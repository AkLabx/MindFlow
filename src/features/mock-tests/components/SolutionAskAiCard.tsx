import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Loader2, Sparkles } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { supabase } from '@/lib/supabase';
import { triggerHaptic } from '@/lib/haptics';
import type { Question } from '@/types/models';

interface SolutionAskAiCardProps {
    question: Question;
    correctOptionNumber: number | null;
    languageMode: 'bilingual' | 'english' | 'hindi';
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
    const expText =
        typeof question.explanation === 'string'
            ? question.explanation
            : question.explanation?.summary ||
              question.explanation?.analysis_correct ||
              '';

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
        `Correct Option: ${correctOptionNumber ? `${correctOptionNumber}. ` : ''}${question.correct}`,
        expText ? `Reference Explanation: ${expText}` : '',
        ``,
        `Student Doubt: ${doubtPrompt}`,
    ]
        .filter(Boolean)
        .join('\n');
};

/**
 * Inline MindFlow AI Doubt Card (`SS 2`) rendered directly below solution feedback.
 * Streams real grounded tutor responses from `RUNTIME_CONFIG.CHAT_AI_URL`.
 */
export const SolutionAskAiCard: React.FC<SolutionAskAiCardProps> = ({
    question,
    correctOptionNumber,
    languageMode,
}) => {
    const [customDoubt, setCustomDoubt] = useState('');
    const [activePromptLabel, setActivePromptLabel] = useState<string | null>(null);
    const [responseText, setResponseText] = useState('');
    const [isStreaming, setIsStreaming] = useState(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    const abortRef = useRef<AbortController | null>(null);

    const chips = useMemo(
        () => [
            correctOptionNumber
                ? `Why is ${correctOptionNumber} correct?`
                : 'Why is this correct?',
            'Explain step by step',
            'Shortcut trick',
            'Similar question',
        ],
        [correctOptionNumber]
    );

    // Cancel any active stream and reset card state when switching questions
    useEffect(() => {
        abortRef.current?.abort();
        abortRef.current = null;
        setCustomDoubt('');
        setActivePromptLabel(null);
        setResponseText('');
        setIsStreaming(false);
        setErrorMessage(null);
    }, [question.id]);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            abortRef.current?.abort();
        };
    }, []);

    const submitPrompt = async (promptText: string) => {
        const trimmed = promptText.trim();
        if (!trimmed) return;

        triggerHaptic('light');
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        setActivePromptLabel(trimmed);
        setResponseText('');
        setErrorMessage(null);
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

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                if (controller.signal.aborted) return;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop() ?? '';

                for (const rawLine of lines) {
                    const line = rawLine.trim();
                    if (!line.startsWith('data: ')) continue;
                    const payload = line.slice(6).trim();
                    if (!payload || payload === '[DONE]') continue;

                    try {
                        const parsed = JSON.parse(payload);
                        const chunk =
                            parsed?.candidates?.[0]?.content?.parts?.[0]?.text ??
                            parsed?.delta ??
                            parsed?.text ??
                            '';
                        if (chunk) {
                            accumulated += chunk;
                            if (!controller.signal.aborted) {
                                setResponseText(accumulated);
                            }
                        }
                    } catch {
                        // Ignore incomplete JSON line split across stream chunks
                    }
                }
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
            <div className="space-y-1">
                <div className="flex items-center gap-2">
                    <Sparkles
                        className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0"
                        aria-hidden="true"
                    />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Still confused? Ask MindFlow AI
                    </h3>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                    Get a step-by-step explanation for this question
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
                        className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-50 dark:hover:bg-indigo-950/60 active:scale-95 transition-all disabled:opacity-60 touch-manipulation cursor-pointer"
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
                    onChange={(e) => setCustomDoubt(e.target.value)}
                    placeholder="Ask your own doubt..."
                    aria-label="Ask your own doubt"
                    data-testid="solution-ai-doubt-input"
                    className="flex-1 min-w-0 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-hidden scroll-mb-24"
                />
                <button
                    type="submit"
                    disabled={!customDoubt.trim() || isStreaming}
                    aria-label="Send doubt to MindFlow AI"
                    data-testid="solution-ai-send-btn"
                    className="w-9 h-9 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 dark:disabled:bg-indigo-900 text-white inline-flex items-center justify-center shrink-0 transition-colors active:scale-95 cursor-pointer"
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
                    {activePromptLabel && (
                        <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                            {activePromptLabel}
                        </div>
                    )}
                    {isStreaming && !responseText && (
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
                            <span>MindFlow AI is thinking...</span>
                        </div>
                    )}
                    {responseText && (
                        <div className="text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                            <MarkdownRenderer content={responseText} />
                        </div>
                    )}
                    {errorMessage && (
                        <div className="flex items-center justify-between gap-2 text-xs text-rose-600 dark:text-rose-400 font-medium">
                            <span>{errorMessage}</span>
                            {activePromptLabel && (
                                <button
                                    type="button"
                                    onClick={() => void submitPrompt(activePromptLabel)}
                                    className="px-2.5 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 font-bold shrink-0 cursor-pointer"
                                >
                                    Retry
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
};
