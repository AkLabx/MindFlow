import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  isSyntheticPlaceholderEmail,
  getVisibleAccountEmail,
  hasVerifiedRealEmail,
  maskEmailAddress,
} from '../../utils/usernameUtils';
import {
  getIdentityVerificationAdapter,
  listIdentityVerificationAdapters,
} from '../identityVerificationService';

const mockUpdateUser = vi.fn();
const mockVerifyOtp = vi.fn();
let mockIsNativePlatform = false;

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockIsNativePlatform,
  },
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      updateUser: (...args: any[]) => mockUpdateUser(...args),
      verifyOtp: (...args: any[]) => mockVerifyOtp(...args),
    },
  },
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-1',
      email: '1234-uuid@noemail.mindflow.internal',
      user_metadata: { full_name: 'Riya Verma', username: 'riya_v', email_verified_real: false },
    },
    profile: {
      id: 'user-1',
      full_name: 'Riya Verma',
      username: 'riya_v',
      email: '1234-uuid@noemail.mindflow.internal',
    },
    signOut: vi.fn(),
  }),
}));

vi.mock('@/features/quiz/context/QuizContext', () => ({
  useQuizContext: () => ({ isReviewMode: false }),
}));

vi.mock('@/stores/useSettingsStore', () => ({
  useSettingsStore: () => ({ isDarkMode: false, toggleDarkMode: vi.fn() }),
}));

vi.mock('@/stores/useLayoutStore', () => ({
  useLayoutStore: () => ({ hideGlobalFooter: false, hideGlobalHeader: false }),
}));

vi.mock('@/features/community', () => ({
  useSocialStore: () => ({ isSocialMode: false, toggleSocialMode: vi.fn() }),
}));

vi.mock('@/features/notifications/components/NotificationBell', () => ({
  NotificationBell: () => <div data-testid="mock-notification-bell" />,
}));

vi.mock('@/components/debug/HydrationDebugger', () => ({
  HydrationDebugger: () => null,
}));

vi.mock('@/components/ui/NativeDialog', () => ({
  NativeDialog: ({ isOpen, children }: any) => (isOpen ? <div data-testid="mock-dialog">{children}</div> : null),
}));

import { SidePanel } from '@/layouts/SidePanel';
import { MainLayout } from '@/layouts/MainLayout';

