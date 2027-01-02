/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { QuizOption } from '../components/QuizOption';
import { QuizQuestionDisplay } from '../components/QuizQuestionDisplay';
import { QuizExplanation } from '../components/QuizExplanation';
import { QuizExplanationV4 } from '../components/v4/QuizExplanationV4';
import {
    resolveInlineWhyCorrect,
    resolveOptionRationaleVisibility,
} from '../utils/optionRationalePolicy';
import { CANONICAL_SUBJECTS } from '../services/questionTaxonomyService';
import {
    SUBJECT_DOUBT_PROMPTS,
    getSubjectDoubtPrompts,
    resolveCanonicalDoubtSubject,
} from '@/features/mock-tests/config/subjectDoubtPrompts';
import {
    SolutionAskAiCard,
    clearSessionDoubtThreads,
} from '@/features/mock-tests/components/SolutionAskAiCard';
import { UnifiedSolutionViewerView } from '@/features/mock-tests/components/UnifiedSolutionViewerView';
import { useSettingsStore } from '@/stores/useSettingsStore';
import type { Question } from '@/types/models';

const { mockShowToast, mockUser, mockProfile } = vi.hoisted(() => ({
    mockShowToast: vi.fn(),
    mockUser: { id: '00000000-0000-4000-8000-000000000924', email: 'v39324@mindflow.app' },
    mockProfile: {
        id: '00000000-0000-4000-8000-000000000924',
        role: 'student',
        student_id: 'MIND-924001',
        full_name: 'Quiz Upgrade Tester',
    },
}));

