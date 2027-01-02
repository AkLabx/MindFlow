import { supabase } from '../../../lib/supabase';
import { RUNTIME_CONFIG } from '../../../lib/runtimeConfig';
import { resolveLiveProxyUrl, useAppConfigStore } from '../../../stores/useAppConfigStore';

export type MindyThinkingMode = 'off' | 'low' | 'high';

export type MindyPreferredModel =
    | 'auto'
    | 'gemini-4-live'
    | 'gemini-3.8-live'
    | 'gemini-2.5-flash-native-audio-preview-12-2025';

export interface LiveToolStatus {
    name: string;
    status: 'searching' | 'done';
    query?: string;
}

export interface LiveClientToolCall {
    id: string;
    name: string;
    args: Record<string, any>;
    /** Optional snapshot of in-flight inputTranscription text captured when the tool call arrived. */
    rawUserTranscript?: string;
}

export type LiveConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface LiveConnectionSetup {
    voiceName?: string;
    systemInstruction?: string;
    resumptionHandle?: string;
    thinkingMode?: MindyThinkingMode;
    enableSearch?: boolean;
    preferredModel?: MindyPreferredModel;
    enableVivaTool?: boolean;
    enableEndCallTool?: boolean;
    reconnectCount?: number;
}

export interface LiveConnectedMeta {
    model?: string;
    backend?: string;
    latencyMs?: number;
    resumed?: boolean;
    remainingSeconds?: number;
    remainingMinutes?: number;
    dailyLimitSeconds?: number;
    usedSeconds?: number;
    resetAt?: string;
    tier?: string;
    isStaffTier?: boolean;
}

export interface LiveRolloverNotice {
    source: 'worker_rollover' | 'gemini_go_away';
    secondsRemaining: number;
    reason?: string;
}

export interface LiveErrorMeta {
    code?: string;
    resetAt?: string;
    remainingSeconds?: number;
}

export interface LiveConnectionConfig {
    proxyUrl?: string;
    setup?: LiveConnectionSetup;
    onMessage: (msg: any) => void;
    onStatusChange: (status: LiveConnectionStatus, reason?: string) => void;
    onError: (err: string, meta?: LiveErrorMeta) => void;
    onConnectedMeta?: (meta: LiveConnectedMeta) => void;
    onQuotaWarning?: (payload: { remainingSeconds: number; resetAt?: string }) => void;
    onRolloverNotice?: (payload: LiveRolloverNotice) => void;
    onToolStatus?: (status: LiveToolStatus) => void;
    onClientToolCall?: (call: LiveClientToolCall) => void;
    /** When true, recoverable mid-session upstream closes auto-resume using sessionResumption handle. */
    autoResumeOnUpstreamClose?: boolean;
    maxRetries?: number;
    heartbeatIntervalMs?: number;
    pongTimeoutMs?: number;
}

const RETRY_BACKOFF_MS = [800, 1600, 3000, 5000] as const;

const FATAL_CLOSE_REASONS = new Set([
    'quota_exceeded',
    'weekly_quota_exceeded',
    'feature_disabled',
    'gemini_handshake_failed',
    'auth_timeout',
]);

const RECOVERABLE_CLOSE_REASONS = new Set([
    'gemini_closed',
    'gemini_error',
    'max_session_duration',
]);

function parseDurationSeconds(raw: unknown, fallbackSec: number): number {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw;
    if (typeof raw === 'string') {
        const match = raw.trim().match(/^(\d+(?:\.\d+)?)s?$/i);
        if (match) {
            const parsed = Number(match[1]);
            if (Number.isFinite(parsed) && parsed > 0) return parsed;
        }
    }
    return fallbackSec;
}

export class LiveConnection {
    private ws: WebSocket | null = null;
    private config: LiveConnectionConfig;
    private pingTimer: number | null = null;

    private retryCount = 0;
    private reconnectCount = 0;
    private maxRetries: number;
    private heartbeatIntervalMs: number;
    private pongTimeoutMs: number;
    private lastServerActivityAt = 0;
    private retryTimer: number | null = null;
    private intentionalClose = false;
    private hasConnectedOnce = false;
    private fatalErrorReceived = false;

    public status: LiveConnectionStatus = 'disconnected';
    public activeProxyUrl: string | null = null;

    constructor(config: LiveConnectionConfig) {
        this.config = config;
        this.maxRetries = Math.max(0, config.maxRetries ?? 4);
        this.heartbeatIntervalMs = Math.max(50, config.heartbeatIntervalMs ?? 15000);
        this.pongTimeoutMs = Math.max(100, config.pongTimeoutMs ?? 28000);
    }

    updateSetup(setup: LiveConnectionSetup) {
        this.config.setup = { ...(this.config.setup || {}), ...setup };
    }

