import React from 'react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { computeAvatarMouthEnergy } from '../components/CrewAvatar3D';
import {
  MINDY_18_MORPH_TARGETS,
  textToHindiEnglishVisemes,
} from '../components/mindy/hindiVisemeEngine';
import { EMOTE_META, evaluateEmote } from '../components/mindy/mindyEmotes';
import { CREW_PERSONA_LIST, MINDY_VOICE_PERSONA_RULES } from '../config/crewPersonas';
import { HarmonicStringVisualizer } from '../talk/HarmonicStringVisualizer';
import { AITalkPage } from '../talk/AITalkPage';
import * as THREE from 'three';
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

vi.mock('../talk/useLiveAPI', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../talk/useLiveAPI')>();
  return {
    ...actual,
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
  };
});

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
    expect(screen.getByRole('group', { name: /Mindy emotes/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Namaste/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Booyah Spin/i })).toBeInTheDocument();
    // Guard against mobile CTA clipping: root locks to exact viewport height (never expands past 100dvh)
    const talkRoot = screen.getByTestId('ai-talk-root');
    expect(talkRoot.className).toContain('h-full');
    expect(talkRoot.className).toContain('max-h-[100dvh]');
    expect(talkRoot.className).toContain('overflow-hidden');
  });

  it('maps Devanagari Hindi & English letters to 18 named morph targets and joins Namaste palms flush at x=0', () => {
    expect(MINDY_18_MORPH_TARGETS).toHaveLength(18);
    expect(Object.keys(EMOTE_META)).toHaveLength(8);

    const hi = textToHindiEnglishVisemes('नमस्ते फ़ोन');
    const visemes = hi.cues.map((c) => c.viseme);
    expect(visemes).toContain('viseme_nn');
    expect(visemes).toContain('viseme_PP');
    expect(visemes).toContain('viseme_SS');
    expect(visemes).toContain('viseme_TH');
    expect(visemes).toContain('viseme_FF');
    expect(visemes).toContain('viseme_O');

    // Verify exact FK contact for Namaste bow at peak (p = 0.5)
    const pose = evaluateEmote('namaste_bow', 0.5, 1.0);
    const computeHandWorld = (side: -1 | 1, arm: typeof pose.leftArm) => {
      const sh = new THREE.Group();
      sh.position.set(side * 0.285, 0.45, 0);
      sh.rotation.order = arm.shOrder ?? 'XYZ';
      sh.rotation.set(arm.shX, arm.shY, arm.shZ);
      const el = new THREE.Group();
      el.position.set(0, -0.25, 0);
      el.rotation.order = arm.elOrder ?? 'XYZ';
      el.rotation.set(arm.elX, arm.elY, arm.elZ);
      sh.add(el);
      const ha = new THREE.Group();
      ha.position.set(0, -0.275, 0.01);
      ha.rotation.order = arm.haOrder ?? 'XYZ';
      ha.rotation.set(arm.haX, arm.haY, arm.haZ);
      el.add(ha);
      sh.updateMatrixWorld(true);
      return {
        palmInner: new THREE.Vector3(0, 0, 0.0416).applyMatrix4(ha.matrixWorld),
        midTip: new THREE.Vector3(-side * 0.012, -0.145, 0.004).applyMatrix4(ha.matrixWorld),
      };
    };
    const l = computeHandWorld(-1, pose.leftArm);
    const r = computeHandWorld(1, pose.rightArm);
    expect(Math.abs(l.palmInner.x - r.palmInner.x)).toBeLessThan(0.02);
    expect(Math.abs(l.midTip.x - r.midTip.x)).toBeLessThan(0.01);
    expect(l.midTip.y).toBeGreaterThan(l.palmInner.y);
  });

  it('locks Mindy to female Gemini voices and explicit girl / South-Delhi Hinglish / short-opener prompt rules', async () => {
    const { FEMALE_VOICES, sanitizeMindyVoice } = await import('../talk/useLiveAPI');
    expect(FEMALE_VOICES).toEqual(['Aoede', 'Kore']);
    expect(sanitizeMindyVoice('Puck')).toBe('Aoede');
    expect(sanitizeMindyVoice('Fenrir')).toBe('Aoede');
    expect(sanitizeMindyVoice('Charon')).toBe('Aoede');
    expect(sanitizeMindyVoice('Kore')).toBe('Kore');
    expect(sanitizeMindyVoice(null)).toBe('Aoede');

    expect(MINDY_VOICE_PERSONA_RULES).toMatch(/You are a girl/i);
    expect(MINDY_VOICE_PERSONA_RULES).toMatch(/South-Delhi/i);
    expect(MINDY_VOICE_PERSONA_RULES).toMatch(/6–10 words max/i);
    expect(CREW_PERSONA_LIST.every((p) => p.defaultVoice === 'Aoede')).toBe(true);
    expect(CREW_PERSONA_LIST.every((p) => p.systemDirective.includes('You are a girl'))).toBe(true);
  });
});
