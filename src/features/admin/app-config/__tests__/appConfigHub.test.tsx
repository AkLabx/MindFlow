import React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { DEFAULT_CONFIG, DEFAULT_RUNTIME_CONFIG, mergeAppConfig } from '@/config/remoteConfigSchema';

const mockUpdateConfig = vi.fn();
const mockUpdateRuntimeConfig = vi.fn();
const mockUpdateOnboardingConfig = vi.fn();
const mockUpdateLiveTalkConfig = vi.fn();
const mockUpdateFeatureFlag = vi.fn();
const mockFetchRevisions = vi.fn();
const mockRollbackRevision = vi.fn();
const mockInitializeRuntimeConfig = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: null, error: null }),
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
        }),
        order: () => ({
          limit: () => Promise.resolve({ data: [], error: null }),
          eq: () => ({ limit: () => Promise.resolve({ data: [], error: null }) }),
        }),
      }),
      update: () => ({ eq: () => ({ select: () => ({ single: () => Promise.resolve({ data: null, error: null }) }) }) }),
      insert: () => Promise.resolve({ error: null }),
    }),
    storage: {
      from: () => ({
        upload: () => Promise.resolve({ error: null }),
        getPublicUrl: () => ({ data: { publicUrl: 'https://example.com/logo.png' } }),
      }),
    },
    channel: () => {
      const ch: any = { on: () => ch, subscribe: () => ch };
      return ch;
    },
    removeChannel: vi.fn(),
  },
}));

vi.mock('@/features/admin/app-config/components/LiveTalkConfigPanel', () => ({
  LiveTalkConfigPanel: () => <div data-testid="live-talk-mock">Live AI Panel</div>,
}));

import { useAppConfigStore } from '@/stores/useAppConfigStore';
import {
  APP_CONFIG_GROUPS,
  APP_CONFIG_SECTIONS,
  AppConfigHub,
} from '../pages/AppConfigHub';
import {
  buildRemoteConfigExportBundle,
  computeConfigLeafDiff,
  parseAndValidateImportBundle,
} from '../components/ConfigHistoryPanel';
import { RemoteConfigPreviewBanner } from '@/components/common/RemoteConfigPreviewBanner';
import { VersionBanner } from '@/components/common/VersionBanner';
import { ThemeConfigPanel } from '../components/ThemeConfigPanel';
import { IntroConfigPanel } from '../components/IntroConfigPanel';
import { OnboardingConfigPanel } from '../components/OnboardingConfigPanel';
import { BrandingConfigPanel } from '../components/BrandingConfigPanel';
import { LoadingConfigPanel } from '../components/LoadingConfigPanel';

const LocationProbe = () => {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname + location.search}</div>;
};

