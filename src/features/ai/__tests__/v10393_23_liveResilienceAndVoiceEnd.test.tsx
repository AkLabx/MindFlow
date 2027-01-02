/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
    detectVoiceEndCommand,
    isExplicitVoiceEndIntent,
    VOICE_END_PHRASES_CATALOG,
} from '../live/voiceCallCommands';
import { verifyVivaToolVerdict } from '../../quiz/live/vivaEngine';
import { LiveQuizRoom } from '../../quiz/live/LiveQuizRoom';
import { QuestionLiveDoubtDialog } from '../components/QuestionLiveDoubtDialog';
import { AITalkPage } from '../talk/AITalkPage';
import type { Question } from '@/types/models';

const mockConnect = vi.fn();
const mockDisconnect = vi.fn();
const mockSendToolResponse = vi.fn();
const mockSendTextMessage = vi.fn();
const mockScheduleGracefulDisconnect = vi.fn((_reason?: string, cb?: () => void) => {
    cb?.();
});

let capturedLiveOptions: { sys?: string; voice?: string; opts?: any } | null = null;
let mockConnectionState: 'idle' | 'connecting' | 'connected' | 'error' | 'disconnected' = 'idle';
let mockIsReconnecting = false;

vi.mock('../talk/useLiveAPI', () => ({
    FEMALE_VOICES: ['Aoede', 'Kore'],
    MINDY_PREFERRED_MODEL_OPTIONS: [
        { value: 'auto', label: 'Auto (Recommended)', caption: 'Smart failover chain' },
    ],
    sanitizeMindyVoice: (v?: string) => (v === 'Kore' ? 'Kore' : 'Aoede'),
    useLiveAPI: () => ({
        connectionState: mockConnectionState,
        isReconnecting: mockIsReconnecting,
        reconnectAttempt: mockIsReconnecting ? 1 : 0,
        lastDisconnectReason: null,
        agentState: mockConnectionState === 'connected' ? 'listening' : 'idle',
        isSpeaking: false,
        errorMsg: mockConnectionState === 'error' ? 'Live voice connection dropped.' : null,
        errorCode: null,
        errorResetAt: null,
        quotaWarningSeconds: null,
        userAnalyser: null,
        aiAnalyser: null,
        audioVolumeRef: { current: 0 },
        isMuted: false,
        voiceName: 'Aoede',
        voiceSpeed: 1.0,
        thinkingMode: 'off',
        preferredModel: 'auto',
        customInstructions: '',
        activeToolStatus: null,
        currentSubtitle: '',
        activeModel: 'gemini-4-live',
        activeBackend: 'cloudflare',
        connectionLatencyMs: 120,
        transcript: [],
        connect: (sys: string, voice: string, opts: any) => {
            capturedLiveOptions = { sys, voice, opts };
            mockConnect(sys, voice, opts);
        },
        disconnect: mockDisconnect,
        scheduleGracefulDisconnect: mockScheduleGracefulDisconnect,
        toggleMute: vi.fn(),
        sendTextMessage: mockSendTextMessage,
        sendToolResponse: mockSendToolResponse,
        changeVoice: vi.fn(),
        changeVoiceSpeed: vi.fn(),
        changeThinkingMode: vi.fn(),
        changePreferredModel: vi.fn(),
        changeCustomInstructions: vi.fn(),
    }),
}));

vi.mock('../components/MindyAvatar', () => ({
    MindyAvatar: () => <div data-testid="mock-mindy-avatar" />,
    MindyGirlPortrait: () => <div data-testid="mock-mindy-portrait" />,
}));

vi.mock('../talk/HarmonicStringVisualizer', () => ({
    HarmonicStringVisualizer: () => <div data-testid="mock-harmonic-wave" />,
}));

vi.mock('../services/mindyAudioService', () => ({
    mindyAudioService: {
        preloadAll: vi.fn(),
        stopAll: vi.fn(),
        playIntroSequence: vi.fn(async () => ({ started: false, blockedByAutoplay: false })),
        playEmote: vi.fn(async () => {}),
        getAnalyser: vi.fn(() => null),
    },
}));