    private detachSocketListeners(socket: WebSocket | null) {
        if (!socket) return;
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
    }

    private scheduleMidSessionReconnect(reason: string, isPlannedRollover = false) {
        this.stopHeartbeat();
        if (this.retryTimer) {
            window.clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }

        if (isPlannedRollover) {
            this.retryCount = 0;
            this.reconnectCount++;
            this.config.setup = { ...(this.config.setup || {}), reconnectCount: this.reconnectCount };
            this.updateStatus('reconnecting', reason);
            this.retryTimer = window.setTimeout(() => {
                this.retryTimer = null;
                if (!this.intentionalClose) {
                    void this.connect(true);
                }
            }, 40);
            return;
        }

        const backoffMs =
            RETRY_BACKOFF_MS[Math.min(this.retryCount, RETRY_BACKOFF_MS.length - 1)] ?? 5000;
        this.retryCount++;
        this.reconnectCount++;
        this.config.setup = { ...(this.config.setup || {}), reconnectCount: this.reconnectCount };
        // Transition to 'reconnecting' BEFORE scheduling connect(true) so the guard never aborts retries
        this.updateStatus('reconnecting', reason);
        this.retryTimer = window.setTimeout(() => {
            this.retryTimer = null;
            if (!this.intentionalClose) {
                void this.connect(true);
            }
        }, backoffMs);
    }

    reconnectNow(reason: 'session_rollover' | 'go_away_rollover' = 'session_rollover') {
        if (this.intentionalClose || this.status === 'disconnected') return;
        const oldWs = this.ws;
        this.ws = null;
        if (oldWs) {
            if (oldWs.readyState === WebSocket.OPEN) {
                try {
                    oldWs.send(JSON.stringify({ type: 'close_intent', reason }));
                } catch {}
            }
            this.detachSocketListeners(oldWs);
            try {
                oldWs.close(1000, reason);
            } catch {}
        }
        this.scheduleMidSessionReconnect(reason, true);
    }

