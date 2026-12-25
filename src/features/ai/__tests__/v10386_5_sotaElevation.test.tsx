import React from 'react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CREW_PERSONA_LIST, resolveCrewPersona } from '../config/crewPersonas';
import { CrewAvatar3D } from '../components/CrewAvatar3D';
import { FsrsMemoryCurveCard } from '../components/FsrsMemoryCurveCard';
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

describe('v1.0.386.9.7.2 SOTA Suite (Unified Mindy, Decluttered AIHome, Relocated FSRS v5, Perf & Security)', () => {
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

  it('gracefully falls back to crisp Mindy Girl portrait when WebGL context is unavailable (jsdom)', () => {
    render(<CrewAvatar3D crewId="milo" agentState="speaking" size={160} />);
    expect(screen.getByTestId('crew-avatar-3d-fallback')).toBeInTheDocument();
    expect(screen.getByTestId('mindy-avatar-portrait')).toBeInTheDocument();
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

  it('renders decluttered AIHome (Meet Mindy + single Talk to Mindy CTA, no Ask Mindy/mode chips/FSRS) and standalone FsrsMemoryCurveCard', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/ai']}>
        <AIHome />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: /MindFlow AI/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Meet Mindy/i })).toBeInTheDocument();

    // Single primary CTA on hero card — Ask Mindy, mode chips, and FSRS card removed
    expect(screen.getByRole('button', { name: /Talk to Mindy/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ask Mindy/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Mistake Audit/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId('fsrs-memory-curve-card')).not.toBeInTheDocument();

    // 3 bottom bento cards intact (duplicate Talk to 3D AI card removed in v1.0.386.9.7.8.1)
    expect(screen.getByRole('button', { name: /Chat with AI/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Talk to 3D AI/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /AI Quizzes/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Study Planner/i })).toBeInTheDocument();
    unmount();

    // Standalone relocated FSRS card renders properly inside Today's Plan
    render(
      <MemoryRouter initialEntries={['/todays-plan']}>
        <FsrsMemoryCurveCard />
      </MemoryRouter>
    );
    expect(screen.getByTestId('fsrs-memory-curve-card')).toBeInTheDocument();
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
