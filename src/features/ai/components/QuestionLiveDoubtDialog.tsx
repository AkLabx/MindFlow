import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
    AlertCircle,
    Captions,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    Loader2,
    Mic,
    MicOff,
    PhoneOff,
    Settings2,
    Sparkles,
    X,
    XCircle,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { triggerHaptic } from '@/lib/haptics';
import { useAuth } from '@/features/auth';
import { getUserDisplayName } from '@/utils/user';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { MicrophoneDisclosureModal } from '@/components/modals/MicrophoneDisclosureModal';
import type { Question } from '@/types/models';
import {
    FEMALE_VOICES,
    MINDY_PREFERRED_MODEL_OPTIONS,
    useLiveAPI,
    type VoicePersonality,
} from '@/features/ai/talk/useLiveAPI';
import type { MindyThinkingMode } from '@/features/ai/live/LiveConnection';
import { VOICE_SPEED_OPTIONS } from '@/features/ai/talk/audio-helpers';
import { HarmonicStringVisualizer } from '@/features/ai/talk/HarmonicStringVisualizer';
import { MindyAvatar } from '@/features/ai/components/MindyAvatar';
import type { MindyEmoteRequest } from '@/features/ai/components/CrewAvatar3D';
import { CREW_PERSONAS, MINDY_NAME } from '@/features/ai/config/crewPersonas';
import {
    buildSingleQuestionLiveDoubtPrompt,
    stripHtmlAndMarkdown,
} from '@/features/quiz/live/vivaEngine';
import {
    AiQuotaBadge,
    AiQuotaExhaustedBanner,
    useAiQuotaOverview,
} from '@/features/ai/quota';

export interface QuestionLiveDoubtDialogProps {
    isOpen: boolean;
    onClose: () => void;
    question: Question;
    userSelectedAnswer?: string | null;
    correctOptionNumber?: number | null;
    languageMode?: 'bilingual' | 'english' | 'hindi';
}

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

const THINKING_OPTIONS: Array<{ value: MindyThinkingMode; label: string; caption: string }> = [
    { value: 'off', label: 'Off', caption: 'Fastest Voice' },
    { value: 'low', label: 'Low', caption: 'Balanced' },
    { value: 'high', label: 'High', caption: 'Deep Think' },
];

