import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import {
    ProcessedDocument,
    estimateBase64Bytes,
    normalizeAudioMimeType,
} from './utils/fileProcessing';
import { useQuota, ModelId } from './useQuota';
import { useProfileStats } from '../../auth/hooks/useProfileStats';
import { useExamContextStore } from '../../../stores/useExamContextStore';
import { useNotification } from '../../../stores/useNotificationStore';
import { CANONICAL_EXAMS } from '../../dashboard/constants/examRegistry';
import { supabase } from '../../../lib/supabase';
import { RUNTIME_CONFIG } from '../../../lib/runtimeConfig';
import {
    AIChatAudioAttachment,
    AIChatConversation,
    AIChatMessage,
    getChatConversations,
    getChatMessages,
    saveChatConversation,
    saveChatMessage,
    deleteChatConversation as dbDeleteConversation,
    deleteChatMessagesAfter,
} from '../../../lib/db';

const MAX_HISTORY_MESSAGES_SENT = 36;
const MAX_REQUEST_INLINE_BYTES = 7_500_000; // Fits safely inside chat-ai MAX_TOTAL_INLINE_BYTES (9 MB) & 12 MB JSON cap
const MAX_SINGLE_DOC_TEXT_CHARS = 55_000;

export type GroundingState = 'auto' | 'always' | 'off';

export interface OutgoingChatPart {
    text?: string;
    inlineData?: {
        mimeType: string;
        data: string;
    };
}

export interface OutgoingChatMessage {
    role: 'user' | 'model';
    parts: OutgoingChatPart[];
}

export function parseChatSseLine(rawLine: string): string {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return '';
    const dataStr = line.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') return '';
    try {
        const parsed = JSON.parse(dataStr);
        return parsed?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } catch {
        return '';
    }
}

function parseDataUrlToInlineData(dataUrl?: string): { mimeType: string; data: string } | null {
    if (!dataUrl || typeof dataUrl !== 'string') return null;
    const match = /^data:([^;,]+);base64,(.+)$/s.exec(dataUrl.trim());
    if (!match) return null;
    const mimeType = match[1].trim().toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].trim().toLowerCase();
    const data = match[2].trim();
    if (!data) return null;
    return { mimeType, data };
}

function buildConversationTitleFallback(
    content: string,
    documents?: ProcessedDocument[],
    audio?: AIChatAudioAttachment,
    image?: string
): string {
    const trimmed = content.trim();
    if (trimmed) {
        return trimmed.slice(0, 36) + (trimmed.length > 36 ? '...' : '');
    }
    if (documents && documents.length > 0) {
        return `PDF: ${documents[0].name}`.slice(0, 36);
    }
    if (audio) return 'Voice Question';
    if (image) return 'Image Question';
    return 'New Chat';
}

/**
 * Pure serializer converting local chat history + current turn into Gemini-compatible
 * multimodal `{ role, parts }` messages while enforcing an inline-data byte budget.
 * Current turn attachments are prioritized first; older binary files degrade gracefully
 * to lightweight placeholder notes so multi-turn PDF/voice chats never exceed Edge limits.
 */
