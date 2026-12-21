import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
    Mic,
    MicOff,
    ArrowLeft,
    Loader2,
    AlertCircle,
    PhoneOff,
    Settings2,
    Captions,
    X,
} from 'lucide-react';
import { cn } from '../../../utils/cn';
import { ROUTES } from '@/config/routes';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { triggerHaptic } from '@/lib/haptics';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { CANONICAL_EXAMS } from '@/features/dashboard/constants/examRegistry';
import { FEMALE_VOICES, sanitizeMindyVoice, useLiveAPI, VoicePersonality } from './useLiveAPI';
import { HarmonicStringVisualizer } from './HarmonicStringVisualizer';
import { AITalkSummary } from './AITalkSummary';
import { MicrophoneDisclosureModal } from '../../../components/modals/MicrophoneDisclosureModal';
import { CrewAvatarStage } from '../components/CrewAvatarStage';
import type { MindyEmoteRequest } from '../components/CrewAvatar3D';
import { EMOTE_META, type MindyEmoteId } from '../components/mindy/mindyEmotes';
import {
    CREW_PERSONA_LIST,
    CrewAvatarId,
    MINDY_NAME,
    resolveCrewPersona,
} from '../config/crewPersonas';

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

const EMOTE_BUTTON_ORDER: Array<Exclude<MindyEmoteId, 'none'>> = [
    'wave',
    'namaste_bow',
    'heart_pop',
    'thumbs_up',
    'peace_pose',
    'victory_dance',
    'thinking_chin',
    'hero_spin',
];

const FEMALE_VOICE_LABELS: Record<string, string> = {
    Aoede: 'Soft & Warm',
    Kore: 'Bright & Crisp',
};