const QuestionLiveDoubtInner: React.FC<Omit<QuestionLiveDoubtDialogProps, 'isOpen'> & { titleId: string }> = ({
    onClose,
    question,
    userSelectedAnswer,
    correctOptionNumber,
    languageMode = 'bilingual',
    titleId,
}) => {
    const { user, profile } = useAuth();
    const activePersona = CREW_PERSONAS.milo;

    const studentName = useMemo(() => getUserDisplayName(profile, user, ''), [profile, user]);
    const doubtContext = useMemo(
        () =>
            buildSingleQuestionLiveDoubtPrompt({
                question,
                userSelectedAnswer,
                correctOptionNumber,
                languageMode,
                studentName,
            }),
        [question, userSelectedAnswer, correctOptionNumber, languageMode, studentName]
    );

    const {
        connectionState,
        agentState,
        isSpeaking,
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
        currentSubtitle,
        activeModel,
        connectionLatencyMs,
        connect,
        disconnect,
        toggleMute,
        changeVoice,
        changeVoiceSpeed,
        changeThinkingMode,
        changePreferredModel,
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
    const [showSubtitles, setShowSubtitles] = useState(true);
    const [showQuestionPreview, setShowQuestionPreview] = useState(true);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [showMicDisclosure, setShowMicDisclosure] = useState(false);
    const [emoteRequest, setEmoteRequest] = useState<MindyEmoteRequest | null>(null);
    const autoStartedRef = useRef(false);

    const startDoubtVoiceSession = useCallback(() => {
        setEmoteRequest({ id: 'wave', nonce: Date.now() + Math.random() });
        void connect(doubtContext.systemInstruction, voiceName, {
            speed: voiceSpeed,
            thinkingMode,
            preferredModel,
            enableSearch: false,
            enableVivaTool: false,
            initialGreetingPrompt: doubtContext.initialGreetingPrompt,
        });
    }, [
        connect,
        doubtContext.initialGreetingPrompt,
        doubtContext.systemInstruction,
        preferredModel,
        thinkingMode,
        voiceName,
        voiceSpeed,
    ]);

    // Auto-connect on open (after mic consent) so Mindy greets student by profile name immediately
    useEffect(() => {
        if (autoStartedRef.current) return;
        autoStartedRef.current = true;

        let accepted = false;
        try {
            accepted =
                localStorage.getItem('mindflow_mic_disclosure_accepted') === 'true' ||
                localStorage.getItem('mindflow_mic_disclosure_agreed') === 'true';
        } catch {}

        if (accepted) {
            startDoubtVoiceSession();
        } else {
            setShowMicDisclosure(true);
        }

        return () => {
            disconnect();
        };
        // Intentionally run once per open mount
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (connectionState !== 'connected') {
            setSecondsElapsed(0);
            return;
        }
        const timer = setInterval(() => setSecondsElapsed((s) => s + 1), 1000);
        return () => clearInterval(timer);
    }, [connectionState]);

    const handleClose = () => {
        triggerHaptic('light');
        disconnect();
        onClose();
    };

    const handleAcceptMicDisclosure = () => {
        try {
            localStorage.setItem('mindflow_mic_disclosure_accepted', 'true');
            localStorage.setItem('mindflow_mic_disclosure_agreed', 'true');
        } catch {}
        setShowMicDisclosure(false);
        startDoubtVoiceSession();
    };

    const handleToggleConnection = () => {
        triggerHaptic('medium');
        if (connectionState === 'connected' || connectionState === 'connecting') {
            disconnect();
            onClose();
            return;
        }
        startDoubtVoiceSession();
    };

    const formatTime = (secs: number) => {
        const m = Math.floor(secs / 60).toString().padStart(2, '0');
        const s = (secs % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const isActiveSpeaking = agentState === 'speaking' || isSpeaking;
    const subtitleHasHindi = DEVANAGARI_REGEX.test(currentSubtitle);
    const stemSnippet = stripHtmlAndMarkdown(
        languageMode === 'hindi' && question.question_hi ? question.question_hi : question.question
    );

    return (
        <div
            data-testid="question-live-doubt-root"
            className="h-[100dvh] w-full bg-gradient-to-b from-[#7dd3fc] via-[#fde68a] to-[#bbf7d0] flex flex-col items-center justify-between px-3 sm:px-4 pt-[max(env(safe-area-inset-top,0px),10px)] pb-[max(env(safe-area-inset-bottom,0px),14px)] relative overflow-hidden font-sans text-slate-900"
        >
            {/* Header */}
            <header className="w-full max-w-2xl mx-auto flex items-center justify-between gap-2 z-20 min-h-[48px] shrink-0">
                <button
                    type="button"
                    data-testid="question-live-doubt-close-btn"
                    onClick={handleClose}
                    aria-label="Close Live Doubt Tutor"
                    className="w-11 h-11 rounded-full flex items-center justify-center bg-white/90 backdrop-blur-md border border-indigo-200/70 text-slate-800 hover:bg-white active:scale-95 transition-all shadow-sm shrink-0 cursor-pointer"
                >
                    <X className="w-5 h-5" />
                </button>

                <div className="flex flex-col items-center min-w-0 flex-1" aria-live="polite">
                    <h2 id={titleId} className="sr-only">
                        Ask Mindy Live About This Question
                    </h2>
                    {connectionState === 'connected' ? (
                        <div className="flex flex-col items-center gap-0.5">
                            <div className="flex items-center gap-2 bg-white/95 backdrop-blur-md border border-indigo-200/80 px-3 py-1 rounded-full shadow-sm">
                                <span
                                    className={cn(
                                        'w-2 h-2 rounded-full animate-pulse',
                                        isMuted ? 'bg-rose-500' : 'bg-emerald-500'
                                    )}
                                />
                                <span className="text-[11px] font-extrabold text-slate-900 font-mono">
                                    DOUBT LIVE · {formatTime(secondsElapsed)}
                                </span>
                            </div>
                            {activeModel && (
                                <span className="text-[10px] font-semibold text-slate-700">
                                    {activeModel}
                                    {typeof connectionLatencyMs === 'number' ? ` · ${connectionLatencyMs}ms` : ''}
                                </span>
                            )}
                        </div>
                    ) : (
                        <div className="px-3.5 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-indigo-200/70 shadow-sm text-xs font-extrabold text-indigo-950 truncate max-w-full">
                            Ask {MINDY_NAME} Live · Question Context Loaded
                        </div>
                    )}
                </div>

                <button
                    type="button"
                    onClick={() => {
                        triggerHaptic('light');
                        setIsSettingsOpen(true);
                    }}
                    disabled={connectionState === 'connecting'}
                    aria-label="Live doubt voice settings"
                    className="w-11 h-11 rounded-full flex items-center justify-center bg-white/90 backdrop-blur-md border border-indigo-200/70 text-slate-800 hover:bg-white active:scale-95 transition-all shadow-sm disabled:opacity-40 shrink-0 cursor-pointer"
                >
                    <Settings2 className="w-5 h-5" />
                </button>
            </header>

            {/* Collapsible Single-Question Context Strip (Shows Attempt + Correct Answer) */}
            <div className="w-full max-w-xl mx-auto z-20 mt-1 shrink-0">
                <div
                    data-testid="question-live-doubt-context-card"
                    className="rounded-2xl bg-white/95 backdrop-blur-md border border-indigo-200/80 shadow-md overflow-hidden"
                >
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('selection');
                            setShowQuestionPreview((v) => !v);
                        }}
                        className="w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            {doubtContext.attemptStatus === 'correct' ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Your Attempt: Correct
                                </span>
                            ) : doubtContext.attemptStatus === 'incorrect' ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700">
                                    <XCircle className="w-3.5 h-3.5" />
                                    Your Attempt: Wrong
                                </span>
                            ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700">
                                    Unattempted
                                </span>
                            )}
                            <span className="text-[11px] font-bold text-indigo-800 truncate">
                                Ans: {doubtContext.correctLabel}
                            </span>
                        </div>
                        {showQuestionPreview ? (
                            <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                        ) : (
                            <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                    </button>

                    {showQuestionPreview && (
                        <div className="px-3.5 pb-2.5 pt-0.5 border-t border-indigo-100/80 space-y-1 max-h-[22dvh] overflow-y-auto">
                            <p className="text-xs font-bold text-slate-900 leading-snug break-words">
                                {stemSnippet}
                            </p>
                            {doubtContext.attemptStatus !== 'unattempted' && (
                                <p className="text-[11px] font-semibold text-slate-600">
                                    You selected: <span className="text-slate-900">{doubtContext.userAttemptLabel}</span>
                                </p>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Status / Error */}
            <div className="w-full max-w-md px-2 text-center z-20 mt-1 shrink-0 space-y-1.5" aria-live="polite">
                {connectionState !== 'connected' && (
                    <div className="flex justify-center">
                        <AiQuotaBadge featureName="live_talk" />
                    </div>
                )}
                {connectionState === 'connected' && quotaWarningSeconds !== null && (
                    <div
                        role="status"
                        className="inline-flex items-center gap-1.5 text-amber-900 bg-amber-50/95 border border-amber-300 px-3 py-1 rounded-full text-[11px] font-extrabold shadow-sm"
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
                        onBack={onClose}
                    />
                ) : (
                    connectionState === 'error' && (
                        <div className="inline-flex items-center gap-2 text-rose-800 bg-rose-50/95 border border-rose-300 px-3.5 py-1.5 rounded-full text-xs font-semibold shadow-sm mb-1">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{errorMsg || 'Connection failed'}</span>
                        </div>
                    )
                )}
                <p className="text-xs sm:text-sm font-extrabold text-slate-800">
                    {connectionState === 'connecting'
                        ? `Connecting ${MINDY_NAME} with this question's context…`
                        : connectionState === 'connected'
                          ? isActiveSpeaking
                              ? `${MINDY_NAME} is explaining…`
                              : isMuted
                                ? 'Microphone muted'
                                : `Ask ${MINDY_NAME} anything about this question`
                          : `Ready to discuss this question live with ${MINDY_NAME}`}
                </p>
            </div>

            {/* 3D Mindy Sunrise Stage */}
            <div className="flex-1 min-h-[170px] w-full max-w-2xl relative z-10 flex flex-col items-center justify-center my-1">
                <div className="relative w-full flex-1 min-h-[150px] rounded-3xl overflow-hidden">
                    <div className="absolute inset-0">
                        <MindyAvatar
                            variant="3d"
                            crewId={activePersona.id}
                            agentState={
                                connectionState === 'connecting'
                                    ? 'thinking'
                                    : connectionState === 'connected'
                                      ? isActiveSpeaking
                                          ? 'speaking'
                                          : isMuted
                                            ? 'idle'
                                            : 'listening'
                                      : 'idle'
                            }
                            size={240}
                            responsive
                            sceneMode="stage"
                            userAnalyser={userAnalyser}
                            aiAnalyser={aiAnalyser}
                            audioVolumeRef={audioVolumeRef}
                            subtitleText={connectionState === 'connected' ? currentSubtitle : ''}
                            emoteRequest={emoteRequest}
                            interactive
                            onAvatarTap={() => triggerHaptic('selection')}
                            className="w-full h-full"
                        />
                    </div>
                    {connectionState === 'connecting' && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/95 border border-indigo-200 backdrop-blur-md text-xs font-bold text-indigo-800 shadow-lg">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Loading Question Context…</span>
                            </span>
                        </div>
                    )}
                </div>
            </div>

            {/* 3-Strand Harmonic Waveform */}
            <div className="w-full max-w-lg px-2 z-20 shrink-0">
                <HarmonicStringVisualizer
                    userAnalyser={userAnalyser}
                    aiAnalyser={aiAnalyser}
                    audioVolumeRef={audioVolumeRef}
                    agentState={agentState}
                    connectionState={connectionState}
                    isMuted={isMuted}
                    height={32}
                />
            </div>

            {/* Live Subtitles */}
            {showSubtitles && currentSubtitle && connectionState === 'connected' && (
                <div className="w-full max-w-lg px-2 my-1 z-20 shrink-0">
                    <div
                        className="bg-white/95 backdrop-blur-md px-4 py-2 rounded-2xl border border-indigo-200/80 text-center shadow-md max-h-[78px] overflow-y-auto"
                        aria-live="polite"
                    >
                        <p
                            lang={subtitleHasHindi ? 'hi' : 'en'}
                            className={cn(
                                'text-slate-900 text-xs sm:text-sm font-semibold whitespace-pre-wrap',
                                subtitleHasHindi ? 'leading-[1.7]' : 'leading-snug'
                            )}
                        >
                            {currentSubtitle}
                        </p>
                    </div>
                </div>
            )}

            {/* Bottom Controls */}
            <div className="w-full max-w-md z-20 flex flex-col items-center gap-2 shrink-0 pt-1">
                {connectionState === 'connected' ? (
                    <div className="flex items-center justify-center gap-6 w-full px-4">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('selection');
                                setShowSubtitles((v) => !v);
                            }}
                            aria-pressed={showSubtitles}
                            aria-label={showSubtitles ? 'Hide subtitles' : 'Show subtitles'}
                            className={cn(
                                'min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-all active:scale-95 border shadow-sm cursor-pointer',
                                showSubtitles
                                    ? 'bg-indigo-600 text-white border-indigo-500'
                                    : 'bg-white/85 text-slate-600 border-indigo-200'
                            )}
                        >
                            <Captions className="w-6 h-6" />
                        </button>

                        <button
                            type="button"
                            onClick={handleToggleConnection}
                            aria-label="End live doubt call"
                            className="w-16 h-16 bg-rose-600 hover:bg-rose-500 text-white rounded-full shadow-lg active:scale-95 transition-all flex items-center justify-center border-4 border-white/90 cursor-pointer"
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
                            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                            className={cn(
                                'min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-all active:scale-95 border shadow-sm cursor-pointer',
                                isMuted
                                    ? 'bg-rose-100 text-rose-700 border-rose-300'
                                    : 'bg-emerald-600 text-white border-emerald-500'
                            )}
                        >
                            {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                        </button>
                    </div>
                ) : (
                    <div className="w-full max-w-[300px] flex items-center gap-2">
                        <button
                            type="button"
                            data-testid="question-live-doubt-start-btn"
                            onClick={handleToggleConnection}
                            disabled={connectionState === 'connecting' || isQuotaExhausted || isFeaturePaused}
                            className="min-h-[52px] flex-1 px-6 rounded-full text-white font-extrabold text-sm sm:text-base shadow-lg active:scale-95 transition-transform disabled:opacity-60 disabled:bg-slate-400 disabled:cursor-not-allowed bg-indigo-600 hover:bg-indigo-500 cursor-pointer"
                        >
                            {connectionState === 'connecting'
                                ? 'Connecting…'
                                : isFeaturePaused
                                  ? 'Currently Paused'
                                  : isQuotaExhausted
                                    ? 'Limit Reached'
                                    : connectionState === 'error'
                                      ? 'Retry Live Tutor'
                                      : `Talk Live with ${MINDY_NAME}`}
                        </button>
                    </div>
                )}
            </div>

            {/* Compact Voice Settings Sheet */}
            <NativeDialog
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                variant="bottom-sheet"
                ariaLabelledBy="question-live-doubt-settings-title"
                className="bg-white border-t border-indigo-200/80 text-slate-900 p-5 space-y-4 max-w-lg mx-auto max-h-[80dvh] overflow-y-auto"
            >
                <div className="flex items-center justify-between">
                    <h3 id="question-live-doubt-settings-title" className="text-base font-black text-slate-900">
                        {MINDY_NAME} Voice Settings
                    </h3>
                    <button
                        type="button"
                        onClick={() => setIsSettingsOpen(false)}
                        aria-label="Close voice settings"
                        className="w-11 h-11 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 active:scale-95 cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                    {FEMALE_VOICES.map((v: VoicePersonality) => (
                        <button
                            key={v}
                            type="button"
                            aria-pressed={voiceName === v}
                            onClick={() => changeVoice(v)}
                            className={cn(
                                'min-h-[44px] rounded-xl border text-xs font-extrabold uppercase active:scale-95 cursor-pointer',
                                voiceName === v
                                    ? 'bg-indigo-600 border-indigo-500 text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-800'
                            )}
                        >
                            Voice: {v}
                        </button>
                    ))}
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                    {VOICE_SPEED_OPTIONS.map((opt) => (
                        <button
                            key={opt.value}
                            type="button"
                            aria-pressed={voiceSpeed === opt.value}
                            onClick={() => changeVoiceSpeed(opt.value)}
                            className={cn(
                                'min-h-[44px] rounded-xl border text-xs font-extrabold active:scale-95 cursor-pointer',
                                voiceSpeed === opt.value
                                    ? 'bg-indigo-600 border-indigo-500 text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-800'
                            )}
                        >
                            {opt.label}
                        </button>
                    ))}
                </div>

                <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">AI Voice Model</div>
                    <div className="grid grid-cols-2 gap-2">
                        {MINDY_PREFERRED_MODEL_OPTIONS.map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                aria-pressed={preferredModel === opt.value}
                                onClick={() => changePreferredModel(opt.value)}
                                className={cn(
                                    'min-h-[48px] px-2.5 py-1.5 rounded-xl border text-left active:scale-95 flex flex-col justify-center cursor-pointer',
                                    preferredModel === opt.value
                                        ? 'bg-indigo-600 border-indigo-500 text-white'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                )}
                            >
                                <span className="text-xs font-extrabold truncate">{opt.label}</span>
                                <span className={cn('text-[10px]', preferredModel === opt.value ? 'text-indigo-100' : 'text-slate-500')}>
                                    {opt.caption}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>

                <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                        Thinking Mode
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                        {THINKING_OPTIONS.map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                aria-pressed={thinkingMode === opt.value}
                                onClick={() => changeThinkingMode(opt.value)}
                                className={cn(
                                    'min-h-[48px] px-2 rounded-xl border flex flex-col items-center justify-center active:scale-95 cursor-pointer',
                                    thinkingMode === opt.value
                                        ? 'bg-indigo-600 border-indigo-500 text-white'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                )}
                            >
                                <span className="text-xs font-extrabold">{opt.label}</span>
                                <span className={cn('text-[10px]', thinkingMode === opt.value ? 'text-indigo-100' : 'text-slate-500')}>
                                    {opt.caption}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            </NativeDialog>

            <MicrophoneDisclosureModal
                isOpen={showMicDisclosure}
                onClose={() => {
                    setShowMicDisclosure(false);
                    onClose();
                }}
                onAccept={handleAcceptMicDisclosure}
            />
        </div>
    );
};

