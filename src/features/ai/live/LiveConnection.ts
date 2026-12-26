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

export interface LiveConnectionSetup {
    voiceName?: string;
    systemInstruction?: string;
    resumptionHandle?: string;
    thinkingMode?: MindyThinkingMode;
    enableSearch?: boolean;
    preferredModel?: MindyPreferredModel;
    enableVivaTool?: boolean;
}

export interface LiveConnectedMeta {
    model?: string;
    backend?: string;
    latencyMs?: number;
    remainingSeconds?: number;
    remainingMinutes?: number;
    dailyLimitSeconds?: number;
    usedSeconds?: number;
    resetAt?: string;
    tier?: string;
    isStaffTier?: boolean;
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
    onStatusChange: (status: 'disconnected' | 'connecting' | 'connected', reason?: string) => void;
    onError: (err: string, meta?: LiveErrorMeta) => void;
    onConnectedMeta?: (meta: LiveConnectedMeta) => void;
    onQuotaWarning?: (payload: { remainingSeconds: number; resetAt?: string }) => void;
    onToolStatus?: (status: LiveToolStatus) => void;
    onClientToolCall?: (call: LiveClientToolCall) => void;
}

export class LiveConnection {
    private ws: WebSocket | null = null;
    private config: LiveConnectionConfig;
    private pingTimer: number | null = null;

    private retryCount = 0;
    private maxRetries = 2; // Fast mid-session reconnects only (1s, 2s); cold handshake fails fast
    private retryTimer: number | null = null;
    private intentionalClose = false;
    private hasConnectedOnce = false;
    private fatalErrorReceived = false;

    public status: 'disconnected' | 'connecting' | 'connected' = 'disconnected';
    public activeProxyUrl: string | null = null;

    constructor(config: LiveConnectionConfig) {
        this.config = config;
    }

    updateSetup(setup: LiveConnectionSetup) {
        this.config.setup = { ...(this.config.setup || {}), ...setup };
    }

    async connect(isRetry = false) {
        if (!isRetry) {
            this.retryCount = 0;
            this.intentionalClose = false;
            this.hasConnectedOnce = false;
            this.fatalErrorReceived = false;
        }

        if (this.status === 'connected' || (this.status === 'connecting' && !isRetry)) return;
        this.updateStatus('connecting');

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

            this.ws = new WebSocket(proxyUrl);

            this.ws.onopen = () => {
                if (this.intentionalClose) {
                    this.ws?.close(1000);
                    return;
                }
                this.retryCount = 0;
                if (this.retryTimer) {
                    window.clearTimeout(this.retryTimer);
                    this.retryTimer = null;
                }
                this.ws?.send(
                    JSON.stringify({
                        type: 'auth',
                        token: data.session?.access_token,
                        setup: this.config.setup,
                    })
                );
            };

            this.ws.onmessage = (event) => {
                try {
                    const rawText = typeof event.data === 'string' ? event.data : String(event.data ?? '');
                    const msg = JSON.parse(rawText);

                    if (msg.type === 'system') {
                        if (msg.status === 'connected' || msg.status === 'reconnected') {
                            this.hasConnectedOnce = true;
                            this.config.onConnectedMeta?.({
                                model: msg.model,
                                backend: msg.backend,
                                latencyMs: typeof msg.latencyMs === 'number' ? msg.latencyMs : undefined,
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
                        } else if (msg.status === 'closed') {
                            const isErrorClose =
                                msg.reason === 'gemini_closed' ||
                                msg.reason === 'gemini_error' ||
                                msg.reason === 'gemini_handshake_failed' ||
                                msg.reason === 'quota_exceeded' ||
                                msg.reason === 'weekly_quota_exceeded' ||
                                msg.reason === 'feature_disabled';
                            if (isErrorClose) {
                                this.fatalErrorReceived = true;
                                const isQuotaOrDisabled =
                                    msg.reason === 'quota_exceeded' ||
                                    msg.reason === 'weekly_quota_exceeded' ||
                                    msg.reason === 'feature_disabled';
                                const detailMsg = isQuotaOrDisabled && msg.detail
                                    ? msg.detail
                                    : msg.detail
                                      ? `${msg.reason}: ${msg.detail}`
                                      : msg.reason;
                                if (isQuotaOrDisabled) {
                                    this.config.onError(detailMsg, {
                                        code: msg.reason,
                                        ...(typeof msg.reset_at === 'string' ? { resetAt: msg.reset_at } : {}),
                                        ...(msg.reason === 'quota_exceeded' || msg.reason === 'weekly_quota_exceeded'
                                            ? { remainingSeconds: 0 }
                                            : {}),
                                    });
                                } else {
                                    this.config.onError(detailMsg);
                                }
                            }
                            this.disconnect(msg.reason);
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
                        this.ws?.send(JSON.stringify({ type: 'pong' }));
                    } else if (msg.type === 'pong') {
                        return;
                    } else {
                        this.config.onMessage(msg);
                    }
                } catch (e) {
                    console.error('WebSocket message parse error', e);
                }
            };

            this.ws.onerror = (e) => {
                console.error('WebSocket error', e);
                if (!this.intentionalClose && !this.fatalErrorReceived) {
                    this.config.onError('Network error connecting to Live AI proxy.');
                }
            };

            this.ws.onclose = (event) => {
                this.stopHeartbeat();
                if (this.intentionalClose || this.status === 'disconnected') return;

                if (
                    this.hasConnectedOnce &&
                    !this.fatalErrorReceived &&
                    this.retryCount < this.maxRetries &&
                    event.code !== 1000
                ) {
                    const timeoutMs = Math.pow(2, this.retryCount) * 1000;
                    console.log(`Live Connection closed. Retrying in ${timeoutMs}ms...`);
                    this.retryCount++;
                    this.retryTimer = window.setTimeout(() => this.connect(true), timeoutMs);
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
        this.pingTimer = window.setInterval(() => {
            if (this.ws?.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({ type: 'ping' }));
            }
        }, 15000);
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
        this.updateStatus('disconnected', reason);
        if (this.ws) {
            try {
                this.ws.close(1000);
            } catch {}
            this.ws = null;
        }
    }

    private updateStatus(newStatus: 'disconnected' | 'connecting' | 'connected', reason?: string) {
        this.status = newStatus;
        this.config.onStatusChange(newStatus, reason);
    }
}