vi.mock('../services/fsrsMasteryEngine', () => ({
    readCachedCognitiveTwin: vi.fn(async () => null),
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: { id: 'u1', user_metadata: { full_name: 'Aalok Sharma' } },
        profile: { full_name: 'Aalok Sharma', username: 'aalok' },
        isAdmin: false,
    }),
    useProfileStats: () => ({ stats: { quizzesCompleted: 5, averageScore: 80 } }),
}));

vi.mock('@/stores/useExamContextStore', () => ({
    useExamContextStore: (selector: (s: { activeExamId: string }) => unknown) =>
        selector({ activeExamId: 'ssc-cgl' }),
}));

vi.mock('@/stores/useAppConfigStore', () => ({
    useAppConfigStore: {
        getState: () => ({
            initialize: vi.fn(async () => {}),
            config: { dashboard: {} },
        }),
    },
}));

vi.mock('@/lib/haptics', () => ({ triggerHaptic: vi.fn() }));

vi.mock('../quota', () => ({
    AiQuotaBadge: () => null,
    AiQuotaExhaustedBanner: () => null,
    computeQuotaUtilization: () => ({ usedPct: 0, remainingPct: 100 }),
    formatQuotaAmount: () => '0s',
    getQuotaHealthTone: () => 'healthy',
    useAiQuotaOverview: () => ({ overview: null, getFeature: () => null }),
}));

const Q1: Question = {
    id: 'q-1',
    v1_id: 'Q1',
    question: 'Which Article abolishes Untouchability?',
    question_hi: 'कौन सा अनुच्छेद अस्पृश्यता समाप्त करता है?',
    options: ['Article 14', 'Article 15', 'Article 17', 'Article 21'],
    options_hi: ['अनुच्छेद 14', 'अनुच्छेद 15', 'अनुच्छेद 17', 'अनुच्छेद 21'],
    correct: 'Article 17',
    sourceInfo: { examName: 'SSC CGL', examYear: 2024 },
    classification: { subject: 'Polity', topic: 'Fundamental Rights' },
    properties: { difficulty: 'Easy', questionType: 'MCQ' },
    tags: ['polity'],
    explanation: { summary: 'Article 17 abolishes untouchability.' },
};

const Q2: Question = {
    id: 'q-2',
    v1_id: 'Q2',
    question: 'When did the Revolt of 1857 start?',
    question_hi: '1857 का विद्रोह कब शुरू हुआ?',
    options: ['10 May 1857', '15 August 1857', '26 January 1857', '2 October 1857'],
    options_hi: ['10 मई 1857', '15 अगस्त 1857', '26 जनवरी 1857', '2 अक्टूबर 1857'],
    correct: '10 May 1857',
    sourceInfo: { examName: 'BPSC', examYear: 2023 },
    classification: { subject: 'History', topic: '1857 Revolt' },
    properties: { difficulty: 'Easy', questionType: 'MCQ' },
    tags: ['history'],
    explanation: { summary: 'It began in Meerut on 10 May 1857.' },
};

const mockDbGetQuiz = vi.fn();
vi.mock('@/lib/db', () => ({
    db: {
        getQuiz: (...args: any[]) => mockDbGetQuiz(...args),
        saveQuiz: vi.fn(async () => {}),
    },
}));

