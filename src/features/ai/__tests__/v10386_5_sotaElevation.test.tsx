import React from 'react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CREW_PERSONA_LIST, resolveCrewPersona } from '../config/crewPersonas';
import { CrewAvatar3D } from '../components/CrewAvatar3D';
import {
  computeFsrsRetrievability,
  computeCognitiveTwinSnapshot,
} from '../services/fsrsMasteryEngine';
import {
  navigateWithViewTransition,
  getViewTransitionStyle,
} from '@/lib/navigation/viewTransition';
import { sanitizeOutboundAiPrompt } from '@/lib/security/piiScrubber';
import { setNativeSecureScreen } from '@/lib/nativeScreenSecurity';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { splitBilingualMarkdown } from '@/features/quiz/utils/explanationParser';
import { AIHome } from '../AIHome';

vi.mock('@/features/auth', () => ({
  useAuth: () => ({
    user: { id: 'u-test-1', user_metadata: { onboarding_crew: ['pyqo', 'velo', 'doci'] } },
    profile: { full_name: 'Aalok' },
  }),
}));

vi.mock('@/hooks/useNotification', () => ({
  useNotification: () => ({ showToast: vi.fn() }),
}));

vi.mock('@/lib/db', () => ({
  db: {
    getQuizHistory: vi.fn().mockResolvedValue([
      {
        timestamp: Date.now() - 5 * 86400_000,
        subjectBreakdown: {
          Polity: { total: 20, correct: 9, wrong: 11 },
          History: { total: 20, correct: 17, wrong: 3 },
        },
      },
    ]),
    getAllBookmarks: vi.fn().mockResolvedValue([
      { id: 'q-1', classification: { subject: 'Polity' } },
    ]),
    getAllSavedQuizzes: vi.fn().mockResolvedValue([]),
    getQuizMetadataCache: vi.fn().mockResolvedValue([]),
    getCacheEntry: vi.fn().mockResolvedValue(null),
    setCacheEntry: vi.fn().mockResolvedValue(undefined),
  },
}));

describe('v1.0.386.5 SOTA Elevation Suite (3D Crew, FSRS v5, Spatial MWG, Perf & Security)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('registers Mindy across all 7 MindFlow study focus modes and resolves fallback cleanly', () => {
    expect(CREW_PERSONA_LIST).toHaveLength(7);
    expect(CREW_PERSONA_LIST.every((p) => p.name === 'Mindy')).toBe(true);
    const focusTitles = new Set(CREW_PERSONA_LIST.map((p) => p.focusTitle));
    expect(focusTitles.size).toBe(7);
    expect(resolveCrewPersona('mocky').focusTitle).toBe('Mistake Audit');
    expect(resolveCrewPersona('unknown').name).toBe('Mindy');
  });

  it('gracefully falls back to crisp SVG CrewMascot when WebGL context is unavailable (jsdom)', () => {
    render(<CrewAvatar3D crewId="milo" agentState="speaking" size={160} />);
    expect(screen.getByTestId('crew-avatar-3d-fallback')).toBeInTheDocument();
  });

  it('computes monotonic FSRS v5 power-law retrievability and offline Cognitive Digital Twin', async () => {
    const rDay0 = computeFsrsRetrievability(0, 5);
    const rDay3 = computeFsrsRetrievability(3, 5);
    const rDay15 = computeFsrsRetrievability(15, 5);
    expect(rDay0).toBeCloseTo(1, 5);
    expect(rDay3).toBeGreaterThan(rDay15);
    expect(rDay15).toBeGreaterThan(0);

    const snapshot = await computeCognitiveTwinSnapshot('u-test-1');
    expect(snapshot.totalAnalyzedAttempts).toBeGreaterThan(0);
    expect(snapshot.trapNodes.some((n) => n.subject === 'Polity')).toBe(true);
    expect(snapshot.smartDaily15.questionCount).toBe(15);
    expect(snapshot.smartDaily15.focusSubjects).toContain('Polity');
  });

  it('renders upgraded AIHome with 3D Mindy hero, focus selector, FSRS Smart Daily 15 card, and semantic buttons', async () => {
    render(
      <MemoryRouter initialEntries={['/ai']}>
        <AIHome />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /MindFlow AI/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Meet Mindy/i })).toBeInTheDocument();

    // Switch Mindy focus mode to Mistake Audit ('mocky')
    fireEvent.click(screen.getByRole('tab', { name: /Mistake Audit/i }));
    expect(screen.getByText(/Mistake Eliminator Mode/i)).toBeInTheDocument();

    // All 4 AI bento cards are accessible semantic buttons
    expect(screen.getByRole('button', { name: /Chat with AI/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Talk to 3D AI/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /AI Quizzes/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Study Planner/i })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/Refresh Polity/i)).toBeInTheDocument();
    });
  });

  it('wraps route navigation safely when startViewTransition is unavailable & sanitizes transition names', () => {
    const nav = vi.fn();
    navigateWithViewTransition(nav, '/ai/talk');
    expect(nav).toHaveBeenCalledWith('/ai/talk', undefined);
    expect(getViewTransitionStyle('series card #1')).toEqual({
      viewTransitionName: 'series-card--1',
    });
  });

  it('redacts emails, Indian phone numbers, MindFlow IDs, and JWTs from outbound AI prompts', () => {
    const raw =
      'My email is student@example.com, phone +91 9876543210, ID MIND-100042, token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc123def456';
    const scrubbed = sanitizeOutboundAiPrompt(raw);
    expect(scrubbed).not.toContain('student@example.com');
    expect(scrubbed).not.toContain('9876543210');
    expect(scrubbed).not.toContain('MIND-100042');
    expect(scrubbed).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(scrubbed).toContain('[REDACTED_EMAIL]');
    expect(scrubbed).toContain('[REDACTED_PHONE]');
    expect(scrubbed).toContain('[REDACTED_ID]');
    expect(scrubbed).toContain('[REDACTED_TOKEN]');
  });

  it('applies Devanagari lang="hi" optical leading in MarkdownRenderer & LRU split consistency', () => {
    const { container } = render(
      <MarkdownRenderer content="अनुच्छेद 32 संवैधानिक उपचारों का अधिकार है।" />
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.getAttribute('lang')).toBe('hi');
    expect(wrapper.className).toContain('leading-[1.72]');

    const bilingual = 'Article 32 protects rights.\n\nअनुच्छेद 32 अधिकारों की रक्षा करता है।';
    const first = splitBilingualMarkdown(bilingual, 'english');
    const second = splitBilingualMarkdown(bilingual, 'english');
    expect(first).toBe(second);
    expect(first).toContain('Article 32');
  });

  it('safely no-ops native FLAG_SECURE on web browsers', async () => {
    const applied = await setNativeSecureScreen(true);
    expect(applied).toBe(false);
  });
});
