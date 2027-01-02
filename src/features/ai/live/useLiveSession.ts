import { useState, useRef, useCallback, useEffect } from 'react';
import {
    LiveConnection,
    LiveClientToolCall,
    LiveConnectionStatus,
    LiveToolStatus,
    MindyPreferredModel,
    MindyThinkingMode,
} from './LiveConnection';
import { isExplicitVoiceEndIntent } from './voiceCallCommands';
import {
    arrayBufferToBase64,
    floatTo16BitPCM,
    base64ToUint8Array,
    AudioRecorderWorkletCode,
    sanitizeVoiceSpeed,
    timeScaleFloat32PCM,
    type VoiceSpeed,
} from '../talk/audio-helpers';

export const TARGET_CAPTURE_SAMPLE_RATE = 16000;
export const OUTPUT_PLAYBACK_SAMPLE_RATE = 24000;
export const INITIAL_JITTER_BUFFER_SEC = 0.09;
export const SPEAKING_END_GRACE_MS = 380;
export const TURN_COMPLETE_GRACE_MS = 90;
export const SUBTITLE_FLUSH_INTERVAL_MS = 120;

/**
 * Downsamples Float32 PCM audio from hardware rates (44.1kHz / 48kHz) to Gemini's 16kHz input rate.
 */
export function downsampleTo16kHz(input: Float32Array, sourceSampleRate: number): Float32Array {
    if (!sourceSampleRate || sourceSampleRate <= TARGET_CAPTURE_SAMPLE_RATE || input.length === 0) {
        return input;
    }
    const ratio = sourceSampleRate / TARGET_CAPTURE_SAMPLE_RATE;
    const outputLength = Math.max(1, Math.floor(input.length / ratio));
    const output = new Float32Array(outputLength);
    for (let i = 0; i < outputLength; i++) {
        const start = Math.floor(i * ratio);
        const end = Math.min(input.length, Math.floor((i + 1) * ratio));
        if (end <= start) {
            output[i] = input[Math.min(input.length - 1, start)];
            continue;
        }
        let sum = 0;
        for (let j = start; j < end; j++) {
            sum += input[j];
        }
        output[i] = sum / (end - start);
    }
    return output;
}

export interface VoiceEndRequestPayload {
    source: 'tool' | 'transcript';
    phrase: string;
    toolCall?: LiveClientToolCall;
}

export interface LiveConnectOptions {
    voiceName?: string;
    systemInstruction?: string;
    initialGreetingPrompt?: string;
    proxyUrl?: string;
    speechRate?: VoiceSpeed;
    thinkingMode?: MindyThinkingMode;
    enableSearch?: boolean;
    preferredModel?: MindyPreferredModel;
    enableVivaTool?: boolean;
    enableEndCallTool?: boolean;
    onClientToolCall?: (call: LiveClientToolCall) => void;
    onTurnComplete?: (payload: { userText: string; modelText: string }) => void;
    onReconnected?: (meta: { resumed: boolean; reconnectCount: number }) => void;
    onVoiceEndRequested?: (payload: VoiceEndRequestPayload) => void;
}

export interface LiveSessionState {
    status: LiveConnectionStatus;
    isReconnecting: boolean;
    reconnectAttempt: number;
    lastDisconnectReason: string | null;
    error: string | null;
    errorCode: string | null;
    errorResetAt: string | null;
    remainingSeconds: number | null;
    quotaWarningSeconds: number | null;
    isSpeaking: boolean;
    isMuted: boolean;
    audioVolume: number;
    agentState: 'idle' | 'listening' | 'thinking' | 'speaking';
    currentSubtitle: string;
    userAnalyser: AnalyserNode | null;
    aiAnalyser: AnalyserNode | null;
    activeModel: string | null;
    activeBackend: string | null;
    connectionLatencyMs: number | null;
    activeToolStatus: LiveToolStatus | null;
}

export interface LiveTranscriptItem {
    role: 'user' | 'model';
    text: string;
    timestamp: number;
}

