import React, { useEffect, useState, useRef, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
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
    Volume2,
    Globe,
    Sparkles,
} from 'lucide-react';
import { cn } from '../../../utils/cn';
import { ROUTES } from '@/config/routes';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { triggerHaptic } from '@/lib/haptics';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { useAuth, useProfileStats } from '@/features/auth';
import { getUserDisplayName } from '@/utils/user';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { CANONICAL_EXAMS } from '@/features/dashboard/constants/examRegistry';
import type { MindyThinkingMode } from '../live/LiveConnection';
import {
    FEMALE_VOICES,
    MINDY_PREFERRED_MODEL_OPTIONS,
    sanitizeMindyVoice,
    useLiveAPI,
    VoicePersonality,
} from './useLiveAPI';
import { VOICE_SPEED_OPTIONS } from './audio-helpers';
import { HarmonicStringVisualizer } from './HarmonicStringVisualizer';
import { AITalkSummary } from './AITalkSummary';
import { MicrophoneDisclosureModal } from '../../../components/modals/MicrophoneDisclosureModal';
import { MindyAvatar } from '../components/MindyAvatar';
import type { MindyEmoteRequest } from '../components/CrewAvatar3D';
import { EMOTE_META, type MindyEmoteId } from '../components/mindy/mindyEmotes';
import { mindyAudioService } from '../services/mindyAudioService';
import {
    readCachedCognitiveTwin,
    type CognitiveTwinSnapshot,
} from '../services/fsrsMasteryEngine';
import {
    buildMindySystemInstruction,
    CREW_PERSONAS,
    MINDY_NAME,
    type MindyStudentContext,
} from '../config/crewPersonas';
import {
    AiQuotaBadge,
    AiQuotaExhaustedBanner,
    useAiQuotaOverview,
} from '../quota';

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

const THINKING_OPTIONS: Array<{
    value: MindyThinkingMode;
    label: string;
    caption: string;
}> = [
    { value: 'off', label: 'Off', caption: 'Fast + Live Search' },
    { value: 'low', label: 'Low', caption: 'Balanced' },
    { value: 'high', label: 'High', caption: 'Deep Think' },
];

