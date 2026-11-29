/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mockUpdateUser = vi.fn();
const mockVerifyOtp = vi.fn();
let mockCurrentUser: any = null;
let mockCurrentProfile: any = null;

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => false,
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
    user: mockCurrentUser,
    profile: mockCurrentProfile,
    signOut: vi.fn(),
    refreshUser: vi.fn().mockResolvedValue(undefined),
    refreshProfile: vi.fn().mockResolvedValue(undefined),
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
  NativeDialog: ({ isOpen, children, dataTestId }: any) =>
    isOpen ? <div data-testid={dataTestId || 'mock-dialog'}>{children}</div> : null,
}));

import { VerifyIdentityModal, useVerificationGate } from '@/features/auth/components/VerifyIdentityModal';
import { UnverifiedAccountBanner } from '@/features/auth/components/UnverifiedAccountBanner';
import { SidePanel } from '@/layouts/SidePanel';
import { MainLayout } from '@/layouts/MainLayout';

const VerificationGateHarness: React.FC<{ onWriteExecuted: () => void }> = ({ onWriteExecuted }) => {
  const gate = useVerificationGate(mockCurrentUser, mockCurrentProfile);
  return (
    <div>
      <button
        type="button"
        data-testid="gated-write-btn"
        onClick={() =>
          gate.requireVerified(onWriteExecuted, {
            title: 'Verify Email to Post',
            reason: 'Verify email before posting.',
          })
        }
      >
        Submit Write
      </button>
      <VerifyIdentityModal
        isOpen={gate.isModalOpen}
        onClose={gate.closeModal}
        title={gate.modalTitle}
        reason={gate.modalReason}
        onVerified={gate.handleVerified}
      />
    </div>
  );
};

describe('v1.0.385.8.2 Progressive Verification Gates, Soft Banner & Native APK Polish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mockCurrentUser = {
      id: 'user-basic-1',
      email: 'user-basic-1@noemail.mindflow.internal',
      user_metadata: {
        full_name: 'Karan Yadav',
        username: 'karan_y',
        email_verified_real: false,
      },
    };
    mockCurrentProfile = {
      id: 'user-basic-1',
      full_name: 'Karan Yadav',
      username: 'karan_y',
      email: 'user-basic-1@noemail.mindflow.internal',
    };
  });

  afterEach(() => {
    cleanup();
  });

  it('blocks unverified basic_username community/chat writes, opens VerifyIdentityModal, and executes action once verified', async () => {
    mockUpdateUser.mockResolvedValue({ data: { user: mockCurrentUser }, error: null });
    mockVerifyOtp.mockResolvedValue({ data: { user: mockCurrentUser }, error: null });
    const onWriteExecuted = vi.fn();

    render(<VerificationGateHarness onWriteExecuted={onWriteExecuted} />);

    fireEvent.click(screen.getByTestId('gated-write-btn'));
    expect(onWriteExecuted).not.toHaveBeenCalled();
    expect(screen.getByTestId('verify-identity-modal')).toBeTruthy();

    fireEvent.change(screen.getByTestId('verify-identity-email-input'), {
      target: { value: 'karan.real@example.com' },
    });
    fireEvent.click(screen.getByTestId('verify-identity-send-btn'));

    const otpInput = await screen.findByTestId('verify-identity-otp-input');
    fireEvent.change(otpInput, { target: { value: '654321' } });
    fireEvent.click(screen.getByTestId('verify-identity-otp-submit'));

    await waitFor(() => {
      expect(onWriteExecuted).toHaveBeenCalledTimes(1);
    });
  });

  it('allows verified accounts to perform community/chat writes immediately without modal', () => {
    mockCurrentUser = {
      id: 'user-ver-1',
      email: 'verified@example.com',
      user_metadata: { full_name: 'Verified User', username: 'ver_u', email_verified_real: true },
    };
    mockCurrentProfile = { id: 'user-ver-1', email: 'verified@example.com' };
    const onWriteExecuted = vi.fn();

    render(<VerificationGateHarness onWriteExecuted={onWriteExecuted} />);

    fireEvent.click(screen.getByTestId('gated-write-btn'));
    expect(onWriteExecuted).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('verify-identity-modal')).toBeNull();
  });

  it('UnverifiedAccountBanner renders for basic_username users, opens modal, and dismisses for the session', () => {
    const { rerender } = render(
      <UnverifiedAccountBanner
        user={mockCurrentUser}
        profile={mockCurrentProfile}
        placement="dashboard"
      />
    );

    expect(screen.getByTestId('unverified-account-banner-dashboard')).toBeTruthy();
    fireEvent.click(screen.getByTestId('unverified-banner-verify-btn-dashboard'));
    expect(screen.getByTestId('verify-identity-modal')).toBeTruthy();

    fireEvent.click(screen.getByTestId('unverified-banner-dismiss-btn-dashboard'));
    expect(screen.queryByTestId('unverified-account-banner-dashboard')).toBeNull();
    expect(window.sessionStorage.getItem('mindflow_unverified_banner_dismissed_v1')).toBe('1');

    // Verified users never see the banner
    window.sessionStorage.clear();
    rerender(
      <UnverifiedAccountBanner
        user={{ email: 'real@example.com' }}
        profile={{ email: 'real@example.com' }}
        placement="profile"
      />
    );
    expect(screen.queryByTestId('unverified-account-banner-profile')).toBeNull();
  });

  it('SidePanel highlights the active route and shows pending-verification badge for unverified accounts', () => {
    render(
      <MemoryRouter initialEntries={['/tools']}>
        <SidePanel isOpen={true} onClose={vi.fn()} onTabChange={vi.fn()} />
      </MemoryRouter>
    );

    const toolsBtn = screen.getByRole('button', { name: 'Tools' });
    const dashboardBtn = screen.getByRole('button', { name: 'Dashboard' });
    expect(toolsBtn.getAttribute('aria-current')).toBe('page');
    expect(toolsBtn.getAttribute('data-active')).toBe('true');
    expect(dashboardBtn.getAttribute('data-active')).toBe('false');

    expect(screen.getByTestId('sidepanel-unverified-dot')).toBeTruthy();
    expect(screen.getByTestId('sidepanel-unverified-badge').textContent).toContain('Verify');
  });

  it('MainLayout smoothly scrolls to top when tapping the currently active bottom tab while scrolled', () => {
    const scrollToMock = vi.fn();
    Object.defineProperty(window, 'scrollTo', { value: scrollToMock, configurable: true });
    Object.defineProperty(window, 'scrollY', { value: 420, configurable: true });
    const onTabChange = vi.fn();

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <MainLayout activeTab="home" onTabChange={onTabChange} onOpenSettings={vi.fn()}>
          <div>Dashboard Content</div>
        </MainLayout>
      </MemoryRouter>
    );

    const dashboardTab = screen.getByRole('tab', { name: /Dashboard/i });
    fireEvent.click(dashboardTab);

    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(onTabChange).not.toHaveBeenCalled();

    // Tapping a different tab navigates normally
    const mockTestsTab = screen.getByRole('tab', { name: /Mock Tests/i });
    fireEvent.click(mockTestsTab);
    expect(onTabChange).toHaveBeenCalledWith('mock-tests');
  });
});
