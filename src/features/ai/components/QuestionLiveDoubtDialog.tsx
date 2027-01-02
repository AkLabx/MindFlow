import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
    AlertCircle,
    Captions,
    CheckCircle2,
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
import { MindyGirlPortrait } from '@/features/ai/components/MindyAvatar';
import { MINDY_NAME } from '@/features/ai/config/crewPersonas';
import {
    buildSingleQuestionLiveDoubtPrompt,
    stripHtmlAndMarkdown,
} from '@/features/quiz/live/vivaEngine';
import {
    AiQuotaBadge,
    AiQuotaExhaustedBanner,
    useAiQuotaOverview,
} from '@/features/ai/quota';

export interface QuestionLiveDoubtStatusSnapshot {
    connectionState: 'idle' | 'connecting' | 'connected' | 'error' | 'disconnected';
    isSpeaking: boolean;
    isMuted: boolean;
}

export interface QuestionLiveDoubtDialogProps {
    isOpen: boolean;
    onClose: () => void;
    question: Question;
    userSelectedAnswer?: string | null;
    correctOptionNumber?: number | null;
    languageMode?: 'bilingual' | 'english' | 'hindi';
    onStatusChange?: (status: QuestionLiveDoubtStatusSnapshot) => void;
}

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

const THINKING_OPTIONS: Array<{ value: MindyThinkingMode; label: string; caption: string }> = [
    { value: 'off', label: 'Off', caption: 'Fastest Voice' },
    { value: 'low', label: 'Low', caption: 'Balanced' },
    { value: 'high', label: 'High', caption: 'Deep Think' },
];

const QuestionLiveDoubtFloatingInner: React.FC<
    Omit<QuestionLiveDoubtDialogProps, 'isOpen'> & { titleId: string }
