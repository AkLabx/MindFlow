import { useState, useEffect, useCallback, useRef } from 'react';
import { useLiveSession } from '../../ai/live/useLiveSession';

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

export interface ChatMessage {
    role: 'user' | 'model';
    text: string;
    timestamp: number;
}

const VOICE_STORAGE_KEY = 'mindflow_ai_voice_personality';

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
        transcript: sessionTranscript,
        connect,
        disconnect,
        toggleMute,
        sendMessage,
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
            const saved = localStorage.getItem(VOICE_STORAGE_KEY);
            return sanitizeMindyVoice(saved);
        } catch {}
        return MINDY_DEFAULT_VOICE;
    });

    useEffect(() => {
        setErrorMsg(error);
    }, [error]);

    const changeVoice = useCallback((v: VoicePersonality) => {
        const safeVoice = sanitizeMindyVoice(v);
        setVoiceName(safeVoice);
        try {
            localStorage.setItem(VOICE_STORAGE_KEY, safeVoice);
        } catch {}
    }, []);

    const connectToGemini = useCallback(
        async (sysPrompt?: string, voice?: VoicePersonality) => {
            const chosenVoice = sanitizeMindyVoice(voice || voiceName);
            if (chosenVoice !== voiceName) {
                changeVoice(chosenVoice);
            }
            wasConnectedRef.current = false;
            setManualTranscript([]);
            await connect({
                voiceName: chosenVoice,
                systemInstruction: sysPrompt,
                initialGreetingPrompt: sysPrompt
                    ? 'Greet the user with ONE super short, warm, casual South-Delhi-style Hindi/Hinglish line (6 to 10 words max, e.g. "Hii yaar! Main Mindy, batao aaj kya padhna hai?" using feminine Hindi grammar only). Do NOT speak pure formal Hindi or full English, and stop right there so the user can talk!'
                    : undefined,
            });
        },
        [voiceName, changeVoice, connect]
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
        currentSubtitle,
        activeModel,
        activeBackend,
        connectionLatencyMs,
        toggleMute,
        changeVoice,
    };
}
