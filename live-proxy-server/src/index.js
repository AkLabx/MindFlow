require('dotenv').config();
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const pino = require('pino');
const { createClient } = require('@supabase/supabase-js');

const logger = pino({ level: process.env.LOG_LEVEL || 'info' });

const app = express();

app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
        return res.status(204).end();
    }
    next();
});

app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        provider: 'render',
        version: '1.0.393.23',
        timestamp: new Date().toISOString()
    });
});

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const geminiApiKey = process.env.GEMINI_API_KEY;

if (!supabaseUrl || !supabaseServiceKey || !geminiApiKey) {
    logger.fatal("Missing required environment variables. Ensure SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and GEMINI_API_KEY are set.");
    process.exit(1);
}

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

const MAX_SESSION_MINUTES = 20;
const PROACTIVE_ROLLOVER_MS = 18 * 60 * 1000;
const IDLE_TIMEOUT_MS = 60 * 1000;
const RECONNECT_WINDOW_MS = 30 * 1000;
const HEARTBEAT_INTERVAL_MS = 15 * 1000;
const SETUP_TIMEOUT_MS = 8000;
const MAX_TRANSCRIPT_LENGTH = 20;
const DEFAULT_CONTEXT_COMPRESSION = {
    triggerTokens: '32000',
    slidingWindow: { targetTokens: '16000' }
};
const ALLOWED_CLIENT_CLOSE_REASONS = new Set([
    'user_ended',
    'voice_ended',
    'viva_completed',
    'session_rollover',
    'go_away_rollover',
    'heartbeat_timeout',
    'page_exit'
]);

const DEFAULT_MODEL_CHAIN = [
    'gemini-4-live',
    'gemini-3.8-live',
    'gemini-2.5-flash-native-audio-preview-12-2025'
];
const ALLOWED_PREFERRED_MODELS = new Set(DEFAULT_MODEL_CHAIN);
const ALLOWED_VOICES = new Set(['Aoede', 'Puck', 'Charon', 'Kore', 'Fenrir']);
const ALLOWED_THINKING_MODES = new Set(['off', 'low', 'high']);
const DEFAULT_SYSTEM_INSTRUCTION = "You are Mindy (she/her), a knowledgeable Indian competitive-exam mentor built by Aalok (your creator and owner). Give fact-rich spoken Hinglish answers with zero raw markdown.";
const SEARCH_TOOL_DECLARATION = {
    name: 'search_latest_news_and_facts',
    description: 'Fetch live current affairs, today India headlines, schemes, exams, and latest facts.',
    behavior: 'NON_BLOCKING',
    parameters: {
        type: 'OBJECT',
        properties: { query: { type: 'STRING', description: 'Search query' } },
        required: ['query']
    }
};
const END_CALL_TOOL_DECLARATION = {
    name: 'end_live_call',
    description: 'Gracefully end the current live voice call ONLY when the user explicitly asks to hang up, disconnect, leave, or says goodbye in English, Hindi, or Hinglish.',
    parameters: {
        type: 'OBJECT',
        properties: {
            reason: { type: 'STRING', description: 'Short phrase the user said to end the call' }
        },
        required: ['reason']
    }
};
const VIVA_TOOL_DECLARATION = {
    name: 'advance_viva_question',
    description: 'Verify the student answer for the current live quiz question against ground truth and receive verified_verdict + next question payload (or clarify, repeat, jump, or end). Call FIRST before speaking full feedback.',
    parameters: {
        type: 'OBJECT',
        properties: {
            question_number: { type: 'INTEGER', description: '1-based current question number' },
            student_choice_letter: { type: 'STRING', description: 'Option letter A-F chosen by student, or NONE' },
            student_answer_summary: { type: 'STRING', description: 'Short verbatim summary (<=120 chars) of what student said' },
            verdict: { type: 'STRING', description: 'Strict verdict: correct, wrong, skipped, unclear, or repeat' },
            action: { type: 'STRING', description: 'Navigation: next, repeat, jump, end, or clarify' },
            target_question_number: { type: 'INTEGER', description: '1-based question number when action is jump' }
        },
        required: ['verdict', 'action']
    }
};

function isCompressionRejectionError(err) {
    const msg = String(err && err.message ? err.message : err || '').toLowerCase();
    return (
        msg.includes('contextwindowcompression') ||
        msg.includes('context_window_compression') ||
        msg.includes('slidingwindow') ||
        msg.includes('unknown name') ||
        msg.includes('invalid_argument') ||
        msg.includes('(1007') ||
        msg.includes('(1008')
    );
}

