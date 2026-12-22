import { useState, useEffect, useCallback, useRef } from 'react';
import { useLiveSession } from '../../ai/live/useLiveSession';
import type { MindyThinkingMode } from '../../ai/live/LiveConnection';
import { sanitizeCustomInstructions } from '../config/crewPersonas';
import { sanitizeVoiceSpeed, type VoiceSpeed } from './audio-helpers';

export type VoicePersonality = 'Aoede' | 'Puck' | 'Fenrir' | 'Kore' | 'Charon';

/** Mindy is a girl — default & allowed Gemini Live voices are female (supported by Cloudflare & Render proxies). */
export const FEMALE_VOICES: VoicePersonality[] = ['Aoede', 'Kore'];

export const MINDY_DEFAULT_VOICE: VoicePersonality = 'Aoede';

export function sanitizeMindyVoice(voice?: string | null): VoicePersonality {
    if (voice && FEMALE_VOICES.includes(voice as VoicePersonality)) {
        return voice as VoicePersonality;
    }
    return MINDY_DEFAULT_VOICE;
}

export function sanitizeMindyThinkingMode(mode?: string | null): MindyThinkingMode {
    const normalized = String(mode ?? '').trim().toLowerCase();
    if (normalized === 'low' || normalized === 'high') return normalized;
    return 'off';
}

export interface ChatMessage {
    role: 'user' | 'model';
    text: string;
    timestamp: number;
}

const VOICE_STORAGE_KEY = 'mindflow_ai_voice_personality';
const SPEED_STORAGE_KEY = 'mindflow_ai_voice_speed';
const THINKING_STORAGE_KEY = 'mindflow_ai_thinking_mode';
const CUSTOM_INSTRUCTIONS_STORAGE_KEY = 'mindflow_ai_custom_instructions';

export interface LiveConnectOverrides {
    speed?: VoiceSpeed;
    thinkingMode?: MindyThinkingMode;
}

