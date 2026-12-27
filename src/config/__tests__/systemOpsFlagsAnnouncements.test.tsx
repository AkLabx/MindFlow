import React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  AnnouncementItem,
  DEFAULT_CONFIG,
  DEFAULT_RUNTIME_CONFIG,
  DEFAULT_SYSTEM_OPS_CONFIG,
  FeatureFlagRow,
  mergeAppConfig,
} from '@/config/remoteConfigSchema';

const mockUpdateConfig = vi.fn();
const mockUpdateFeatureFlag = vi.fn();
const mockInitializeRuntimeConfig = vi.fn();
const mockAuthState = {
  isAdmin: false,
  loading: false,
  user: { id: 'student-1' } as any,
};

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({ data: null, error: null }),
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
        }),
        order: () => Promise.resolve({ data: [], error: null }),
      }),
      update: () => ({ eq: () => ({ select: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }) }) }),
      insert: () => Promise.resolve({ error: null }),
    }),
    channel: () => {
      const ch: any = { on: () => ch, subscribe: () => ch };
      return ch;
    },
    removeChannel: vi.fn(),
  },
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: vi.fn(() => false),
  },
}));

vi.mock('@capacitor/app', () => ({
  App: {
    getInfo: vi.fn(() => Promise.resolve({ build: '58', version: '1.56' })),
  },
}));

import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { evaluateFeatureFlag, useFeatureFlag } from '@/hooks/useFeatureFlag';
import {
  SystemOpsAndAnnouncementsGate,
  compareAppVersions,
  isWebVersionOutdated,
} from '@/components/common/SystemOpsAndAnnouncementsGate';
import { SystemOpsConfigPanel } from '@/features/admin/app-config/components/SystemOpsConfigPanel';
import { FeatureFlagsConfigPanel } from '@/features/admin/app-config/components/FeatureFlagsConfigPanel';
import { AnnouncementsConfigPanel } from '@/features/admin/app-config/components/AnnouncementsConfigPanel';

const FlagProbe: React.FC<{ flagKey: string; fallback?: boolean }> = ({ flagKey, fallback = false }) => {
  const enabled = useFeatureFlag(flagKey, fallback);
  return <div data-testid="flag-probe">{enabled ? 'ON' : 'OFF'}</div>;
};

const makeFlag = (overrides: Partial<FeatureFlagRow> = {}): FeatureFlagRow => ({
  flag_key: 'live_ai_talk',
  display_name: 'Live AI Talk',
  description: 'Voice coach feature',
  is_enabled: true,
  admin_only_beta: false,
  starts_at: null,
  ends_at: null,
  metadata: {},
  updated_at: null,
  updated_by: null,
  ...overrides,
});

const makeAnnouncement = (overrides: Partial<AnnouncementItem> = {}): AnnouncementItem => ({
  id: 'ann-1',
  title: 'BPSC Live Mock',
  message: 'Sunday 9 AM IST mock test is live.',
  severity: 'info',
  displayType: 'banner',
  dismissible: true,
  targetRoute: '/mcqs/test-series',
  ctaLabel: 'Open Tests',
  startsAt: null,
  endsAt: null,
  enabled: true,
  ...overrides,
});

