/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
    buildSingleQuestionLiveDoubtPrompt,
    buildVivaSystemInstruction,
    formatSingleVivaQuestionPayload,
    hasMeaningfulVivaSpeech,
    isFillerOrNoiseUtterance,
    resolveQuestionOptionKey,
    verifyVivaToolVerdict,
    type VivaPreferences,
} from '../../quiz/live/vivaEngine';
import { LiveQuizRoom, hydrateQuizForLiveViva } from '../../quiz/live/LiveQuizRoom';
import {
    FLIGHT_DURATION_MS,
    MERGE_PULSE_DURATION_MS,
} from '../components/MindyAiOrbFlightOverlay';
import {
    VIVA_BUTTERFLY_COUNT,
    VIVA_BUTTERFLY_EXPAND_MS,
    VIVA_BUTTERFLY_SHATTER_MS,
    VivaButterflyTransitionOverlay,
    buildButterflyShards,
    triggerVivaButterflyTransition,
} from '../components/VivaButterflyTransitionOverlay';
import { SolutionAskAiCard } from '../../mock-tests/components/SolutionAskAiCard';
import { VIVA_TOOL_DECLARATION, WORKER_VERSION } from '../../../../cloudflare-live-proxy/src/workerCore.js';
import type { Question } from '@/types/models';

const mockConnect = vi.fn();
const mockDisconnect = vi.fn();
const mockSendToolResponse = vi.fn();
const mockSendTextMessage = vi.fn();
let capturedLiveOptions: any = null;
let mockLiveConnectionState: 'idle' | 'connecting' | 'connected' | 'error' | 'disconnected' = 'idle';

vi.mock('../talk/useLiveAPI', () => ({
    FEMALE_VOICES: ['Aoede', 'Kore'],
    MINDY_PREFERRED_MODEL_OPTIONS: [
        { value: 'auto', label: 'Auto (Recommended)', caption: 'Smart failover chain' },
        { value: 'gemini-4-live', label: 'Gemini 4 Live', caption: 'Fastest & smartest voice' },
    ],
    useLiveAPI: () => ({
        connectionState: mockLiveConnectionState,
        isReconnecting: false,
        agentState: mockLiveConnectionState === 'connected' ? 'listening' : 'idle',
        isSpeaking: false,
        errorMsg: null,
        userAnalyser: null,
        aiAnalyser: null,
        audioVolumeRef: { current: 0 },
        isMuted: false,
        voiceName: 'Aoede',
        voiceSpeed: 1.0,
        thinkingMode: 'off',
        preferredModel: 'auto',
        currentSubtitle: '',
        activeModel: 'gemini-4-live',
        activeBackend: 'cloudflare',
        connectionLatencyMs: 180,
        connect: (sys: string, voice: string, opts: any) => {
            capturedLiveOptions = { sys, voice, opts };
            mockConnect(sys, voice, opts);
        },
        disconnect: mockDisconnect,
        scheduleGracefulDisconnect: vi.fn((_reason?: string, cb?: () => void) => cb?.()),
        toggleMute: vi.fn(),
        sendTextMessage: mockSendTextMessage,
        sendToolResponse: mockSendToolResponse,
        changeVoice: vi.fn(),
        changeVoiceSpeed: vi.fn(),
        changeThinkingMode: vi.fn(),
        changePreferredModel: vi.fn(),
    }),
}));

vi.mock('../components/MindyAvatar', () => ({
    MindyAvatar: () => <div data-testid="mock-mindy-avatar" />,
    MindyGirlPortrait: () => <div data-testid="mock-mindy-portrait" />,
}));

vi.mock('../talk/HarmonicStringVisualizer', () => ({
    HarmonicStringVisualizer: () => <div data-testid="mock-harmonic-wave" />,
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: { id: 'user-1', email: 'aalok@example.com', user_metadata: { full_name: 'Aalok Sharma' } },
        profile: { full_name: 'Aalok Sharma', username: 'aalok' },
    }),
}));

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