export function useLiveAPI() {
    const {
        status,
        error,
        audioVolume,
        audioVolumeRef,
        agentState,
        isMuted,
        currentSubtitle,
        userAnalyser,
        aiAnalyser,
        activeModel,
        activeBackend,
        connectionLatencyMs,
        activeToolStatus,
        transcript: sessionTranscript,
        connect,
        disconnect,
        toggleMute,
        sendMessage,
        setSpeechRate,
    } = useLiveSession();

    const wasConnectedRef = useRef(false);
    useEffect(() => {
        if (status === 'connected') {
            wasConnectedRef.current = true;
        } else if (status === 'connecting') {
            wasConnectedRef.current = false;
        }
    }, [status]);

    const connectionState: 'idle' | 'connecting' | 'connected' | 'error' | 'disconnected' =
        status === 'disconnected'
            ? error
                ? 'error'
                : wasConnectedRef.current
                  ? 'disconnected'
                  : 'idle'
            : status;

    const [manualTranscript, setManualTranscript] = useState<ChatMessage[]>([]);
    const [errorMsg, setErrorMsg] = useState<string | null>(error);
    const [voiceName, setVoiceName] = useState<VoicePersonality>(() => {
        try {
            return sanitizeMindyVoice(localStorage.getItem(VOICE_STORAGE_KEY));
        } catch {}
        return MINDY_DEFAULT_VOICE;
    });
    const [voiceSpeed, setVoiceSpeed] = useState<VoiceSpeed>(() => {
        try {
            return sanitizeVoiceSpeed(localStorage.getItem(SPEED_STORAGE_KEY));
        } catch {}
        return 1.0;
    });
    const [thinkingMode, setThinkingMode] = useState<MindyThinkingMode>(() => {
        try {
            return sanitizeMindyThinkingMode(localStorage.getItem(THINKING_STORAGE_KEY));
        } catch {}
        return 'off';
    });
    const [customInstructions, setCustomInstructions] = useState<string>(() => {
        try {
            return sanitizeCustomInstructions(localStorage.getItem(CUSTOM_INSTRUCTIONS_STORAGE_KEY));
        } catch {}
        return '';
    });

    useEffect(() => {
        setErrorMsg(error);
    }, [error]);

    useEffect(() => {
        setSpeechRate(voiceSpeed);
    }, [setSpeechRate, voiceSpeed]);

    const changeVoice = useCallback((v: VoicePersonality) => {
        const safeVoice = sanitizeMindyVoice(v);
        setVoiceName(safeVoice);
        try {
            localStorage.setItem(VOICE_STORAGE_KEY, safeVoice);
        } catch {}
    }, []);

    const changeVoiceSpeed = useCallback(
        (speed: VoiceSpeed) => {
            const safeSpeed = sanitizeVoiceSpeed(speed);
            setVoiceSpeed(safeSpeed);
            setSpeechRate(safeSpeed);
            try {
                localStorage.setItem(SPEED_STORAGE_KEY, String(safeSpeed));
            } catch {}
        },
        [setSpeechRate]
    );

    const changeThinkingMode = useCallback((mode: MindyThinkingMode) => {
        const safeMode = sanitizeMindyThinkingMode(mode);
        setThinkingMode(safeMode);
        try {
            localStorage.setItem(THINKING_STORAGE_KEY, safeMode);
        } catch {}
    }, []);

    const changeCustomInstructions = useCallback((raw: string) => {
        // Keep typing fluid while capping at 250 chars; full injection sanitization runs on connect
        const capped = raw.slice(0, 250);
        setCustomInstructions(capped);
        try {
            localStorage.setItem(CUSTOM_INSTRUCTIONS_STORAGE_KEY, sanitizeCustomInstructions(capped));
        } catch {}
    }, []);

    const connectToGemini = useCallback(
        async (sysPrompt?: string, voice?: VoicePersonality, overrides?: LiveConnectOverrides) => {
            const chosenVoice = sanitizeMindyVoice(voice || voiceName);
            if (chosenVoice !== voiceName) {
                changeVoice(chosenVoice);
            }
            const chosenSpeed = sanitizeVoiceSpeed(overrides?.speed ?? voiceSpeed);
            const chosenThinking = sanitizeMindyThinkingMode(overrides?.thinkingMode ?? thinkingMode);

            wasConnectedRef.current = false;
            setManualTranscript([]);
            await connect({
                voiceName: chosenVoice,
                systemInstruction: sysPrompt,
                speechRate: chosenSpeed,
                thinkingMode: chosenThinking,
                enableSearch: chosenThinking === 'off',
                initialGreetingPrompt: sysPrompt
                    ? 'The user just tapped Talk to Mindy after your welcome animation. Say one warm, energetic South-Delhi-style Hinglish line (like "Haan bolo, main sun rahi hoon! Aaj kya discuss karein?" using feminine Hindi grammar) and wait for their question.'
                    : undefined,
            });
        },
        [voiceName, voiceSpeed, thinkingMode, changeVoice, connect]
    );

    const disconnectFromGemini = useCallback(() => {
        disconnect();
    }, [disconnect]);

    const sendTextMessage = useCallback(
        (text: string) => {
            setManualTranscript((prev) => [...prev, { role: 'user', text, timestamp: Date.now() }]);
            sendMessage(text);
        },
        [sendMessage]
    );

    const combinedTranscript =
        sessionTranscript.length > 0 ? sessionTranscript : manualTranscript;

    return {
        connectionState,
        agentState: agentState === 'thinking' ? 'listening' : agentState,
        errorMsg,
        volume: audioVolume,
        audioVolumeRef,
        transcript: combinedTranscript,
        connect: connectToGemini,
        disconnect: disconnectFromGemini,
        connectToGemini,
        disconnectFromGemini,
        sendTextMessage,
        isMicMuted: isMuted,
        toggleMic: toggleMute,
        userAnalyser,
        aiAnalyser,
        isMuted,
        voiceName,
        voiceSpeed,
        thinkingMode,
        customInstructions,
        activeToolStatus,
        currentSubtitle,
        activeModel,
        activeBackend,
        connectionLatencyMs,
        toggleMute,
        changeVoice,
        changeVoiceSpeed,
        changeThinkingMode,
        changeCustomInstructions,
    };
}
