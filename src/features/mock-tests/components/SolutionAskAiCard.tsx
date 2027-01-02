import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Loader2, Mic, RotateCcw } from 'lucide-react';
import { MindFlowAiIcon } from '@/features/ai/components/MindFlowAiIcon';
import { supabase } from '@/lib/supabase';
import { triggerHaptic } from '@/lib/haptics';
import { sanitizeOutboundAiPrompt } from '@/lib/security/piiScrubber';
import {
    flattenExplanationV4ToText,
    hasV4Explanation,
    resolveQuestionOptionKeyV4,
} from '@/features/quiz/utils/quizV4Adapter';
import {
    getSubjectDoubtPrompts,
    resolveCanonicalDoubtSubject,
    type ResolvedDoubtPromptChip,
} from '../config/subjectDoubtPrompts';
import { SolutionDoubtThread, type DoubtChatMessage } from './SolutionDoubtThread';
import type { Question } from '@/types/models';

const LazyQuestionLiveDoubtDialog = lazy(() =>
    import('@/features/ai/components/QuestionLiveDoubtDialog').then((m) => ({
        default: m.QuestionLiveDoubtDialog,
    }))
);

/**
 * Bounded session-scoped memory cache preserving per-question doubt threads while
 * navigating back & forth between questions during an active quiz/solution session.
 */
const MAX_CACHED_DOUBT_THREADS = 50;
const MAX_OUTBOUND_HISTORY_MESSAGES = 20;
const SESSION_DOUBT_THREADS = new Map<string, DoubtChatMessage[]>();

const readSessionDoubtThread = (questionId: string): DoubtChatMessage[] => {
    const cached = SESSION_DOUBT_THREADS.get(questionId);
    if (!cached) return [];
    // Refresh LRU recency
    SESSION_DOUBT_THREADS.delete(questionId);
    SESSION_DOUBT_THREADS.set(questionId, cached);
    return cached;
};

const writeSessionDoubtThread = (questionId: string, messages: DoubtChatMessage[]): void => {
    if (!questionId) return;
    if (messages.length === 0) {
        SESSION_DOUBT_THREADS.delete(questionId);
        return;
    }
    if (SESSION_DOUBT_THREADS.has(questionId)) {
        SESSION_DOUBT_THREADS.delete(questionId);
    } else if (SESSION_DOUBT_THREADS.size >= MAX_CACHED_DOUBT_THREADS) {
        const oldestKey = SESSION_DOUBT_THREADS.keys().next().value;
        if (oldestKey !== undefined) {
            SESSION_DOUBT_THREADS.delete(oldestKey);
        }
    }
    SESSION_DOUBT_THREADS.set(questionId, messages);
};

/** Clears the in-memory session doubt chat cache (used in tests or explicit session resets). */
export const clearSessionDoubtThreads = (): void => {
    SESSION_DOUBT_THREADS.clear();
};

