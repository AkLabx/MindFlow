export const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';
export const OPENROUTER_FREE_ROUTER_MODEL = 'openrouter/free';
export const OPENROUTER_DEFAULT_RPM = 20;
export const OPENROUTER_DEFAULT_RPD = 50;
export const OPENROUTER_HEADERS_META = {
    'HTTP-Referer': 'https://aklabx.github.io/MindFlow/',
    'X-Title': 'MindFlow',
} as const;

export type OpenRouterRole = 'system' | 'user' | 'assistant';

export interface OpenRouterMessage {
    role: OpenRouterRole;
    content: string;
}

export type OpenRouterErrorClassification =
    | 'RPD_EXHAUSTED'
    | 'RPM_EXHAUSTED'
    | 'AUTH_ERROR'
    | 'PAYMENT_REQUIRED'
    | 'TIMEOUT'
    | 'SERVER_ERROR';

export interface OpenRouterErrorInfo {
    errorClass: OpenRouterErrorClassification;
    message: string;
    retryAfterSeconds: number;
    isDailyQuota: boolean;
}

export interface OpenRouterRequestOptions {
    apiKey: string;
    model: string;
    messages: OpenRouterMessage[];
    stream?: boolean;
    temperature?: number;
    jsonMode?: boolean;
    jsonSchema?: unknown;
    maxTokens?: number;
    freeOnly?: boolean;
    signal?: AbortSignal;
}

export interface OpenRouterParsedResult {
    text: string;
    inputTokens: number;
    outputTokens: number;
    resolvedModel: string;
}

const DAILY_QUOTA_PATTERNS = [
    'free-models-per-day',
    'per day',
    'per-day',
    'daily',
    'daily limit',
    'quota exceeded for day',
] as const;

