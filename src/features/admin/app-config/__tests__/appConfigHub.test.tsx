import React from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  DEFAULT_CONFIG,
  DEFAULT_DASHBOARD_LAYOUT_CONFIG,
  DEFAULT_PAYMENTS_CONFIG,
  DEFAULT_RUNTIME_CONFIG,
  DEFAULT_SUPPORT_LEGAL_CONFIG,
  mergeAppConfig,
} from '@/config/remoteConfigSchema';
import { ROUTES } from '@/config/routes';

const mockUpdateConfig = vi.fn();
const mockUpdateRuntimeConfig = vi.fn();
const mockUpdateOnboardingConfig = vi.fn();
const mockUpdateLiveTalkConfig = vi.fn();
const mockUpdateFeatureFlag = vi.fn();
const mockFetchRevisions = vi.fn();
const mockRollbackRevision = vi.fn();
const mockInitializeRuntimeConfig = vi.fn();
const mockSupabaseFrom = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (...args: any[]) => mockSupabaseFrom(...args),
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

vi.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-cfg-1',
      email: 'student@example.com',
      user_metadata: { full_name: 'Student Test', email_verified_real: true },
      email_confirmed_at: '2026-12-01T00:00:00Z',
    },
    profile: {
      id: 'user-cfg-1',
      full_name: 'Student Test',
      username: 'student_t',
      student_id: 'MIND-100393',
      email: 'student@example.com',
    },
    isAdmin: false,
    loading: false,
    signOut: vi.fn(),
  }),
  useProfileStats: () => ({
    stats: {
      averageScore: 78,
      quizzesCompleted: 12,
      correctAnswers: 140,
      totalTimeSpentFormatted: '2h 10m',
    },
  }),
}));

vi.mock('@/features/auth', () => ({
  useAuth: () => ({
    user: {
      id: 'user-cfg-1',
      email: 'student@example.com',
      user_metadata: { full_name: 'Student Test', email_verified_real: true },
      email_confirmed_at: '2026-12-01T00:00:00Z',
    },
    profile: {
      id: 'user-cfg-1',
      full_name: 'Student Test',
      username: 'student_t',
      student_id: 'MIND-100393',
      email: 'student@example.com',
    },
    isAdmin: false,
    loading: false,
    signOut: vi.fn(),
  }),
  useProfileStats: () => ({
    stats: {
      averageScore: 78,
      quizzesCompleted: 12,
      correctAnswers: 140,
      totalTimeSpentFormatted: '2h 10m',
    },
  }),
}));

vi.mock('@/lib/db', () => ({
  db: {
    enforceStorageQuota: () => Promise.resolve(),
    getAllSavedQuizzes: () => Promise.resolve([]),
    getAllBookmarks: () => Promise.resolve([]),
    getQuiz: () => Promise.resolve(null),
    getQuizMetadataCache: () => Promise.resolve(null),
    saveQuiz: () => Promise.resolve(),
    saveBookmark: () => Promise.resolve(),
  },
}));

vi.mock('@/features/mock-tests/components/PreparedMockTestsShortcutCard', () => ({
  PreparedMockTestsShortcutCard: () => (
    <div data-testid="home-section-prepared-mocks">Prepared Mocks</div>
  ),
}));

vi.mock('@/features/mock-tests/api/mockTestsApi', () => ({
  fetchContinueLearningItems: () => Promise.resolve([]),
  getCachedContinueLearningSnapshot: () => [],
  readContinueLearningIndexedDBCache: () => Promise.resolve([]),
  fetchUserPurchaseReceipts: () => Promise.resolve([]),
  getCachedUserPurchaseReceiptsSnapshot: () => [],
  reconcilePendingPaymentReceipt: () => Promise.resolve(null),
  submitCoursePaymentRequest: vi.fn(),
}));

vi.mock('@/features/auth/components/UnverifiedAccountBanner', () => ({
  UnverifiedAccountBanner: () => null,
}));

vi.mock('@/features/quiz/context/QuizContext', () => ({
  useQuizContext: () => ({ isReviewMode: false }),
}));

vi.mock('@/features/community/stores/useSocialStore', () => ({
  useSocialStore: () => ({ isSocialMode: false, toggleSocialMode: vi.fn() }),
}));

vi.mock('@/features/community/components/chat/ShareToChatSheet', () => ({
  ShareToChatSheet: () => null,
}));

vi.mock('@/features/community/services/shareBridgeService', () => ({
  attachNativeShareListener: () => () => {},
  consumePendingExternalShare: () => Promise.resolve(),
  usePendingShareStore: (selector: any) => selector({ pendingShare: null }),
}));

