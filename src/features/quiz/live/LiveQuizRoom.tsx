import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
    Mic,
    MicOff,
    PhoneOff,
    Settings2,
    AlertCircle,
    Loader2,
    Captions,
    ArrowLeft,
    Eye,
    EyeOff,
    RotateCcw,
    SkipForward,
    CheckCircle2,
    XCircle,
    Trophy,
    Shuffle,
    Sparkles,
    X,
    RefreshCw,
    ListOrdered,
    Maximize2,
    Minimize2,
    ShieldCheck,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import { DB_TABLES } from '@/config/dbTables';
import { triggerHaptic } from '@/lib/haptics';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { useAuth } from '@/features/auth';
import { getUserDisplayName } from '@/utils/user';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { MicrophoneDisclosureModal } from '@/components/modals/MicrophoneDisclosureModal';
import { isFullyHydratedQuestionList } from '../components/ResultGuard';
import { fetchQuestionsByIds } from '../services/questionService';
import { isEnglishOnlyQuestion } from '../utils/questionLanguagePolicy';
import type { SavedQuiz, Question } from '../types';
import {
    FEMALE_VOICES,
    MINDY_PREFERRED_MODEL_OPTIONS,
    useLiveAPI,
    type VoicePersonality,
} from '@/features/ai/talk/useLiveAPI';
import type { LiveClientToolCall, MindyThinkingMode } from '@/features/ai/live/LiveConnection';
import { VOICE_SPEED_OPTIONS } from '@/features/ai/talk/audio-helpers';
import { HarmonicStringVisualizer } from '@/features/ai/talk/HarmonicStringVisualizer';
import { MindyAvatar } from '@/features/ai/components/MindyAvatar';
import type { MindyEmoteRequest } from '@/features/ai/components/CrewAvatar3D';
import { CREW_PERSONAS, MINDY_NAME } from '@/features/ai/config/crewPersonas';
import {
    AiQuotaExhaustedBanner,
    computeQuotaUtilization,
    formatQuotaAmount,
    getQuotaHealthTone,
    useAiQuotaOverview,
} from '@/features/ai/quota';
import { ROUTES } from '@/config/routes';
import {
    OPTION_LETTERS,
    buildVivaSystemInstruction,
    formatSingleVivaQuestionPayload,
    getExplanationSummary,
    hasMeaningfulVivaSpeech,
    resolveQuestionOptionKey,
    stripHtmlAndMarkdown,
    verifyVivaToolVerdict,
    type VivaFeedbackDepth,
    type VivaLanguage,
    type VivaPreferences,
    type VivaQuestionRecord,
    type VivaQuestionStyle,
    type VivaVerdict,
} from './vivaEngine';

export {
    buildVivaSystemInstruction,
    formatSingleVivaQuestionPayload,
    resolveQuestionOptionKey,
    verifyVivaToolVerdict,
    type VivaFeedbackDepth,
    type VivaLanguage,
    type VivaPreferences,
    type VivaQuestionRecord,
    type VivaQuestionStyle,
    type VivaVerdict,
};

const DEFAULT_VIVA_PREFS: VivaPreferences = {
    language: 'hinglish',
    questionStyle: 'with_options',
    feedbackDepth: 'detailed',
    shuffle: false,
    startQuestionNumber: 1,
    autoNextDelayMs: 2500,
    showQuestionHud: true,
};

const VIVA_PREFS_STORAGE_KEY = 'mindflow_live_viva_prefs_v1';
const DEVANAGARI_REGEX = /[\u0900-\u097F]/;
const HYDRATION_CHUNK_SIZE = 100;

const THINKING_OPTIONS: Array<{ value: MindyThinkingMode; label: string; caption: string }> = [
    { value: 'off', label: 'Off', caption: 'Auto-Advance Tool' },
    { value: 'low', label: 'Low', caption: 'Deep + Manual/Auto' },
    { value: 'high', label: 'High', caption: 'Max Reasoning' },
];

interface LastFeedbackState {
    questionNumber: number;
    verdict: VivaVerdict;
    correctLabel: string;
    studentAnswerSummary: string;
    verifiedBy: 'deterministic_option' | 'ai_semantic' | 'manual';
}

/**
 * Hydrates a custom quiz in exact canonical `sort_order` (1..N), rejecting partial/stub
 * `{ id }` lists from `syncOnLogin` or sliding-window caches and healing Supabase fallback
 * queries (`quiz_sessions.name` + `quiz_session_questions.sort_order` + `source_quiz_id`).
 */
export async function hydrateQuizForLiveViva(quizId: string): Promise<SavedQuiz | null> {
    let localQuiz: SavedQuiz | undefined;

    // 1. Offline-first 0ms IndexedDB lookup — ONLY accept if 100% hydrated (reject { id } stubs!)
    try {
        localQuiz = await db.getQuiz(quizId);
        if (localQuiz && isFullyHydratedQuestionList(localQuiz.questions)) {
            return localQuiz;
        }
    } catch (err) {
        console.warn('[LiveQuizRoom] IndexedDB getQuiz fallback:', err);
    }

    // 2. Authoritative Supabase hydration with correct column names (`name`, `sort_order`)
    let orderedIds: string[] = [];
    let resolvedName = localQuiz?.name || 'Custom Quiz';
    let resolvedMode = (localQuiz?.mode || 'learning') as SavedQuiz['mode'];
    let resolvedFilters = (localQuiz?.filters || {}) as SavedQuiz['filters'];
    let resolvedSourceId: string | null = localQuiz?.sourceQuizId ?? null;
    let resolvedCreatedAt = localQuiz?.createdAt || Date.now();
    let resolvedState = localQuiz?.state;

    const { data: sessionRow } = await supabase
        .from(DB_TABLES.QUIZ.SESSIONS)
        .select('id, name, mode, filters, state, source_quiz_id, created_at')
        .eq('id', quizId)
        .maybeSingle();

    if (sessionRow) {
        resolvedName = (sessionRow as any).name || resolvedName;
        resolvedMode = ((sessionRow as any).mode || resolvedMode) as SavedQuiz['mode'];
        resolvedFilters = ((sessionRow as any).filters || resolvedFilters) as SavedQuiz['filters'];
        resolvedSourceId = (sessionRow as any).source_quiz_id ?? resolvedSourceId;
        if (sessionRow.created_at) {
            const parsedMs = new Date(sessionRow.created_at).getTime();
            if (Number.isFinite(parsedMs)) resolvedCreatedAt = parsedMs;
        }
        if ((sessionRow as any).state && !resolvedState) {
            resolvedState = (sessionRow as any).state;
        }

        // Check direct bridge rows first, then fallback to root `source_quiz_id` for zero-duplication retakes
        const { data: directLinks } = await supabase
            .from(DB_TABLES.QUIZ.SESSION_QUESTIONS)
            .select('question_id, sort_order')
            .eq('quiz_id', sessionRow.id)
            .order('sort_order', { ascending: true });

        let linkRows = Array.isArray(directLinks) ? directLinks : [];
        if (linkRows.length === 0 && resolvedSourceId) {
            const { data: sourceLinks } = await supabase
                .from(DB_TABLES.QUIZ.SESSION_QUESTIONS)
                .select('question_id, sort_order')
                .eq('quiz_id', resolvedSourceId)
                .order('sort_order', { ascending: true });
            linkRows = Array.isArray(sourceLinks) ? sourceLinks : [];
        }

        orderedIds = linkRows
            .map((row: any) => String(row.question_id || '').trim())
            .filter(Boolean);
    }

    // Fallback to local stub IDs in exact preserved order if Supabase session query missed (e.g. offline-created)
    if (orderedIds.length === 0 && Array.isArray(localQuiz?.questions) && localQuiz.questions.length > 0) {
        orderedIds = localQuiz.questions
            .map((q: any) => String(q?.id || q?.v1_id || '').trim())
            .filter(Boolean);
    }

    if (orderedIds.length === 0) {
        return null;
    }

    // Seed already-hydrated local questions into map so we only fetch missing/stub ones
    const hydratedMap = new Map<string, Question>();
    if (Array.isArray(localQuiz?.questions)) {
        for (const q of localQuiz.questions) {
            if (q && isFullyHydratedQuestionList([q])) {
                if (q.id) hydratedMap.set(q.id, q);
                if (q.v1_id) hydratedMap.set(q.v1_id, q);
            }
        }
    }

    const missingIds = orderedIds.filter((qid) => !hydratedMap.has(qid));

    // Fetch missing question rows in safe 100-UUID chunks (supporting both UUID `id` and legacy `v1_id`)
    for (let i = 0; i < missingIds.length; i += HYDRATION_CHUNK_SIZE) {
        const chunk = missingIds.slice(i, i + HYDRATION_CHUNK_SIZE);
        const batch = await fetchQuestionsByIds(chunk);
        for (const q of batch) {
            if (q.id) hydratedMap.set(q.id, q);
            if (q.v1_id) hydratedMap.set(q.v1_id, q);
        }
    }

    const orderedQuestions = orderedIds
        .map((qid) => hydratedMap.get(qid))
        .filter((q): q is Question => Boolean(q));

    if (orderedQuestions.length === 0) return null;

    const hydratedQuiz: SavedQuiz = {
        id: sessionRow?.id || localQuiz?.id || quizId,
        sourceQuizId: resolvedSourceId,
        name: resolvedName,
        createdAt: resolvedCreatedAt,
        filters: resolvedFilters,
        mode: resolvedMode,
        questions: orderedQuestions,
        state:
            resolvedState ??
            ({
                currentQuestionIndex: 0,
                answers: {},
                status: 'paused',
                score: 0,
                bookmarks: [],
            } as unknown as SavedQuiz['state']),
    };

    // Write fully hydrated ordered questions back to IndexedDB for 0ms future starts
    void db.saveQuiz(hydratedQuiz, { skipRemotePush: true }).catch(() => {});

    return hydratedQuiz;
}

