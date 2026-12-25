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
    SlidersHorizontal,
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
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import { DB_TABLES } from '@/config/dbTables';
import { triggerHaptic } from '@/lib/haptics';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { MicrophoneDisclosureModal } from '@/components/modals/MicrophoneDisclosureModal';
import { fetchQuestionsByIds } from '../services/questionService';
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

export type VivaLanguage = 'hinglish' | 'hindi' | 'english';
export type VivaQuestionStyle = 'with_options' | 'blind_viva';
export type VivaFeedbackDepth = 'crisp' | 'detailed' | 'hint_first';
export type VivaVerdict = 'correct' | 'wrong' | 'skipped';

export interface VivaPreferences {
    language: VivaLanguage;
    questionStyle: VivaQuestionStyle;
    feedbackDepth: VivaFeedbackDepth;
    shuffle: boolean;
    startQuestionNumber: number; // 1-based
    autoNextDelayMs: number;
    showQuestionHud: boolean;
}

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

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

const THINKING_OPTIONS: Array<{ value: MindyThinkingMode; label: string; caption: string }> = [
    { value: 'off', label: 'Off', caption: 'Auto-Advance Tool' },
    { value: 'low', label: 'Low', caption: 'Deep + Auto-Feed' },
    { value: 'high', label: 'High', caption: 'Max Reasoning' },
];