describe('v1.0.393.23 Live AI Resilience & Bilingual Voice-End', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        capturedLiveOptions = null;
        mockConnectionState = 'idle';
        mockIsReconnecting = false;
        localStorage.setItem('mindflow_mic_disclosure_accepted', 'true');
        localStorage.setItem('mindflow_mic_disclosure_agreed', 'true');
    });

    it('1. Matches English, Hinglish & Hindi Devanagari voice-end commands with zero exam false positives', () => {
        expect(VOICE_END_PHRASES_CATALOG.english.length).toBeGreaterThan(10);
        expect(VOICE_END_PHRASES_CATALOG.hinglish.length).toBeGreaterThan(10);
        expect(VOICE_END_PHRASES_CATALOG.hindi.length).toBeGreaterThan(10);

        const positives = [
            'Now I want to disconnect the call',
            "Now I'm going, please bye",
            'End the call please',
            'Okay hang up',
            'Thanks bye',
            'call kaat do',
            'call band karo',
            'ab main ja raha hoon',
            'ab main ja rahi hoon',
            'chalta hoon Mindy',
            'baad mein baat karte hain',
            'theek hai bye',
            'अब मैं जा रहा हूँ, बाय',
            'कॉल बंद कर दो',
            'कॉल डिस्कनेक्ट करो',
            'कॉल काट दो',
            'अलविदा',
            'ठीक है बाय',
        ];
        for (const phrase of positives) {
            expect(isExplicitVoiceEndIntent(phrase), `Expected match for: ${phrase}`).toBe(true);
            expect(detectVoiceEndCommand(phrase).confidence).toBe('high');
        }

        const negatives = [
            'Option B',
            'Option C Article 17',
            'British East India Company ka end 1858 mein hua',
            'Narmada bandh',
            'Bengal bandh movement',
            'Quit India stop movement',
            'bas option C lag raha hai',
            'hmm wait ruko',
            'Please repeat the question',
            'विकल्प B',
            '',
        ];
        for (const phrase of negatives) {
            expect(isExplicitVoiceEndIntent(phrase), `Expected NO match for: ${phrase}`).toBe(false);
        }
    });

    it('2. Blocks hallucinated Viva action="end" on non-goodbye transcripts and allows verified farewells', () => {
        const blocked = verifyVivaToolVerdict(
            Q1,
            { action: 'end', verdict: 'skipped', student_answer_summary: 'Option C' },
            { questionStyle: 'with_options', rawUserTranscript: 'Option C' }
        );
        expect(blocked.action).toBe('clarify');
        expect(blocked.shouldScore).toBe(false);

        const allowed = verifyVivaToolVerdict(
            Q1,
            { action: 'end', verdict: 'skipped', student_answer_summary: 'ab main ja raha hoon, bye' },
            { questionStyle: 'with_options', rawUserTranscript: 'ab main ja raha hoon, bye' }
        );
        expect(allowed.action).toBe('end');
        expect(allowed.shouldScore).toBe(false);
    });

    it('3. LiveQuizRoom preserves scores & Q# across drops, shows 3-way recovery, and re-anchors on non-resumed reconnect', async () => {
        mockDbGetQuiz.mockResolvedValueOnce({
            id: 'quiz-resilience-1',
            name: 'Advent of Europeans',
            createdAt: Date.now(),
            filters: {},
            mode: 'learning',
            questions: [Q1, Q2],
            state: { currentQuestionIndex: 0, answers: {}, status: 'paused', score: 0, bookmarks: [] },
        });

        const view = render(
            <MemoryRouter initialEntries={['/quiz/live/quiz-resilience-1']}>
                <Routes>
                    <Route path="/quiz/live/:id" element={<LiveQuizRoom />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('live-viva-start-btn')).toBeTruthy();
        });

        fireEvent.click(screen.getByTestId('live-viva-start-btn'));
        expect(mockConnect).toHaveBeenCalledTimes(1);
        expect(capturedLiveOptions?.opts.enableEndCallTool).toBe(true);

        // Answer Q1 -> advances to Q2 and saves score
        act(() => {
            capturedLiveOptions?.opts.onClientToolCall({
                id: 'tc-q1',
                name: 'advance_viva_question',
                args: {
                    question_number: 1,
                    student_choice_letter: 'C',
                    student_answer_summary: 'Option C Article 17',
                    verdict: 'correct',
                    action: 'next',
                },
            });
        });

        // Show subtle Reconnecting pill while connected
        mockConnectionState = 'connected';
        mockIsReconnecting = true;
        view.rerender(
            <MemoryRouter initialEntries={['/quiz/live/quiz-resilience-1']}>
                <Routes>
                    <Route path="/quiz/live/:id" element={<LiveQuizRoom />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByTestId('live-viva-reconnecting-pill').textContent).toContain('Reconnecting');
        expect(screen.getByTestId('live-viva-reconnecting-pill').textContent).toContain('Q2');

        // Simulate non-resumed rollover -> MUST re-anchor Mindy on Q2 silently
        act(() => {
            capturedLiveOptions?.opts.onReconnected({ resumed: false, reconnectCount: 1 });
        });
        expect(mockSendTextMessage).toHaveBeenCalledTimes(1);
        expect(mockSendTextMessage.mock.calls[0][0]).toContain('Question 2 of 2');

        // Simulate terminal drop mid-quiz -> MUST render Resume from Q2 / View Scorecard (1) / Restart from Q1
        mockConnectionState = 'error';
        mockIsReconnecting = false;
        view.rerender(
            <MemoryRouter initialEntries={['/quiz/live/quiz-resilience-1']}>
                <Routes>
                    <Route path="/quiz/live/:id" element={<LiveQuizRoom />} />
                </Routes>
            </MemoryRouter>
        );
        expect(screen.getByTestId('live-viva-resume-btn').textContent).toContain('Resume from Q2');
        expect(screen.getByTestId('live-viva-open-scorecard-btn').textContent).toContain('View Scorecard (1)');
        expect(screen.getByTestId('live-viva-restart-btn')).toBeTruthy();

        // Resuming keeps Q1 score intact and asks Q2
        fireEvent.click(screen.getByTestId('live-viva-resume-btn'));
        expect(mockConnect).toHaveBeenCalledTimes(2);
        expect(capturedLiveOptions?.opts.initialGreetingPrompt).toContain('Question 2');

        // Opening Scorecard still displays Q1 score (1 correct)
        fireEvent.click(screen.getByTestId('live-viva-open-scorecard-btn'));
        expect(screen.getByTestId('viva-score-correct').textContent).toBe('1');
    });

    it('4. AITalkPage and QuestionLiveDoubtDialog wire bilingual voice-end cleanly', async () => {
        const onCloseDoubt = vi.fn();
        mockConnectionState = 'connected';
        const doubtView = render(
            <QuestionLiveDoubtDialog
                isOpen
                onClose={onCloseDoubt}
                question={Q1}
                languageMode="bilingual"
            />
        );

        expect(capturedLiveOptions?.opts.enableEndCallTool).toBe(true);
        act(() => {
            capturedLiveOptions?.opts.onVoiceEndRequested({
                source: 'tool',
                phrase: 'अब मैं जा रहा हूँ, बाय',
                toolCall: { id: 'end-1', name: 'end_live_call', args: { reason: 'बाय' } },
            });
        });
        expect(mockSendToolResponse).toHaveBeenCalledWith(
            'end-1',
            'end_live_call',
            expect.objectContaining({ status: 'ending_call' })
        );
        expect(mockScheduleGracefulDisconnect).toHaveBeenCalledWith('voice_ended', expect.any(Function));
        expect(onCloseDoubt).toHaveBeenCalledTimes(1);
        doubtView.unmount();

        mockConnectionState = 'idle';
        mockIsReconnecting = false;
        render(
            <MemoryRouter initialEntries={['/ai/talk']}>
                <Routes>
                    <Route path="/ai/talk" element={<AITalkPage />} />
                </Routes>
            </MemoryRouter>
        );
        fireEvent.click(screen.getByRole('button', { name: /Start|Talk/i }));
        expect(capturedLiveOptions?.opts.enableEndCallTool).toBe(true);
        act(() => {
            capturedLiveOptions?.opts.onVoiceEndRequested({
                source: 'transcript',
                phrase: 'I am going, please bye',
            });
        });
        expect(mockScheduleGracefulDisconnect).toHaveBeenCalledTimes(2);
    });
});
