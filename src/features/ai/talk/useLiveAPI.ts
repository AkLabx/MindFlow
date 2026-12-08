import { useState, useEffect, useCallback, useRef } from 'react';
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

    const connectToGemini = useCallback(
        async (sysPrompt?: string, voice?: VoicePersonality) => {
            const chosenVoice = voice || voiceName;
            if (voice && voice !== voiceName) {
                changeVoice(voice);
            }
            wasConnectedRef.current = false;
            setManualTranscript([]);
            await connect({
                voiceName: chosenVoice,
                systemInstruction: sysPrompt,
                initialGreetingPrompt: sysPrompt
                    ? 'Greet me warmly in one short natural sentence matching your persona and ask what topic we should cover right now.'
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