function loadSavedVivaPrefs(): VivaPreferences {
    try {
        const raw = localStorage.getItem(VIVA_PREFS_STORAGE_KEY);
        if (!raw) return DEFAULT_VIVA_PREFS;
        const parsed = JSON.parse(raw);
        return {
            language:
                parsed.language === 'hindi' || parsed.language === 'english'
                    ? parsed.language
                    : 'hinglish',
            // Default to with_options (MCQ) unless explicitly saved as blind_viva
            questionStyle: parsed.questionStyle === 'blind_viva' ? 'blind_viva' : 'with_options',
            feedbackDepth:
                parsed.feedbackDepth === 'crisp' || parsed.feedbackDepth === 'hint_first'
                    ? parsed.feedbackDepth
                    : 'detailed',
            // Never silently shuffle across new quiz launches — always start in exact test order
            shuffle: false,
            startQuestionNumber: 1,
            autoNextDelayMs:
                parsed.autoNextDelayMs === 1500 || parsed.autoNextDelayMs === 4000
                    ? parsed.autoNextDelayMs
                    : 2500,
            showQuestionHud: parsed.showQuestionHud !== false,
        };
    } catch {
        return DEFAULT_VIVA_PREFS;
    }
}

export const LiveQuizRoom: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const location = useLocation();
    const { user, profile } = useAuth();
    const returnPath = resolveSafeReturnPath(location.state) ?? '/quiz/library?tab=created';
    const activePersona = CREW_PERSONAS.milo;

    const studentFirstName = useMemo(() => {
        const full = getUserDisplayName(profile, user, '');
        return full ? full.split(/\s+/)[0] : '';
    }, [profile, user]);

    const [quiz, setQuiz] = useState<SavedQuiz | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [prefs, setPrefs] = useState<VivaPreferences>(() => loadSavedVivaPrefs());
    const [orderedQuestions, setOrderedQuestions] = useState<Question[]>([]);
    const [isWrongOnlyDrill, setIsWrongOnlyDrill] = useState(false);
    const [currentIdx, setCurrentIdx] = useState(0);
    const [recordsByQuestionId, setRecordsByQuestionId] = useState<Record<string, VivaQuestionRecord>>({});
    const [lastFeedback, setLastFeedback] = useState<LastFeedbackState | null>(null);
    const [isHudExpanded, setIsHudExpanded] = useState(false);
    const [showSubtitles, setShowSubtitles] = useState(true);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [showMicDisclosure, setShowMicDisclosure] = useState(false);
    const [sessionSummaryOpen, setSessionSummaryOpen] = useState(false);
    const [secondsElapsed, setSecondsElapsed] = useState(0);
    const [emoteRequest, setEmoteRequest] = useState<MindyEmoteRequest | null>(null);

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
        activeBackend,
        connectionLatencyMs,
        connect,
        disconnect,
        scheduleGracefulDisconnect,
        toggleMute,
        sendTextMessage,
        sendToolResponse,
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

    // Refs for deterministic exclusive state machine (zero stale closures)
    const orderedQuestionsRef = useRef<Question[]>([]);
    orderedQuestionsRef.current = orderedQuestions;
    const currentIdxRef = useRef(0);
    currentIdxRef.current = currentIdx;
    const prefsRef = useRef(prefs);
    prefsRef.current = prefs;
    const connectionStateRef = useRef(connectionState);
    connectionStateRef.current = connectionState;
    const secondsRef = useRef(0);
    secondsRef.current = secondsElapsed;
    const finalDurationRef = useRef(0);

    // Exclusive mode & deduplication refs
    const activeSessionUsesNativeToolRef = useRef<boolean>(true);
    const processedToolCallIdsRef = useRef<Set<string>>(new Set());
    const scoredQuestionIdsRef = useRef<Set<string>>(new Set());
    const userSpokeOnQuestionRef = useRef<boolean>(false);
    const fallbackHandledIdxRef = useRef<number>(-1);
    const autoNextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const wakeLockRef = useRef<any>(null);

    const updatePrefs = useCallback((patch: Partial<VivaPreferences>) => {
        setPrefs((prev) => {
            const next = { ...prev, ...patch };
            try {
                // Persist language, style, depth, delay, HUD visibility (keep shuffle non-sticky across quizzes)
                localStorage.setItem(
                    VIVA_PREFS_STORAGE_KEY,
                    JSON.stringify({ ...next, shuffle: false, startQuestionNumber: 1 })
                );
            } catch {}
            return next;
        });
    }, []);

    const clearSessionTimers = useCallback(() => {
        if (autoNextTimerRef.current) {
            clearTimeout(autoNextTimerRef.current);
            autoNextTimerRef.current = null;
        }
        if (finishTimerRef.current) {
            clearTimeout(finishTimerRef.current);
            finishTimerRef.current = null;
        }
    }, []);

    const loadQuizData = useCallback(async () => {
        if (!id) {
            setLoadError('Invalid quiz link.');
            setLoading(false);
            return;
        }
        setLoading(true);
        setLoadError(null);
        try {
            const hydrated = await hydrateQuizForLiveViva(id);
            if (!hydrated || !hydrated.questions?.length) {
                setLoadError(
                    'Could not load questions for this custom quiz. Please open it from Quiz Library once or check your connection.'
                );
                setQuiz(null);
                setOrderedQuestions([]);
            } else {
                setQuiz(hydrated);
                setIsWrongOnlyDrill(false);
                setOrderedQuestions(hydrated.questions);
                setCurrentIdx(0);
                setRecordsByQuestionId({});
                setLastFeedback(null);
            }
        } catch (err) {
            console.error('[LiveQuizRoom] Hydration error:', err);
            setLoadError('Unable to load quiz questions right now.');
        } finally {
            setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        void loadQuizData();
    }, [loadQuizData]);

    // Rebuild question order ONLY while idle before a session starts (NEVER on disconnect/scorecard or wrong-only drill!)
    const hasSessionRecords = Object.keys(recordsByQuestionId).length > 0;
    useEffect(() => {
        if (
            !quiz ||
            isWrongOnlyDrill ||
            sessionSummaryOpen ||
            hasSessionRecords ||
            connectionState === 'connected' ||
            connectionState === 'connecting'
        ) {
            return;
        }
        const base = [...quiz.questions];
        if (prefs.shuffle) {
            for (let i = base.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [base[i], base[j]] = [base[j], base[i]];
            }
        }
        setOrderedQuestions(base);
        const clampedStart = Math.max(0, Math.min(base.length - 1, (prefs.startQuestionNumber || 1) - 1));
        setCurrentIdx(clampedStart);
    }, [
        quiz,
        prefs.shuffle,
        prefs.startQuestionNumber,
        connectionState,
        sessionSummaryOpen,
        hasSessionRecords,
        isWrongOnlyDrill,
    ]);

    // Cumulative session duration timer (preserves elapsed time across auto-rollovers & manual resumes!)
    useEffect(() => {
        if (connectionState !== 'connected') {
            return;
        }
        const timer = setInterval(() => setSecondsElapsed((s) => s + 1), 1000);
        return () => clearInterval(timer);
    }, [connectionState]);

    // Screen Wake Lock so hands-free oral viva stays awake cleanly
    useEffect(() => {
        const requestWakeLock = async () => {
            try {
                const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<any> } };
                if (connectionState === 'connected' && nav.wakeLock?.request) {
                    wakeLockRef.current = await nav.wakeLock.request('screen');
                }
            } catch {
                // Ignore unsupported or battery-saver wake lock rejection
            }
        };

        const releaseWakeLock = async () => {
            try {
                await wakeLockRef.current?.release?.();
            } catch {}
            wakeLockRef.current = null;
        };

        if (connectionState === 'connected') {
            void requestWakeLock();
        } else {
            void releaseWakeLock();
        }

        const handleVisibility = () => {
            if (document.visibilityState === 'visible' && connectionStateRef.current === 'connected') {
                void requestWakeLock();
            }
        };
        document.addEventListener('visibilitychange', handleVisibility);
        return () => {
            document.removeEventListener('visibilitychange', handleVisibility);
            void releaseWakeLock();
        };
    }, [connectionState]);

    useEffect(() => {
        return () => {
            clearSessionTimers();
        };
    }, [clearSessionTimers]);

    const triggerEmote = useCallback((emoteId: MindyEmoteRequest['id']) => {
        setEmoteRequest({ id: emoteId, nonce: Date.now() + Math.random() });
    }, []);

    const openScorecardOnly = useCallback(() => {
        clearSessionTimers();
        finalDurationRef.current = secondsRef.current;
        setSessionSummaryOpen(true);
    }, [clearSessionTimers]);

    const finishVivaSession = useCallback(
        (reason: string = 'user_ended') => {
            clearSessionTimers();
            finalDurationRef.current = secondsRef.current;
            disconnect(reason);
            setSessionSummaryOpen(true);
        },
        [clearSessionTimers, disconnect]
    );

    const recordVerdictForQuestion = useCallback(
        (
            q: Question,
            questionIndex: number,
            verdict: VivaVerdict,
            studentAnswerSummary: string,
            selectedLetter: string | null,
            verifiedBy: 'deterministic_option' | 'ai_semantic' | 'manual'
        ) => {
            scoredQuestionIdsRef.current.add(q.id);
            const key = resolveQuestionOptionKey(q);
            const correctLabel = [
                key.correctLetter ? `${key.correctLetter})` : '',
                key.englishAnswer,
                key.hindiAnswer && key.hindiAnswer !== key.englishAnswer ? `(${key.hindiAnswer})` : '',
            ]
                .filter(Boolean)
                .join(' ');

            setRecordsByQuestionId((prev) => ({
                ...prev,
                [q.id]: {
                    questionId: q.id,
                    questionIndex,
                    verdict,
                    studentAnswerSummary,
                    selectedLetter,
                    verifiedBy,
                    timestamp: Date.now(),
                },
            }));

            setLastFeedback({
                questionNumber: questionIndex + 1,
                verdict,
                correctLabel,
                studentAnswerSummary,
                verifiedBy,
            });
        },
        []
    );

    // Layer 1 (EXCLUSIVE in Standard Mode): Deterministic Call-Tool-First handler with ground-truth A-F override
    const handleClientToolCall = useCallback(
        (call: LiveClientToolCall) => {
            if (call.name !== 'advance_viva_question') return;
            clearSessionTimers();

            // 1. Idempotency guard: never process the same toolCall ID twice
            if (call.id && processedToolCallIdsRef.current.has(call.id)) {
                return;
            }
            if (call.id) {
                processedToolCallIdsRef.current.add(call.id);
            }

            const questions = orderedQuestionsRef.current;
            const total = questions.length;
            const idx = currentIdxRef.current;
            const activePrefs = prefsRef.current;
            const currentQ = questions[idx];
            if (!currentQ) return;

            // 2. Epoch guard: reject stale tool calls referencing an already-completed question number
            const reportedQNum = Number(call.args?.question_number);
            if (
                Number.isFinite(reportedQNum) &&
                reportedQNum >= 1 &&
                Math.floor(reportedQNum) !== idx + 1
            ) {
                sendToolResponse(call.id, call.name, {
                    status: 'already_advanced',
                    current_question_number: idx + 1,
                    total_questions: total,
                    instruction: `You already moved past Question ${Math.floor(reportedQNum)}. Do NOT repeat it — stay on Question ${idx + 1} and wait for the student's answer.`,
                });
                return;
            }

            // 3. Deterministic Client-Side Ground-Truth Verification + Anti-Humming Gate
            const decision = verifyVivaToolVerdict(currentQ, call.args || {}, {
                questionStyle: activePrefs.questionStyle,
                rawUserTranscript: call.rawUserTranscript,
            });
            const correctLabel = [
                decision.resolvedKey.correctLetter ? `${decision.resolvedKey.correctLetter})` : '',
                decision.resolvedKey.englishAnswer,
                decision.resolvedKey.hindiAnswer &&
                decision.resolvedKey.hindiAnswer !== decision.resolvedKey.englishAnswer
                    ? `(${decision.resolvedKey.hindiAnswer})`
                    : '',
            ]
                .filter(Boolean)
                .join(' ');

            // Clarify / noise / hesitation -> zero score mutation, stay on current question
            if (decision.action === 'clarify') {
                sendToolResponse(call.id, call.name, {
                    status: 'clarify_stay',
                    question_number: idx + 1,
                    total_questions: total,
                    instruction: `The student has not committed to a clear answer for Question ${idx + 1} yet. Stay on Question ${idx + 1} (do NOT reveal the answer key) and politely ask them for their choice or if they want to skip/repeat.`,
                });
                return;
            }

            // Repeat -> zero score mutation, re-send current question cleanly
            if (decision.action === 'repeat') {
                const payload = formatSingleVivaQuestionPayload(currentQ, idx + 1, total, activePrefs, {
                    includeAnswerKey:
                        !activeSessionUsesNativeToolRef.current ||
                        activePrefs.questionStyle !== 'with_options',
                });
                sendToolResponse(call.id, call.name, {
                    status: 'repeat',
                    question_number: idx + 1,
                    total_questions: total,
                    next_prompt: payload,
                    instruction: `Read Question ${idx + 1} clearly again${activePrefs.questionStyle === 'with_options' ? ' with all options' : ''}, then STOP and wait.`,
                });
                return;
            }

            // Score current question deterministically if applicable
            if (decision.shouldScore && decision.verifiedVerdict) {
                recordVerdictForQuestion(
                    currentQ,
                    idx,
                    decision.verifiedVerdict,
                    decision.studentAnswerSummary,
                    decision.selectedLetter,
                    decision.verifiedBy
                );
                if (decision.verifiedVerdict === 'correct') {
                    triggerEmote('thumbs_up');
                } else if (decision.verifiedVerdict === 'wrong') {
                    triggerEmote('thinking_chin');
                }
            }

            const prevExplanation = getExplanationSummary(currentQ, 280);

            if (decision.action === 'end') {
                triggerEmote('victory_dance');
                sendToolResponse(call.id, call.name, {
                    status: 'viva_ended',
                    verified_verdict: decision.verifiedVerdict,
                    previous_correct_answer: correctLabel,
                    instruction:
                        'Give a warm 1-sentence sign-off congratulating the student and tell them their Oral Viva Scorecard is ready on screen.',
                });
                scheduleGracefulDisconnect('voice_ended', openScorecardOnly);
                return;
            }

            let nextIdx = idx + 1;
            if (decision.action === 'jump' && decision.targetQuestionNumber !== null) {
                nextIdx = Math.max(0, Math.min(total - 1, decision.targetQuestionNumber - 1));
            }

            if (nextIdx >= total) {
                triggerEmote('victory_dance');
                sendToolResponse(call.id, call.name, {
                    status: 'completed',
                    verified_verdict: decision.verifiedVerdict,
                    previous_question_number: idx + 1,
                    previous_correct_answer: correctLabel,
                    previous_explanation: prevExplanation,
                    total_questions: total,
                    instruction:
                        `In ONE crisp response: (1) state that Question ${idx + 1} was ${decision.verifiedVerdict ?? 'finished'} (correct answer: ${correctLabel}) with a brief 1-sentence explanation, (2) warmly congratulate the student on finishing all ${total} questions and tell them their Oral Viva Scorecard is ready on screen.`,
                });
                scheduleGracefulDisconnect('viva_completed', openScorecardOnly);
                return;
            }

            // Advance deterministically to nextIdx & instruct single-turn non-repeating delivery
            setCurrentIdx(nextIdx);
            const nextPayload = formatSingleVivaQuestionPayload(
                questions[nextIdx],
                nextIdx + 1,
                total,
                activePrefs,
                {
                    includeAnswerKey:
                        !activeSessionUsesNativeToolRef.current ||
                        activePrefs.questionStyle !== 'with_options',
                }
            );

            const antiRepetitionInstruction = decision.wasOverriddenByGroundTruth
                ? `GROUND-TRUTH OVERRIDE: The student chose ${decision.selectedLetter}, which is STRICTLY ${decision.verifiedVerdict?.toUpperCase()}! The exact correct answer for Q${idx + 1} is ${correctLabel}. In ONE single response: (1) clearly tell them Q${idx + 1} is ${decision.verifiedVerdict} and briefly explain why ${correctLabel} is right, (2) smoothly ask Question ${nextIdx + 1}${activePrefs.questionStyle === 'with_options' ? ' with ALL options' : ''}, (3) STOP and listen. NEVER repeat feedback or the question twice.`
                : decision.shouldScore && decision.verifiedVerdict
                  ? `In ONE single response: (1) if you have NOT already spoken Q${idx + 1}'s result, state that Q${idx + 1} is ${decision.verifiedVerdict} (exact answer: ${correctLabel}) with a crisp explanation — if you already gave that feedback, skip straight to Q${nextIdx + 1}, (2) ask Question ${nextIdx + 1}${activePrefs.questionStyle === 'with_options' ? ' along with ALL options' : ''}, (3) STOP and listen. NEVER repeat feedback or the question twice!`
                  : `Jump smoothly to Question ${nextIdx + 1} and ask it clearly${activePrefs.questionStyle === 'with_options' ? ' along with ALL options' : ''}, then STOP and listen.`;

            sendToolResponse(call.id, call.name, {
                status: 'next_question',
                verified_verdict: decision.verifiedVerdict,
                verified_by: decision.verifiedBy,
                previous_question_number: idx + 1,
                previous_correct_answer: correctLabel,
                previous_explanation: prevExplanation,
                question_number: nextIdx + 1,
                total_questions: total,
                next_prompt: nextPayload,
                instruction: antiRepetitionInstruction,
            });
        },
        [
            clearSessionTimers,
            openScorecardOnly,
            recordVerdictForQuestion,
            scheduleGracefulDisconnect,
            sendToolResponse,
            triggerEmote,
        ]
    );

    // Layer 2 (ONLY active when thinkingMode !== 'off' — 100% disabled in Standard Tool Mode!)
    const handleTurnComplete = useCallback(
        ({ userText, modelText }: { userText: string; modelText: string }) => {
            // CRITICAL: Never compete with Layer 1 tool progression!
            if (activeSessionUsesNativeToolRef.current) {
                return;
            }

            if (hasMeaningfulVivaSpeech(userText)) {
                userSpokeOnQuestionRef.current = true;
            }

            const idx = currentIdxRef.current;
            const questions = orderedQuestionsRef.current;
            const currentQ = questions[idx];
            if (!currentQ || fallbackHandledIdxRef.current === idx || scoredQuestionIdsRef.current.has(currentQ.id)) {
                return;
            }

            const normalizedModel = modelText.toLowerCase();
            const soundsLikeVerdictDone =
                userSpokeOnQuestionRef.current &&
                (normalizedModel.includes('next question ready') ||
                    normalizedModel.includes('agle sawal') ||
                    normalizedModel.includes('agla sawal') ||
                    normalizedModel.includes('next question') ||
                    normalizedModel.includes('अगला सवाल'));

            if (!soundsLikeVerdictDone) return;

            fallbackHandledIdxRef.current = idx;
            const clearlyWrong =
                normalizedModel.includes('galat') ||
                normalizedModel.includes('sahi nahi') ||
                normalizedModel.includes('wrong') ||
                normalizedModel.includes('incorrect') ||
                normalizedModel.includes('गलत') ||
                normalizedModel.includes('सही नहीं');
            const clearlySkipped = normalizedModel.includes('skip') || normalizedModel.includes('स्किप');
            const clearlyCorrect =
                !clearlyWrong &&
                !clearlySkipped &&
                (normalizedModel.includes('bilkul sahi') ||
                    normalizedModel.includes('absolutely right') ||
                    normalizedModel.includes('sahi jawab diya') ||
                    normalizedModel.includes('shabash') ||
                    normalizedModel.includes('बिल्कुल सही'));

            const inferredVerdict: VivaVerdict = clearlySkipped
                ? 'skipped'
                : clearlyCorrect
                  ? 'correct'
                  : 'wrong';

            recordVerdictForQuestion(
                currentQ,
                idx,
                inferredVerdict,
                userText.trim().slice(0, 120) || 'Spoken answer',
                null,
                'ai_semantic'
            );

            clearSessionTimers();
            const delayMs = prefsRef.current.autoNextDelayMs || 2500;
            autoNextTimerRef.current = setTimeout(() => {
                if (connectionStateRef.current !== 'connected') return;
                const nextIdx = idx + 1;
                if (nextIdx >= questions.length) {
                    finishVivaSession();
                    return;
                }
                userSpokeOnQuestionRef.current = false;
                setCurrentIdx(nextIdx);
                const payload = formatSingleVivaQuestionPayload(
                    questions[nextIdx],
                    nextIdx + 1,
                    questions.length,
                    prefsRef.current
                );
                sendTextMessage(payload);
            }, delayMs);
        },
        [clearSessionTimers, finishVivaSession, recordVerdictForQuestion, sendTextMessage]
    );

    const startVivaConnection = useCallback(
        (
            overrideQuestions?: Question[],
            overrideStartIdx?: number,
            startOptions?: { resumeExisting?: boolean }
        ) => {
            const activeList = overrideQuestions ?? orderedQuestionsRef.current;
            if (!quiz || activeList.length === 0) return;

            const resumeExisting = Boolean(startOptions?.resumeExisting);
            const startIdx = Math.max(
                0,
                Math.min(activeList.length - 1, overrideStartIdx ?? currentIdxRef.current)
            );

            clearSessionTimers();
            setCurrentIdx(startIdx);
            setSessionSummaryOpen(false);
            if (!resumeExisting) {
                setRecordsByQuestionId({});
                setLastFeedback(null);
                setSecondsElapsed(0);
                processedToolCallIdsRef.current.clear();
                scoredQuestionIdsRef.current.clear();
                userSpokeOnQuestionRef.current = false;
                fallbackHandledIdxRef.current = -1;
            }

            const useNativeTool = thinkingMode === 'off';
            activeSessionUsesNativeToolRef.current = useNativeTool;

            const systemInstruction = buildVivaSystemInstruction(
                quiz.name,
                activeList.length,
                prefsRef.current,
                useNativeTool,
                studentFirstName
            );
            const firstQuestionPayload = formatSingleVivaQuestionPayload(
                activeList[startIdx],
                startIdx + 1,
                activeList.length,
                prefsRef.current,
                {
                    includeAnswerKey:
                        !useNativeTool || prefsRef.current.questionStyle !== 'with_options',
                }
            );

            const greetingPrefix = resumeExisting
                ? 'Resume the live viva smoothly in ONE short phrase without re-greeting'
                : studentFirstName
                  ? `Greet ${studentFirstName} warmly in ONE short sentence`
                  : 'Start the live viva warmly with ONE short sentence';

            triggerEmote('wave');
            void connect(systemInstruction, voiceName, {
                speed: voiceSpeed,
                thinkingMode,
                preferredModel,
                enableSearch: false,
                enableVivaTool: useNativeTool,
                enableEndCallTool: useNativeTool,
                initialGreetingPrompt: `${greetingPrefix} and immediately ask Question ${startIdx + 1}:\n\n${firstQuestionPayload}`,
                onClientToolCall: handleClientToolCall,
                onTurnComplete: handleTurnComplete,
                onReconnected: ({ resumed }) => {
                    if (resumed) return;
                    const qList = orderedQuestionsRef.current;
                    const idxNow = currentIdxRef.current;
                    const qNow = qList[idxNow];
                    if (!qNow) return;
                    const anchorPayload = formatSingleVivaQuestionPayload(
                        qNow,
                        idxNow + 1,
                        qList.length,
                        prefsRef.current,
                        {
                            includeAnswerKey:
                                !activeSessionUsesNativeToolRef.current ||
                                prefsRef.current.questionStyle !== 'with_options',
                        }
                    );
                    sendTextMessage(
                        `[SEAMLESS CONNECTION RESUMED — DO NOT RE-GREET OR REPEAT PAST QUESTIONS]: Continue directly from Question ${idxNow + 1} of ${qList.length}:\n\n${anchorPayload}`
                    );
                },
                onVoiceEndRequested: ({ source, toolCall }) => {
                    triggerEmote('victory_dance');
                    if (source === 'tool' && toolCall) {
                        sendToolResponse(toolCall.id, toolCall.name, {
                            status: 'viva_ended',
                            instruction:
                                'Give a warm 1-sentence goodbye in the student language and tell them their Oral Viva Scorecard is ready on screen.',
                        });
                    }
                    scheduleGracefulDisconnect('voice_ended', openScorecardOnly);
                },
            });
        },
        [
            quiz,
            clearSessionTimers,
            thinkingMode,
            studentFirstName,
            voiceName,
            voiceSpeed,
            preferredModel,
            connect,
            handleClientToolCall,
            handleTurnComplete,
            openScorecardOnly,
            scheduleGracefulDisconnect,
            sendTextMessage,
            sendToolResponse,
            triggerEmote,
        ]
    );

    const handleToggleConnection = (resumeExisting = false, startAtIndex?: number) => {
        triggerHaptic('medium');
        if (connectionState === 'connected') {
            finishVivaSession('user_ended');
            return;
        }
        try {
            if (localStorage.getItem('mindflow_mic_disclosure_accepted') === 'true') {
                startVivaConnection(undefined, startAtIndex, { resumeExisting });
                return;
            }
        } catch {}
        setShowMicDisclosure(true);
    };

    const handleAcceptMicDisclosure = () => {
        try {
            localStorage.setItem('mindflow_mic_disclosure_accepted', 'true');
        } catch {}
        setShowMicDisclosure(false);
        startVivaConnection();
    };

    // Optional manual hands-on override helpers (always available; helpful in Deep Think mode too)
    const handleManualAction = (action: 'repeat' | 'skip' | 'mark_correct' | 'mark_wrong') => {
        if (connectionState !== 'connected' || orderedQuestions.length === 0) return;
        const currentQ = orderedQuestions[currentIdx];
        if (!currentQ) return;

        triggerHaptic('selection');
        clearSessionTimers();

        if (action === 'repeat') {
            const payload = formatSingleVivaQuestionPayload(
                currentQ,
                currentIdx + 1,
                orderedQuestions.length,
                prefs
            );
            sendTextMessage(`Please repeat Question ${currentIdx + 1} clearly:\n\n${payload}`);
            return;
        }

        const verdict: VivaVerdict =
            action === 'mark_correct' ? 'correct' : action === 'mark_wrong' ? 'wrong' : 'skipped';
        recordVerdictForQuestion(
            currentQ,
            currentIdx,
            verdict,
            action === 'skip' ? 'Skipped manually' : `Marked ${verdict} manually`,
            null,
            'manual'
        );

        const nextIdx = currentIdx + 1;
        if (nextIdx >= orderedQuestions.length) {
            finishVivaSession();
            return;
        }
        userSpokeOnQuestionRef.current = false;
        fallbackHandledIdxRef.current = currentIdx;
        setCurrentIdx(nextIdx);
        const payload = formatSingleVivaQuestionPayload(
            orderedQuestions[nextIdx],
            nextIdx + 1,
            orderedQuestions.length,
            prefs
        );
        sendTextMessage(`Move immediately to Question ${nextIdx + 1} without repeating Q${currentIdx + 1}:\n\n${payload}`);
    };

    const stats = useMemo(() => {
        let correct = 0;
        let wrong = 0;
        let skipped = 0;
        const records = Object.values(recordsByQuestionId);
        for (const rec of records) {
            if (rec.verdict === 'correct') correct++;
            else if (rec.verdict === 'wrong') wrong++;
            else skipped++;
        }
        const reviewed = records.length;
        const remaining = Math.max(0, orderedQuestions.length - reviewed);
        const attempted = correct + wrong;
        const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
        return { correct, wrong, skipped, reviewed, remaining, attempted, accuracy };
    }, [recordsByQuestionId, orderedQuestions.length]);

    const wrongQuestions = useMemo(
        () =>
            orderedQuestions.filter((q) => recordsByQuestionId[q.id]?.verdict === 'wrong'),
        [orderedQuestions, recordsByQuestionId]
    );

    const handleRetryWrongOnly = () => {
        if (wrongQuestions.length === 0) return;
        triggerHaptic('medium');
        const nextSet = [...wrongQuestions];
        setIsWrongOnlyDrill(true);
        setOrderedQuestions(nextSet);
        orderedQuestionsRef.current = nextSet;
        setCurrentIdx(0);
        currentIdxRef.current = 0;
        setRecordsByQuestionId({});
        setLastFeedback(null);
        setSessionSummaryOpen(false);
        try {
            if (localStorage.getItem('mindflow_mic_disclosure_accepted') === 'true') {
                startVivaConnection(nextSet, 0);
                return;
            }
        } catch {}
        setShowMicDisclosure(true);
    };

    const handlePracticeAllAgain = () => {
        if (!quiz) return;
        triggerHaptic('light');
        setIsWrongOnlyDrill(false);
        setOrderedQuestions([...quiz.questions]);
        setCurrentIdx(0);
        setRecordsByQuestionId({});
        setLastFeedback(null);
        setSecondsElapsed(0);
        setSessionSummaryOpen(false);
    };

    const formatTime = (secs: number) => {
        const m = Math.floor(secs / 60).toString().padStart(2, '0');
        const s = (secs % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const handleBack = () => {
        triggerHaptic('light');
        clearSessionTimers();
        disconnect('page_exit');
        navigate(returnPath, { replace: true });
    };

    const currentQuestion = orderedQuestions[currentIdx] ?? null;
    const isActiveSpeaking = agentState === 'speaking' || isSpeaking;
    const subtitleHasHindi = DEVANAGARI_REGEX.test(currentSubtitle);

    const hudStemText = useMemo(() => {
        if (!currentQuestion) return '';
        const isEnglishLocked = isEnglishOnlyQuestion(currentQuestion);
        if (!isEnglishLocked && prefs.language === 'hindi' && currentQuestion.question_hi?.trim()) {
            return stripHtmlAndMarkdown(currentQuestion.question_hi);
        }
        return stripHtmlAndMarkdown(
            currentQuestion.question || (!isEnglishLocked ? currentQuestion.question_hi : '')
        );
    }, [currentQuestion, prefs.language]);

    const hudOptions = useMemo(() => {
        if (!currentQuestion) return [];
        const useHi =
            !isEnglishOnlyQuestion(currentQuestion) &&
            prefs.language === 'hindi' &&
            Array.isArray(currentQuestion.options_hi) &&
            currentQuestion.options_hi.length > 0;
        const list = useHi ? currentQuestion.options_hi! : currentQuestion.options || [];
        return list.map((o) => stripHtmlAndMarkdown(o));
    }, [currentQuestion, prefs.language]);

    const hudQuestionHasHindi = DEVANAGARI_REGEX.test(hudStemText);

    if (loading) {
        return (
            <div
                data-testid="live-viva-loading"
                className="flex flex-col items-center justify-center h-[100dvh] min-h-[100dvh] flex-1 w-full bg-gradient-to-b from-[#7dd3fc] via-[#fde68a] to-[#bbf7d0] text-slate-900 gap-3 px-6"
            >
                <Loader2 className="animate-spin h-10 w-10 text-indigo-700" />
                <p className="text-sm font-bold text-slate-800">Preparing Live Viva with {MINDY_NAME}…</p>
            </div>
        );
    }

    if (loadError || !quiz || orderedQuestions.length === 0) {
        return (
            <div
                data-testid="live-viva-error"
                className="flex flex-col items-center justify-center h-[100dvh] min-h-[100dvh] flex-1 w-full bg-gradient-to-b from-[#bae6fd] via-[#fef3c7] to-[#dcfce7] px-6 text-center gap-4"
            >
                <div className="w-14 h-14 rounded-2xl bg-rose-100 border border-rose-200 flex items-center justify-center text-rose-600">
                    <AlertCircle className="w-7 h-7" />
                </div>
                <div className="space-y-1 max-w-sm">
                    <h1 className="text-lg font-black text-slate-900">Quiz Unavailable for Live Viva</h1>
                    <p className="text-sm text-slate-600">{loadError || 'No questions were found in this quiz.'}</p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={() => void loadQuizData()}
                        className="min-h-[44px] px-5 rounded-full bg-indigo-600 text-white text-sm font-bold inline-flex items-center gap-2 active:scale-95 shadow-md"
                    >
                        <RefreshCw className="w-4 h-4" />
                        Retry
                    </button>
                    <button
                        type="button"
                        onClick={handleBack}
                        className="min-h-[44px] px-5 rounded-full bg-white text-slate-800 border border-slate-200 text-sm font-bold active:scale-95 shadow-xs"
                    >
                        Back to Library
                    </button>
                </div>
            </div>
        );
    }

    // Auditable Non-Destructive Oral Viva Scorecard Summary
    if (sessionSummaryOpen) {
        const reviewedEntries = orderedQuestions
            .map((q, idx) => ({ q, idx, rec: recordsByQuestionId[q.id] }))
            .filter((entry): entry is { q: Question; idx: number; rec: VivaQuestionRecord } =>
                Boolean(entry.rec)
            );

        return (
            <div
                data-testid="live-viva-scorecard"
                className="min-h-[100dvh] flex-1 w-full bg-gradient-to-b from-indigo-50 via-white to-emerald-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 px-4 pt-[max(env(safe-area-inset-top,0px),16px)] pb-[max(env(safe-area-inset-bottom,0px),28px)] overflow-y-auto"
            >
                <div className="max-w-lg mx-auto space-y-5">
                    <div className="flex items-center justify-between">
                        <button
                            type="button"
                            onClick={handleBack}
                            className="min-w-[44px] min-h-[44px] rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 active:scale-95"
                            aria-label="Back to Quiz Library"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                        <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                            Oral Viva Scorecard
                        </span>
                        <div className="w-11" />
                    </div>

                    <div className="rounded-3xl bg-white dark:bg-slate-900 border border-indigo-100 dark:border-slate-800 shadow-lg p-6 text-center space-y-4">
                        <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white flex items-center justify-center shadow-lg">
                            <Trophy className="w-8 h-8" />
                        </div>
                        <div>
                            <h1 className="text-xl font-black text-slate-900 dark:text-white">
                                {isWrongOnlyDrill ? `${quiz.name} (Wrong-Only Drill)` : quiz.name}
                            </h1>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                                Live Viva with {MINDY_NAME} · {formatTime(finalDurationRef.current)} · {stats.reviewed}/{orderedQuestions.length} reviewed
                                {stats.remaining > 0 ? ` · ${stats.remaining} unasked` : ''}
                            </p>
                            <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-0.5">
                                Written quiz progress untouched
                            </p>
                        </div>

                        <div className="grid grid-cols-4 gap-2 pt-1">
                            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/50 p-3">
                                <div data-testid="viva-score-correct" className="text-lg font-black text-emerald-700 dark:text-emerald-300">
                                    {stats.correct}
                                </div>
                                <div className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">Correct</div>
                            </div>
                            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/70 dark:border-rose-800/50 p-3">
                                <div data-testid="viva-score-wrong" className="text-lg font-black text-rose-700 dark:text-rose-300">
                                    {stats.wrong}
                                </div>
                                <div className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400">Wrong</div>
                            </div>
                            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/50 p-3">
                                <div data-testid="viva-score-skipped" className="text-lg font-black text-amber-700 dark:text-amber-300">
                                    {stats.skipped}
                                </div>
                                <div className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">Skipped</div>
                            </div>
                            <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/50 p-3">
                                <div data-testid="viva-score-accuracy" className="text-lg font-black text-indigo-700 dark:text-indigo-300">
                                    {stats.accuracy}%
                                </div>
                                <div className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">Accuracy</div>
                            </div>
                        </div>

                        <div className="flex flex-col gap-2.5 pt-2">
                            {wrongQuestions.length > 0 && (
                                <button
                                    type="button"
                                    data-testid="viva-retry-wrong-btn"
                                    onClick={handleRetryWrongOnly}
                                    className="min-h-[48px] w-full rounded-full bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 active:scale-95 shadow-md cursor-pointer"
                                >
                                    <RotateCcw className="w-4 h-4" />
                                    Retry Wrong Questions Only ({wrongQuestions.length})
                                </button>
                            )}
                            <div className="flex flex-col sm:flex-row gap-2.5">
                                <button
                                    type="button"
                                    onClick={handlePracticeAllAgain}
                                    className="min-h-[48px] flex-1 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 active:scale-95 shadow-md cursor-pointer"
                                >
                                    <RotateCcw className="w-4 h-4" />
                                    Practice Full Viva Again
                                </button>
                                <button
                                    type="button"
                                    onClick={handleBack}
                                    className="min-h-[48px] flex-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-sm active:scale-95 cursor-pointer"
                                >
                                    Back to Quiz Library
                                </button>
                            </div>
                        </div>
                    </div>

                    {reviewedEntries.length > 0 && (
                        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                                    Audited Question Breakdown ({reviewedEntries.length}/{orderedQuestions.length})
                                </h2>
                            </div>
                            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                                {reviewedEntries.map(({ q, idx, rec }) => {
                                    const key = resolveQuestionOptionKey(q);
                                    const correctFormatted = [
                                        key.correctLetter ? `${key.correctLetter})` : '',
                                        key.englishAnswer,
                                        key.hindiAnswer && key.hindiAnswer !== key.englishAnswer
                                            ? `(${key.hindiAnswer})`
                                            : '',
                                    ]
                                        .filter(Boolean)
                                        .join(' ');
                                    return (
                                        <div
                                            key={q.id}
                                            className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60"
                                        >
                                            {rec.verdict === 'correct' ? (
                                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                            ) : rec.verdict === 'wrong' ? (
                                                <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                            ) : (
                                                <SkipForward className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                            )}
                                            <div className="min-w-0 flex-1 space-y-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                                                        Q{idx + 1}. {stripHtmlAndMarkdown(q.question)}
                                                    </p>
                                                    {rec.verifiedBy === 'deterministic_option' && (
                                                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 rounded-full shrink-0">
                                                            <ShieldCheck className="w-3 h-3" />
                                                            Verified
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                                    <span className="font-bold">You said:</span>{' '}
                                                    {rec.selectedLetter ? `Option ${rec.selectedLetter} · ` : ''}
                                                    {rec.studentAnswerSummary || rec.verdict}
                                                </p>
                                                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                                    <span className="font-bold">Correct Answer:</span> {correctFormatted}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div
            data-testid="live-viva-root"
            className="h-[100dvh] min-h-[100dvh] flex-1 w-full bg-gradient-to-b from-[#7dd3fc] via-[#fde68a] to-[#bbf7d0] flex flex-col items-center justify-between px-3 sm:px-4 pt-[max(env(safe-area-inset-top,0px),10px)] pb-[max(env(safe-area-inset-bottom,0px),14px)] relative overflow-hidden font-sans text-slate-900"
        >
            {/* Header */}
            <header className="w-full max-w-2xl mx-auto flex items-center justify-between z-20 min-h-[48px] shrink-0 gap-2">
                <button
                    type="button"
                    onClick={handleBack}
                    className="w-11 h-11 rounded-full flex items-center justify-center bg-white/85 backdrop-blur-md border border-indigo-200/70 text-slate-800 hover:bg-white active:scale-95 transition-all shadow-sm shrink-0 cursor-pointer"
                    aria-label="Back to Quiz Library"
                >
                    <ArrowLeft className="w-5 h-5" />
                </button>

                <div className="flex flex-col items-center min-w-0 flex-1" aria-live="polite">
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
                                    VIVA {formatTime(secondsElapsed)} · Q{currentIdx + 1}/{orderedQuestions.length}
                                </span>
                                <span className="text-[11px] font-bold text-emerald-700">✓{stats.correct}</span>
                                <span className="text-[11px] font-bold text-rose-600">✗{stats.wrong}</span>
                            </div>
                            {(activeBackend || activeModel) && (
                                <span className="text-[10px] font-semibold text-slate-700">
                                    {activeModel || 'Mindy Live'}
                                    {typeof connectionLatencyMs === 'number' ? ` · ${connectionLatencyMs}ms` : ''}
                                </span>
                            )}
                        </div>
                    ) : (
                        <div className="text-center px-3.5 py-1.5 rounded-full bg-white/85 backdrop-blur-md border border-indigo-200/70 shadow-sm max-w-full">
                            <div className="text-xs font-extrabold text-indigo-950 truncate">
                                {quiz.name} · {orderedQuestions.length} Qs
                            </div>
                        </div>
                    )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('selection');
                            updatePrefs({ showQuestionHud: !prefs.showQuestionHud });
                        }}
                        aria-pressed={prefs.showQuestionHud}
                        aria-label={prefs.showQuestionHud ? 'Hide question card' : 'Show question card'}
                        className={cn(
                            'w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border active:scale-95 transition-all shadow-sm cursor-pointer',
                            prefs.showQuestionHud
                                ? 'bg-indigo-600 border-indigo-500 text-white'
                                : 'bg-white/85 border-indigo-200/70 text-slate-700'
                        )}
                    >
                        {prefs.showQuestionHud ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            setIsSettingsOpen(true);
                        }}
                        disabled={connectionState === 'connecting'}
                        aria-label="Live Viva customization settings"
                        className="w-11 h-11 rounded-full flex items-center justify-center bg-white/85 backdrop-blur-md border border-indigo-200/70 text-slate-800 hover:bg-white active:scale-95 transition-all shadow-sm disabled:opacity-40 cursor-pointer"
                    >
                        <Settings2 className="w-5 h-5" />
                    </button>
                </div>
            </header>

            {/* Status Headline + Pre-Start Quick Mode/Order Strip OR Live Last-Q Feedback Pill */}
            <div className="w-full max-w-xl px-1 text-center z-20 mt-1 shrink-0 space-y-1.5" aria-live="polite">
                {connectionState === 'connected' && isReconnecting && (
                    <div
                        data-testid="live-viva-reconnecting-pill"
                        role="status"
                        className="inline-flex items-center gap-1.5 text-amber-950 bg-amber-50/95 border border-amber-300 px-3 py-1 rounded-full text-[11px] font-extrabold shadow-sm"
                    >
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                        <span>Reconnecting… Q{currentIdx + 1} &amp; scores saved</span>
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
                        onSwitchToChat={() => navigate(ROUTES.AI_ROUTES.CHAT)}
                        onBack={handleBack}
                    />
                ) : (
                    connectionState === 'error' && (
                        <div className="inline-flex items-center gap-2 text-rose-800 bg-rose-50/95 border border-rose-300 px-3.5 py-1.5 rounded-full text-xs font-semibold shadow-sm">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{errorMsg || 'Connection failed'}</span>
                        </div>
                    )
                )}

                {connectionState === 'connected' ? (
                    <div className="flex flex-col items-center gap-1">
                        <p className="text-xs sm:text-sm font-extrabold text-slate-800">
                            {isActiveSpeaking
                                ? `${MINDY_NAME} is speaking…`
                                : isMuted
                                  ? 'Microphone muted'
                                  : 'Hands-Free · Speak Option A–D, "Repeat", or "Skip"'}
                        </p>
                        {lastFeedback && (
                            <div
                                data-testid="live-viva-last-feedback"
                                className={cn(
                                    'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border shadow-xs max-w-full',
                                    lastFeedback.verdict === 'correct'
                                        ? 'bg-emerald-50/95 border-emerald-300 text-emerald-800'
                                        : lastFeedback.verdict === 'wrong'
                                          ? 'bg-rose-50/95 border-rose-300 text-rose-800'
                                          : 'bg-amber-50/95 border-amber-300 text-amber-800'
                                )}
                            >
                                <span className="truncate">
                                    Q{lastFeedback.questionNumber}:{' '}
                                    {lastFeedback.verdict === 'correct'
                                        ? '✓ Correct'
                                        : lastFeedback.verdict === 'wrong'
                                          ? `✗ Wrong · Ans: ${lastFeedback.correctLabel}`
                                          : `Skipped · Ans: ${lastFeedback.correctLabel}`}
                                </span>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <span
                            data-testid="live-viva-order-badge"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/85 border border-indigo-200/80 text-[11px] font-extrabold text-indigo-900 shadow-2xs"
                        >
                            {prefs.shuffle ? (
                                <Shuffle className="w-3 h-3 text-indigo-600" />
                            ) : (
                                <ListOrdered className="w-3 h-3 text-indigo-600" />
                            )}
                            {isWrongOnlyDrill
                                ? `Wrong-Only Drill (${orderedQuestions.length} Qs)`
                                : prefs.shuffle
                                  ? `Shuffled Order (${orderedQuestions.length} Qs)`
                                  : `Test Order: Q${currentIdx + 1} → Q${orderedQuestions.length}`}
                        </span>

                        <button
                            type="button"
                            data-testid="live-viva-style-quick-toggle"
                            onClick={() => {
                                triggerHaptic('selection');
                                updatePrefs({
                                    questionStyle:
                                        prefs.questionStyle === 'with_options' ? 'blind_viva' : 'with_options',
                                });
                            }}
                            aria-pressed={prefs.questionStyle === 'with_options'}
                            className={cn(
                                'min-h-[44px] px-3 py-1.5 rounded-full text-[11px] font-extrabold border shadow-2xs active:scale-95 transition-all cursor-pointer',
                                prefs.questionStyle === 'with_options'
                                    ? 'bg-indigo-600 border-indigo-500 text-white'
                                    : 'bg-amber-100 border-amber-300 text-amber-900'
                            )}
                        >
                            {prefs.questionStyle === 'with_options'
                                ? 'Mode: With Options (A–D)'
                                : 'Mode: Blind Viva (No Options)'}
                        </button>
                    </div>
                )}
            </div>

            {/* Balanced Non-Truncated Expandable Question + Options Card (~40% height) */}
            {prefs.showQuestionHud && currentQuestion && (
                <div
                    data-testid="live-viva-question-hud"
                    className={cn(
                        'w-full max-w-xl mx-auto mt-1.5 px-3.5 py-2.5 rounded-2xl bg-white/95 backdrop-blur-md border border-indigo-200/80 shadow-md z-20 shrink-0 overflow-y-auto overscroll-contain transition-[max-height] duration-200',
                        isHudExpanded ? 'max-h-[54dvh]' : 'max-h-[36dvh]'
                    )}
                >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] font-black uppercase tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 rounded-full">
                                Q{currentIdx + 1} / {orderedQuestions.length}
                            </span>
                            <span className="text-[10px] font-bold text-slate-600">
                                {prefs.questionStyle === 'blind_viva' ? 'Blind Viva' : 'MCQ · Options Read Aloud'}
                            </span>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('selection');
                                setIsHudExpanded((v) => !v);
                            }}
                            aria-label={isHudExpanded ? 'Collapse question card' : 'Expand question card'}
                            className="min-w-[44px] min-h-[44px] -my-1.5 -mr-1.5 rounded-full inline-flex items-center justify-center text-slate-500 hover:bg-indigo-50 hover:text-indigo-700 active:scale-95 cursor-pointer"
                        >
                            {isHudExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                        </button>
                    </div>

                    <p
                        lang={hudQuestionHasHindi ? 'hi' : 'en'}
                        className={cn(
                            'text-xs sm:text-sm font-bold text-slate-900 break-words',
                            hudQuestionHasHindi ? 'leading-[1.65]' : 'leading-snug'
                        )}
                    >
                        {hudStemText}
                    </p>

                    {prefs.questionStyle === 'with_options' && hudOptions.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-2">
                            {hudOptions.map((opt, idx) => (
                                <div
                                    key={idx}
                                    className="text-xs font-semibold text-slate-800 bg-slate-50/95 border border-slate-200/80 rounded-xl px-2.5 py-1.5 leading-snug break-words"
                                >
                                    <span className="font-black text-indigo-700 mr-1.5">
                                        {OPTION_LETTERS[idx] ?? idx + 1}.
                                    </span>
                                    {opt}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* 3D Mindy Sunrise Nature Valley Stage (~45% height — fills remaining 100dvh cleanly!) */}
            <div className="flex-1 min-h-[160px] w-full max-w-2xl relative z-10 flex flex-col items-center justify-center my-1">
                <div className="relative w-full flex-1 min-h-[140px] rounded-3xl overflow-hidden">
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
                                <span>Connecting Quiz Master…</span>
                            </span>
                        </div>
                    )}
                </div>

                {/* Quick manual chips (always accessible; includes Right/Wrong quick buttons in Deep Think mode) */}
                {connectionState === 'connected' && (
                    <div className="flex flex-wrap items-center justify-center gap-1.5 mt-1 shrink-0">
                        <button
                            type="button"
                            onClick={() => handleManualAction('repeat')}
                            className="min-h-[44px] px-3 rounded-full bg-white/90 border border-indigo-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1 active:scale-95 shadow-xs cursor-pointer"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Repeat
                        </button>
                        <button
                            type="button"
                            onClick={() => handleManualAction('skip')}
                            className="min-h-[44px] px-3 rounded-full bg-white/90 border border-indigo-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1 active:scale-95 shadow-xs cursor-pointer"
                        >
                            <SkipForward className="w-3.5 h-3.5" />
                            Skip / Next
                        </button>
                        {thinkingMode !== 'off' && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => handleManualAction('mark_correct')}
                                    className="min-h-[44px] px-3 rounded-full bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1 active:scale-95 shadow-xs cursor-pointer"
                                >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Correct
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleManualAction('mark_wrong')}
                                    className="min-h-[44px] px-3 rounded-full bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1 active:scale-95 shadow-xs cursor-pointer"
                                >
                                    <XCircle className="w-3.5 h-3.5" />
                                    Wrong
                                </button>
                            </>
                        )}
                    </div>
                )}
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
                        className="bg-white/95 backdrop-blur-md px-4 py-2 rounded-2xl border border-indigo-200/80 text-center shadow-md max-h-[72px] overflow-y-auto"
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
                            onClick={() => handleToggleConnection(false)}
                            aria-label="End Viva and view scorecard"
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
                ) : (hasSessionRecords || currentIdx > 0) &&
                  connectionState !== 'connecting' &&
                  !isQuotaExhausted &&
                  !isFeaturePaused ? (
                    <div className="w-full max-w-[360px] flex flex-col items-center gap-2">
                        <button
                            type="button"
                            data-testid="live-viva-resume-btn"
                            onClick={() => handleToggleConnection(true, currentIdx)}
                            className="mf-silver-shimmer min-h-[52px] w-full px-5 rounded-full text-white font-extrabold text-sm sm:text-base whitespace-nowrap shadow-[0_10px_28px_rgba(79,70,229,0.42)] ring-1 ring-white/45 active:scale-95 transition-transform bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-600 hover:from-indigo-500 hover:via-violet-500 hover:to-indigo-500 inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                            <Mic className="w-5 h-5 stroke-[2.3] shrink-0 relative z-10" aria-hidden="true" />
                            <span className="relative z-10">Resume from Q{currentIdx + 1}</span>
                        </button>
                        <div className="w-full flex items-center justify-center gap-2">
                            <button
                                type="button"
                                data-testid="live-viva-open-scorecard-btn"
                                onClick={openScorecardOnly}
                                className="min-h-[44px] flex-1 px-3 rounded-full bg-white/95 border border-indigo-200 text-indigo-900 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                            >
                                <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>View Scorecard ({stats.reviewed})</span>
                            </button>
                            <button
                                type="button"
                                data-testid="live-viva-restart-btn"
                                onClick={() => handleToggleConnection(false, 0)}
                                className="min-h-[44px] flex-1 px-3 rounded-full bg-white/85 border border-slate-300 text-slate-800 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm active:scale-95 cursor-pointer"
                            >
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span>Restart from Q1</span>
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="w-full max-w-[340px] flex items-center justify-center">
                        <button
                            type="button"
                            data-testid="live-viva-start-btn"
                            onClick={() => handleToggleConnection(false)}
                            disabled={connectionState === 'connecting' || isQuotaExhausted || isFeaturePaused}
                            className="mf-silver-shimmer min-h-[54px] w-full px-6 rounded-full text-white font-extrabold text-sm sm:text-base whitespace-nowrap shadow-[0_10px_28px_rgba(79,70,229,0.42)] ring-1 ring-white/45 active:scale-95 transition-transform disabled:opacity-60 disabled:bg-slate-400 disabled:shadow-none disabled:cursor-not-allowed bg-gradient-to-r from-indigo-600 via-violet-600 to-indigo-600 hover:from-indigo-500 hover:via-violet-500 hover:to-indigo-500 inline-flex items-center justify-center gap-2.5 cursor-pointer"
                        >
                            {connectionState === 'connecting' ? (
                                <Loader2 className="w-5 h-5 animate-spin shrink-0 relative z-10" aria-hidden="true" />
                            ) : (
                                <Mic className="w-5 h-5 stroke-[2.3] shrink-0 relative z-10" aria-hidden="true" />
                            )}
                            <span className="relative z-10">
                                {connectionState === 'connecting'
                                    ? 'Connecting…'
                                    : isFeaturePaused
                                      ? 'Currently Paused'
                                      : isQuotaExhausted
                                        ? 'Limit Reached'
                                        : connectionState === 'error'
                                          ? 'Retry Live Viva'
                                          : 'Start Hands-Free Viva'}
                            </span>
                        </button>
                    </div>
                )}
            </div>

            {/* Pre-Start & In-Session Viva Customization Sheet */}
            <NativeDialog
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                variant="bottom-sheet"
                ariaLabelledBy="live-viva-settings-title"
                className="bg-white border-t border-indigo-200/80 text-slate-900 p-5 space-y-5 max-w-lg mx-auto max-h-[88dvh] overflow-y-auto"
            >
                <div className="flex items-center justify-between">
                    <h2 id="live-viva-settings-title" className="text-base font-black text-slate-900">
                        Live Viva Customization
                    </h2>
                    <button
                        type="button"
                        onClick={() => setIsSettingsOpen(false)}
                        aria-label="Close viva settings"
                        className="w-11 h-11 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 active:scale-95 cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Compact Voice Quota Progress Bar (moved off main canvas) */}
                {liveTalkQuota && (() => {
                    const util = computeQuotaUtilization(liveTalkQuota.daily_used, liveTalkQuota.daily_limit);
                    const tone = getQuotaHealthTone(liveTalkQuota);
                    const barColor =
                        tone === 'exhausted' || tone === 'critical'
                            ? 'bg-rose-500'
                            : tone === 'warn'
                              ? 'bg-amber-500'
                              : tone === 'disabled'
                                ? 'bg-slate-400'
                                : 'bg-indigo-600';
                    const usedLabel = formatQuotaAmount(liveTalkQuota.daily_used, liveTalkQuota.quota_unit, { compact: true });
                    const limitLabel = formatQuotaAmount(liveTalkQuota.daily_limit, liveTalkQuota.quota_unit, { compact: true });
                    const remainingLabel = formatQuotaAmount(liveTalkQuota.daily_remaining, liveTalkQuota.quota_unit, { compact: true });
                    return (
                        <div
                            data-testid="live-viva-settings-quota-card"
                            className="rounded-2xl bg-slate-50 border border-slate-200/90 p-3 space-y-2"
                        >
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                                    Daily Voice Quota
                                </span>
                                <span className="text-[11px] font-bold text-slate-900 tabular-nums">
                                    {remainingLabel} left
                                </span>
                            </div>
                            <div
                                className="w-full h-2 rounded-full bg-slate-200 overflow-hidden"
                                role="progressbar"
                                aria-valuenow={util.usedPct}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label={`Voice quota used: ${usedLabel} of ${limitLabel}`}
                            >
                                <div
                                    className={cn('h-full rounded-full transition-all duration-300', barColor)}
                                    style={{ width: `${Math.max(liveTalkQuota.daily_used > 0 ? 4 : 0, util.usedPct)}%` }}
                                />
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                                <span className="tabular-nums">
                                    Used {usedLabel} / {limitLabel}
                                    {liveTalkQuota.weekly_limit !== null && liveTalkQuota.weekly_remaining !== null
                                        ? ` · Weekly ${formatQuotaAmount(liveTalkQuota.weekly_remaining, liveTalkQuota.quota_unit, { compact: true })} left`
                                        : ''}
                                </span>
                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setIsSettingsOpen(false);
                                        navigate(ROUTES.PROFILE.AI_USAGE);
                                    }}
                                    className="min-h-[44px] -my-2 px-2 text-[11px] font-extrabold text-indigo-600 hover:text-indigo-700 active:scale-95 shrink-0 cursor-pointer"
                                >
                                    Details
                                </button>
                            </div>
                        </div>
                    );
                })()}

                {/* Language */}
                <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Viva Language</div>
                    <div className="grid grid-cols-3 gap-2">
                        {([
                            { id: 'hinglish', label: 'Hinglish' },
                            { id: 'hindi', label: 'Hindi' },
                            { id: 'english', label: 'English' },
                        ] as const).map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                aria-pressed={prefs.language === item.id}
                                onClick={() => {
                                    triggerHaptic('selection');
                                    updatePrefs({ language: item.id });
                                }}
                                className={cn(
                                    'min-h-[44px] rounded-xl border text-xs font-extrabold active:scale-95 cursor-pointer',
                                    prefs.language === item.id
                                        ? 'bg-indigo-600 border-indigo-500 text-white'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                )}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Question Reading Style */}
                <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Question Style</div>
                    <div className="grid grid-cols-2 gap-2">
                        <button
                            type="button"
                            aria-pressed={prefs.questionStyle === 'with_options'}
                            onClick={() => updatePrefs({ questionStyle: 'with_options' })}
                            className={cn(
                                'min-h-[48px] px-3 rounded-xl border text-xs font-extrabold active:scale-95 cursor-pointer',
                                prefs.questionStyle === 'with_options'
                                    ? 'bg-indigo-600 border-indigo-500 text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-800'
                            )}
                        >
                            Stem + Options (MCQ)
                        </button>
                        <button
                            type="button"
                            aria-pressed={prefs.questionStyle === 'blind_viva'}
                            onClick={() => updatePrefs({ questionStyle: 'blind_viva' })}
                            className={cn(
                                'min-h-[48px] px-3 rounded-xl border text-xs font-extrabold active:scale-95 cursor-pointer',
                                prefs.questionStyle === 'blind_viva'
                                    ? 'bg-indigo-600 border-indigo-500 text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-800'
                            )}
                        >
                            Blind Viva (No Options)
                        </button>
                    </div>
                </div>

                {/* Feedback Depth */}
                <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Explanation Depth</div>
                    <div className="grid grid-cols-3 gap-2">
                        {([
                            { id: 'crisp', label: 'Crisp' },
                            { id: 'detailed', label: 'Detailed' },
                            { id: 'hint_first', label: 'Hint First' },
                        ] as const).map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                aria-pressed={prefs.feedbackDepth === item.id}
                                onClick={() => updatePrefs({ feedbackDepth: item.id })}
                                className={cn(
                                    'min-h-[44px] rounded-xl border text-xs font-extrabold active:scale-95 cursor-pointer',
                                    prefs.feedbackDepth === item.id
                                        ? 'bg-indigo-600 border-indigo-500 text-white'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                )}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Start Question & Shuffle */}
                <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                        <label htmlFor="viva-start-q" className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Start From Q# (1–{orderedQuestions.length})
                        </label>
                        <input
                            id="viva-start-q"
                            type="number"
                            min={1}
                            max={orderedQuestions.length}
                            value={prefs.startQuestionNumber}
                            onChange={(e) => {
                                const val = Math.max(1, Math.min(orderedQuestions.length, Number(e.target.value) || 1));
                                updatePrefs({ startQuestionNumber: val });
                            }}
                            className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold text-slate-900"
                        />
                    </div>
                    <div className="space-y-1">
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">Order</span>
                        <button
                            type="button"
                            aria-pressed={prefs.shuffle}
                            onClick={() => updatePrefs({ shuffle: !prefs.shuffle })}
                            className={cn(
                                'w-full min-h-[44px] px-3 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer',
                                prefs.shuffle
                                    ? 'bg-indigo-600 border-indigo-500 text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-800'
                            )}
                        >
                            {prefs.shuffle ? <Shuffle className="w-4 h-4" /> : <ListOrdered className="w-4 h-4" />}
                            {prefs.shuffle ? 'Shuffled' : 'Test Order'}
                        </button>
                    </div>
                </div>

                {/* Auto-Next Breather Delay */}
                <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Auto-Next Breather (Deep Think)</div>
                    <div className="grid grid-cols-3 gap-2">
                        {[
                            { ms: 1500, label: '1.5s · Fast' },
                            { ms: 2500, label: '2.5s · Normal' },
                            { ms: 4000, label: '4s · Relaxed' },
                        ].map((d) => (
                            <button
                                key={d.ms}
                                type="button"
                                aria-pressed={prefs.autoNextDelayMs === d.ms}
                                onClick={() => updatePrefs({ autoNextDelayMs: d.ms })}
                                className={cn(
                                    'min-h-[44px] rounded-xl border text-xs font-extrabold active:scale-95 cursor-pointer',
                                    prefs.autoNextDelayMs === d.ms
                                        ? 'bg-indigo-600 border-indigo-500 text-white'
                                        : 'bg-slate-50 border-slate-200 text-slate-800'
                                )}
                            >
                                {d.label}
                            </button>
                        ))}
                    </div>
                </div>

                {/* AI Voice Model */}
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

                {/* Mindy Voice & Speed */}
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

                {/* Thinking Mode */}
                <div className="space-y-1.5 pb-1">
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
                onClose={() => setShowMicDisclosure(false)}
                onAccept={handleAcceptMicDisclosure}
            />
        </div>
    );
};
