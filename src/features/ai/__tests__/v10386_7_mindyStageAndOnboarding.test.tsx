import React from 'react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { computeAvatarMouthEnergy } from '../components/CrewAvatar3D';
import { HarmonicStringVisualizer } from '../talk/HarmonicStringVisualizer';
import { AITalkPage } from '../talk/AITalkPage';
import {
  DEFAULT_ONBOARDING_CONFIG,
  mergeOnboardingConfig,
} from '@/features/onboarding/config/onboardingConfigSchema';
import { OnboardingFlow } from '@/features/onboarding/pages/OnboardingFlow';

vi.mock('@/features/auth', () => ({
  useAuth: () => ({
    user: { id: 'u-mindy-test', user_metadata: { full_name: 'Aarav Sharma' } },
    profile: { full_name: 'Aarav Sharma', username: 'aarav_01' },
  }),
}));

vi.mock('../talk/useLiveAPI', () => ({
  useLiveAPI: () => ({
    connectionState: 'idle',
    agentState: 'idle',
    errorMsg: null,
    userAnalyser: null,
    aiAnalyser: null,
    audioVolumeRef: { current: 0 },
    isMuted: false,
    voiceName: 'Aoede',
    currentSubtitle: '',
    activeModel: null,
    activeBackend: null,
    connectionLatencyMs: null,
    transcript: [],
    connect: vi.fn(),
    disconnect: vi.fn(),
    toggleMute: vi.fn(),
    changeVoice: vi.fn(),
  }),
}));

describe('v1.0.386.7 Mindy 3D Avatar, Strict Mouth Isolation, Harmonic Strings & Onboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('strictly isolates mouth lip-sync to AI speaking state (never moves on user speech)', () => {
    const fakeAiAnalyser = {
      frequencyBinCount: 16,
      getByteFrequencyData: (arr: Uint8Array) => {
        arr.fill(200);
      },
    } as unknown as AnalyserNode;
    const buffer = new Uint8Array(16);

    for (const nonSpeakingState of ['idle', 'listening', 'thinking', 'cheering', 'sleeping'] as const) {
      const res = computeAvatarMouthEnergy(nonSpeakingState, fakeAiAnalyser, buffer, 1.5);
      expect(res.rawEnergy).toBe(0);
      expect(res.midBandEnergy).toBe(0);
    }

    const speakingRes = computeAvatarMouthEnergy('speaking', fakeAiAnalyser, buffer, 1.5);
    expect(speakingRes.rawEnergy).toBeGreaterThan(0.5);
    expect(speakingRes.midBandEnergy).toBeGreaterThan(0.5);
  });

  it('renders HarmonicStringVisualizer with channel-accurate user-listening vs ai-speaking vs muted flags', () => {
    const { rerender } = render(
      <HarmonicStringVisualizer
        userAnalyser={null}
        aiAnalyser={null}
        agentState="listening"
        connectionState="connected"
        isMuted={false}
      />
    );
    expect(screen.getByTestId('harmonic-string-visualizer')).toHaveAttribute(
      'data-channel',
      'user-listening'
    );

    rerender(
      <HarmonicStringVisualizer
        userAnalyser={null}
        aiAnalyser={null}
        agentState="speaking"
        connectionState="connected"
        isMuted={false}
      />
    );
    expect(screen.getByTestId('harmonic-string-visualizer')).toHaveAttribute(
      'data-channel',
      'ai-speaking'
    );

    rerender(
      <HarmonicStringVisualizer
        userAnalyser={null}
        aiAnalyser={null}
        agentState="listening"
        connectionState="connected"
        isMuted={true}
      />
    );
    expect(screen.getByTestId('harmonic-string-visualizer')).toHaveAttribute(
      'data-channel',
      'muted'
    );
  });

  it('upgrades legacy copied-letter DB payloads (Ada/Gigi/Olo/Pip/Quinn/Dex/Bo) cleanly to Mindy', () => {
    const legacyPayload = {
      enabledSteps: { ...DEFAULT_ONBOARDING_CONFIG.enabledSteps, morning_nudge: false },
      hero: {
        headline: 'Your exam prep, with a tiny crew.',
        subtitle: 'Meet the Letters: friendly study bots...',
        ctaText: 'Meet the crew',
        guideName: 'Ada',
        greetings: ["Hi! I'm Ada.", 'Need a hand?'] as [string, string],
      },
      crew: [
        {
          ...DEFAULT_ONBOARDING_CONFIG.crew[0],
          name: 'Gigi',
        },
      ],
    };

    const merged = mergeOnboardingConfig(legacyPayload);
    expect(merged.hero.guideName).toBe('Mindy');
    expect(merged.hero.ctaText).toBe('Meet Mindy');
    expect(merged.enabledSteps.morning_nudge).toBe(false);
    const serialized = JSON.stringify(merged);
    expect(serialized).not.toMatch(/\b(Ada|Gigi|Olo|Pip|Quinn|Dex|Bo)\b/);
  });

  it('renders OnboardingFlow and AITalkPage branded cleanly around Mindy with zero copied names', () => {
    render(
      <MemoryRouter initialEntries={['/onboarding']}>
        <OnboardingFlow />
      </MemoryRouter>
    );
    const onboardingText = document.body.textContent ?? '';
    expect(onboardingText).toContain('Mindy');
    expect(onboardingText).not.toMatch(/\b(Ada|Gigi|Olo|Pip|Quinn|Dex|Bo)\b/);
    cleanup();

    render(
      <MemoryRouter initialEntries={['/ai/talk']}>
        <AITalkPage />
      </MemoryRouter>
    );
    expect(screen.getByRole('button', { name: /Talk to Mindy/i })).toBeInTheDocument();
    expect(screen.getByTestId('harmonic-string-visualizer')).toBeInTheDocument();
  });
});