function resolveEffectiveModelChain(chain, preferredModel) {
    const base = Array.isArray(chain) && chain.length > 0 ? [...chain] : [...DEFAULT_MODEL_CHAIN];
    if (typeof preferredModel !== 'string') return base;
    const clean = preferredModel.replace(/^models\//, '').trim();
    if (!clean || clean === 'auto' || !ALLOWED_PREFERRED_MODELS.has(clean)) return base;
    return [clean, ...base.filter((m) => m !== clean)];
}

const sessionRegistry = new Map();

function decodeWsMessage(data) {
    if (typeof data === 'string') return data;
    if (Buffer.isBuffer(data)) return data.toString('utf8');
    if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
    if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
    return String(data);
}

async function getLiveTalkConfig() {
    try {
        const { data, error } = await supabaseAdmin
            .from('ai_feature_config')
            .select('is_enabled, model_chain')
            .eq('feature_name', 'live_talk')
            .maybeSingle();

        if (error) {
            logger.warn({ err: error }, "Failed to fetch ai_feature_config for live_talk, using fallback model_chain");
            return { isEnabled: true, modelChain: DEFAULT_MODEL_CHAIN };
        }

        if (!data) {
            return { isEnabled: true, modelChain: DEFAULT_MODEL_CHAIN };
        }

        if (data.is_enabled === false) {
            return { isEnabled: false, modelChain: [] };
        }

        const chain = Array.isArray(data.model_chain)
            ? data.model_chain.filter((m) => typeof m === 'string' && m.trim().length > 0)
            : [];

        return {
            isEnabled: true,
            modelChain: chain.length > 0 ? chain : DEFAULT_MODEL_CHAIN
        };
    } catch (e) {
        logger.warn({ err: e }, "Exception fetching ai_feature_config for live_talk, using fallback model_chain");
        return { isEnabled: true, modelChain: DEFAULT_MODEL_CHAIN };
    }
}

class LiveSession {
    constructor(userId, initialWs, clientSetup = {}) {
        this.userId = userId;
        this.clientSocket = initialWs;
        this.clientSetup = clientSetup && typeof clientSetup === 'object' ? clientSetup : {};
        this.geminiSocket = null;
        this.createdAt = Date.now();
        this.startTime = this.createdAt;
        this.connectStartedAt = null;
        this.setupCompletedAt = null;
        this.activeModel = null;
        this.lastActivity = Date.now();
        this.transcript = [];
        this.connectionState = 'connecting';

        this.remainingMinutes = 0;
        this.remainingSeconds = MAX_SESSION_MINUTES * 60;
        this.usageDateIst = null;
        this.resetAt = null;
        this.tier = 'free';
        this.isStaffTier = false;
        this.dailyLimitSeconds = null;
        this.usedSeconds = null;
        this.usedMinutes = 0;
        this.inputTokens = 0;
        this.outputTokens = 0;
        this.audioInputBytes = 0;
        this.audioOutputBytes = 0;
        this.reconnectCount = Math.min(50, Math.max(0, Math.floor(Number(this.clientSetup?.reconnectCount) || 0)));
        this.pendingClientCloseReason = null;
        this.resumedFromHandle = false;

        this.idleTimeoutTimer = null;
        this.reconnectTimer = null;
        this.quotaWarningTimer = null;
        this.rolloverWarningTimer = null;
        this.quotaHardStopTimer = null;
        this.pingTimer = null;
        this.isAlive = true;

        this.initHeartbeat();
        this.resetIdleTimeout();
    }

    async initGeminiConnection(modelChainOverride) {
        this.connectStartedAt = Date.now();
        this.setupCompletedAt = null;
        this.activeModel = null;

        let candidateModels = Array.isArray(modelChainOverride) && modelChainOverride.length > 0
            ? modelChainOverride
            : null;

        if (!candidateModels) {
            const config = await getLiveTalkConfig();
            if (!config.isEnabled) {
                const err = new Error('live_talk_disabled');
                err.code = 'FEATURE_DISABLED';
                throw err;
            }
            candidateModels = resolveEffectiveModelChain(config.modelChain, this.clientSetup?.preferredModel);
        }

        let lastError = null;
        const hasInitialHandle = Boolean(
            typeof this.clientSetup?.resumptionHandle === 'string' && this.clientSetup.resumptionHandle.trim()
        );
        for (const model of candidateModels) {
            if (this.connectionState === 'closed' || this.connectionState === 'disconnected') {
                throw new Error('session_aborted');
            }
            let disableCompression = false;
            try {
                return await this.connectToGeminiModel(model, { disableCompression });
            } catch (err) {
                lastError = err;
                if (isCompressionRejectionError(err)) {
                    disableCompression = true;
                    try {
                        return await this.connectToGeminiModel(model, { disableCompression: true });
                    } catch (compErr) {
                        lastError = compErr;
                    }
                }
                if (hasInitialHandle) {
                    try {
                        return await this.connectToGeminiModel(model, { disableCompression, stripHandle: true });
                    } catch (handleErr) {
                        lastError = handleErr;
                    }
                }
                logger.warn({ userId: this.userId, model, err: lastError.message }, "Gemini model candidate failed, trying next");
            }
        }

        throw lastError || new Error('All Gemini model candidates failed');
    }

    connectToGeminiModel(model, opts = {}) {
        const disableCompression = Boolean(opts.disableCompression);
        const stripHandle = Boolean(opts.stripHandle);
        const host = "generativelanguage.googleapis.com";
        const url = `wss://${host}/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${geminiApiKey}`;

        return new Promise((resolve, reject) => {
            const headers = {
                "Origin": "https://aklabx.github.io",
                "Referer": "https://aklabx.github.io/MindFlow/",
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            };

            logger.info({
                origin: headers.Origin,
                referer: headers.Referer,
                model,
                host
            }, "Opening Gemini websocket");

            const socket = new WebSocket(url, { headers });
            this.geminiSocket = socket;

            let settled = false;
            let setupCompleteReceived = false;

            const setupTimeout = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    logger.warn({ userId: this.userId, model }, "Gemini setupComplete timeout (8000ms)");
                    if (this.geminiSocket === socket) {
                        this.geminiSocket = null;
                    }
                    try {
                        socket.terminate();
                    } catch {}
                    reject(new Error(`Gemini setupComplete timeout for ${model}`));
                }
            }, SETUP_TIMEOUT_MS);

            const clearSetupTimeout = () => {
                clearTimeout(setupTimeout);
            };

            socket.on('open', () => {
                if (settled) {
                    try { socket.close(); } catch {}
                    return;
                }
                logger.info({ userId: this.userId, model }, "Gemini WebSocket opened, sending BidiGenerateContentSetup");

                const requestedVoice = this.clientSetup?.voiceName;
                const voiceName = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : 'Aoede';
                const rawThink = typeof this.clientSetup?.thinkingMode === 'string' ? this.clientSetup.thinkingMode.toLowerCase() : 'off';
                const thinkingMode = ALLOWED_THINKING_MODES.has(rawThink) ? rawThink : 'off';
                const enableSearch = this.clientSetup?.enableSearch !== false;
                const enableVivaTool = Boolean(this.clientSetup?.enableVivaTool);
                const enableEndCallTool = Boolean(this.clientSetup?.enableEndCallTool);

                let systemInstruction = {
                    parts: [{ text: DEFAULT_SYSTEM_INSTRUCTION }]
                };
                if (typeof this.clientSetup?.systemInstruction === 'string' && this.clientSetup.systemInstruction.trim()) {
                    systemInstruction = {
                        parts: [{ text: this.clientSetup.systemInstruction.trim().slice(0, 6000) }]
                    };
                } else if (
                    this.clientSetup?.systemInstruction &&
                    Array.isArray(this.clientSetup.systemInstruction.parts) &&
                    this.clientSetup.systemInstruction.parts.length > 0
                ) {
                    systemInstruction = this.clientSetup.systemInstruction;
                }

                const resumptionHandle =
                    !stripHandle &&
                    typeof this.clientSetup?.resumptionHandle === 'string' &&
                    this.clientSetup.resumptionHandle.trim()
                        ? this.clientSetup.resumptionHandle.trim()
                        : null;
                this.resumedFromHandle = Boolean(resumptionHandle);

                const generationConfig = {
                    responseModalities: ["AUDIO"],
                    speechConfig: {
                        voiceConfig: {
                            prebuiltVoiceConfig: { voiceName }
                        }
                    }
                };
                let tools;
                const decls = [];
                if (enableSearch) decls.push(SEARCH_TOOL_DECLARATION);
                if (enableVivaTool) decls.push(VIVA_TOOL_DECLARATION);
                if (enableEndCallTool) decls.push(END_CALL_TOOL_DECLARATION);

                if (model.startsWith('gemini-4-live')) {
                    if (thinkingMode === 'low' || thinkingMode === 'high') {
                        generationConfig.thinkingConfig = { thinkingLevel: thinkingMode.toUpperCase() };
                    } else if (decls.length > 0) {
                        tools = [{ functionDeclarations: decls }];
                    }
                } else if (model.startsWith('gemini-2.5-flash-native-audio')) {
                    generationConfig.thinkingConfig = { thinkingBudget: thinkingMode === 'high' ? 2048 : thinkingMode === 'low' ? 512 : 0 };
                    const nativeTools = [];
                    if (enableSearch) nativeTools.push({ googleSearch: {} });
                    const g25Decls = [];
                    if (enableVivaTool) g25Decls.push(VIVA_TOOL_DECLARATION);
                    if (enableEndCallTool) g25Decls.push(END_CALL_TOOL_DECLARATION);
                    if (g25Decls.length > 0) nativeTools.push({ functionDeclarations: g25Decls });
                    if (nativeTools.length > 0) tools = nativeTools;
                } else if (decls.length > 0) {
                    tools = [{ functionDeclarations: decls }];
                }

                const setupMessage = {
                    setup: {
                        model: `models/${model}`,
                        generationConfig,
                        systemInstruction,
                        inputAudioTranscription: {},
                        outputAudioTranscription: {},
                        sessionResumption: resumptionHandle ? { handle: resumptionHandle } : {},
                        ...(!disableCompression
                            ? {
                                  contextWindowCompression: {
                                      triggerTokens: DEFAULT_CONTEXT_COMPRESSION.triggerTokens,
                                      slidingWindow: { targetTokens: DEFAULT_CONTEXT_COMPRESSION.slidingWindow.targetTokens }
                                  }
                              }
                            : {}),
                        ...(tools ? { tools } : {})
                    }
                };
                socket.send(JSON.stringify(setupMessage));
            });

            socket.on('message', (data) => {
                this.recordActivity();
                try {
                    const msgStr = decodeWsMessage(data);
                    // logger.info({ geminiMessage: msgStr.slice(0, 500) }, "Gemini response");
                    const msg = JSON.parse(msgStr);

                    if (!setupCompleteReceived && msg.setupComplete !== undefined) {
                        setupCompleteReceived = true;
                        clearSetupTimeout();
                        this.setupCompletedAt = Date.now();
                        this.activeModel = model;
                        this.connectionState = 'active';
                        const latencyMs = Math.max(0, Math.round(this.setupCompletedAt - this.connectStartedAt));
                        logger.info({ userId: this.userId, model, latencyMs }, "Gemini setupComplete received");
                        if (!settled) {
                            settled = true;
                            resolve({ model, latencyMs });
                        }
                        return;
                    }

                    if (Array.isArray(msg.toolCall?.functionCalls) && msg.toolCall.functionCalls.length > 0) {
                        const clientCalls = msg.toolCall.functionCalls.filter(
                            (fc) => fc && (fc.name === VIVA_TOOL_DECLARATION.name || fc.name === END_CALL_TOOL_DECLARATION.name)
                        );
                        if (clientCalls.length > 0 && this.clientSocket && this.clientSocket.readyState === WebSocket.OPEN) {
                            for (const fc of clientCalls) {
                                this.clientSocket.send(JSON.stringify({
                                    type: 'client_tool_call',
                                    id: String(fc.id || ''),
                                    name: fc.name,
                                    args: fc.args && typeof fc.args === 'object' ? fc.args : {}
                                }));
                            }
                            return;
                        }
                    }

                    if (msg.serverContent?.modelTurn?.parts) {
                        for (const part of msg.serverContent.modelTurn.parts) {
                            if (part.inlineData && part.inlineData.data) {
                                this.audioOutputBytes += part.inlineData.data.length;
                            }
                            if (part.text) {
                                this.appendTranscript('model', part.text);
                            }
                        }
                    }
                    if (this.clientSocket && this.clientSocket.readyState === WebSocket.OPEN) {
                        this.clientSocket.send(msgStr);
                    }
                } catch (e) {
                    logger.error({ err: e }, "Error parsing Gemini response");
                }
            });

            socket.on('close', (code, reason) => {
                const detail = decodeWsMessage(reason) || '';
                clearSetupTimeout();
                logger.warn({ userId: this.userId, model, code, reason: detail }, "Gemini WebSocket closed");

                if (!setupCompleteReceived) {
                    if (this.geminiSocket === socket) {
                        this.geminiSocket = null;
                    }
                    if (!settled) {
                        settled = true;
                        reject(new Error(`Gemini closed before setupComplete (${code}): ${detail || 'no reason'}`));
                    }
                    return;
                }

                if (this.geminiSocket !== socket || this.connectionState === 'closed' || this.connectionState === 'disconnected') {
                    return;
                }

                this.geminiSocket = null;
                if (this.clientSocket && this.clientSocket.readyState === WebSocket.OPEN) {
                    this.clientSocket.send(JSON.stringify({
                        type: 'system',
                        status: 'closed',
                        reason: 'gemini_closed',
                        code,
                        detail
                    }));
                }
                this.close('gemini_closed', { skipClientNotice: true });
            });

            socket.on('error', (err) => {
                clearSetupTimeout();
                logger.error({ err, userId: this.userId, model }, "Gemini WebSocket error");
                if (!setupCompleteReceived) {
                    if (this.geminiSocket === socket) {
                        this.geminiSocket = null;
                    }
                    if (!settled) {
                        settled = true;
                        reject(err);
                    }
                }
            });
        });
    }

    recordActivity() {
        this.lastActivity = Date.now();
        this.resetIdleTimeout();
    }

    appendTranscript(role, text) {
        if (!text) return;
        this.transcript.push({ role, text });
        if (this.transcript.length > MAX_TRANSCRIPT_LENGTH) {
            this.transcript.shift();
        }
    }

    resetIdleTimeout() {
        if (this.idleTimeoutTimer) clearTimeout(this.idleTimeoutTimer);
        this.idleTimeoutTimer = setTimeout(() => {
            logger.info({ userId: this.userId }, "Session idle timeout reached.");
            this.close('idle_timeout');
        }, IDLE_TIMEOUT_MS);
    }

    initHeartbeat() {
        this.pingTimer = setInterval(() => {
            if (!this.isAlive) {
                logger.info({ userId: this.userId }, "Heartbeat failed.");
                this.handleDisconnect('ping_timeout');
                return;
            }
            this.isAlive = false;
            if (this.clientSocket && this.clientSocket.readyState === WebSocket.OPEN) {
                this.clientSocket.send(JSON.stringify({ type: 'ping' }));
            }
        }, HEARTBEAT_INTERVAL_MS);
    }

    handleClientPong() {
        this.isAlive = true;
    }

    handleClientMessage(data) {
        this.recordActivity();
        try {
            const msgStr = decodeWsMessage(data);
            const msg = JSON.parse(msgStr);

            if (msg.type === 'ping') {
                this.handleClientPong();
                if (this.clientSocket && this.clientSocket.readyState === WebSocket.OPEN) {
                    this.clientSocket.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
                }
                return;
            }

            if (msg.type === 'pong') {
                this.handleClientPong();
                return;
            }

            if (msg.type === 'auth') {
                return;
            }

            if (msg.type === 'close_intent') {
                if (typeof msg.reason === 'string' && ALLOWED_CLIENT_CLOSE_REASONS.has(msg.reason)) {
                    this.pendingClientCloseReason = msg.reason;
                }
                return;
            }

            if (msg.realtimeInput?.audio?.data) {
                this.audioInputBytes += msg.realtimeInput.audio.data.length;
            }
            if (msg.clientContent?.turns) {
                for (const turn of msg.clientContent.turns) {
                    for (const part of turn.parts) {
                        if (part.text) this.appendTranscript('user', part.text);
                    }
                }
            }

            if (this.geminiSocket && this.geminiSocket.readyState === WebSocket.OPEN) {
                if (msg.realtimeInput?.audio) {
                    logger.info({
                        payloadType: "audio",
                        mimeType: msg.realtimeInput.audio.mimeType,
                        size: msg.realtimeInput.audio.data.length
                    }, "Forwarding audio chunk");
                }
                this.geminiSocket.send(msgStr);
            }
        } catch (e) {
            logger.error({ err: e }, "Error handling client message");
        }
    }

    handleDisconnect(reason) {
        if (this.connectionState === 'closed' || this.connectionState === 'disconnected') return;

        logger.info({ userId: this.userId, reason }, "Client disconnected, starting reconnect window.");
        this.connectionState = 'disconnected';

        if (this.geminiSocket) {
            const sock = this.geminiSocket;
            this.geminiSocket = null;
            if (sock.readyState === WebSocket.OPEN || sock.readyState === WebSocket.CONNECTING) {
                sock.close();
            }
        }

        if (this.pingTimer) clearInterval(this.pingTimer);

        this.reconnectTimer = setTimeout(() => {
            logger.info({ userId: this.userId }, "Reconnect window expired.");
            this.close(reason);
        }, RECONNECT_WINDOW_MS);
    }

    async reattach(newWs, setup) {
        logger.info({ userId: this.userId }, "Client reattached.");
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectCount++;

        this.clientSocket = newWs;
        if (setup && typeof setup === 'object') {
            this.clientSetup = setup;
        }
        this.connectionState = 'connecting';
        this.isAlive = true;
        this.initHeartbeat();
        this.resetIdleTimeout();

        try {
            const { model: activeModel, latencyMs } = await this.initGeminiConnection();
            if (this.clientSocket && this.clientSocket.readyState === WebSocket.OPEN) {
                this.clientSocket.send(JSON.stringify({
                    type: 'system',
                    status: 'reconnected',
                    model: activeModel,
                    backend: 'render',
                    latencyMs
                }));
            }
        } catch (e) {
            logger.error({ err: e }, "Failed to re-init Gemini on reattach");
            if (e.code === 'FEATURE_DISABLED') {
                this.close('live_talk_disabled');
            } else {
                this.close('gemini_reinit_failed');
            }
        }
    }

    cleanupTimers() {
        if (this.pingTimer) {
            clearInterval(this.pingTimer);
            this.pingTimer = null;
        }
        if (this.idleTimeoutTimer) {
            clearTimeout(this.idleTimeoutTimer);
            this.idleTimeoutTimer = null;
        }
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this.quotaWarningTimer) {
            clearTimeout(this.quotaWarningTimer);
            this.quotaWarningTimer = null;
        }
        if (this.rolloverWarningTimer) {
            clearTimeout(this.rolloverWarningTimer);
            this.rolloverWarningTimer = null;
        }
        if (this.quotaHardStopTimer) {
            clearTimeout(this.quotaHardStopTimer);
            this.quotaHardStopTimer = null;
        }
    }

    startQuotaTimers() {
        if (this.quotaWarningTimer) clearTimeout(this.quotaWarningTimer);
        if (this.rolloverWarningTimer) clearTimeout(this.rolloverWarningTimer);
        if (this.quotaHardStopTimer) clearTimeout(this.quotaHardStopTimer);
        const capMs = Math.min(MAX_SESSION_MINUTES * 60 * 1000, Math.max(1000, (this.remainingSeconds || MAX_SESSION_MINUTES * 60) * 1000));
        const cappedByQuota = (this.remainingSeconds || MAX_SESSION_MINUTES * 60) * 1000 < MAX_SESSION_MINUTES * 60 * 1000;
        if (cappedByQuota && capMs > 65000) {
            this.quotaWarningTimer = setTimeout(() => {
                if (this.clientSocket && this.clientSocket.readyState === WebSocket.OPEN && this.connectionState !== 'closed') {
                    this.clientSocket.send(JSON.stringify({
                        type: 'system',
                        status: 'quota_warning',
                        remaining_seconds: 60,
                        reset_at: this.resetAt
                    }));
                }
            }, capMs - 60000);
        } else if (!cappedByQuota && capMs > PROACTIVE_ROLLOVER_MS) {
            this.rolloverWarningTimer = setTimeout(() => {
                if (this.clientSocket && this.clientSocket.readyState === WebSocket.OPEN && this.connectionState !== 'closed') {
                    this.clientSocket.send(JSON.stringify({
                        type: 'system',
                        status: 'rollover_soon',
                        seconds_remaining: Math.max(30, Math.round((capMs - PROACTIVE_ROLLOVER_MS) / 1000)),
                        reason: 'hop_rollover'
                    }));
                }
            }, PROACTIVE_ROLLOVER_MS);
        }
        this.quotaHardStopTimer = setTimeout(() => {
            this.close(cappedByQuota ? 'quota_exceeded' : 'max_session_duration');
        }, capMs);
    }

    async close(reason, options = {}) {
        if (this.connectionState === 'closed') return;
        this.connectionState = 'closed';
        const effectiveReason =
            reason === 'client_closed' && this.pendingClientCloseReason
                ? this.pendingClientCloseReason
                : reason;

        logger.info({ userId: this.userId, reason: effectiveReason }, "Closing session");

        this.cleanupTimers();

        if (this.clientSocket && this.clientSocket.readyState === WebSocket.OPEN) {
            if (!options.skipClientNotice) {
                this.clientSocket.send(JSON.stringify({ type: 'system', status: 'closed', reason }));
            }
            this.clientSocket.close();
        }
        if (this.geminiSocket) {
            const sock = this.geminiSocket;
            this.geminiSocket = null;
            if (sock.readyState === WebSocket.OPEN || sock.readyState === WebSocket.CONNECTING) {
                sock.close();
            }
        }

        sessionRegistry.delete(this.userId);

        const durationMs = Math.max(0, Date.now() - this.createdAt);
        const upstreamZeroAudioDrop =
            this.audioOutputBytes === 0 &&
            (reason === 'gemini_error' || reason === 'gemini_closed' || reason === 'gemini_handshake_failed');
        const secondsUsed =
            durationMs < 5000 || upstreamZeroAudioDrop || !this.activeModel
                ? 0
                : Math.min(MAX_SESSION_MINUTES * 60, Math.max(1, Math.round(durationMs / 1000)));
        const minutesUsed = secondsUsed > 0 ? Math.max(1, Math.ceil(secondsUsed / 60)) : 0;
        const inTokens = Math.max(0, Math.ceil(this.audioInputBytes / 1280));
        const outTokens = Math.max(0, Math.ceil(this.audioOutputBytes / 1920));
        const latencyMs = Math.max(
            0,
            Math.round((this.setupCompletedAt || Date.now()) - (this.connectStartedAt || this.startTime))
        );

        try {
            if (secondsUsed > 0) {
                const { error: rpcErr } = await supabaseAdmin.rpc('flush_live_audio_usage', {
                    p_user_id: this.userId,
                    p_minutes_used: minutesUsed,
                    p_seconds_used: secondsUsed,
                    p_input_tokens: inTokens,
                    p_output_tokens: outTokens,
                    ...(this.usageDateIst ? { p_usage_date: this.usageDateIst } : {})
                });
                if (rpcErr) {
                    logger.error({ err: rpcErr, userId: this.userId }, "Failed to flush live audio usage RPC");
                }
            }

            const { error: logErr } = await supabaseAdmin.from('ai_request_logs').insert({
                user_id: this.userId,
                feature: 'live_talk',
                provider: this.activeModel ? 'google' : 'mindflow_quota',
                model: this.activeModel || 'none',
                latency_ms: latencyMs,
                session_duration_ms: durationMs,
                audio_input_bytes: this.audioInputBytes,
                audio_output_bytes: this.audioOutputBytes,
                input_tokens: inTokens,
                output_tokens: outTokens,
                disconnect_reason: effectiveReason,
                error_type: this.activeModel ? null : String(effectiveReason || 'error'),
                reconnect_count: this.reconnectCount,
                session_success: Boolean(this.setupCompletedAt),
                request_type: 'live_audio',
                response_status: this.activeModel ? 'closed' : 'error'
            });
            if (logErr) {
                logger.error({ err: logErr, userId: this.userId }, "Failed to insert ai_request_logs on close");
            }
        } catch (e) {
            logger.error({ err: e, userId: this.userId }, "Failed to flush telemetry on close");
        }
    }
}

