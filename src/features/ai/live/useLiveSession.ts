import { useState, useRef, useCallback, useEffect } from 'react';
import { LiveConnection } from './LiveConnection';
import {
    arrayBufferToBase64,
    floatTo16BitPCM,
    base64ToUint8Array,
    AudioRecorderWorkletCode,
} from '../talk/audio-helpers';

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
    });
    const [transcript, setTranscript] = useState<LiveTranscriptItem[]>([]);

    const connectionRef = useRef<LiveConnection | null>(null);
    const audioContextRef = useRef<AudioContext | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
    const workletNodeRef = useRef<AudioWorkletNode | null>(null);
    const scriptFallbackRef = useRef<ScriptProcessorNode | null>(null);
    const workletBlobUrlRef = useRef<string | null>(null);
    const userAnalyserRef = useRef<AnalyserNode | null>(null);
    const aiAnalyserRef = useRef<AnalyserNode | null>(null);
    const audioVolumeRef = useRef<number>(0);
    const isMutedRef = useRef<boolean>(false);
    const pendingPromptRef = useRef<string | null>(null);

    // Audio Playback
    const playbackQueueRef = useRef<AudioBuffer[]>([]);
    const isPlayingRef = useRef(false);

    const playNextAudio = useCallback(() => {
        if (playbackQueueRef.current.length === 0) {
            isPlayingRef.current = false;
            setState((s) => ({ ...s, isSpeaking: false, agentState: s.status === 'connected' ? 'listening' : 'idle' }));
            return;
        }

        isPlayingRef.current = true;
        setState((s) => (s.agentState === 'speaking' ? s : { ...s, isSpeaking: true, agentState: 'speaking' }));

        const audioCtx = audioContextRef.current;
        if (!audioCtx || audioCtx.state === 'closed') return;

        const buffer = playbackQueueRef.current.shift()!;
        const source = audioCtx.createBufferSource();
        source.buffer = buffer;

        if (aiAnalyserRef.current) {
            source.connect(aiAnalyserRef.current);
            aiAnalyserRef.current.connect(audioCtx.destination);
        } else {
            source.connect(audioCtx.destination);
        }

        source.onended = () => {
            playNextAudio();
        };

        source.start();
    }, []);

    const handleAudioData = useCallback((base64Data: string) => {
        const audioCtx = audioContextRef.current;
        if (!audioCtx || audioCtx.state === 'closed') return;

        try {
            const pcmData = base64ToUint8Array(base64Data);
            const int16Array = new Int16Array(pcmData.buffer, pcmData.byteOffset, Math.floor(pcmData.length / 2));

            const float32Array = new Float32Array(int16Array.length);
            for (let i = 0; i < int16Array.length; i++) {
                float32Array[i] = int16Array[i] / 32768.0;
            }

            const audioBuffer = audioCtx.createBuffer(1, float32Array.length, 24000);
            audioBuffer.getChannelData(0).set(float32Array);

            playbackQueueRef.current.push(audioBuffer);
            if (!isPlayingRef.current) {
                playNextAudio();
            }
        } catch (e) {
            console.error('Audio playback error', e);
        }
    }, [playNextAudio]);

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

        if (rms > 0.015 && !isPlayingRef.current) {
            setState((s) => (s.agentState === 'listening' ? s : { ...s, agentState: 'listening' }));
        }

        if (connectionRef.current?.status === 'connected') {
            const pcm16Buffer = floatTo16BitPCM(inputData);
            connectionRef.current.sendAudioChunk(arrayBufferToBase64(pcm16Buffer));
        }
    }, []);

    const teardownAudio = useCallback(() => {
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
        playbackQueueRef.current = [];
        isPlayingRef.current = false;
        audioVolumeRef.current = 0;
        if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
            audioContextRef.current.close().catch(() => {});
        }
        audioContextRef.current = null;
    }, []);

    const connect = useCallback(async (initialSystemContext?: string) => {
        pendingPromptRef.current = initialSystemContext ?? null;
        setState((s) => ({
            ...s,
            error: null,
            status: 'connecting',
            currentSubtitle: '',
        }));

        try {
            const AudioCtxCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            const audioCtx = new AudioCtxCtor({ sampleRate: 16000 });
            audioContextRef.current = audioCtx;
            await audioCtx.resume();

            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: true,
                },
            });
            mediaStreamRef.current = stream;

            // Respect current mute preference immediately
            stream.getAudioTracks().forEach((track) => {
                track.enabled = !isMutedRef.current;
            });

            const sourceNode = audioCtx.createMediaStreamSource(stream);
            sourceNodeRef.current = sourceNode;

            // Real AnalyserNodes for 3D Avatar Formant Lip-Sync & Audio Visualizer
            const userAnalyser = audioCtx.createAnalyser();
            userAnalyser.fftSize = 256;
            userAnalyser.smoothingTimeConstant = 0.78;
            userAnalyserRef.current = userAnalyser;

            const aiAnalyser = audioCtx.createAnalyser();
            aiAnalyser.fftSize = 256;
            aiAnalyser.smoothingTimeConstant = 0.76;
            aiAnalyserRef.current = aiAnalyser;

            sourceNode.connect(userAnalyser);

            // Off-main-thread AudioWorkletNode (Perf #16), with safe ScriptProcessor fallback for legacy WebViews
            let workletReady = false;
            if (audioCtx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
                try {
                    const blob = new Blob([AudioRecorderWorkletCode], { type: 'application/javascript' });
                    const workletUrl = URL.createObjectURL(blob);
                    workletBlobUrlRef.current = workletUrl;
                    await audioCtx.audioWorklet.addModule(workletUrl);
                    const workletNode = new AudioWorkletNode(audioCtx, 'recorder-worklet');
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

            if (!workletReady && typeof audioCtx.createScriptProcessor === 'function') {
                const processor = audioCtx.createScriptProcessor(4096, 1, 1);
                processor.onaudioprocess = (e) => {
                    handleCapturedFloatBuffer(e.inputBuffer.getChannelData(0));
                };
                sourceNode.connect(processor);
                processor.connect(audioCtx.destination);
                scriptFallbackRef.current = processor;
            }

            setState((s) => ({
                ...s,
                userAnalyser,
                aiAnalyser,
            }));

            connectionRef.current = new LiveConnection({
                onMessage: (msg) => {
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
                            const cleaned = chunkText.trim();
                            setState((s) => ({ ...s, currentSubtitle: cleaned }));
                            setTranscript((prev) => [
                                ...prev.slice(-40),
                                { role: 'model', text: cleaned, timestamp: Date.now() },
                            ]);
                        }
                    }

                    const outTranscription = msg?.serverContent?.outputTranscription?.text;
                    if (typeof outTranscription === 'string' && outTranscription.trim()) {
                        const text = outTranscription.trim();
                        setState((s) => ({ ...s, currentSubtitle: text }));
                    }

                    const inTranscription = msg?.serverContent?.inputTranscription?.text;
                    if (typeof inTranscription === 'string' && inTranscription.trim()) {
                        const text = inTranscription.trim();
                        setTranscript((prev) => [
                            ...prev.slice(-40),
                            { role: 'user', text, timestamp: Date.now() },
                        ]);
                    }
                },
                onStatusChange: (status, reason) => {
                    setState((s) => ({
                        ...s,
                        status,
                        agentState: status === 'connected' ? 'listening' : 'idle',
                        error: reason || (status === 'connected' ? null : s.error),
                    }));
                    if (status === 'connected' && pendingPromptRef.current) {
                        const prompt = pendingPromptRef.current;
                        pendingPromptRef.current = null;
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
    }, [handleAudioData, handleCapturedFloatBuffer, teardownAudio]);

    const disconnect = useCallback(() => {
        pendingPromptRef.current = null;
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
