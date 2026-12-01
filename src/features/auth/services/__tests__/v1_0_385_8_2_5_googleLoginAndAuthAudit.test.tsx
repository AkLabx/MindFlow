/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  __resetNativeGooglePluginForTests,
  classifyNativeGoogleAuthError,
  consumePendingNativeGoogleIdToken,
  signInWithNativeGoogle,
  signOutNativeGoogle,
} from '../nativeGoogleAuthService';
import { shouldPromptGoogleUsernameClaim } from '../../utils/usernameUtils';
import { sanitizeTelemetryUrl } from '@/lib/fetchWithTimeout';
import { handleNativeDeepLinkUrl } from '@/hooks/useAppBootstrap';
import { RestoreAccountModal } from '../../components/RestoreAccountModal';
import { AuthPage } from '../../components/AuthPage';
import { OnboardingFlow } from '@/features/onboarding/pages/OnboardingFlow';

const {
  mockIsNativePlatform,
  mockPluginSignIn,
  mockPluginConsumePending,
  mockPluginSignOut,
  mockSetSession,
  mockExchangeCode,
  mockSignInWithIdToken,
  mockRpc,
  mockRefreshUser,
  mockRefreshProfile,
  mockSignOut,
  mockShowToast,
} = vi.hoisted(() => ({
  mockIsNativePlatform: vi.fn(() => true),
  mockPluginSignIn: vi.fn(),
  mockPluginConsumePending: vi.fn(),
  mockPluginSignOut: vi.fn(),
  mockSetSession: vi.fn(),
  mockExchangeCode: vi.fn(),
  mockSignInWithIdToken: vi.fn(),
  mockRpc: vi.fn(),
  mockRefreshUser: vi.fn().mockResolvedValue(undefined),
  mockRefreshProfile: vi.fn().mockResolvedValue(undefined),
  mockSignOut: vi.fn().mockResolvedValue(undefined),
  mockShowToast: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockIsNativePlatform(),
  },
  registerPlugin: vi.fn(() => ({
    signIn: (...args: any[]) => mockPluginSignIn(...args),
    consumePendingSignIn: (...args: any[]) => mockPluginConsumePending(...args),
    signOut: (...args: any[]) => mockPluginSignOut(...args),
    addListener: vi.fn().mockResolvedValue({ remove: vi.fn().mockResolvedValue(undefined) }),
  })),
}));

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn().mockResolvedValue({ remove: vi.fn() }),
    getLaunchUrl: vi.fn().mockResolvedValue(null),
  },
}));

let mockAuthState: any = {
  user: {
    id: 'user-del-1',
    email: 'student@mindflow.app',
    user_metadata: {},
  },
  profile: {
    id: 'user-del-1',
    username: 'aspirant_01',
    full_name: '',
    status: 'pending_deletion',
  },
  profileStatus: 'pending_deletion',
  session: { access_token: 'tok' },
  loading: false,
  refreshUser: mockRefreshUser,
  refreshProfile: mockRefreshProfile,
  signOut: mockSignOut,
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    auth: {
      setSession: (...args: any[]) => mockSetSession(...args),
      exchangeCodeForSession: (...args: any[]) => mockExchangeCode(...args),
      signInWithIdToken: (...args: any[]) => mockSignInWithIdToken(...args),
      signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
    rpc: (...args: any[]) => mockRpc(...args),
  },
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      setSession: (...args: any[]) => mockSetSession(...args),
      exchangeCodeForSession: (...args: any[]) => mockExchangeCode(...args),
      signInWithIdToken: (...args: any[]) => mockSignInWithIdToken(...args),
      signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
    rpc: (...args: any[]) => mockRpc(...args),
  },
}));