/**
 * Dedicated reusable Single-Question Live Voice Doubt modal built atop MWG `<NativeDialog variant="fullscreen">`.
 * Mounts live audio & 3D Mindy strictly while open to guarantee zero WebGL/mic leaks.
 */
export const QuestionLiveDoubtDialog: React.FC<QuestionLiveDoubtDialogProps> = ({
    isOpen,
    onClose,
    question,
    userSelectedAnswer,
    correctOptionNumber,
    languageMode = 'bilingual',
}) => {
    const titleId = useId();

    return (
        <NativeDialog
            isOpen={isOpen}
            onClose={onClose}
            variant="fullscreen"
            ariaLabelledBy={titleId}
            dataTestId="question-live-doubt-dialog"
            className="!inset-0 !p-0 !m-0 !w-screen !h-[100dvh] !max-w-none !max-h-none !bg-transparent overflow-hidden"
            panelClassName="w-full h-[100dvh] max-w-none max-h-none p-0 m-0 rounded-none border-0 shadow-none"
        >
            {isOpen ? (
                <QuestionLiveDoubtInner
                    key={question.id}
                    titleId={titleId}
                    onClose={onClose}
                    question={question}
                    userSelectedAnswer={userSelectedAnswer}
                    correctOptionNumber={correctOptionNumber}
                    languageMode={languageMode}
                />
            ) : null}
        </NativeDialog>
    );
};

export default QuestionLiveDoubtDialog;
