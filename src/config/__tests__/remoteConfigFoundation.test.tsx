import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import {
  DEFAULT_CONFIG,
  DEFAULT_RUNTIME_CONFIG,
  getContrastRatioAgainstWhite,
  isSafeHttpOrInternalUrl,
  isValidUpiId,
  mergeAppConfig,
  mergeDashboardLayoutConfig,
  mergeRuntimeConfig,
  normalizeFontFamily,
  normalizeHexColor,
  normalizeIntroConfig,
  normalizeLoadingConfig,
  sanitizeSafeUrl,
} from '@/config/remoteConfigSchema';
import { DB_TABLES } from '@/config/dbTables';

const mockUpdate = vi.fn();
const mockInsert = vi.fn();
const mockSelect = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table === 'app_config_revisions') {
        return {
          insert: (...args: any[]) => mockInsert(...args),
          select: () => ({
            order: () => ({
              limit: () => Promise.resolve({ data: [], error: null }),
              eq: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
            }),
          }),
        };
      }
      return {
        select: (...args: any[]) => mockSelect(table, ...args),
        update: (payload: any) => mockUpdate(table, payload),
      };
    },
    channel: () => {
      const ch: any = {
        on: () => ch,
        subscribe: () => ch,
      };
      return ch;
    },
    removeChannel: vi.fn(),
  },
}));

import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { BrandSpinner } from '@/components/brand/BrandSpinner';

