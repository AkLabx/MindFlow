import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, renderHook, act, waitFor, cleanup } from '@testing-library/react';
import { useAIChat, buildChatRequestMessages, parseChatSseLine } from './useAIChat';
import { ChatInput } from './ChatInput';
import { ChatMessage } from './ChatMessage';
import {
    formatFileSize,
    getDocumentBadgeLabel,
    normalizeAudioMimeType,
    processFile,
    processImageFile,
    estimateBase64Bytes,
} from './utils/fileProcessing';
import { useExamContextStore } from '../../../stores/useExamContextStore';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import type { AIChatMessage } from '../../../lib/db';

const saveChatMessageMock = vi.fn().mockResolvedValue(undefined);
const deleteChatMessagesAfterMock = vi.fn().mockResolvedValue(undefined);

vi.mock('../../../lib/supabase', () => ({
    supabase: {
        auth: {
            getSession: vi.fn().mockResolvedValue({
                data: { session: { access_token: 'mock-token' } },
                error: null,
            }),
        },
    },
    SUPABASE_URL: 'https://mock.supabase.co',
}));

vi.mock('../../../lib/db', () => ({
    getChatConversations: vi.fn().mockResolvedValue([]),
    getChatMessages: vi.fn().mockResolvedValue([]),
    saveChatConversation: vi.fn().mockResolvedValue(undefined),
    saveChatMessage: (...args: any[]) => saveChatMessageMock(...args),
    deleteChatConversation: vi.fn().mockResolvedValue(undefined),
    deleteChatMessagesAfter: (...args: any[]) => deleteChatMessagesAfterMock(...args),
}));

vi.mock('../../auth/hooks/useProfileStats', () => ({
    useProfileStats: () => ({
        stats: {
            quizzesCompleted: 10,
            correctAnswers: 85,
            averageScore: 85,
            weakTopics: ['Trigonometry'],
            totalTimeSpentFormatted: '1h 20m',
        },
    }),
}));

describe('useAIChat Context Consumption Invariant (Constitution Section 10)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        useExamContextStore.setState({ activeExamId: 'ssc_cgl' });
        useNotificationStore.setState({ toasts: [], activePopup: null });
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    });

    it('automatically binds activeExam from useExamContextStore to SSC CGL by default', () => {
        const { result } = renderHook(() => useAIChat());
        expect(result.current.activeExam).toBeDefined();
        expect(result.current.activeExam.id).toBe('ssc_cgl');
        expect(result.current.activeExam.shortCode).toBe('SSC CGL');
        expect(result.current.activeExam.displayName).toBe('SSC CGL');
    });

    it('dynamically adapts activeExam when the user switches exams in the store', () => {
        const { result } = renderHook(() => useAIChat());
        act(() => {
            useExamContextStore.setState({ activeExamId: 'bpsc' });
        });
        expect(result.current.activeExam.id).toBe('bpsc');
        expect(result.current.activeExam.shortCode).toBe('BPSC');
        expect(result.current.activeExam.displayName).toBe('BPSC');
    });
});