export function useLiveSession() {
    const [state, setState] = useState<LiveSessionState>({
        status: 'disconnected',
        isReconnecting: false,
        reconnectAttempt: 0,
        lastDisconnectReason: null,
        error: null,
        errorCode: null,
        errorResetAt: null,
        remainingSeconds: null,
        quotaWarningSeconds: null,
        isSpeaking: false,
        isMuted: false,
        audioVolume: 0,
        agentState: 'idle',
        currentSubtitle: '',
        userAnalyser: null,
        aiAnalyser: null,
        activeModel: null,
        activeBackend: null,
        connectionLatencyMs: null,
        activeToolStatus: null,
    });
    const [transcript, setTranscript] = useState<LiveTranscriptItem[]>([]);

    const connectionRef = useRef<LiveConnection | null>(null);
    const captureCtxRef = useRef<AudioContext | null>(null);
    const playbackCtxRef = useRef<AudioContext | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
    const workletNodeRef = useRef<AudioWorkletNode | null>(null);
    const scriptFallbackRef = useRef<ScriptProcessorNode | null>(null);
    const workletBlobUrlRef = useRef<string | null>(null);
    const userAnalyserRef = useRef<AnalyserNode | null>(null);
    const aiAnalyserRef = useRef<AnalyserNode | null>(null);
    const audioVolumeRef = useRef<number>(0);
    const isMutedRef = useRef<boolean>(false);
    const speechRateRef = useRef<VoiceSpeed>(1.0);
    const pendingGreetingRef = useRef<string | null>(null);
    const resumptionHandleRef = useRef<string | null>(null);

    const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
    const nextStartTimeRef = useRef<number>(0);
    const speakingEndTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const turnCompleteReceivedRef = useRef<boolean>(false);
    const subtitleFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const pendingUserTurnTextRef = useRef<string>('');
    const pendingModelTurnTextRef = useRef<string>('');
    const hasOutputTranscriptionForTurnRef = useRef<boolean>(false);
    const onClientToolCallRef = useRef<((call: LiveClientToolCall) => void) | undefined>(undefined);
    const onTurnCompleteRef = useRef<((payload: { userText: string; modelText: string }) => void) | undefined>(undefined);
    const onReconnectedRef = useRef<((meta: { resumed: boolean; reconnectCount: number }) => void) | undefined>(undefined);
    const onVoiceEndRequestedRef = useRef<((payload: VoiceEndRequestPayload) => void) | undefined>(undefined);
    const hasEverConnectedInSessionRef = useRef<boolean>(false);
    const reconnectCounterRef = useRef<number>(0);
    const pendingReconnectMetaRef = useRef<{ resumed: boolean; reconnectCount: number } | null>(null);
    const pendingRolloverRef = useRef<{
        reason: 'session_rollover' | 'go_away_rollover';
        forceTimer: ReturnType<typeof setTimeout> | null;
    } | null>(null);
    const gracefulDisconnectRef = useRef<{
        reason: string;
        onComplete?: () => void;
        drainTimer: ReturnType<typeof setTimeout> | null;
        maxTimer: ReturnType<typeof setTimeout> | null;
    } | null>(null);
    const teardownAudioRef = useRef<() => void>(() => {});

    const clearPendingRollover = useCallback(() => {
        if (pendingRolloverRef.current?.forceTimer) {
            clearTimeout(pendingRolloverRef.current.forceTimer);
        }
        pendingRolloverRef.current = null;
    }, []);

    const executePendingRollover = useCallback(() => {
        const pending = pendingRolloverRef.current;
        if (!pending) return;
        clearPendingRollover();
        if (connectionRef.current?.status === 'connected') {
            connectionRef.current.reconnectNow(pending.reason);
        }
    }, [clearPendingRollover]);

    const clearGracefulDisconnect = useCallback(() => {
        const active = gracefulDisconnectRef.current;
        if (!active) return;
        if (active.drainTimer) clearTimeout(active.drainTimer);
        if (active.maxTimer) clearTimeout(active.maxTimer);
        gracefulDisconnectRef.current = null;
    }, []);

    const finalizeGracefulDisconnect = useCallback(() => {
        const active = gracefulDisconnectRef.current;
        if (!active) return;
        const { reason, onComplete } = active;
        clearGracefulDisconnect();
        clearPendingRollover();
        pendingGreetingRef.current = null;
        resumptionHandleRef.current = null;
        hasEverConnectedInSessionRef.current = false;
        reconnectCounterRef.current = 0;
        pendingReconnectMetaRef.current = null;
        connectionRef.current?.disconnect(reason);
        connectionRef.current = null;
        teardownAudioRef.current();
        setState((s) => ({
            ...s,
            status: 'disconnected',
            isReconnecting: false,
            reconnectAttempt: 0,
            lastDisconnectReason: reason,
            isSpeaking: false,
            agentState: 'idle',
            userAnalyser: null,
            aiAnalyser: null,
            activeToolStatus: null,
        }));
        onComplete?.();
    }, [clearGracefulDisconnect, clearPendingRollover]);

    const scheduleGracefulDisconnect = useCallback(
        (reason = 'voice_ended', onComplete?: () => void) => {
            if (gracefulDisconnectRef.current) return;
            const maxTimer = setTimeout(() => {
                finalizeGracefulDisconnect();
            }, 8500);
            gracefulDisconnectRef.current = {
                reason,
                onComplete,
                drainTimer: null,
                maxTimer,
            };
        },
        [finalizeGracefulDisconnect]
    );

    const cancelSpeakingEndTimer = useCallback(() => {
        if (speakingEndTimerRef.current) {
            clearTimeout(speakingEndTimerRef.current);
            speakingEndTimerRef.current = null;
        }
    }, []);

    const cancelSubtitleTimer = useCallback(() => {
        if (subtitleFlushTimerRef.current) {
            clearTimeout(subtitleFlushTimerRef.current);
            subtitleFlushTimerRef.current = null;
        }
    }, []);

    const scheduleSubtitleFlush = useCallback(
        (immediate = false) => {
            const flush = () => {
                subtitleFlushTimerRef.current = null;
                const cleaned = pendingModelTurnTextRef.current.trim();
                setState((s) => (s.currentSubtitle === cleaned ? s : { ...s, currentSubtitle: cleaned }));
            };

            if (immediate) {
                cancelSubtitleTimer();
                flush();
                return;
            }

            if (!subtitleFlushTimerRef.current) {
                subtitleFlushTimerRef.current = setTimeout(flush, SUBTITLE_FLUSH_INTERVAL_MS);
            }
        },
        [cancelSubtitleTimer]
    );

    const scheduleSpeakingEnd = useCallback(
        (delayMs: number) => {
            cancelSpeakingEndTimer();
            speakingEndTimerRef.current = setTimeout(() => {
                speakingEndTimerRef.current = null;
                if (activeSourcesRef.current.size > 0) return;
                const hadTurnComplete = turnCompleteReceivedRef.current;
                nextStartTimeRef.current = 0;
                turnCompleteReceivedRef.current = false;
                setState((s) =>
                    s.isSpeaking || s.agentState === 'speaking'
                        ? {
                              ...s,
                              isSpeaking: false,
                              agentState: connectionRef.current?.status === 'connected' ? 'listening' : 'idle',
                          }
                        : s
                );
                if (gracefulDisconnectRef.current && hadTurnComplete) {
                    if (!gracefulDisconnectRef.current.drainTimer) {
                        gracefulDisconnectRef.current.drainTimer = setTimeout(() => {
                            finalizeGracefulDisconnect();
                        }, 450);
                    }
                    return;
                }
                if (pendingRolloverRef.current) {
                    executePendingRollover();
                }
            }, delayMs);
        },
        [cancelSpeakingEndTimer, executePendingRollover, finalizeGracefulDisconnect]
    );

    const clearPlaybackQueue = useCallback(() => {
        cancelSpeakingEndTimer();
        turnCompleteReceivedRef.current = false;
        activeSourcesRef.current.forEach((source) => {
            try {
                source.onended = null;
                source.stop();
                source.disconnect();
            } catch {}
        });
        activeSourcesRef.current.clear();
        nextStartTimeRef.current = 0;
        setState((s) =>
            s.isSpeaking || s.agentState === 'speaking'
                ? {
                      ...s,
                      isSpeaking: false,
                      agentState: s.status === 'connected' ? 'listening' : 'idle',
                  }
                : s
        );
    }, [cancelSpeakingEndTimer]);

    const handleAudioData = useCallback(
        (base64Data: string) => {
            const playbackCtx = playbackCtxRef.current;
            if (!playbackCtx || playbackCtx.state === 'closed') return;

            try {
                if (playbackCtx.state === 'suspended') {
                    void playbackCtx.resume();
                }

                // Incoming audio cancels any pending end-of-speech grace timer immediately
                cancelSpeakingEndTimer();
                turnCompleteReceivedRef.current = false;

                const pcmData = base64ToUint8Array(base64Data);
                const sampleCount = Math.floor(pcmData.length / 2);
                if (sampleCount <= 0) return;

                const int16Array = new Int16Array(pcmData.buffer, pcmData.byteOffset, sampleCount);
                const rawFloat32 = new Float32Array(sampleCount);
                for (let i = 0; i < sampleCount; i++) {
                    rawFloat32[i] = int16Array[i] / 32768.0;
                }

                // Pitch-preserved time scaling (zero-copy passthrough at 1.0x)
                const float32Array = timeScaleFloat32PCM(
                    rawFloat32,
                    speechRateRef.current,
                    OUTPUT_PLAYBACK_SAMPLE_RATE
                );

                const audioBuffer = playbackCtx.createBuffer(1, float32Array.length, OUTPUT_PLAYBACK_SAMPLE_RATE);
                audioBuffer.getChannelData(0).set(float32Array);

                const source = playbackCtx.createBufferSource();
                source.buffer = audioBuffer;

                if (aiAnalyserRef.current) {
                    source.connect(aiAnalyserRef.current);
                } else {
                    source.connect(playbackCtx.destination);
                }

                const now = playbackCtx.currentTime;
                const needsLeadIn =
                    activeSourcesRef.current.size === 0 || nextStartTimeRef.current <= now + 0.005;
                const startAt = needsLeadIn ? now + INITIAL_JITTER_BUFFER_SEC : nextStartTimeRef.current;

                nextStartTimeRef.current = startAt + audioBuffer.duration;
                activeSourcesRef.current.add(source);

                setState((s) =>
                    s.agentState === 'speaking' && s.isSpeaking
                        ? s
                        : { ...s, isSpeaking: true, agentState: 'speaking' }
                );

                source.onended = () => {
                    activeSourcesRef.current.delete(source);
                    if (activeSourcesRef.current.size === 0) {
                        scheduleSpeakingEnd(
                            turnCompleteReceivedRef.current ? TURN_COMPLETE_GRACE_MS : SPEAKING_END_GRACE_MS
                        );
                    }
                };

                source.start(startAt);
            } catch (e) {
                console.error('Audio playback error', e);
            }
        },
        [cancelSpeakingEndTimer, scheduleSpeakingEnd]
    );

    const handleCapturedFloatBuffer = useCallback((inputData: Float32Array) => {
        if (isMutedRef.current) {
            audioVolumeRef.current = 0;
            return;
        }

        let sum = 0;
        for (let i = 0; i < inputData.length; i++) {
            sum += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sum / Math.max(1, inputData.length));
        audioVolumeRef.current = rms;

        if (rms > 0.015 && activeSourcesRef.current.size === 0 && !speakingEndTimerRef.current) {
            setState((s) => (s.agentState === 'listening' ? s : { ...s, agentState: 'listening' }));
        }

        if (connectionRef.current?.status === 'connected') {
            const captureRate = captureCtxRef.current?.sampleRate || TARGET_CAPTURE_SAMPLE_RATE;
            const normalized = downsampleTo16kHz(inputData, captureRate);
            const pcm16Buffer = floatTo16BitPCM(normalized);
            connectionRef.current.sendAudioChunk(arrayBufferToBase64(pcm16Buffer));
        }
    }, []);

    const teardownAudio = useCallback(() => {
        cancelSubtitleTimer();
        clearPlaybackQueue();
        try {
            workletNodeRef.current?.disconnect();
            workletNodeRef.current = null;
        } catch {}
        try {
            scriptFallbackRef.current?.disconnect();
            scriptFallbackRef.current = null;
        } catch {}
        try {
            sourceNodeRef.current?.disconnect();
            sourceNodeRef.current = null;
        } catch {}
        try {
            userAnalyserRef.current?.disconnect();
            userAnalyserRef.current = null;
        } catch {}
        try {
            aiAnalyserRef.current?.disconnect();
            aiAnalyserRef.current = null;
        } catch {}
        if (workletBlobUrlRef.current) {
            URL.revokeObjectURL(workletBlobUrlRef.current);
            workletBlobUrlRef.current = null;
        }
        mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        audioVolumeRef.current = 0;
        if (captureCtxRef.current && captureCtxRef.current.state !== 'closed') {
            captureCtxRef.current.close().catch(() => {});
        }
        captureCtxRef.current = null;
        if (playbackCtxRef.current && playbackCtxRef.current.state !== 'closed') {
            playbackCtxRef.current.close().catch(() => {});
        }
        playbackCtxRef.current = null;
    }, [cancelSubtitleTimer, clearPlaybackQueue]);
    teardownAudioRef.current = teardownAudio;

    const flushTurnTranscript = useCallback((role: 'user' | 'model', text: string) => {
        const cleaned = text.trim();
        if (!cleaned) return;
        setTranscript((prev) => {
            const last = prev[prev.length - 1];
            if (last && last.role === role && last.text === cleaned) {
                return prev;
            }
            return [...prev.slice(-40), { role, text: cleaned, timestamp: Date.now() }];
        });
    }, []);

    const setSpeechRate = useCallback((rate: VoiceSpeed) => {
        speechRateRef.current = sanitizeVoiceSpeed(rate);
    }, []);

    const connect = useCallback(
        async (contextOrOptions?: string | LiveConnectOptions) => {
            const options: LiveConnectOptions =
                typeof contextOrOptions === 'string'
                    ? {
                          initialGreetingPrompt: contextOrOptions,
                      }
                    : contextOrOptions || {};

            if (options.speechRate !== undefined) {
                speechRateRef.current = sanitizeVoiceSpeed(options.speechRate);
            }

            pendingGreetingRef.current = options.initialGreetingPrompt?.trim() || null;
            onClientToolCallRef.current = options.onClientToolCall;
            onTurnCompleteRef.current = options.onTurnComplete;
            onReconnectedRef.current = options.onReconnected;
            onVoiceEndRequestedRef.current = options.onVoiceEndRequested;
            hasEverConnectedInSessionRef.current = false;
            reconnectCounterRef.current = 0;
            pendingReconnectMetaRef.current = null;
            clearPendingRollover();
            clearGracefulDisconnect();
            pendingUserTurnTextRef.current = '';
            pendingModelTurnTextRef.current = '';
            hasOutputTranscriptionForTurnRef.current = false;
            turnCompleteReceivedRef.current = false;

            setTranscript([]);
            setState((s) => ({
                ...s,
                error: null,
                errorCode: null,
                errorResetAt: null,
                quotaWarningSeconds: null,
                status: 'connecting',
                isReconnecting: false,
                reconnectAttempt: 0,
                lastDisconnectReason: null,
                currentSubtitle: '',
                activeModel: null,
                activeBackend: null,
                connectionLatencyMs: null,
                activeToolStatus: null,
            }));

            try {
                const AudioCtxCtor =
                    window.AudioContext ||
                    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

                const captureCtx = new AudioCtxCtor({ sampleRate: TARGET_CAPTURE_SAMPLE_RATE });
                const playbackCtx = new AudioCtxCtor({ sampleRate: OUTPUT_PLAYBACK_SAMPLE_RATE });
                captureCtxRef.current = captureCtx;
                playbackCtxRef.current = playbackCtx;

                await Promise.all([captureCtx.resume(), playbackCtx.resume()]);

                const stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true,
                    },
                });
                mediaStreamRef.current = stream;

                stream.getAudioTracks().forEach((track) => {
                    track.enabled = !isMutedRef.current;
                });

                const sourceNode = captureCtx.createMediaStreamSource(stream);
                sourceNodeRef.current = sourceNode;

                const userAnalyser = captureCtx.createAnalyser();
                userAnalyser.fftSize = 256;
                userAnalyser.smoothingTimeConstant = 0.78;
                userAnalyserRef.current = userAnalyser;

                const aiAnalyser = playbackCtx.createAnalyser();
                aiAnalyser.fftSize = 256;
                aiAnalyser.smoothingTimeConstant = 0.74;
                aiAnalyser.connect(playbackCtx.destination);
                aiAnalyserRef.current = aiAnalyser;

                sourceNode.connect(userAnalyser);

                let workletReady = false;
                if (captureCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
                    try {
                        const blob = new Blob([AudioRecorderWorkletCode], { type: 'application/javascript' });
                        const workletUrl = URL.createObjectURL(blob);
                        workletBlobUrlRef.current = workletUrl;
                        await captureCtx.audioWorklet.addModule(workletUrl);
                        const workletNode = new AudioWorkletNode(captureCtx, 'recorder-worklet');
                        workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
                            if (event.data instanceof Float32Array) {
                                handleCapturedFloatBuffer(event.data);
                            }
                        };
                        sourceNode.connect(workletNode);
                        workletNodeRef.current = workletNode;
                        workletReady = true;
                    } catch (workletErr) {
                        console.warn('[useLiveSession] AudioWorklet unavailable, using fallback processor:', workletErr);
                    }
                }

                if (!workletReady && typeof captureCtx.createScriptProcessor === 'function') {
                    const processor = captureCtx.createScriptProcessor(4096, 1, 1);
                    processor.onaudioprocess = (e) => {
                        handleCapturedFloatBuffer(e.inputBuffer.getChannelData(0));
                    };
                    sourceNode.connect(processor);
                    processor.connect(captureCtx.destination);
                    scriptFallbackRef.current = processor;
                }

                setState((s) => ({
                    ...s,
                    userAnalyser,
                    aiAnalyser,
                }));

                const thinkingMode: MindyThinkingMode = options.thinkingMode ?? 'off';

                connectionRef.current = new LiveConnection({
                    proxyUrl: options.proxyUrl,
                    autoResumeOnUpstreamClose: true,
                    setup: {
                        voiceName: options.voiceName,
                        systemInstruction: options.systemInstruction,
                        resumptionHandle: resumptionHandleRef.current || undefined,
                        thinkingMode,
                        enableSearch: options.enableSearch ?? thinkingMode === 'off',
                        preferredModel: options.preferredModel ?? 'auto',
                        enableVivaTool: Boolean(options.enableVivaTool),
                        enableEndCallTool: Boolean(options.enableEndCallTool),
                    },
                    onConnectedMeta: (meta) => {
                        if (hasEverConnectedInSessionRef.current) {
                            pendingReconnectMetaRef.current = {
                                resumed: Boolean(meta.resumed),
                                reconnectCount: reconnectCounterRef.current,
                            };
                        }
                        setState((s) => ({
                            ...s,
                            activeModel: meta.model ?? s.activeModel,
                            activeBackend: meta.backend ?? s.activeBackend,
                            connectionLatencyMs:
                                typeof meta.latencyMs === 'number' ? meta.latencyMs : s.connectionLatencyMs,
                            remainingSeconds:
                                typeof meta.remainingSeconds === 'number'
                                    ? meta.remainingSeconds
                                    : s.remainingSeconds,
                            errorResetAt: meta.resetAt ?? s.errorResetAt,
                            quotaWarningSeconds: null,
                        }));
                    },
                    onQuotaWarning: (payload) => {
                        setState((s) => ({
                            ...s,
                            quotaWarningSeconds: payload.remainingSeconds,
                            remainingSeconds: payload.remainingSeconds,
                            errorResetAt: payload.resetAt ?? s.errorResetAt,
                        }));
                    },
                    onRolloverNotice: (payload) => {
                        const rolloverReason =
                            payload.source === 'gemini_go_away' ? 'go_away_rollover' : 'session_rollover';
                        if (gracefulDisconnectRef.current) return;
                        clearPendingRollover();
                        const forceDelayMs = Math.max(3000, (payload.secondsRemaining - 12) * 1000);
                        pendingRolloverRef.current = {
                            reason: rolloverReason,
                            forceTimer: setTimeout(() => {
                                executePendingRollover();
                            }, forceDelayMs),
                        };
                        if (activeSourcesRef.current.size === 0 && !speakingEndTimerRef.current) {
                            if (pendingRolloverRef.current.forceTimer) {
                                clearTimeout(pendingRolloverRef.current.forceTimer);
                            }
                            pendingRolloverRef.current.forceTimer = setTimeout(() => {
                                executePendingRollover();
                            }, 200);
                        }
                    },
                    onToolStatus: (toolStatus) => {
                        setState((s) => ({
                            ...s,
                            activeToolStatus: toolStatus.status === 'done' ? null : toolStatus,
                        }));
                    },
                    onClientToolCall: (call) => {
                        const rawTranscript = pendingUserTurnTextRef.current.trim();
                        if (call.name === 'end_live_call') {
                            const reasonArg = String(call.args?.reason || '').trim();
                            if (
                                rawTranscript.length > 0 &&
                                !isExplicitVoiceEndIntent(rawTranscript) &&
                                !isExplicitVoiceEndIntent(reasonArg)
                            ) {
                                connectionRef.current?.sendToolResponse(call.id, call.name, {
                                    status: 'stay_connected',
                                    instruction:
                                        'The user did NOT ask to end the call. Do not say goodbye; continue the conversation naturally.',
                                });
                                return;
                            }
                            const phrase = rawTranscript || reasonArg || 'bye';
                            if (onVoiceEndRequestedRef.current) {
                                onVoiceEndRequestedRef.current({ source: 'tool', phrase, toolCall: call });
                            } else {
                                connectionRef.current?.sendToolResponse(call.id, call.name, {
                                    status: 'ending_call',
                                    instruction: 'Say one warm goodbye sentence in the user language and stop.',
                                });
                                scheduleGracefulDisconnect('voice_ended');
                            }
                            return;
                        }
                        onClientToolCallRef.current?.(
                            rawTranscript ? { ...call, rawUserTranscript: rawTranscript } : call
                        );
                    },
                    onMessage: (msg) => {
                        const update = msg?.sessionResumptionUpdate;
                        const newHandle = update?.newHandle;
                        if (
                            update?.resumable !== false &&
                            typeof newHandle === 'string' &&
                            newHandle.trim()
                        ) {
                            resumptionHandleRef.current = newHandle.trim();
                            connectionRef.current?.updateSetup({ resumptionHandle: resumptionHandleRef.current });
                        }

                        if (msg?.serverContent?.interrupted) {
                            clearPlaybackQueue();
                            pendingModelTurnTextRef.current = '';
                            hasOutputTranscriptionForTurnRef.current = false;
                            scheduleSubtitleFlush(true);
                        }

                        const modelParts = msg?.serverContent?.modelTurn?.parts;
                        if (Array.isArray(modelParts)) {
                            let chunkText = '';
                            for (const part of modelParts) {
                                if (part?.inlineData?.data) {
                                    handleAudioData(part.inlineData.data);
                                }
                                if (typeof part?.text === 'string' && part.text.trim()) {
                                    chunkText += part.text;
                                }
                            }
                            // Only fall back to modelTurn text when spoken outputTranscription hasn't started
                            // for this turn, preventing duplicated subtitles on Gemini Live audio models.
                            if (chunkText.trim() && !hasOutputTranscriptionForTurnRef.current) {
                                pendingModelTurnTextRef.current += chunkText;
                                scheduleSubtitleFlush(false);
                            }
                        }

                        const outTranscription = msg?.serverContent?.outputTranscription?.text;
                        if (typeof outTranscription === 'string' && outTranscription.trim()) {
                            if (!hasOutputTranscriptionForTurnRef.current) {
                                // Promote authoritative spoken audio transcript cleanly over any pre-speech part text
                                hasOutputTranscriptionForTurnRef.current = true;
                                pendingModelTurnTextRef.current = outTranscription;
                            } else if (!pendingModelTurnTextRef.current.endsWith(outTranscription)) {
                                pendingModelTurnTextRef.current = `${pendingModelTurnTextRef.current}${outTranscription}`;
                            }
                            scheduleSubtitleFlush(false);
                        }

                        const inTranscription = msg?.serverContent?.inputTranscription?.text;
                        if (typeof inTranscription === 'string' && inTranscription.trim()) {
                            pendingUserTurnTextRef.current = pendingUserTurnTextRef.current
                                ? `${pendingUserTurnTextRef.current}${inTranscription}`
                                : inTranscription;
                        }

                        if (msg?.serverContent?.turnComplete) {
                            turnCompleteReceivedRef.current = true;
                            scheduleSubtitleFlush(true);
                            const completedUserText = pendingUserTurnTextRef.current.trim();
                            const completedModelText = pendingModelTurnTextRef.current.trim();
                            flushTurnTranscript('user', completedUserText);
                            flushTurnTranscript('model', completedModelText);
                            pendingUserTurnTextRef.current = '';
                            pendingModelTurnTextRef.current = '';
                            hasOutputTranscriptionForTurnRef.current = false;
                            onTurnCompleteRef.current?.({
                                userText: completedUserText,
                                modelText: completedModelText,
                            });
                            setState((s) => (s.activeToolStatus ? { ...s, activeToolStatus: null } : s));
                            if (
                                !gracefulDisconnectRef.current &&
                                completedUserText &&
                                isExplicitVoiceEndIntent(completedUserText)
                            ) {
                                if (onVoiceEndRequestedRef.current) {
                                    onVoiceEndRequestedRef.current({
                                        source: 'transcript',
                                        phrase: completedUserText,
                                    });
                                } else {
                                    scheduleGracefulDisconnect('voice_ended');
                                }
                            }
                            if (activeSourcesRef.current.size === 0) {
                                scheduleSpeakingEnd(TURN_COMPLETE_GRACE_MS);
                            }
                        }
                    },
                    onStatusChange: (status, reason) => {
                        if (status === 'reconnecting') {
                            reconnectCounterRef.current += 1;
                            // Preserve AudioContext + Mic + transcript across seamless reconnects/rollovers
                            setState((s) => ({
                                ...s,
                                status: 'reconnecting',
                                isReconnecting: true,
                                reconnectAttempt: reconnectCounterRef.current,
                                activeToolStatus: null,
                            }));
                            return;
                        }
                        if (status === 'disconnected') {
                            clearPendingRollover();
                            clearGracefulDisconnect();
                            hasEverConnectedInSessionRef.current = false;
                            pendingReconnectMetaRef.current = null;
                            flushTurnTranscript('user', pendingUserTurnTextRef.current);
                            flushTurnTranscript('model', pendingModelTurnTextRef.current);
                            pendingUserTurnTextRef.current = '';
                            pendingModelTurnTextRef.current = '';
                            teardownAudio();
                            if (typeof window !== 'undefined') {
                                window.setTimeout(() => {
                                    window.dispatchEvent(new CustomEvent('mindflow:ai-quota-changed'));
                                }, 800);
                            }
                        }
                        setState((s) => ({
                            ...s,
                            status,
                            isReconnecting: false,
                            reconnectAttempt: 0,
                            lastDisconnectReason:
                                status === 'disconnected' ? reason || s.lastDisconnectReason || null : s.lastDisconnectReason,
                            isSpeaking: status === 'connected' ? s.isSpeaking : false,
                            agentState: status === 'connected' ? 'listening' : 'idle',
                            activeToolStatus: status === 'connected' ? s.activeToolStatus : null,
                            quotaWarningSeconds: status === 'connected' ? s.quotaWarningSeconds : null,
                            error:
                                status === 'connected'
                                    ? null
                                    : s.error || (reason && reason !== 'Network disconnect' ? reason : null),
                        }));
                        if (status === 'connected') {
                            const reconnectMeta = pendingReconnectMetaRef.current;
                            if (reconnectMeta) {
                                pendingReconnectMetaRef.current = null;
                                onReconnectedRef.current?.(reconnectMeta);
                            } else if (!hasEverConnectedInSessionRef.current) {
                                hasEverConnectedInSessionRef.current = true;
                                if (pendingGreetingRef.current) {
                                    const prompt = pendingGreetingRef.current;
                                    pendingGreetingRef.current = null;
                                    connectionRef.current?.sendTextMessage(prompt);
                                }
                            }
                        }
                    },
                    onError: (err, meta) => {
                        setState((s) => ({
                            ...s,
                            error: err,
                            errorCode: meta?.code ?? null,
                            errorResetAt: meta?.resetAt ?? s.errorResetAt,
                            remainingSeconds:
                                typeof meta?.remainingSeconds === 'number'
                                    ? meta.remainingSeconds
                                    : s.remainingSeconds,
                        }));
                        if (typeof window !== 'undefined') {
                            window.dispatchEvent(new CustomEvent('mindflow:ai-quota-changed'));
                        }
                    },
                });

                await connectionRef.current.connect();
            } catch (e: unknown) {
                teardownAudio();
                const message = e instanceof Error ? e.message : 'Unable to start voice session';
                setState((s) => ({
                    ...s,
                    error: message,
                    status: 'disconnected',
                    userAnalyser: null,
                    aiAnalyser: null,
                    activeToolStatus: null,
                }));
            }
        },
        [
            clearGracefulDisconnect,
            clearPendingRollover,
            clearPlaybackQueue,
            executePendingRollover,
            flushTurnTranscript,
            handleAudioData,
            handleCapturedFloatBuffer,
            scheduleGracefulDisconnect,
            scheduleSpeakingEnd,
            scheduleSubtitleFlush,
            teardownAudio,
        ]
    );

    const disconnect = useCallback(
        (reason?: string) => {
            clearPendingRollover();
            clearGracefulDisconnect();
            pendingGreetingRef.current = null;
            resumptionHandleRef.current = null;
            hasEverConnectedInSessionRef.current = false;
            reconnectCounterRef.current = 0;
            pendingReconnectMetaRef.current = null;
            connectionRef.current?.disconnect(reason);
            connectionRef.current = null;
            teardownAudio();
            setState((s) => ({
                ...s,
                status: 'disconnected',
                isReconnecting: false,
                reconnectAttempt: 0,
                lastDisconnectReason: reason ?? s.lastDisconnectReason,
                isSpeaking: false,
                agentState: 'idle',
                userAnalyser: null,
                aiAnalyser: null,
                activeToolStatus: null,
            }));
        },
        [clearGracefulDisconnect, clearPendingRollover, teardownAudio]
    );

    const toggleMute = useCallback(() => {
        const nextMuted = !isMutedRef.current;
        isMutedRef.current = nextMuted;
        mediaStreamRef.current?.getAudioTracks().forEach((track) => {
            track.enabled = !nextMuted;
        });
        if (nextMuted) {
            audioVolumeRef.current = 0;
        }
        setState((s) => ({ ...s, isMuted: nextMuted }));
    }, []);

    const sendMessage = useCallback((text: string) => {
        connectionRef.current?.sendTextMessage(text);
    }, []);

    const sendToolResponse = useCallback((id: string, name: string, response: Record<string, any>) => {
        connectionRef.current?.sendToolResponse(id, name, response);
    }, []);

    useEffect(() => {
        return () => {
            clearPendingRollover();
            clearGracefulDisconnect();
            connectionRef.current?.disconnect('page_exit');
            teardownAudio();
        };
    }, [clearGracefulDisconnect, clearPendingRollover, teardownAudio]);

    return {
        ...state,
        transcript,
        audioVolumeRef,
        connect,
        disconnect,
        scheduleGracefulDisconnect,
        toggleMute,
        sendMessage,
        sendToolResponse,
        setSpeechRate,
    };
}
