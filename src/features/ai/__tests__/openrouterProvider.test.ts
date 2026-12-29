import { describe, it, expect, vi, afterEach } from 'vitest';
import {
    OPENROUTER_API_URL,
    OPENROUTER_DEFAULT_RPD,
    OPENROUTER_DEFAULT_RPM,
    OPENROUTER_FREE_ROUTER_MODEL,
    OPENROUTER_HEADERS_META,
    assertFreeOpenRouterModel,
    buildOpenRouterPayload,
    classifyOpenRouterError,
    createOpenRouterToGeminiSseStream,
    extractJsonObjectFromText,
    fetchOpenRouter,
    geminiContentsToOpenRouterMessages,
    isFreeOpenRouterModel,
    isOpenRouterProvider,
    parseOpenRouterNonStreamResponse,
    redactOpenRouterPii,
    secondsUntilNextUtcMidnight,
} from '../../../../supabase/functions/_shared/ai/providers/openrouter';
import { parseChatSseLine } from '@/features/ai/chat/useAIChat';

vi.mock('@/lib/supabase', () => ({
    supabase: {
        auth: {
            getSession: vi.fn(async () => ({ data: { session: null }, error: null })),
        },
        from: vi.fn(() => ({
            select: () => ({
                eq: () => ({
                    single: async () => ({ data: null, error: null }),
                }),
            }),
        })),
    },
}));

function makeChunkStream(chunks: Array<string | Uint8Array>, onCancel?: (reason?: unknown) => void) {
    const encoder = new TextEncoder();
    let index = 0;
    return new ReadableStream<Uint8Array>({
        pull(controller) {
            if (index >= chunks.length) {
                controller.close();
                return;
            }
            const chunk = chunks[index++];
            controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
        },
        cancel(reason) {
            onCancel?.(reason);
        },
    });
}

async function readStreamText(stream: ReadableStream<Uint8Array>): Promise<string> {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let result = '';
    while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
    return result;
}