describe('v1.0.393.1 Remote Config 3-Tier Foundation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    useAppConfigStore.setState({
      config: DEFAULT_CONFIG,
      runtimeConfig: DEFAULT_RUNTIME_CONFIG,
      featureFlags: {},
      revisions: [],
      previewConfig: null,
      previewNonce: 0,
      isPreviewing: false,
      isInitialized: false,
      isRuntimeInitialized: false,
      isLoading: false,
      error: null,
    });
  });

  it('registers all 3-tier remote config tables in DB_TABLES.CONFIG', () => {
    expect(DB_TABLES.CONFIG).toEqual({
      UI_CONFIG: 'app_ui_config',
      RUNTIME_CONFIG: 'app_runtime_config',
      FEATURE_FLAGS: 'app_feature_flags',
      REVISIONS: 'app_config_revisions',
    });
  });

  it('validates colors, contrast ratio, safe URLs, UPI IDs, fonts, and clamped durations', () => {
    expect(normalizeHexColor('#4f4')).toBe('#44ff44');
    expect(normalizeHexColor('javascript:alert(1)')).toBe('#4f46e5');
    expect(getContrastRatioAgainstWhite('#4f46e5')).toBeGreaterThan(4.5);

    expect(isSafeHttpOrInternalUrl('/dashboard')).toBe(true);
    expect(isSafeHttpOrInternalUrl('https://mindflow.app/help')).toBe(true);
    expect(isSafeHttpOrInternalUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpOrInternalUrl('//evil.example/phish')).toBe(false);
    expect(sanitizeSafeUrl('javascript:evil()', '')).toBe('');

    expect(isValidUpiId('mindflow@okaxis')).toBe(true);
    expect(isValidUpiId('invalid upi')).toBe(false);
    expect(isValidUpiId('')).toBe(true);

    expect(normalizeFontFamily('poppins')).toBe('poppins');
    expect(normalizeFontFamily('hindi')).toBe('hindi');
    expect(normalizeFontFamily('serif')).toBe('sans');

    expect(normalizeIntroConfig({ duration: 99999, skipDelay: 50000 })).toMatchObject({
      duration: 6000,
      skipDelay: 6000,
    });
    expect(normalizeLoadingConfig({ activeVariant: 'bogus', speed: 'fast' })).toEqual({
      activeVariant: 'synaptic',
      speed: 'normal',
      showEmblem: true,
    });
  });

  it('deduplicates dashboard section order and fills missing Home sections', () => {
    const merged = mergeDashboardLayoutConfig({
      sectionOrder: ['quick_actions', 'quick_actions', 'unknown_block', 'greeting'],
      hiddenSections: ['progress'],
      quickActions: [{ id: 'custom', label: 'My Quiz', badge: 'LIVE', enabled: true }],
    });
    expect(merged.sectionOrder).toEqual(['quick_actions', 'greeting', 'prepared_mocks', 'progress']);
    expect(merged.hiddenSections).toEqual(['progress']);
    expect(merged.quickActions.find((q) => q.id === 'custom')).toEqual({
      id: 'custom',
      label: 'My Quiz',
      badge: 'LIVE',
      enabled: true,
    });
  });

  it('falls back cleanly to legacy branding.upi_id, dashboard.liveTalk & branding.onboarding when Tier 2 is empty', () => {
    const legacyUi = mergeAppConfig({
      dashboard: { liveTalk: { activeBackend: 'render', renderUrl: 'wss://backup.example.com' } },
      branding: {
        appName: 'MindFlow',
        upi_id: 'mindflow@ybl',
        onboarding: { hero: { headline: 'Legacy Mindy Hero' } },
      },
    });
    const runtime = mergeRuntimeConfig({ payments: {}, live_talk: {}, onboarding: {} }, legacyUi);
    expect(runtime.payments.upiId).toBe('mindflow@ybl');
    expect(runtime.live_talk.activeBackend).toBe('render');
    expect(runtime.live_talk.renderUrl).toBe('wss://backup.example.com');
    expect(runtime.onboarding.hero.headline).toBe('Legacy Mindy Hero');
  });

  it('enforces optimistic version locking and records Tier 3 revision snapshot on updateConfig', async () => {
    mockInsert.mockResolvedValueOnce({ error: null });
    const maybeSingle = vi.fn().mockResolvedValueOnce({
      data: {
        ...DEFAULT_CONFIG,
        version: 2,
        intro: { active: 'particle', duration: 2200, skipDelay: 1000, enabled: true },
        updated_at: '2026-12-27T02:30:00Z',
      },
      error: null,
    });
    mockUpdate.mockReturnValueOnce({
      eq: () => ({
        eq: () => ({
          select: () => ({ maybeSingle }),
        }),
      }),
    });

    await useAppConfigStore.getState().updateConfig('intro', {
      active: 'particle',
      duration: 2200,
      skipDelay: 1000,
      enabled: true,
    });

    expect(useAppConfigStore.getState().config.version).toBe(2);
    expect(useAppConfigStore.getState().config.intro.active).toBe('particle');
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: 'ui_config',
        section: 'intro',
        config_version: 2,
      })
    );
  });

  it('throws a friendly conflict error when optimistic version check returns no row', async () => {
    mockSelect.mockReturnValueOnce({
      eq: () => ({
        single: () => Promise.resolve({ data: { ...DEFAULT_CONFIG, version: 5 }, error: null }),
      }),
    });
    mockUpdate.mockReturnValueOnce({
      eq: () => ({
        eq: () => ({
          select: () => ({ maybeSingle: vi.fn().mockResolvedValueOnce({ data: null, error: null }) }),
        }),
      }),
    });

    await expect(
      useAppConfigStore.getState().updateConfig('theme', DEFAULT_CONFIG.theme)
    ).rejects.toThrow(/version conflict/i);
  });

  it('honors config.loading.activeVariant = "morphing" in BrandSpinner when variant prop is omitted and uses unique SVG gradient IDs', () => {
    useAppConfigStore.setState({
      config: {
        ...DEFAULT_CONFIG,
        loading: { activeVariant: 'morphing', speed: 'snappy', showEmblem: true },
      },
    });

    const { container } = render(
      <div>
        <BrandSpinner />
        <BrandSpinner />
        <BrandSpinner variant="inline" data-testid="inline" />
      </div>
    );

    const morphingSvgs = container.querySelectorAll('[data-brand-spinner-variant="morphing"]');
    expect(morphingSvgs).toHaveLength(2);

    const gradIds = Array.from(container.querySelectorAll('linearGradient')).map((g) => g.id);
    expect(gradIds).toHaveLength(2);
    expect(new Set(gradIds).size).toBe(2);

    // Explicit variant prop still overrides global config
    expect(screen.getByLabelText('Loading...')).toBeTruthy();
  });

  it('clears sensitive runtime config and feature flags on sign-out', () => {
    localStorage.setItem('mindflow_app_runtime_config_v1', JSON.stringify(DEFAULT_RUNTIME_CONFIG));
    localStorage.setItem('mindflow_app_feature_flags_v1', JSON.stringify({ live_ai_talk: { flag_key: 'live_ai_talk' } }));
    useAppConfigStore.setState({
      isRuntimeInitialized: true,
      featureFlags: { live_ai_talk: { flag_key: 'live_ai_talk' } as any },
    });

    useAppConfigStore.getState().clearRuntimeConfigOnSignOut();

    expect(localStorage.getItem('mindflow_app_runtime_config_v1')).toBeNull();
    expect(localStorage.getItem('mindflow_app_feature_flags_v1')).toBeNull();
    expect(useAppConfigStore.getState().isRuntimeInitialized).toBe(false);
    expect(useAppConfigStore.getState().featureFlags).toEqual({});
  });
});