vi.mock('@/stores/useNotificationStore', () => ({
  useNotification: () => ({ showToast: mockShowToast }),
  useNotificationStore: Object.assign(
    (selector?: any) => {
      const state = { showToast: mockShowToast };
      return typeof selector === 'function' ? selector(state) : state;
    },
    { getState: () => ({ showToast: mockShowToast }) }
  ),
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useReducedMotion: () => true,
  motion: new Proxy(
    {},
    {
      get: (_target, prop: string) =>
        ({ children, initial, animate, exit, transition, custom, variants, layout, whileTap, whileHover, ...rest }: any) =>
          React.createElement(prop, rest, children),
    }
  ),
}));

describe('v1.0.385.8.2.5 Play Store Google Login & Auth Audit Regression Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    __resetNativeGooglePluginForTests();
    localStorage.clear();
    sessionStorage.clear();
    mockIsNativePlatform.mockReturnValue(true);
    mockPluginConsumePending.mockResolvedValue({ pending: false });
    mockPluginSignOut.mockResolvedValue(undefined);
    mockAuthState = {
      user: {
        id: 'user-del-1',
        email: 'student@mindflow.app',
        user_metadata: {},
      },
      profile: {
        id: 'user-del-1',
        username: 'aspirant_01',
        full_name: '',
        status: 'pending_deletion',
      },
      profileStatus: 'pending_deletion',
      session: { access_token: 'tok' },
      loading: false,
      refreshUser: mockRefreshUser,
      refreshProfile: mockRefreshProfile,
      signOut: mockSignOut,
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('resolves native OIDC idToken directly via MindFlowGoogleAuthPlugin and signs out cleanly', async () => {
    mockPluginSignIn.mockResolvedValueOnce({
      idToken: 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjEifQ.play_store_id_token',
    });

    const res = await signInWithNativeGoogle();
    expect(res.idToken).toBe('eyJhbGciOiJSUzI1NiIsImtpZCI6IjEifQ.play_store_id_token');
    expect(mockPluginSignIn).toHaveBeenCalledTimes(1);

    await signOutNativeGoogle();
    expect(mockPluginSignOut).toHaveBeenCalledTimes(1);
  });

  it('recovers pending idToken across MainActivity recreation and auto-signs into Supabase on AuthPage mount', async () => {
    mockPluginConsumePending.mockResolvedValueOnce({
      pending: true,
      idToken: 'recovered-play-store-id-token-99',
    });
    mockSignInWithIdToken.mockResolvedValueOnce({
      data: { session: { access_token: 'sup-tok' } },
      error: null,
    });

    render(
      <MemoryRouter>
        <AuthPage initialMode="signin" />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(mockSignInWithIdToken).toHaveBeenCalledWith({
        provider: 'google',
        token: 'recovered-play-store-id-token-99',
      });
    });

    mockPluginConsumePending.mockResolvedValueOnce({ pending: false });
    expect(await consumePendingNativeGoogleIdToken()).toBeNull();
  });

  it('classifies Google Play Services status codes 12501, 12502, 7, 10, and 12500 accurately', () => {
    expect(classifyNativeGoogleAuthError({ code: '12501', message: 'User cancelled' }).isCancelled).toBe(true);

    const inProg = classifyNativeGoogleAuthError({ code: '12502', message: 'Sign-in in progress' });
    expect(inProg.isInProgress).toBe(true);
    expect(inProg.userMessage).toContain('already open');

    const netErr = classifyNativeGoogleAuthError({ code: '7', message: 'Network error' });
    expect(netErr.isCancelled).toBe(false);
    expect(netErr.userMessage).toContain('internet connection');

    const devErr = classifyNativeGoogleAuthError({ code: '10', message: 'Developer error' });
    expect(devErr.userMessage).toContain('code 10');

    const internalErr = classifyNativeGoogleAuthError({ code: '12500', message: 'Sign in failed' });
    expect(internalErr.userMessage).toContain('Google Play Services');
  });

  it('handles native deep-link PKCE codes and post-linkIdentity return to #/settings', async () => {
    sessionStorage.setItem('mindflow_google_link_pending', 'true');
    mockExchangeCode.mockResolvedValueOnce({
      data: { session: { access_token: 'linked-tok' } },
      error: null,
    });

    const handled = await handleNativeDeepLinkUrl('com.aklabxmindflow.app://oauth?code=pkce_code_abc123');
    expect(handled).toBe(true);
    expect(mockExchangeCode).toHaveBeenCalledWith('pkce_code_abc123');
    expect(sessionStorage.getItem('mindflow_google_link_pending')).toBeNull();
    expect(JSON.parse(sessionStorage.getItem('mindflow_google_link_result') || '{}')).toEqual({ ok: true });
    expect(window.location.hash).toBe('#/settings');
  });

  it('strips query parameters, fragments, and user UUIDs from recovery telemetry URLs', () => {
    const raw =
      'https://sjcfagpjstbfxuiwhlps.supabase.co/rest/v1/user_active_sessions?select=session_token&user_id=eq.3834a5dc-1234-4abc-8def-112233445566#secret';
    expect(sanitizeTelemetryUrl(raw)).toBe(
      'https://sjcfagpjstbfxuiwhlps.supabase.co/rest/v1/user_active_sessions'
    );

    const pathWithUuid =
      'https://sjcfagpjstbfxuiwhlps.supabase.co/storage/v1/object/avatars/3834a5dc-1234-4abc-8def-112233445566/photo.png?token=xyz';
    expect(sanitizeTelemetryUrl(pathWithUuid)).toBe(
      'https://sjcfagpjstbfxuiwhlps.supabase.co/storage/v1/object/avatars/:uuid/photo.png'
    );
  });

  it('defers GoogleUsernameClaimDialog while on /onboarding and unlocks it on /dashboard', () => {
    const brandNewGoogleUser: any = {
      id: 'g-new-1',
      created_at: new Date().toISOString(),
      app_metadata: { provider: 'google' },
      identities: [{ provider: 'google' }],
      user_metadata: {},
    };
    const profile = { username: 'rahul_4821' };

    expect(shouldPromptGoogleUsernameClaim(brandNewGoogleUser, profile, '/#/onboarding')).toBe(false);
    expect(shouldPromptGoogleUsernameClaim(brandNewGoogleUser, profile, '/#/reset-password')).toBe(false);
    expect(shouldPromptGoogleUsernameClaim(brandNewGoogleUser, profile, '/#/dashboard')).toBe(true);
  });

  it('restores pending_deletion accounts via RestoreAccountModal without window.location.reload', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: null });

    render(<RestoreAccountModal />);
    const restoreBtn = screen.getByTestId('restore-account-confirm-btn');
    expect(restoreBtn.getAttribute('type')).toBe('button');
    expect(restoreBtn.className).toContain('min-h-[44px]');

    fireEvent.click(restoreBtn);

    await waitFor(() => {
      expect(mockRpc).toHaveBeenCalledWith('restore_account');
      expect(mockRefreshProfile).toHaveBeenCalledTimes(1);
      expect(mockRefreshUser).toHaveBeenCalledTimes(1);
    });
  });

  it('exposes Continue with Google on email signin-choose and avoids hardcoded Ritu name in OnboardingFlow', async () => {
    mockIsNativePlatform.mockReturnValue(false);
    render(
      <MemoryRouter>
        <AuthPage initialMode="signin" />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Email or Username/i), {
      target: { value: 'student@gmail.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    expect(await screen.findByTestId('choose-login-google')).toBeTruthy();
    cleanup();

    // OnboardingFlow fallback check: empty fullName falls back to @username / Friend, never 'Ritu'
    sessionStorage.setItem(
      'mindflow_onboarding_draft_v3',
      JSON.stringify({ stepId: 'finale', fullName: '', selectedExamId: 'ssc_cgl' })
    );
    render(
      <MemoryRouter>
        <OnboardingFlow />
      </MemoryRouter>
    );
    expect(document.body.textContent).not.toContain('Ritu');
    expect(document.body.textContent).toContain('@aspirant_01');
  });
});
