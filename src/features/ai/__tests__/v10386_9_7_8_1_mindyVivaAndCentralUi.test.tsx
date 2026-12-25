import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { MindFlowAiIcon, type MindFlowAiIconVariant } from '../components/MindFlowAiIcon';
import {
  buildGeminiSetupPayload,
  resolveEffectiveModelChain,
  DEFAULT_LIVE_MODEL_CHAIN,
  VIVA_TOOL_DECLARATION,
  WORKER_VERSION,
} from '../../../../cloudflare-live-proxy/src/workerCore.js';
import {
  buildVivaSystemInstruction,
  formatSingleVivaQuestionPayload,
  type VivaPreferences,
} from '../../quiz/live/LiveQuizRoom';
import { maskPhoneNumber, maskEmailAddress } from '../../auth/utils/usernameUtils';
import { resolveHardwareBackTarget } from '@/hooks/useHardwareBackButton';
import { sanitizeMindyPreferredModel } from '../talk/useLiveAPI';
import { AIHome } from '../AIHome';
import type { Question } from '@/types/models';

vi.mock('../components/MindyAvatar', () => ({
  MindyAvatar: () => <div data-testid="mock-mindy-avatar" />,
  MindyGirlPortrait: () => <div data-testid="mock-mindy-portrait" />,
}));
vi.mock('../components/AIAdaptiveQuizModal', () => ({
  AIAdaptiveQuizModal: () => null,
}));
vi.mock('../components/AIStudyPlannerModal', () => ({
  AIStudyPlannerModal: () => null,
}));
vi.mock('@/hooks/useNotification', () => ({
  useNotification: () => ({ showToast: vi.fn() }),
}));
vi.mock('@/hooks/useIntentPrefetch', () => ({
  useIntentPrefetch: () => vi.fn(),
}));
vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