describe('fileProcessing multimodal helpers (v1.0.386.9.7.8.2)', () => {
    it('normalizes codec-qualified audio MIME types for Gemini inlineData', () => {
        expect(normalizeAudioMimeType('audio/webm;codecs=opus')).toBe('audio/webm');
        expect(normalizeAudioMimeType('audio/ogg;codecs=opus')).toBe('audio/ogg');
        expect(normalizeAudioMimeType('audio/x-m4a')).toBe('audio/mp4');
        expect(normalizeAudioMimeType('audio/mp3')).toBe('audio/mpeg');
        expect(normalizeAudioMimeType('audio/mp4')).toBe('audio/mp4');
    });

    it('formats file sizes and badge labels accurately', () => {
        expect(formatFileSize(0)).toBe('');
        expect(formatFileSize(512)).toBe('512 B');
        expect(formatFileSize(2048)).toBe('2.0 KB');
        expect(formatFileSize(1.5 * 1024 * 1024)).toBe('1.5 MB');
        expect(getDocumentBadgeLabel({ name: 'notes.PDF', mimeType: 'application/pdf' })).toBe('PDF');
        expect(getDocumentBadgeLabel({ name: 'sheet.docx', mimeType: 'text/plain' })).toBe('DOCX');
        expect(getDocumentBadgeLabel({ name: 'summary.txt', mimeType: 'text/plain' })).toBe('TXT');
        expect(estimateBase64Bytes('AAAA')).toBe(3);
        expect(estimateBase64Bytes('AA==')).toBe(1);
    });

    it('accepts PDF files even when Android WebView reports empty MIME type', async () => {
        const pdfFile = new File(['%PDF-1.4 test'], 'syllabus.pdf', { type: '' });
        const processed = await processFile(pdfFile);
        expect(processed.mimeType).toBe('application/pdf');
        expect(processed.isText).toBe(false);
        expect(processed.data.length).toBeGreaterThan(0);
        expect(processed.sizeBytes).toBe(pdfFile.size);
    });

    it('rejects empty files and files exceeding 5MB', async () => {
        const emptyFile = new File([], 'empty.pdf', { type: 'application/pdf' });
        await expect(processFile(emptyFile)).rejects.toThrow(/empty/i);

        const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 10)], 'huge.pdf', {
            type: 'application/pdf',
        });
        await expect(processFile(oversized)).rejects.toThrow(/5(?:\.0)?\s*MB/i);
    });

    it('validates image files and rejects unsupported MIME types', async () => {
        const badImage = new File(['abc'], 'archive.zip', { type: 'application/zip' });
        await expect(processImageFile(badImage)).rejects.toThrow(/Unsupported image/i);

        const validPng = new File(['pngdata'], 'diagram.png', { type: 'image/png' });
        const result = await processImageFile(validPng);
        expect(result.mimeType).toBe('image/png');
        expect(result.dataUrl.startsWith('data:image/png;base64,')).toBe(true);
    });
});

describe('buildChatRequestMessages & parseChatSseLine', () => {
    it('preserves PDF inlineData, extracted text docs, image inlineData, and normalized audio inlineData', () => {
        const current: AIChatMessage = {
            id: 'u1',
            conversation_id: 'c1',
            role: 'user',
            content: '',
            documents: [
                { name: 'notes.pdf', mimeType: 'application/pdf', data: 'JVBERi0xLjQ=', isText: false, sizeBytes: 1200 },
                { name: 'facts.txt', mimeType: 'text/plain', data: 'Bihar capital is Patna.', isText: true, sizeBytes: 24 },
            ],
            image: 'data:image/jpeg;base64,/9j/4AAQ',
            audio: { data: 'GkXfo59ChoEB', mimeType: 'audio/webm;codecs=opus', durationSec: 3, sizeBytes: 800 },
            created_at: new Date().toISOString(),
        };

        const serialized = buildChatRequestMessages([], current);
        expect(serialized).toHaveLength(1);
        expect(serialized[0].role).toBe('user');
        expect(serialized[0].parts.some((p) => p.inlineData?.mimeType === 'application/pdf')).toBe(true);
        expect(serialized[0].parts.some((p) => p.inlineData?.mimeType === 'image/jpeg')).toBe(true);
        expect(serialized[0].parts.some((p) => p.inlineData?.mimeType === 'audio/webm')).toBe(true);
        expect(serialized[0].parts.some((p) => p.text?.includes('Bihar capital is Patna.'))).toBe(true);

        // Pure audio-only message should receive a helpful voice fallback instruction
        const audioOnly: AIChatMessage = {
            id: 'u-audio',
            conversation_id: 'c1',
            role: 'user',
            content: '',
            audio: { data: 'GkXfo59ChoEB', mimeType: 'audio/mp4', durationSec: 4, sizeBytes: 900 },
            created_at: new Date().toISOString(),
        };
        const audioSerialized = buildChatRequestMessages([], audioOnly);
        expect(audioSerialized[0].parts.some((p) => p.inlineData?.mimeType === 'audio/mp4')).toBe(true);
        expect(audioSerialized[0].parts.some((p) => p.text?.toLowerCase().includes('voice'))).toBe(true);
    });

    it('degrades older oversized binary attachments to placeholders while keeping current turn intact', () => {
        const oldBigPdf: AIChatMessage = {
            id: 'old-u',
            conversation_id: 'c1',
            role: 'user',
            content: 'Read old PDF',
            documents: [
                {
                    name: 'old.pdf',
                    mimeType: 'application/pdf',
                    data: 'AAAA',
                    isText: false,
                    sizeBytes: 5 * 1024 * 1024,
                },
            ],
            created_at: new Date(Date.now() - 5000).toISOString(),
        };
        const currentPdf: AIChatMessage = {
            id: 'new-u',
            conversation_id: 'c1',
            role: 'user',
            content: 'Read new PDF',
            documents: [
                {
                    name: 'new.pdf',
                    mimeType: 'application/pdf',
                    data: 'BBBB',
                    isText: false,
                    sizeBytes: 4 * 1024 * 1024,
                },
            ],
            created_at: new Date().toISOString(),
        };

        const serialized = buildChatRequestMessages([oldBigPdf], currentPdf);
        expect(serialized).toHaveLength(2);
        expect(serialized[0].parts.some((p) => p.text?.includes('Previously attached PDF: old.pdf'))).toBe(true);
        expect(serialized[0].parts.some((p) => p.inlineData?.mimeType === 'application/pdf')).toBe(false);
        expect(serialized[1].parts.some((p) => p.inlineData?.data === 'BBBB')).toBe(true);
    });

    it('parses SSE lines cleanly', () => {
        expect(
            parseChatSseLine('data: {"candidates":[{"content":{"parts":[{"text":"Hello"}]}}]}')
        ).toBe('Hello');
        expect(parseChatSseLine('data: [DONE]')).toBe('');
        expect(parseChatSseLine('data: {broken json')).toBe('');
        expect(parseChatSseLine('event: ping')).toBe('');
    });
});