function stripHtmlAndMarkdown(raw?: string | null): string {
    if (!raw) return '';
    return String(raw)
        .replace(/<[^>]+>/g, ' ')
        .replace(/[*_`#]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function getExplanationSummary(q: Question): string {
    const exp = q.explanation;
    if (!exp) return '';
    const parts = [
        exp.summary,
        exp.analysis_correct,
        exp.conclusion,
        exp.fact,
    ]
        .map((p) => stripHtmlAndMarkdown(p))
        .filter(Boolean);
    return parts.join(' ').slice(0, 420);
}

/**
 * Pure helper: builds a compact, high-signal Live Viva system instruction (<2,000 chars)
 * so 50–300+ custom quiz questions NEVER overflow the proxy's 6,000-char setup cap.
 */
export function buildVivaSystemInstruction(
    quizName: string,
    totalQuestions: number,
    prefs: VivaPreferences,
    useNativeTool: boolean
): string {
    const langGuide =
        prefs.language === 'hindi'
            ? 'Speak in natural, clear conversational Hindi (feminine Hindi grammar for yourself: "मैं पूछ रही हूँ", "मैं बताती हूँ").'
            : prefs.language === 'english'
              ? 'Speak in crisp, encouraging Indian English.'
              : 'Speak in warm, energetic Indian Hinglish using feminine Hindi grammar for yourself ("मैं पूछ रही हूँ", "चलो अगला सवाल देखते हैं").';

    const styleGuide =
        prefs.questionStyle === 'blind_viva'
            ? 'Ask ONLY the question stem like a strict oral viva — do NOT read options unless the student explicitly asks for options.'
            : 'Read the question stem clearly followed by the options A, B, C, D concisely.';

    const depthGuide =
        prefs.feedbackDepth === 'crisp'
            ? 'After the student answers, confirm right/wrong in 1-2 crisp sentences with the exact correct answer.'
            : prefs.feedbackDepth === 'hint_first'
              ? 'If the student is wrong or unsure on the first try, give ONE short conceptual hint and let them try once before revealing the answer and explaining.'
              : 'After the student answers, warmly verify right/wrong, state the exact correct answer, and give a clear 2-3 sentence exam-focused explanation.';

    const progressionRule = useNativeTool
        ? `CRITICAL HANDS-FREE PROGRESSION:
- You will receive ONLY ONE question at a time. Never invent your own questions.
- NEVER reveal the confidential ANSWER_KEY before the student responds (unless they say "skip" or "I don't know").
- After verifying the student's answer and finishing your explanation for the current question, ALWAYS call the tool \`advance_viva_question\` with verdict ("correct", "wrong", or "skipped") and action ("next").
- If the student asks to repeat, call \`advance_viva_question\` with verdict="repeat", action="repeat".
- If the student asks to jump to a specific question number (e.g. "question 15 par jao"), call \`advance_viva_question\` with verdict="skipped", action="jump", target_question_number=15.
- If the student says "stop" or "end quiz", call \`advance_viva_question\` with verdict="skipped", action="end".
- Immediately after receiving the tool response containing the next question, smoothly ask that next question out loud with zero awkward pauses.`
        : `CRITICAL HANDS-FREE PROGRESSION:
- You will receive ONLY ONE question at a time in user messages. Never invent your own questions.
- NEVER reveal the confidential ANSWER_KEY before the student responds (unless they say "skip" or "I don't know").
- After verifying the student's answer and giving your explanation, end your response naturally by saying "Chalo, agle sawal par chalte hain." so the app automatically feeds you the next question.`;

    return [
        `You are ${MINDY_NAME} (she/her), MindFlow's 3D Live Oral Quiz Master built by Aalok (your creator and owner).`,
        `You are conducting a 100% hands-free live voice viva for the custom quiz "${stripHtmlAndMarkdown(quizName).slice(0, 80) || 'Custom Quiz'}" (${totalQuestions} questions total).`,
        langGuide,
        styleGuide,
        depthGuide,
        progressionRule,
        'Speak naturally with zero raw markdown, zero bullet symbols, and zero asterisks.',
    ].join('\n');
}

/**
 * Pure helper: formats ONE question payload cleanly for on-demand 1-by-1 streaming.
 */
export function formatSingleVivaQuestionPayload(
    q: Question,
    questionNumber1Based: number,
    totalQuestions: number,
    prefs: VivaPreferences
): string {
    const useHindi = prefs.language === 'hindi' && Boolean(q.question_hi?.trim());
    const stem = stripHtmlAndMarkdown(useHindi ? q.question_hi : q.question);
    const optsRaw =
        useHindi && Array.isArray(q.options_hi) && q.options_hi.length > 0
            ? q.options_hi
            : Array.isArray(q.options)
              ? q.options
              : [];

    const optionsBlock =
        prefs.questionStyle === 'with_options' && optsRaw.length > 0
            ? `OPTIONS:\n${optsRaw
                  .map((o, idx) => `${OPTION_LETTERS[idx] ?? idx + 1}) ${stripHtmlAndMarkdown(o)}`)
                  .join('\n')}`
            : 'MODE: Blind Viva (do NOT read options unless student asks for them).';

    const correctIdx = optsRaw.findIndex(
        (opt) => stripHtmlAndMarkdown(opt).toLowerCase() === stripHtmlAndMarkdown(q.correct).toLowerCase()
    );
    const correctLabel =
        correctIdx >= 0
            ? `${OPTION_LETTERS[correctIdx]}) ${stripHtmlAndMarkdown(optsRaw[correctIdx])}`
            : stripHtmlAndMarkdown(q.correct);

    const explanation = getExplanationSummary(q);

    return [
        `[LIVE VIVA QUESTION ${questionNumber1Based} OF ${totalQuestions}]`,
        `QUESTION: ${stem}`,
        optionsBlock,
        `[CONFIDENTIAL ANSWER_KEY — DO NOT REVEAL BEFORE STUDENT ANSWERS]: ${correctLabel}`,
        explanation ? `[EXPLANATION NOTES]: ${explanation}` : '',
        'Ask this question now in a warm, natural voice and wait for the student to answer.',
    ]
        .filter(Boolean)
        .join('\n');
}

async function hydrateQuizForLiveViva(quizId: string): Promise<SavedQuiz | null> {
    // 1. Offline-first 0ms IndexedDB lookup
    try {
        const local = await db.getQuiz(quizId);
        if (local && Array.isArray(local.questions) && local.questions.length > 0) {
            return local;
        }
    } catch (err) {
        console.warn('[LiveQuizRoom] IndexedDB getQuiz fallback:', err);
    }

    // 2. Supabase fallback with source_quiz_id lineage + 100-UUID chunked hydration
    const { data: sessionRow, error: sessionErr } = await supabase
        .from(DB_TABLES.QUIZ.SESSIONS)
        .select('id, quiz_name, mode, filters, source_quiz_id, created_at')
        .eq('id', quizId)
        .maybeSingle();

    if (sessionErr || !sessionRow) {
        return null;
    }

    const rootQuizId = (sessionRow as any).source_quiz_id || sessionRow.id;
    const { data: linkRows, error: linkErr } = await supabase
        .from(DB_TABLES.QUIZ.SESSION_QUESTIONS)
        .select('question_id, question_order')
        .eq('quiz_id', rootQuizId)
        .order('question_order', { ascending: true });

    if (linkErr || !Array.isArray(linkRows) || linkRows.length === 0) {
        return null;
    }

    const orderedIds = linkRows
        .map((row: any) => String(row.question_id || '').trim())
        .filter(Boolean);

    if (orderedIds.length === 0) return null;

    // Fetch question rows in safe 100-UUID chunks so 200-300+ question quizzes never hit URL limits
    const hydratedMap = new Map<string, Question>();
    for (let i = 0; i < orderedIds.length; i += HYDRATION_CHUNK_SIZE) {
        const chunk = orderedIds.slice(i, i + HYDRATION_CHUNK_SIZE);
        const batch = await fetchQuestionsByIds(chunk);
        for (const q of batch) {
            hydratedMap.set(q.id, q);
        }
    }

    const orderedQuestions = orderedIds
        .map((qid) => hydratedMap.get(qid))
        .filter((q): q is Question => Boolean(q));

    if (orderedQuestions.length === 0) return null;

    return {
        id: sessionRow.id,
        sourceQuizId: (sessionRow as any).source_quiz_id ?? null,
        name: (sessionRow as any).quiz_name || 'Custom Quiz',
        createdAt: sessionRow.created_at ? new Date(sessionRow.created_at).getTime() : Date.now(),
        filters: ((sessionRow as any).filters || {}) as SavedQuiz['filters'],
        mode: ((sessionRow as any).mode || 'learning') as SavedQuiz['mode'],
        questions: orderedQuestions,
        state: {
            currentQuestionIndex: 0,
            answers: {},
            status: 'paused',
            score: 0,
            bookmarks: [],
        } as unknown as SavedQuiz['state'],
    };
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
            questionStyle: parsed.questionStyle === 'blind_viva' ? 'blind_viva' : 'with_options',
            feedbackDepth:
                parsed.feedbackDepth === 'crisp' || parsed.feedbackDepth === 'hint_first'
                    ? parsed.feedbackDepth
                    : 'detailed',
            shuffle: Boolean(parsed.shuffle),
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
    const returnPath = resolveSafeReturnPath(location.state) ?? '/quiz/library?tab=created';
    const activePersona = CREW_PERSONAS.milo;

    const [quiz, setQuiz] = useState<SavedQuiz | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [prefs, setPrefs] = useState<VivaPreferences>(() => loadSavedVivaPrefs());
    const [orderedQuestions, setOrderedQuestions] = useState<Question[]>([]);
    const [currentIdx, setCurrentIdx] = useState(0);
    const [verdicts, setVerdicts] = useState<Record<number, VivaVerdict>>({});
    const [answerRevealedForIdx, setAnswerRevealedForIdx] = useState<number | null>(null);
    const [showSubtitles, setShowSubtitles] = useState(true);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [showMicDisclosure, setShowMicDisclosure] = useState(false);
    const [sessionSummaryOpen, setSessionSummaryOpen] = useState(false);
    const [secondsElapsed, setSecondsElapsed] = useState(0);
    const [emoteRequest, setEmoteRequest] = useState<MindyEmoteRequest | null>(null);

    const {
        connectionState,
        agentState,
        isSpeaking,
        errorMsg,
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
        toggleMute,
        sendTextMessage,
        sendToolResponse,
        changeVoice,
        changeVoiceSpeed,
        changeThinkingMode,
        changePreferredModel,
    } = useLiveAPI();

    // Refs for synchronous dual-layer hands-free state machine
    const orderedQuestionsRef = useRef<Question[]>([]);
    orderedQuestionsRef.current = orderedQuestions;
    const currentIdxRef = useRef(0);
    currentIdxRef.current = currentIdx;
    const prefsRef = useRef(prefs);
    prefsRef.current = prefs;
    const isSpeakingRef = useRef(isSpeaking);
    isSpeakingRef.current = isSpeaking;
    const connectionStateRef = useRef(connectionState);
    connectionStateRef.current = connectionState;
    const secondsRef = useRef(0);
    secondsRef.current = secondsElapsed;
    const finalDurationRef = useRef(0);
    const userSpokeOnQuestionRef = useRef(false);
    const toolHandledQuestionIdxRef = useRef<number>(-1);
    const autoNextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const wakeLockRef = useRef<any>(null);

    const updatePrefs = useCallback((patch: Partial<VivaPreferences>) => {
        setPrefs((prev) => {
            const next = { ...prev, ...patch };
            try {
                localStorage.setItem(VIVA_PREFS_STORAGE_KEY, JSON.stringify(next));
            } catch {}
            return next;
        });
    }, []);

    const clearAutoNextTimer = useCallback(() => {
        if (autoNextTimerRef.current) {
            clearTimeout(autoNextTimerRef.current);
            autoNextTimerRef.current = null;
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
                setLoadError('Could not load questions for this custom quiz. Please open it from Quiz Library once or check your connection.');
                setQuiz(null);
                setOrderedQuestions([]);
            } else {
                setQuiz(hydrated);
                setOrderedQuestions(hydrated.questions);
                setCurrentIdx(0);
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

    // Rebuild question order when shuffle / startQuestionNumber changes while idle
    useEffect(() => {
        if (!quiz || connectionState === 'connected' || connectionState === 'connecting') return;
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
    }, [quiz, prefs.shuffle, prefs.startQuestionNumber, connectionState]);

    // Session duration timer
    useEffect(() => {
        if (connectionState !== 'connected') {
            setSecondsElapsed(0);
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
            clearAutoNextTimer();
        };
    }, [clearAutoNextTimer]);

    const triggerEmote = useCallback((emoteId: MindyEmoteRequest['id']) => {
        setEmoteRequest({ id: emoteId, nonce: Date.now() + Math.random() });
    }, []);

    const finishVivaSession = useCallback(() => {
        clearAutoNextTimer();
        finalDurationRef.current = secondsRef.current;
        disconnect();
        setSessionSummaryOpen(true);
    }, [clearAutoNextTimer, disconnect]);

    // Layer 1: Primary zero-touch progression via Gemini client-forwarded `advance_viva_question` tool
    const handleClientToolCall = useCallback(
        (call: LiveClientToolCall) => {
            if (call.name !== 'advance_viva_question') return;
            clearAutoNextTimer();

            const questions = orderedQuestionsRef.current;
            const total = questions.length;
            const idx = currentIdxRef.current;
            const activePrefs = prefsRef.current;

            const rawVerdict = String(call.args?.verdict || 'skipped').toLowerCase();
            const rawAction = String(call.args?.action || 'next').toLowerCase();
            const targetQNum = Number(call.args?.target_question_number);

            toolHandledQuestionIdxRef.current = idx;
            userSpokeOnQuestionRef.current = false;

            if (rawVerdict === 'correct' || rawVerdict === 'wrong' || rawVerdict === 'skipped') {
                setVerdicts((prev) => ({ ...prev, [idx]: rawVerdict }));
                setAnswerRevealedForIdx(idx);
                if (rawVerdict === 'correct') {
                    triggerEmote('thumbs_up');
                } else if (rawVerdict === 'wrong') {
                    triggerEmote('thinking_chin');
                }
            }

            if (rawAction === 'repeat') {
                const payload = formatSingleVivaQuestionPayload(questions[idx], idx + 1, total, activePrefs);
                sendToolResponse(call.id, call.name, {
                    status: 'repeat',
                    question_number: idx + 1,
                    total_questions: total,
                    next_prompt: payload,
                });
                return;
            }

            if (rawAction === 'end') {
                triggerEmote('victory_dance');
                sendToolResponse(call.id, call.name, {
                    status: 'viva_ended',
                    message: 'Warmly congratulate the student on finishing their viva and give a brief 1-sentence sign-off.',
                });
                setTimeout(() => {
                    if (connectionStateRef.current === 'connected') {
                        finishVivaSession();
                    }
                }, 4200);
                return;
            }

            let nextIdx = idx + 1;
            if (rawAction === 'jump' && Number.isFinite(targetQNum)) {
                nextIdx = Math.max(0, Math.min(total - 1, Math.floor(targetQNum) - 1));
            }

            if (nextIdx >= total) {
                triggerEmote('victory_dance');
                sendToolResponse(call.id, call.name, {
                    status: 'completed',
                    total_questions: total,
                    message:
                        'All questions in this quiz are complete! Congratulate the student warmly in 2 sentences and tell them their Oral Viva Scorecard is ready on screen.',
                });
                setTimeout(() => {
                    if (connectionStateRef.current === 'connected') {
                        finishVivaSession();
                    }
                }, 5000);
                return;
            }

            setCurrentIdx(nextIdx);
            setAnswerRevealedForIdx(null);
            const nextPayload = formatSingleVivaQuestionPayload(
                questions[nextIdx],
                nextIdx + 1,
                total,
                activePrefs
            );
            sendToolResponse(call.id, call.name, {
                status: 'next_question',
                question_number: nextIdx + 1,
                total_questions: total,
                next_prompt: nextPayload,
            });
        },
        [clearAutoNextTimer, finishVivaSession, sendToolResponse, triggerEmote]
    );

    // Layer 2: Hands-Free turnComplete fallback auto-feeder (for Thinking Mode or when tool isn't invoked)
    const handleTurnComplete = useCallback(
        ({ userText, modelText }: { userText: string; modelText: string }) => {
            if (userText.trim().length > 0) {
                userSpokeOnQuestionRef.current = true;
            }

            const idx = currentIdxRef.current;
            const questions = orderedQuestionsRef.current;
            if (!questions.length || toolHandledQuestionIdxRef.current === idx) {
                return;
            }

            const normalizedModel = modelText.toLowerCase();
            const soundsLikeVerdictDone =
                userSpokeOnQuestionRef.current &&
                (normalizedModel.includes('agle sawal') ||
                    normalizedModel.includes('next question') ||
                    normalizedModel.includes('agla sawal') ||
                    normalizedModel.includes('correct answer') ||
                    normalizedModel.includes('sahi jawab') ||
                    normalizedModel.includes('sahi uttar') ||
                    normalizedModel.includes('moving on'));

            if (!soundsLikeVerdictDone) return;

            // Infer approximate verdict for scorecard in fallback mode
            const inferredVerdict: VivaVerdict =
                normalizedModel.includes('bilkul sahi') ||
                normalizedModel.includes('absolutely right') ||
                normalizedModel.includes('correct!') ||
                normalizedModel.includes('shabash') ||
                normalizedModel.includes('great job')
                    ? 'correct'
                    : normalizedModel.includes('skip')
                      ? 'skipped'
                      : 'wrong';

            setVerdicts((prev) => (prev[idx] ? prev : { ...prev, [idx]: inferredVerdict }));
            setAnswerRevealedForIdx(idx);

            clearAutoNextTimer();
            const delayMs = prefsRef.current.autoNextDelayMs || 2500;
            autoNextTimerRef.current = setTimeout(() => {
                if (connectionStateRef.current !== 'connected') return;
                if (toolHandledQuestionIdxRef.current === idx) return;

                const nextIdx = idx + 1;
                if (nextIdx >= questions.length) {
                    finishVivaSession();
                    return;
                }
                userSpokeOnQuestionRef.current = false;
                setCurrentIdx(nextIdx);
                setAnswerRevealedForIdx(null);
                const payload = formatSingleVivaQuestionPayload(
                    questions[nextIdx],
                    nextIdx + 1,
                    questions.length,
                    prefsRef.current
                );
                sendTextMessage(payload);
            }, delayMs);
        },
        [clearAutoNextTimer, finishVivaSession, sendTextMessage]
    );

    const startVivaConnection = useCallback(() => {
        if (!quiz || orderedQuestions.length === 0) return;
        const startIdx = Math.max(0, Math.min(orderedQuestions.length - 1, currentIdx));
        setCurrentIdx(startIdx);
        setVerdicts({});
        setAnswerRevealedForIdx(null);
        setSessionSummaryOpen(false);
        userSpokeOnQuestionRef.current = false;
        toolHandledQuestionIdxRef.current = -1;

        const useNativeTool = thinkingMode === 'off';
        const systemInstruction = buildVivaSystemInstruction(
            quiz.name,
            orderedQuestions.length,
            prefs,
            useNativeTool
        );
        const firstQuestionPayload = formatSingleVivaQuestionPayload(
            orderedQuestions[startIdx],
            startIdx + 1,
            orderedQuestions.length,
            prefs
        );

        triggerEmote('wave');
        void connect(systemInstruction, voiceName, {
            speed: voiceSpeed,
            thinkingMode,
            preferredModel,
            enableSearch: false,
            enableVivaTool: useNativeTool,
            initialGreetingPrompt: `Start the live viva warmly with a 1-sentence greeting and immediately ask Question ${startIdx + 1}:\n\n${firstQuestionPayload}`,
            onClientToolCall: handleClientToolCall,
            onTurnComplete: handleTurnComplete,
        });
    }, [
        quiz,
        orderedQuestions,
        currentIdx,
        thinkingMode,
        prefs,
        voiceName,
        voiceSpeed,
        preferredModel,
        connect,
        handleClientToolCall,
        handleTurnComplete,
        triggerEmote,
    ]);

    const handleToggleConnection = () => {
        triggerHaptic('medium');
        if (connectionState === 'connected') {
            finishVivaSession();
            return;
        }
        try {
            if (localStorage.getItem('mindflow_mic_disclosure_accepted') === 'true') {
                startVivaConnection();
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

    // Optional manual hands-on override helpers (never required — 100% hands-free works automatically)
    const handleManualAction = (action: 'repeat' | 'skip' | 'next') => {
        if (connectionState !== 'connected' || orderedQuestions.length === 0) return;
        triggerHaptic('selection');
        clearAutoNextTimer();

        if (action === 'repeat') {
            const payload = formatSingleVivaQuestionPayload(
                orderedQuestions[currentIdx],
                currentIdx + 1,
                orderedQuestions.length,
                prefs
            );
            sendTextMessage(`Please repeat this question clearly:\n\n${payload}`);
            return;
        }

        if (action === 'skip') {
            setVerdicts((prev) => ({ ...prev, [currentIdx]: 'skipped' }));
        }
        const nextIdx = currentIdx + 1;
        if (nextIdx >= orderedQuestions.length) {
            finishVivaSession();
            return;
        }
        userSpokeOnQuestionRef.current = false;
        toolHandledQuestionIdxRef.current = currentIdx;
        setCurrentIdx(nextIdx);
        setAnswerRevealedForIdx(null);
        const payload = formatSingleVivaQuestionPayload(
            orderedQuestions[nextIdx],
            nextIdx + 1,
            orderedQuestions.length,
            prefs
        );
        sendTextMessage(`Move immediately to Question ${nextIdx + 1}:\n\n${payload}`);
    };

    const stats = useMemo(() => {
        let correct = 0;
        let wrong = 0;
        let skipped = 0;
        Object.values(verdicts).forEach((v) => {
            if (v === 'correct') correct++;
            else if (v === 'wrong') wrong++;
            else skipped++;
        });
        const attempted = correct + wrong;
        const accuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
        return { correct, wrong, skipped, attempted, accuracy };
    }, [verdicts]);

    const formatTime = (secs: number) => {
        const m = Math.floor(secs / 60).toString().padStart(2, '0');
        const s = (secs % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const handleBack = () => {
        triggerHaptic('light');
        disconnect();
        navigate(returnPath, { replace: true });
    };

    const currentQuestion = orderedQuestions[currentIdx] ?? null;
    const isActiveSpeaking = agentState === 'speaking' || isSpeaking;
    const subtitleHasHindi = DEVANAGARI_REGEX.test(currentSubtitle);

    if (loading) {
        return (
            <div
                data-testid="live-viva-loading"
                className="flex flex-col items-center justify-center min-h-[100dvh] w-full bg-gradient-to-b from-[#7dd3fc] via-[#fde68a] to-[#bbf7d0] text-slate-900 gap-3 px-6"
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
                className="flex flex-col items-center justify-center min-h-[100dvh] w-full bg-gradient-to-b from-[#bae6fd] via-[#fef3c7] to-[#dcfce7] px-6 text-center gap-4"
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

    // Non-Destructive Oral Viva Scorecard Summary
    if (sessionSummaryOpen) {
        return (
            <div
                data-testid="live-viva-scorecard"
                className="min-h-[100dvh] w-full bg-gradient-to-b from-indigo-50 via-white to-emerald-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 px-4 pt-[max(env(safe-area-inset-top,0px),16px)] pb-[max(env(safe-area-inset-bottom,0px),24px)] overflow-y-auto"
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
                            <h1 className="text-xl font-black text-slate-900 dark:text-white">{quiz.name}</h1>
                            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1">
                                Live Oral Viva with {MINDY_NAME} · {formatTime(finalDurationRef.current)} · Written quiz progress untouched
                            </p>
                        </div>

                        <div className="grid grid-cols-4 gap-2 pt-2">
                            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/50 p-3">
                                <div className="text-lg font-black text-emerald-700 dark:text-emerald-300">{stats.correct}</div>
                                <div className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">Correct</div>
                            </div>
                            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200/70 dark:border-rose-800/50 p-3">
                                <div className="text-lg font-black text-rose-700 dark:text-rose-300">{stats.wrong}</div>
                                <div className="text-[10px] font-bold uppercase text-rose-600 dark:text-rose-400">Wrong</div>
                            </div>
                            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200/70 dark:border-amber-800/50 p-3">
                                <div className="text-lg font-black text-amber-700 dark:text-amber-300">{stats.skipped}</div>
                                <div className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">Skipped</div>
                            </div>
                            <div className="rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/50 p-3">
                                <div className="text-lg font-black text-indigo-700 dark:text-indigo-300">{stats.accuracy}%</div>
                                <div className="text-[10px] font-bold uppercase text-indigo-600 dark:text-indigo-400">Accuracy</div>
                            </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setSessionSummaryOpen(false);
                                    setCurrentIdx(0);
                                    setVerdicts({});
                                }}
                                className="min-h-[48px] flex-1 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 active:scale-95 shadow-md"
                            >
                                <RotateCcw className="w-4 h-4" />
                                Practice Viva Again
                            </button>
                            <button
                                type="button"
                                onClick={handleBack}
                                className="min-h-[48px] flex-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-sm active:scale-95"
                            >
                                Back to Quiz Library
                            </button>
                        </div>
                    </div>

                    {Object.keys(verdicts).length > 0 && (
                        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                                Reviewed Questions ({Object.keys(verdicts).length}/{orderedQuestions.length})
                            </h2>
                            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                                {Object.entries(verdicts)
                                    .sort((a, b) => Number(a[0]) - Number(b[0]))
                                    .map(([idxStr, verdict]) => {
                                        const q = orderedQuestions[Number(idxStr)];
                                        if (!q) return null;
                                        return (
                                            <div
                                                key={idxStr}
                                                className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60"
                                            >
                                                {verdict === 'correct' ? (
                                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                                                ) : verdict === 'wrong' ? (
                                                    <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                                ) : (
                                                    <SkipForward className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                                                )}
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2">
                                                        Q{Number(idxStr) + 1}. {stripHtmlAndMarkdown(q.question)}
                                                    </p>
                                                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                                                        Ans: {stripHtmlAndMarkdown(q.correct)}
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
            className="h-full max-h-[100dvh] w-full bg-gradient-to-b from-[#7dd3fc] via-[#fde68a] to-[#bbf7d0] flex flex-col items-center justify-between px-4 pt-[max(env(safe-area-inset-top,0px),10px)] pb-[max(env(safe-area-inset-bottom,0px),14px)] relative overflow-hidden font-sans text-slate-900"
        >
            {/* Header */}
            <header className="w-full max-w-2xl mx-auto flex items-center justify-between z-20 min-h-[48px] shrink-0 gap-2">
                <button
                    type="button"
                    onClick={handleBack}
                    className="w-11 h-11 rounded-full flex items-center justify-center bg-white/80 backdrop-blur-md border border-indigo-200/70 text-slate-800 hover:bg-white active:scale-95 transition-all shadow-sm shrink-0"
                    aria-label="Back to Quiz Library"
                >
                    <ArrowLeft className="w-5 h-5" />
                </button>

                <div className="flex flex-col items-center min-w-0 flex-1" aria-live="polite">
                    {connectionState === 'connected' ? (
                        <div className="flex flex-col items-center gap-0.5">
                            <div className="flex items-center gap-2 bg-white/90 backdrop-blur-md border border-indigo-200/80 px-3 py-1 rounded-full shadow-sm">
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
                        <div className="text-center px-3.5 py-1.5 rounded-full bg-white/80 backdrop-blur-md border border-indigo-200/70 shadow-sm max-w-full">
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
                            'w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md border active:scale-95 transition-all shadow-sm',
                            prefs.showQuestionHud
                                ? 'bg-indigo-600 border-indigo-500 text-white'
                                : 'bg-white/80 border-indigo-200/70 text-slate-700'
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
                        className="w-11 h-11 rounded-full flex items-center justify-center bg-white/80 backdrop-blur-md border border-indigo-200/70 text-slate-800 hover:bg-white active:scale-95 transition-all shadow-sm disabled:opacity-40"
                    >
                        <Settings2 className="w-5 h-5" />
                    </button>
                </div>
            </header>

            {/* Error or Hands-Free Status Pill */}
            <div className="w-full max-w-md px-2 text-center z-20 mt-1 shrink-0" aria-live="polite">
                {connectionState === 'error' && (
                    <div className="inline-flex items-center gap-2 text-rose-800 bg-rose-50/95 border border-rose-300 px-3.5 py-1.5 rounded-full text-xs font-semibold shadow-sm mb-1">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{errorMsg || 'Connection failed'}</span>
                    </div>
                )}
                <p className="text-xs sm:text-sm font-extrabold text-slate-800">
                    {connectionState === 'connecting'
                        ? `Connecting ${MINDY_NAME} Live Quiz Master…`
                        : connectionState === 'connected'
                          ? isActiveSpeaking
                              ? `${MINDY_NAME} is speaking… (Hands-Free Viva)`
                              : isMuted
                                ? 'Microphone muted'
                                : 'Hands-Free · Speak your answer, "Repeat", or "Skip"'
                          : `100% Hands-Free Voice Viva · ${orderedQuestions.length} Questions Ready`}
                </p>
            </div>

            {/* Spoiler-Free Compact Question HUD (Toggleable) */}
            {prefs.showQuestionHud && currentQuestion && (
                <div
                    data-testid="live-viva-question-hud"
                    className="w-full max-w-lg mx-auto mt-1.5 px-3.5 py-2.5 rounded-2xl bg-white/88 backdrop-blur-md border border-indigo-200/80 shadow-md z-20 shrink-0 max-h-[145px] overflow-y-auto"
                >
                    <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full">
                            Q{currentIdx + 1} / {orderedQuestions.length}
                        </span>
                        <span className="text-[10px] font-bold text-slate-500">
                            {prefs.questionStyle === 'blind_viva' ? 'Blind Viva Mode' : 'Stem + Options'}
                        </span>
                    </div>
                    <p className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">
                        {stripHtmlAndMarkdown(
                            prefs.language === 'hindi' && currentQuestion.question_hi
                                ? currentQuestion.question_hi
                                : currentQuestion.question
                        )}
                    </p>
                    {prefs.questionStyle === 'with_options' && Array.isArray(currentQuestion.options) && currentQuestion.options.length > 0 && (
                        <div className="grid grid-cols-2 gap-1 mt-1.5">
                            {(prefs.language === 'hindi' && currentQuestion.options_hi?.length
                                ? currentQuestion.options_hi
                                : currentQuestion.options
                            ).map((opt, idx) => (
                                <div
                                    key={idx}
                                    className="text-[11px] font-semibold text-slate-700 bg-slate-50/90 border border-slate-200/70 rounded-lg px-2 py-1 truncate"
                                >
                                    <span className="font-black text-indigo-700 mr-1">{OPTION_LETTERS[idx] ?? idx + 1}.</span>
                                    {stripHtmlAndMarkdown(opt)}
                                </div>
                            ))}
                        </div>
                    )}
                    {answerRevealedForIdx === currentIdx && (
                        <div className="mt-1.5 text-[11px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1">
                            ✓ Answer: {stripHtmlAndMarkdown(currentQuestion.correct)}
                        </div>
                    )}
                </div>
            )}

            {/* 3D Mindy Sunrise Nature Valley Stage */}
            <div className="flex-1 min-h-0 w-full relative z-10 flex flex-col items-center justify-center my-1">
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
                            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/90 border border-indigo-200 backdrop-blur-md text-xs font-bold text-indigo-800 shadow-lg">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Connecting Quiz Master…</span>
                            </span>
                        </div>
                    )}
                </div>

                {/* Optional quick manual chips (always accessible, never required in hands-free mode) */}
                {connectionState === 'connected' && (
                    <div className="flex items-center justify-center gap-2 mt-1 shrink-0">
                        <button
                            type="button"
                            onClick={() => handleManualAction('repeat')}
                            className="min-h-[36px] px-3 rounded-full bg-white/85 border border-indigo-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1 active:scale-95 shadow-xs"
                        >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Repeat
                        </button>
                        <button
                            type="button"
                            onClick={() => handleManualAction('skip')}
                            className="min-h-[36px] px-3 rounded-full bg-white/85 border border-indigo-200 text-xs font-bold text-slate-800 inline-flex items-center gap-1 active:scale-95 shadow-xs"
                        >
                            <SkipForward className="w-3.5 h-3.5" />
                            Skip / Next
                        </button>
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
                    height={36}
                />
            </div>

            {/* Live Subtitles */}
            {showSubtitles && currentSubtitle && connectionState === 'connected' && (
                <div className="w-full max-w-lg px-2 my-1 z-20 shrink-0">
                    <div
                        className="bg-white/90 backdrop-blur-md px-4 py-2 rounded-2xl border border-indigo-200/80 text-center shadow-md max-h-[78px] overflow-y-auto"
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
                                'min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-all active:scale-95 border shadow-sm',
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
                            aria-label="End Viva and view scorecard"
                            className="w-16 h-16 bg-rose-600 hover:bg-rose-500 text-white rounded-full shadow-lg active:scale-95 transition-all flex items-center justify-center border-4 border-white/90"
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
                                'min-w-[52px] min-h-[52px] rounded-full flex items-center justify-center transition-all active:scale-95 border shadow-sm',
                                isMuted
                                    ? 'bg-rose-100 text-rose-700 border-rose-300'
                                    : 'bg-emerald-600 text-white border-emerald-500'
                            )}
                        >
                            {isMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                        </button>
                    </div>
                ) : (
                    <div className="w-full max-w-[320px] flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setIsSettingsOpen(true);
                            }}
                            className="min-h-[52px] px-4 rounded-full bg-white/90 hover:bg-white border border-indigo-200 text-indigo-950 font-bold text-xs inline-flex items-center gap-1.5 active:scale-95 shadow-sm shrink-0"
                        >
                            <SlidersHorizontal className="w-4 h-4" />
                            Customize
                        </button>
                        <button
                            type="button"
                            data-testid="live-viva-start-btn"
                            onClick={handleToggleConnection}
                            disabled={connectionState === 'connecting'}
                            className="min-h-[52px] flex-1 px-6 rounded-full text-white font-extrabold text-sm sm:text-base shadow-lg active:scale-95 transition-transform disabled:opacity-60 bg-indigo-600 hover:bg-indigo-500"
                        >
                            {connectionState === 'connecting'
                                ? 'Connecting…'
                                : connectionState === 'error'
                                  ? 'Retry Live Viva'
                                  : 'Start Hands-Free Viva'}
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
                        className="w-11 h-11 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 active:scale-95"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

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
                                    'min-h-[44px] rounded-xl border text-xs font-extrabold active:scale-95',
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
                                'min-h-[48px] px-3 rounded-xl border text-xs font-extrabold active:scale-95',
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
                                'min-h-[48px] px-3 rounded-xl border text-xs font-extrabold active:scale-95',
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
                                    'min-h-[44px] rounded-xl border text-xs font-extrabold active:scale-95',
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
                                'w-full min-h-[44px] px-3 rounded-xl border text-xs font-extrabold inline-flex items-center justify-center gap-1.5 active:scale-95',
                                prefs.shuffle
                                    ? 'bg-indigo-600 border-indigo-500 text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-800'
                            )}
                        >
                            <Shuffle className="w-4 h-4" />
                            {prefs.shuffle ? 'Shuffled' : 'Sequential'}
                        </button>
                    </div>
                </div>

                {/* Auto-Next Breather Delay */}
                <div className="space-y-1.5">
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Auto-Next Breather</div>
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
                                    'min-h-[44px] rounded-xl border text-xs font-extrabold active:scale-95',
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
                                    'min-h-[48px] px-2.5 py-1.5 rounded-xl border text-left active:scale-95 flex flex-col justify-center',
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
                                'min-h-[44px] rounded-xl border text-xs font-extrabold uppercase active:scale-95',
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
                                'min-h-[44px] rounded-xl border text-xs font-extrabold active:scale-95',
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
                                    'min-h-[48px] px-2 rounded-xl border flex flex-col items-center justify-center active:scale-95',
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