const SAMPLE_QUESTION: Question = {
  id: 'q-101',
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
    summary: 'Article 17 abolishes untouchability and forbids its practice in any form.',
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

describe('v1.0.386.9.7.8.1 Mindy Stage, Model Picker, Hands-Free Viva & Centralized UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders every centralized MindFlowAiIcon variant cleanly', () => {
    const variants: MindFlowAiIconVariant[] = ['tutor', 'viva', 'chat', 'companion', 'orb', 'brand'];
    variants.forEach((variant) => {
      const { unmount } = render(<MindFlowAiIcon variant={variant} />);
      const el = screen.getByTestId('mindflow-ai-icon');
      expect(el).toBeTruthy();
      expect(el.getAttribute('data-ai-icon-variant')).toBe(variant);
      unmount();
    });
  });

  it('reorders preferredModel to index 0 while preserving full automatic failover chain', () => {
    expect(WORKER_VERSION).toBe('1.0.386.9.7.8.1');
    expect(resolveEffectiveModelChain(DEFAULT_LIVE_MODEL_CHAIN, 'auto')).toEqual(DEFAULT_LIVE_MODEL_CHAIN);
    expect(resolveEffectiveModelChain(DEFAULT_LIVE_MODEL_CHAIN, 'unknown-model')).toEqual(DEFAULT_LIVE_MODEL_CHAIN);

    const prefer38 = resolveEffectiveModelChain(DEFAULT_LIVE_MODEL_CHAIN, 'gemini-3.8-live');
    expect(prefer38[0]).toBe('gemini-3.8-live');
    expect(prefer38).toContain('gemini-4-live');
    expect(prefer38).toContain('gemini-2.5-flash-native-audio-preview-12-2025');
    expect(prefer38.length).toBe(3);

    const prefer25 = resolveEffectiveModelChain(
      DEFAULT_LIVE_MODEL_CHAIN,
      'gemini-2.5-flash-native-audio-preview-12-2025'
    );
    expect(prefer25[0]).toBe('gemini-2.5-flash-native-audio-preview-12-2025');
    expect(prefer25[1]).toBe('gemini-4-live');
  });

  it('registers advance_viva_question when thinkingMode is off and preserves DEC-0088 guard on gemini-4-live', () => {
    const vivaOff = buildGeminiSetupPayload('gemini-4-live', {
      thinkingMode: 'off',
      enableSearch: false,
      enableVivaTool: true,
    });
    expect(vivaOff.setup.generationConfig.thinkingConfig).toBeUndefined();
    expect(vivaOff.setup.tools?.[0]?.functionDeclarations?.[0]?.name).toBe(VIVA_TOOL_DECLARATION.name);

    // DEC-0088: NEVER combine thinkingLevel and functionDeclarations on gemini-4-live
    const vivaHigh = buildGeminiSetupPayload('gemini-4-live', {
      thinkingMode: 'high',
      enableSearch: false,
      enableVivaTool: true,
    });
    expect(vivaHigh.setup.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'HIGH' });
    expect(vivaHigh.setup.tools).toBeUndefined();
  });

  it('sanitizes preferredModel client-side safely', () => {
    expect(sanitizeMindyPreferredModel('gemini-3.8-live')).toBe('gemini-3.8-live');
    expect(sanitizeMindyPreferredModel('gemini-2.5-flash-native-audio-preview-12-2025')).toBe(
      'gemini-2.5-flash-native-audio-preview-12-2025'
    );
    expect(sanitizeMindyPreferredModel('invalid')).toBe('auto');
    expect(sanitizeMindyPreferredModel(null)).toBe('auto');
  });

  it('keeps Hands-Free Live Viva system prompt compact (<2200 chars) even for 300-question quizzes', () => {
    const sys = buildVivaSystemInstruction('Mega 300-Question GS Marathon', 300, BASE_PREFS, true);
    expect(sys.length).toBeLessThan(2200);
    expect(sys).toContain('advance_viva_question');
    expect(sys).toContain('300 questions');

    const withOpts = formatSingleVivaQuestionPayload(SAMPLE_QUESTION, 12, 300, BASE_PREFS);
    expect(withOpts).toContain('QUESTION 12 OF 300');
    expect(withOpts).toContain('C) Article 17');
    expect(withOpts).toContain('CONFIDENTIAL ANSWER_KEY');

    const blind = formatSingleVivaQuestionPayload(SAMPLE_QUESTION, 12, 300, {
      ...BASE_PREFS,
      questionStyle: 'blind_viva',
    });
    expect(blind).toContain('Blind Viva');
    expect(blind).not.toContain('A) Article 14');
  });

  it('masks Profile phone numbers and emails cleanly for screen-sharing privacy', () => {
    expect(maskPhoneNumber('+91 9876543210')).toBe('+91 98******10');
    expect(maskPhoneNumber('9876543210')).toBe('98******10');
    expect(maskPhoneNumber('123')).toBe('****');
    expect(maskPhoneNumber('')).toBe('');
    expect(maskEmailAddress('student.demo@example.com')).toBe('s***o@example.com');
  });

  it('removes duplicate Talk to 3D AI bento card from AIHome while keeping 3 tool cards + hero CTA', () => {
    render(
      <MemoryRouter>
        <AIHome />
      </MemoryRouter>
    );
    expect(screen.getByText('Talk to Mindy')).toBeTruthy();
    expect(screen.getByText('Chat with AI')).toBeTruthy();
    expect(screen.getByText('AI Quizzes')).toBeTruthy();
    expect(screen.getByText('Study Planner')).toBeTruthy();
    expect(screen.queryByText('Talk to 3D AI')).toBeNull();
  });

  it('resolves deterministic hardware back targets for /quiz/live/:id and /quiz/bookmarks', () => {
    expect(resolveHardwareBackTarget('/quiz/live/abc-123')).toBe('/quiz/library?tab=created');
    expect(
      resolveHardwareBackTarget('/quiz/live/abc-123', { returnTo: '/quiz/library?tab=attempted' })
    ).toBe('/quiz/library?tab=attempted');
    expect(resolveHardwareBackTarget('/quiz/bookmarks')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/bookmarks', { returnTo: '/profile' })).toBe('/profile');
  });
});