const RPD_WORD_REGEX = /(?:^|[^a-z0-9])rpd(?:$|[^a-z0-9])/i;

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const BEARER_TOKEN_REGEX = /(?<![A-Za-z0-9_-])Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;
const SK_API_KEY_REGEX = /\bsk-(?:or-v1-|proj-|live-|test-)?[A-Za-z0-9_-]{12,}\b/g;
const GOOGLE_API_KEY_REGEX = /\bAIza[0-9A-Za-z_-]{16,}\b/g;
const UUID_REGEX = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const INDIAN_PHONE_REGEX = /(?:\(\s*\+91\s*\)|(?<!\w)\+91)[ \t-]?(?:\d[ \t-]?){9}\d\b/g;
const LABELLED_PHONE_REGEX =
    /\b((?:phone|mobile|contact|tel|telephone|whatsapp)(?:\s+(?:no\.?|number|#))?["']?\s*[:=-]\s*["']?)(?:\+\d{1,3}[ \t-]?)?(?:\(\d{2,5}\)[ \t-]?)?\d(?:[ \t-]?\d){6,14}\b/gi;

export function isOpenRouterProvider(provider?: string | null): boolean {
    return typeof provider === 'string' && provider.trim().toLowerCase() === 'openrouter';
}

export function isFreeOpenRouterModel(model: string): boolean {
    if (typeof model !== 'string') return false;
    const normalized = model.trim().toLowerCase();
    if (!normalized) return false;
    if (normalized === OPENROUTER_FREE_ROUTER_MODEL) return true;
    if (!normalized.endsWith(':free')) return false;
    const prefix = normalized.slice(0, -':free'.length).trim();
    return prefix.length > 0;
}

export function assertFreeOpenRouterModel(model: string, freeOnly = true): void {
    if (freeOnly && !isFreeOpenRouterModel(model)) {
        throw new Error(
            `OpenRouter model "${String(model)}" rejected: only zero-cost models ("openrouter/free" or "*:free") are permitted.`,
        );
    }
}

export function redactOpenRouterPii(text: string): string {
    if (typeof text !== 'string' || text.length === 0) return '';
    return text
        .replace(EMAIL_REGEX, '[REDACTED_EMAIL]')
        .replace(BEARER_TOKEN_REGEX, '[REDACTED_TOKEN]')
        .replace(SK_API_KEY_REGEX, '[REDACTED_TOKEN]')
        .replace(GOOGLE_API_KEY_REGEX, '[REDACTED_TOKEN]')
        .replace(UUID_REGEX, '[REDACTED_ID]')
        .replace(INDIAN_PHONE_REGEX, '[REDACTED_PHONE]')
        .replace(LABELLED_PHONE_REGEX, '$1[REDACTED_PHONE]');
}

function hasBinaryPart(part: Record<string, unknown>): boolean {
    return (
        ('inlineData' in part && part.inlineData != null) ||
        ('fileData' in part && part.fileData != null) ||
        ('inline_data' in part && part.inline_data != null) ||
        ('file_data' in part && part.file_data != null)
    );
}

function extractGeminiParts(parts: unknown[]): { text: string; hasBinary: boolean } {
    const textChunks: string[] = [];
    let hasBinary = false;

    for (const rawPart of parts) {
        if (!rawPart || typeof rawPart !== 'object') continue;
        const part = rawPart as Record<string, unknown>;
        if (hasBinaryPart(part)) {
            hasBinary = true;
        }
        if (typeof part.text === 'string') {
            const trimmed = part.text.trim();
            if (trimmed.length > 0) {
                textChunks.push(redactOpenRouterPii(trimmed));
            }
        }
    }

    return {
        text: textChunks.join('\n').trim(),
        hasBinary,
    };
}

export function geminiContentsToOpenRouterMessages(
    contents: unknown[],
    systemInstruction?: unknown,
): { messages: OpenRouterMessage[]; hasUnsupportedBinary: boolean } {
    const messages: OpenRouterMessage[] = [];
    let hasUnsupportedBinary = false;

    if (typeof systemInstruction === 'string') {
        const redacted = redactOpenRouterPii(systemInstruction.trim()).trim();
        if (redacted.length > 0) {
            messages.push({ role: 'system', content: redacted });
        }
    } else if (systemInstruction && typeof systemInstruction === 'object') {
        const sysObj = systemInstruction as Record<string, unknown>;
        if (Array.isArray(sysObj.parts)) {
            const extracted = extractGeminiParts(sysObj.parts);
            if (extracted.hasBinary) {
                hasUnsupportedBinary = true;
            }
            if (extracted.text.length > 0) {
                messages.push({ role: 'system', content: extracted.text });
            }
        }
    }

    if (!Array.isArray(contents)) {
        return { messages, hasUnsupportedBinary };
    }

    for (const rawItem of contents) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = rawItem as Record<string, unknown>;
        const rawRole = typeof item.role === 'string' ? item.role.trim().toLowerCase() : 'user';
        const role: OpenRouterRole =
            rawRole === 'model' || rawRole === 'assistant'
                ? 'assistant'
                : rawRole === 'system'
                  ? 'system'
                  : 'user';

        if (!Array.isArray(item.parts)) continue;
        const extracted = extractGeminiParts(item.parts);
        if (extracted.hasBinary) {
            hasUnsupportedBinary = true;
        }
        if (extracted.text.length > 0) {
            messages.push({ role, content: extracted.text });
        }
    }

    return { messages, hasUnsupportedBinary };
}

export function buildOpenRouterPayload(
    options: Omit<OpenRouterRequestOptions, 'apiKey' | 'signal'>,
): Record<string, unknown> {
    assertFreeOpenRouterModel(options.model, options.freeOnly ?? true);

    const messages: OpenRouterMessage[] = options.messages.map((message) => ({
        role: message.role,
        content: message.content,
    }));

    if (options.jsonSchema !== undefined && options.jsonSchema !== null) {
        const serializedSchema =
            typeof options.jsonSchema === 'string'
                ? options.jsonSchema.trim()
                : JSON.stringify(options.jsonSchema);
        if (serializedSchema) {
            const schemaInstruction = `Return only valid JSON matching this schema (no markdown fences, no extra commentary): ${serializedSchema}`;
            const systemIndex = messages.findIndex((m) => m.role === 'system');
            if (systemIndex !== -1) {
                messages[systemIndex] = {
                    role: 'system',
                    content: messages[systemIndex].content
                        ? `${messages[systemIndex].content}\n\n${schemaInstruction}`
                        : schemaInstruction,
                };
            } else {
                messages.unshift({ role: 'system', content: schemaInstruction });
            }
        }
    }

    const payload: Record<string, unknown> = {
        model: options.model.trim(),
        messages,
        stream: Boolean(options.stream),
    };

    if (typeof options.temperature === 'number' && Number.isFinite(options.temperature)) {
        payload.temperature = options.temperature;
    }

    if (
        typeof options.maxTokens === 'number' &&
        Number.isFinite(options.maxTokens) &&
        options.maxTokens > 0
    ) {
        payload.max_tokens = Math.floor(options.maxTokens);
    }

    if (options.jsonMode === true) {
        payload.response_format = { type: 'json_object' };
    }

    return payload;
}

export async function fetchOpenRouter(options: OpenRouterRequestOptions): Promise<Response> {
    const trimmedKey = options.apiKey?.trim();
    if (!trimmedKey) {
        throw new Error('OpenRouter API key is missing or empty.');
    }

    const payload = buildOpenRouterPayload({
        model: options.model,
        messages: options.messages,
        stream: options.stream,
        temperature: options.temperature,
        jsonMode: options.jsonMode,
        jsonSchema: options.jsonSchema,
        maxTokens: options.maxTokens,
        freeOnly: options.freeOnly,
    });

    return fetch(OPENROUTER_API_URL, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${trimmedKey}`,
            'Content-Type': 'application/json',
            ...OPENROUTER_HEADERS_META,
        },
        body: JSON.stringify(payload),
        signal: options.signal,
    });
}

function stripOuterMarkdownFence(input: string): string {
    if (input.startsWith('```')) {
        const withoutOpen = input.replace(/^```(?:[A-Za-z0-9_-]+)?[ \t]*\r?\n?/, '');
        return withoutOpen.replace(/\r?\n?```[ \t]*$/, '').trim();
    }

    const fencedBlockMatch =
        /(?:^|\r?\n)```(?:json)?[ \t]*\r?\n([\s\S]*?)(?:\r?\n```(?:[ \t]*\r?\n|$)|$)/i.exec(input);
    if (fencedBlockMatch && typeof fencedBlockMatch[1] === 'string') {
        return fencedBlockMatch[1].trim();
    }

    return input;
}

export function extractJsonObjectFromText(raw: string): string {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';

    const candidate = stripOuterMarkdownFence(trimmed);
    const objStart = candidate.indexOf('{');
    const arrStart = candidate.indexOf('[');

    let start = -1;
    if (objStart !== -1 && arrStart !== -1) {
        start = Math.min(objStart, arrStart);
    } else {
        start = objStart !== -1 ? objStart : arrStart;
    }

    if (start === -1) {
        return candidate.trim();
    }

    const stack: string[] = [];
    let inString = false;
    let escaped = false;

    for (let i = start; i < candidate.length; i++) {
        const ch = candidate[i];
        if (inString) {
            if (escaped) {
                escaped = false;
            } else if (ch === '\\') {
                escaped = true;
            } else if (ch === '"') {
                inString = false;
            }
            continue;
        }

        if (ch === '"') {
            inString = true;
        } else if (ch === '{') {
            stack.push('}');
        } else if (ch === '[') {
            stack.push(']');
        } else if (ch === '}' || ch === ']') {
            if (stack[stack.length - 1] !== ch) {
                return candidate.trim();
            }
            stack.pop();
            if (stack.length === 0) {
                return candidate.slice(start, i + 1);
            }
        }
    }

    return candidate.slice(start).trim();
}

export function createOpenRouterToGeminiSseStream(
    upstream: ReadableStream<Uint8Array>,
): ReadableStream<Uint8Array> {
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    const reader = upstream.getReader();
    let buffer = '';
    let cancelled = false;
    let finished = false;

    const releaseReaderSafely = () => {
        try {
            reader.releaseLock();
        } catch {
            // Reader lock may already be released after concurrent cancel/close
        }
    };

    const emitLine = (
        rawLine: string,
        controller: ReadableStreamDefaultController<Uint8Array>,
    ): boolean => {
        const line = rawLine.replace(/\r$/, '').trim();
        if (!line || line.startsWith(':') || !line.startsWith('data:')) {
            return false;
        }
        const dataStr = line.slice(5).trim();
        if (!dataStr) {
            return false;
        }
        if (dataStr === '[DONE]') {
            finished = true;
            return false;
        }

        try {
            const parsed = JSON.parse(dataStr) as {
                choices?: Array<{ delta?: { content?: unknown } }>;
            };
            const delta = parsed?.choices?.[0]?.delta?.content;
            if (typeof delta !== 'string' || delta.length === 0) {
                return false;
            }
            const geminiEvent = {
                candidates: [
                    {
                        content: {
                            parts: [{ text: delta }],
                            role: 'model',
                        },
                    },
                ],
            };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(geminiEvent)}\n\n`));
            return true;
        } catch {
            // Ignore malformed JSON SSE lines without aborting the stream
            return false;
        }
    };

    return new ReadableStream<Uint8Array>({
        async pull(controller) {
            try {
                while (!cancelled && !finished) {
                    const { value, done } = await reader.read();
                    if (cancelled) {
                        releaseReaderSafely();
                        return;
                    }

                    if (done) {
                        buffer += decoder.decode();
                        if (buffer.length > 0) {
                            emitLine(buffer, controller);
                            buffer = '';
                        }
                        finished = true;
                        releaseReaderSafely();
                        if (!cancelled) {
                            controller.close();
                        }
                        return;
                    }

                    buffer += decoder.decode(value, { stream: true });
                    let emitted = false;
                    let newlineIndex = buffer.indexOf('\n');
                    while (newlineIndex !== -1 && !cancelled && !finished) {
                        const line = buffer.slice(0, newlineIndex);
                        buffer = buffer.slice(newlineIndex + 1);
                        if (emitLine(line, controller)) {
                            emitted = true;
                        }
                        newlineIndex = buffer.indexOf('\n');
                    }

                    if (finished) {
                        buffer = '';
                        try {
                            await reader.cancel();
                        } catch {
                            // Ignore upstream cancel errors after [DONE]
                        }
                        releaseReaderSafely();
                        if (!cancelled) {
                            controller.close();
                        }
                        return;
                    }

                    if (emitted) {
                        return;
                    }
                }
            } catch (error) {
                buffer = '';
                releaseReaderSafely();
                if (!cancelled) {
                    controller.error(error);
                }
            }
        },
        async cancel(reason) {
            cancelled = true;
            buffer = '';
            try {
                await reader.cancel(reason);
            } catch {
                // Ignore upstream cancel errors
            } finally {
                releaseReaderSafely();
            }
        },
    });
}

export function secondsUntilNextUtcMidnight(now: Date = new Date()): number {
    const nextUtcMidnightMs = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() + 1,
        0,
        0,
        0,
        0,
    );
    const diffSeconds = Math.ceil((nextUtcMidnightMs - now.getTime()) / 1000);
    return Math.max(60, diffSeconds);
}

function extractOpenRouterErrorMessage(rawBody: string, status: number): string {
    const trimmed = typeof rawBody === 'string' ? rawBody.trim() : '';
    if (!trimmed) {
        return `OpenRouter HTTP ${status}`;
    }
    try {
        const parsed = JSON.parse(trimmed) as {
            error?: { message?: unknown } | string;
            message?: unknown;
        };
        if (parsed && typeof parsed === 'object') {
            if (
                parsed.error &&
                typeof parsed.error === 'object' &&
                typeof parsed.error.message === 'string' &&
                parsed.error.message.trim()
            ) {
                return parsed.error.message.trim();
            }
            if (typeof parsed.error === 'string' && parsed.error.trim()) {
                return parsed.error.trim();
            }
            if (typeof parsed.message === 'string' && parsed.message.trim()) {
                return parsed.message.trim();
            }
        }
    } catch {
        // Non-JSON error body; fall through to raw text
    }
    return trimmed;
}

function parseRetryAfterSeconds(headers: Headers | null | undefined, now: Date): number {
    const rawHeader = headers?.get('retry-after')?.trim();
    if (!rawHeader) return 90;

    const numericSeconds = Number(rawHeader);
    if (Number.isFinite(numericSeconds)) {
        return Math.max(60, Math.min(120, Math.ceil(numericSeconds)));
    }

    const parsedDateMs = Date.parse(rawHeader);
    if (Number.isFinite(parsedDateMs)) {
        const deltaSeconds = Math.ceil((parsedDateMs - now.getTime()) / 1000);
        return Math.max(60, Math.min(120, deltaSeconds));
    }

    return 90;
}

function isDailyQuotaMessage(text: string): boolean {
    const lower = text.toLowerCase();
    return (
        DAILY_QUOTA_PATTERNS.some((pattern) => lower.includes(pattern)) ||
        RPD_WORD_REGEX.test(lower)
    );
}

export function classifyOpenRouterError(
    status: number,
    rawBody: string,
    headers?: Headers | null,
    now: Date = new Date(),
): OpenRouterErrorInfo {
    const message = extractOpenRouterErrorMessage(rawBody, status);

    if (status === 402) {
        return {
            errorClass: 'PAYMENT_REQUIRED',
            message,
            retryAfterSeconds: 3600,
            isDailyQuota: false,
        };
    }

    if (status === 401 || status === 403) {
        return {
            errorClass: 'AUTH_ERROR',
            message,
            retryAfterSeconds: 3600,
            isDailyQuota: false,
        };
    }

    if (status === 504) {
        return {
            errorClass: 'TIMEOUT',
            message,
            retryAfterSeconds: 60,
            isDailyQuota: false,
        };
    }

    if (status === 429) {
        const searchText = `${message} ${typeof rawBody === 'string' ? rawBody : ''}`;
        if (isDailyQuotaMessage(searchText)) {
            return {
                errorClass: 'RPD_EXHAUSTED',
                message,
                retryAfterSeconds: secondsUntilNextUtcMidnight(now),
                isDailyQuota: true,
            };
        }
        return {
            errorClass: 'RPM_EXHAUSTED',
            message,
            retryAfterSeconds: parseRetryAfterSeconds(headers, now),
            isDailyQuota: false,
        };
    }

    return {
        errorClass: 'SERVER_ERROR',
        message,
        retryAfterSeconds: 60,
        isDailyQuota: false,
    };
}

export function parseOpenRouterNonStreamResponse(json: unknown): OpenRouterParsedResult {
    if (!json || typeof json !== 'object') {
        return { text: '', inputTokens: 0, outputTokens: 0, resolvedModel: '' };
    }

    const record = json as {
        model?: unknown;
        choices?: Array<{ message?: { content?: unknown } }>;
        usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
    };

    const rawContent = record.choices?.[0]?.message?.content;
    let text = '';
    if (typeof rawContent === 'string') {
        text = rawContent;
    } else if (Array.isArray(rawContent)) {
        const segments: string[] = [];
        for (const part of rawContent) {
            if (typeof part === 'string') {
                segments.push(part);
            } else if (
                part &&
                typeof part === 'object' &&
                typeof (part as { text?: unknown }).text === 'string'
            ) {
                segments.push((part as { text: string }).text);
            }
        }
        text = segments.join('');
    }

    const rawInput = record.usage?.prompt_tokens;
    const rawOutput = record.usage?.completion_tokens;
    const inputTokens =
        typeof rawInput === 'number' && Number.isFinite(rawInput) && rawInput >= 0 ? rawInput : 0;
    const outputTokens =
        typeof rawOutput === 'number' && Number.isFinite(rawOutput) && rawOutput >= 0
            ? rawOutput
            : 0;
    const resolvedModel = typeof record.model === 'string' ? record.model : '';

    return {
        text,
        inputTokens,
        outputTokens,
        resolvedModel,
    };
}