const createMessageId = (prefix: 'u' | 'a'): string =>
    `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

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
    /** Optional user-selected answer for single-question grounding & Live Voice Doubt. */
    userSelectedAnswer?: string | null;
    /** Notifies parent runners (e.g. LearningSession) to pause timers/shortcuts while Live Doubt dialog is open. */
    onLiveDoubtOpenChange?: (isOpen: boolean) => void;
}

const buildTurnOneGroundedContext = (
    question: Question,
    correctOptionNumber: number | null,
    languageMode: 'bilingual' | 'english' | 'hindi',
    userSelectedAnswer: string | null | undefined,
    doubtPrompt: string,
    aiInstruction?: string
): string => {
    const numberedOptions = (question.options ?? [])
        .map((opt, idx) => `${String.fromCharCode(65 + idx)}. ${opt}`)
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
                  : `${correctOptionNumber ? `${String.fromCharCode(64 + correctOptionNumber)}. ` : ''}${question.correct}`
          }`;

    const subjectLabel =
        resolveCanonicalDoubtSubject(question.subject ?? question.classification?.subject) ??
        question.subject ??
        question.classification?.subject ??
        '';

    const langDirective =
        languageMode === 'hindi'
            ? 'Respond primarily in clear Hindi with English technical terms.'
            : languageMode === 'bilingual'
              ? 'Respond clearly in English (with concise Hindi terms if helpful).'
              : 'Respond clearly in English.';

    const cleanDoubt = sanitizeOutboundAiPrompt(doubtPrompt);

    return [
        `You are MindFlow AI, an exam tutor helping a student in a multi-turn doubt chat about ONE specific MCQ.`,
        langDirective,
        `Keep each reply crisp, well-structured, conversational, and easy to read on mobile. Remember earlier turns in this conversation.`,
        ``,
        subjectLabel ? `Subject: ${subjectLabel}` : '',
        `Question: ${question.question}`,
        `Options:\n${numberedOptions}`,
        correctLine,
        userSelectedAnswer ? `Student's Selected Answer: ${userSelectedAnswer}` : '',
        expText ? `Reference Explanation: ${expText}` : '',
        ``,
        `Student Doubt: ${cleanDoubt}`,
        aiInstruction ? `Tutor Focus: ${aiInstruction}` : '',
    ]
        .filter(Boolean)
        .join('\n');
};

const buildOutboundMultiTurnMessages = (
    question: Question,
    correctOptionNumber: number | null,
    languageMode: 'bilingual' | 'english' | 'hindi',
    userSelectedAnswer: string | null | undefined,
    historyUpToTargetUser: DoubtChatMessage[]
): Array<{ role: 'user' | 'model'; content: string }> => {
    const validTurns = historyUpToTargetUser.filter(
        (m) =>
            (m.role === 'user' && Boolean(m.displayText.trim())) ||
            (m.role === 'model' && Boolean(m.displayText.trim()) && !m.errorMessage)
    );
    if (validTurns.length === 0) return [];

    const firstUserIdx = validTurns.findIndex((m) => m.role === 'user');
    if (firstUserIdx < 0) return [];

    const firstTurn = validTurns[firstUserIdx];
    const groundedFirstMsg = {
        role: 'user' as const,
        content: buildTurnOneGroundedContext(
            question,
            correctOptionNumber,
            languageMode,
            userSelectedAnswer,
            firstTurn.displayText,
            firstTurn.aiInstruction
        ),
    };

    const restTurns = validTurns.slice(firstUserIdx + 1).map((m) => {
        if (m.role === 'user') {
            const safeText = sanitizeOutboundAiPrompt(m.displayText);
            return {
                role: 'user' as const,
                content: m.aiInstruction
                    ? `${safeText}\n(Tutor Focus: ${m.aiInstruction})`
                    : safeText,
            };
        }
        return {
            role: 'model' as const,
            content: m.displayText,
        };
    });

    // Keep Turn 1's grounded context anchored and slide a safe window over recent follow-ups
    const maxTrailing = MAX_OUTBOUND_HISTORY_MESSAGES - 1;
    const boundedRest =
        restTurns.length > maxTrailing ? restTurns.slice(restTurns.length - maxTrailing) : restTurns;

    return [groundedFirstMsg, ...boundedRest];
};

/**
 * Inline MindFlow AI Doubt Chat Card rendered directly below solution feedback.
 * - Customizes quick prompt chips by canonical subject (3 fixed universal + 3 subject-specific)
 * - Transforms cleanly into a full multi-turn inline chat thread on first prompt or custom doubt
 * - Preserves each question's thread in session memory while navigating across questions
 */