const mockDbGetQuiz = vi.fn();
const mockDbSaveQuiz = vi.fn(async (..._args: any[]) => {});
vi.mock('@/lib/db', () => ({
    db: {
        getQuiz: (...args: any[]) => mockDbGetQuiz(...args),
        saveQuiz: (...args: any[]) => mockDbSaveQuiz(...args),
    },
}));

const mockSupabaseFrom = vi.fn();
vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: (...args: any[]) => mockSupabaseFrom(...args),
        auth: {
            getSession: vi.fn(async () => ({
                data: { session: { access_token: 'tok' } },
                error: null,
            })),
        },
    },
}));

const mockFetchQuestionsByIds = vi.fn();
vi.mock('../../quiz/services/questionService', () => ({
    fetchQuestionsByIds: (...args: any[]) => mockFetchQuestionsByIds(...args),
}));

const Q1: Question = {
    id: 'uuid-q1',
    v1_id: 'POL17',
    question: 'Which Article of the Indian Constitution abolishes Untouchability?',
    question_hi: 'भारतीय संविधान का कौन सा अनुच्छेद अस्पृश्यता का उन्मूलन करता है?',
    options: ['Article 14', 'Article 15', 'Article 17', 'Article 21'],
    options_hi: ['अनुच्छेद 14', 'अनुच्छेद 15', 'अनुच्छेद 17', 'अनुच्छेद 21'],
    correct: 'Article 17',
    sourceInfo: { examName: 'SSC CGL', examYear: 2024 },
    classification: { subject: 'Polity', topic: 'Fundamental Rights' },
    properties: { difficulty: 'Easy', questionType: 'MCQ' },
    tags: ['polity'],
    explanation: {
        summary: 'Article 17 abolishes untouchability in any form.',
        analysis_correct: 'Article 17 is an absolute right under Right to Equality.',
        analysis_incorrect: 'Article 14 is Equality before Law; Article 15 prohibits discrimination.',
        conclusion: 'Remember 17 = Untouchability abolition.',
        fact: 'Protection of Civil Rights Act 1955 enforces Article 17.',
    },
};

const Q2: Question = {
    id: 'uuid-q2',
    v1_id: 'HIS42',
    question: 'Who founded the Maurya Empire?',
    question_hi: 'मौर्य साम्राज्य की स्थापना किसने की थी?',
    options: ['Ashoka', 'Chandragupta Maurya', 'Bindusara', 'Bimbisara'],
    options_hi: ['अशोक', 'चंद्रगुप्त मौर्य', 'बिंदुसार', 'बिंबिसार'],
    correct: 'Chandragupta Maurya',
    sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2023 },
    classification: { subject: 'History', topic: 'Ancient History' },
    properties: { difficulty: 'Easy', questionType: 'MCQ' },
    tags: ['history'],
    explanation: {
        summary: 'Chandragupta Maurya founded the Maurya Empire in 322 BCE.',
    },
};

const BASE_PREFS: VivaPreferences = {
    language: 'hinglish',
    questionStyle: 'with_options',
    feedbackDepth: 'detailed',
    shuffle: false,
    startQuestionNumber: 1,
    autoNextDelayMs: 2500,
    showQuestionHud: true,
};

