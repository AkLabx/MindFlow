import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Copy, Check, Volume2, RotateCcw, Edit2, FileText, Mic } from 'lucide-react';
import { MindFlowAiIcon } from '../components/MindFlowAiIcon';
import { cn } from '../../../utils/cn';
import { useNotification } from '../../../stores/useNotificationStore';
import {
    MARKDOWN_REHYPE_PLUGINS,
    MARKDOWN_REMARK_PLUGINS_WITH_BREAKS,
    escapeCurrencyDollars,
} from '../../../components/ui/MarkdownRenderer';
import {
    formatFileSize,
    getDocumentBadgeLabel,
    normalizeAudioMimeType,
} from './utils/fileProcessing';
import type { AIChatMessage } from '../../../lib/db';

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

interface ChatMessageProps {
    isGenerating?: boolean;
    message: AIChatMessage;
    onRegenerate?: () => void;
    onEdit?: (messageId: string, newContent: string) => void;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({
    message,
    onRegenerate,
    isGenerating,
    onEdit,
}) => {
    const isUser = message.role === 'user';
    const { showToast } = useNotification();
    const [isCopied, setIsCopied] = useState(false);
    const [isPlaying, setIsPlaying] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [editValue, setEditValue] = useState(message.content);
    const isSpeakingRef = useRef(false);

    useEffect(() => {
        setEditValue(message.content);
    }, [message.content]);

    useEffect(() => {
        return () => {
            if (isSpeakingRef.current && typeof window !== 'undefined' && window.speechSynthesis) {
                window.speechSynthesis.cancel();
                isSpeakingRef.current = false;
            }
        };
    }, []);

    const normalizedMarkdown = useMemo(
        () => escapeCurrencyDollars((message.content || '') + (isGenerating ? ' ●' : '')),
        [message.content, isGenerating]
    );
    const hasDevanagari = useMemo(
        () => DEVANAGARI_REGEX.test(message.content || ''),
        [message.content]
    );

    const safeAudioSrc = useMemo(() => {
        if (!message.audio?.data) return null;
        const mime = normalizeAudioMimeType(message.audio.mimeType);
        if (!mime.startsWith('audio/')) return null;
        return `data:${mime};base64,${message.audio.data}`;
    }, [message.audio]);

    const handleCopy = async () => {
        const text = message.content || '';
        if (!text) return;
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(text);
            } else {
                const { Clipboard } = await import('@capacitor/clipboard');
                await Clipboard.write({ string: text });
            }
            setIsCopied(true);
            setTimeout(() => setIsCopied(false), 2000);
        } catch {
            showToast({ variant: 'error', message: 'Could not copy message to clipboard.' });
        }
    };

    const handleTTS = () => {
        if (typeof window === 'undefined' || !window.speechSynthesis) {
            showToast({ variant: 'warning', message: 'Text-to-speech is not available on this device.' });
            return;
        }

        if (isPlaying) {
            window.speechSynthesis.cancel();
            isSpeakingRef.current = false;
            setIsPlaying(false);
            return;
        }

        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(message.content);
        utterance.rate = 1.0;
        utterance.pitch = 1.0;

        const voices = window.speechSynthesis.getVoices();
        if (hasDevanagari) {
            const hiVoice = voices.find((v) => v.lang.toLowerCase().startsWith('hi'));
            if (hiVoice) {
                utterance.voice = hiVoice;
                utterance.lang = hiVoice.lang;
            } else {
                utterance.lang = 'hi-IN';
            }
        } else {
            const enVoice = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
            if (enVoice) utterance.voice = enVoice;
        }

        utterance.onend = () => {
            isSpeakingRef.current = false;
            setIsPlaying(false);
        };
        utterance.onerror = () => {
            isSpeakingRef.current = false;
            setIsPlaying(false);
        };

        isSpeakingRef.current = true;
        setIsPlaying(true);
        window.speechSynthesis.speak(utterance);
    };

    const formatTime = (isoString: string) => {
        const date = new Date(isoString);
        if (Number.isNaN(date.getTime())) return '';
        let hours = date.getHours();
        const minutes = date.getMinutes();
        const ampm = hours >= 12 ? 'pm' : 'am';
        hours = hours % 12;
        hours = hours || 12;
        const minutesStr = minutes < 10 ? `0${minutes}` : `${minutes}`;
        return `${hours}:${minutesStr} ${ampm}`;
    };

    const formatAudioDuration = (sec?: number) => {
        if (!sec || !Number.isFinite(sec)) return '';
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const timestamp = message.created_at ? formatTime(message.created_at) : '';

    return (
        <div
            className={cn(
                'flex w-full px-3 sm:px-4 py-2',
                isUser ? 'justify-end' : 'justify-start'
            )}
        >
            <div
                className={cn(
                    'flex max-w-[90%] md:max-w-[78%] gap-2.5 items-start min-w-0',
                    isUser ? 'flex-row-reverse' : 'flex-row'
                )}
            >
                {!isUser && (
                    <div
                        className={cn(
                            'flex h-7 w-7 items-center justify-center rounded-full overflow-hidden shrink-0 mt-1',
                            isGenerating && 'animate-pulse'
                        )}
                    >
                        <MindFlowAiIcon variant="chat" size="sm" />
                    </div>
                )}

                <div
                    className={cn(
                        'group relative flex flex-col min-w-0 py-2.5',
                        isUser
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 text-gray-900 dark:text-slate-100 rounded-[20px] rounded-br-[4px] px-4 shadow-sm border border-indigo-100 dark:border-indigo-900/60'
                            : 'bg-transparent text-gray-900 dark:text-slate-100 flex-1'
                    )}
                >
                    {message.documents && message.documents.length > 0 && (
                        <div className="flex flex-wrap gap-2 mb-2.5">
                            {message.documents.map((doc, idx) => {
                                const badge = getDocumentBadgeLabel(doc);
                                const sizeLabel = formatFileSize(doc.sizeBytes);
                                return (
                                    <div
                                        key={`${doc.name}-${idx}`}
                                        className={cn(
                                            'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border shadow-sm max-w-full',
                                            isUser
                                                ? 'bg-white dark:bg-slate-900 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-700/70'
                                                : 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800/70'
                                        )}
                                    >
                                        <FileText className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/70 text-[10px] font-bold shrink-0">
                                            {badge}
                                        </span>
                                        <span className="max-w-[160px] truncate">{doc.name}</span>
                                        {sizeLabel && (
                                            <span className="text-[10px] opacity-75 shrink-0">{sizeLabel}</span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}

                    {safeAudioSrc && (
                        <div className="mb-2.5 flex flex-col gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800/70 p-2.5 max-w-full">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                                <Mic className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Voice Note</span>
                                {message.audio?.durationSec && (
                                    <span className="font-mono text-[11px] opacity-80">
                                        · {formatAudioDuration(message.audio.durationSec)}
                                    </span>
                                )}
                                {message.audio?.sizeBytes && (
                                    <span className="text-[11px] opacity-65">
                                        · {formatFileSize(message.audio.sizeBytes)}
                                    </span>
                                )}
                            </div>
                            <audio
                                controls
                                preload="metadata"
                                src={safeAudioSrc}
                                className="w-full min-w-[210px] max-w-[280px] h-9"
                                aria-label="Recorded voice message"
                            />
                        </div>
                    )}

                    {message.image && (
                        <div className="mb-2.5 rounded-xl overflow-hidden border border-gray-200 dark:border-slate-700 max-w-full sm:max-w-sm">
                            <img
                                src={message.image}
                                alt="Attached"
                                className="w-full h-auto max-h-64 object-cover"
                            />
                        </div>
                    )}

                    {isEditing ? (
                        <div className="flex flex-col gap-2 w-full mt-1 min-w-[220px] sm:min-w-[300px]">
                            <textarea
                                value={editValue}
                                onChange={(e) => setEditValue(e.target.value)}
                                aria-label="Edit message"
                                className="w-full resize-none rounded-xl border border-gray-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-2.5 text-sm text-gray-900 dark:text-slate-100 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none"
                                rows={Math.max(3, editValue.split('\n').length)}
                                autoFocus
                            />
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsEditing(false);
                                        setEditValue(message.content);
                                    }}
                                    className="min-h-[44px] px-3.5 text-xs font-semibold text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-xl transition-colors active:scale-95"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (editValue.trim() !== message.content && onEdit) {
                                            onEdit(message.id, editValue.trim());
                                        }
                                        setIsEditing(false);
                                    }}
                                    className="min-h-[44px] px-4 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-colors active:scale-95"
                                >
                                    Save & Submit
                                </button>
                            </div>
                        </div>
                    ) : (
                        (message.content || isGenerating) && (
                            <div
                                lang={hasDevanagari ? 'hi' : undefined}
                                className={cn(
                                    'prose prose-sm md:prose-base dark:prose-invert max-w-none break-words overflow-x-clip',
                                    hasDevanagari && 'leading-[1.75]'
                                )}
                            >
                                <ReactMarkdown
                                    remarkPlugins={MARKDOWN_REMARK_PLUGINS_WITH_BREAKS as any}
                                    rehypePlugins={MARKDOWN_REHYPE_PLUGINS as any}
                                    components={{
                                        a: ({ node, ...props }) => (
                                            <a
                                                {...props}
                                                className={cn(
                                                    isUser
                                                        ? 'text-blue-700 dark:text-blue-300 hover:underline'
                                                        : 'text-indigo-600 dark:text-indigo-400 hover:underline'
                                                )}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            />
                                        ),
                                        table: ({ node, ...props }) => (
                                            <div
                                                data-h-rail="true"
                                                role="region"
                                                aria-label="Comparison table"
                                                className="mf-table-scroll mf-touch-pan-both overflow-x-auto overscroll-x-contain my-3 rounded-xl border border-gray-200 dark:border-slate-700"
                                            >
                                                <table
                                                    className="mf-touch-pan-both min-w-full divide-y divide-gray-200 dark:divide-slate-700 border-collapse"
                                                    {...props}
                                                />
                                            </div>
                                        ),
                                        thead: ({ node, ...props }) => (
                                            <thead className="bg-indigo-50/70 dark:bg-slate-800/80" {...props} />
                                        ),
                                        tbody: ({ node, ...props }) => (
                                            <tbody
                                                className="divide-y divide-gray-200 dark:divide-slate-800 bg-white dark:bg-slate-900/50"
                                                {...props}
                                            />
                                        ),
                                        tr: ({ node, ...props }) => (
                                            <tr className="hover:bg-gray-50 dark:hover:bg-slate-800/50 transition-colors" {...props} />
                                        ),
                                        th: ({ node, ...props }) => (
                                            <th
                                                className="px-3 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-gray-800 dark:text-slate-200"
                                                {...props}
                                            />
                                        ),
                                        td: ({ node, ...props }) => (
                                            <td
                                                className="px-3 py-2.5 text-sm whitespace-pre-wrap text-gray-700 dark:text-slate-300"
                                                {...props}
                                            />
                                        ),
                                        code({ node, className, children, ...props }: any) {
                                            const match = /language-(\w+)/.exec(className || '');
                                            return match ? (
                                                <SyntaxHighlighter
                                                    {...props}
                                                    style={vscDarkPlus}
                                                    language={match[1]}
                                                    PreTag="div"
                                                    className="rounded-xl my-3 shadow-sm text-xs sm:text-sm"
                                                >
                                                    {String(children).replace(/\n$/, '')}
                                                </SyntaxHighlighter>
                                            ) : (
                                                <code
                                                    {...props}
                                                    className={cn(
                                                        'px-1.5 py-0.5 rounded-md text-xs sm:text-sm',
                                                        isUser
                                                            ? 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-900 dark:text-indigo-100'
                                                            : 'bg-gray-100 dark:bg-slate-800 text-indigo-700 dark:text-indigo-300',
                                                        className
                                                    )}
                                                >
                                                    {children}
                                                </code>
                                            );
                                        },
                                        p: ({ node, ...props }) => <p className="mb-1.5 last:mb-0" {...props} />,
                                    }}
                                >
                                    {normalizedMarkdown}
                                </ReactMarkdown>
                            </div>
                        )
                    )}

                    <div
                        className={cn(
                            'flex items-center mt-1 gap-1 text-[10px]',
                            isUser ? 'justify-end text-gray-500 dark:text-slate-400' : 'justify-between text-gray-500 dark:text-slate-400'
                        )}
                    >
                        {isUser && onEdit && !isEditing && (
                            <button
                                type="button"
                                onClick={() => setIsEditing(true)}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors active:scale-95"
                                title="Edit message"
                                aria-label="Edit message"
                            >
                                <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                        )}

                        {!isUser && message.content && (
                            <div className="flex items-center gap-0.5">
                                <button
                                    type="button"
                                    onClick={() => void handleCopy()}
                                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors active:scale-95"
                                    title="Copy message"
                                    aria-label="Copy message"
                                >
                                    {isCopied ? (
                                        <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                                    ) : (
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                    )}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleTTS}
                                    className={cn(
                                        'min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors active:scale-95',
                                        isPlaying && 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/50'
                                    )}
                                    title={isPlaying ? 'Stop listening' : 'Listen'}
                                    aria-label={isPlaying ? 'Stop listening' : 'Play audio'}
                                >
                                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                                {onRegenerate && (
                                    <button
                                        type="button"
                                        onClick={onRegenerate}
                                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors active:scale-95"
                                        title="Regenerate response"
                                        aria-label="Regenerate response"
                                    >
                                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                )}
                            </div>
                        )}

                        {timestamp && (
                            <span className={cn('flex-shrink-0 tabular-nums', !isUser && 'ml-auto')}>
                                {timestamp}
                            </span>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