    async connect(isRetry = false) {
        if (!isRetry) {
            this.retryCount = 0;
            this.reconnectCount = 0;
            this.intentionalClose = false;
            this.hasConnectedOnce = false;
            this.fatalErrorReceived = false;
        }

        if (this.status === 'connected' || (this.status === 'connecting' && !isRetry)) return;
        if (isRetry) {
            if (this.status !== 'reconnecting') {
                this.updateStatus('reconnecting');
            }
        } else {
            this.updateStatus('connecting');
        }

        try {
            const { data, error } = await supabase.auth.getSession();
            if (error || !data.session) {
                throw new Error('Authentication required');
            }

            const appConfigState = useAppConfigStore.getState();
            if (!appConfigState.isInitialized) {
                void appConfigState.initialize();
            }

            const proxyUrl =
                this.config.proxyUrl ||
                resolveLiveProxyUrl(appConfigState.config.dashboard?.liveTalk, RUNTIME_CONFIG.LIVE_PROXY_URL);
            this.activeProxyUrl = proxyUrl;

            if (this.intentionalClose) return;

            const ws = new WebSocket(proxyUrl);
            this.ws = ws;

            ws.onopen = () => {
                if (this.ws !== ws) return;
                if (this.intentionalClose) {
                    ws.close(1000);
                    return;
                }
                this.lastServerActivityAt = Date.now();
                if (this.retryTimer) {
                    window.clearTimeout(this.retryTimer);
                    this.retryTimer = null;
                }
                ws.send(
                    JSON.stringify({
                        type: 'auth',
                        token: data.session?.access_token,
                        setup: {
                            ...(this.config.setup || {}),
                            reconnectCount: this.reconnectCount,
                        },
                    })
                );
            };

            ws.onmessage = (event) => {
                if (this.ws !== ws) return;
                this.lastServerActivityAt = Date.now();
                try {
                    const rawText = typeof event.data === 'string' ? event.data : String(event.data ?? '');
                    const msg = JSON.parse(rawText);

                    if (msg.type === 'system') {
                        if (msg.status === 'connected' || msg.status === 'reconnected') {
                            this.hasConnectedOnce = true;
                            this.retryCount = 0;
                            this.config.onConnectedMeta?.({
                                model: msg.model,
                                backend: msg.backend,
                                latencyMs: typeof msg.latencyMs === 'number' ? msg.latencyMs : undefined,
                                resumed: typeof msg.resumed === 'boolean' ? msg.resumed : undefined,
                                remainingSeconds:
                                    typeof msg.remaining_seconds === 'number' ? msg.remaining_seconds : undefined,
                                remainingMinutes:
                                    typeof msg.remaining_minutes === 'number' ? msg.remaining_minutes : undefined,
                                dailyLimitSeconds:
                                    typeof msg.daily_limit_seconds === 'number' ? msg.daily_limit_seconds : undefined,
                                usedSeconds: typeof msg.used_seconds === 'number' ? msg.used_seconds : undefined,
                                resetAt: typeof msg.reset_at === 'string' ? msg.reset_at : undefined,
                                tier: typeof msg.tier === 'string' ? msg.tier : undefined,
                                isStaffTier: typeof msg.is_staff_tier === 'boolean' ? msg.is_staff_tier : undefined,
                            });
                            this.updateStatus('connected');
                            this.startHeartbeat();
                        } else if (msg.status === 'quota_warning') {
                            this.config.onQuotaWarning?.({
                                remainingSeconds:
                                    typeof msg.remaining_seconds === 'number' ? msg.remaining_seconds : 60,
                                resetAt: typeof msg.reset_at === 'string' ? msg.reset_at : undefined,
                            });
                        } else if (msg.status === 'rollover_soon') {
                            this.config.onRolloverNotice?.({
                                source: 'worker_rollover',
                                secondsRemaining:
                                    typeof msg.seconds_remaining === 'number' ? msg.seconds_remaining : 120,
                                reason: typeof msg.reason === 'string' ? msg.reason : 'hop_rollover',
                            });
                        } else if (msg.status === 'closed') {
                            const reason = String(msg.reason || '');
                            const canAutoResume =
                                Boolean(this.config.autoResumeOnUpstreamClose) &&
                                this.hasConnectedOnce &&
                                !this.intentionalClose &&
                                !FATAL_CLOSE_REASONS.has(reason) &&
                                RECOVERABLE_CLOSE_REASONS.has(reason) &&
                                (reason === 'max_session_duration' || this.retryCount < this.maxRetries);

                            if (canAutoResume) {
                                const oldWs = this.ws;
                                this.ws = null;
                                this.detachSocketListeners(oldWs);
                                try {
                                    oldWs?.close(1000, reason);
                                } catch {}
                                this.scheduleMidSessionReconnect(reason, reason === 'max_session_duration');
                                return;
                            }

                            const isErrorClose =
                                reason === 'gemini_closed' ||
                                reason === 'gemini_error' ||
                                reason === 'gemini_handshake_failed' ||
                                reason === 'quota_exceeded' ||
                                reason === 'weekly_quota_exceeded' ||
                                reason === 'feature_disabled';
                            if (isErrorClose) {
                                this.fatalErrorReceived = true;
                                const isQuotaOrDisabled =
                                    reason === 'quota_exceeded' ||
                                    reason === 'weekly_quota_exceeded' ||
                                    reason === 'feature_disabled';
                                const detailMsg = isQuotaOrDisabled && msg.detail
                                    ? msg.detail
                                    : msg.detail
                                      ? `${reason}: ${msg.detail}`
                                      : reason;
                                if (isQuotaOrDisabled) {
                                    this.config.onError(detailMsg, {
                                        code: reason,
                                        ...(typeof msg.reset_at === 'string' ? { resetAt: msg.reset_at } : {}),
                                        ...(reason === 'quota_exceeded' || reason === 'weekly_quota_exceeded'
                                            ? { remainingSeconds: 0 }
                                            : {}),
                                    });
                                } else {
                                    this.config.onError(detailMsg);
                                }
                            }
                            this.disconnect(reason);
                        }
                    } else if (msg.type === 'error') {
                        this.fatalErrorReceived = true;
                        const errMeta: LiveErrorMeta = {};
                        if (typeof msg.code === 'string') errMeta.code = msg.code;
                        if (typeof msg.reset_at === 'string') errMeta.resetAt = msg.reset_at;
                        if (typeof msg.remaining_seconds === 'number') {
                            errMeta.remainingSeconds = msg.remaining_seconds;
                        }
                        if (Object.keys(errMeta).length > 0) {
                            this.config.onError(msg.error || 'Voice proxy error', errMeta);
                        } else {
                            this.config.onError(msg.error || 'Voice proxy error');
                        }
                        this.disconnect(msg.error);
                    } else if (msg.type === 'tool_status') {
                        this.config.onToolStatus?.({
                            name: String(msg.name || 'search_latest_news_and_facts'),
                            status: msg.status === 'done' ? 'done' : 'searching',
                            query: typeof msg.query === 'string' ? msg.query : undefined,
                        });
                    } else if (msg.type === 'client_tool_call') {
                        this.config.onClientToolCall?.({
                            id: String(msg.id || ''),
                            name: String(msg.name || ''),
                            args: (msg.args && typeof msg.args === 'object' ? msg.args : {}) as Record<string, any>,
                        });
                    } else if (msg.type === 'ping') {
                        ws.send(JSON.stringify({ type: 'pong' }));
                    } else if (msg.type === 'pong') {
                        return;
                    } else {
                        if (msg.goAway) {
                            this.config.onRolloverNotice?.({
                                source: 'gemini_go_away',
                                secondsRemaining: parseDurationSeconds(msg.goAway?.timeLeft, 50),
                                reason: 'go_away_rollover',
                            });
                        }
                        this.config.onMessage(msg);
                    }
                } catch (e) {
                    console.error('WebSocket message parse error', e);
                }
            };

            ws.onerror = (e) => {
                if (this.ws !== ws) return;
                console.error('WebSocket error', e);
                if (!this.intentionalClose && !this.fatalErrorReceived && !this.hasConnectedOnce) {
                    this.config.onError('Network error connecting to Live AI proxy.');
                }
            };

            ws.onclose = (event) => {
                if (this.ws !== ws) return;
                this.stopHeartbeat();
                this.ws = null;
                if (this.intentionalClose || this.status === 'disconnected') return;

                if (
                    this.hasConnectedOnce &&
                    !this.fatalErrorReceived &&
                    this.retryCount < this.maxRetries &&
                    event.code !== 1000
                ) {
                    this.scheduleMidSessionReconnect(event.reason || 'network_drop');
                    return;
                }

                if (!this.fatalErrorReceived && !this.hasConnectedOnce) {
                    this.config.onError(
                        event.reason || 'Live AI server closed before completing setup. Please retry.'
                    );
                } else if (!this.fatalErrorReceived && event.code !== 1000) {
                    this.config.onError(event.reason || 'Live voice connection dropped.');
                }

                this.updateStatus('disconnected', event.reason || 'Network disconnect');
            };
        } catch (e: any) {
            if (isRetry && this.hasConnectedOnce && !this.intentionalClose && this.retryCount < this.maxRetries) {
                this.scheduleMidSessionReconnect(e?.message || 'retry_error');
                return;
            }
            this.config.onError(e?.message || 'Unable to connect to Live AI proxy');
            this.updateStatus('disconnected', e?.message);
        }
    }

