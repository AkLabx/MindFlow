import { useState, useRef, useCallback, useEffect } from 'react';
import { LiveConnection } from './LiveConnection';
import {
    arrayBufferToBase64,
    floatTo16BitPCM,
    base64ToUint8Array,
    AudioRecorderWorkletCode,
} from '../talk/audio-helpers';

export const TARGET_CAPTURE_SAMPLE_RATE = 16000;
export const OUTPUT_PLAYBACK_SAMPLE_RATE = 24000;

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

export interface LiveConnectOptions {
    voiceName?: string;
    systemInstruction?: string;
    initialGreetingPrompt?: string;
    proxyUrl?: string;
}

export interface LiveSessionState {
    status: 'disconnected' | 'connecting' | 'connected';
    error: string | null;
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
}

export interface LiveTranscriptItem {
    role: 'user' | 'model';
    text: string;
    timestamp: number;
}

export function useLiveSession() {
    const [state, setState] = useState<LiveSessionState>({
        status: 'disconnected',
        error: null,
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
    const pendingGreetingRef = useRef<string | null>(null);
    const resumptionHandleRef = useRef<string | null>(null);

    const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
    const nextStartTimeRef = useRef<number>(0);
    const pendingUserTurnTextRef = useRef<string>('');
    const pendingModelTurnTextRef = useRef<string>('');

    const clearPlaybackQueue = useCallback(() => {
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
    }, []);

    const handleAudioData = useCallback((base64Data: string) => {
        const playbackCtx = playbackCtxRef.current;
        if (!playbackCtx || playbackCtx.state === 'closed') return;

        try {
            if (playbackCtx.state === 'suspended') {
                void playbackCtx.resume();
            }

            const pcmData = base64ToUint8Array(base64Data);
            const sampleCount = Math.floor(pcmData.length / 2);
            if (sampleCount <= 0) return;

            const int16Array = new Int16Array(pcmData.buffer, pcmData.byteOffset, sampleCount);
            const float32Array = new Float32Array(sampleCount);
            for (let i = 0; i < sampleCount; i++) {
                float32Array[i] = int16Array[i] / 32768.0;
            }

            const audioBuffer = playbackCtx.createBuffer(1, float32Array.length, OUTPUT_PLAYBACK_SAMPLE_RATE);
            audioBuffer.getChannelData(0).set(float32Array);

            const source = playbackCtx.createBufferSource();
            source.buffer = audioBuffer;

            if (aiAnalyserRef.current) {
                source.connect(aiAnalyserRef.current);
            } else {
                source.connect(playbackCtx.destination);
            }

            const startAt = Math.max(playbackCtx.currentTime + 0.015, nextStartTimeRef.current);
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
                    nextStartTimeRef.current = 0;
                    setState((s) => ({
                        ...s,
                        isSpeaking: false,
                        agentState: connectionRef.current?.status === 'connected' ? 'listening' : 'idle',
                    }));
                }
            };

            source.start(startAt);
        } catch (e) {
            console.error('Audio playback error', e);
        }
    }, []);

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

        if (rms > 0.015 && activeSourcesRef.current.size === 0) {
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
    }, [clearPlaybackQueue]);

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

    const connect = useCallback(
        async (contextOrOptions?: string | LiveConnectOptions) => {
            const options: LiveConnectOptions =
                typeof contextOrOptions === 'string'
                    ? {
                          initialGreetingPrompt: contextOrOptions,
                      }
                    : contextOrOptions || {};

            pendingGreetingRef.current = options.initialGreetingPrompt?.trim() || null;
            pendingUserTurnTextRef.current = '';
            pendingModelTurnTextRef.current = '';

            setTranscript([]);
            setState((s) => ({
                ...s,
                error: null,
                status: 'connecting',
                currentSubtitle: '',
                activeModel: null,
                activeBackend: null,
                connectionLatencyMs: null,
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
                aiAnalyser.smoothingTimeConstant = 0.76;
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

                connectionRef.current = new LiveConnection({
                    proxyUrl: options.proxyUrl,
                    setup: {
                        voiceName: options.voiceName,
                        systemInstruction: options.systemInstruction,
                        resumptionHandle: resumptionHandleRef.current || undefined,
                    },
                    onConnectedMeta: (meta) => {
                        setState((s) => ({
                            ...s,
                            activeModel: meta.model ?? s.activeModel,
                            activeBackend: meta.backend ?? s.activeBackend,
                            connectionLatencyMs:
                                typeof meta.latencyMs === 'number' ? meta.latencyMs : s.connectionLatencyMs,
                        }));
                    },
                    onMessage: (msg) => {
                        const newHandle = msg?.sessionResumptionUpdate?.newHandle;
                        if (typeof newHandle === 'string' && newHandle.trim()) {
                            resumptionHandleRef.current = newHandle.trim();
                            connectionRef.current?.updateSetup({ resumptionHandle: resumptionHandleRef.current });
                        }

                        if (msg?.serverContent?.interrupted) {
                            clearPlaybackQueue();
                            pendingModelTurnTextRef.current = '';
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
                            if (chunkText.trim()) {
                                pendingModelTurnTextRef.current += chunkText;
                                const cleaned = pendingModelTurnTextRef.current.trim();
                                setState((s) => ({ ...s, currentSubtitle: cleaned }));
                            }
                        }

                        const outTranscription = msg?.serverContent?.outputTranscription?.text;
                        if (typeof outTranscription === 'string' && outTranscription.trim()) {
                            pendingModelTurnTextRef.current = pendingModelTurnTextRef.current
                                ? `${pendingModelTurnTextRef.current}${outTranscription}`
                                : outTranscription;
                            const cleaned = pendingModelTurnTextRef.current.trim();
                            setState((s) => ({ ...s, currentSubtitle: cleaned }));
                        }

                        const inTranscription = msg?.serverContent?.inputTranscription?.text;
                        if (typeof inTranscription === 'string' && inTranscription.trim()) {
                            pendingUserTurnTextRef.current = pendingUserTurnTextRef.current
                                ? `${pendingUserTurnTextRef.current}${inTranscription}`
                                : inTranscription;
                        }

                        if (msg?.serverContent?.turnComplete) {
                            flushTurnTranscript('user', pendingUserTurnTextRef.current);
                            flushTurnTranscript('model', pendingModelTurnTextRef.current);
                            pendingUserTurnTextRef.current = '';
                            pendingModelTurnTextRef.current = '';
                        }
                    },
                    onStatusChange: (status, reason) => {
                        if (status === 'disconnected') {
                            flushTurnTranscript('user', pendingUserTurnTextRef.current);
                            flushTurnTranscript('model', pendingModelTurnTextRef.current);
                            pendingUserTurnTextRef.current = '';
                            pendingModelTurnTextRef.current = '';
                            teardownAudio();
                        }
                        setState((s) => ({
                            ...s,
                            status,
                            isSpeaking: status === 'connected' ? s.isSpeaking : false,
                            agentState: status === 'connected' ? 'listening' : 'idle',
                            error: status === 'connected' ? null : s.error || (reason && reason !== 'Network disconnect' ? reason : null),
                        }));
                        if (status === 'connected' && pendingGreetingRef.current) {
                            const prompt = pendingGreetingRef.current;
                            pendingGreetingRef.current = null;
                            connectionRef.current?.sendTextMessage(prompt);
                        }
                    },
                    onError: (err) => {
                        setState((s) => ({ ...s, error: err }));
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
                }));
            }
        },
        [clearPlaybackQueue, flushTurnTranscript, handleAudioData, handleCapturedFloatBuffer, teardownAudio]
    );

    const disconnect = useCallback(() => {
        pendingGreetingRef.current = null;
        resumptionHandleRef.current = null;
        connectionRef.current?.disconnect();
        connectionRef.current = null;
        teardownAudio();
        setState((s) => ({
            ...s,
            status: 'disconnected',
            isSpeaking: false,
            agentState: 'idle',
            userAnalyser: null,
            aiAnalyser: null,
        }));
    }, [teardownAudio]);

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

    useEffect(() => {
        return () => {
            connectionRef.current?.disconnect();
            teardownAudio();
        };
    }, [teardownAudio]);

    return {
        ...state,
        transcript,
        audioVolumeRef,
        connect,
        disconnect,
        toggleMute,
        sendMessage,
    };
}