export function buildChatRequestMessages(
    history: AIChatMessage[],
    currentUserMessage: AIChatMessage
): OutgoingChatMessage[] {
    const boundedHistory = history
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .slice(-MAX_HISTORY_MESSAGES_SENT);

    const allTurns = [...boundedHistory, currentUserMessage];
    const resolvedReverse: OutgoingChatMessage[] = [];
    let usedInlineBytes = 0;

    // Walk newest-to-oldest so the current turn's PDF/image/audio always stays attached
    for (let i = allTurns.length - 1; i >= 0; i--) {
        const msg = allTurns[i];
        const isCurrentTurn = i === allTurns.length - 1;
        const role: 'user' | 'model' = msg.role === 'user' ? 'user' : 'model';
        const parts: OutgoingChatPart[] = [];

        if (msg.content && msg.content.trim().length > 0) {
            parts.push({ text: msg.content });
        }

        if (msg.documents && msg.documents.length > 0) {
            for (const doc of msg.documents) {
                if (doc.isText) {
                    const snippet =
                        doc.data.length > MAX_SINGLE_DOC_TEXT_CHARS
                            ? `${doc.data.slice(0, MAX_SINGLE_DOC_TEXT_CHARS)}\n[Truncated]`
                            : doc.data;
                    parts.push({
                        text: `[Document: ${doc.name}]\n${snippet}`,
                    });
                } else if (doc.mimeType === 'application/pdf' && doc.data) {
                    const docBytes = doc.sizeBytes || estimateBase64Bytes(doc.data);
                    if (isCurrentTurn || usedInlineBytes + docBytes <= MAX_REQUEST_INLINE_BYTES) {
                        parts.push({
                            inlineData: {
                                mimeType: 'application/pdf',
                                data: doc.data,
                            },
                        });
                        usedInlineBytes += docBytes;
                    } else {
                        parts.push({
                            text: `[Previously attached PDF: ${doc.name}]`,
                        });
                    }
                }
            }
        }

        if (msg.image) {
            const parsedImage = parseDataUrlToInlineData(msg.image);
            if (parsedImage) {
                const imgBytes = estimateBase64Bytes(parsedImage.data);
                if (isCurrentTurn || usedInlineBytes + imgBytes <= MAX_REQUEST_INLINE_BYTES) {
                    parts.push({ inlineData: parsedImage });
                    usedInlineBytes += imgBytes;
                } else {
                    parts.push({ text: '[Previously attached image]' });
                }
            }
        }

        if (msg.audio && msg.audio.data) {
            const audioMime = normalizeAudioMimeType(msg.audio.mimeType);
            const audioBytes = msg.audio.sizeBytes || estimateBase64Bytes(msg.audio.data);
            if (isCurrentTurn || usedInlineBytes + audioBytes <= MAX_REQUEST_INLINE_BYTES) {
                parts.push({
                    inlineData: {
                        mimeType: audioMime,
                        data: msg.audio.data,
                    },
                });
                usedInlineBytes += audioBytes;
            } else {
                parts.push({ text: '[Previously attached voice recording]' });
            }
        }

        if (parts.length === 0) {
            continue;
        }

        if (role === 'user' && !parts.some((p) => typeof p.text === 'string' && p.text.trim().length > 0)) {
            const fallbackText = msg.audio
                ? 'Please listen to this voice recording and answer helpfully.'
                : msg.documents?.some((d) => d.mimeType === 'application/pdf')
                    ? 'Please analyze the attached PDF document and explain its key points.'
                    : msg.image
                        ? 'Please analyze the attached image and explain what is shown.'
                        : 'Please help me with the attached file.';
            parts.unshift({ text: fallbackText });
        }

        resolvedReverse.push({ role, parts });
    }

    return resolvedReverse.reverse();
}