    sendAudioChunk(base64Data: string) {
        if (this.status === 'connected' && this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send(
                JSON.stringify({
                    realtimeInput: {
                        audio: {
                            mimeType: 'audio/pcm;rate=16000',
                            data: base64Data,
                        },
                    },
                })
            );
        }
    }

    sendTextMessage(text: string) {
        if (this.status === 'connected' && this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send(
                JSON.stringify({
                    clientContent: {
                        turns: [
                            {
                                role: 'user',
                                parts: [{ text }],
                            },
                        ],
                        turnComplete: true,
                    },
                })
            );
        }
    }

    sendToolResponse(id: string, name: string, response: Record<string, any>) {
        if (this.status === 'connected' && this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send(
                JSON.stringify({
                    toolResponse: {
                        functionResponses: [
                            {
                                id,
                                name,
                                response,
                            },
                        ],
                    },
                })
            );
        }
    }

    private startHeartbeat() {
        this.stopHeartbeat();
        this.lastServerActivityAt = Date.now();
        this.pingTimer = window.setInterval(() => {
            if (this.status === 'connected' && this.lastServerActivityAt > 0) {
                const silenceMs = Date.now() - this.lastServerActivityAt;
                if (silenceMs > this.pongTimeoutMs) {
                    const staleWs = this.ws;
                    this.ws = null;
                    this.detachSocketListeners(staleWs);
                    try {
                        staleWs?.close(4000, 'heartbeat_timeout');
                    } catch {}
                    if (!this.intentionalClose && this.hasConnectedOnce && this.retryCount < this.maxRetries) {
                        this.scheduleMidSessionReconnect('heartbeat_timeout');
                    } else if (!this.intentionalClose) {
                        this.config.onError('Live voice connection timed out.');
                        this.updateStatus('disconnected', 'heartbeat_timeout');
                    }
                    return;
                }
            }
            if (this.ws?.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({ type: 'ping' }));
            }
        }, this.heartbeatIntervalMs);
    }

    private stopHeartbeat() {
        if (this.pingTimer) {
            clearInterval(this.pingTimer);
            this.pingTimer = null;
        }
    }

    disconnect(reason?: string) {
        this.intentionalClose = true;
        this.stopHeartbeat();
        if (this.retryTimer) {
            window.clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }
        const ws = this.ws;
        this.ws = null;
        if (ws) {
            if (reason && ws.readyState === WebSocket.OPEN) {
                try {
                    ws.send(JSON.stringify({ type: 'close_intent', reason }));
                } catch {}
            }
            this.detachSocketListeners(ws);
            try {
                ws.close(1000);
            } catch {}
        }
        this.updateStatus('disconnected', reason);
    }

    private updateStatus(newStatus: LiveConnectionStatus, reason?: string) {
        this.status = newStatus;
        this.config.onStatusChange(newStatus, reason);
    }
}