> = ({
    onClose,
    question,
    userSelectedAnswer,
    correctOptionNumber,
    languageMode = 'bilingual',
    onStatusChange,
    titleId,
}) => {
    const { user, profile } = useAuth();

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
        isReconnecting,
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
        scheduleGracefulDisconnect,
        sendToolResponse,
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
    const [isExpandedOpen, setIsExpandedOpen] = useState(false);
    const [showMicDisclosure, setShowMicDisclosure] = useState(false);
    const autoStartedRef = useRef(false);
    const onStatusChangeRef = useRef(onStatusChange);
    onStatusChangeRef.current = onStatusChange;

    const isActiveSpeaking = agentState === 'speaking' || isSpeaking;

    useEffect(() => {
        onStatusChangeRef.current?.({
            connectionState,
            isSpeaking: isActiveSpeaking,
            isMuted,
        });
    }, [connectionState, isActiveSpeaking, isMuted]);

    const startDoubtVoiceSession = useCallback(() => {
        void connect(doubtContext.systemInstruction, voiceName, {
            speed: voiceSpeed,
            thinkingMode,
            preferredModel,
            enableSearch: false,
            enableVivaTool: false,
            enableEndCallTool: true,
            initialGreetingPrompt: doubtContext.initialGreetingPrompt,
            onVoiceEndRequested: ({ source, toolCall }) => {
                if (source === 'tool' && toolCall) {
                    sendToolResponse(toolCall.id, toolCall.name, {
                        status: 'ending_call',
                        instruction: 'Say one brief warm goodbye sentence in the user language and stop.',
                    });
                }
                scheduleGracefulDisconnect('voice_ended', () => {
                    setIsExpandedOpen(false);
                    onClose();
                });
            },
        });
    }, [
        connect,
        doubtContext.initialGreetingPrompt,
        doubtContext.systemInstruction,
        onClose,
        preferredModel,
        scheduleGracefulDisconnect,
        sendToolResponse,
        thinkingMode,
        voiceName,
        voiceSpeed,
    ]);

    // Auto-connect on mount (after mic consent) so Mindy speaks immediately without covering the question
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
            disconnect('page_exit');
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
        setIsExpandedOpen(false);
        disconnect('user_ended');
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

    const formatTime = (secs: number) => {
        const m = Math.floor(secs / 60).toString().padStart(2, '0');
        const s = (secs % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const subtitleHasHindi = DEVANAGARI_REGEX.test(currentSubtitle);
    const stemSnippet = stripHtmlAndMarkdown(
        languageMode === 'hindi' && question.question_hi ? question.question_hi : question.question
    );
    const attemptShortLabel =
        doubtContext.attemptStatus === 'correct'
            ? 'Your Attempt: Correct'
            : doubtContext.attemptStatus === 'incorrect'
              ? 'Your Attempt: Wrong'
              : 'Unattempted';

    const pillStatusText =
        connectionState === 'connecting'
            ? `Connecting ${MINDY_NAME}…`
            : connectionState === 'connected'
              ? isReconnecting
                  ? 'Reconnecting…'
                  : isActiveSpeaking
                    ? currentSubtitle || `${MINDY_NAME} is speaking…`
                    : isMuted
                      ? 'Mic muted · Tap to unmute'
                      : currentSubtitle || `Listening · Ask about this question`
              : isFeaturePaused
                ? 'Live AI is paused'
                : isQuotaExhausted
                  ? 'Daily limit reached'
                  : connectionState === 'error'
                    ? errorMsg || 'Connection failed'
                    : `Ready · ${MINDY_NAME} Live`;

    return (
        <>
            {/* Non-blocking Gemini-Live-style floating mini-pill docked safely above bottom nav/footer */}
            <div
                data-testid="question-live-doubt-root"
                role="region"
                aria-label={`${MINDY_NAME} floating live voice tutor`}
                className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+82px)] z-[10020] pointer-events-none px-3 flex flex-col items-center gap-2"
            >
                {(isQuotaExhausted || isFeaturePaused) && connectionState !== 'connected' ? (
                    <div className="pointer-events-auto w-full max-w-md shadow-xl rounded-2xl">
                        <AiQuotaExhaustedBanner
                            featureLabel="Daily voice chat"
                            message={
                                isFeaturePaused
                                    ? errorMsg || 'Live AI Talk is currently paused by administrator.'
                                    : errorCode === 'weekly_quota_exceeded' ||
                                        (liveTalkQuota?.weekly_limit !== null &&
                                            liveTalkQuota?.weekly_remaining === 0)
                                      ? 'Weekly voice chat limit reached.'
                                      : errorMsg || 'Daily voice chat limit reached.'
                            }
                            resetAt={resolvedResetAt}
                            isDisabled={isFeaturePaused}
                            onBack={handleClose}
                        />
                    </div>
                ) : null}

                {connectionState === 'connected' && quotaWarningSeconds !== null && (
                    <div
                        role="status"
                        className="pointer-events-auto inline-flex items-center gap-1.5 text-amber-950 bg-amber-50/95 border border-amber-300 px-3 py-1 rounded-full text-[11px] font-extrabold shadow-md"
                    >
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{quotaWarningSeconds}s voice quota left today</span>
                    </div>
                )}

                {/* Compact Floating Control Orb / Pill */}
                <div className="pointer-events-auto w-full max-w-md rounded-full bg-slate-950/95 text-white border border-indigo-400/40 shadow-[0_14px_38px_rgba(15,23,42,0.45)] backdrop-blur-xl px-2 py-1.5 flex items-center gap-2">
                    {/* Mindy Avatar Ring */}
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('selection');
                            setIsExpandedOpen(true);
                        }}
                        aria-label={`Open ${MINDY_NAME} subtitles and voice controls`}
                        className={cn(
                            'relative w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer ring-2',
                            connectionState === 'connecting'
                                ? 'ring-amber-400/80 animate-pulse'
                                : isActiveSpeaking
                                  ? 'ring-emerald-400 shadow-[0_0_16px_rgba(52,211,153,0.65)]'
                                  : isMuted
                                    ? 'ring-rose-400/75'
                                    : 'ring-indigo-400/75'
                        )}
                    >
                        <MindyGirlPortrait
                            size={36}
                            state={
                                connectionState === 'connecting'
                                    ? 'thinking'
                                    : isActiveSpeaking
                                      ? 'cheering'
                                      : 'waving'
                            }
                        />
                    </button>

                    {/* Live Subtitle + Grounded Context Summary (tap to expand drawer) */}
                    <button
                        type="button"
                        data-testid="question-live-doubt-context-card"
                        onClick={() => {
                            triggerHaptic('light');
                            setIsExpandedOpen(true);
                        }}
                        className="flex-1 min-w-0 min-h-[44px] text-left flex flex-col justify-center cursor-pointer active:opacity-80"
                    >
                        <div className="flex items-center gap-1.5 min-w-0">
                            {connectionState === 'connecting' || isReconnecting ? (
                                <Loader2 className="w-3 h-3 animate-spin text-amber-300 shrink-0" aria-hidden="true" />
                            ) : (
                                <span
                                    className={cn(
                                        'w-1.5 h-1.5 rounded-full shrink-0',
                                        connectionState === 'connected'
                                            ? isMuted
                                                ? 'bg-rose-400'
                                                : isActiveSpeaking
                                                  ? 'bg-emerald-400 animate-pulse'
                                                  : 'bg-indigo-300 animate-pulse'
                                            : 'bg-slate-400'
                                    )}
                                />
                            )}
                            <span className="text-[11px] font-extrabold text-indigo-200 truncate">
                                {connectionState === 'connected' ? formatTime(secondsElapsed) : MINDY_NAME} ·{' '}
                                {attemptShortLabel}
                            </span>
                        </div>
                        <p
                            lang={subtitleHasHindi ? 'hi' : 'en'}
                            className="text-[11px] font-medium text-white/95 truncate"
                            aria-live="polite"
                        >
                            {showSubtitles ? pillStatusText : `Ans: ${doubtContext.correctLabel}`}
                        </p>
                    </button>

                    {/* Compact Actions: Mute, Expand, End */}
                    <div className="flex items-center gap-1 shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('selection');
                                toggleMute();
                            }}
                            disabled={connectionState !== 'connected'}
                            aria-pressed={isMuted}
                            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                            className={cn(
                                'w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-all active:scale-95 disabled:opacity-40 cursor-pointer',
                                isMuted
                                    ? 'bg-rose-500/25 text-rose-300 border border-rose-400/50'
                                    : 'bg-white/15 text-white hover:bg-white/25'
                            )}
                        >
                            {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                        </button>

                        <button
                            type="button"
                            data-testid="question-live-doubt-expand-btn"
                            onClick={() => {
                                triggerHaptic('light');
                                setIsExpandedOpen(true);
                            }}
                            aria-label="Expand live voice subtitles and settings"
                            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-white/10 hover:bg-white/20 text-indigo-100 flex items-center justify-center transition-all active:scale-95 cursor-pointer"
                        >
                            <ChevronUp className="w-4 h-4" />
                        </button>

                        <button
                            type="button"
                            data-testid="question-live-doubt-close-btn"
                            onClick={handleClose}
                            aria-label="Close Live Doubt Tutor"
                            className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center shadow-sm transition-all active:scale-95 cursor-pointer"
                        >
                            <PhoneOff className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            </div>

            {/* Optional Expandable Bottom Sheet (Full Subtitles, Question Context, Voice Settings) */}
            <NativeDialog
                isOpen={isExpandedOpen}
                onClose={() => setIsExpandedOpen(false)}
                variant="bottom-sheet"
                ariaLabelledBy={titleId}
                dataTestId="question-live-doubt-sheet"
                className="bg-white border-t border-indigo-200/80 text-slate-900 p-5 space-y-4 max-w-lg mx-auto max-h-[82dvh] overflow-y-auto"
            >
                <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <h3 id={titleId} className="text-base font-black text-slate-900 truncate">
                            {MINDY_NAME} Live Doubt
                        </h3>
                        {activeModel && (
                            <p className="text-[11px] font-semibold text-slate-500">
                                {activeModel}
                                {typeof connectionLatencyMs === 'number' ? ` · ${connectionLatencyMs}ms` : ''}
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsExpandedOpen(false)}
                        aria-label="Collapse voice panel"
                        className="w-11 h-11 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 active:scale-95 cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Live Harmonic Waveform */}
                <div className="rounded-2xl bg-indigo-50/80 border border-indigo-100 px-3 py-2 space-y-2">
                    <HarmonicStringVisualizer
                        userAnalyser={userAnalyser}
                        aiAnalyser={aiAnalyser}
                        audioVolumeRef={audioVolumeRef}
                        agentState={agentState}
                        connectionState={connectionState}
                        isMuted={isMuted}
                        height={30}
                    />
                    {showSubtitles && currentSubtitle && (
                        <p
                            lang={subtitleHasHindi ? 'hi' : 'en'}
                            className={cn(
                                'text-xs text-slate-800 font-semibold text-center',
                                subtitleHasHindi ? 'leading-[1.7]' : 'leading-snug'
                            )}
                        >
                            {currentSubtitle}
                        </p>
                    )}
                </div>

                {/* Question Attempt Context */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                        {doubtContext.attemptStatus === 'correct' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {attemptShortLabel}
                            </span>
                        ) : doubtContext.attemptStatus === 'incorrect' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700">
                                <XCircle className="w-3.5 h-3.5" />
                                {attemptShortLabel}
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700">
                                Unattempted
                            </span>
                        )}
                        <span className="text-[11px] font-bold text-indigo-800">
                            Ans: {doubtContext.correctLabel}
                        </span>
                    </div>
                    <p className="text-xs font-semibold text-slate-800 leading-snug break-words">
                        {stemSnippet}
                    </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('selection');
                            setShowSubtitles((v) => !v);
                        }}
                        aria-pressed={showSubtitles}
                        className={cn(
                            'min-h-[44px] px-3.5 rounded-xl border text-xs font-extrabold inline-flex items-center gap-1.5 active:scale-95 cursor-pointer',
                            showSubtitles
                                ? 'bg-indigo-600 border-indigo-500 text-white'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                        )}
                    >
                        <Captions className="w-4 h-4" />
                        Subtitles {showSubtitles ? 'On' : 'Off'}
                    </button>
                    <AiQuotaBadge featureName="live_talk" compact onBeforeNavigate={handleClose} />
                </div>

                {/* Voice Settings */}
                <div className="space-y-2 pt-1 border-t border-slate-100">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1">
                        <Settings2 className="w-3.5 h-3.5" />
                        Voice &amp; Speed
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

                <button
                    type="button"
                    onClick={handleClose}
                    className="w-full min-h-[48px] rounded-full bg-rose-600 hover:bg-rose-500 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 active:scale-95 cursor-pointer"
                >
                    <PhoneOff className="w-4 h-4" />
                    End Live Doubt Call
                </button>
            </NativeDialog>

            <MicrophoneDisclosureModal
                isOpen={showMicDisclosure}
                onClose={() => {
                    setShowMicDisclosure(false);
                    onClose();
                }}
                onAccept={handleAcceptMicDisclosure}
            />
        </>
    );
};

/**
 * Gemini-Live-style floating mini-pill voice doubt dock.
 * Keeps the question and explanation 100% visible & scrollable while Mindy speaks live;
 * mounts audio resources strictly while open to guarantee zero mic/socket leaks.
 */
export const QuestionLiveDoubtDialog: React.FC<QuestionLiveDoubtDialogProps> = ({
    isOpen,
    onClose,
    question,
    userSelectedAnswer,
    correctOptionNumber,
    languageMode = 'bilingual',
    onStatusChange,
}) => {
    const titleId = useId();

    if (!isOpen) return null;

    return (
        <QuestionLiveDoubtFloatingInner
            key={question.id}
            titleId={titleId}
            onClose={onClose}
            question={question}
            userSelectedAnswer={userSelectedAnswer}
            correctOptionNumber={correctOptionNumber}
            languageMode={languageMode}
            onStatusChange={onStatusChange}
        />
    );
};

export default QuestionLiveDoubtDialog;