describe('v1.0.393.4 System Ops, Feature Flags, Announcements & Gate', () => {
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
    vi.restoreAllMocks();
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    localStorage.clear();

    mockAuthState.isAdmin = false;
    mockAuthState.loading = false;
    mockAuthState.user = { id: 'student-1' };
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
    vi.mocked(CapacitorApp.getInfo).mockResolvedValue({ build: '58', version: '1.56', id: 'com.aklabxmindflow.app', name: 'MindFlow' });
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true });

    mockUpdateConfig.mockResolvedValue(undefined);
    mockUpdateFeatureFlag.mockResolvedValue(undefined);
    mockInitializeRuntimeConfig.mockResolvedValue(undefined);

    useAppConfigStore.setState({
      config: mergeAppConfig(DEFAULT_CONFIG),
      runtimeConfig: { ...DEFAULT_RUNTIME_CONFIG },
      featureFlags: {
        live_ai_talk: makeFlag(),
        beta_tool: makeFlag({
          flag_key: 'beta_tool',
          display_name: 'Beta Tool',
          admin_only_beta: true,
        }),
      },
      previewConfig: null,
      previewNonce: 0,
      isPreviewing: false,
      isInitialized: true,
      isRuntimeInitialized: true,
      isLoading: false,
      error: null,
      updateConfig: mockUpdateConfig,
      updateFeatureFlag: mockUpdateFeatureFlag,
      initializeRuntimeConfig: mockInitializeRuntimeConfig,
    });
  });

  it('compares 3-part and 4-part web versions safely', () => {
    expect(compareAppVersions('1.0.393', '1.0.393.4')).toBe(-1);
    expect(compareAppVersions('1.0.393.4', '1.0.393.4')).toBe(0);
    expect(compareAppVersions('v1.0.394', '1.0.393.9')).toBe(1);
    expect(compareAppVersions('invalid', '1.0.393')).toBe(0);
    expect(isWebVersionOutdated('1.0.393', '1.0.393.4')).toBe(true);
    expect(isWebVersionOutdated('1.0.393.4', '1.0.393.4')).toBe(false);
    expect(isWebVersionOutdated('1.0.393.4', 'bad')).toBe(false);
  });

  it('evaluates feature flags for fallback, disabled, admin beta, and schedule windows', () => {
    const now = Date.parse('2026-12-27T06:00:00Z');
    expect(evaluateFeatureFlag(undefined, { isAdmin: false, fallback: true, nowMs: now })).toBe(true);
    expect(evaluateFeatureFlag(makeFlag({ is_enabled: false }), { isAdmin: true, nowMs: now })).toBe(false);
    expect(evaluateFeatureFlag(makeFlag({ admin_only_beta: true }), { isAdmin: false, nowMs: now })).toBe(false);
    expect(evaluateFeatureFlag(makeFlag({ admin_only_beta: true }), { isAdmin: true, nowMs: now })).toBe(true);
    expect(
      evaluateFeatureFlag(makeFlag({ starts_at: '2026-12-27T07:00:00Z' }), { isAdmin: true, nowMs: now })
    ).toBe(false);
    expect(
      evaluateFeatureFlag(makeFlag({ ends_at: '2026-12-27T05:59:59Z' }), { isAdmin: true, nowMs: now })
    ).toBe(false);
    expect(
      evaluateFeatureFlag(
        makeFlag({ starts_at: '2026-12-27T05:00:00Z', ends_at: '2026-12-27T07:00:00Z' }),
        { isAdmin: false, nowMs: now }
      )
    ).toBe(true);

    render(<FlagProbe flagKey="beta_tool" fallback={false} />);
    expect(screen.getByTestId('flag-probe').textContent).toBe('OFF');

    cleanup();
    mockAuthState.isAdmin = true;
    render(<FlagProbe flagKey="beta_tool" fallback={false} />);
    expect(screen.getByTestId('flag-probe').textContent).toBe('ON');
  });

  it('enforces maintenance without locking out /, /reset-password, offlineGraceEnabled, or admins on /admin*', () => {
    useAppConfigStore.setState((state) => ({
      config: {
        ...state.config,
        system_ops: {
          ...DEFAULT_SYSTEM_OPS_CONFIG,
          maintenanceEnabled: true,
          maintenanceTitle: 'Scheduled Upgrade',
          maintenanceMessage: 'Back in 15 minutes.',
          maintenanceEta: '11:30 AM IST',
          allowAdminBypass: true,
          offlineGraceEnabled: true,
        },
      },
    }));

    // Student on /dashboard IS blocked
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <SystemOpsAndAnnouncementsGate currentWebVersion="1.0.393.4">
          <div>Student Dashboard</div>
        </SystemOpsAndAnnouncementsGate>
      </MemoryRouter>
    );
    expect(screen.getByText('Scheduled Upgrade')).toBeTruthy();
    expect(screen.getByText('Back in 15 minutes.')).toBeTruthy();
    expect(screen.getByText('11:30 AM IST')).toBeTruthy();
    expect(screen.queryByText('Student Dashboard')).toBeNull();
    cleanup();

    // / is NEVER blocked
    render(
      <MemoryRouter initialEntries={['/']}>
        <SystemOpsAndAnnouncementsGate currentWebVersion="1.0.393.4">
          <div>Auth Portal</div>
        </SystemOpsAndAnnouncementsGate>
      </MemoryRouter>
    );
    expect(screen.getByText('Auth Portal')).toBeTruthy();
    cleanup();

    // /reset-password is NEVER blocked
    render(
      <MemoryRouter initialEntries={['/reset-password']}>
        <SystemOpsAndAnnouncementsGate currentWebVersion="1.0.393.4">
          <div>Reset Password</div>
        </SystemOpsAndAnnouncementsGate>
      </MemoryRouter>
    );
    expect(screen.getByText('Reset Password')).toBeTruthy();
    cleanup();

    // Offline + offlineGraceEnabled: true is NOT blocked
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <SystemOpsAndAnnouncementsGate currentWebVersion="1.0.393.4">
          <div>Offline Cached Dashboard</div>
        </SystemOpsAndAnnouncementsGate>
      </MemoryRouter>
    );
    expect(screen.getByText('Offline Cached Dashboard')).toBeTruthy();
    cleanup();

    // Offline + offlineGraceEnabled: false IS blocked
    useAppConfigStore.setState((state) => ({
      config: {
        ...state.config,
        system_ops: {
          ...state.config.system_ops!,
          offlineGraceEnabled: false,
        },
      },
    }));
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <SystemOpsAndAnnouncementsGate currentWebVersion="1.0.393.4">
          <div>Offline Dashboard</div>
        </SystemOpsAndAnnouncementsGate>
      </MemoryRouter>
    );
    expect(screen.getByText('Scheduled Upgrade')).toBeTruthy();
    cleanup();

    // Verified admin on /admin/app-config with allowAdminBypass: true is NEVER blocked
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true });
    mockAuthState.isAdmin = true;
    render(
      <MemoryRouter initialEntries={['/admin/app-config']}>
        <SystemOpsAndAnnouncementsGate currentWebVersion="1.0.393.4">
          <div>Admin Config Hub</div>
        </SystemOpsAndAnnouncementsGate>
      </MemoryRouter>
    );
    expect(screen.getByText('Admin Config Hub')).toBeTruthy();
  });

  it('triggers UPDATE_REQUIRED for outdated web version and native Android versionCode', async () => {
    useAppConfigStore.setState((state) => ({
      config: {
        ...state.config,
        system_ops: {
          ...DEFAULT_SYSTEM_OPS_CONFIG,
          minWebVersion: '1.0.394',
          minAndroidVersionCode: 60,
          updateUrl: 'javascript:alert(1)',
        },
      },
    }));

    // Web outdated & unsafe javascript: URL sanitized to Reload button (no unsafe <a>)
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <SystemOpsAndAnnouncementsGate currentWebVersion="1.0.393.4">
          <div>Dashboard</div>
        </SystemOpsAndAnnouncementsGate>
      </MemoryRouter>
    );
    expect(screen.getByText('Update Required')).toBeTruthy();
    expect(document.querySelector('a[href*="javascript"]')).toBeNull();
    cleanup();

    // Native Android versionCode 58 < 60
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <SystemOpsAndAnnouncementsGate currentWebVersion="1.0.399">
          <div>Native Dashboard</div>
        </SystemOpsAndAnnouncementsGate>
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getByText('Update Required')).toBeTruthy();
      expect(screen.getByText(/Build 58/)).toBeTruthy();
    });
  });

  it('renders scheduled announcements on /dashboard, dismisses cleanly, and suppresses on /exam/* and /quiz/session/*', () => {
    const pastIso = new Date(Date.now() - 3600_000).toISOString();
    const futureIso = new Date(Date.now() + 3600_000).toISOString();

    useAppConfigStore.setState((state) => ({
      config: {
        ...state.config,
        announcements: [
          makeAnnouncement({ id: 'live-banner', title: 'Live Banner', startsAt: pastIso, endsAt: futureIso }),
          makeAnnouncement({ id: 'future-banner', title: 'Future Banner', startsAt: futureIso }),
          makeAnnouncement({ id: 'live-modal', title: 'Live Modal Notice', displayType: 'modal' }),
        ],
      },
    }));

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <SystemOpsAndAnnouncementsGate currentWebVersion="1.0.393.4">
          <div>Dashboard Content</div>
        </SystemOpsAndAnnouncementsGate>
      </MemoryRouter>
    );

    expect(screen.getByText('Live Banner')).toBeTruthy();
    expect(screen.queryByText('Future Banner')).toBeNull();
    expect(screen.getByText('Live Modal Notice')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Dismiss announcement Live Banner/i }));
    expect(screen.queryByText('Live Banner')).toBeNull();
    cleanup();

    // Strictly suppressed on /exam/* and /quiz/session/*
    for (const examRoute of ['/exam/test-123', '/quiz/session/mock/quiz-456']) {
      render(
        <MemoryRouter initialEntries={[examRoute]}>
          <SystemOpsAndAnnouncementsGate currentWebVersion="1.0.393.4">
            <div>Active Test</div>
          </SystemOpsAndAnnouncementsGate>
        </MemoryRouter>
      );
      expect(screen.queryByText('Live Modal Notice')).toBeNull();
      expect(screen.queryByText('Live Banner')).toBeNull();
      expect(screen.getByText('Active Test')).toBeTruthy();
      cleanup();
    }
  });

  it('guards SystemOpsConfigPanel maintenance toggle and typed MAINTENANCE publish confirmation', async () => {
    render(
      <MemoryRouter>
        <SystemOpsConfigPanel />
      </MemoryRouter>
    );

    const toggle = screen.getByLabelText(/^(Off|Enabled \(Draft\))$/i);
    fireEvent.click(toggle);
    expect(screen.getByText('Enable Maintenance Mode in Draft?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Enable in Draft' }));

    // Publishing while maintenance enabled requires typed MAINTENANCE
    fireEvent.click(screen.getByRole('button', { name: 'Publish Maintenance Mode' }));
    expect(screen.getByText('Publish Maintenance Mode Live?')).toBeTruthy();
    const publishLiveBtn = screen.getByRole('button', { name: 'Publish Live' }) as HTMLButtonElement;
    expect(publishLiveBtn.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/Type "MAINTENANCE" to publish live/i), {
      target: { value: 'MAINTENANCE' },
    });
    expect(publishLiveBtn.disabled).toBe(false);
    fireEvent.click(publishLiveBtn);

    await waitFor(() => {
      expect(mockUpdateConfig).toHaveBeenCalledWith(
        'system_ops',
        expect.objectContaining({ maintenanceEnabled: true }),
        'Updated system ops & version gates'
      );
    });
  });

  it('filters FeatureFlagsConfigPanel, blocks invalid schedule windows, and saves valid updates', async () => {
    render(
      <MemoryRouter>
        <FeatureFlagsConfigPanel />
      </MemoryRouter>
    );

    const searchInput = screen.getByRole('searchbox', { name: /Search feature flags/i });
    fireEvent.change(searchInput, { target: { value: 'beta_tool' } });
    expect(screen.queryByText('Live AI Talk')).toBeNull();
    expect(screen.getByText('Beta Tool')).toBeTruthy();

    // Invalid schedule: ends_at before starts_at
    const startInput = screen.getByLabelText(/Starts At/i);
    const endInput = screen.getByLabelText(/Ends At/i);
    fireEvent.change(startInput, { target: { value: '2026-12-28T12:00' } });
    fireEvent.change(endInput, { target: { value: '2026-12-28T10:00' } });
    expect(screen.getByText('End time must be after start time.')).toBeTruthy();

    // Fix schedule & save
    fireEvent.change(endInput, { target: { value: '2026-12-29T12:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Flag' }));

    await waitFor(() => {
      expect(mockUpdateFeatureFlag).toHaveBeenCalledWith(
        'beta_tool',
        expect.objectContaining({ is_enabled: true, admin_only_beta: true })
      );
    });
  });

  it('supports AnnouncementsConfigPanel CRUD, unsafe URL rejection, preview, and publish', async () => {
    render(
      <MemoryRouter>
        <AnnouncementsConfigPanel />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add Announcement' }));
    const titleInput = screen.getByLabelText('Title') as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: 'TRE 3.0 Notice' } });

    const routeInput = screen.getByLabelText(/Target Route \/ URL/i) as HTMLInputElement;
    fireEvent.change(routeInput, { target: { value: 'javascript:alert(1)' } });
    expect(screen.getByText(/Unsafe URL blocked/i)).toBeTruthy();

    fireEvent.change(routeInput, { target: { value: '/mcqs/test-series' } });
    fireEvent.click(screen.getByRole('button', { name: 'Live Preview' }));
    expect(useAppConfigStore.getState().isPreviewing).toBe(true);

    act(() => {
      useAppConfigStore.getState().clearPreview();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Publish Announcements' }));
    await waitFor(() => {
      expect(mockUpdateConfig).toHaveBeenCalledWith(
        'announcements',
        [expect.objectContaining({ title: 'TRE 3.0 Notice', targetRoute: '/mcqs/test-series' })],
        'Updated announcements (1)'
      );
    });

    // Delete guarded by ConfirmDialog
    fireEvent.click(screen.getByRole('button', { name: /Delete TRE 3\.0 Notice/i }));
    expect(screen.getByText('Delete Announcement?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(screen.getByText('No announcements configured')).toBeTruthy();
  });
});
