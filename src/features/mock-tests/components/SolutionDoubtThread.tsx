import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Loader2, RotateCcw, Square } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { MindFlowAiIcon } from '@/features/ai/components/MindFlowAiIcon';
import { copyTextToClipboard } from '@/utils/clipboard';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';

export interface DoubtChatMessage {
    id: string;
    role: 'user' | 'model';
    /** Clean text shown in the chat UI (e.g., clicked chip label or user follow-up). */
    displayText: string;
    /** Optional hidden pedagogical hint attached only to outbound AI context (never rendered). */
    aiInstruction?: string;
    /** Error message if this assistant turn failed. */
    errorMessage?: string | null;
    /** True while SSE chunks are actively streaming into this assistant turn. */
    isStreaming?: boolean;
}

interface SolutionDoubtThreadProps {
    messages: DoubtChatMessage[];
    onStopStreaming: () => void;
    onRetryTurn: (failedAssistantMessageId: string) => void;
}

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

/**
 * Multi-turn inline chat thread styled to match MindFlow's `ChatMessage` experience:
 * - Right-aligned user message pills
 * - Left-aligned MindFlow AI avatar + full Markdown/KaTeX responses
 * - One-tap Copy, inline Stop while streaming, and per-turn Retry preserving prior history
 * - Bounded auto-scrolling viewport keeping the follow-up composer easily reachable
 */
export const SolutionDoubtThread: React.FC<SolutionDoubtThreadProps> = React.memo(
    ({ messages, onStopStreaming, onRetryTurn }) => {
        const scrollRef = useRef<HTMLDivElement | null>(null);
        const shouldStickToBottomRef = useRef(true);
        const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
        const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

        useEffect(() => {
            return () => {
                if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
            };
        }, []);

        const handleScroll = () => {
            const el = scrollRef.current;
            if (!el) return;
            const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
            shouldStickToBottomRef.current = distanceFromBottom <= 48;
        };

        const lastMessage = messages[messages.length - 1];
        const lastMessageLen = lastMessage?.displayText?.length ?? 0;

        useEffect(() => {
            const el = scrollRef.current;
            if (!el || !shouldStickToBottomRef.current) return;
            el.scrollTop = el.scrollHeight;
        }, [messages.length, lastMessageLen, lastMessage?.isStreaming, lastMessage?.errorMessage]);

        const handleCopy = async (msgId: string, text: string) => {
            if (!text.trim()) return;
            triggerHaptic('light');
            const ok = await copyTextToClipboard(text);
            if (!ok) return;
            setCopiedMsgId(msgId);
            if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
            copyTimerRef.current = setTimeout(() => {
                setCopiedMsgId((curr) => (curr === msgId ? null : curr));
            }, 1800);
        };

        return (
            <div
                ref={scrollRef}
                onScroll={handleScroll}
                role="log"
                aria-live="polite"
                aria-label="MindFlow AI doubt conversation"
                data-testid="solution-ai-response-box"
                className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-100 dark:border-indigo-900/60 p-3 sm:p-3.5 max-h-[420px] overflow-y-auto overscroll-y-contain scrollbar-thin space-y-3"
            >
                {messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const hasDevanagari = DEVANAGARI_REGEX.test(msg.displayText || '');

                    if (isUser) {
                        return (
                            <div
                                key={msg.id}
                                data-testid="solution-ai-user-msg"
                                className="flex w-full justify-end"
                            >
                                <div
                                    lang={hasDevanagari ? 'hi' : undefined}
                                    className={cn(
                                        'max-w-[88%] rounded-[18px] rounded-br-[4px] px-3.5 py-2 text-xs sm:text-sm font-medium selectable-text',
                                        'bg-indigo-50 dark:bg-indigo-950/70 text-slate-900 dark:text-slate-100 border border-indigo-200/80 dark:border-indigo-800/70 shadow-2xs',
                                        hasDevanagari && 'leading-[1.68]'
                                    )}
                                >
                                    {msg.displayText}
                                </div>
                            </div>
                        );
                    }

                    const isCopied = copiedMsgId === msg.id;

                    return (
                        <div
                            key={msg.id}
                            data-testid="solution-ai-assistant-msg"
                            className="flex w-full justify-start items-start gap-2 min-w-0"
                        >
                            <div
                                className={cn(
                                    'flex h-7 w-7 items-center justify-center rounded-full overflow-hidden shrink-0 mt-0.5',
                                    msg.isStreaming && 'animate-pulse'
                                )}
                                aria-hidden="true"
                            >
                                <MindFlowAiIcon variant="chat" size="xs" />
                            </div>

                            <div className="flex-1 min-w-0 space-y-2">
                                {msg.isStreaming && !msg.displayText && (
                                    <div className="flex items-center justify-between gap-2 py-1">
                                        <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                                            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />
                                            <span>MindFlow AI is thinking...</span>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={onStopStreaming}
                                            data-testid="solution-ai-stop-btn"
                                            aria-label="Stop AI response"
                                            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 active:scale-95 touch-manipulation cursor-pointer"
                                        >
                                            <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                                            <span>Stop</span>
                                        </button>
                                    </div>
                                )}

                                {msg.displayText && (
                                    <div className="space-y-1.5">
                                        <div
                                            lang={hasDevanagari ? 'hi' : undefined}
                                            className={cn(
                                                'text-xs sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed selectable-text',
                                                hasDevanagari && 'leading-[1.72]'
                                            )}
                                        >
                                            <MarkdownRenderer
                                                content={
                                                    msg.displayText + (msg.isStreaming ? ' ●' : '')
                                                }
                                            />
                                        </div>

                                        <div className="flex items-center gap-1.5">
                                            {msg.isStreaming ? (
                                                <button
                                                    type="button"
                                                    onClick={onStopStreaming}
                                                    data-testid="solution-ai-stop-btn"
                                                    aria-label="Stop AI response"
                                                    className="min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer"
                                                >
                                                    <Square
                                                        className="w-3 h-3 fill-current"
                                                        aria-hidden="true"
                                                    />
                                                    <span>Stop</span>
                                                </button>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        void handleCopy(msg.id, msg.displayText)
                                                    }
                                                    aria-label={
                                                        isCopied
                                                            ? 'Response copied'
                                                            : 'Copy AI response'
                                                    }
                                                    title={isCopied ? 'Copied!' : 'Copy response'}
                                                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1 text-[11px] font-semibold active:scale-95 transition-colors touch-manipulation cursor-pointer"
                                                >
                                                    {isCopied ? (
                                                        <>
                                                            <Check
                                                                className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                                                                aria-hidden="true"
                                                            />
                                                            <span className="text-emerald-600 dark:text-emerald-400">
                                                                Copied
                                                            </span>
                                                        </>
                                                    ) : (
                                                        <Copy
                                                            className="w-3.5 h-3.5"
                                                            aria-hidden="true"
                                                        />
                                                    )}
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {msg.errorMessage && (
                                    <div
                                        role="alert"
                                        className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 px-3 py-2 text-xs text-rose-700 dark:text-rose-200 font-medium"
                                    >
                                        <span>{msg.errorMessage}</span>
                                        <button
                                            type="button"
                                            onClick={() => onRetryTurn(msg.id)}
                                            data-testid="solution-ai-retry-btn"
                                            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-700 text-rose-700 dark:text-rose-200 font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 touch-manipulation cursor-pointer"
                                        >
                                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                                            <span>Retry</span>
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        );
    }
);
SolutionDoubtThread.displayName = 'SolutionDoubtThread';