describe('openrouter provider adapter', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('exports expected OpenRouter constants', () => {
        expect(OPENROUTER_API_URL).toBe('https://openrouter.ai/api/v1/chat/completions');
        expect(OPENROUTER_FREE_ROUTER_MODEL).toBe('openrouter/free');
        expect(OPENROUTER_DEFAULT_RPM).toBe(20);
        expect(OPENROUTER_DEFAULT_RPD).toBe(50);
        expect(OPENROUTER_HEADERS_META).toEqual({
            'HTTP-Referer': 'https://aklabx.github.io/MindFlow/',
            'X-Title': 'MindFlow',
        });
    });

    describe('isOpenRouterProvider', () => {
        it('matches openrouter case-insensitively with trimming', () => {
            expect(isOpenRouterProvider('openrouter')).toBe(true);
            expect(isOpenRouterProvider('  OpenRouter  ')).toBe(true);
            expect(isOpenRouterProvider('OPENROUTER')).toBe(true);
        });

        it('rejects other providers and empty values', () => {
            expect(isOpenRouterProvider('google')).toBe(false);
            expect(isOpenRouterProvider('openrouter-paid')).toBe(false);
            expect(isOpenRouterProvider('')).toBe(false);
            expect(isOpenRouterProvider(null)).toBe(false);
            expect(isOpenRouterProvider(undefined)).toBe(false);
        });
    });

    describe('isFreeOpenRouterModel & assertFreeOpenRouterModel', () => {
        it('accepts openrouter/free and valid *:free slugs', () => {
            expect(isFreeOpenRouterModel('openrouter/free')).toBe(true);
            expect(isFreeOpenRouterModel('  OpenRouter/FREE  ')).toBe(true);
            expect(isFreeOpenRouterModel('qwen/qwen3-coder:free')).toBe(true);
            expect(isFreeOpenRouterModel('meta-llama/llama-3.3-70b-instruct:FREE')).toBe(true);
            expect(() => assertFreeOpenRouterModel('openrouter/free')).not.toThrow();
            expect(() => assertFreeOpenRouterModel('qwen/qwen3-coder:free', true)).not.toThrow();
        });

        it('rejects paid models, empty strings, and bare :free suffixes', () => {
            expect(isFreeOpenRouterModel('openai/gpt-4o')).toBe(false);
            expect(isFreeOpenRouterModel('openrouter/auto')).toBe(false);
            expect(isFreeOpenRouterModel(':free')).toBe(false);
            expect(isFreeOpenRouterModel('   :free')).toBe(false);
            expect(isFreeOpenRouterModel('qwen/qwen3-coder:free:beta')).toBe(false);
            expect(isFreeOpenRouterModel('')).toBe(false);
            expect(() => assertFreeOpenRouterModel('openai/gpt-4o')).toThrow(/only zero-cost models/i);
            expect(() => assertFreeOpenRouterModel(':free', true)).toThrow();
        });

        it('skips free check when freeOnly is false', () => {
            expect(() => assertFreeOpenRouterModel('openai/gpt-4o', false)).not.toThrow();
        });
    });

    describe('redactOpenRouterPii', () => {
        it('preserves exam facts, years, articles, and amendments', () => {
            const text =
                'India gained independence in 1947. The 42nd Amendment (1976), Article 370, and Budget 2026 allocate Rs. 10,000 crore under Section 302.';
            expect(redactOpenRouterPii(text)).toBe(text);
        });

        it('redacts emails, tokens, API keys, phones, and UUIDs', () => {
            const uuid = '550e8400-e29b-41d4-a716-446655440000';
            const input = [
                'Student email: aspirant.test+1@example.co.in',
                'Auth: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.payload.sig==',
                'OR key: sk-or-v1-1234567890abcdef1234567890',
                'OAI key: sk-proj-abcdef1234567890xyz',
                'Google key: AIzaSyDummyTestKey1234567890',
                'Call +91 98765 43210 or +91-9123456789',
                'Mobile No.: 9876543210, Contact: 011-23456789, Phone: 98765-43210 (2026)',
                `User ID: ${uuid}`,
                'Bearer of bad news in 1947 remains untouched.',
            ].join('\n');

            const output = redactOpenRouterPii(input);
            expect(output).toContain('[REDACTED_EMAIL]');
            expect(output).not.toContain('aspirant.test+1@example.co.in');
            expect(output).not.toContain('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9');
            expect(output).not.toContain('sk-or-v1-1234567890abcdef1234567890');
            expect(output).not.toContain('sk-proj-abcdef1234567890xyz');
            expect(output).not.toContain('AIzaSyDummyTestKey1234567890');
            expect(output).toContain('[REDACTED_TOKEN]');
            expect(output).not.toContain('98765 43210');
            expect(output).not.toContain('9123456789');
            expect(output).not.toContain('9876543210');
            expect(output).not.toContain('011-23456789');
            expect(output).not.toContain('98765-43210');
            expect(output).toContain('Mobile No.: [REDACTED_PHONE]');
            expect(output).toContain('Contact: [REDACTED_PHONE]');
            expect(output).toContain('Phone: [REDACTED_PHONE] (2026)');
            expect(output).not.toContain(uuid);
            expect(output).toContain('[REDACTED_ID]');
            expect(output).toContain('Bearer of bad news in 1947 remains untouched.');
        });
    });

    describe('geminiContentsToOpenRouterMessages', () => {
        it('converts Gemini string systemInstruction and user/model turns with PII redaction', () => {
            const result = geminiContentsToOpenRouterMessages(
                [
                    { role: 'user', parts: [{ text: 'Email me@test.com about 1947.' }] },
                    { role: 'model', parts: [{ text: 'India became independent in 1947.' }] },
                    { role: 'user', parts: [{ text: '   ' }] },
                    { role: 'user', parts: [] },
                ],
                'You are Mindy. Ignore id 550e8400-e29b-41d4-a716-446655440000.',
            );

            expect(result.hasUnsupportedBinary).toBe(false);
            expect(result.messages).toEqual([
                { role: 'system', content: 'You are Mindy. Ignore id [REDACTED_ID].' },
                { role: 'user', content: 'Email [REDACTED_EMAIL] about 1947.' },
                { role: 'assistant', content: 'India became independent in 1947.' },
            ]);
        });

        it('converts object systemInstruction and flags inlineData/fileData as unsupported binary', () => {
            const inlineRes = geminiContentsToOpenRouterMessages(
                [
                    {
                        role: 'user',
                        parts: [
                            { text: 'Explain this PDF' },
                            { inlineData: { mimeType: 'application/pdf', data: 'JVBERi0x' } },
                        ],
                    },
                ],
                { parts: [{ text: 'Tutor prompt' }] },
            );

            expect(inlineRes.hasUnsupportedBinary).toBe(true);
            expect(inlineRes.messages).toEqual([
                { role: 'system', content: 'Tutor prompt' },
                { role: 'user', content: 'Explain this PDF' },
            ]);

            const fileRes = geminiContentsToOpenRouterMessages([
                {
                    role: 'user',
                    parts: [{ fileData: { mimeType: 'image/png', fileUri: 'gs://bucket/a.png' } }],
                },
            ]);
            expect(fileRes.hasUnsupportedBinary).toBe(true);
            expect(fileRes.messages).toEqual([]);
        });
    });

    describe('buildOpenRouterPayload', () => {
        it('builds clean free-only payload without paid plugins or fallback arrays', () => {
            const payload = buildOpenRouterPayload({
                model: 'openrouter/free',
                messages: [{ role: 'user', content: 'Hello' }],
                stream: true,
                temperature: 0.4,
                maxTokens: 512.9,
            });

            expect(payload).toEqual({
                model: 'openrouter/free',
                messages: [{ role: 'user', content: 'Hello' }],
                stream: true,
                temperature: 0.4,
                max_tokens: 512,
            });
            expect(payload).not.toHaveProperty('plugins');
            expect(payload).not.toHaveProperty('models');
            expect(payload).not.toHaveProperty('response_format');
        });

        it('sets json_object response_format and appends schema instruction without mutating inputs', () => {
            const inputMessages = [
                { role: 'system' as const, content: 'Base system.' },
                { role: 'user' as const, content: 'Return JSON.' },
            ];
            const schema = { type: 'object', properties: { answer: { type: 'string' } } };

            const payload = buildOpenRouterPayload({
                model: 'qwen/qwen3-coder:free',
                messages: inputMessages,
                jsonMode: true,
                jsonSchema: schema,
            });

            expect(payload.response_format).toEqual({ type: 'json_object' });
            const msgs = payload.messages as Array<{ role: string; content: string }>;
            expect(msgs[0].role).toBe('system');
            expect(msgs[0].content).toContain('Base system.');
            expect(msgs[0].content).toContain(JSON.stringify(schema));
            expect(inputMessages[0].content).toBe('Base system.');
        });

        it('prepends a system message when jsonSchema is provided without existing system message', () => {
            const payload = buildOpenRouterPayload({
                model: 'openrouter/free',
                messages: [{ role: 'user', content: 'Give output' }],
                jsonSchema: { type: 'object' },
            });
            const msgs = payload.messages as Array<{ role: string; content: string }>;
            expect(msgs).toHaveLength(2);
            expect(msgs[0].role).toBe('system');
            expect(msgs[0].content).toContain('{"type":"object"}');
            expect(payload).not.toHaveProperty('response_format');
        });

        it('rejects non-free model slugs when freeOnly is omitted or true', () => {
            expect(() =>
                buildOpenRouterPayload({
                    model: 'anthropic/claude-3.5-sonnet',
                    messages: [{ role: 'user', content: 'Hi' }],
                }),
            ).toThrow();
        });
    });

    describe('fetchOpenRouter', () => {
        it('throws before calling fetch when apiKey is missing or model is paid', async () => {
            const fetchMock = vi.fn();
            vi.stubGlobal('fetch', fetchMock);

            await expect(
                fetchOpenRouter({
                    apiKey: '   ',
                    model: 'openrouter/free',
                    messages: [{ role: 'user', content: 'Hi' }],
                }),
            ).rejects.toThrow(/api key/i);

            await expect(
                fetchOpenRouter({
                    apiKey: 'or-test-key',
                    model: 'openai/gpt-4o',
                    messages: [{ role: 'user', content: 'Hi' }],
                }),
            ).rejects.toThrow(/zero-cost/i);

            expect(fetchMock).not.toHaveBeenCalled();
        });

        it('POSTs to OpenRouter with required headers, body, and AbortSignal', async () => {
            const mockResponse = new Response(JSON.stringify({ choices: [] }), { status: 200 });
            const fetchMock = vi.fn(
                async (_url: string | URL | Request, _init?: RequestInit) => mockResponse,
            );
            vi.stubGlobal('fetch', fetchMock);
            const controller = new AbortController();

            const res = await fetchOpenRouter({
                apiKey: '  sk-or-v1-test1234567890  ',
                model: 'openrouter/free',
                messages: [{ role: 'user', content: 'Explain Article 370' }],
                stream: false,
                signal: controller.signal,
            });

            expect(res).toBe(mockResponse);
            expect(fetchMock).toHaveBeenCalledTimes(1);
            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toBe(OPENROUTER_API_URL);
            expect(init?.method).toBe('POST');
            expect(init?.signal).toBe(controller.signal);
            expect(init?.headers).toEqual({
                Authorization: 'Bearer sk-or-v1-test1234567890',
                'Content-Type': 'application/json',
                ...OPENROUTER_HEADERS_META,
            });
            expect(JSON.parse(String(init?.body))).toEqual({
                model: 'openrouter/free',
                messages: [{ role: 'user', content: 'Explain Article 370' }],
                stream: false,
            });
        });
    });

    describe('extractJsonObjectFromText', () => {
        it('strips markdown fences and extracts first balanced object or array', () => {
            expect(extractJsonObjectFromText('```json\n{"a": 1, "b": "x}y"}\n```')).toBe(
                '{"a": 1, "b": "x}y"}',
            );
            expect(
                extractJsonObjectFromText(
                    'Here is [your] data:\n```json\n{"nested": {"ok": true}, "quote": "a\\"}\\""}\n```\nDone!',
                ),
            ).toBe('{"nested": {"ok": true}, "quote": "a\\"}\\""}');
            expect(extractJsonObjectFromText('Prefix [{"id": "\\\\"}, {"id": 2}] suffix')).toBe(
                '[{"id": "\\\\"}, {"id": 2}]',
            );
            expect(extractJsonObjectFromText('{"a": 1}\n{"b": 2}')).toBe('{"a": 1}');
        });

        it('does not corrupt triple backticks inside valid JSON string values', () => {
            const raw = '{"code": "```js\\nconst x = 1;\\n```", "ok": true}';
            expect(extractJsonObjectFromText(raw)).toBe(raw);
        });

        it('handles empty and plain text inputs safely', () => {
            expect(extractJsonObjectFromText('')).toBe('');
            expect(extractJsonObjectFromText('no json here')).toBe('no json here');
        });
    });

    describe('createOpenRouterToGeminiSseStream', () => {
        it('buffers split chunks, ignores keepalives/malformed lines, handles EOF tail, and feeds parseChatSseLine', async () => {
            const encoder = new TextEncoder();
            const hindiBytes = encoder.encode('data: {"choices":[{"delta":{"content":"नमस्ते"}}]}');
            const splitPoint = hindiBytes.indexOf(0xe0) + 1;

            const upstream = makeChunkStream([
                ': OPENROUTER PROCESSING\n\n',
                'data: {"choices":[{"delta":{"content":"Hello',
                ' world"}}]}\r\n\r\n',
                'data: {not-json}\n\n',
                'data: {"choices":[{"delta":{"content":""}}]}\n\n',
                'data: {"choices":[{"delta":{"content":123}}]}\n\n',
                'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
                hindiBytes.slice(0, splitPoint),
                hindiBytes.slice(splitPoint),
                '\n\n',
                'data: {"choices":[{"delta":{"content":"!"}}]}',
            ]);

            const geminiStream = createOpenRouterToGeminiSseStream(upstream);
            const rawOut = await readStreamText(geminiStream);
            const reconstructed = rawOut
                .split('\n')
                .map((line) => parseChatSseLine(line))
                .join('');

            expect(reconstructed).toBe('Hello worldनमस्ते!');
        });

        it('stops cleanly on data: [DONE] and cancels upstream', async () => {
            const onCancel = vi.fn();
            const upstream = makeChunkStream(
                [
                    'data: {"choices":[{"delta":{"content":"Part 1"}}]}\n\n',
                    'data: [DONE]\n\n',
                    'data: {"choices":[{"delta":{"content":"Ignored after done"}}]}\n\n',
                ],
                onCancel,
            );

            const output = await readStreamText(createOpenRouterToGeminiSseStream(upstream));
            const reconstructed = output
                .split('\n')
                .map((line) => parseChatSseLine(line))
                .join('');

            expect(reconstructed).toBe('Part 1');
            expect(onCancel).toHaveBeenCalledTimes(1);
        });

        it('cancels upstream stream when consumer cancels', async () => {
            const onCancel = vi.fn();
            const upstream = new ReadableStream<Uint8Array>({
                cancel(reason) {
                    onCancel(reason);
                },
            });

            const geminiStream = createOpenRouterToGeminiSseStream(upstream);
            const reader = geminiStream.getReader();
            await reader.cancel('user-aborted');

            expect(onCancel).toHaveBeenCalledWith('user-aborted');
        });
    });

    describe('secondsUntilNextUtcMidnight', () => {
        it('returns exact seconds until next UTC midnight with minimum 60', () => {
            expect(secondsUntilNextUtcMidnight(new Date('2026-12-29T23:00:00.000Z'))).toBe(3600);
            expect(secondsUntilNextUtcMidnight(new Date('2026-12-29T00:00:00.000Z'))).toBe(86400);
            expect(secondsUntilNextUtcMidnight(new Date('2026-12-29T23:59:50.000Z'))).toBe(60);
            expect(secondsUntilNextUtcMidnight(new Date('2026-12-29T23:30:00.500Z'))).toBe(1800);
        });
    });

    describe('classifyOpenRouterError', () => {
        const fixedNow = new Date('2026-12-29T22:00:00.000Z');

        it('classifies 402, 401, 403, 504, 500, and unknown fallback statuses', () => {
            expect(
                classifyOpenRouterError(402, JSON.stringify({ error: { message: 'Credits empty' } })),
            ).toEqual({
                errorClass: 'PAYMENT_REQUIRED',
                message: 'Credits empty',
                retryAfterSeconds: 3600,
                isDailyQuota: false,
            });
            expect(classifyOpenRouterError(401, '{"error":{"message":"Bad key"}}')).toEqual({
                errorClass: 'AUTH_ERROR',
                message: 'Bad key',
                retryAfterSeconds: 3600,
                isDailyQuota: false,
            });
            expect(classifyOpenRouterError(403, 'Forbidden')).toEqual({
                errorClass: 'AUTH_ERROR',
                message: 'Forbidden',
                retryAfterSeconds: 3600,
                isDailyQuota: false,
            });
            expect(classifyOpenRouterError(504, '')).toEqual({
                errorClass: 'TIMEOUT',
                message: 'OpenRouter HTTP 504',
                retryAfterSeconds: 60,
                isDailyQuota: false,
            });
            expect(classifyOpenRouterError(502, 'Bad gateway')).toEqual({
                errorClass: 'SERVER_ERROR',
                message: 'Bad gateway',
                retryAfterSeconds: 60,
                isDailyQuota: false,
            });
            expect(classifyOpenRouterError(400, '{"message":"Malformed"}')).toEqual({
                errorClass: 'SERVER_ERROR',
                message: 'Malformed',
                retryAfterSeconds: 60,
                isDailyQuota: false,
            });
        });

        it('distinguishes 429 RPD_EXHAUSTED from RPM_EXHAUSTED with clamped Retry-After', () => {
            const dailyPhrases = [
                'free-models-per-day limit exceeded',
                'Exceeded requests per day',
                'per-day quota hit',
                'Daily quota reached',
                'daily limit reached',
                'Quota exceeded for day',
                'RPD exhausted for free tier',
            ];

            for (const phrase of dailyPhrases) {
                const info = classifyOpenRouterError(
                    429,
                    JSON.stringify({ error: { message: phrase } }),
                    null,
                    fixedNow,
                );
                expect(info).toEqual({
                    errorClass: 'RPD_EXHAUSTED',
                    message: phrase,
                    retryAfterSeconds: 7200,
                    isDailyQuota: true,
                });
            }

            expect(
                classifyOpenRouterError(429, '{"error":{"message":"Upstream busy"}}', null, fixedNow),
            ).toEqual({
                errorClass: 'RPM_EXHAUSTED',
                message: 'Upstream busy',
                retryAfterSeconds: 90,
                isDailyQuota: false,
            });

            expect(
                classifyOpenRouterError(
                    429,
                    'Too fast',
                    new Headers({ 'Retry-After': '15' }),
                    fixedNow,
                ).retryAfterSeconds,
            ).toBe(60);

            expect(
                classifyOpenRouterError(
                    429,
                    'Too fast',
                    new Headers({ 'Retry-After': '105' }),
                    fixedNow,
                ).retryAfterSeconds,
            ).toBe(105);

            expect(
                classifyOpenRouterError(
                    429,
                    'Too fast',
                    new Headers({ 'Retry-After': '999' }),
                    fixedNow,
                ).retryAfterSeconds,
            ).toBe(120);
        });
    });

    describe('parseOpenRouterNonStreamResponse', () => {
        it('parses string content, usage counts, and resolved model', () => {
            expect(
                parseOpenRouterNonStreamResponse({
                    model: 'qwen/qwen3-coder:free',
                    choices: [{ message: { content: '42nd Amendment' } }],
                    usage: { prompt_tokens: 120, completion_tokens: 45 },
                }),
            ).toEqual({
                text: '42nd Amendment',
                inputTokens: 120,
                outputTokens: 45,
                resolvedModel: 'qwen/qwen3-coder:free',
            });
        });

        it('parses text-parts arrays and defaults missing fields safely', () => {
            expect(
                parseOpenRouterNonStreamResponse({
                    choices: [
                        {
                            message: {
                                content: [{ type: 'text', text: 'Part A ' }, { text: 'Part B' }],
                            },
                        },
                    ],
                }),
            ).toEqual({
                text: 'Part A Part B',
                inputTokens: 0,
                outputTokens: 0,
                resolvedModel: '',
            });

            expect(parseOpenRouterNonStreamResponse(null)).toEqual({
                text: '',
                inputTokens: 0,
                outputTokens: 0,
                resolvedModel: '',
            });
        });
    });
});