export const useAIChat = () => {
    const [messages, setMessages] = useState<AIChatMessage[]>([]);
    const [activeModel, setActiveModel] = useState<ModelId>('gemini-3.1-flash-lite');
    const [groundingState, setGroundingState] = useState<GroundingState>('auto');
    const quota = useQuota(activeModel, { ignoreDailyLimit: true });
    const [includeAppData, setIncludeAppData] = useState(false);
    const { stats } = useProfileStats();
    const { showToast } = useNotification();
    const activeExamId = useExamContextStore((s) => s.activeExamId);
    const activeExam = useMemo(() => {
        return CANONICAL_EXAMS.find((e) => e.id === activeExamId) || CANONICAL_EXAMS[0];
    }, [activeExamId]);
    const [conversations, setConversations] = useState<AIChatConversation[]>([]);
    const [currentConversationId, setCurrentConversationId] = useState<string | null>(null);
    const [isLoading, setIsLoading] = useState(false);

    const abortControllerRef = useRef<AbortController | null>(null);

    useEffect(() => {
        loadConversations();
        return () => {
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
        };
    }, []);

    const loadConversations = async () => {
        try {
            const history = await getChatConversations();
            setConversations(history);
        } catch (error) {
            console.error('Failed to load conversations:', error);
        }
    };

    const loadConversation = async (id: string) => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
        }
        setIsLoading(false);
        try {
            const msgs = await getChatMessages(id);
            setMessages(msgs);
            setCurrentConversationId(id);
        } catch (error) {
            console.error('Failed to load messages:', error);
            showToast({ variant: 'error', message: 'Could not load conversation history.' });
        }
    };

    const startNewConversation = () => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
        }
        setIsLoading(false);
        setCurrentConversationId(null);
        setMessages([]);
    };

    const appendTranscript = async (transcriptItems: { role: 'user' | 'model'; text: string }[]) => {
        if (!transcriptItems.length) return;

        let activeConvId = currentConversationId;
        const now = new Date().toISOString();

        if (!activeConvId) {
            activeConvId = uuidv4();
            const newConv: AIChatConversation = {
                id: activeConvId,
                title: 'Live Talk Session',
                created_at: now,
                updated_at: now,
            };
            await saveChatConversation(newConv);
            setCurrentConversationId(activeConvId);
            setConversations((prev) => [newConv, ...prev]);
        } else {
            const existingConv = conversations.find((c) => c.id === activeConvId);
            if (existingConv) {
                const updatedConv = { ...existingConv, updated_at: now };
                await saveChatConversation(updatedConv);
                setConversations((prev) =>
                    prev
                        .map((c) => (c.id === activeConvId ? updatedConv : c))
                        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
                );
            }
        }

        const newMessages: AIChatMessage[] = [];
        for (const item of transcriptItems) {
            if (!item.text.trim()) continue;
            const msg: AIChatMessage = {
                id: uuidv4(),
                conversation_id: activeConvId,
                role: item.role === 'model' ? 'assistant' : 'user',
                content: item.text,
                created_at: new Date().toISOString(),
            };
            newMessages.push(msg);
            await saveChatMessage(msg);
        }

        if (newMessages.length > 0) {
            setMessages((prev) => [...prev, ...newMessages]);
        }
    };

    const stopGenerating = () => {
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
    };

    const generateTitle = async (convId: string, firstMessage: string) => {
        try {
            const { data, error } = await supabase.auth.getSession();
            if (error || !data.session) return;

            const response = await fetch(RUNTIME_CONFIG.CHAT_AI_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${data.session.access_token}`,
                },
                body: JSON.stringify({
                    messages: [
                        {
                            role: 'user',
                            content: `Generate a short 3-5 word title for a conversation that starts with: "${firstMessage.slice(0, 120)}". Do not use quotes in the response.`,
                        },
                    ],
                    requestedModel: 'gemini-3.1-flash-lite',
                }),
            });

            if (!response.ok || !response.body) return;

            const reader = response.body.getReader();
            const decoder = new TextDecoder('utf-8');
            let sseBuffer = '';
            let fullTitle = '';

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                sseBuffer += decoder.decode(value, { stream: true });
                const lines = sseBuffer.split('\n');
                sseBuffer = lines.pop() ?? '';
                for (const line of lines) {
                    const text = parseChatSseLine(line);
                    if (text) fullTitle += text;
                }
            }
            sseBuffer += decoder.decode();
            if (sseBuffer.trim()) {
                for (const line of sseBuffer.split('\n')) {
                    const text = parseChatSseLine(line);
                    if (text) fullTitle += text;
                }
            }

            const title = fullTitle.trim().replace(/^["']|["']$/g, '').slice(0, 60);
            if (title) {
                setConversations((prev) => {
                    const updated = prev.map((c) => (c.id === convId ? { ...c, title } : c));
                    const convToSave = updated.find((c) => c.id === convId);
                    if (convToSave) void saveChatConversation(convToSave);
                    return updated;
                });
            }
        } catch (error) {
            console.error('Error generating title:', error);
        }
    };

    const deleteConversation = async (id: string) => {
        try {
            await dbDeleteConversation(id);
            if (currentConversationId === id) {
                startNewConversation();
            }
            await loadConversations();
        } catch (error) {
            console.error('Failed to delete conversation:', error);
            showToast({ variant: 'error', message: 'Failed to delete conversation.' });
        }
    };

    const executeCompletion = useCallback(
        async (
            activeConvId: string,
            baseMessages: AIChatMessage[],
            userMessage: AIChatMessage
        ) => {
            if (abortControllerRef.current) {
                abortControllerRef.current.abort();
            }
            const controller = new AbortController();
            abortControllerRef.current = controller;

            setIsLoading(true);
            const aiMessageId = uuidv4();
            const emptyAiMessage: AIChatMessage = {
                id: aiMessageId,
                conversation_id: activeConvId,
                role: 'assistant',
                content: '',
                created_at: new Date(
                    Math.max(Date.now(), new Date(userMessage.created_at).getTime() + 1)
                ).toISOString(),
            };
            setMessages((prev) => [...prev, emptyAiMessage]);

            let fullText = '';

            try {
                const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
                if (sessionError || !sessionData.session) {
                    throw new Error('Please log in to use AI Chat.');
                }

                const serializedMessages = buildChatRequestMessages(baseMessages, userMessage);
                const studentContext =
                    includeAppData && stats
                        ? `Completed quizzes: ${stats.quizzesCompleted}, Total correct: ${stats.correctAnswers}, Average score: ${Math.round(stats.averageScore)}%, Weak topics: ${stats.weakTopics.join(', ')}.`
                        : undefined;

                const requestBody = {
                    messages: serializedMessages,
                    sessionId: activeConvId,
                    requestedModel: activeModel,
                    examContext: {
                        displayName: activeExam.displayName,
                        shortCode: activeExam.shortCode,
                    },
                    ...(studentContext ? { studentContext } : {}),
                };

                const response = await fetch(RUNTIME_CONFIG.CHAT_AI_URL, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${sessionData.session.access_token}`,
                    },
                    body: JSON.stringify(requestBody),
                    signal: controller.signal,
                });

                if (!response.ok) {
                    const errBody = await response.json().catch(() => ({}));
                    const serverMessage =
                        typeof errBody?.message === 'string' && errBody.message.trim()
                            ? errBody.message
                            : typeof errBody?.error === 'string' && errBody.error.trim()
                                ? errBody.error
                                : '';

                    if (response.status === 413) {
                        throw new Error(
                            serverMessage ||
                                'Attached file is too large for this request. Please use a file under 5 MB or start a new chat.'
                        );
                    }
                    if (response.status === 429) {
                        if (typeof window !== 'undefined') {
                            window.dispatchEvent(new CustomEvent('mindflow:ai-quota-changed'));
                        }
                        throw new Error(serverMessage || 'You have reached your AI Chat limit. Resets at 12:00 AM IST.');
                    }
                    if (response.status === 503) {
                        throw new Error(serverMessage || 'AI Chat is currently disabled for maintenance.');
                    }
                    if (response.status === 504) {
                        throw new Error(
                            serverMessage ||
                                'The AI took too long to process your attachment. Please try a smaller file or retry.'
                        );
                    }
                    throw new Error(serverMessage || `AI Error (${response.status}). Please try again.`);
                }

                if (!response.body) {
                    throw new Error('No response stream received from AI service.');
                }

                const reader = response.body.getReader();
                const decoder = new TextDecoder('utf-8');
                let sseBuffer = '';

                while (true) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    if (controller.signal.aborted) break;

                    sseBuffer += decoder.decode(value, { stream: true });
                    const lines = sseBuffer.split('\n');
                    sseBuffer = lines.pop() ?? '';

                    let chunkAppended = false;
                    for (const line of lines) {
                        const text = parseChatSseLine(line);
                        if (text) {
                            fullText += text;
                            chunkAppended = true;
                        }
                    }
                    if (chunkAppended) {
                        const snapshot = fullText;
                        setMessages((prev) =>
                            prev.map((m) => (m.id === aiMessageId ? { ...m, content: snapshot } : m))
                        );
                    }
                }

                // Flush remaining decoder bytes and any trailing SSE line without trailing newline
                sseBuffer += decoder.decode();
                if (!controller.signal.aborted && sseBuffer.trim()) {
                    for (const line of sseBuffer.split('\n')) {
                        const text = parseChatSseLine(line);
                        if (text) fullText += text;
                    }
                }

                if (controller.signal.aborted) {
                    if (fullText.trim()) {
                        await saveChatMessage({ ...emptyAiMessage, content: fullText });
                    } else {
                        setMessages((prev) => prev.filter((m) => m.id !== aiMessageId));
                    }
                    return;
                }

                if (!fullText.trim()) {
                    throw new Error('MindFlow AI returned an empty response. Please try again.');
                }

                const finalAiMessage: AIChatMessage = { ...emptyAiMessage, content: fullText };
                setMessages((prev) =>
                    prev.map((m) => (m.id === aiMessageId ? finalAiMessage : m))
                );
                await saveChatMessage(finalAiMessage);
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('mindflow:ai-quota-changed'));
                }
            } catch (error: any) {
                if (error?.name === 'AbortError' || controller.signal.aborted) {
                    if (fullText.trim()) {
                        await saveChatMessage({ ...emptyAiMessage, content: fullText });
                    } else {
                        setMessages((prev) => prev.filter((m) => m.id !== aiMessageId));
                    }
                    return;
                }
                const messageText = error?.message || 'An unexpected error occurred.';
                const errorContent = `**Error:** ${messageText}`;
                setMessages((prev) =>
                    prev.map((m) => (m.id === aiMessageId ? { ...m, content: errorContent } : m))
                );
                await saveChatMessage({ ...emptyAiMessage, content: errorContent });
                showToast({ variant: 'error', message: messageText });
            } finally {
                if (abortControllerRef.current === controller) {
                    abortControllerRef.current = null;
                }
                setIsLoading(false);
            }
        },
        [activeModel, includeAppData, stats, activeExam, showToast]
    );

    const sendMessage = useCallback(
        async (
            content: string,
            imageBase64?: string,
            audioData?: AIChatAudioAttachment,
            documents?: ProcessedDocument[],
            customHistory?: AIChatMessage[]
        ) => {
            if (!content.trim() && !imageBase64 && !audioData && (!documents || documents.length === 0)) {
                return;
            }

            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                showToast({
                    variant: 'offline',
                    message: 'You are offline. Reconnect to send messages to MindFlow AI.',
                });
                return;
            }

            const quotaCheck = quota.checkCanRequest();
            if (!quotaCheck.allowed) {
                showToast({ variant: 'warning', message: quotaCheck.reason || 'Daily limit reached.' });
                setMessages((prev) => [
                    ...prev,
                    {
                        id: uuidv4(),
                        conversation_id: currentConversationId || uuidv4(),
                        role: 'assistant',
                        content: `**Quota Alert:** ${quotaCheck.reason}`,
                        created_at: new Date().toISOString(),
                    },
                ]);
                return;
            }

            let activeConvId = currentConversationId;
            const now = new Date().toISOString();
            let isNewConv = false;

            if (!activeConvId) {
                activeConvId = uuidv4();
                isNewConv = true;
                const newConv: AIChatConversation = {
                    id: activeConvId,
                    title: buildConversationTitleFallback(content, documents, audioData, imageBase64),
                    created_at: now,
                    updated_at: now,
                };
                await saveChatConversation(newConv);
                setCurrentConversationId(activeConvId);
                setConversations((prev) => [newConv, ...prev]);
            } else {
                const existingConv = conversations.find((c) => c.id === activeConvId);
                if (existingConv) {
                    const updatedConv = { ...existingConv, updated_at: now };
                    await saveChatConversation(updatedConv);
                    setConversations((prev) =>
                        prev
                            .map((c) => (c.id === activeConvId ? updatedConv : c))
                            .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
                    );
                }
            }

            const normalizedAudio = audioData
                ? {
                      ...audioData,
                      mimeType: normalizeAudioMimeType(audioData.mimeType),
                  }
                : undefined;

            const userMessage: AIChatMessage = {
                id: uuidv4(),
                conversation_id: activeConvId,
                role: 'user',
                content,
                ...(imageBase64 ? { image: imageBase64 } : {}),
                ...(normalizedAudio ? { audio: normalizedAudio } : {}),
                ...(documents && documents.length > 0 ? { documents } : {}),
                created_at: new Date().toISOString(),
            };

            const baseMessages = customHistory || messages;
            setMessages((prev) => [...prev, userMessage]);
            await saveChatMessage(userMessage);
            quota.trackRequest();

            if (isNewConv) {
                void generateTitle(
                    activeConvId,
                    buildConversationTitleFallback(content, documents, normalizedAudio, imageBase64)
                );
            }

            await executeCompletion(activeConvId, baseMessages, userMessage);
        },
        [messages, currentConversationId, conversations, quota, showToast, executeCompletion]
    );

    const regenerateLastResponse = useCallback(async () => {
        if (isLoading || messages.length === 0) return;

        let lastUserIdx = -1;
        for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].role === 'user') {
                lastUserIdx = i;
                break;
            }
        }
        if (lastUserIdx === -1) return;

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            showToast({
                variant: 'offline',
                message: 'You are offline. Reconnect to regenerate the response.',
            });
            return;
        }

        const quotaCheck = quota.checkCanRequest();
        if (!quotaCheck.allowed) {
            showToast({ variant: 'warning', message: quotaCheck.reason || 'Daily limit reached.' });
            return;
        }

        const lastUserMessage = messages[lastUserIdx];
        const historyBeforeUser = messages.slice(0, lastUserIdx);
        const firstAfterUser = messages[lastUserIdx + 1];

        if (firstAfterUser) {
            await deleteChatMessagesAfter(lastUserMessage.conversation_id, firstAfterUser.created_at);
        }

        setMessages([...historyBeforeUser, lastUserMessage]);
        quota.trackRequest();
        await executeCompletion(lastUserMessage.conversation_id, historyBeforeUser, lastUserMessage);
    }, [isLoading, messages, quota, showToast, executeCompletion]);

    const editMessage = async (messageId: string, newContent: string) => {
        const messageIndex = messages.findIndex((m) => m.id === messageId);
        if (messageIndex === -1) return;

        const originalMessage = messages[messageIndex];

        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
            abortControllerRef.current = null;
            setIsLoading(false);
        }

        await deleteChatMessagesAfter(originalMessage.conversation_id, originalMessage.created_at);

        const preservedMessages = messages.slice(0, messageIndex);
        setMessages(preservedMessages);

        await sendMessage(
            newContent,
            originalMessage.image,
            originalMessage.audio,
            originalMessage.documents,
            preservedMessages
        );
    };

    return {
        messages,
        editMessage,
        regenerateLastResponse,
        conversations,
        currentConversationId,
        isLoading,
        sendMessage,
        startNewConversation,
        loadConversation,
        deleteConversation,
        stopGenerating,
        includeAppData,
        setIncludeAppData,
        groundingState,
        setGroundingState,
        activeModel,
        setActiveModel,
        quota,
        appendTranscript,
        activeExam,
    };
};
