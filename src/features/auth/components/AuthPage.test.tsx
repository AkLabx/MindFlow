/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AuthPage } from './AuthPage';
import { ResetPasswordPage } from './ResetPasswordPage';
import SettingsPage from './SettingsPage';
import ProfilePage from './ProfilePage';
import { GoogleUsernameClaimDialog } from './GoogleUsernameClaimDialog';
import { EmailOtpInput, sanitizeOtpCode } from './EmailOtpInput';
import { buildAuthRedirectUrl, extractAuthHashParams } from '../utils/authRedirect';
import { formatAuthError, validatePasswordPolicy } from '../utils/authErrorMapper';
import {
  checkUsernameAvailability,
  getOAuthUsernameConfirmedStorageKey,
  isLikelyEmailIdentifier,
  markOAuthUsernameConfirmedLocally,
  maskEmailAddress,
  resolveMembershipTier,
  shouldPromptGoogleUsernameClaim,
  validateUsernameFormat,
} from '../utils/usernameUtils';
import { CURRENT_AGE_ATTESTATION, CURRENT_TERMS_VERSION } from '@/constants/legal';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockSignInWithPassword = vi.fn();
const mockSignInWithOtp = vi.fn();
const mockVerifyOtp = vi.fn();
const mockSignUp = vi.fn();
const mockResend = vi.fn();
const mockResetPasswordForEmail = vi.fn();
const mockUpdateUser = vi.fn();
const mockLinkIdentity = vi.fn();
const mockFunctionsInvoke = vi.fn();
const mockGetSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });
const mockRefreshUser = vi.fn().mockResolvedValue(undefined);
const mockRefreshProfile = vi.fn().mockResolvedValue(undefined);
const mockSignOut = vi.fn().mockResolvedValue(undefined);
const mockRpc = vi.fn();
const mockProfileUpdateEq = vi.fn().mockResolvedValue({ error: null });
const mockProfileMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
const mockShowToast = vi.fn();
let mockAuthState: {
  user: any;
  profile?: any;
  roles?: string[];
  isAdmin?: boolean;
  session: any;
  loading: boolean;
  refreshUser: typeof mockRefreshUser;
  refreshProfile: typeof mockRefreshProfile;
  signOut: typeof mockSignOut;
} = {
  user: null,
  profile: null,
  roles: [],
  isAdmin: false,
  session: null,
  loading: false,
  refreshUser: mockRefreshUser,
  refreshProfile: mockRefreshProfile,
  signOut: mockSignOut,
};

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => false,
  },
}));

vi.mock('@codetrix-studio/capacitor-google-auth', () => ({
  GoogleAuth: {
    initialize: vi.fn(),
    signIn: vi.fn(),
  },
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithPassword: (...args: any[]) => mockSignInWithPassword(...args),
      signInWithOtp: (...args: any[]) => mockSignInWithOtp(...args),
      verifyOtp: (...args: any[]) => mockVerifyOtp(...args),
      signUp: (...args: any[]) => mockSignUp(...args),
      resend: (...args: any[]) => mockResend(...args),
      resetPasswordForEmail: (...args: any[]) => mockResetPasswordForEmail(...args),
      updateUser: (...args: any[]) => mockUpdateUser(...args),
      linkIdentity: (...args: any[]) => mockLinkIdentity(...args),
      getSession: (...args: any[]) => mockGetSession(...args),
      signInWithOAuth: vi.fn(),
      signInWithIdToken: vi.fn(),
    },
    functions: {
      invoke: (...args: any[]) => mockFunctionsInvoke(...args),
    },
    rpc: (...args: any[]) => mockRpc(...args),
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      update: vi.fn(() => ({
        eq: (...args: any[]) => mockProfileUpdateEq(...args),
      })),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: (...args: any[]) => mockProfileMaybeSingle(...args),
    })),
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn().mockResolvedValue({ error: null }),
        getPublicUrl: vi.fn(() => ({ data: { publicUrl: 'https://cdn.example.com/avatar.jpg' } })),
      })),
    },
  },
}));

vi.mock('../hooks/useProfileStats', () => ({
  useProfileStats: () => ({
    stats: {
      averageScore: 84,
      quizzesCompleted: 12,
      correctAnswers: 210,
      totalTimeSpentFormatted: '2h 15m',
      weakTopics: ['Polity'],
    },
    loading: false,
    error: null,
  }),
}));

vi.mock('@/features/quiz/hooks/useQuestionMetadata', () => ({
  useQuestionMetadata: () => ({ metadata: [], loading: false }),
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock('@/stores/useNotificationStore', () => ({
  useNotificationStore: (selector?: any) => {
    const state = { showToast: mockShowToast };
    return typeof selector === 'function' ? selector(state) : state;
  },
}));

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useReducedMotion: () => true,
  motion: {
    div: ({ children, initial, animate, exit, transition, custom, variants, ...rest }: any) => (
      <div {...rest}>{children}</div>
    ),
    svg: ({ children, initial, animate, exit, transition, ...rest }: any) => (
      <svg {...rest}>{children}</svg>
    ),
  },
}));

const renderAuthPage = (initialMode: 'signin' | 'signup' = 'signin') =>
  render(
    <MemoryRouter>
      <AuthPage initialMode={initialMode} />
    </MemoryRouter>
  );