describe('useAIChat streaming & multimodal send', () => {
    const originalFetch = global.fetch;

    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        useExamContextStore.setState({ activeExamId: 'bpsc' });
        useNotificationStore.setState({ toasts: [], activePopup: null });
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    });

    afterEach(() => {
        global.fetch = originalFetch;
    });

    it('forwards full multimodal PDF parts + examContext and handles split SSE chunks', async () => {
        const encoder = new TextEncoder();
        const chunk1 = 'data: {"candidates":[{"content":{"parts":[{"te';
        const chunk2 = 'xt":"PDF parsed!"}]}}]}\n\ndata: [DONE]\n';
        let fetchBodies: any[] = [];

        global.fetch = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
            if (init?.body) {
                fetchBodies.push(JSON.parse(String(init.body)));
            }
            const stream = new ReadableStream({
                start(controller) {
                    controller.enqueue(encoder.encode(chunk1));
                    controller.enqueue(encoder.encode(chunk2));
                    controller.close();
                },
            });
            return new Response(stream, {
                status: 200,
                headers: { 'Content-Type': 'text/event-stream' },
            });
        }) as any;

        const { result } = renderHook(() => useAIChat());

        await act(async () => {
            await result.current.sendMessage('', undefined, undefined, [
                {
                    name: 'bihar.pdf',
                    mimeType: 'application/pdf',
                    data: 'JVBERi0xLjQ=',
                    isText: false,
                    sizeBytes: 1024,
                },
            ]);
        });

        await waitFor(() => {
            expect(result.current.isLoading).toBe(false);
        });

        // Main chat request (last body with examContext) must preserve inlineData PDF part
        const mainReq = fetchBodies.find((b) => b.examContext);
        expect(mainReq).toBeDefined();
        expect(mainReq.examContext.shortCode).toBe('BPSC');
        expect(mainReq.messages[0].parts.some((p: any) => p.inlineData?.mimeType === 'application/pdf')).toBe(true);

        const lastMsg = result.current.messages[result.current.messages.length - 1];
        expect(lastMsg.role).toBe('assistant');
        expect(lastMsg.content).toBe('PDF parsed!');

        // Regenerate should re-send the PDF without duplicating user message
        fetchBodies = [];
        await act(async () => {
            await result.current.regenerateLastResponse();
        });
        await waitFor(() => {
            expect(result.current.isLoading).toBe(false);
        });
        expect(deleteChatMessagesAfterMock).toHaveBeenCalledTimes(1);
        expect(result.current.messages.filter((m) => m.role === 'user')).toHaveLength(1);
        const regenReq = fetchBodies.find((b) => b.examContext);
        expect(regenReq.messages[0].parts.some((p: any) => p.inlineData?.mimeType === 'application/pdf')).toBe(true);
    });
});