wss.on('connection', (ws, req) => {
    logger.info("New WebSocket connection established, waiting for auth...");

    let isHandshakeComplete = false;
    let userId = null;

    const authTimeout = setTimeout(() => {
        if (!isHandshakeComplete) {
            ws.close(1008, "Auth timeout");
        }
    }, 5000);

    ws.on('message', async (data) => {
        if (!isHandshakeComplete) {
            try {
                const msg = JSON.parse(decodeWsMessage(data));
                if (msg.type !== 'auth' || !msg.token) {
                    throw new Error("Invalid auth payload");
                }

                const { data: authData, error: authErr } = await supabaseAdmin.auth.getUser(msg.token);
                if (authErr || !authData.user) {
                    throw new Error("Invalid JWT");
                }

                userId = authData.user.id;
                clearTimeout(authTimeout);

                const liveTalkConfig = await getLiveTalkConfig();
                if (!liveTalkConfig.isEnabled) {
                    isHandshakeComplete = true;
                    ws.send(JSON.stringify({ type: 'error', error: 'live_talk_disabled' }));
                    ws.close(1008, "Feature disabled");
                    return;
                }

                const { data: quotaData, error: quotaErr } = await supabaseAdmin.rpc('check_live_audio_quota', { p_user_id: userId });
                if (quotaErr) {
                    const errStr = String(quotaErr.message || '');
                    const isKill = errStr.includes('kill_switch_active');
                    const isWeekly = errStr.includes('weekly_quota_exceeded');
                    const code = isKill ? 'feature_disabled' : isWeekly ? 'weekly_quota_exceeded' : 'quota_exceeded';
                    const message = isKill
                        ? 'Live AI Talk is currently disabled by administrator.'
                        : isWeekly
                          ? 'Weekly voice chat limit reached.'
                          : 'Daily voice chat limit reached.';
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({ type: 'error', code, error: message, remaining_seconds: 0 }));
                        ws.close(4003, message);
                    }
                    return;
                }

                isHandshakeComplete = true;

                const existingSession = sessionRegistry.get(userId);

                if (existingSession) {
                    if (existingSession.connectionState === 'disconnected') {
                        await existingSession.reattach(ws, msg.setup);
                    } else {
                        ws.send(JSON.stringify({ type: 'error', error: 'live_session_already_active' }));
                        ws.close(1008, "Concurrent session rejected");
                    }
                    return;
                }

                const session = new LiveSession(userId, ws, msg.setup);
                session.remainingSeconds = typeof quotaData?.remaining_seconds === 'number'
                    ? quotaData.remaining_seconds
                    : (quotaData?.remaining_minutes ?? 0) * 60;
                session.remainingMinutes = Math.ceil(session.remainingSeconds / 60);
                session.usageDateIst = quotaData?.usage_date_ist || null;
                session.resetAt = quotaData?.reset_at || null;
                session.dailyLimitSeconds = quotaData?.daily_limit_seconds ?? null;
                session.usedSeconds = quotaData?.used_seconds ?? null;
                session.tier = quotaData?.tier || 'free';
                session.isStaffTier = Boolean(quotaData?.is_staff_tier);

                try {
                    const { model: activeModel, latencyMs } = await session.initGeminiConnection(liveTalkConfig.modelChain);
                    session.startQuotaTimers();
                    sessionRegistry.set(userId, session);
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({
                            type: 'system',
                            status: 'connected',
                            model: activeModel,
                            backend: 'render',
                            latencyMs,
                            resumed: Boolean(session.resumedFromHandle),
                            remaining_minutes: session.remainingMinutes,
                            remaining_seconds: session.remainingSeconds,
                            daily_limit_seconds: session.dailyLimitSeconds,
                            used_seconds: session.usedSeconds,
                            reset_at: session.resetAt,
                            tier: session.tier,
                            is_staff_tier: session.isStaffTier
                        }));
                    }
                } catch (e) {
                    session.cleanupTimers();
                    session.connectionState = 'closed';
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({
                            type: 'error',
                            error: e.code === 'FEATURE_DISABLED' ? 'live_talk_disabled' : 'gemini_connection_failed'
                        }));
                        ws.close(e.code === 'FEATURE_DISABLED' ? 1008 : 1011, e.code === 'FEATURE_DISABLED' ? "Feature disabled" : "Gemini failed");
                    }
                }

            } catch (err) {
                logger.warn({ err: err.message }, "Auth failed");
                if (ws.readyState === WebSocket.OPEN) {
                    ws.send(JSON.stringify({ type: 'error', error: err.message }));
                    ws.close(1008, "Auth failed");
                }
            }
            return;
        }

        const session = sessionRegistry.get(userId);
        if (session) {
            session.handleClientMessage(data);
        }
    });

    ws.on('close', () => {
        clearTimeout(authTimeout);
        if (isHandshakeComplete && userId) {
            const session = sessionRegistry.get(userId);
            if (session && session.clientSocket === ws && session.connectionState !== 'closed') {
                session.handleDisconnect('client_closed');
            }
        }
    });
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
    logger.info(`Live Proxy Server listening on port ${PORT}`);
});