export const AITalkPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { user, profile, isAdmin } = useAuth();
    const { stats } = useProfileStats();
    const activeExamId = useExamContextStore((s) => s.activeExamId);
    const activeExam = useMemo(
        () => CANONICAL_EXAMS.find((e) => e.id === activeExamId) ?? CANONICAL_EXAMS[0],
        [activeExamId]
    );

    // Study Focus Mode is intentionally hidden from UI and locked to All-Round Mentor ('milo')
    const activePersona = CREW_PERSONAS.milo;

    const {
        connectionState,
        isReconnecting,
        agentState,
        errorMsg,
        errorCode,
        errorResetAt,
        quotaWarningSeconds,
        userAnalyser,
        aiAnalyser,
        audioVolumeRef,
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
        transcript,
        connect,
        disconnect,
        scheduleGracefulDisconnect,
        sendToolResponse,
        toggleMute,
        changeVoice,
        changeVoiceSpeed,
        changeThinkingMode,
        changePreferredModel,
        changeCustomInstructions,
    } = useLiveAPI();

    const { overview: quotaOverview, getFeature: getAiQuotaFeature } = useAiQuotaOverview();
    const liveTalkQuota = getAiQuotaFeature('live_talk');
    const isQuotaExhausted =
        errorCode === 'quota_exceeded' ||
        errorCode === 'weekly_quota_exceeded' ||
        (liveTalkQuota !== null && liveTalkQuota.is_enabled && liveTalkQuota.daily_remaining <= 0) ||
        (liveTalkQuota !== null &&
            liveTalkQuota.weekly_limit !== null &&
            liveTalkQuota.weekly_remaining === 0);
    const isFeaturePaused =
        errorCode === 'feature_disabled' || (liveTalkQuota !== null && !liveTalkQuota.is_enabled);
    const resolvedResetAt = errorResetAt ?? quotaOverview?.reset_at ?? null;

    const [secondsElapsed, setSecondsElapsed] = useState(0);
    const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const [showSubtitles, setShowSubtitles] = useState(true);
    const [isSettingsSheetOpen, setIsSettingsSheetOpen] = useState(false);
    const [sessionEnded, setSessionEnded] = useState(false);
    const [showMicDisclosure, setShowMicDisclosure] = useState(false);
    const [emoteRequest, setEmoteRequest] = useState<MindyEmoteRequest | null>(null);
    const [isPlayingCachedAudio, setIsPlayingCachedAudio] = useState(false);
    const [autoplayBlocked, setAutoplayBlocked] = useState(false);
    const [twinSnapshot, setTwinSnapshot] = useState<CognitiveTwinSnapshot | null>(null);

    const finalDurationRef = useRef(0);
    const secondsRef = useRef(0);
    secondsRef.current = secondsElapsed;
    const isMountedRef = useRef(true);
    const introPlayedRef = useRef(false);

    useEffect(() => {
        isMountedRef.current = true;
        void useAppConfigStore.getState().initialize();
        mindyAudioService.preloadAll();

        if (user?.id) {
            void readCachedCognitiveTwin(user.id).then((cached) => {
                if (isMountedRef.current && cached) setTwinSnapshot(cached);
            });
        }

        return () => {
            isMountedRef.current = false;
            mindyAudioService.stopAll();
        };
    }, [user?.id]);

    // Pre-connection instant entry voice sequence (0 Live API calls!)
    useEffect(() => {
        if (introPlayedRef.current || connectionState !== 'idle') return;
        introPlayedRef.current = true;

        void mindyAudioService
            .playIntroSequence({
                speed: voiceSpeed,
                onPhase: (phase) => {
                    if (!isMountedRef.current) return;
                    if (phase === 'run' || phase === 'greet') {
                        setIsPlayingCachedAudio(true);
                        if (phase === 'greet') {
                            setEmoteRequest((prev) => ({ id: 'wave', nonce: (prev?.nonce ?? 0) + 1 }));
                        }
                    } else {
                        setIsPlayingCachedAudio(false);
                    }
                },
                onEnd: () => {
                    if (isMountedRef.current) setIsPlayingCachedAudio(false);
                },
            })
            .then((res) => {
                if (!isMountedRef.current) return;
                if (!res.started && res.blockedByAutoplay) {
                    setAutoplayBlocked(true);
                    setIsPlayingCachedAudio(false);
                } else if (res.started) {
                    setAutoplayBlocked(false);
                }
            });
        // Run intro once on entry mount
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Trigger subtle Deep Think pose whenever Cloudflare Edge search bridge is fetching live news
    const lastSearchingRef = useRef(false);
    useEffect(() => {
        const searching = activeToolStatus?.status === 'searching';
        if (searching && !lastSearchingRef.current) {
            setEmoteRequest((prev) => ({ id: 'thinking_chin', nonce: (prev?.nonce ?? 0) + 1 }));
        }
        lastSearchingRef.current = searching;
    }, [activeToolStatus?.status]);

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

    const buildCurrentStudentContext = (): MindyStudentContext => {
        const fullName = getUserDisplayName(profile, user, '');
        const firstName = fullName ? fullName.split(/\s+/)[0] : undefined;
        return {
            firstName: firstName || undefined,
            targetExam: activeExam?.displayName || undefined,
            readinessPct: twinSnapshot?.readinessScore ?? undefined,
            quizzesCompleted: stats?.quizzesCompleted ?? undefined,
            averageScorePct: stats?.averageScore ?? undefined,
            weakSubjects: twinSnapshot?.trapNodes?.slice(0, 2).map((n) => n.subject) ?? [],
            decayingSubjects: twinSnapshot?.decayingNodes?.slice(0, 2).map((n) => n.subject) ?? [],
        };
    };

    const startPersonaSession = () => {
        // Synchronously stop any cached intro/emote audio so it never bleeds into the live mic
        mindyAudioService.stopAll();
        setIsPlayingCachedAudio(false);
        setAutoplayBlocked(false);

        const fullPrompt = buildMindySystemInstruction({
            baseDirective: activePersona.systemDirective,
            studentContext: buildCurrentStudentContext(),
            voiceSpeed,
            customInstructions,
        });
        connect(fullPrompt, sanitizeMindyVoice(voiceName), {
            speed: voiceSpeed,
            thinkingMode,
            enableEndCallTool: true,
            onVoiceEndRequested: ({ source, toolCall }) => {
                if (source === 'tool' && toolCall) {
                    sendToolResponse(toolCall.id, toolCall.name, {
                        status: 'ending_call',
                        instruction: 'Say one warm goodbye sentence in the user language and stop.',
                    });
                }
                scheduleGracefulDisconnect('voice_ended', () => {
                    finalDurationRef.current = secondsRef.current;
                    setSessionEnded(true);
                    setSecondsElapsed(0);
                });
            },
        });
    };

    const handleUnlockIntroAudio = () => {
        triggerHaptic('selection');
        setAutoplayBlocked(false);
        void mindyAudioService
            .playIntroSequence({
                speed: voiceSpeed,
                onPhase: (phase) => {
                    if (!isMountedRef.current) return;
                    setIsPlayingCachedAudio(phase === 'run' || phase === 'greet');
                    if (phase === 'greet') {
                        setEmoteRequest((prev) => ({ id: 'wave', nonce: (prev?.nonce ?? 0) + 1 }));
                    }
                },
                onEnd: () => {
                    if (isMountedRef.current) setIsPlayingCachedAudio(false);
                },
            })
            .then((res) => {
                if (!res.started && isMountedRef.current) setIsPlayingCachedAudio(false);
            });
    };

    const handleToggleConnection = () => {
        triggerHaptic('medium');
        if (connectionState === 'connected' || connectionState === 'connecting') {
            disconnect('user_ended');
        } else {
            mindyAudioService.stopAll();
            setIsPlayingCachedAudio(false);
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

    const handleBack = () => {
        triggerHaptic('light');
        mindyAudioService.stopAll();
        setIsPlayingCachedAudio(false);
        disconnect('page_exit');
        const returnTo = resolveSafeReturnPath(location.state) ?? ROUTES.AI;
        navigate(returnTo, { replace: true });
    };

    const isSearchingLive = activeToolStatus?.status === 'searching';
    const isActiveSpeaking = agentState === 'speaking';

    const getStatusText = () => {
        if (connectionState === 'error') return 'Connection Error';
        if (connectionState === 'connecting') return `Connecting to ${MINDY_NAME}…`;
        if (connectionState === 'connected') {
            if (isSearchingLive) return 'Checking today’s updates…';
            if (isActiveSpeaking) return `${MINDY_NAME} is speaking…`;
            if (agentState === 'listening') return isMuted ? 'Microphone Muted' : `${MINDY_NAME} is listening…`;
            return 'Ready';
        }
        return `Talk live with ${MINDY_NAME}`;
    };

    const triggerEmote = (id: Exclude<MindyEmoteId, 'none'>) => {
        triggerHaptic('selection');
        setEmoteRequest((prev) => ({ id, nonce: (prev?.nonce ?? 0) + 1 }));

        // Play cached Supabase voice/SFX ONLY when not actively speaking in a live AI turn (0 Live API calls!)
        if (connectionState !== 'connected' || (!isActiveSpeaking && !isSearchingLive)) {
            if (connectionState !== 'connected') {
                setAutoplayBlocked(false);
                setIsPlayingCachedAudio(true);
                void mindyAudioService.playEmote(id, voiceSpeed, () => {
                    if (isMountedRef.current) setIsPlayingCachedAudio(false);
                });
            }
        }
    };

    const voices: VoicePersonality[] = FEMALE_VOICES;

    const avatar3DState =
        connectionState === 'connecting' || isSearchingLive
            ? 'thinking'
            : connectionState === 'connected'
                ? isActiveSpeaking
                    ? 'speaking'
                    : isMuted
                        ? 'idle'
                        : 'listening'
                : isPlayingCachedAudio
                    ? 'speaking'
                    : 'idle';

    const effectiveAiAnalyser =
        connectionState === 'connected'
            ? aiAnalyser
            : isPlayingCachedAudio
                ? mindyAudioService.getAnalyser()
                : null;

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
            className="h-full max-h-[100dvh] w-full bg-gradient-to-b from-[#7dd3fc] via-[#fde68a] to-[#bbf7d0] flex flex-col items-center justify-between px-4 pt-[max(env(safe-area-inset-top,0px),10px)] pb-[max(env(safe-area-inset-bottom,0px),14px)] relative overflow-hidden font-sans text-slate-900"
        >
            {/* Soft Luminous Pastel Studio Glow */}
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
                                        isSearchingLive
                                            ? 'bg-amber-500'
                                            : isMuted
                                                ? 'bg-rose-500'
                                                : 'bg-emerald-500'
                                    )}
                                />
                                <span className="text-xs font-extrabold text-slate-900 tracking-wider font-mono">
                                    LIVE | {formatTime(secondsElapsed)}
                                </span>
                            </div>
                            {(isAdmin ? (activeBackend || activeModel) : activeModel) && (
                                <span
                                    data-testid="ai-talk-connection-meta"
                                    className="text-[10px] font-semibold text-slate-600 tracking-wide"
                                >
                                    {isAdmin && activeBackend
                                        ? `${activeBackend === 'cloudflare' ? 'Cloudflare Edge' : activeBackend === 'render' ? 'Render Proxy' : 'Live Edge'}${activeModel ? ` · ${activeModel}` : ''}`
                                        : activeModel || 'Mindy Live'}
                                    {typeof connectionLatencyMs === 'number' ? ` · ${connectionLatencyMs}ms` : ''}
                                </span>
                            )}
                        </div>
                    ) : (
                        <div className="text-center px-3.5 py-1.5 rounded-full bg-white/75 backdrop-blur-md border border-indigo-200/70 shadow-sm">
                            <div className="text-xs uppercase tracking-widest font-extrabold text-indigo-900">
                                {thinkingMode === 'off' ? MINDY_NAME : `${MINDY_NAME} · Deep Think`}
                            </div>
                        </div>
                    )}
                </div>

                {/* Settings Sheet Trigger */}
                <button
                    type="button"
                    onClick={() => {
                        triggerHaptic('light');
                        setIsSettingsSheetOpen(true);
                    }}
                    disabled={connectionState === 'connecting'}
                    className="w-11 h-11 rounded-full flex items-center justify-center bg-white/75 backdrop-blur-md border border-indigo-200/70 text-slate-800 hover:bg-white active:scale-95 transition-all shadow-sm disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                    aria-label="Mindy voice settings"
                >
                    <Settings2 className="w-5 h-5" />
                </button>
            </header>

            {/* Status Headline / Error / Live Search / Autoplay Unlock */}
            <div className="w-full max-w-md px-4 text-center z-10 mt-1.5 space-y-1.5 shrink-0" aria-live="polite">
                {connectionState !== 'connected' && (
                    <div className="flex justify-center">
                        <AiQuotaBadge featureName="live_talk" />
                    </div>
                )}
                {connectionState === 'connected' && isReconnecting && (
                    <div
                        data-testid="ai-talk-reconnecting-pill"
                        role="status"
                        className="inline-flex items-center gap-1.5 text-amber-950 bg-amber-50/95 border border-amber-300 px-3 py-1 rounded-full text-xs font-extrabold shadow-sm"
                    >
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                        <span>Reconnecting to {MINDY_NAME}…</span>
                    </div>
                )}
                {connectionState === 'connected' && quotaWarningSeconds !== null && (
                    <div
                        role="status"
                        className="inline-flex items-center gap-1.5 text-amber-900 bg-amber-50/95 border border-amber-300 px-3 py-1 rounded-full text-xs font-extrabold shadow-sm"
                    >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Less than {quotaWarningSeconds}s of voice quota left today</span>
                    </div>
                )}
                {(isQuotaExhausted || isFeaturePaused) && connectionState !== 'connected' ? (
                    <AiQuotaExhaustedBanner
                        featureLabel="Daily voice chat"
                        message={
                            isFeaturePaused
                                ? errorMsg || 'Live AI Talk is currently paused by administrator.'
                                : errorCode === 'weekly_quota_exceeded' ||
                                    (liveTalkQuota?.weekly_limit !== null && liveTalkQuota?.weekly_remaining === 0)
                                  ? 'Weekly voice chat limit reached.'
                                  : errorMsg || 'Daily voice chat limit reached.'
                        }
                        resetAt={resolvedResetAt}
                        isDisabled={isFeaturePaused}
                        onSwitchToChat={() => navigate(ROUTES.AI_ROUTES.CHAT)}
                    />
                ) : (
                    connectionState === 'error' && (
                        <div className="inline-flex items-center gap-2 text-rose-800 bg-rose-50/95 border border-rose-300 px-4 py-2 rounded-full text-xs font-semibold shadow-sm">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{errorMsg || 'Connection failed'}</span>
                        </div>
                    )
                )}
                {isSearchingLive && (
                    <div
                        data-testid="mindy-live-search-pill"
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50/95 border border-amber-300/80 text-amber-900 text-xs font-bold shadow-xs"
                    >
                        <Globe className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>Searching today&apos;s updates…</span>
                    </div>
                )}
                <p
                    className={cn(
                        'text-base sm:text-lg font-extrabold transition-colors',
                        connectionState === 'connected'
                            ? isSearchingLive
                                ? 'text-amber-800'
                                : isActiveSpeaking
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

            {/* Bright Full-Depth 3D Pastel Studio Stage */}
            <div className="flex-1 min-h-0 w-full relative z-10 flex flex-col items-center justify-center my-0.5">
                <div className="relative w-full flex-1 min-h-[160px] rounded-3xl overflow-hidden">
                    <div className="absolute inset-0">
                        <MindyAvatar
                            variant="3d"
                            crewId={activePersona.id}
                            agentState={avatar3DState}
                            size={260}
                            responsive
                            sceneMode="stage"
                            userAnalyser={userAnalyser}
                            aiAnalyser={effectiveAiAnalyser}
                            audioVolumeRef={audioVolumeRef}
                            subtitleText={connectionState === 'connected' ? currentSubtitle : ''}
                            emoteRequest={emoteRequest}
                            interactive
                            onAvatarTap={() => triggerHaptic('selection')}
                            className="w-full h-full"
                        />
                    </div>

                    {autoplayBlocked && connectionState === 'idle' && (
                        <button
                            type="button"
                            onClick={handleUnlockIntroAudio}
                            className="absolute top-3 right-3 min-h-[44px] px-3.5 rounded-full bg-white/90 hover:bg-white border border-indigo-200 text-indigo-900 text-xs font-bold inline-flex items-center gap-1.5 shadow-md active:scale-95 transition-transform"
                        >
                            <Volume2 className="w-4 h-4 shrink-0" />
                            <span>Tap for Mindy&apos;s voice</span>
                        </button>
                    )}

                    {connectionState === 'connecting' && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/90 border border-indigo-200 backdrop-blur-md text-xs font-bold text-indigo-800 shadow-lg">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Connecting…</span>
                            </span>
                        </div>
                    )}
                </div>

                {/* Free Fire–Style 8 Emote Rail with Cached Supabase Voice + SFX */}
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

                <p className="text-[11px] font-semibold text-slate-700 tracking-wide mt-0.5 shrink-0 select-none">
                    Drag 360° · Pinch to Zoom · Tap {MINDY_NAME} or pick an emote
                </p>
            </div>

            {/* 3-Strand Harmonic Waveform Strings */}
            <div className="w-full max-w-lg px-2 z-20 shrink-0">
                <HarmonicStringVisualizer
                    userAnalyser={userAnalyser}
                    aiAnalyser={effectiveAiAnalyser}
                    audioVolumeRef={audioVolumeRef}
                    agentState={isPlayingCachedAudio && connectionState !== 'connected' ? 'speaking' : agentState}
                    connectionState={isPlayingCachedAudio && connectionState !== 'connected' ? 'connected' : connectionState}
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
                            disabled={isQuotaExhausted || isFeaturePaused}
                            className="min-h-[52px] px-8 py-3.5 rounded-full text-white font-extrabold text-base shadow-lg active:scale-95 transition-transform w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-400 disabled:cursor-not-allowed"
                        >
                            {isFeaturePaused
                                ? 'Currently Paused'
                                : isQuotaExhausted
                                  ? 'Daily Limit Reached'
                                  : `Retry Talking to ${MINDY_NAME}`}
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={handleToggleConnection}
                        disabled={connectionState === 'connecting' || isQuotaExhausted || isFeaturePaused}
                        className="min-h-[52px] px-8 py-3.5 rounded-full text-white font-extrabold text-base shadow-lg active:scale-95 transition-transform w-full max-w-[290px] disabled:opacity-60 disabled:cursor-not-allowed"
                        style={{ backgroundColor: isQuotaExhausted || isFeaturePaused ? '#64748b' : activePersona.accentHex }}
                    >
                        {connectionState === 'connecting'
                            ? 'Connecting…'
                            : isFeaturePaused
                              ? 'Currently Paused'
                              : isQuotaExhausted
                                ? 'Daily Limit Reached'
                                : `Talk to ${MINDY_NAME}`}
                    </button>
                )}
            </div>

            {/* Top-Layer NativeDialog — Voice, Speed, Thinking Mode & Safe Custom Instructions */}
            <NativeDialog
                isOpen={isSettingsSheetOpen}
                onClose={() => setIsSettingsSheetOpen(false)}
                variant="bottom-sheet"
                ariaLabelledBy="ai-talk-settings-title"
                className="bg-white border-t border-indigo-200/80 text-slate-900 p-5 space-y-5 max-w-lg mx-auto max-h-[85dvh] overflow-y-auto"
            >
                <div className="flex items-center justify-between">
                    <h2 id="ai-talk-settings-title" className="text-base font-black text-slate-900">
                        {MINDY_NAME} Voice Settings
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

                {/* Female Voice Personality Selector */}
                <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        {MINDY_NAME}&apos;s Voice (Female)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                        {voices.map((v) => (
                            <button
                                key={v}
                                type="button"
                                aria-pressed={voiceName === v}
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

                {/* Voice Speed Control (Pitch-Preserved WSOLA) */}
                <div className="space-y-2">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Voice Speed (Pitch-Preserved)
                    </div>
                    <div className="grid grid-cols-4 gap-1.5" role="group" aria-label="Voice speed">
                        {VOICE_SPEED_OPTIONS.map((opt) => {
                            const active = voiceSpeed === opt.value;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => {
                                        triggerHaptic('selection');
                                        changeVoiceSpeed(opt.value);
                                    }}
                                    className={cn(
                                        'min-h-[48px] px-1.5 py-2 rounded-xl border active:scale-95 transition-all flex flex-col items-center justify-center',
                                        active
                                            ? 'bg-indigo-600 border-indigo-500 text-white'
                                            : 'bg-slate-50 border-slate-200 text-slate-800'
                                    )}
                                >
                                    <span className="text-xs font-extrabold">{opt.label}</span>
                                    <span className={cn('text-[10px] font-medium leading-tight', active ? 'text-indigo-100' : 'text-slate-500')}>
                                        {opt.caption}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* AI Model Selector (Primary Choice + Smart Automatic Failover) */}
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            AI Voice Model
                        </span>
                        <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
                            {activeModel || (preferredModel === 'auto' ? 'Auto Failover' : preferredModel)}
                        </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2" role="group" aria-label="AI voice model">
                        {MINDY_PREFERRED_MODEL_OPTIONS.map((opt) => {
                            const active = preferredModel === opt.value;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    aria-pressed={active}
                                    data-testid={`mindy-model-${opt.value}`}
                                    onClick={() => {
                                        triggerHaptic('selection');
                                        changePreferredModel(opt.value);
                                    }}
                                    className={cn(
                                        'min-h-[52px] px-2.5 py-2 rounded-xl border active:scale-95 transition-all flex flex-col items-start justify-center text-left',
                                        active
                                            ? 'bg-indigo-600 border-indigo-500 text-white shadow-sm'
                                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                                    )}
                                >
                                    <div className="w-full flex items-center justify-between gap-1">
                                        <span className="text-xs font-extrabold leading-tight truncate">
                                            {opt.label}
                                        </span>
                                        {opt.badge && (
                                            <span
                                                className={cn(
                                                    'text-[9px] font-bold px-1.5 py-0.5 rounded-full shrink-0',
                                                    active
                                                        ? 'bg-white/20 text-white'
                                                        : 'bg-indigo-100 text-indigo-700'
                                                )}
                                            >
                                                {opt.badge}
                                            </span>
                                        )}
                                    </div>
                                    <span
                                        className={cn(
                                            'text-[10px] font-medium leading-tight mt-0.5',
                                            active ? 'text-indigo-100' : 'text-slate-500'
                                        )}
                                    >
                                        {opt.caption}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                        Selected model runs first with automatic fallback if busy. Reconnect to switch models.
                    </p>
                </div>

                {/* Thinking Mode Toggle (Free Tier — gemini-4-live Hybrid Architecture) */}
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                            <span>Thinking Mode (Free)</span>
                        </span>
                        <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            gemini-4-live
                        </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2" role="group" aria-label="Thinking mode">
                        {THINKING_OPTIONS.map((opt) => {
                            const active = thinkingMode === opt.value;
                            return (
                                <button
                                    key={opt.value}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => {
                                        triggerHaptic('selection');
                                        changeThinkingMode(opt.value);
                                    }}
                                    className={cn(
                                        'min-h-[48px] px-2 py-2 rounded-xl border active:scale-95 transition-all flex flex-col items-center justify-center text-center',
                                        active
                                            ? 'bg-indigo-600 border-indigo-500 text-white'
                                            : 'bg-slate-50 border-slate-200 text-slate-800'
                                    )}
                                >
                                    <span className="text-xs font-extrabold">{opt.label}</span>
                                    <span className={cn('text-[10px] font-medium leading-tight', active ? 'text-indigo-100' : 'text-slate-500')}>
                                        {opt.caption}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                        {thinkingMode === 'off'
                            ? 'Fast answers with real-time India news & Wikipedia search.'
                            : 'Deeper reasoning enabled; today’s top India headlines are pre-loaded at session start. Reconnect to apply.'}
                    </p>
                </div>

                {/* Safe Supplementary Custom Instructions */}
                <div className="space-y-1.5 pb-1">
                    <div className="flex items-center justify-between">
                        <label
                            htmlFor="mindy-custom-instructions"
                            className="text-xs font-bold uppercase tracking-wider text-slate-500"
                        >
                            Custom Instructions (Optional)
                        </label>
                        <span className="text-[11px] font-semibold text-slate-400">
                            {customInstructions.length}/250
                        </span>
                    </div>
                    <textarea
                        id="mindy-custom-instructions"
                        rows={3}
                        maxLength={250}
                        value={customInstructions}
                        onChange={(e) => changeCustomInstructions(e.target.value)}
                        placeholder="e.g. Give extra mnemonic tricks for Polity Articles or quiz me after every explanation."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
                    />
                    <p className="text-[10.5px] text-slate-500 leading-snug">
                        Applied safely as style preferences for your next live call.
                    </p>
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
