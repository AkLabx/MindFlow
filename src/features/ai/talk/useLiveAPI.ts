import { useState, useEffect, useCallback, useRef } from 'react';
import { useLiveSession, type VoiceEndRequestPayload } from '../../ai/live/useLiveSession';
import type {
    LiveClientToolCall,
    MindyPreferredModel,
    MindyThinkingMode,
} from '../../ai/live/LiveConnection';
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

export const MINDY_PREFERRED_MODEL_OPTIONS: Array<{
    value: MindyPreferredModel;
    label: string;
    caption: string;
    badge?: string;
}> = [
    { value: 'auto', label: 'Auto (Recommended)', caption: 'Smart failover chain', badge: 'Default' },
    { value: 'gemini-4-live', label: 'Gemini 4 Live', caption: 'Fastest & smartest voice' },
    { value: 'gemini-3.8-live', label: 'Gemini 3.8 Live', caption: 'Balanced live fallback' },
    {
        value: 'gemini-2.5-flash-native-audio-preview-12-2025',
        label: 'Gemini 2.5 Native',
        caption: 'Native audio + Google Search',
        badge: 'Search',
    },
];

export function sanitizeMindyPreferredModel(model?: string | null): MindyPreferredModel {
    const normalized = String(model ?? '').trim();
    if (
        normalized === 'gemini-4-live' ||
        normalized === 'gemini-3.8-live' ||
        normalized === 'gemini-2.5-flash-native-audio-preview-12-2025'
    ) {
        return normalized;
    }
    return 'auto';
}

export interface ChatMessage {
    role: 'user' | 'model';
    text: string;
    timestamp: number;
}

const VOICE_STORAGE_KEY = 'mindflow_ai_voice_personality';
const SPEED_STORAGE_KEY = 'mindflow_ai_voice_speed';
const THINKING_STORAGE_KEY = 'mindflow_ai_thinking_mode';
const PREFERRED_MODEL_STORAGE_KEY = 'mindflow_ai_live_preferred_model';
const CUSTOM_INSTRUCTIONS_STORAGE_KEY = 'mindflow_ai_custom_instructions';

export interface LiveConnectOverrides {
    speed?: VoiceSpeed;
    thinkingMode?: MindyThinkingMode;
    preferredModel?: MindyPreferredModel;
    enableSearch?: boolean;
    enableVivaTool?: boolean;
    enableEndCallTool?: boolean;
    initialGreetingPrompt?: string;
    onClientToolCall?: (call: LiveClientToolCall) => void;
    onTurnComplete?: (payload: { userText: string; modelText: string }) => void;
    onReconnected?: (meta: { resumed: boolean; reconnectCount: number }) => void;
    onVoiceEndRequested?: (payload: VoiceEndRequestPayload) => void;
}

export function useLiveAPI() {
    const {
        status,
        isReconnecting,
        reconnectAttempt,
        lastDisconnectReason,
        error,
        errorCode,
        errorResetAt,
        remainingSeconds,
        quotaWarningSeconds,
        isSpeaking,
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
        scheduleGracefulDisconnect,
        toggleMute,
        sendMessage,
        sendToolResponse,
        setSpeechRate,
    } = useLiveSession();

    const wasConnectedRef = useRef(false);
    useEffect(() => {
        if (status === 'connected' || status === 'reconnecting') {
            wasConnectedRef.current = true;
        } else if (status === 'connecting') {
            wasConnectedRef.current = false;
        }
    }, [status]);

    const connectionState: 'idle' | 'connecting' | 'connected' | 'error' | 'disconnected' =
        status === 'reconnecting'
            ? 'connected'
            : status === 'disconnected'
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
    const [preferredModel, setPreferredModel] = useState<MindyPreferredModel>(() => {
        try {
            return sanitizeMindyPreferredModel(localStorage.getItem(PREFERRED_MODEL_STORAGE_KEY));
        } catch {}
        return 'auto';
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

    const changePreferredModel = useCallback((model: MindyPreferredModel) => {
        const safeModel = sanitizeMindyPreferredModel(model);
        setPreferredModel(safeModel);
        try {
            localStorage.setItem(PREFERRED_MODEL_STORAGE_KEY, safeModel);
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
            const chosenModel = sanitizeMindyPreferredModel(overrides?.preferredModel ?? preferredModel);

            wasConnectedRef.current = false;
            setManualTranscript([]);
            await connect({
                voiceName: chosenVoice,
                systemInstruction: sysPrompt,
                speechRate: chosenSpeed,
                thinkingMode: chosenThinking,
                preferredModel: chosenModel,
                enableSearch: overrides?.enableSearch ?? chosenThinking === 'off',
                enableVivaTool: Boolean(overrides?.enableVivaTool),
                enableEndCallTool: overrides?.enableEndCallTool ?? true,
                onClientToolCall: overrides?.onClientToolCall,
                onTurnComplete: overrides?.onTurnComplete,
                onReconnected: overrides?.onReconnected,
                onVoiceEndRequested: overrides?.onVoiceEndRequested,
                initialGreetingPrompt:
                    overrides?.initialGreetingPrompt !== undefined
                        ? overrides.initialGreetingPrompt
                        : sysPrompt
                          ? 'The user just tapped Talk to Mindy after your welcome animation. Say one warm, energetic South-Delhi-style Hinglish line (like "Haan bolo, main sun rahi hoon! Aaj kya discuss karein?" using feminine Hindi grammar) and wait for their question.'
                          : undefined,
            });
        },
        [voiceName, voiceSpeed, thinkingMode, preferredModel, changeVoice, connect]
    );

    const disconnectFromGemini = useCallback(
        (reason?: string) => {
            disconnect(reason);
        },
        [disconnect]
    );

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
        isReconnecting,
        reconnectAttempt,
        lastDisconnectReason,
        agentState: agentState === 'thinking' ? 'listening' : agentState,
        isSpeaking,
        errorMsg,
        errorCode,
        errorResetAt,
        remainingSeconds,
        quotaWarningSeconds,
        volume: audioVolume,
        audioVolumeRef,
        transcript: combinedTranscript,
        connect: connectToGemini,
        disconnect: disconnectFromGemini,
        scheduleGracefulDisconnect,
        connectToGemini,
        disconnectFromGemini,
        sendTextMessage,
        sendToolResponse,
        isMicMuted: isMuted,
        toggleMic: toggleMute,
        userAnalyser,
        aiAnalyser,
        isMuted,
        voiceName,
        voiceSpeed,
        thinkingMode,
        preferredModel,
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
        changePreferredModel,
        changeCustomInstructions,
    };
}