describe('v1.0.390.1 — Live Viva Engine, Anti-Sycophancy Verifier, Butterfly Transition & Single-Question Live Doubt', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        capturedLiveOptions = null;
        mockLiveConnectionState = 'idle';
        localStorage.clear();
    });

    it('1. Resolves English & Hindi option keys accurately so Hindi mode never loses option letter C', () => {
        const key = resolveQuestionOptionKey(Q1);
        expect(key.correctIndex).toBe(2);
        expect(key.correctLetter).toBe('C');
        expect(key.englishAnswer).toBe('Article 17');
        expect(key.hindiAnswer).toBe('अनुच्छेद 17');

        const hindiPayload = formatSingleVivaQuestionPayload(Q1, 1, 10, {
            ...BASE_PREFS,
            language: 'hindi',
        });
        expect(hindiPayload).toContain('C) Article 17 (अनुच्छेद 17)');
        expect(hindiPayload).toContain('READ ALL OPTIONS ALOUD CLEARLY');
        expect(hindiPayload).toContain('अनुच्छेद 17');
    });

    it('2. Deterministically overrides AI sycophancy when student chooses a wrong option letter or distractor text', () => {
        // AI mistakenly says verdict='correct', but student picked Option A (Article 14) while real key is C (Article 17)
        const overriddenLetter = verifyVivaToolVerdict(Q1, {
            question_number: 1,
            student_choice_letter: 'Option A',
            student_answer_summary: 'Option A Article 14',
            verdict: 'correct',
            action: 'next',
        });
        expect(overriddenLetter.shouldScore).toBe(true);
        expect(overriddenLetter.verifiedVerdict).toBe('wrong');
        expect(overriddenLetter.verifiedBy).toBe('deterministic_option');
        expect(overriddenLetter.selectedLetter).toBe('A');
        expect(overriddenLetter.wasOverriddenByGroundTruth).toBe(true);

        // Even with student_choice_letter='NONE', speaking exact wrong option text "Article 14" overrides to 'wrong'
        const overriddenText = verifyVivaToolVerdict(Q1, {
            question_number: 1,
            student_choice_letter: 'NONE',
            student_answer_summary: 'Article 14',
            verdict: 'correct',
            action: 'next',
        });
        expect(overriddenText.verifiedVerdict).toBe('wrong');
        expect(overriddenText.selectedLetter).toBe('A');
        expect(overriddenText.wasOverriddenByGroundTruth).toBe(true);

        // Correct option C passes cleanly
        const correctChoice = verifyVivaToolVerdict(Q1, {
            question_number: 1,
            student_choice_letter: 'C',
            student_answer_summary: 'C Article 17',
            verdict: 'correct',
            action: 'next',
        });
        expect(correctChoice.verifiedVerdict).toBe('correct');
        expect(correctChoice.wasOverriddenByGroundTruth).toBe(false);

        // Noise / filler / unclear triggers clarify without scoring
        const unclear = verifyVivaToolVerdict(Q1, {
            verdict: 'unclear',
            action: 'clarify',
            student_answer_summary: 'hmm wait',
        });
        expect(unclear.shouldScore).toBe(false);
        expect(unclear.action).toBe('clarify');
        expect(unclear.verifiedVerdict).toBeNull();

        // v1.0.392.2 Anti-Humming Gates: humming/filler must NEVER be graded "correct"
        expect(isFillerOrNoiseUtterance('hmm')).toBe(true);
        expect(isFillerOrNoiseUtterance('uh um [noise]')).toBe(true);
        expect(isFillerOrNoiseUtterance('हम्म रुको')).toBe(true);
        expect(hasMeaningfulVivaSpeech('A')).toBe(true);
        expect(hasMeaningfulVivaSpeech('Option C')).toBe(true);
        expect(hasMeaningfulVivaSpeech('Article 17')).toBe(true);
        expect(hasMeaningfulVivaSpeech('1947')).toBe(true);

        const hummingHallucinatedCorrect = verifyVivaToolVerdict(
            Q1,
            {
                question_number: 1,
                student_choice_letter: 'C',
                student_answer_summary: 'hmm',
                verdict: 'correct',
                action: 'next',
            },
            { questionStyle: 'with_options', rawUserTranscript: 'hmm...' }
        );
        expect(hummingHallucinatedCorrect.shouldScore).toBe(false);
        expect(hummingHallucinatedCorrect.action).toBe('clarify');

        const ungroundedMcqCorrect = verifyVivaToolVerdict(
            Q1,
            {
                question_number: 1,
                student_choice_letter: 'NONE',
                student_answer_summary: 'some unrelated sentence',
                verdict: 'correct',
                action: 'next',
            },
            { questionStyle: 'with_options' }
        );
        expect(ungroundedMcqCorrect.shouldScore).toBe(false);
        expect(ungroundedMcqCorrect.action).toBe('clarify');

        // Withholding answer key in native tool MCQ payload
        const withheldPayload = formatSingleVivaQuestionPayload(Q1, 1, 10, BASE_PREFS, {
            includeAnswerKey: false,
        });
        expect(withheldPayload).toContain('[ANSWER KEY WITHHELD]');
        expect(withheldPayload).not.toContain('CONFIDENTIAL ANSWER_KEY');
    });

    it('3. Builds compact (<2200 chars) Call-Tool-First system prompt with profile name & updated Worker schema', () => {
        expect(WORKER_VERSION).toBe('1.0.393.23');
        expect(VIVA_TOOL_DECLARATION.parameters.properties).toHaveProperty('question_number');
        expect(VIVA_TOOL_DECLARATION.parameters.properties).toHaveProperty('student_choice_letter');
        expect(VIVA_TOOL_DECLARATION.parameters.properties).toHaveProperty('student_answer_summary');

        const sys = buildVivaSystemInstruction('Mega GS Revision', 300, BASE_PREFS, true, 'Aalok');
        expect(sys.length).toBeLessThan(2200);
        expect(sys).toContain('Student: Aalok');
        expect(sys).toContain('CALL-TOOL-FIRST');
        expect(sys).toContain('STRICT EXAMINER RULE');
        expect(sys).toContain('advance_viva_question');
    });

    it('4. Rejects IndexedDB { id } stubs and hydrates exact sort_order from Supabase (name + sort_order + v1_id)', async () => {
        // IndexedDB holds stub objects from syncOnLogin (missing question/options)
        mockDbGetQuiz.mockResolvedValueOnce({
            id: 'quiz-stub-1',
            name: 'Synced Quiz',
            questions: [{ id: 'POL17' }, { id: 'uuid-q2' }],
        });

        const selectedColumns: string[] = [];
        const orderedColumns: string[] = [];

        mockSupabaseFrom.mockImplementation((table: string) => {
            if (table === 'quiz_sessions') {
                return {
                    select: (cols: string) => {
                        selectedColumns.push(cols);
                        return {
                            eq: () => ({
                                maybeSingle: async () => ({
                                    data: {
                                        id: 'quiz-stub-1',
                                        name: 'Polity & History Sprint',
                                        mode: 'learning',
                                        filters: {},
                                        source_quiz_id: null,
                                        created_at: '2026-12-26T10:00:00Z',
                                    },
                                    error: null,
                                }),
                            }),
                        };
                    },
                };
            }
            if (table === 'quiz_session_questions') {
                return {
                    select: (cols: string) => {
                        selectedColumns.push(cols);
                        return {
                            eq: () => ({
                                order: (col: string) => {
                                    orderedColumns.push(col);
                                    return Promise.resolve({
                                        data: [
                                            { question_id: 'uuid-q2', sort_order: 0 },
                                            { question_id: 'POL17', sort_order: 1 },
                                        ],
                                        error: null,
                                    });
                                },
                            }),
                        };
                    },
                };
            }
            return {};
        });

        // Return questions in scrambled DB order to confirm exact sort_order reconstruction
        mockFetchQuestionsByIds.mockResolvedValueOnce([Q1, Q2]);

        const hydrated = await hydrateQuizForLiveViva('quiz-stub-1');
        expect(hydrated).not.toBeNull();
        expect(hydrated!.name).toBe('Polity & History Sprint');
        // Exact sort_order preserved: Q2 (sort_order 0) BEFORE Q1 (sort_order 1, matched via v1_id 'POL17')!
        expect(hydrated!.questions.map((q) => q.id)).toEqual(['uuid-q2', 'uuid-q1']);
        expect(selectedColumns[0]).toContain('name');
        expect(selectedColumns[0]).not.toContain('quiz_name');
        expect(orderedColumns).toEqual(['sort_order']);
        expect(mockDbSaveQuiz).toHaveBeenCalledTimes(1);
    });

    it('5. LiveQuizRoom fills 100dvh, enforces exclusive Layer-1 state machine, blocks double-calls & shows Retry Wrong Only', async () => {
        mockDbGetQuiz.mockResolvedValueOnce({
            id: 'quiz-live-1',
            name: 'BPSC Live Drill',
            createdAt: Date.now(),
            filters: {},
            mode: 'learning',
            questions: [Q1, Q2],
            state: { currentQuestionIndex: 0, answers: {}, status: 'paused', score: 0, bookmarks: [] },
        });
        localStorage.setItem('mindflow_mic_disclosure_accepted', 'true');

        render(
            <MemoryRouter initialEntries={['/quiz/live/quiz-live-1']}>
                <Routes>
                    <Route path="/quiz/live/:id" element={<LiveQuizRoom />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('live-viva-root')).toBeTruthy();
        });

        // Full-screen 100dvh fix verified + visible order badge
        expect(screen.getByTestId('live-viva-root').className).toContain('h-[100dvh]');
        expect(screen.getByTestId('live-viva-order-badge').textContent).toContain('Test Order: Q1 → Q2');

        // Start Hands-Free Viva
        fireEvent.click(screen.getByTestId('live-viva-start-btn'));
        expect(mockConnect).toHaveBeenCalledTimes(1);
        expect(capturedLiveOptions.sys).toContain('Student: Aalok');

        // Simulate Gemini calling advance_viva_question with WRONG choice A (while AI wrongly says 'correct')
        act(() => {
            capturedLiveOptions.opts.onClientToolCall({
                id: 'tc-1',
                name: 'advance_viva_question',
                args: {
                    question_number: 1,
                    student_choice_letter: 'A',
                    student_answer_summary: 'Option A Article 14',
                    verdict: 'correct',
                    action: 'next',
                },
            });
        });

        // Client MUST override to 'wrong' in toolResponse!
        expect(mockSendToolResponse).toHaveBeenCalledTimes(1);
        expect(mockSendToolResponse.mock.calls[0][2].verified_verdict).toBe('wrong');
        expect(mockSendToolResponse.mock.calls[0][2].question_number).toBe(2);

        // Duplicate call with same id 'tc-1' is ignored (idempotent!)
        act(() => {
            capturedLiveOptions.opts.onClientToolCall({
                id: 'tc-1',
                name: 'advance_viva_question',
                args: { question_number: 1, verdict: 'correct', action: 'next' },
            });
        });
        expect(mockSendToolResponse).toHaveBeenCalledTimes(1);

        // Stale turnComplete in Standard Tool Mode MUST be ignored completely (zero double-advance!)
        act(() => {
            capturedLiveOptions.opts.onTurnComplete({
                userText: 'Option A',
                modelText: 'Bilkul sahi jawab! Agla sawal ready.',
            });
        });
        expect(mockSendTextMessage).not.toHaveBeenCalled();

        // Stale toolCall for question_number: 1 after advancing to Q2 is rejected cleanly
        act(() => {
            capturedLiveOptions.opts.onClientToolCall({
                id: 'tc-stale',
                name: 'advance_viva_question',
                args: { question_number: 1, verdict: 'correct', action: 'next' },
            });
        });
        expect(mockSendToolResponse).toHaveBeenCalledTimes(2);
        expect(mockSendToolResponse.mock.calls[1][2].status).toBe('already_advanced');
    });

    it('6. Builds full bilingual Single-Question Live Doubt prompt with user attempt & profile name (<4600 chars)', () => {
        const ctx = buildSingleQuestionLiveDoubtPrompt({
            question: Q1,
            userSelectedAnswer: 'Article 14',
            correctOptionNumber: 3,
            languageMode: 'bilingual',
            studentName: 'Aalok Sharma',
        });

        expect(ctx.systemInstruction.length).toBeLessThanOrEqual(4600);
        expect(ctx.attemptStatus).toBe('incorrect');
        expect(ctx.systemInstruction).toContain('Name: Aalok');
        expect(ctx.systemInstruction).toContain('Which Article of the Indian Constitution abolishes Untouchability?');
        expect(ctx.systemInstruction).toContain('भारतीय संविधान का कौन सा अनुच्छेद अस्पृश्यता का उन्मूलन करता है?');
        expect(ctx.systemInstruction).toContain('C) Article 17 | अनुच्छेद 17');
        expect(ctx.systemInstruction).toContain('Official Correct Answer: C) Article 17 (अनुच्छेद 17)');
        expect(ctx.systemInstruction).toContain('Student Attempt Status: INCORRECT — Selected: A) Article 14 (अनुच्छेद 14)');
        expect(ctx.systemInstruction).toContain('Protection of Civil Rights Act 1955');
        expect(ctx.initialGreetingPrompt).toContain('Aalok');
    });

    it('7. Slows Dashboard Mindy flight to half speed (840ms) and validates Butterfly Shatter shards + reduced motion', () => {
        expect(FLIGHT_DURATION_MS).toBe(840);
        expect(MERGE_PULSE_DURATION_MS).toBe(360);
        expect(VIVA_BUTTERFLY_EXPAND_MS).toBe(700);
        expect(VIVA_BUTTERFLY_SHATTER_MS).toBe(1400);

        const shards = buildButterflyShards(390, 844);
        expect(shards).toHaveLength(VIVA_BUTTERFLY_COUNT);
        expect(shards.every((s) => Number.isFinite(s.startX) && Number.isFinite(s.dy))).toBe(true);

        // When overlay is unmounted, triggerVivaButterflyTransition gracefully falls back immediately
        const onPeakCover = vi.fn();
        const started = triggerVivaButterflyTransition({
            sourceRect: { left: 100, top: 200, width: 44, height: 44 },
            onPeakCover,
        });
        expect(started).toBe(false);
        expect(onPeakCover).toHaveBeenCalledTimes(1);

        // When overlay is mounted, reduced-motion still triggers instant fallback
        const matchMediaOrig = window.matchMedia;
        window.matchMedia = vi.fn().mockImplementation((query: string) => ({
            matches: query.includes('prefers-reduced-motion'),
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
        }));

        const { unmount } = render(<VivaButterflyTransitionOverlay />);
        const onPeakReduced = vi.fn();
        const startedReduced = triggerVivaButterflyTransition({
            sourceRect: { left: 100, top: 200, width: 44, height: 44 },
            onPeakCover: onPeakReduced,
        });
        expect(startedReduced).toBe(false);
        expect(onPeakReduced).toHaveBeenCalledTimes(1);
        unmount();
        window.matchMedia = matchMediaOrig;
    });

    it('8. Renders "Ask Live" button inside SolutionAskAiCard and notifies parent to pause Learning timer on open/close', async () => {
        const onLiveDoubtOpenChange = vi.fn();
        localStorage.setItem('mindflow_mic_disclosure_accepted', 'true');

        render(
            <SolutionAskAiCard
                question={Q1}
                correctOptionNumber={3}
                languageMode="bilingual"
                userSelectedAnswer="Article 14"
                onLiveDoubtOpenChange={onLiveDoubtOpenChange}
            />
        );

        const askLiveBtn = screen.getByTestId('solution-ask-live-btn');
        expect(askLiveBtn).toBeTruthy();
        expect(askLiveBtn.textContent).toContain('Ask Live');

        fireEvent.click(askLiveBtn);
        expect(onLiveDoubtOpenChange).toHaveBeenCalledWith(true);
        expect(askLiveBtn.getAttribute('aria-pressed')).toBe('true');

        await waitFor(() => {
            expect(screen.getByTestId('question-live-doubt-root')).toBeTruthy();
        });
        // Non-blocking floating mini-pill (no fullscreen dialog overlay)
        expect(screen.queryByTestId('question-live-doubt-dialog')).toBeNull();
        expect(screen.getByTestId('question-live-doubt-context-card').textContent).toContain('Your Attempt: Wrong');

        // Expand sheet to verify grounded correct answer & settings
        fireEvent.click(screen.getByTestId('question-live-doubt-expand-btn'));
        await waitFor(() => {
            expect(screen.getByTestId('question-live-doubt-sheet').textContent).toContain('Article 17');
        });

        fireEvent.click(screen.getByTestId('question-live-doubt-close-btn'));
        expect(onLiveDoubtOpenChange).toHaveBeenLastCalledWith(false);
    });
});
