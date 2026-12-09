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
import { useLiveAPI, VoicePersonality } from './useLiveAPI';
import { HarmonicStringVisualizer } from './HarmonicStringVisualizer';
import { AITalkSummary } from './AITalkSummary';
import { MicrophoneDisclosureModal } from '../../../components/modals/MicrophoneDisclosureModal';
import { CrewAvatarStage } from '../components/CrewAvatarStage';
import {
    CREW_PERSONA_LIST,
    CrewAvatarId,
    MINDY_NAME,
    resolveCrewPersona,
} from '../config/crewPersonas';

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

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
        connect(`${activePersona.systemDirective}${examContext}`, voiceName);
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

    const isActiveSpeaking = agentState === 'speaking';
    const voices: VoicePersonality[] = ['Aoede', 'Puck', 'Fenrir', 'Kore', 'Charon'];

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
        <div className="min-h-[100dvh] w-full bg-slate-950 flex flex-col items-center justify-between px-4 pt-[max(env(safe-area-inset-top,0px),12px)] pb-[max(env(safe-area-inset-bottom,0px),22px)] relative overflow-x-clip font-sans text-white">
            {/* Ambient Stage Horizon Glow */}
            <div
                className="pointer-events-none absolute inset-0 opacity-35 transition-opacity duration-700"
                style={{
                    background: `radial-gradient(circle at 50% 42%, ${activePersona.glowRgba} 0%, rgba(2, 6, 23, 0) 68%)`,
                }}
                aria-hidden="true"
            />

            {/* Header */}
            <header className="w-full max-w-2xl mx-auto flex items-center justify-between z-20 min-h-[48px] shrink-0">
                <button
                    type="button"
                    onClick={handleBack}
                    className="w-11 h-11 rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                    aria-label="Back to MindFlow AI"
                >
                    <ArrowLeft className="w-5 h-5" />
                </button>

                {/* Top Status Pill */}
                <div className="flex flex-col items-center" aria-live="polite">
                    {connectionState === 'connected' ? (
                        <div className="flex flex-col items-center gap-1">
                            <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-700/80 px-3.5 py-1.5 rounded-full shadow-md">
                                <span
                                    className={cn(
                                        'w-2 h-2 rounded-full animate-pulse',
                                        isMuted ? 'bg-red-500' : 'bg-emerald-400'
                                    )}
                                />
                                <span className="text-xs font-bold text-white tracking-wider font-mono">
                                    LIVE | {formatTime(secondsElapsed)}
                                </span>
                            </div>
                            {(activeBackend || activeModel) && (
                                <span className="text-[10px] font-semibold text-slate-400 tracking-wide">
                                    {activeBackend === 'cloudflare' ? 'Cloudflare Edge' : activeBackend === 'render' ? 'Render Proxy' : 'Live Edge'}
                                    {activeModel ? ` · ${activeModel}` : ''}
                                    {typeof connectionLatencyMs === 'number' ? ` · ${connectionLatencyMs}ms` : ''}
                                </span>
                            )}
                        </div>
                    ) : (
                        <div className="text-center">
                            <div className="text-xs uppercase tracking-widest font-extrabold text-slate-300">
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
                    className="w-11 h-11 rounded-full flex items-center justify-center bg-slate-900/90 border border-slate-700/80 text-slate-200 hover:bg-slate-800 active:scale-95 transition-all disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                    aria-label="Mindy focus and voice settings"
                >
                    <Settings2 className="w-5 h-5" />
                </button>
            </header>

            {/* Status Headline / Error Banner */}
            <div className="w-full max-w-md px-4 text-center z-10 mt-2 space-y-1.5 shrink-0" aria-live="polite">
                {connectionState === 'error' && (
                    <div className="inline-flex items-center gap-2 text-red-300 bg-red-950/60 border border-red-800/70 px-4 py-2 rounded-full text-xs font-semibold shadow-lg">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{errorMsg || 'Connection failed'}</span>
                    </div>
                )}
                <p
                    className={cn(
                        'text-base sm:text-lg font-bold transition-colors',
                        connectionState === 'connected'
                            ? isActiveSpeaking
                                ? 'text-indigo-300'
                                : isMuted
                                    ? 'text-red-400'
                                    : 'text-emerald-300'
                            : 'text-slate-300'
                    )}
                >
                    {getStatusText()}
                </p>
            </div>

            {/* Full-Depth 3D Studio Stage: Edge-to-edge soft vignette blend into cosmic slate */}
            <div className="flex-1 w-full relative z-10 flex flex-col items-center justify-center min-h-[210px] my-1">
                <div
                    className="relative w-full flex-1 min-h-[200px] flex items-center justify-center"
                    style={{
                        WebkitMaskImage:
                            'radial-gradient(ellipse 74% 70% at 50% 48%, #000 44%, rgba(0,0,0,0.42) 72%, transparent 92%)',
                        maskImage:
                            'radial-gradient(ellipse 74% 70% at 50% 48%, #000 44%, rgba(0,0,0,0.42) 72%, transparent 92%)',
                    }}
                >
                    <CrewAvatarStage
                        crewId={activePersona.id}
                        agentState={avatar3DState}
                        size={260}
                        responsive
                        sceneMode="stage"
                        userAnalyser={userAnalyser}
                        aiAnalyser={aiAnalyser}
                        audioVolumeRef={audioVolumeRef}
                        interactive
                        onAvatarTap={() => triggerHaptic('selection')}
                        className="w-full h-full"
                    />
                    {connectionState === 'connecting' && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900/80 border border-slate-700/80 backdrop-blur-md text-xs font-bold text-indigo-200 shadow-lg">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Connecting…</span>
                            </span>
                        </div>
                    )}
                </div>

                {/* Subtle Interactive Hint */}
                <p className="text-[11px] font-medium text-slate-500 tracking-wide mb-0.5 select-none">
                    Drag to look around · Tap {MINDY_NAME} to wave or flip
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
                    height={46}
                />
            </div>

            {/* Live Hinglish / Devanagari-Safe Subtitles Overlay */}
            <div
                className={cn(
                    'w-full max-w-lg px-2 flex flex-col items-center justify-end z-20 shrink-0 transition-all',
                    showSubtitles && currentSubtitle && connectionState === 'connected'
                        ? 'min-h-[60px] mb-2.5'
                        : 'min-h-[10px] mb-2'
                )}
            >
                {showSubtitles && currentSubtitle && connectionState === 'connected' && (
                    <div
                        className="bg-slate-900/85 backdrop-blur-md px-5 py-2.5 rounded-2xl border border-white/10 text-center shadow-2xl w-full max-h-[96px] overflow-y-auto"
                        aria-live="polite"
                    >
                        <p
                            lang={subtitleHasHindi ? 'hi' : 'en'}
                            className={cn(
                                'text-white text-sm sm:text-base font-medium whitespace-pre-wrap',
                                subtitleHasHindi ? 'leading-[1.72]' : 'leading-relaxed'
                            )}
                        >
                            {currentSubtitle}
                        </p>
                    </div>
                )}
            </div>

            {/* Bottom Controls */}
            <div className="w-full max-w-md z-20 flex flex-col items-center gap-3 shrink-0">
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
                                'min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-all active:scale-95 border',
                                showSubtitles
                                    ? 'bg-slate-800 text-indigo-300 border-indigo-500/50'
                                    : 'bg-slate-900 text-slate-400 border-slate-700'
                            )}
                            aria-label={showSubtitles ? 'Hide subtitles' : 'Show subtitles'}
                        >
                            <Captions className="w-6 h-6" />
                        </button>

                        <button
                            type="button"
                            onClick={handleToggleConnection}
                            className="w-16 h-16 bg-red-600 hover:bg-red-500 text-white rounded-full shadow-lg active:scale-95 transition-all flex items-center justify-center border-4 border-slate-950"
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
                                'min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-all active:scale-95 border',
                                isMuted
                                    ? 'bg-red-950/70 text-red-400 border-red-700/70'
                                    : 'bg-slate-800 text-emerald-400 border-emerald-700/50'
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

            {/* Top-Layer NativeDialog for Mindy Focus & Voice Settings */}
            <NativeDialog
                isOpen={isSettingsSheetOpen}
                onClose={() => setIsSettingsSheetOpen(false)}
                variant="bottom-sheet"
                ariaLabelledBy="ai-talk-settings-title"
                className="bg-slate-900 border-t border-slate-800 text-white p-5 space-y-5 max-w-lg mx-auto"
            >
                <div className="flex items-center justify-between">
                    <h2 id="ai-talk-settings-title" className="text-base font-black text-white">
                        {MINDY_NAME} Focus &amp; Voice Settings
                    </h2>
                    <button
                        type="button"
                        onClick={() => setIsSettingsSheetOpen(false)}
                        aria-label="Close settings"
                        className="w-11 h-11 rounded-full flex items-center justify-center text-slate-300 hover:bg-slate-800 active:scale-95"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Study Focus Selector */}
                <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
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
                                            ? 'bg-slate-800 border-indigo-500 text-white'
                                            : 'bg-slate-950/70 border-slate-800 text-slate-300'
                                    )}
                                >
                                    <span
                                        className="w-3 h-3 rounded-full shrink-0"
                                        style={{ backgroundColor: member.accentHex }}
                                        aria-hidden="true"
                                    />
                                    <span className="min-w-0">
                                        <span className="block text-xs font-extrabold truncate">{member.focusTitle}</span>
                                        <span className="block text-[10px] text-slate-400 truncate">{member.roleLabel}</span>
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Voice Personality Selector */}
                <div className="space-y-2 pb-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                        AI Voice Personality
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                        {voices.map((v) => (
                            <button
                                key={v}
                                type="button"
                                onClick={() => {
                                    triggerHaptic('selection');
                                    changeVoice(v);
                                }}
                                className={cn(
                                    'min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold uppercase border active:scale-95 transition-all',
                                    voiceName === v
                                        ? 'bg-indigo-600 border-indigo-400 text-white'
                                        : 'bg-slate-950/70 border-slate-800 text-slate-300'
                                )}
                            >
                                {v}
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
