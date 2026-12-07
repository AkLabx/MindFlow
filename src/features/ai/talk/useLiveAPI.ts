import { useState, useEffect, useCallback } from 'react';
import { useLiveSession } from '../../ai/live/useLiveSession';

export type VoicePersonality = 'Aoede' | 'Puck' | 'Fenrir' | 'Kore' | 'Charon';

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
        transcript: sessionTranscript,
        connect,
        disconnect,
        toggleMute,
        sendMessage,
    } = useLiveSession();

    const connectionState = status === 'disconnected' ? (error ? 'error' : 'idle') : status;
    const [manualTranscript, setManualTranscript] = useState<ChatMessage[]>([]);
    const [errorMsg, setErrorMsg] = useState<string | null>(error);
    const [voiceName, setVoiceName] = useState<VoicePersonality>(() => {
        try {
            const saved = localStorage.getItem(VOICE_STORAGE_KEY) as VoicePersonality | null;
            if (saved && ['Aoede', 'Puck', 'Fenrir', 'Kore', 'Charon'].includes(saved)) {
                return saved;
            }
        } catch {}
        return 'Aoede';
    });

    useEffect(() => {
        setErrorMsg(error);
    }, [error]);

    const changeVoice = useCallback((v: VoicePersonality) => {
        setVoiceName(v);
        try {
            localStorage.setItem(VOICE_STORAGE_KEY, v);
        } catch {}
    }, []);

    const connectToGemini = useCallback(async (sysPrompt?: string, voice?: VoicePersonality) => {
        const chosenVoice = voice || voiceName;
        if (voice && voice !== voiceName) {
            changeVoice(voice);
        }
        const directivePrefix = `[Voice: ${chosenVoice}] `;
        await connect(sysPrompt ? `${directivePrefix}${sysPrompt}` : undefined);
    }, [voiceName, changeVoice, connect]);

    const disconnectFromGemini = useCallback(() => {
        disconnect();
    }, [disconnect]);

    const sendTextMessage = useCallback((text: string) => {
        setManualTranscript((prev) => [...prev, { role: 'user', text, timestamp: Date.now() }]);
        sendMessage(text);
    }, [sendMessage]);

    const combinedTranscript =
        sessionTranscript.length > 0 ? sessionTranscript : manualTranscript;

    return {
        connectionState: connectionState as 'idle' | 'connecting' | 'connected' | 'error' | 'disconnected',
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
        toggleMute,
        changeVoice,
    };
}