export const AITalkPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const activeExamId = useExamContextStore((s) => s.activeExamId);
    const activeExam = useMemo(
        () => CANONICAL_EXAMS.find((e) => e.id === activeExamId) ?? CANONICAL_EXAMS[0],
        [activeExamId]
    );

    const initialCrew = resolveCrewPersona(searchParams.get('crew')).id;
    const [selectedCrewId, setSelectedCrewId] = useState<CrewAvatarId>(initialCrew);
    const activePersona = useMemo(() => resolveCrewPersona(selectedCrewId), [selectedCrewId]);

    const {
        connectionState,
        agentState,
        errorMsg,
        userAnalyser,
        aiAnalyser,
        audioVolumeRef,
        isMuted,
        voiceName,
        currentSubtitle,
        activeModel,
        activeBackend,
        connectionLatencyMs,
        transcript,
        connect,
        disconnect,
        toggleMute,
        changeVoice,
    } = useLiveAPI();

    const [secondsElapsed, setSecondsElapsed] = useState(0);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const [showSubtitles, setShowSubtitles] = useState(true);
    const [isSettingsSheetOpen, setIsSettingsSheetOpen] = useState(false);
    const [sessionEnded, setSessionEnded] = useState(false);
    const [showMicDisclosure, setShowMicDisclosure] = useState(false);
    const [emoteRequest, setEmoteRequest] = useState<MindyEmoteRequest | null>(null);
    const finalDurationRef = useRef(0);
    const secondsRef = useRef(0);
    secondsRef.current = secondsElapsed;

    useEffect(() => {
        void useAppConfigStore.getState().initialize();
    }, []);

    useEffect(() => {
        if (connectionState === 'connected') {
            setSessionEnded(false);
            setSecondsElapsed(0);
            timerRef.current = setInterval(() => {
                setSecondsElapsed((prev) => prev + 1);
            }, 1000);
        } else if (connectionState === 'disconnected' && secondsRef.current > 0 && !errorMsg) {
            finalDurationRef.current = secondsRef.current;
            setSessionEnded(true);
            if (timerRef.current) clearInterval(timerRef.current);
            setSecondsElapsed(0);
        } else {
            if (timerRef.current) clearInterval(timerRef.current);
            setSecondsElapsed(0);
        }
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [connectionState, errorMsg]);

    const formatTime = (seconds: number) => {
        const m = Math.floor(seconds / 60).toString().padStart(2, '0');
        const s = (seconds % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const startPersonaSession = () => {
        const examContext = activeExam?.displayName ? ` Target exam: ${activeExam.displayName}.` : '';
        connect(`${activePersona.systemDirective}${examContext}`, sanitizeMindyVoice(voiceName));
    };

    const handleToggleConnection = () => {
        triggerHaptic('medium');
        if (connectionState === 'connected' || connectionState === 'connecting') {
            disconnect();
        } else {
            const hasConsented = localStorage.getItem('mindflow_mic_disclosure_agreed') === 'true';
            if (!hasConsented) {
                setShowMicDisclosure(true);
            } else {
                startPersonaSession();
            }
        }
    };

    const handleAcceptDisclosure = () => {
        localStorage.setItem('mindflow_mic_disclosure_agreed', 'true');
        setShowMicDisclosure(false);
        startPersonaSession();
    };

    const handleRestart = () => {
        setSessionEnded(false);
        setSecondsElapsed(0);
    };

    const handleSelectCrew = (crewId: CrewAvatarId) => {
        triggerHaptic('selection');
        setSelectedCrewId(crewId);
        const persona = resolveCrewPersona(crewId);
        changeVoice(persona.defaultVoice);
        setSearchParams({ crew: crewId }, { replace: true });
    };

    const handleBack = () => {
        triggerHaptic('light');
        disconnect();
        const returnTo = resolveSafeReturnPath(location.state) ?? ROUTES.AI;
        navigate(returnTo, { replace: true });
    };

    const getStatusText = () => {
        if (connectionState === 'error') return 'Connection Error';
        if (connectionState === 'connecting') return `Connecting to ${MINDY_NAME}…`;
        if (connectionState === 'connected') {
            if (agentState === 'speaking') return `${MINDY_NAME} is speaking…`;
            if (agentState === 'listening') return isMuted ? 'Microphone Muted' : `${MINDY_NAME} is listening…`;
            return 'Ready';
        }
        return `Talk live with ${MINDY_NAME}`;
    };

    const triggerEmote = (id: Exclude<MindyEmoteId, 'none'>) => {
        triggerHaptic('selection');
        setEmoteRequest((prev) => ({ id, nonce: (prev?.nonce ?? 0) + 1 }));
    };

    const isActiveSpeaking = agentState === 'speaking';
    const voices: VoicePersonality[] = FEMALE_VOICES;

    const avatar3DState =
        connectionState === 'connecting'
            ? 'thinking'
            : connectionState === 'connected'
                ? isActiveSpeaking
                    ? 'speaking'
                    : isMuted
                        ? 'idle'
                        : 'listening'
                : 'idle';

    const subtitleHasHindi = DEVANAGARI_REGEX.test(currentSubtitle);

    if (sessionEnded) {
        return (
            <AITalkSummary
                duration={finalDurationRef.current}
                transcript={transcript}
                onRestart={handleRestart}
            />
        );
    }

    return (
        <div
            data-testid="ai-talk-root"
            className="h-full max-h-[100dvh] w-full bg-gradient-to-b from-[#e8dcff] via-[#f6e8f8] to-[#e4f0ff] flex flex-col items-center justify-between px-4 pt-[max(env(safe-area-inset-top,0px),10px)] pb-[max(env(safe-area-inset-bottom,0px),14px)] relative overflow-hidden font-sans text-slate-900"
        >
            {/* Soft Luminous Pastel Studio Glow (Bright daylight stage — zero dark veil!) */}
            <div
                className="pointer-events-none absolute inset-0 opacity-55 transition-opacity duration-700"
                style={{
                    background: `radial-gradient(circle at 50% 40%, rgba(255,255,255,0.85) 0%, ${activePersona.glowRgba} 48%, rgba(232,220,255,0) 78%)`,
                }}
                aria-hidden="true"
            />

            {/* Header */}
            <header className="w-full max-w-2xl mx-auto flex items-center justify-between z-20 min-h-[48px] shrink-0">
                <button
                    type="button"
                    onClick={handleBack}
                    className="w-11 h-11 rounded-full flex items-center justify-center bg-white/75 backdrop-blur-md border border-indigo-200/70 text-slate-800 hover:bg-white active:scale-95 transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    aria-label="Back to MindFlow AI"
                >
                    <ArrowLeft className="w-5 h-5" />
                </button>

                {/* Top Status Pill */}
                <div className="flex flex-col items-center" aria-live="polite">
                    {connectionState === 'connected' ? (
                        <div className="flex flex-col items-center gap-1">
                            <div className="flex items-center gap-2 bg-white/85 backdrop-blur-md border border-indigo-200/80 px-3.5 py-1.5 rounded-full shadow-sm">
                                <span
                                    className={cn(
                                        'w-2 h-2 rounded-full animate-pulse',
                                        isMuted ? 'bg-rose-500' : 'bg-emerald-500'
                                    )}
                                />
                                <span className="text-xs font-extrabold text-slate-900 tracking-wider font-mono">
                                    LIVE | {formatTime(secondsElapsed)}
                                </span>
                            </div>
                            {(activeBackend || activeModel) && (
                                <span className="text-[10px] font-semibold text-slate-600 tracking-wide">
                                    {activeBackend === 'cloudflare' ? 'Cloudflare Edge' : activeBackend === 'render' ? 'Render Proxy' : 'Live Edge'}
                                    {activeModel ? ` · ${activeModel}` : ''}
                                    {typeof connectionLatencyMs === 'number' ? ` · ${connectionLatencyMs}ms` : ''}
                                </span>
                            )}
                        </div>
                    ) : (
                        <div className="text-center px-3.5 py-1.5 rounded-full bg-white/75 backdrop-blur-md border border-indigo-200/70 shadow-sm">
                            <div className="text-xs uppercase tracking-widest font-extrabold text-indigo-900">
                                {MINDY_NAME} · {activePersona.focusTitle}
                            </div>
                        </div>
                    )}
                </div>

                {/* Settings Sheet Trigger (Top-Layer NativeDialog) */}
                <button
                    type="button"
                    onClick={() => {
                        triggerHaptic('light');
                        setIsSettingsSheetOpen(true);
                    }}
                    disabled={connectionState === 'connecting'}
                    className="w-11 h-11 rounded-full flex items-center justify-center bg-white/75 backdrop-blur-md border border-indigo-200/70 text-slate-800 hover:bg-white active:scale-95 transition-all shadow-sm disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    aria-label="Mindy focus and voice settings"
                >
                    <Settings2 className="w-5 h-5" />
                </button>
            </header>

            {/* Status Headline / Error Banner */}
            <div className="w-full max-w-md px-4 text-center z-10 mt-1.5 space-y-1 shrink-0" aria-live="polite">
                {connectionState === 'error' && (
                    <div className="inline-flex items-center gap-2 text-rose-800 bg-rose-50/95 border border-rose-300 px-4 py-2 rounded-full text-xs font-semibold shadow-sm">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{errorMsg || 'Connection failed'}</span>
                    </div>
                )}
                <p
                    className={cn(
                        'text-base sm:text-lg font-extrabold transition-colors',
                        connectionState === 'connected'
                            ? isActiveSpeaking
                                ? 'text-indigo-800'
                                : isMuted
                                    ? 'text-rose-700'
                                    : 'text-emerald-800'
                            : 'text-slate-800'
                    )}
                >
                    {getStatusText()}
                </p>
            </div>

            {/* Bright Full-Depth 3D Pastel Studio Stage (flex-1 min-h-0 + absolute inset-0 canvas guarantees bottom CTA never clips!) */}
            <div className="flex-1 min-h-0 w-full relative z-10 flex flex-col items-center justify-center my-0.5">
                <div className="relative w-full flex-1 min-h-[160px] rounded-3xl overflow-hidden">
                    <div className="absolute inset-0">
                        <CrewAvatarStage
                            crewId={activePersona.id}
                            agentState={avatar3DState}
                            size={260}
                            responsive
                            sceneMode="stage"
                            userAnalyser={userAnalyser}
                            aiAnalyser={aiAnalyser}
                            audioVolumeRef={audioVolumeRef}
                            subtitleText={currentSubtitle}
                            emoteRequest={emoteRequest}
                            interactive
                            onAvatarTap={() => triggerHaptic('selection')}
                            className="w-full h-full"
                        />
                    </div>
                    {connectionState === 'connecting' && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/90 border border-indigo-200 backdrop-blur-md text-xs font-bold text-indigo-800 shadow-lg">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Connecting…</span>
                            </span>
                        </div>
                    )}
                </div>

                {/* Free Fire–Style 8 Emote Rail (horizontal scroll, 44px touch targets, 0px page overflow, zero left-clipping) */}
                <div
                    role="group"
                    aria-label="Mindy emotes"
                    className="mf-h-rail w-fit max-w-full mx-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar px-1 py-1 mt-1 shrink-0"
                >
                    {EMOTE_BUTTON_ORDER.map((id) => {
                        const active = emoteRequest?.id === id;
                        return (
                            <button
                                key={id}
                                type="button"
                                onClick={() => triggerEmote(id)}
                                className={cn(
                                    'shrink-0 min-h-[44px] px-3 rounded-full text-xs font-bold whitespace-nowrap border backdrop-blur-md active:scale-95 transition-all shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
                                    active
                                        ? 'bg-indigo-600 border-indigo-500 text-white'
                                        : 'bg-white/80 border-indigo-200/80 text-indigo-950 hover:bg-white'
                                )}
                            >
                                {EMOTE_META[id].label}
                            </button>
                        );
                    })}
                </div>

                {/* Subtle Interactive Hint */}
                <p className="text-[11px] font-semibold text-slate-600 tracking-wide mt-0.5 shrink-0 select-none">
                    Drag 360° · Tap {MINDY_NAME} or pick an emote
                </p>
            </div>

            {/* Gemini / NotebookLM-Style 3-Strand Harmonic Waveform Strings (User Emerald/Cyan vs AI Indigo/Violet) */}
            <div className="w-full max-w-lg px-2 z-20 shrink-0">
                <HarmonicStringVisualizer
                    userAnalyser={userAnalyser}
                    aiAnalyser={aiAnalyser}
                    audioVolumeRef={audioVolumeRef}
                    agentState={agentState}
                    connectionState={connectionState}
                    isMuted={isMuted}
                    height={42}
                />
            </div>

            {/* Live Hinglish / Devanagari-Safe Subtitles Overlay */}
            <div
                className={cn(
                    'w-full max-w-lg px-2 flex flex-col items-center justify-end z-20 shrink-0 transition-all',
                    showSubtitles && currentSubtitle && connectionState === 'connected'
                        ? 'min-h-[56px] mb-2'
                        : 'min-h-[8px] mb-1.5'
                )}
            >
                {showSubtitles && currentSubtitle && connectionState === 'connected' && (
                    <div
                        className="bg-white/90 backdrop-blur-md px-5 py-2.5 rounded-2xl border border-indigo-200/80 text-center shadow-lg w-full max-h-[92px] overflow-y-auto"
                        aria-live="polite"
                    >
                        <p
                            lang={subtitleHasHindi ? 'hi' : 'en'}
                            className={cn(
                                'text-slate-900 text-sm sm:text-base font-semibold whitespace-pre-wrap',
                                subtitleHasHindi ? 'leading-[1.72]' : 'leading-relaxed'
                            )}
                        >
                            {currentSubtitle}
                        </p>
                    </div>
                )}
            </div>

            {/* Bottom Controls */}
            <div className="w-full max-w-md z-20 flex flex-col items-center gap-2.5 shrink-0">
                {connectionState === 'connected' ? (
                    <div className="flex items-center justify-center gap-6 w-full px-4">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('selection');
                                setShowSubtitles((v) => !v);
                            }}
                            aria-pressed={showSubtitles}
                            className={cn(
                                'min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-all active:scale-95 border shadow-sm',
                                showSubtitles
                                    ? 'bg-indigo-600 text-white border-indigo-500'
                                    : 'bg-white/85 text-slate-600 border-indigo-200'
                            )}
                            aria-label={showSubtitles ? 'Hide subtitles' : 'Show subtitles'}
                        >
                            <Captions className="w-6 h-6" />
                        </button>

                        <button
                            type="button"
                            onClick={handleToggleConnection}
                            className="w-16 h-16 bg-rose-600 hover:bg-rose-500 text-white rounded-full shadow-lg active:scale-95 transition-all flex items-center justify-center border-4 border-white/90"
                            aria-label="End conversation"
                        >
                            <PhoneOff className="w-7 h-7" />
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('selection');
                                toggleMute();
                            }}
                            aria-pressed={isMuted}
                            className={cn(
                                'min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-all active:scale-95 border shadow-sm',
                                isMuted
                                    ? 'bg-rose-100 text-rose-700 border-rose-300'
                                    : 'bg-emerald-600 text-white border-emerald-500'
                            )}
                            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                        >
                            {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                        </button>
                    </div>
                ) : connectionState === 'error' ? (
                    <div className="w-full max-w-[300px] flex flex-col items-center gap-2.5">
                        <button
                            type="button"
                            onClick={handleToggleConnection}
                            className="min-h-[52px] px-8 py-3.5 rounded-full text-white font-extrabold text-base shadow-lg active:scale-95 transition-transform w-full bg-indigo-600 hover:bg-indigo-500"
                        >
                            Retry Talking to {MINDY_NAME}
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={handleToggleConnection}
                        disabled={connectionState === 'connecting'}
                        className="min-h-[52px] px-8 py-3.5 rounded-full text-white font-extrabold text-base shadow-lg active:scale-95 transition-transform w-full max-w-[290px] disabled:opacity-60"
                        style={{ backgroundColor: activePersona.accentHex }}
                    >
                        {connectionState === 'connecting' ? 'Connecting…' : `Talk to ${MINDY_NAME}`}
                    </button>
                )}
            </div>

            {/* Top-Layer NativeDialog for Mindy Focus & Female Voice Settings */}
            <NativeDialog
                isOpen={isSettingsSheetOpen}
                onClose={() => setIsSettingsSheetOpen(false)}
                variant="bottom-sheet"
                ariaLabelledBy="ai-talk-settings-title"
                className="bg-white border-t border-indigo-200/80 text-slate-900 p-5 space-y-5 max-w-lg mx-auto"
            >
                <div className="flex items-center justify-between">
                    <h2 id="ai-talk-settings-title" className="text-base font-black text-slate-900">
                        {MINDY_NAME} Focus &amp; Voice Settings
                    </h2>
                    <button
                        type="button"
                        onClick={() => setIsSettingsSheetOpen(false)}
                        aria-label="Close settings"
                        className="w-11 h-11 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 active:scale-95"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Study Focus Selector */}
                <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {MINDY_NAME}&apos;s Study Focus Mode
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        {CREW_PERSONA_LIST.map((member) => {
                            const active = member.id === activePersona.id;
                            return (
                                <button
                                    key={member.id}
                                    type="button"
                                    onClick={() => handleSelectCrew(member.id)}
                                    className={cn(
                                        'min-h-[46px] px-3 py-2 rounded-2xl border text-left flex items-center gap-2.5 active:scale-95 transition-all',
                                        active
                                            ? 'bg-indigo-50 border-indigo-500 text-indigo-950'
                                            : 'bg-slate-50 border-slate-200 text-slate-700'
                                    )}
                                >
                                    <span
                                        className="w-3 h-3 rounded-full shrink-0"
                                        style={{ backgroundColor: member.accentHex }}
                                        aria-hidden="true"
                                    />
                                    <span className="min-w-0">
                                        <span className="block text-xs font-extrabold truncate">{member.focusTitle}</span>
                                        <span className="block text-[10px] text-slate-500 truncate">{member.roleLabel}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Female Voice Personality Selector */}
                <div className="space-y-2 pb-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {MINDY_NAME}&apos;s Voice (Female)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        {voices.map((v) => (
                            <button
                                key={v}
                                type="button"
                                onClick={() => {
                                    triggerHaptic('selection');
                                    changeVoice(v);
                                }}
                                className={cn(
                                    'min-h-[48px] px-3 py-2 rounded-xl border active:scale-95 transition-all flex flex-col items-center justify-center',
                                    voiceName === v
                                        ? 'bg-indigo-600 border-indigo-500 text-white'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                )}
                            >
                                <span className="text-xs font-extrabold uppercase">{v}</span>
                                <span className={cn('text-[10px] font-medium', voiceName === v ? 'text-indigo-100' : 'text-slate-500')}>
                                    {FEMALE_VOICE_LABELS[v] ?? 'Female'}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            </NativeDialog>

            <MicrophoneDisclosureModal
                isOpen={showMicDisclosure}
                onClose={() => setShowMicDisclosure(false)}
                onAccept={handleAcceptDisclosure}
            />
        </div>
    );
};