describe('ChatInput & ChatMessage multimodal UI', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useNotificationStore.setState({ toasts: [], activePopup: null });
    });
    afterEach(() => {
        cleanup();
    });

    it('switches primary button to Send when a PDF is attached even without typed text', async () => {
        const onSubmit = vi.fn();
        const { container } = render(
            React.createElement(ChatInput, { value: '', onChange: vi.fn(), onSubmit, isLoading: false })
        );

        const docInput = container.querySelector('input[type="file"][multiple]') as HTMLInputElement;
        const pdfFile = new File(['%PDF-1.4 sample'], 'notes.pdf', { type: 'application/pdf' });

        await act(async () => {
            fireEvent.change(docInput, { target: { files: [pdfFile] } });
        });

        await waitFor(() => {
            expect(screen.getByText('notes.pdf')).toBeInTheDocument();
        });

        const primaryBtn = screen.getByTestId('chat-primary-action-btn');
        expect(primaryBtn).toHaveAttribute('aria-label', 'Send message');

        fireEvent.click(primaryBtn);
        expect(onSubmit).toHaveBeenCalledTimes(1);
        expect(onSubmit.mock.calls[0][2]?.[0]?.mimeType).toBe('application/pdf');
    });

    it('shows toast error instead of alert when MediaDevices is unavailable on mic click', async () => {
        const originalMedia = navigator.mediaDevices;
        Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
        const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});

        try {
            render(
                React.createElement(ChatInput, { value: '', onChange: vi.fn(), onSubmit: vi.fn(), isLoading: false })
            );
            const micBtn = screen.getByTestId('chat-primary-action-btn');
            expect(micBtn).toHaveAttribute('aria-label', 'Record voice message');
            await act(async () => {
                fireEvent.click(micBtn);
            });
            expect(alertSpy).not.toHaveBeenCalled();
            expect(useNotificationStore.getState().toasts.length).toBeGreaterThan(0);
        } finally {
            alertSpy.mockRestore();
            Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: originalMedia });
        }
    });

    it('renders PDF badge, voice audio player, and syntax-highlighted code blocks in ChatMessage', () => {
        const userMsg: AIChatMessage = {
            id: 'm1',
            conversation_id: 'c1',
            role: 'user',
            content: 'Explain this',
            documents: [
                { name: 'polity.pdf', mimeType: 'application/pdf', data: 'JVBERi0=', isText: false, sizeBytes: 4096 },
            ],
            audio: { data: 'GkXfo59C', mimeType: 'audio/mp4', durationSec: 12, sizeBytes: 2048 },
            created_at: new Date().toISOString(),
        };
        const aiMsg: AIChatMessage = {
            id: 'm2',
            conversation_id: 'c1',
            role: 'assistant',
            content: '```python\nprint("hello")\n```',
            created_at: new Date().toISOString(),
        };

        const { container } = render(
            React.createElement(
                'div',
                null,
                React.createElement(ChatMessage, { message: userMsg }),
                React.createElement(ChatMessage, { message: aiMsg, onRegenerate: vi.fn() })
            )
        );

        expect(screen.getByText('PDF')).toBeInTheDocument();
        expect(screen.getByText('polity.pdf')).toBeInTheDocument();
        expect(screen.getByText('Voice Note')).toBeInTheDocument();
        const audioEl = container.querySelector('audio');
        expect(audioEl).not.toBeNull();
        expect(audioEl?.getAttribute('src')).toBe('data:audio/mp4;base64,GkXfo59C');
        // SyntaxHighlighter wraps python code in a pre/code with language-python styling
        expect(container.textContent).toContain('print("hello")');
        expect(container.querySelector('code.language-python')).not.toBeNull();
    });
});