vi.mock('@/features/community/services/nativePushService', () => ({
  registerNativeChatPush: () => Promise.resolve(),
}));

vi.mock('@/features/notifications/hooks/usePushNotifications', () => ({
  syncExistingWebPushIfGranted: () => Promise.resolve(),
}));

vi.mock('@/features/notifications/components/NotificationBell', () => ({
  NotificationBell: () => <div data-testid="mock-bell" />,
}));

vi.mock('@/components/debug/HydrationDebugger', () => ({
  HydrationDebugger: () => null,
}));

vi.mock('@/layouts/SidePanel', () => ({
  SidePanel: () => null,
}));

vi.mock('@/features/ai/components/MindyAiOrbFlightOverlay', () => ({
  MindyAiOrbFlightOverlay: () => null,
  MINDY_ORB_MERGE_EVENT: 'mindy-orb-merge',
  triggerMindyOrbFlight: () => false,
}));

vi.mock('@/features/quiz/stores/useSyncStore', () => ({
  useSyncStore: (selector: any) => selector({ queue: [] }),
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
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
import { DashboardConfigPanel } from '../components/DashboardConfigPanel';
import { PaymentsConfigPanel } from '../components/PaymentsConfigPanel';
import { SupportLegalConfigPanel } from '../components/SupportLegalConfigPanel';
import { DashboardGreeting } from '@/features/dashboard/components/DashboardGreeting';
import { QuickActionsGrid } from '@/features/dashboard/components/QuickActionsGrid';
import { DashboardPage } from '@/pages/DashboardPage';
import { CourseCheckoutDialog } from '@/features/mock-tests/components/CourseCheckoutDialog';
import SupportPage, { resolveLegalRoute } from '@/features/auth/components/SupportPage';
import { MainLayout } from '@/layouts/MainLayout';

function renderWithQuery(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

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

    mockSupabaseFrom.mockImplementation(() => ({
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
    }));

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

  it('mounts all 13/13 Hub sections live with zero Soon badges and guards dirty switching across dashboard, payments, and support-legal', async () => {
    expect(APP_CONFIG_SECTIONS.every((s) => !('targetRelease' in s))).toBe(true);

    render(
      <MemoryRouter initialEntries={['/admin/app-config?section=dashboard']}>
        <AppConfigHub />
      </MemoryRouter>
    );
    expect(screen.getByText('Dashboard Layout & Quick Actions')).toBeTruthy();
    const desktopNav = screen.getByRole('navigation', { name: 'Remote configuration sections' });
    expect(within(desktopNav).queryAllByText('Soon')).toHaveLength(0);

    // Dirty guard triggers when editing Dashboard subtitle and switching to Payments & UPI
    const subtitleInput = screen.getByLabelText('Greeting Subtitle (Optional)') as HTMLInputElement;
    fireEvent.change(subtitleInput, { target: { value: 'Exam week!' } });
    fireEvent.click(within(desktopNav).getByRole('button', { name: /Payments & UPI/i }));
    expect(screen.getByText('Discard unsaved changes?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Discard & Switch' }));

    await waitFor(() => {
      expect(screen.getByText('Payments & UPI Settings')).toBeTruthy();
    });

    // Switch cleanly to Support & Legal
    fireEvent.click(within(desktopNav).getByRole('button', { name: /Support & Legal/i }));
    await waitFor(() => {
      expect(screen.getByText('Support & Legal Links')).toBeTruthy();
    });
  });

  it('DashboardConfigPanel syncs clean hydration, blocks hiding all 4 sections, and publishes Tier 2 layout', async () => {
    const dirtySpy = vi.fn();
    render(
      <MemoryRouter>
        <DashboardConfigPanel onDirtyChange={dirtySpy} />
      </MemoryRouter>
    );

    // Clean hydration updates greeting subtitle
    act(() => {
      useAppConfigStore.setState((state) => ({
        runtimeConfig: {
          ...state.runtimeConfig,
          dashboard: {
            ...DEFAULT_DASHBOARD_LAYOUT_CONFIG,
            greetingSubtitle: 'Synced Subtitle',
          },
        },
      }));
    });
    const subtitleInput = screen.getByLabelText('Greeting Subtitle (Optional)') as HTMLInputElement;
    expect(subtitleInput.value).toBe('Synced Subtitle');

    // Attempt to hide all 4 Home sections — last one must be blocked
    const visibleCheckboxes = screen.getAllByRole('checkbox', { name: /Visible/i }) as HTMLInputElement[];
    expect(visibleCheckboxes).toHaveLength(4);
    fireEvent.click(visibleCheckboxes[0]);
    fireEvent.click(visibleCheckboxes[1]);
    fireEvent.click(visibleCheckboxes[2]);
    fireEvent.click(visibleCheckboxes[3]);
    expect(screen.getByText('At least one Home section must remain visible.')).toBeTruthy();
    expect(visibleCheckboxes[3].checked).toBe(true);

    // Dirty draft preserved during remote update
    fireEvent.change(subtitleInput, { target: { value: 'Draft Subtitle' } });
    expect(dirtySpy).toHaveBeenLastCalledWith(true);
    act(() => {
      useAppConfigStore.setState((state) => ({
        runtimeConfig: {
          ...state.runtimeConfig,
          dashboard: {
            ...state.runtimeConfig.dashboard,
            greetingSubtitle: 'Remote Updated Subtitle',
          },
        },
      }));
    });
    expect(subtitleInput.value).toBe('Draft Subtitle');
    expect(screen.getByText(/Remote dashboard settings updated while you were editing/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Publish Dashboard Layout/i }));
    await waitFor(() => {
      expect(mockUpdateRuntimeConfig).toHaveBeenCalledWith(
        'dashboard',
        expect.objectContaining({ greetingSubtitle: 'Draft Subtitle' }),
        'Updated dashboard layout config'
      );
    });
    expect(mockUpdateConfig).not.toHaveBeenCalled();
  });

  it('PaymentsConfigPanel validates UPI & URLs and publishes only to Tier 2 runtimeConfig.payments', async () => {
    render(
      <MemoryRouter>
        <PaymentsConfigPanel />
      </MemoryRouter>
    );

    const upiInput = screen.getByLabelText('Official UPI ID') as HTMLInputElement;
    fireEvent.change(upiInput, { target: { value: 'bad-upi' } });
    fireEvent.click(screen.getByRole('button', { name: /Publish Payments Config/i }));
    expect(screen.getByText(/Invalid UPI ID format/i)).toBeTruthy();
    expect(mockUpdateRuntimeConfig).not.toHaveBeenCalled();

    fireEvent.change(upiInput, { target: { value: 'mindflow@ybl' } });
    const refundInput = screen.getByLabelText('Refund Policy URL') as HTMLInputElement;
    fireEvent.change(refundInput, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByRole('button', { name: /Publish Payments Config/i }));
    expect(screen.getByText(/Refund Policy URL must be empty/i)).toBeTruthy();
    expect(mockUpdateRuntimeConfig).not.toHaveBeenCalled();

    fireEvent.change(refundInput, { target: { value: '/about/terms-of-use' } });
    fireEvent.click(screen.getByRole('button', { name: /Publish Payments Config/i }));
    await waitFor(() => {
      expect(mockUpdateRuntimeConfig).toHaveBeenCalledWith(
        'payments',
        expect.objectContaining({
          upiId: 'mindflow@ybl',
          refundPolicyUrl: '/about/terms-of-use',
        }),
        'Updated payments & UPI config'
      );
    });
    expect(mockUpdateConfig).not.toHaveBeenCalled();
  });

  it('SupportLegalConfigPanel validates email & URLs and publishes to Tier 2 runtimeConfig.support_legal', async () => {
    render(
      <MemoryRouter>
        <SupportLegalConfigPanel />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText('Support Email (Optional)') as HTMLInputElement;
    fireEvent.change(emailInput, { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: /Publish Support & Legal/i }));
    expect(screen.getByText(/Support Email must be a valid email address/i)).toBeTruthy();
    expect(mockUpdateRuntimeConfig).not.toHaveBeenCalled();

    fireEvent.change(emailInput, { target: { value: 'help@mindflow.edu' } });
    const telegramInput = screen.getByLabelText('Telegram URL') as HTMLInputElement;
    fireEvent.change(telegramInput, { target: { value: 'javascript:evil()' } });
    fireEvent.click(screen.getByRole('button', { name: /Publish Support & Legal/i }));
    expect(screen.getByText(/Telegram URL contains an unsafe URL/i)).toBeTruthy();
    expect(mockUpdateRuntimeConfig).not.toHaveBeenCalled();

    fireEvent.change(telegramInput, { target: { value: 'https://t.me/mindflow_official' } });
    fireEvent.click(screen.getByRole('button', { name: /Publish Support & Legal/i }));
    await waitFor(() => {
      expect(mockUpdateRuntimeConfig).toHaveBeenCalledWith(
        'support_legal',
        expect.objectContaining({
          supportEmail: 'help@mindflow.edu',
          telegramUrl: 'https://t.me/mindflow_official',
        }),
        'Updated support & legal config'
      );
    });
    expect(mockUpdateConfig).not.toHaveBeenCalled();
  });

  it('wires DashboardGreeting, QuickActionsGrid (action-keyed), and DashboardPage guarded 4-section ordering', async () => {
    // 1. DashboardGreeting + QuickActionsGrid
    const onAction = vi.fn();
    renderWithQuery(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route
            path="/dashboard"
            element={
              <>
                <DashboardGreeting
                  user={null}
                  onResumeQuiz={vi.fn()}
                  subtitle="Target: 71st BPSC"
                  campaignAnnouncement={{
                    id: 'camp-1',
                    title: 'Live Marathon',
                    message: 'Join Sunday mock test',
                    severity: 'warning',
                    displayType: 'banner',
                    dismissible: true,
                    targetRoute: '/mcqs/test-series',
                    ctaLabel: 'Open',
                    startsAt: null,
                    endsAt: null,
                    enabled: true,
                  }}
                />
                <QuickActionsGrid
                  onActionClick={onAction}
                  overrides={[
                    { id: 'chapter-practice', label: 'Chapter Practice', badge: '', enabled: false },
                    { id: 'custom', label: 'Build My Quiz', badge: 'HOT', enabled: true },
                    { id: 'english', label: 'Daily Vocab', badge: 'NEW', enabled: true },
                    { id: 'mistake-notebook', label: 'Error Book', badge: '', enabled: true },
                  ]}
                />
              </>
            }
          />
          <Route path="/mcqs/test-series" element={<div data-testid="series-landed">Series</div>} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByTestId('dashboard-greeting-subtitle').textContent).toBe('Target: 71st BPSC');
    expect(screen.getByText('Build My Quiz')).toBeTruthy();
    expect(screen.getByTestId('quick-action-badge-custom').textContent).toBe('HOT');
    expect(screen.getByText('Daily Vocab')).toBeTruthy();
    expect(screen.getByTestId('quick-action-badge-english').textContent).toBe('NEW');
    expect(screen.queryByText('Chapter-Wise Practice')).toBeNull();

    fireEvent.click(screen.getByText('Build My Quiz'));
    expect(onAction).toHaveBeenCalledWith('custom');

    fireEvent.click(screen.getByTestId('dashboard-campaign-highlight'));
    await waitFor(() => {
      expect(screen.getByTestId('series-landed')).toBeTruthy();
    });
    cleanup();

    // 2. DashboardPage honors custom ordering & hides sections
    act(() => {
      useAppConfigStore.setState((state) => ({
        runtimeConfig: {
          ...state.runtimeConfig,
          dashboard: {
            ...DEFAULT_DASHBOARD_LAYOUT_CONFIG,
            sectionOrder: ['progress', 'quick_actions', 'prepared_mocks', 'greeting'],
            hiddenSections: ['prepared_mocks'],
          },
        },
      }));
    });
    renderWithQuery(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );
    expect(screen.queryByTestId('home-section-prepared-mocks')).toBeNull();
    expect(screen.getByText('Quick Actions')).toBeTruthy();
    const headings = screen.getAllByRole('heading').map((h) => h.textContent || '');
    const qaIdx = headings.findIndex((t) => t.includes('Quick Actions'));
    const greetIdx = headings.findIndex((t) => t.includes('Good '));
    expect(qaIdx).toBeGreaterThan(-1);
    expect(greetIdx).toBeGreaterThan(qaIdx);
    cleanup();

    // 3. All-4-hidden safety fallback prevents blank Home
    act(() => {
      useAppConfigStore.setState((state) => ({
        runtimeConfig: {
          ...state.runtimeConfig,
          dashboard: {
            ...DEFAULT_DASHBOARD_LAYOUT_CONFIG,
            hiddenSections: ['greeting', 'prepared_mocks', 'quick_actions', 'progress'],
          },
        },
      }));
    });
    renderWithQuery(
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    );
    expect(screen.getByTestId('home-section-prepared-mocks')).toBeTruthy();
    expect(screen.getByText('Quick Actions')).toBeTruthy();
  });

  it('CourseCheckoutDialog reads runtimeConfig.payments at 0ms without querying app_ui_config', () => {
    act(() => {
      useAppConfigStore.setState((state) => ({
        runtimeConfig: {
          ...state.runtimeConfig,
          payments: {
            ...DEFAULT_PAYMENTS_CONFIG,
            upiId: 'official@ybl',
            payeeName: 'MindFlow Official Trust',
            verificationSlaText: 'Verified within 3 hours.',
            instructions: 'Include Student ID in payment note.',
            refundPolicyUrl: 'javascript:alert(1)',
            paymentHelpUrl: '/profile/support',
          },
        },
      }));
    });

    render(
      <MemoryRouter>
        <CourseCheckoutDialog
          isOpen
          onClose={vi.fn()}
          series={{ id: 'ser-1', name: 'BPSC Prelims Test Series', price_inr: 499, validity_days: 365 }}
          studentId="MIND-100393"
          userId="user-cfg-1"
        />
      </MemoryRouter>
    );

    expect(screen.getByText(/Payee: MindFlow Official Trust/i)).toBeTruthy();
    expect(screen.getByText(/UPI: official@ybl/i)).toBeTruthy();
    expect(screen.getByText('Include Student ID in payment note.')).toBeTruthy();
    expect(screen.getByText('Verified within 3 hours.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Payment Help' })).toBeTruthy();
    expect(screen.queryByText('Refund Policy')).toBeNull();
    expect(mockSupabaseFrom).not.toHaveBeenCalledWith('app_ui_config');
  });

  it('SupportPage consumes runtimeConfig.support_legal, resolves canonical legal routes, and rejects unsafe URLs', () => {
    expect(resolveLegalRoute('/terms-of-use', ROUTES.ABOUT.TERMS_OF_USE)).toEqual({
      url: ROUTES.ABOUT.TERMS_OF_USE,
      isExternal: false,
    });
    expect(resolveLegalRoute('/delete-account', ROUTES.SETTINGS.DELETE_ACCOUNT)).toEqual({
      url: ROUTES.SETTINGS.DELETE_ACCOUNT,
      isExternal: false,
    });
    expect(resolveLegalRoute('javascript:alert(1)', ROUTES.ABOUT.PRIVACY_POLICY)).toEqual({
      url: ROUTES.ABOUT.PRIVACY_POLICY,
      isExternal: false,
    });

    act(() => {
      useAppConfigStore.setState((state) => ({
        runtimeConfig: {
          ...state.runtimeConfig,
          support_legal: {
            ...DEFAULT_SUPPORT_LEGAL_CONFIG,
            supportEmail: 'care@mindflow.edu',
            telegramUrl: 'https://t.me/mindflow_test',
            youtubeUrl: 'javascript:alert(1)',
            termsUrl: '/terms-of-use',
            deletionUrl: '/delete-account',
          },
        },
      }));
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.PROFILE.SUPPORT]}>
        <SupportPage />
      </MemoryRouter>
    );

    // Official Channels renders Telegram only (rejects unsafe YouTube URL)
    const channels = screen.getByTestId('support-official-channels');
    expect(within(channels).getByRole('link', { name: /Telegram/i }).getAttribute('href')).toBe(
      'https://t.me/mindflow_test'
    );
    expect(within(channels).queryByText('YouTube')).toBeNull();

    // Custom support email renders in Contact Support dialog
    fireEvent.click(screen.getByRole('button', { name: /Contact Support/i }));
    expect(screen.getByText('care@mindflow.edu')).toBeTruthy();

    // Account Deletion legal control is present
    expect(screen.getByRole('button', { name: 'Account Deletion' })).toBeTruthy();
  });

  it('MainLayout reflects config.branding.appName/logoUrl, respects preview override, and falls back on logo error', () => {
    act(() => {
      useAppConfigStore.setState((state) => ({
        config: {
          ...state.config,
          branding: {
            ...state.config.branding,
            appName: 'MindFlow Pro',
            logoUrl: 'https://example.com/custom-logo.png',
          },
        },
        isPreviewing: true,
        previewConfig: {
          branding: {
            ...state.config.branding,
            appName: 'Preview Brand',
            logoUrl: 'https://example.com/preview-logo.png',
          },
        },
      }));
    });

    renderWithQuery(
      <MemoryRouter initialEntries={['/dashboard']}>
        <MainLayout activeTab="home" onTabChange={vi.fn()} onOpenSettings={vi.fn()}>
          <div>Body</div>
        </MainLayout>
      </MemoryRouter>
    );

    expect(screen.getByText('Preview Brand')).toBeTruthy();
    const logoImg = screen.getByAltText('Preview Brand logo') as HTMLImageElement;
    expect(logoImg.getAttribute('src')).toBe('https://example.com/preview-logo.png');

    // Simulate broken image -> falls back cleanly to default brand icon
    fireEvent.error(logoImg);
    expect(screen.queryByAltText('Preview Brand logo')).toBeNull();
  });
});