describe('v1.0.385.8.1 Modular Auth, Progressive Verification, SidePanel & Native Header', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsNativePlatform = false;
  });

  afterEach(() => {
    cleanup();
  });

  describe('Synthetic Placeholder Email Privacy Guards', () => {
    it('detects synthetic @noemail.mindflow.internal emails and hides them from UI helpers', () => {
      const synthetic = '9f1c2e3a-4b5d-6789-abcd-ef0123456789@noemail.mindflow.internal';
      expect(isSyntheticPlaceholderEmail(synthetic)).toBe(true);
      expect(isSyntheticPlaceholderEmail('student@gmail.com')).toBe(false);
      expect(maskEmailAddress(synthetic)).toBe('');
      expect(maskEmailAddress('aalok@gmail.com')).toBe('a***k@gmail.com');

      expect(getVisibleAccountEmail({ email: synthetic }, { email: synthetic })).toBeNull();
      expect(
        getVisibleAccountEmail({ email: 'student@gmail.com' }, { email: synthetic })
      ).toBe('student@gmail.com');

      expect(
        hasVerifiedRealEmail({ email: synthetic, user_metadata: { email_verified_real: false } } as any)
      ).toBe(false);
      expect(
        hasVerifiedRealEmail({ email: 'student@gmail.com', user_metadata: { email_verified_real: true } } as any)
      ).toBe(true);
    });
  });

  describe('Modular identityVerificationService', () => {
    it('exposes live email_otp and extensible phone_otp adapters', () => {
      const adapters = listIdentityVerificationAdapters();
      expect(adapters.map((a) => a.channel)).toEqual(['email_otp', 'phone_otp']);
      expect(getIdentityVerificationAdapter('email_otp').isAvailable).toBe(true);
      expect(getIdentityVerificationAdapter('phone_otp').isAvailable).toBe(false);
    });

    it('sends email_change OTP via updateUser and verifies via verifyOtp(email_change)', async () => {
      mockUpdateUser.mockResolvedValue({ data: { user: {} }, error: null });
      mockVerifyOtp.mockResolvedValue({ data: { session: {}, user: {} }, error: null });

      const emailAdapter = getIdentityVerificationAdapter('email_otp');
      const sent = await emailAdapter.sendCode('Student@Example.com');
      expect(sent.normalizedTarget).toBe('student@example.com');
      expect(mockUpdateUser).toHaveBeenCalledWith(
        { email: 'student@example.com' },
        expect.objectContaining({ emailRedirectTo: expect.any(String) })
      );

      const verified = await emailAdapter.verifyCode('student@example.com', '123456');
      expect(verified.ok).toBe(true);
      expect(mockVerifyOtp).toHaveBeenCalledWith({
        email: 'student@example.com',
        token: '123456',
        type: 'email_change',
      });
    });

    it('rejects synthetic placeholder emails and surfaces clear 1-email=1-account conflict errors', async () => {
      const emailAdapter = getIdentityVerificationAdapter('email_otp');
      await expect(
        emailAdapter.sendCode('abc@noemail.mindflow.internal')
      ).rejects.toThrow(/personal email address/i);

      mockUpdateUser.mockResolvedValue({
        data: null,
        error: { message: 'A user with this email address has already been registered' },
      });
      await expect(emailAdapter.sendCode('taken@gmail.com')).rejects.toThrow(
        /already linked to another MindFlow account/i
      );
    });
  });

  describe('Compact SidePanel Chrome & Synthetic Email Suppression', () => {
    it('shows @username instead of synthetic placeholder email and hides Play badge on native APK', () => {
      mockIsNativePlatform = true;
      render(
        <MemoryRouter>
          <SidePanel isOpen onClose={vi.fn()} onTabChange={vi.fn()} />
        </MemoryRouter>
      );

      expect(screen.getByTestId('sidepanel-user-handle').textContent).toBe('@riya_v');
      expect(screen.queryByText(/noemail\.mindflow\.internal/i)).toBeNull();
      expect(screen.queryByAltText('Get it on Google Play')).toBeNull();
      expect(screen.getByTestId('sidepanel-signout-btn')).toBeTruthy();
    });

    it('renders Google Play badge inside scrollable area on web browser', () => {
      mockIsNativePlatform = false;
      render(
        <MemoryRouter>
          <SidePanel isOpen onClose={vi.fn()} onTabChange={vi.fn()} />
        </MemoryRouter>
      );

      expect(screen.getByAltText('Get it on Google Play')).toBeTruthy();
    });
  });

  describe('MainLayout Native APK Fixed Header vs Flexible Web Header', () => {
    it('locks header fixed top-0 with main top offset on Capacitor native APK', () => {
      mockIsNativePlatform = true;
      render(
        <MemoryRouter initialEntries={['/dashboard']}>
          <MainLayout activeTab="home" onTabChange={vi.fn()} onOpenSettings={vi.fn()}>
            <div>Dashboard Content</div>
          </MainLayout>
        </MemoryRouter>
      );

      const header = screen.getByTestId('main-layout-header');
      expect(header.getAttribute('data-header-mode')).toBe('native-fixed');
      expect(header.className).toContain('fixed');
      expect(header.className).toContain('top-0');
      expect(header.className).not.toContain('relative');

      const main = screen.getByTestId('main-layout-content');
      expect(main.className).toContain('pt-[calc(3.5rem+env(safe-area-inset-top,0px)+1rem)]');
    });

    it('uses flexible non-colliding header on web browser', () => {
      mockIsNativePlatform = false;
      render(
        <MemoryRouter initialEntries={['/dashboard']}>
          <MainLayout activeTab="home" onTabChange={vi.fn()} onOpenSettings={vi.fn()}>
            <div>Dashboard Content</div>
          </MainLayout>
        </MemoryRouter>
      );

      const header = screen.getByTestId('main-layout-header');
      expect(header.getAttribute('data-header-mode')).toBe('web-flexible');
      expect(header.className).toContain('relative');
      expect(header.className).not.toContain('sticky');
      expect(header.className).not.toContain('fixed');
    });
  });
});