vi.mock('@/lib/supabase', () => ({
    SUPABASE_URL: 'https://sjcfagpjstbfxuiwhlps.supabase.co',
    supabase: {
        supabaseUrl: 'https://sjcfagpjstbfxuiwhlps.supabase.co',
        from: vi.fn(() => ({
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            in: vi.fn().mockReturnThis(),
            is: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
        rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
        auth: {
            getSession: vi.fn().mockResolvedValue({
                data: { session: { user: mockUser, access_token: 'mock-access-token' } },
                error: null,
            }),
        },
    },
}));

vi.mock('@/lib/db', () => ({
    db: {
        getAllBookmarks: vi.fn().mockResolvedValue([]),
        saveBookmark: vi.fn().mockResolvedValue(undefined),
        removeBookmark: vi.fn().mockResolvedValue(undefined),
        getCacheEntry: vi.fn().mockResolvedValue(null),
        setCacheEntry: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        roles: ['student'],
        isAdmin: false,
        loading: false,
    }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        roles: ['student'],
        isAdmin: false,
        loading: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

vi.mock('@/hooks/useNotification', () => ({
    useNotification: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/stores/useNotificationStore', () => {
    const storeState = { showToast: mockShowToast, toasts: [] };
    const useNotificationStore = Object.assign(
        (selector?: (state: typeof storeState) => unknown) =>
            typeof selector === 'function' ? selector(storeState) : storeState,
        { getState: () => storeState }
    );
    return {
        useNotificationStore,
        useNotification: () => ({ showToast: mockShowToast }),
    };
});

const makeV4Question = (overrides: Partial<Question> = {}): Question => ({
    id: 'q-v39324-1',
    subject: 'History',
    sourceInfo: { examName: 'BPSC', examYear: 2025 },
    classification: { subject: 'History', topic: 'Modern History' },
    tags: ['Plassey'],
    properties: { difficulty: 'Medium', questionType: 'MCQ' },
    question: 'In which year was the Battle of Plassey fought?',
    question_hi: 'प्लासी का युद्ध किस वर्ष लड़ा गया था?',
    options: ['1756', '1761', '1764', '1757'],
    options_hi: ['1756', '1761', '1764', '1757'],
    correct: '1757',
    correct_ids: ['d'],
    explanation: {},
    schema_version: 4,
    render_meta: { lang_mode: 'BI', has_latex: false },
    options_why_wrong: {
        a: {
            en: '1756 was the Black Hole incident in Calcutta.',
            hi: '1756 में कलकत्ता की ब्लैक होल घटना हुई थी।',
        },
        b: {
            en: '1761 was the Third Battle of Panipat.',
            hi: '1761 में पानीपत का तीसरा युद्ध हुआ था।',
        },
        c: {
            en: '1764 was the Battle of Buxar.',
            hi: '1764 में बक्सर का युद्ध हुआ था।',
        },
    },
    explanation_v4: {
        hook: {
            en: 'Battle of Plassey took place on 23 June 1757 between Clive and Siraj-ud-Daulah.',
            hi: 'प्लासी का युद्ध 23 जून 1757 को क्लाइव और सिराजुद्दौला के बीच हुआ था।',
        },
        blocks: [
            {
                type: 'timeline',
                items: [
                    { when: '1757', what: { en: 'Battle of Plassey', hi: 'प्लासी का युद्ध' } },
                    { when: '1764', what: { en: 'Battle of Buxar', hi: 'बक्सर का युद्ध' } },
                ],
            },
            {
                type: 'shortcut',
                text: { en: 'Plassey (1757) -> Buxar (1764)', hi: 'प्लासी (1757) -> बक्सर (1764)' },
            },
        ],
    },
    ...overrides,
});

const makeSseStream = (chunks: string[]) => ({
    ok: true,
    body: {
        getReader: () => {
            const encoder = new TextEncoder();
            let i = 0;
            return {
                read: async () => {
                    if (i >= chunks.length) return { done: true, value: undefined };
                    const payload = `data: ${JSON.stringify({
                        candidates: [{ content: { parts: [{ text: chunks[i++] }] } }],
                    })}\n`;
                    return { done: false, value: encoder.encode(payload) };
                },
            };
        },
    },
});

describe('v1.0.393.24 — 1. Universal em-Relative Zoom Scaling', () => {
    afterEach(() => {
        cleanup();
    });

    it('QuizOption whyCorrect & whyWrong use relative em sizing (zero hardcoded px classes)', () => {
        render(
            <>
                <QuizOption
                    option="1757"
                    optionIndex={3}
                    isSelected={true}
                    isCorrect={true}
                    isAnswered={true}
                    isHidden={false}
                    isMockMode={false}
                    languageMode="bilingual"
                    whyCorrect={{ en: 'Correct rationale EN', hi: 'सही कारण HI' }}
                    langMode="BI"
                    onClick={() => {}}
                />
                <QuizOption
                    option="1764"
                    optionIndex={2}
                    isSelected={true}
                    isCorrect={false}
                    isAnswered={true}
                    isHidden={false}
                    isMockMode={false}
                    languageMode="bilingual"
                    whyWrong={{ en: 'Wrong rationale EN', hi: 'गलत कारण HI' }}
                    langMode="BI"
                    onClick={() => {}}
                />
            </>
        );

        const whyCorrectEl = screen.getByTestId('option-why-correct-3');
        const whyWrongEl = screen.getByTestId('option-why-wrong-2');
        expect(whyCorrectEl.className).toContain('text-[0.84em]');
        expect(whyCorrectEl.className).not.toMatch(/text-\[\d+(?:\.\d+)?px\]/);
        expect(whyWrongEl.className).toContain('text-[0.84em]');
        expect(whyWrongEl.className).not.toMatch(/text-\[\d+(?:\.\d+)?px\]/);
        expect(whyWrongEl.innerHTML).not.toMatch(/text-\[\d+(?:\.\d+)?px\]/);
    });

    it('QuizExplanationV4 blocks use em-relative typography instead of hardcoded px sizes', () => {
        const q = makeV4Question();
        const { container } = render(<QuizExplanationV4 question={q} uiLang="bilingual" />);
        const timeline = screen.getByTestId('v4-block-timeline');
        const shortcut = screen.getByTestId('v4-block-shortcut');
        expect(timeline.innerHTML).not.toMatch(/text-\[1[1-4](?:\.5)?px\]/);
        expect(shortcut.innerHTML).not.toMatch(/text-\[14px\]/);
        expect(container.querySelector('[data-testid="v4-explanation-hook"]')).toBeTruthy();
    });
});

describe('v1.0.393.24 — 2. Selective Option Rationales & 1-Tap Distractor Peek', () => {
    afterEach(() => {
        cleanup();
    });

    it('policy enforces exact 1-correct OR 1-wrong+1-correct reveal rules', () => {
        expect(
            resolveOptionRationaleVisibility({
                isAnswered: true,
                isMockMode: false,
                isCorrect: true,
                isSelected: true,
                hasWhyCorrect: true,
                hasWhyWrong: false,
                isPeekOpen: false,
            })
        ).toMatchObject({ showWhyCorrect: true, showWhyWrong: false, canPeekWrong: false });

        expect(
            resolveOptionRationaleVisibility({
                isAnswered: true,
                isMockMode: false,
                isCorrect: false,
                isSelected: false,
                hasWhyCorrect: false,
                hasWhyWrong: true,
                isPeekOpen: false,
            })
        ).toMatchObject({ showWhyCorrect: false, showWhyWrong: false, canPeekWrong: true });

        expect(
            resolveOptionRationaleVisibility({
                isAnswered: true,
                isMockMode: false,
                isCorrect: false,
                isSelected: true,
                hasWhyCorrect: false,
                hasWhyWrong: true,
                isPeekOpen: false,
            })
        ).toMatchObject({ showWhyCorrect: false, showWhyWrong: true, canPeekWrong: false });
    });

    it('clicking the CORRECT option (D) opens ONLY D inline rationale; A/B/C stay collapsed with 1-tap peek', () => {
        const q = makeV4Question();
        render(
            <QuizQuestionDisplay
                question={q}
                selectedAnswer="1757"
                onAnswerSelect={() => {}}
                zoomLevel={1.2}
                isMockMode={false}
                languageMode="bilingual"
            />
        );

        // Correct option D (index 3) opens its inline why-correct
        expect(screen.getByTestId('option-why-correct-3').textContent).toContain('23 June 1757');

        // All 3 wrong options (A, B, C) are collapsed by default — zero clutter
        expect(screen.queryByTestId('option-why-wrong-0')).toBeNull();
        expect(screen.queryByTestId('option-why-wrong-1')).toBeNull();
        expect(screen.queryByTestId('option-why-wrong-2')).toBeNull();

        // Tapping collapsed wrong option A (index 0) peeks its rationale on demand, then hides on second tap
        const cardA = screen.getByTestId('quiz-option-card-0');
        expect(cardA.getAttribute('aria-expanded')).toBe('false');
        fireEvent.click(cardA);
        expect(cardA.getAttribute('aria-expanded')).toBe('true');
        expect(screen.getByTestId('option-why-wrong-0').textContent).toContain('Black Hole');
        expect(screen.queryByTestId('option-why-wrong-1')).toBeNull();
        expect(screen.queryByTestId('option-why-wrong-2')).toBeNull();

        fireEvent.click(cardA);
        expect(screen.queryByTestId('option-why-wrong-0')).toBeNull();
    });

    it('clicking WRONG option (C) opens ONLY the C (why-wrong) + D (why-correct) pair; A and B stay collapsed', () => {
        const q = makeV4Question();
        render(
            <QuizQuestionDisplay
                question={q}
                selectedAnswer="1764"
                onAnswerSelect={() => {}}
                zoomLevel={1.1}
                isMockMode={false}
                languageMode="bilingual"
            />
        );

        // Pair: clicked wrong C (index 2) + correct D (index 3)
        expect(screen.getByTestId('option-why-wrong-2').textContent).toContain('Battle of Buxar');
        expect(screen.getByTestId('option-why-correct-3').textContent).toContain('23 June 1757');

        // Unclicked extra wrong options A (0) and B (1) stay collapsed
        expect(screen.queryByTestId('option-why-wrong-0')).toBeNull();
        expect(screen.queryByTestId('option-why-wrong-1')).toBeNull();
    });

    it('hideHook deduplicates v4 hook below and returns null cleanly for hook-only v4 explanations', () => {
        const q = makeV4Question();
        const resolved = resolveInlineWhyCorrect(q, 'd', 'bilingual', 'BI');
        expect(resolved.sourcedFromV4Hook).toBe(true);

        const { rerender, container } = render(
            <QuizExplanation
                question={q}
                explanation={q.explanation}
                hideHook={resolved.sourcedFromV4Hook}
                languageMode="bilingual"
            />
        );
        expect(screen.queryByTestId('v4-explanation-hook')).toBeNull();
        expect(screen.getByTestId('v4-block-timeline')).toBeTruthy();

        const hookOnlyQ = makeV4Question({
            tags: [],
            verified: false,
            as_of: null,
            explanation_v4: {
                hook: { en: 'Only hook exists.', hi: 'केवल हुक है।' },
                blocks: [],
            },
        });
        rerender(<QuizExplanationV4 question={hookOnlyQ} uiLang="bilingual" hideHook={true} />);
        expect(container.firstChild).toBeNull();
    });

    it('UnifiedSolutionViewerView enforces selective option rationales + synced zoom controls', () => {
        useSettingsStore.setState({ learningZoomLevel: 0.9 });
        const q = makeV4Question();

        render(
            <UnifiedSolutionViewerView
                sessionKey="sol-selective-test"
                title="History Mock"
                questions={[q]}
                userAnswers={{ [q.id]: '1764' }}
                timeSpentSecondsByQId={{ [q.id]: 12 }}
                totalMarks={1}
                onBack={() => {}}
            />
        );

        // Clicked wrong C (index 2) + correct D (index 3) open; A (0) & B (1) collapsed
        expect(screen.getByTestId('solution-why-wrong-2').textContent).toContain('Battle of Buxar');
        expect(screen.getByTestId('solution-why-correct-3').textContent).toContain('23 June 1757');
        expect(screen.queryByTestId('solution-why-wrong-0')).toBeNull();
        expect(screen.queryByTestId('solution-why-wrong-1')).toBeNull();
        // Hook not duplicated inside QuizExplanationV4 below
        expect(screen.queryByTestId('v4-explanation-hook')).toBeNull();

        // 1-tap peek on collapsed option B (index 1)
        fireEvent.click(screen.getByTestId('solution-option-card-1'));
        expect(screen.getByTestId('solution-why-wrong-1').textContent).toContain('Panipat');

        // Zoom In syncs with useSettingsStore.learningZoomLevel
        fireEvent.click(screen.getByTestId('solution-zoom-in-btn'));
        expect(useSettingsStore.getState().learningZoomLevel).toBe(1.0);
        fireEvent.click(screen.getByTestId('solution-zoom-out-btn'));
        expect(useSettingsStore.getState().learningZoomLevel).toBe(0.9);
    });
});

describe('v1.0.393.24 — 3. Subject-Aware Prompt Registry & Multi-Turn Ask MindFlow AI Chat', () => {
    const originalFetch = globalThis.fetch;

    beforeEach(() => {
        clearSessionDoubtThreads();
    });

    afterEach(() => {
        cleanup();
        clearSessionDoubtThreads();
        globalThis.fetch = originalFetch;
    });

    it('defines 3 universal + 3 subject-specific chips for EVERY single one of the 15 CANONICAL_SUBJECTS', () => {
        expect(Object.keys(SUBJECT_DOUBT_PROMPTS).sort()).toEqual([...CANONICAL_SUBJECTS].sort());

        for (const subject of CANONICAL_SUBJECTS) {
            const enChips = getSubjectDoubtPrompts({
                subject,
                correctOptionNumber: 2,
                languageMode: 'bilingual',
            });
            const hiChips = getSubjectDoubtPrompts({
                subject,
                correctOptionNumber: 2,
                languageMode: 'hindi',
            });
            expect(enChips).toHaveLength(6);
            expect(hiChips).toHaveLength(6);
            expect(enChips.filter((c) => c.isUniversal)).toHaveLength(3);
            expect(enChips.filter((c) => !c.isUniversal)).toHaveLength(3);
            expect(enChips[0].label).toBe('Why is B correct?');
            expect(hiChips[0].label).toBe('विकल्प B सही क्यों है?');
        }

        // Verify distinct subject tailoring (History vs Mathematics + legacy aliases)
        expect(resolveCanonicalDoubtSubject('Maths')).toBe('Mathematics');
        expect(resolveCanonicalDoubtSubject('Indian Polity')).toBe('Polity');
        const historyLabels = getSubjectDoubtPrompts({
            subject: 'History',
            correctOptionNumber: 4,
            languageMode: 'english',
        }).map((c) => c.label);
        const mathLabels = getSubjectDoubtPrompts({
            subject: 'Mathematics',
            correctOptionNumber: 1,
            languageMode: 'english',
        }).map((c) => c.label);
        expect(historyLabels).toContain('Chronological order');
        expect(historyLabels).not.toContain('Explain step by step');
        expect(mathLabels).toContain('Explain step by step');
        expect(mathLabels).toContain('Shortcut trick');
    });

    it('hides all starter chips on first click, opens multi-turn chat thread, sends conversation history, preserves thread across question switch, and resets cleanly', async () => {
        const fetchMock = vi
            .fn()
            .mockResolvedValueOnce(makeSseStream(['1756 Black Hole -> ', '1757 Plassey -> 1764 Buxar.']))
            .mockResolvedValueOnce(makeSseStream(['Sure! Remember P-B: Plassey then Buxar.']));
        globalThis.fetch = fetchMock as any;

        const historyQ = makeV4Question({ id: 'q-chat-history-1', subject: 'History' });
        const mathQ = makeV4Question({
            id: 'q-chat-math-2',
            subject: 'Mathematics',
            question: 'What is 15% of 200?',
            options: ['20', '25', '30', '35'],
            correct: '30',
            correct_ids: ['c'],
        });

        const { rerender } = render(
            <SolutionAskAiCard
                question={historyQ}
                correctOptionNumber={4}
                languageMode="bilingual"
                userSelectedAnswer="1764"
            />
        );

        // Starter chips show History-customized prompts
        expect(screen.getByTestId('solution-ai-prompt-chips')).toBeTruthy();
        expect(screen.getByText('Chronological order')).toBeTruthy();
        expect(screen.queryByTestId('solution-ai-reset-btn')).toBeNull();

        // 1. Click a prompt chip -> chips vanish & chat thread opens
        fireEvent.click(screen.getByText('Chronological order'));
        expect(screen.queryByTestId('solution-ai-prompt-chips')).toBeNull();
        expect(screen.getByTestId('solution-ai-reset-btn')).toBeTruthy();
        expect(screen.getByTestId('solution-ai-user-msg').textContent).toBe('Chronological order');
        expect(await screen.findByText(/1757 Plassey -> 1764 Buxar/i)).toBeTruthy();

        // 2. Send a follow-up question in the same chat thread
        const input = screen.getByTestId('solution-ai-doubt-input');
        expect(input.getAttribute('placeholder')).toBe('Ask a follow-up doubt...');
        fireEvent.change(input, { target: { value: 'Give a 5-sec mnemonic for this order' } });
        fireEvent.click(screen.getByTestId('solution-ai-send-btn'));

        expect(await screen.findByText(/Remember P-B: Plassey then Buxar/i)).toBeTruthy();
        expect(screen.getAllByTestId('solution-ai-user-msg')).toHaveLength(2);
        expect(screen.getAllByTestId('solution-ai-assistant-msg')).toHaveLength(2);

        // Verify 2nd API call sent full multi-turn conversation history [user1(grounded), model1, user2]
        expect(fetchMock).toHaveBeenCalledTimes(2);
        const secondCallBody = JSON.parse(fetchMock.mock.calls[1][1].body);
        expect(secondCallBody.messages).toHaveLength(3);
        expect(secondCallBody.messages[0].role).toBe('user');
        expect(secondCallBody.messages[0].content).toContain('Battle of Plassey');
        expect(secondCallBody.messages[1]).toEqual({
            role: 'model',
            content: '1756 Black Hole -> 1757 Plassey -> 1764 Buxar.',
        });
        expect(secondCallBody.messages[2]).toEqual({
            role: 'user',
            content: 'Give a 5-sec mnemonic for this order',
        });

        // 3. Switch to Mathematics question -> shows Mathematics starter chips
        rerender(
            <SolutionAskAiCard
                question={mathQ}
                correctOptionNumber={3}
                languageMode="bilingual"
            />
        );
        expect(screen.getByTestId('solution-ai-prompt-chips')).toBeTruthy();
        expect(screen.getByText('Explain step by step')).toBeTruthy();
        expect(screen.getByText('Shortcut trick')).toBeTruthy();

        // 4. Switch back to History question -> session memory restores full 2-turn chat thread
        rerender(
            <SolutionAskAiCard
                question={historyQ}
                correctOptionNumber={4}
                languageMode="bilingual"
                userSelectedAnswer="1764"
            />
        );
        expect(screen.queryByTestId('solution-ai-prompt-chips')).toBeNull();
        expect(screen.getAllByTestId('solution-ai-user-msg')).toHaveLength(2);
        expect(screen.getByText(/Remember P-B: Plassey then Buxar/i)).toBeTruthy();

        // 5. Clicking Prompts/Reset restores starter chips cleanly
        fireEvent.click(screen.getByTestId('solution-ai-reset-btn'));
        expect(screen.getByTestId('solution-ai-prompt-chips')).toBeTruthy();
        expect(screen.getByText('Chronological order')).toBeTruthy();
    });
});