describe('AuthPage linear UX & auth flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mockRpc.mockResolvedValue({
      data: { available: true, normalized: 'valid_user', reason: null, is_current: false },
      error: null,
    });
    mockProfileMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockProfileUpdateEq.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders a single Sign In screen with zero parallel tabs, New to MindFlow? Create Account CTA, and single passive legal footer', () => {
    renderAuthPage('signin');

    expect(screen.getByTestId('auth-view-signin-email')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(/confirm you are 18\+/i)).toBeNull();

    // Unmistakable Create Account switch carries typed email into single-page Create Account
    fireEvent.change(screen.getByLabelText(/Email or Username/i), { target: { value: 'rural.student@example.com' } });
    const createAccountSwitch = screen.getByTestId('switch-to-signup-btn');
    expect(createAccountSwitch.textContent).toContain('New to MindFlow?');
    expect(createAccountSwitch.textContent).toContain('Create Account');

    expect(screen.getAllByText(/By continuing, you agree to our/i)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Terms of Service' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Privacy Policy' })).toBeTruthy();

    fireEvent.click(createAccountSwitch);
    expect(screen.getByTestId('auth-view-signup')).toBeTruthy();
    expect((screen.getByLabelText(/Email Address/i) as HTMLInputElement).value).toBe('rural.student@example.com');

    // Bottom switch returns cleanly to Sign In
    const signInSwitch = screen.getByTestId('switch-to-signin-btn');
    expect(signInSwitch.textContent).toContain('Already have an account?');
    fireEvent.click(signInSwitch);
    expect(screen.getByTestId('auth-view-signin-email')).toBeTruthy();
  });

  it('presents locked Email Address box and vertically stacked Login with Password / Login with Email OTP + Forgot Password? after Continue', async () => {
    mockSignInWithPassword.mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null });
    renderAuthPage('signin');

    fireEvent.change(screen.getByLabelText(/Email or Username/i), { target: { value: 'aspirant@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    // Screen 2: Clean chooser with zero tabs and proper labeled read-only Email box
    expect(await screen.findByTestId('auth-view-signin-choose')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();

    const lockedBox = screen.getByTestId('auth-locked-email-field');
    expect(lockedBox).toBeTruthy();
    const lockedInput = screen.getByLabelText(/Email Address/i) as HTMLInputElement;
    expect(lockedInput.readOnly).toBe(true);
    expect(lockedInput.value).toBe('aspirant@example.com');
    expect(screen.getByTestId('auth-change-email-btn')).toBeTruthy();

    // Stacked method buttons + subtle Forgot Password link
    const pwdChoiceBtn = screen.getByTestId('choose-login-password');
    const otpChoiceBtn = screen.getByTestId('choose-login-otp');
    const forgotBtn = screen.getByTestId('choose-forgot-password');
    expect(pwdChoiceBtn.textContent).toContain('Login with Password');
    expect(otpChoiceBtn.textContent).toContain('Login with Email OTP');
    expect(forgotBtn.textContent).toContain('Forgot Password?');

    // Choose Password -> focused password screen
    fireEvent.click(pwdChoiceBtn);
    expect(screen.getByTestId('auth-view-signin-password')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getAllByText(/By continuing, you agree to our/i)).toHaveLength(1);

    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'StrongPass1!' } });
    const signInSubmitBtn = screen
      .getAllByRole('button', { name: /^Sign In$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    expect(signInSubmitBtn).toBeTruthy();
    fireEvent.click(signInSubmitBtn!);

    await waitFor(() => {
      expect(mockSignInWithPassword).toHaveBeenCalledWith({
        email: 'aspirant@example.com',
        password: 'StrongPass1!',
      });
    });
  });

  it('renders single vertical Create Account with mandatory DPDP consent checkbox and no duplicate footer notice', async () => {
    mockSignUp.mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null });
    renderAuthPage('signup');

    expect(screen.getByTestId('auth-view-signup')).toBeTruthy();
    // Passive footer notice must NOT be repeated on Create Account
    expect(screen.queryByText(/By continuing, you agree to our/i)).toBeNull();
    expect(screen.queryByText(/By accessing MindFlow/i)).toBeNull();

    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(false);

    // Opening Terms modal inside the label must not toggle the checkbox
    fireEvent.click(screen.getByRole('button', { name: 'Terms of Service' }));
    expect(checkbox.checked).toBe(false);
    expect(screen.getByRole('button', { name: 'I Understand' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'I Understand' }));

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Aarav Sharma' } });
    fireEvent.change(screen.getByLabelText(/^Username$/i), { target: { value: 'aarav_sharma' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'newuser@example.com' } });
    fireEvent.change(screen.getByLabelText(/Choose Password/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass1!' } });

    const createAccountSubmitBtn = screen
      .getAllByRole('button', { name: /^Create Account$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    expect(createAccountSubmitBtn).toBeTruthy();

    // Submit blocked when checkbox is unchecked
    fireEvent.click(createAccountSubmitBtn!);
    expect(screen.getByRole('alert').textContent).toContain('Terms of Service & Privacy Policy');
    expect(mockSignUp).not.toHaveBeenCalled();

    // Ticking checkbox clears consent error and allows account creation
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(createAccountSubmitBtn!);

    await waitFor(() => {
      expect(mockSignUp).toHaveBeenCalledWith({
        email: 'newuser@example.com',
        password: 'StrongPass1!',
        options: {
          emailRedirectTo: expect.stringContaining('#/'),
          data: expect.objectContaining({
            full_name: 'Aarav Sharma',
            display_name: 'Aarav Sharma',
            username: 'aarav_sharma',
            terms_accepted_version: CURRENT_TERMS_VERSION,
            age_confirmed: CURRENT_AGE_ATTESTATION,
            terms_accepted_at: expect.any(String),
          }),
        },
      });
    });
    expect(localStorage.getItem('mindflow_is_signup')).toBe('true');

    // Transitions cleanly into automated Verify Your Email step (v1.0.385.1)
    expect(await screen.findByTestId('auth-verify-email-step')).toBeTruthy();
    expect((screen.getByLabelText(/Email Address/i) as HTMLInputElement).value).toBe('newuser@example.com');
    expect(screen.getByRole('button', { name: /I've Verified/i })).toBeTruthy();
  });

  it('auto-detects verification via window focus or manual Continue without tripping rate-limit lockout on Email not confirmed', async () => {
    mockSignUp.mockResolvedValue({ data: { user: { id: 'u-verify-1' }, session: null }, error: null });
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSignInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { message: 'Email not confirmed' },
    });

    renderAuthPage('signup');
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Auto Tester' } });
    fireEvent.change(screen.getByLabelText(/^Username$/i), { target: { value: 'auto_tester' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'auto@example.com' } });
    fireEvent.change(screen.getByLabelText(/Choose Password/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.click(screen.getByRole('checkbox'));
    const submitBtn = screen
      .getAllByRole('button', { name: /^Create Account$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    fireEvent.click(submitBtn!);

    expect(await screen.findByTestId('auth-verify-email-step')).toBeTruthy();

    for (let i = 0; i < 6; i++) {
      fireEvent.click(screen.getByTestId('auth-verify-continue-btn'));
      await waitFor(() => {
        expect(mockSignInWithPassword).toHaveBeenCalledTimes(i + 1);
      });
    }
    expect(localStorage.getItem('mindflow_auth_rate_limit')).toBeNull();

    mockSignInWithPassword.mockResolvedValueOnce({
      data: { session: { access_token: 'verified-tok' } },
      error: null,
    });
    fireEvent(window, new Event('focus'));

    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Email Verified!',
          variant: 'success',
        })
      );
    });
  });

  it('surfaces expired verification redirect errors stored by useAppBootstrap', async () => {
    sessionStorage.setItem('mindflow_auth_redirect_error', 'Email link is invalid or has expired');
    renderAuthPage('signin');
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('expired');
    expect(sessionStorage.getItem('mindflow_auth_redirect_error')).toBeNull();
  });

  it('builds HashRouter & Capacitor-safe auth redirect URLs and parses recovery hash tokens', () => {
    expect(
      buildAuthRedirectUrl('signup', {
        isNative: false,
        origin: 'https://aklabx.github.io',
        pathname: '/MindFlow',
      })
    ).toBe('https://aklabx.github.io/MindFlow/#/');

    expect(
      buildAuthRedirectUrl('recovery', {
        isNative: false,
        origin: 'https://aklabx.github.io',
        pathname: '/MindFlow/',
      })
    ).toBe('https://aklabx.github.io/MindFlow/#/reset-password');

    expect(buildAuthRedirectUrl('signup', { isNative: true })).toBe('mindflow://');
    expect(buildAuthRedirectUrl('recovery', { isNative: true })).toBe('mindflow://reset-password');

    const recoveryParams = extractAuthHashParams(
      '#/reset-password#access_token=tok_123&refresh_token=ref_456&type=recovery'
    );
    expect(recoveryParams.get('access_token')).toBe('tok_123');
    expect(recoveryParams.get('refresh_token')).toBe('ref_456');
    expect(recoveryParams.get('type')).toBe('recovery');

    const signupParams = extractAuthHashParams('#/#access_token=tok_s&refresh_token=ref_s&type=signup');
    expect(signupParams.get('access_token')).toBe('tok_s');
    expect(signupParams.get('type')).toBe('signup');
  });

  it('handles Supabase existing-account obfuscation (identities: []) without false-positive signup success', async () => {
    mockSignUp.mockResolvedValue({
      data: { user: { id: 'existing-u', identities: [] }, session: null },
      error: null,
    });
    mockResetPasswordForEmail.mockResolvedValue({ error: null });

    renderAuthPage('signup');

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Existing User' } });
    fireEvent.change(screen.getByLabelText(/^Username$/i), { target: { value: 'existing_usr' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'existing@example.com' } });
    fireEvent.change(screen.getByLabelText(/Choose Password/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.click(screen.getByRole('checkbox'));

    const submitBtn = screen
      .getAllByRole('button', { name: /^Create Account$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    fireEvent.click(submitBtn!);

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('already exists');
    });
    expect(screen.queryByText(/Account created/i)).toBeNull();
    expect(localStorage.getItem('mindflow_is_signup')).toBeNull();

    expect(screen.getByTestId('existing-account-google-btn')).toBeTruthy();
    expect(screen.getByTestId('existing-account-otp-btn')).toBeTruthy();
    const resetBtn = screen.getByTestId('existing-account-recovery-btn');
    fireEvent.click(resetBtn);

    await waitFor(() => {
      expect(mockResetPasswordForEmail).toHaveBeenCalledWith('existing@example.com', {
        redirectTo: expect.stringContaining('#/reset-password'),
      });
    });
  });

  it('passes emailRedirectTo on resend confirmation for unconfirmed accounts during password sign-in', async () => {
    mockSignInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { message: 'Email not confirmed' },
    });
    mockResend.mockResolvedValue({ error: null });

    renderAuthPage('signin');
    fireEvent.change(screen.getByLabelText(/Email or Username/i), { target: { value: 'pending@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));
    fireEvent.click(await screen.findByTestId('choose-login-password'));

    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'StrongPass1!' } });
    const signInBtn = screen
      .getAllByRole('button', { name: /^Sign In$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    fireEvent.click(signInBtn!);

    const resendBtn = await screen.findByRole('button', { name: /Resend Confirmation Email/i });
    fireEvent.click(resendBtn);

    await waitFor(() => {
      expect(mockResend).toHaveBeenCalledWith({
        type: 'signup',
        email: 'pending@example.com',
        options: {
          emailRedirectTo: expect.stringContaining('#/'),
        },
      });
    });
  });

  it('enforces >= 8 char password rules on ResetPasswordPage and SettingsPage (OAuth password link)', async () => {
    mockAuthState = {
      user: {
        id: 'oauth-u-1',
        email: 'oauth@example.com',
        identities: [{ provider: 'google', id: 'g-1' }],
      },
      profile: { id: 'oauth-u-1', username: 'oauth_user', full_name: 'OAuth User' },
      roles: [],
      isAdmin: false,
      session: { access_token: 'tok-rec' },
      loading: false,
      refreshUser: mockRefreshUser,
      refreshProfile: mockRefreshProfile,
      signOut: mockSignOut,
    };
    mockUpdateUser.mockResolvedValue({ data: { user: mockAuthState.user }, error: null });

    render(
      <MemoryRouter>
        <ResetPasswordPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/^New Password$/i), { target: { value: 'short7!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password$/i), { target: { value: 'short7!' } });
    fireEvent.click(screen.getByRole('button', { name: /Save New Password/i }));

    expect(screen.getByRole('alert').textContent).toContain('at least 8 characters');
    expect(mockUpdateUser).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^New Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.click(screen.getByRole('button', { name: /Save New Password/i }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalledWith({ password: 'StrongPass1!' });
    });

    cleanup();
    mockUpdateUser.mockClear();

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <SettingsPage onBack={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByText('Google Connected')).toBeTruthy();
    expect(screen.getByText(/Set a Password \(Link Email Login\)/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/^New Password$/i), { target: { value: 'tiny6!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password$/i), { target: { value: 'tiny6!' } });
    fireEvent.click(screen.getByRole('button', { name: /Link Password/i }));

    expect(await screen.findByText(/at least 8 characters/i)).toBeTruthy();
    expect(mockUpdateUser).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^New Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.click(screen.getByRole('button', { name: /Link Password/i }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalledWith({ password: 'StrongPass1!' });
      expect(mockRefreshUser).toHaveBeenCalled();
    });
  });

  it('normalizes pasted OTP values preserving leading zeros and enforces 60s resend cooldown in EmailOtpInput', () => {
    expect(sanitizeOtpCode('Code: 042 819-99')).toBe('042819');

    const handleChange = vi.fn();
    const handleSubmit = vi.fn();
    const handleResend = vi.fn();

    render(
      <EmailOtpInput
        value="042819"
        onChange={handleChange}
        onSubmit={handleSubmit}
        onResend={handleResend}
        resendCooldown={60}
      />
    );

    const input = screen.getByTestId('email-otp-input') as HTMLInputElement;
    expect(input.type).toBe('text');
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('autocomplete')).toBe('one-time-code');
    expect(input.maxLength).toBe(6);

    fireEvent.paste(input, {
      clipboardData: { getData: () => 'MindFlow OTP: 007 321' },
    });
    expect(handleChange).toHaveBeenCalledWith('007321');

    const resendBtn = screen.getByTestId('email-otp-resend') as HTMLButtonElement;
    expect(resendBtn.disabled).toBe(true);
    expect(resendBtn.textContent).toContain('(60s)');

    fireEvent.click(screen.getByTestId('email-otp-submit'));
    expect(handleSubmit).toHaveBeenCalledWith('042819');
  });

  it('verifies 6-digit signup OTP via verifyOtp(type: signup) inside verify-email step and handles expired codes', async () => {
    mockSignUp.mockResolvedValue({ data: { user: { id: 'u-otp-signup' }, session: null }, error: null });
    mockVerifyOtp.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: 'Token has expired or is invalid' },
    });
    mockVerifyOtp.mockResolvedValueOnce({
      data: { user: { id: 'u-otp-signup' }, session: { access_token: 'signup-otp-tok' } },
      error: null,
    });

    renderAuthPage('signup');
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'OTP Aspirant' } });
    fireEvent.change(screen.getByLabelText(/^Username$/i), { target: { value: 'otp_aspirant' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'otpnew@example.com' } });
    fireEvent.change(screen.getByLabelText(/Choose Password/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.click(screen.getByRole('checkbox'));
    const submitBtn = screen
      .getAllByRole('button', { name: /^Create Account$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    fireEvent.click(submitBtn!);

    expect(await screen.findByTestId('auth-verify-email-step')).toBeTruthy();
    expect((screen.getByTestId('signup-otp-resend') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByTestId('signup-otp-input'), { target: { value: '000111' } });
    fireEvent.click(screen.getByTestId('signup-otp-submit'));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Invalid or expired verification code');

    fireEvent.change(screen.getByTestId('signup-otp-input'), { target: { value: '042819' } });
    fireEvent.click(screen.getByTestId('signup-otp-submit'));

    await waitFor(() => {
      expect(mockVerifyOtp).toHaveBeenLastCalledWith({
        email: 'otpnew@example.com',
        token: '042819',
        type: 'signup',
      });
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Email Verified!', variant: 'success' })
    );
  });

  it('dispatches Login with Email OTP directly from stacked chooser (shouldCreateUser: false), enforces DPDP Create Account redirect, and verifies 6-digit OTP', async () => {
    mockSignInWithOtp.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: 'Signups not allowed for otp' },
    });

    renderAuthPage('signin');
    fireEvent.change(screen.getByLabelText(/Email or Username/i), { target: { value: 'unregistered@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    expect(await screen.findByTestId('auth-view-signin-choose')).toBeTruthy();
    fireEvent.click(screen.getByTestId('choose-login-otp'));

    await waitFor(() => {
      expect(mockSignInWithOtp).toHaveBeenCalledWith({
        email: 'unregistered@example.com',
        options: {
          shouldCreateUser: false,
          emailRedirectTo: expect.stringContaining('#/'),
        },
      });
    });

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('No MindFlow account found');

    // Clicking "Create Account Instead" opens single vertical Create Account with DPDP consent checkbox & email pre-filled
    fireEvent.click(screen.getByTestId('choose-create-account-instead-btn'));
    expect(screen.getByTestId('auth-view-signup')).toBeTruthy();
    expect(screen.getByRole('checkbox')).toBeTruthy();
    expect((screen.getByLabelText(/Email Address/i) as HTMLInputElement).value).toBe('unregistered@example.com');

    // Return to Sign In -> Continue -> Login with Email OTP for a registered user
    fireEvent.click(screen.getByTestId('switch-to-signin-btn'));
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    mockSignInWithOtp.mockResolvedValueOnce({ data: { user: null, session: null }, error: null });
    mockVerifyOtp.mockResolvedValueOnce({
      data: { user: { id: 'u-reg' }, session: { access_token: 'email-otp-tok' } },
      error: null,
    });

    fireEvent.click(await screen.findByTestId('choose-login-otp'));
    expect(await screen.findByTestId('auth-view-signin-otp')).toBeTruthy();
    expect(screen.getByTestId('signin-otp-input')).toBeTruthy();
    expect((screen.getByTestId('signin-otp-resend') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByTestId('signin-otp-input'), { target: { value: '654321' } });
    fireEvent.click(screen.getByTestId('signin-otp-submit'));

    await waitFor(() => {
      expect(mockVerifyOtp).toHaveBeenCalledWith({
        email: 'unregistered@example.com',
        token: '654321',
        type: 'email',
      });
    });
  });

  it('launches dedicated Recovery screen from Forgot Password? link on chooser, verifies 6-digit recovery OTP, and navigates to /reset-password', async () => {
    mockResetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    mockVerifyOtp.mockResolvedValue({
      data: { user: { id: 'u-rec' }, session: { access_token: 'rec-otp-tok' } },
      error: null,
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<AuthPage initialMode="signin" />} />
          <Route path="/reset-password" element={<div data-testid="reset-password-route">Reset Password Screen</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Email or Username/i), { target: { value: 'recover@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    fireEvent.click(await screen.findByTestId('choose-forgot-password'));

    expect(await screen.findByTestId('recovery-otp-card')).toBeTruthy();
    expect(mockResetPasswordForEmail).toHaveBeenCalledWith('recover@example.com', {
      redirectTo: expect.stringContaining('#/reset-password'),
    });

    fireEvent.change(screen.getByTestId('recovery-otp-input'), { target: { value: '112233' } });
    fireEvent.click(screen.getByTestId('recovery-otp-submit'));

    await waitFor(() => {
      expect(mockVerifyOtp).toHaveBeenCalledWith({
        email: 'recover@example.com',
        token: '112233',
        type: 'recovery',
      });
    });

    expect(await screen.findByTestId('reset-password-route')).toBeTruthy();
  });

  it('maps signal timed out / 504 request_timeout errors cleanly and exposes Try Again + Google fallback on signup', async () => {
    const nativeTimeout = formatAuthError(new DOMException('signal timed out', 'TimeoutError'), 'signup');
    expect(nativeTimeout.kind).toBe('timeout');
    expect(nativeTimeout.canRetry).toBe(true);
    expect(nativeTimeout.suggestGoogleFallback).toBe(true);
    expect(nativeTimeout.message.toLowerCase()).not.toContain('signal timed out');

    const gateway504 = formatAuthError(
      { status: 504, code: 'request_timeout', message: 'context deadline exceeded' },
      'signup'
    );
    expect(gateway504.kind).toBe('timeout');
    expect(gateway504.suggestGoogleFallback).toBe(true);

    expect(formatAuthError(new TypeError('Failed to fetch'), 'signup').kind).toBe('network');
    expect(formatAuthError({ status: 429, message: 'Email rate limit exceeded' }, 'signup').kind).toBe('rate_limit');
    expect(formatAuthError({ message: 'Error sending confirmation email' }, 'signup').kind).toBe('smtp_error');
    expect(
      formatAuthError(
        { message: 'Password should contain at least one character of each: abc...' },
        'signup'
      ).kind
    ).toBe('weak_password');

    mockSignUp.mockRejectedValueOnce(new DOMException('signal timed out', 'TimeoutError'));
    mockSignUp.mockResolvedValueOnce({ data: { user: { id: 'u-retry-ok' }, session: null }, error: null });

    renderAuthPage('signup');
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Timeout Tester' } });
    fireEvent.change(screen.getByLabelText(/^Username$/i), { target: { value: 'timeout_usr' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'timeoutuser@example.com' } });
    fireEvent.change(screen.getByLabelText(/Choose Password/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.click(screen.getByRole('checkbox'));

    const submitBtn = screen
      .getAllByRole('button', { name: /^Create Account$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    fireEvent.click(submitBtn!);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('verification email service took too long');
    expect(alert.textContent).not.toContain('signal timed out');
    expect(localStorage.getItem('mindflow_is_signup')).toBeNull();

    expect(screen.getByTestId('signup-timeout-recovery')).toBeTruthy();
    expect(screen.getByTestId('signup-google-fallback-btn')).toBeTruthy();

    fireEvent.click(screen.getByTestId('signup-retry-btn'));

    expect(await screen.findByTestId('auth-verify-email-step')).toBeTruthy();
    expect(mockSignUp).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem('mindflow_is_signup')).toBe('true');
  });

  it('prevents duplicate concurrent signUp calls via in-flight mutex and enforces Supabase password complexity upfront', async () => {
    expect(validatePasswordPolicy('short7!').valid).toBe(false);
    expect(validatePasswordPolicy('alllowercase12').valid).toBe(false);
    expect(validatePasswordPolicy('StrongPass1!').valid).toBe(true);

    let resolveSignUp: ((val: any) => void) | null = null;
    mockSignUp.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSignUp = resolve;
        })
    );

    renderAuthPage('signup');
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Mutex User' } });
    fireEvent.change(screen.getByLabelText(/^Username$/i), { target: { value: 'mutex_user' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'mutex@example.com' } });
    fireEvent.change(screen.getByLabelText(/Choose Password/i), { target: { value: 'lowercase123' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'lowercase123' } });
    fireEvent.click(screen.getByRole('checkbox'));

    const form = screen.getByLabelText(/Full Name/i).closest('form')!;
    fireEvent.submit(form);

    expect(screen.getByRole('alert').textContent).toContain('uppercase letter');
    expect(screen.getByRole('alert').textContent).toContain('special character');
    expect(mockSignUp).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Choose Password/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass1!' } });

    fireEvent.submit(form);
    fireEvent.submit(form);

    await waitFor(() => {
      expect(mockSignUp).toHaveBeenCalledTimes(1);
    });

    resolveSignUp!({ data: { user: { id: 'u-mutex-ok' }, session: null }, error: null });
    expect(await screen.findByTestId('auth-verify-email-step')).toBeTruthy();
  });

  it('follows deterministic hierarchical back across Sign-In screens without losing the entered email', async () => {
    renderAuthPage('signin');
    fireEvent.change(screen.getByLabelText(/Email or Username/i), { target: { value: 'backflow@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    expect(await screen.findByTestId('auth-view-signin-choose')).toBeTruthy();
    fireEvent.click(screen.getByTestId('choose-login-password'));
    expect(screen.getByTestId('auth-view-signin-password')).toBeTruthy();

    // Back from Password returns to Chooser (preserving email)
    fireEvent.click(screen.getByTestId('auth-mobile-back-btn'));
    expect(screen.getByTestId('auth-view-signin-choose')).toBeTruthy();
    expect((screen.getByLabelText(/Email Address/i) as HTMLInputElement).value).toBe('backflow@example.com');

    // Back from Chooser returns to Email input (preserving email for typo edits)
    fireEvent.click(screen.getByTestId('auth-mobile-back-btn'));
    expect(screen.getByTestId('auth-view-signin-email')).toBeTruthy();
    expect((screen.getByLabelText(/Email or Username/i) as HTMLInputElement).value).toBe('backflow@example.com');
  });

  it('validates usernames, masks emails, and maps membership tiers (including spark -> PLUS)', () => {
    expect(validateUsernameFormat('aalok_k.01').valid).toBe(true);
    expect(validateUsernameFormat('ab').reason).toBe('too_short');
    expect(validateUsernameFormat('a'.repeat(25)).reason).toBe('too_long');
    expect(validateUsernameFormat('user@mail').reason).toBe('has_at');
    expect(validateUsernameFormat('admin').reason).toBe('reserved');
    expect(validateUsernameFormat('foo..bar').reason).toBe('consecutive_dots');
    expect(validateUsernameFormat('.leading').reason).toBe('edge_dot');
    expect(isLikelyEmailIdentifier('user@gmail.com')).toBe(true);
    expect(isLikelyEmailIdentifier('@aalok_k')).toBe(false);

    expect(maskEmailAddress('aalok@gmail.com')).toBe('a***k@gmail.com');
    expect(maskEmailAddress('ab@gmail.com')).toBe('a***@gmail.com');

    expect(resolveMembershipTier('pro')).toBe('PRO');
    expect(resolveMembershipTier('PLUS')).toBe('PLUS');
    expect(resolveMembershipTier('spark')).toBe('PLUS');
    expect(resolveMembershipTier('free')).toBe('FREE');
    expect(resolveMembershipTier(null)).toBe('FREE');
  });

  it('resolves @username sign-in for Google-created accounts (has_password=false), masks email everywhere in UI, and dispatches Email OTP', async () => {
    mockRpc.mockResolvedValueOnce({
      data: {
        found: true,
        identifier_type: 'username',
        username: 'aalok_dev',
        masked_email: 'a***k@gmail.com',
        resolved_email: 'aalok.secret@gmail.com',
        has_password: false,
        has_google: true,
      },
      error: null,
    });
    mockSignInWithOtp.mockResolvedValueOnce({ data: { user: null, session: null }, error: null });

    renderAuthPage('signin');
    fireEvent.change(screen.getByLabelText(/Email or Username/i), { target: { value: '@aalok_dev' } });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    expect(await screen.findByTestId('auth-view-signin-choose')).toBeTruthy();
    expect(mockRpc).toHaveBeenCalledWith('resolve_login_identifier', { p_identifier: '@aalok_dev' });

    // Masked email & @username shown; raw email NEVER rendered anywhere in DOM
    expect((screen.getByLabelText(/^Username$/i) as HTMLInputElement).value).toBe('@aalok_dev');
    expect(screen.getByTestId('auth-masked-email-hint').textContent).toContain('a***k@gmail.com');
    expect(screen.getByTestId('google-no-password-notice')).toBeTruthy();
    expect(screen.getByTestId('choose-login-google')).toBeTruthy();
    expect(document.body.textContent).not.toContain('aalok.secret@gmail.com');

    // Clicking Login with Email OTP sends OTP to internal resolved email while UI stays masked
    fireEvent.click(screen.getByTestId('choose-login-otp'));
    expect(await screen.findByTestId('auth-view-signin-otp')).toBeTruthy();
    expect(mockSignInWithOtp).toHaveBeenCalledWith({
      email: 'aalok.secret@gmail.com',
      options: {
        shouldCreateUser: false,
        emailRedirectTo: expect.stringContaining('#/'),
      },
    });
    expect(document.body.textContent).toContain('a***k@gmail.com');
    expect(document.body.textContent).toContain('@aalok_dev');
    expect(document.body.textContent).not.toContain('aalok.secret@gmail.com');
  });

  it('blocks Create Account when check_username_available reports taken username', async () => {
    mockRpc.mockResolvedValue({
      data: { available: false, normalized: 'taken_user', reason: 'taken', is_current: false },
      error: null,
    });

    renderAuthPage('signup');
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Taken Test' } });
    fireEvent.change(screen.getByLabelText(/^Username$/i), { target: { value: 'taken_user' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'taken@example.com' } });
    fireEvent.change(screen.getByLabelText(/Choose Password/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.click(screen.getByRole('checkbox'));

    const submitBtn = screen
      .getAllByRole('button', { name: /^Create Account$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    fireEvent.click(submitBtn!);

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('already taken');
    expect(mockSignUp).not.toHaveBeenCalled();
  });

  it('renders strictly read-only Native Android Style A ProfilePage with all 6 fields, tier rings, Saved Quizzes, and zero inline file inputs', () => {
    mockAuthState = {
      user: {
        id: 'u-style-a',
        email: 'aspirant@mindflow.in',
        user_metadata: {},
      },
      profile: {
        id: 'u-style-a',
        full_name: 'Riya Verma',
        username: 'riya_bpsc',
        student_id: 'MIND-100088',
        email: 'aspirant@mindflow.in',
        phone: null,
        subscription_status: 'spark',
      },
      roles: ['admin'],
      isAdmin: true,
      session: { access_token: 'tok' },
      loading: false,
      refreshUser: mockRefreshUser,
      refreshProfile: mockRefreshProfile,
      signOut: mockSignOut,
    };

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { container } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/profile']}>
          <ProfilePage onNavigateToSettings={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Strictly read-only: zero file upload inputs on /profile
    expect(container.querySelector('input[type="file"]')).toBeNull();

    // All 6 compact card fields + spark -> PLUS tier ring
    expect(screen.getByTestId('profile-full-name').textContent).toContain('Riya Verma');
    expect(screen.getByTestId('profile-username').textContent).toBe('@riya_bpsc');
    expect(screen.getByTestId('profile-student-id').textContent).toBe('MIND-100088');
    // Email is privacy-masked by default (v1.0.386.9.7.8.1) and reveals on Eye toggle click
    expect(screen.getByTestId('profile-email').textContent).toBe('a***t@mindflow.in');
    fireEvent.click(screen.getByTestId('profile-email-reveal-toggle'));
    expect(screen.getByTestId('profile-email').textContent).toBe('aspirant@mindflow.in');
    expect(screen.getByTestId('profile-phone').textContent).toBe('Not added');
    expect(screen.getByTestId('profile-membership-badge').textContent).toContain('PLUS');
    expect(screen.getByTestId('profile-avatar-ring').getAttribute('data-membership-tier')).toBe('PLUS');

    // Style A 1-row 4-Stat Strip & renamed "Saved Quizzes" + Admin link preserved
    expect(screen.getByTestId('profile-stats-strip').textContent).toContain('84%');
    expect(screen.getByTestId('profile-saved-quizzes-row').textContent).toContain('Saved Quizzes');
    expect(screen.queryByText('Created Quizzes')).toBeNull();
    expect(screen.getByTestId('profile-admin-command-row')).toBeTruthy();
  });

  it('enforces validatePasswordPolicy, syncs async profileData, handles failed saves without stuck spinner, and calls refreshProfile on SettingsPage', async () => {
    mockAuthState = {
      user: {
        id: 'u-settings-1',
        email: 'edit@example.com',
        identities: [{ provider: 'google', id: 'g-1' }],
      },
      profile: { id: 'u-settings-1', username: 'old_handle', full_name: 'Initial Name', phone: '' },
      roles: [],
      isAdmin: false,
      session: { access_token: 'tok' },
      loading: false,
      refreshUser: mockRefreshUser,
      refreshProfile: mockRefreshProfile,
      signOut: mockSignOut,
    };
    mockProfileMaybeSingle.mockResolvedValue({
      data: {
        id: 'u-settings-1',
        username: 'old_handle',
        full_name: 'Synced Async Name',
        phone: '+91 9876543210',
        bio: 'BPSC Aspirant',
      },
      error: null,
    });
    mockRpc.mockResolvedValue({
      data: { available: true, normalized: 'fresh_handle', reason: null, is_current: false },
      error: null,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/settings']}>
          <SettingsPage onBack={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Async profileData syncs into EditableField when not editing
    await waitFor(() => {
      expect((screen.getByLabelText(/^Full Name$/i) as HTMLInputElement).value).toBe('Synced Async Name');
    });

    // No free-text Target Exam input (single owner is ProfilePage ManageTargetExamsModal)
    expect(screen.getByRole('button', { name: /Manage on Profile/i })).toBeTruthy();

    // Password policy enforces complexity (rejects lowercase-only >=8 chars)
    fireEvent.change(screen.getByLabelText(/^New Password$/i), { target: { value: 'lowercase123' } });
    fireEvent.change(screen.getByLabelText(/^Confirm New Password$/i), { target: { value: 'lowercase123' } });
    fireEvent.click(screen.getByRole('button', { name: /Link Password/i }));
    expect((await screen.findByRole('alert')).textContent).toContain('uppercase letter');
    expect(mockUpdateUser).not.toHaveBeenCalled();

    // Failed save (23505) on username recovers cleanly (no stuck spinner), then valid save calls refreshProfile
    mockProfileUpdateEq.mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate' } });
    fireEvent.click(screen.getByTestId('settings-username-edit'));
    fireEvent.change(screen.getByTestId('settings-username-input'), { target: { value: 'fresh_handle' } });
    fireEvent.click(screen.getByTestId('settings-username-save'));
    expect((await screen.findByRole('alert')).textContent).toContain('already taken');

    // Retry succeeds and calls refreshProfile
    mockProfileUpdateEq.mockResolvedValueOnce({ error: null });
    fireEvent.change(screen.getByTestId('settings-username-input'), { target: { value: 'fresh_handle2' } });
    fireEvent.click(screen.getByTestId('settings-username-save'));
    await waitFor(() => {
      expect(mockRefreshProfile).toHaveBeenCalled();
    });
  });

  it('retries checkUsernameAvailability once on transient 503/network drops and never retries 403 or taken responses', async () => {
    mockRpc
      .mockResolvedValueOnce({ data: null, error: { status: 503, message: 'Service Unavailable' } })
      .mockResolvedValueOnce({
        data: { available: true, normalized: 'retry_handle', reason: null, is_current: false },
        error: null,
      });

    const recovered = await checkUsernameAvailability('retry_handle', { retryDelayMs: 0 });
    expect(mockRpc).toHaveBeenCalledTimes(2);
    expect(recovered.status).toBe('available');
    expect(recovered.available).toBe(true);
    expect(recovered.retried).toBe(true);

    mockRpc.mockClear();
    mockRpc.mockResolvedValueOnce({ data: null, error: { status: 403, message: 'Forbidden' } });
    const forbidden = await checkUsernameAvailability('blocked_rpc', { retryDelayMs: 0 });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(forbidden.status).toBe('error');
    expect(forbidden.retried).toBe(false);

    mockRpc.mockClear();
    mockRpc.mockResolvedValueOnce({
      data: { available: false, normalized: 'taken_user', reason: 'taken', is_current: false },
      error: null,
    });
    const taken = await checkUsernameAvailability('taken_user', { retryDelayMs: 0 });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(taken.status).toBe('taken');
  });

  it('gates Google OAuth username claim strictly to newly created Google accounts outside recovery', () => {
    const recentGoogleUser: any = {
      id: 'g-new-1',
      created_at: '2026-11-29T00:10:00Z',
      app_metadata: { provider: 'google' },
      user_metadata: {},
      identities: [{ provider: 'google' }],
    };
    const legacyGoogleUser: any = {
      ...recentGoogleUser,
      id: 'g-legacy-1',
      created_at: '2026-01-15T10:00:00Z',
    };
    const emailUser: any = {
      id: 'e-new-1',
      created_at: '2026-11-29T00:10:00Z',
      app_metadata: { provider: 'email' },
      user_metadata: { username: 'email_user', username_confirmed: true },
      identities: [{ provider: 'email' }],
    };

    expect(shouldPromptGoogleUsernameClaim(recentGoogleUser, { username: 'aarav_12' }, '#/dashboard')).toBe(true);
    expect(shouldPromptGoogleUsernameClaim(recentGoogleUser, { username: 'aarav_12' }, '#/reset-password')).toBe(false);
    expect(shouldPromptGoogleUsernameClaim(legacyGoogleUser, { username: 'legacy_9' }, '#/dashboard')).toBe(false);
    expect(shouldPromptGoogleUsernameClaim(emailUser, { username: 'email_user' }, '#/dashboard')).toBe(false);

    markOAuthUsernameConfirmedLocally('g-new-1');
    expect(shouldPromptGoogleUsernameClaim(recentGoogleUser, { username: 'aarav_12' }, '#/dashboard')).toBe(false);
  });

  it('renders GoogleUsernameClaimDialog in NativeDialog, recovers from 23505 collisions, claims handle, and persists confirmation', async () => {
    const originalShowModal = HTMLDialogElement.prototype.showModal;
    const originalClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });

    try {
      const onConfirmed = vi.fn();
      mockUpdateUser.mockResolvedValue({ data: { user: { id: 'g-new-2' } }, error: null });
      mockRpc.mockResolvedValue({
        data: { available: true, normalized: 'custom_topper', reason: null, is_current: false },
        error: null,
      });

      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      render(
        <QueryClientProvider client={qc}>
          <GoogleUsernameClaimDialog
            isOpen={true}
            user={
              {
                id: 'g-new-2',
                created_at: '2026-11-29T00:10:00Z',
                app_metadata: { provider: 'google' },
                user_metadata: {},
              } as any
            }
            profile={{ id: 'g-new-2', username: 'suggested_12' }}
            onConfirmed={onConfirmed}
            refreshUser={mockRefreshUser}
            refreshProfile={mockRefreshProfile}
          />
        </QueryClientProvider>
      );

      expect(screen.getByRole('heading', { level: 1, name: /Choose Your @username/i })).toBeTruthy();
      const input = screen.getByTestId('google-claim-username-input') as HTMLInputElement;
      expect(input.value).toBe('suggested_12');

      mockProfileUpdateEq.mockResolvedValueOnce({ error: { code: '23505', message: 'duplicate' } });
      fireEvent.change(input, { target: { value: 'custom_topper' } });
      fireEvent.click(screen.getByTestId('google-claim-submit-btn'));

      await waitFor(() => {
        expect(screen.getByTestId('google-claim-username-status').textContent).toContain('already taken');
      });
      expect((screen.getByTestId('google-claim-submit-btn') as HTMLButtonElement).disabled).toBe(true);
      expect(onConfirmed).not.toHaveBeenCalled();

      mockProfileUpdateEq.mockResolvedValueOnce({ error: null });
      fireEvent.change(input, { target: { value: 'custom_topper_2' } });
      fireEvent.click(screen.getByTestId('google-claim-submit-btn'));

      await waitFor(() => {
        expect(mockUpdateUser).toHaveBeenCalledWith({
          data: {
            username: 'custom_topper_2',
            username_confirmed: true,
          },
        });
      });
      expect(localStorage.getItem(getOAuthUsernameConfirmedStorageKey('g-new-2'))).toBe('true');
      expect(mockRefreshProfile).toHaveBeenCalled();
      expect(onConfirmed).toHaveBeenCalledTimes(1);
    } finally {
      HTMLDialogElement.prototype.showModal = originalShowModal;
      HTMLDialogElement.prototype.close = originalClose;
    }
  });

  it('separates >=44px Terms/Privacy buttons outside DPDP consent label and includes username_confirmed on Email Sign Up', async () => {
    mockSignUp.mockResolvedValue({ data: { user: { id: 'u-legal-1' } }, error: null });
    renderAuthPage('signup');

    const consentTarget = screen.getByTestId('terms-consent-target');
    const termsBtn = screen.getByTestId('signup-terms-link');
    const privacyBtn = screen.getByTestId('signup-privacy-link');
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;

    expect(consentTarget.className).toContain('min-h-[44px]');
    expect(termsBtn.className).toContain('min-h-[44px]');
    expect(privacyBtn.className).toContain('min-h-[44px]');
    expect(consentTarget.contains(termsBtn)).toBe(false);
    expect(consentTarget.contains(privacyBtn)).toBe(false);

    fireEvent.click(termsBtn);
    expect(checkbox.checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'I Understand' }));

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Priya Singh' } });
    fireEvent.change(screen.getByLabelText(/^Username$/i), { target: { value: 'priya_upsc' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'priya@example.com' } });
    fireEvent.change(screen.getByLabelText(/Choose Password/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.click(checkbox);

    const submitBtn = screen
      .getAllByRole('button', { name: /^Create Account$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    fireEvent.click(submitBtn!);

    await waitFor(() => {
      expect(mockSignUp).toHaveBeenCalledWith(
        expect.objectContaining({
          options: expect.objectContaining({
            data: expect.objectContaining({
              username: 'priya_upsc',
              username_confirmed: true,
            }),
          }),
        })
      );
    });
  });

  it('supports Username + Password signup via register-username-account Edge Function and auto-signs in', async () => {
    mockFunctionsInvoke.mockResolvedValueOnce({
      data: {
        ok: true,
        user_id: 'u-uname-only-1',
        username: 'rohan_bpsc',
        auth_email: 'u-uname-only-1@noemail.mindflow.internal',
      },
      error: null,
    });
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: { id: 'u-uname-only-1' }, session: { access_token: 'tok-1' } },
      error: null,
    });

    renderAuthPage('signup');

    fireEvent.click(screen.getByTestId('signup-skip-email-toggle'));
    expect(screen.queryByLabelText(/Email Address/i)).toBeNull();

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Rohan Kumar' } });
    fireEvent.change(screen.getByLabelText(/^Username$/i), { target: { value: 'rohan_bpsc' } });
    fireEvent.change(screen.getByLabelText(/Choose Password/i), { target: { value: 'StrongPass1!' } });
    fireEvent.change(screen.getByLabelText(/^Confirm Password$/i), { target: { value: 'StrongPass1!' } });
    fireEvent.click(screen.getByRole('checkbox'));

    const submitBtn = screen
      .getAllByRole('button', { name: /^Create Account$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    fireEvent.click(submitBtn!);

    await waitFor(() => {
      expect(mockFunctionsInvoke).toHaveBeenCalledWith(
        'register-username-account',
        expect.objectContaining({
          body: expect.objectContaining({
            full_name: 'Rohan Kumar',
            username: 'rohan_bpsc',
            password: 'StrongPass1!',
          }),
        })
      );
    });

    await waitFor(() => {
      expect(mockSignInWithPassword).toHaveBeenCalledWith({
        email: 'u-uname-only-1@noemail.mindflow.internal',
        password: 'StrongPass1!',
      });
    });
  });

  it('surfaces Continue with Google and Login with Email OTP fallbacks after failed Password Sign-In', async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { message: 'Invalid login credentials' },
    });

    renderAuthPage('signin');
    fireEvent.change(screen.getByLabelText(/Email or Username/i), {
      target: { value: 'googleuser@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Continue$/i }));

    fireEvent.click(await screen.findByTestId('choose-login-password'));
    fireEvent.change(screen.getByLabelText(/^Password$/i), { target: { value: 'WrongPass1!' } });
    fireEvent.click(screen.getByRole('button', { name: /^Sign In$/i }));

    expect(await screen.findByTestId('signin-password-fallback-actions')).toBeTruthy();
    expect(screen.getByTestId('signin-password-google-fallback')).toBeTruthy();
    expect(screen.getByTestId('signin-password-otp-fallback')).toBeTruthy();
  });

  it('ProfilePage Copy @username button copies handle to clipboard and shows toast', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    mockAuthState = {
      ...mockAuthState,
      user: {
        id: 'u-copy-1',
        email: 'copy@example.com',
        user_metadata: { full_name: 'Ananya Roy', username: 'ananya_topper' },
        identities: [{ provider: 'email' }],
      },
      profile: {
        id: 'u-copy-1',
        full_name: 'Ananya Roy',
        username: 'ananya_topper',
        email: 'copy@example.com',
        student_id: 'MIND-100042',
      },
    };

    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/profile']}>
          <ProfilePage onNavigateToSettings={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    const copyBtn = await screen.findByTestId('copy-username-btn');
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith('@ananya_topper');
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'success',
        title: 'Username Copied',
      })
    );
  });

  it('SettingsPage exposes inline Retry on username availability failure and 1-tap Link Google Account + dual badges', async () => {
    mockRpc.mockRejectedValueOnce(new Error('Network down'));
    mockRpc.mockRejectedValueOnce(new Error('Network down'));
    mockRpc.mockResolvedValueOnce({ data: { available: true }, error: null });
    mockLinkIdentity.mockResolvedValueOnce({ data: { url: 'https://accounts.google.com' }, error: null });

    mockAuthState = {
      ...mockAuthState,
      user: {
        id: 'u-set-1',
        email: 'verified@example.com',
        user_metadata: { full_name: 'Vikram Das', username: 'vikram_old' },
        identities: [{ provider: 'email' }],
      },
      profile: {
        id: 'u-set-1',
        full_name: 'Vikram Das',
        username: 'vikram_old',
        email: 'verified@example.com',
      },
    };

    const queryClient = new QueryClient();
    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/settings']}>
          <SettingsPage onBack={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // 1. Trigger inline username Retry button
    fireEvent.click(await screen.findByTestId('settings-username-edit'));
    const usernameInput = await screen.findByTestId('settings-username-input');
    fireEvent.change(usernameInput, { target: { value: 'vikram_new' } });

    const retryBtn = await screen.findByTestId('settings-username-retry', {}, { timeout: 2500 });
    expect(retryBtn).toBeTruthy();
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText(/is available/i)).toBeTruthy();
    });

    // 2. Verify 1-tap Link Google Account button calls supabase.auth.linkIdentity
    const linkGoogleBtn = screen.getByTestId('settings-link-google-btn');
    fireEvent.click(linkGoogleBtn);
    await waitFor(() => {
      expect(mockLinkIdentity).toHaveBeenCalledWith({
        provider: 'google',
        options: expect.objectContaining({
          redirectTo: expect.stringContaining('#/'),
        }),
      });
    });

    // 3. When both Google & Password identities exist, both badges render and Link button hides
    mockAuthState = {
      ...mockAuthState,
      user: {
        ...mockAuthState.user,
        identities: [{ provider: 'email' }, { provider: 'google' }],
      },
    };
    rerender(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/settings']}>
          <SettingsPage onBack={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByTestId('settings-badge-google-connected')).toBeTruthy();
    expect(screen.getByTestId('settings-badge-password-enabled')).toBeTruthy();
    expect(screen.queryByTestId('settings-link-google-btn')).toBeNull();
  });
});