describe('v1.0.393.2 AppConfigHub, Preview Banner & ConfigHistoryPanel', () => {
  beforeAll(() => {
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function () {
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
      };
    }
  });

  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    mockFetchRevisions.mockResolvedValue([]);
    mockInitializeRuntimeConfig.mockResolvedValue(undefined);
    mockUpdateConfig.mockResolvedValue(undefined);
    mockUpdateRuntimeConfig.mockResolvedValue(undefined);
    mockUpdateOnboardingConfig.mockResolvedValue(undefined);
    mockUpdateLiveTalkConfig.mockResolvedValue(undefined);
    mockUpdateFeatureFlag.mockResolvedValue(undefined);
    mockRollbackRevision.mockResolvedValue(undefined);

    const normalizedBase = mergeAppConfig(DEFAULT_CONFIG);
    useAppConfigStore.setState({
      config: {
        ...normalizedBase,
        version: 9,
        branding: {
          ...normalizedBase.branding,
          versionNotice: {
            enabled: true,
            message: 'Live Notice',
            severity: 'info',
            dismissible: true,
          },
        },
      },
      runtimeConfig: {
        ...DEFAULT_RUNTIME_CONFIG,
        version: 3,
      },
      featureFlags: {
        live_ai_talk: {
          flag_key: 'live_ai_talk',
          display_name: 'Live AI Talk',
          description: 'Voice coach feature flag',
          is_enabled: true,
          admin_only_beta: false,
          starts_at: null,
          ends_at: null,
          metadata: {},
          updated_at: null,
          updated_by: null,
        },
      },
      revisions: [],
      previewConfig: null,
      previewNonce: 0,
      isPreviewing: false,
      isInitialized: true,
      isRuntimeInitialized: true,
      isLoading: false,
      error: null,
      updateConfig: mockUpdateConfig,
      updateRuntimeConfig: mockUpdateRuntimeConfig,
      updateOnboardingConfig: mockUpdateOnboardingConfig,
      updateLiveTalkConfig: mockUpdateLiveTalkConfig,
      updateFeatureFlag: mockUpdateFeatureFlag,
      fetchRevisions: mockFetchRevisions,
      rollbackRevision: mockRollbackRevision,
      initializeRuntimeConfig: mockInitializeRuntimeConfig,
    });
  });

  it('defines 4 groups and 13 sections and normalizes invalid ?section= to intro', async () => {
    expect(APP_CONFIG_GROUPS).toHaveLength(4);
    expect(APP_CONFIG_SECTIONS).toHaveLength(13);

    render(
      <MemoryRouter initialEntries={['/admin/app-config?section=nonexistent']}>
        <LocationProbe />
        <AppConfigHub />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId('location-probe').textContent).toBe(
        '/admin/app-config?section=intro'
      );
    });
    expect(screen.getByText('Startup Experience')).toBeTruthy();

    // Check desktop nav exposes all 13 sections
    const desktopNav = screen.getByRole('navigation', { name: 'Remote configuration sections' });
    expect(within(desktopNav).getAllByRole('button')).toHaveLength(13);
  });

  it('guards unsaved edits with ConfirmDialog when switching sections', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/app-config?section=theme']}>
        <LocationProbe />
        <AppConfigHub />
      </MemoryRouter>
    );

    const colorSelect = screen.getByLabelText('Color Mode (Default)') as HTMLSelectElement;
    fireEvent.change(colorSelect, { target: { value: 'dark' } });
    expect(screen.getByText('Unsaved changes')).toBeTruthy();

    const desktopNav = screen.getByRole('navigation', { name: 'Remote configuration sections' });
    fireEvent.click(within(desktopNav).getByRole('button', { name: /Loading/i }));

    // ConfirmDialog intercepts switch
    expect(screen.getByText('Discard unsaved changes?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stay Here' }));
    expect(screen.getByTestId('location-probe').textContent).toBe(
      '/admin/app-config?section=theme'
    );
    expect(colorSelect.value).toBe('dark');

    // Now discard and switch
    fireEvent.click(within(desktopNav).getByRole('button', { name: /Loading/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard & Switch' }));

    await waitFor(() => {
      expect(screen.getByTestId('location-probe').textContent).toBe(
        '/admin/app-config?section=loading'
      );
    });
  });

  it('replaces dead serif option with hindi in ThemeConfigPanel', () => {
    render(<ThemeConfigPanel />);
    const typography = screen.getByLabelText('Typography') as HTMLSelectElement;
    const optionValues = Array.from(typography.options).map((o) => o.value);
    expect(optionValues).toEqual(['sans', 'poppins', 'hindi']);
    expect(optionValues).not.toContain('serif');
  });

  it('syncs remote store hydration when clean and preserves local draft when dirty across panels', () => {
    const introSpy = vi.fn();
    const themeSpy = vi.fn();
    const brandingSpy = vi.fn();
    const loadingSpy = vi.fn();
    const onboardingSpy = vi.fn();

    render(
      <MemoryRouter>
        <IntroConfigPanel onDirtyChange={introSpy} />
        <ThemeConfigPanel onDirtyChange={themeSpy} />
        <BrandingConfigPanel onDirtyChange={brandingSpy} />
        <LoadingConfigPanel onDirtyChange={loadingSpy} />
        <OnboardingConfigPanel onDirtyChange={onboardingSpy} />
      </MemoryRouter>
    );

    // Clean update hydrates Intro duration automatically
    act(() => {
      useAppConfigStore.setState((state) => ({
        config: {
          ...state.config,
          intro: { ...state.config.intro, duration: 3500 },
        },
      }));
    });
    expect((screen.getByLabelText('Duration (ms)') as HTMLInputElement).value).toBe('3500');

    // Dirty edit preserves local draft even when remote changes arrive
    const durationInput = screen.getByLabelText('Duration (ms)') as HTMLInputElement;
    fireEvent.change(durationInput, { target: { value: '4200' } });
    expect(introSpy).toHaveBeenLastCalledWith(true);

    act(() => {
      useAppConfigStore.setState((state) => ({
        config: {
          ...state.config,
          intro: { ...state.config.intro, duration: 5000 },
        },
      }));
    });
    expect(durationInput.value).toBe('4200');
    expect(
      screen.getByText(/Remote intro settings updated while you were editing/i)
    ).toBeTruthy();

    // Reload latest restores remote value and clears dirty
    fireEvent.click(screen.getAllByRole('button', { name: /Reload latest/i })[0]);
    expect(durationInput.value).toBe('5000');
    expect(introSpy).toHaveBeenLastCalledWith(false);
  });

  it('shows RemoteConfigPreviewBanner only while isPreviewing is true and keeps VersionBanner synced after Exit Preview', () => {
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <RemoteConfigPreviewBanner />
        <VersionBanner />
      </MemoryRouter>
    );

    expect(screen.queryByText('Preview Mode Active')).toBeNull();

    // Start preview of a custom theme + versionNotice (with previewNonce already > 0 from a prior intro preview)
    act(() => {
      useAppConfigStore.setState({ previewNonce: 1 });
      useAppConfigStore.getState().startPreview({
        theme: { ...DEFAULT_CONFIG.theme, mode: 'dark' },
        branding: {
          ...DEFAULT_CONFIG.branding,
          versionNotice: {
            enabled: true,
            message: 'Preview Notice Only',
            severity: 'warning',
            dismissible: true,
          },
        },
      });
    });

    // Non-intro preview must NOT include intro (prevents IntroEngine fullscreen splash hijack)
    expect(useAppConfigStore.getState().previewConfig?.intro).toBeUndefined();
    expect(screen.getByText('Preview Mode Active')).toBeTruthy();
    expect(screen.getByText(/Theme, Branding/)).toBeTruthy();
    expect(screen.getByText('Preview Notice Only')).toBeTruthy();

    // Exit preview clears banner AND resets VersionBanner even though previewNonce remains > 0
    fireEvent.click(screen.getByRole('button', { name: /Exit Preview/i }));
    expect(useAppConfigStore.getState().isPreviewing).toBe(false);
    expect(useAppConfigStore.getState().previewNonce).toBeGreaterThan(0);
    expect(screen.queryByText('Preview Mode Active')).toBeNull();
    expect(screen.queryByText('Preview Notice Only')).toBeNull();
    expect(screen.getByText('Live Notice')).toBeTruthy();
  });

  it('renders ConfigHistoryPanel diffs, triggers rollback via ConfirmDialog, and supports JSON export/import validation', async () => {
    const sampleRevision = {
      id: '11111111-2222-3333-4444-555555555555',
      scope: 'ui_config' as const,
      section: 'theme',
      config_version: 9,
      previous_payload: { mode: 'light', primaryColor: '#4f46e5', fontFamily: 'sans' },
      next_payload: { mode: 'dark', primaryColor: '#0ea5e9', fontFamily: 'hindi' },
      summary: 'Switched default theme to dark',
      changed_by: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
      created_at: '2026-12-27T02:00:00Z',
    };

    mockFetchRevisions.mockImplementation(async () => {
      useAppConfigStore.setState({ revisions: [sampleRevision] });
      return [sampleRevision];
    });

    // Validate pure diff & bundle helpers
    const diffs = computeConfigLeafDiff(sampleRevision.previous_payload, sampleRevision.next_payload);
    expect(diffs).toHaveLength(3);

    const bundle = buildRemoteConfigExportBundle(
      useAppConfigStore.getState().config,
      useAppConfigStore.getState().runtimeConfig,
      useAppConfigStore.getState().featureFlags
    );
    expect(bundle.schemaVersion).toBe(1);
    expect('revisions' in bundle).toBe(false);
    expect('upi_id' in bundle.uiConfig.branding).toBe(false);
    expect(bundle.featureFlags[0].flag_key).toBe('live_ai_talk');

    const badImport = parseAndValidateImportBundle(
      '{"schemaVersion":99}',
      useAppConfigStore.getState().config,
      useAppConfigStore.getState().runtimeConfig,
      useAppConfigStore.getState().featureFlags
    );
    expect(badImport.error).toMatch(/Unsupported schemaVersion/i);

    const mutatedBundle = {
      ...bundle,
      uiConfig: {
        ...bundle.uiConfig,
        intro: { ...bundle.uiConfig.intro, duration: 2800 },
      },
      featureFlags: [
        { ...bundle.featureFlags[0], is_enabled: false },
      ],
    };
    const goodImport = parseAndValidateImportBundle(
      JSON.stringify(mutatedBundle),
      useAppConfigStore.getState().config,
      useAppConfigStore.getState().runtimeConfig,
      useAppConfigStore.getState().featureFlags
    );
    expect(goodImport.error).toBeUndefined();
    expect(goodImport.candidates.find((c) => c.id === 'ui_config:intro')?.diffCount).toBe(1);
    expect(goodImport.candidates.find((c) => c.id === 'feature_flags:live_ai_talk')?.diffCount).toBe(1);

    // Mount hub on history section
    render(
      <MemoryRouter initialEntries={['/admin/app-config?section=history']}>
        <AppConfigHub />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Switched default theme to dark')).toBeTruthy();
    });

    // Expand structured diff (rendered in mobile cards + desktop table)
    fireEvent.click(screen.getByRole('button', { name: /View Diff/i }));
    expect(screen.getAllByText('primaryColor').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('"#0ea5e9"').length).toBeGreaterThanOrEqual(2);

    // Toggle raw JSON
    fireEvent.click(screen.getByRole('button', { name: /Show Raw JSON/i }));
    expect(screen.getByText('Previous Payload')).toBeTruthy();
    expect(screen.getByText('Next Payload')).toBeTruthy();

    // Trigger 1-click Rollback via ConfirmDialog
    fireEvent.click(screen.getByRole('button', { name: /^Rollback$/i }));
    expect(screen.getByText('Confirm Config Rollback')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Restore Previous' }));

    await waitFor(() => {
      expect(mockRollbackRevision).toHaveBeenCalledWith(sampleRevision);
    });
  });

  it('mounts System Ops, Feature Flags, and Announcements live (10/13) with only 3 Soon badges remaining', async () => {
    const upcomingIds = APP_CONFIG_SECTIONS.filter((s) => Boolean(s.targetRelease)).map((s) => s.id);
    expect(upcomingIds.sort()).toEqual(['dashboard', 'payments', 'support-legal']);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/app-config?section=system-ops']}>
        <AppConfigHub />
      </MemoryRouter>
    );
    expect(screen.getByText('System Ops & Version Gates')).toBeTruthy();
    const desktopNav = screen.getByRole('navigation', { name: 'Remote configuration sections' });
    expect(within(desktopNav).getAllByText('Soon')).toHaveLength(3);

    // Dirty guard triggers when editing System Ops and switching away
    const etaInput = screen.getByLabelText('Estimated Return (ETA)') as HTMLInputElement;
    fireEvent.change(etaInput, { target: { value: '12:00 PM IST' } });
    fireEvent.click(within(desktopNav).getByRole('button', { name: /Feature Flags/i }));
    expect(screen.getByText('Discard unsaved changes?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard & Switch' }));

    await waitFor(() => {
      expect(screen.getByText('Feature Flags & Beta Gates')).toBeTruthy();
    });
    unmount();

    render(
      <MemoryRouter initialEntries={['/admin/app-config?section=announcements']}>
        <AppConfigHub />
      </MemoryRouter>
    );
    expect(screen.getByText('Scheduled Announcements')).toBeTruthy();
  });
});