export const SolutionAskAiCard: React.FC<SolutionAskAiCardProps> = React.memo(
    ({
        question,
        correctOptionNumber,
        languageMode,
        userSelectedAnswer = null,
        onLiveDoubtOpenChange,
    }) => {
        const [customDoubt, setCustomDoubt] = useState('');
        const [messages, setMessages] = useState<DoubtChatMessage[]>(() =>
            readSessionDoubtThread(question.id)
        );
        const [isStreaming, setIsStreaming] = useState(false);
        const [isLiveDoubtOpen, setIsLiveDoubtOpen] = useState(false);
        const [liveDoubtStatus, setLiveDoubtStatus] = useState<{
            connectionState: string;
            isSpeaking: boolean;
            isMuted: boolean;
        } | null>(null);

        const abortRef = useRef<AbortController | null>(null);
        const streamRafRef = useRef<number | null>(null);
        const activeQuestionIdRef = useRef<string>(question.id);
        const requestSeqRef = useRef<number>(0);
        const messagesRef = useRef<DoubtChatMessage[]>(messages);
        messagesRef.current = messages;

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

        const commitMessagesForQuestion = useCallback(
            (targetQuestionId: string, updater: (prev: DoubtChatMessage[]) => DoubtChatMessage[]) => {
                const base =
                    activeQuestionIdRef.current === targetQuestionId
                        ? messagesRef.current
                        : readSessionDoubtThread(targetQuestionId);
                const next = updater(base);
                writeSessionDoubtThread(targetQuestionId, next);
                if (activeQuestionIdRef.current === targetQuestionId) {
                    messagesRef.current = next;
                    setMessages(next);
                }
            },
            []
        );

        const subjectName = question.subject ?? question.classification?.subject ?? null;
        const chips = useMemo(
            () =>
                getSubjectDoubtPrompts({
                    subject: subjectName,
                    correctOptionNumber,
                    languageMode,
                }),
            [subjectName, correctOptionNumber, languageMode]
        );

        // Hydrate cached thread for new question & cleanly abort any in-flight stream from the previous question
        useEffect(() => {
            const prevQuestionId = activeQuestionIdRef.current;
            if (prevQuestionId !== question.id) {
                abortRef.current?.abort();
                abortRef.current = null;
                cancelPendingStreamRaf();
                requestSeqRef.current += 1;

                // Ensure previous question's cached thread isn't left marked as streaming
                const prevThread = readSessionDoubtThread(prevQuestionId);
                if (prevThread.some((m) => m.isStreaming)) {
                    writeSessionDoubtThread(
                        prevQuestionId,
                        prevThread.map((m) =>
                            m.isStreaming
                                ? {
                                      ...m,
                                      isStreaming: false,
                                      errorMessage: m.displayText
                                          ? m.errorMessage
                                          : 'Response stopped.',
                                  }
                                : m
                        )
                    );
                }
            }

            activeQuestionIdRef.current = question.id;
            const restored = readSessionDoubtThread(question.id);
            messagesRef.current = restored;
            setMessages(restored);
            setCustomDoubt('');
            setIsStreaming(false);
            setIsLiveDoubtOpen(false);
            onLiveDoubtOpenChangeRef.current?.(false);
        }, [question.id]);

        // Cleanup on unmount
        useEffect(() => {
            return () => {
                abortRef.current?.abort();
                cancelPendingStreamRaf();
                const currentId = activeQuestionIdRef.current;
                const currentThread = readSessionDoubtThread(currentId);
                if (currentThread.some((m) => m.isStreaming)) {
                    writeSessionDoubtThread(
                        currentId,
                        currentThread.map((m) =>
                            m.isStreaming ? { ...m, isStreaming: false } : m
                        )
                    );
                }
                onLiveDoubtOpenChangeRef.current?.(false);
            };
        }, []);

        const handleStopStreaming = useCallback(() => {
            triggerHaptic('light');
            const targetQuestionId = activeQuestionIdRef.current;
            abortRef.current?.abort();
            abortRef.current = null;
            cancelPendingStreamRaf();
            requestSeqRef.current += 1;
            setIsStreaming(false);

            commitMessagesForQuestion(targetQuestionId, (prev) =>
                prev.map((m) =>
                    m.isStreaming
                        ? {
                              ...m,
                              isStreaming: false,
                              errorMessage: m.displayText ? null : 'Response stopped.',
                          }
                        : m
                )
            );
        }, [commitMessagesForQuestion]);

        const handleResetChat = useCallback(() => {
            triggerHaptic('light');
            const targetQuestionId = activeQuestionIdRef.current;
            abortRef.current?.abort();
            abortRef.current = null;
            cancelPendingStreamRaf();
            requestSeqRef.current += 1;
            setIsStreaming(false);
            setCustomDoubt('');
            commitMessagesForQuestion(targetQuestionId, () => []);
        }, [commitMessagesForQuestion]);

        const streamAssistantReply = useCallback(
            async (
                targetQuestionId: string,
                assistantMsgId: string,
                historyUpToUser: DoubtChatMessage[]
            ) => {
                abortRef.current?.abort();
                cancelPendingStreamRaf();
                const controller = new AbortController();
                abortRef.current = controller;
                const mySeq = ++requestSeqRef.current;

                const isCurrentRequest = () =>
                    !controller.signal.aborted && requestSeqRef.current === mySeq;

                if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                    if (activeQuestionIdRef.current === targetQuestionId) {
                        setIsStreaming(false);
                    }
                    commitMessagesForQuestion(targetQuestionId, (prev) =>
                        prev.map((m) =>
                            m.id === assistantMsgId
                                ? {
                                      ...m,
                                      isStreaming: false,
                                      errorMessage:
                                          'You appear to be offline. Reconnect and tap Retry to ask MindFlow AI.',
                                  }
                                : m
                        )
                    );
                    return;
                }

                if (activeQuestionIdRef.current === targetQuestionId) {
                    setIsStreaming(true);
                }

                try {
                    const { data } = await supabase.auth.getSession();
                    const token = data?.session?.access_token;
                    if (!token) {
                        throw new Error('Please sign in to ask MindFlow AI.');
                    }

                    const outboundMessages = buildOutboundMultiTurnMessages(
                        question,
                        correctOptionNumber,
                        languageMode,
                        userSelectedAnswer,
                        historyUpToUser
                    );
                    if (outboundMessages.length === 0) {
                        throw new Error('Please enter a doubt to ask MindFlow AI.');
                    }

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
                            messages: outboundMessages,
                            requestedModel: 'gemini-3.1-flash-lite',
                        }),
                        signal: controller.signal,
                    });

                    if (!response.ok) {
                        throw new Error(`MindFlow AI returned status ${response.status}.`);
                    }

                    const updateAssistantText = (snapshot: string, done = false) => {
                        commitMessagesForQuestion(targetQuestionId, (prev) =>
                            prev.map((m) =>
                                m.id === assistantMsgId
                                    ? {
                                          ...m,
                                          displayText: snapshot,
                                          isStreaming: !done,
                                          errorMessage: null,
                                      }
                                    : m
                            )
                        );
                    };

                    const reader = response.body?.getReader();
                    if (!reader) {
                        const rawJson = await response.json().catch(() => null);
                        const text =
                            rawJson?.candidates?.[0]?.content?.parts?.[0]?.text ||
                            rawJson?.text ||
                            '';
                        if (!text) throw new Error('Empty response from MindFlow AI.');
                        if (isCurrentRequest()) {
                            updateAssistantText(text, true);
                        }
                        return;
                    }

                    const decoder = new TextDecoder();
                    let buffer = '';
                    let accumulated = '';

                    const scheduleStreamRender = (snapshot: string) => {
                        if (typeof requestAnimationFrame !== 'function') {
                            if (isCurrentRequest()) updateAssistantText(snapshot, false);
                            return;
                        }
                        if (streamRafRef.current !== null) return;
                        streamRafRef.current = requestAnimationFrame(() => {
                            streamRafRef.current = null;
                            if (isCurrentRequest()) {
                                updateAssistantText(snapshot, false);
                            }
                        });
                    };

                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        if (!isCurrentRequest()) return;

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
                    if (!isCurrentRequest()) return;

                    if (accumulated) {
                        updateAssistantText(accumulated, true);
                    } else {
                        commitMessagesForQuestion(targetQuestionId, (prev) =>
                            prev.map((m) =>
                                m.id === assistantMsgId
                                    ? {
                                          ...m,
                                          isStreaming: false,
                                          errorMessage:
                                              'Could not generate a response. Please try again.',
                                      }
                                    : m
                            )
                        );
                    }
                } catch (err: any) {
                    if (controller.signal.aborted || err?.name === 'AbortError') return;
                    if (requestSeqRef.current !== mySeq) return;
                    commitMessagesForQuestion(targetQuestionId, (prev) =>
                        prev.map((m) =>
                            m.id === assistantMsgId
                                ? {
                                      ...m,
                                      isStreaming: false,
                                      errorMessage:
                                          err?.message ||
                                          'Unable to reach MindFlow AI right now. Please try again.',
                                  }
                                : m
                        )
                    );
                } finally {
                    cancelPendingStreamRaf();
                    if (
                        requestSeqRef.current === mySeq &&
                        activeQuestionIdRef.current === targetQuestionId
                    ) {
                        setIsStreaming(false);
                    }
                }
            },
            [
                commitMessagesForQuestion,
                correctOptionNumber,
                languageMode,
                question,
                userSelectedAnswer,
            ]
        );

        const submitPrompt = useCallback(
            async (promptText: string, aiInstruction?: string) => {
                // Strip control characters and enforce <=500 char ceiling (#28)
                const trimmed = promptText
                    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
                    .trim()
                    .slice(0, 500);
                if (!trimmed) return;

                triggerHaptic('light');
                const targetQuestionId = question.id;
                const userMsg: DoubtChatMessage = {
                    id: createMessageId('u'),
                    role: 'user',
                    displayText: trimmed,
                    aiInstruction,
                };
                const assistantMsg: DoubtChatMessage = {
                    id: createMessageId('a'),
                    role: 'model',
                    displayText: '',
                    isStreaming: true,
                    errorMessage: null,
                };

                const historyUpToUser = [...messagesRef.current, userMsg];
                commitMessagesForQuestion(targetQuestionId, (prev) => [
                    ...prev,
                    userMsg,
                    assistantMsg,
                ]);

                await streamAssistantReply(targetQuestionId, assistantMsg.id, historyUpToUser);
            },
            [commitMessagesForQuestion, question.id, streamAssistantReply]
        );

        const handleRetryTurn = useCallback(
            (failedAssistantMessageId: string) => {
                if (isStreaming) return;
                const targetQuestionId = question.id;
                const current = messagesRef.current;
                const failedIdx = current.findIndex((m) => m.id === failedAssistantMessageId);
                if (failedIdx < 1) return;

                triggerHaptic('light');
                const historyUpToUser = current.slice(0, failedIdx);
                commitMessagesForQuestion(targetQuestionId, (prev) =>
                    prev.map((m) =>
                        m.id === failedAssistantMessageId
                            ? {
                                  ...m,
                                  displayText: '',
                                  isStreaming: true,
                                  errorMessage: null,
                              }
                            : m
                    )
                );

                void streamAssistantReply(
                    targetQuestionId,
                    failedAssistantMessageId,
                    historyUpToUser
                );
            },
            [commitMessagesForQuestion, isStreaming, question.id, streamAssistantReply]
        );

        const handleChipClick = (chip: ResolvedDoubtPromptChip) => {
            if (isStreaming) return;
            void submitPrompt(chip.label, chip.aiInstruction);
        };

        const handleFormSubmit = (e: React.FormEvent) => {
            e.preventDefault();
            if (!customDoubt.trim() || isStreaming) return;
            const nextPrompt = customDoubt;
            setCustomDoubt('');
            void submitPrompt(nextPrompt);
        };

        const hasConversation = messages.length > 0;
        const inputPlaceholder =
            languageMode === 'hindi'
                ? hasConversation
                    ? 'आगे का सवाल पूछें...'
                    : 'अपना संदेह पूछें...'
                : hasConversation
                  ? 'Ask a follow-up doubt...'
                  : 'Ask your own doubt...';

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
                        <div className="flex items-center gap-1.5 shrink-0">
                            {hasConversation && (
                                <button
                                    type="button"
                                    onClick={handleResetChat}
                                    data-testid="solution-ai-reset-btn"
                                    aria-label="Reset doubt chat and show starter prompts"
                                    title="Show starter prompts"
                                    className="min-h-[44px] px-3 py-2 rounded-full bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 active:scale-95 transition-all touch-manipulation cursor-pointer"
                                >
                                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{languageMode === 'hindi' ? 'प्रॉम्प्ट्स' : 'Prompts'}</span>
                                </button>
                            )}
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
                                        <span
                                            className="inline-flex items-center gap-0.5 h-4"
                                            aria-hidden="true"
                                        >
                                            {[0, 140, 280, 90].map((delayMs, i) => (
                                                <span
                                                    key={i}
                                                    className="mf-live-btn-wave-bar w-0.5 rounded-full bg-white"
                                                    style={{
                                                        height: liveDoubtStatus?.isMuted
                                                            ? '4px'
                                                            : i % 2 === 0
                                                              ? '12px'
                                                              : '16px',
                                                        animationDelay: `${delayMs}ms`,
                                                        animationPlayState: liveDoubtStatus?.isMuted
                                                            ? 'paused'
                                                            : 'running',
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
                                            <Mic
                                                className="w-3.5 h-3.5 stroke-[2.4]"
                                                aria-hidden="true"
                                            />
                                            <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                                        </span>
                                        <span>Ask Live</span>
                                    </>
                                )}
                            </button>
                        </div>
                    </div>

                    {!hasConversation && (
                        <p className="text-xs text-slate-600 dark:text-slate-300">
                            {languageMode === 'hindi'
                                ? 'विषय-आधारित प्रॉम्प्ट चुनें, अपना संदेह लिखें, या लाइव बात करें'
                                : 'Spot distractor traps, get subject-tailored tricks, type a doubt, or talk live'}
                        </p>
                    )}
                </div>

                {/* Subject-Customized Quick Prompt Chips — hidden once chat conversation begins */}
                {!hasConversation && (
                    <div
                        data-testid="solution-ai-prompt-chips"
                        className="flex flex-wrap gap-2"
                    >
                        {chips.map((chip) => (
                            <button
                                key={chip.id}
                                type="button"
                                data-testid={`solution-ai-chip-${chip.id}`}
                                disabled={isStreaming}
                                onClick={() => handleChipClick(chip)}
                                className="min-h-[44px] px-3.5 py-2 rounded-full bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-50 dark:hover:bg-indigo-950/60 active:scale-95 transition-all disabled:opacity-60 touch-manipulation cursor-pointer"
                            >
                                {chip.label}
                            </button>
                        ))}
                    </div>
                )}

                {/* Multi-Turn Inline Chat Thread (opens cleanly once first prompt/doubt is sent) */}
                {hasConversation && (
                    <SolutionDoubtThread
                        messages={messages}
                        onStopStreaming={handleStopStreaming}
                        onRetryTurn={handleRetryTurn}
                    />
                )}

                {/* Custom Doubt / Follow-Up Composer Pill */}
                <form
                    onSubmit={handleFormSubmit}
                    className="flex items-center gap-2 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 pl-4 pr-1.5 py-1.5 shadow-2xs focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15"
                >
                    <input
                        type="text"
                        value={customDoubt}
                        maxLength={500}
                        onChange={(e) => setCustomDoubt(e.target.value)}
                        placeholder={inputPlaceholder}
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
    }
);
SolutionAskAiCard.displayName = 'SolutionAskAiCard';
