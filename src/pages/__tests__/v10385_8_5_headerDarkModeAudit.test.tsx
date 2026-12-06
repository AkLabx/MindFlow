/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockShowToast = vi.fn();
const mockFetchMyReports = vi.fn();
const mockResetAnalytics = vi.fn();
const mockFetchComments = vi.fn();
const mockFetchReelComments = vi.fn();
const mockFetchPublicProfileMap = vi.fn();
const mockSupabaseFrom = vi.fn();
let mockAnalyticsHookResult: any = {};

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => false,
  },
}));

vi.mock('@capacitor/clipboard', () => ({
  Clipboard: {
    write: vi.fn(),
  },
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock('@/stores/useNotificationStore', () => ({
  useNotificationStore: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'user-audit-1',
      email: '1234-uuid@noemail.mindflow.internal',
      user_metadata: { full_name: 'Aarav Test', username: 'aarav_t', email_verified_real: true },
    },
    profile: {
      id: 'user-audit-1',
      full_name: 'Aarav Test',
      username: 'aarav_t',
      student_id: 'MIND-100088',
      email: '1234-uuid@noemail.mindflow.internal',
    },
    isAdmin: false,
    signOut: vi.fn(),
  }),
}));

vi.mock('@/features/quiz/context/QuizContext', () => ({
  useQuizContext: () => ({ isReviewMode: false }),
}));

vi.mock('@/stores/useSettingsStore', () => ({
  useSettingsStore: () => ({ isDarkMode: true, toggleDarkMode: vi.fn() }),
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

vi.mock('@/features/community/api/reportsApi', () => ({
  fetchMyReports: (...args: any[]) => mockFetchMyReports(...args),
}));

vi.mock('@/features/quiz/hooks/usePerformanceAnalytics', () => ({
  usePerformanceAnalytics: () => mockAnalyticsHookResult,
}));

vi.mock('@/features/community/api/communityApi', () => ({
  fetchComments: (...args: any[]) => mockFetchComments(...args),
  fetchReelComments: (...args: any[]) => mockFetchReelComments(...args),
  fetchPublicProfileMap: (...args: any[]) => mockFetchPublicProfileMap(...args),
  toggleLikePost: vi.fn(),
  toggleLikeComment: vi.fn(),
  toggleLikeReel: vi.fn(),
  toggleLikeReelComment: vi.fn(),
  createComment: vi.fn(),
  createReelComment: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (...args: any[]) => mockSupabaseFrom(...args),
  },
}));

import SupportPage from '@/features/auth/components/SupportPage';
import { MyReportsPage } from '@/features/settings/components/MyReportsPage';
import { PerformanceAnalytics } from '@/features/quiz/components/PerformanceAnalytics';
import { PostPage } from '@/features/community/pages/PostPage';
import { ReelCommentsPage } from '@/features/community/pages/ReelCommentsPage';
import { MainLayout } from '@/layouts/MainLayout';
import { ROUTES } from '@/config/routes';

const LocationSpy: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="location-spy">{loc.pathname}</div>;
};

function renderWithQueryAndRouter(ui: React.ReactElement, initialEntries: any[] = ['/']) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('v1.0.385.8.5 Legacy Header, Dark Mode & Deterministic Back Audit (Step 5S)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchMyReports.mockResolvedValue([]);
    mockFetchComments.mockResolvedValue([]);
    mockFetchReelComments.mockResolvedValue([]);
    mockFetchPublicProfileMap.mockResolvedValue(new Map());
    mockAnalyticsHookResult = {
      data: {
        total_quizzes: 2,
        total_correct: 16,
        total_incorrect: 2,
        total_skipped: 2,
        total_time_spent: 180,
        total_questions: 20,
        average_accuracy: 80,
        subject_stats: {
          History: { attempted: 10, correct: 8, incorrect: 2, skipped: 0 },
        },
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
      resetMutation: {
        isPending: false,
        mutateAsync: mockResetAnalytics,
      },
    };
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('SupportPage renders DedicatedPageHeader, wired Help Center/Contact dialogs, and deterministic My Reports breadcrumb', async () => {
    const onBack = vi.fn();
    renderWithQueryAndRouter(
      <Routes>
        <Route path={ROUTES.PROFILE.SUPPORT} element={<SupportPage onBack={onBack} />} />
        <Route
          path={ROUTES.SETTINGS.MY_REPORTS}
          element={
            <div>
              <LocationSpy />
              <div data-testid="my-reports-landed">Landed</div>
            </div>
          }
        />
      </Routes>,
      [ROUTES.PROFILE.SUPPORT]
    );

    const header = screen.getByTestId('dedicated-page-header');
    expect(header.textContent).toContain('Help & Support');

    fireEvent.click(screen.getByRole('button', { name: /Help Center/i }));
    expect(screen.getByText('Help Center & FAQs')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Close Help Center/i }));

    fireEvent.click(screen.getByRole('button', { name: /Contact Support/i }));
    expect(screen.getByText('support@mindflow.com')).toBeTruthy();
    expect(screen.getByText('MIND-100088')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Close Contact Support/i }));

    fireEvent.click(screen.getByRole('button', { name: /Back to Profile/i }));
    expect(onBack).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Report History/i }));
    await waitFor(() => {
      expect(screen.getByTestId('my-reports-landed')).toBeTruthy();
    });
  });

  it('MyReportsPage renders DedicatedPageHeader, ErrorState on failure, and deterministic back via returnTo', async () => {
    mockFetchMyReports.mockRejectedValueOnce(new Error('Reports DB unavailable'));

    renderWithQueryAndRouter(
      <Routes>
        <Route path={ROUTES.SETTINGS.MY_REPORTS} element={<MyReportsPage />} />
        <Route path={ROUTES.PROFILE.SUPPORT} element={<div data-testid="support-landed">Support</div>} />
      </Routes>,
      [{ pathname: ROUTES.SETTINGS.MY_REPORTS, state: { returnTo: ROUTES.PROFILE.SUPPORT } }]
    );

    expect(screen.getByTestId('dedicated-page-header').textContent).toContain('My Reports');

    await waitFor(() => {
      expect(screen.getByText('Reports DB unavailable')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => {
      expect(screen.getByTestId('support-landed')).toBeTruthy();
    });
  });

  it('PerformanceAnalytics renders DedicatedPageHeader, replaces window.confirm with ConfirmDialog, and routes deterministically', async () => {
    const confirmSpy = vi.spyOn(window, 'confirm').mockImplementation(() => true);
    mockResetAnalytics.mockResolvedValueOnce(undefined);

    renderWithQueryAndRouter(
      <Routes>
        <Route path={ROUTES.QUIZ.ANALYTICS} element={<PerformanceAnalytics />} />
        <Route path={ROUTES.DASHBOARD} element={<div data-testid="dashboard-landed">Dashboard</div>} />
      </Routes>,
      [ROUTES.QUIZ.ANALYTICS]
    );

    expect(screen.getByTestId('dedicated-page-header').textContent).toContain('Performance Analytics');
    expect(screen.getByText('Subject Mastery')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Reset Analytics/i }));
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Reset Analytics?')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Reset Data' }));
    await waitFor(() => {
      expect(mockResetAnalytics).toHaveBeenCalledTimes(1);
    });
    expect(mockShowToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: 'success', title: 'Analytics Reset' })
    );

    fireEvent.click(screen.getByRole('button', { name: /Back to Dashboard/i }));
    await waitFor(() => {
      expect(screen.getByTestId('dashboard-landed')).toBeTruthy();
    });
  });

  it('PostPage and ReelCommentsPage mount DedicatedPageHeader, protect synthetic email in avatars, and navigate back deterministically', async () => {
    mockSupabaseFrom.mockImplementation((table: string) => {
      if (table === 'posts' || table === 'reels') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: 'item-1',
                  user_id: 'author-1',
                  content: 'Sample post text',
                  caption: 'Sample reel caption',
                  created_at: '2026-12-06T00:00:00Z',
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'post_likes' || table === 'reel_likes' || table === 'post_comments' || table === 'reel_comments') {
        return {
          select: (_cols: string, opts?: any) => ({
            eq: () =>
              opts?.count === 'exact'
                ? Promise.resolve({ count: 2, error: null })
                : {
                    eq: () => ({
                      maybeSingle: async () => ({ data: null, error: null }),
                    }),
                  },
          }),
        };
      }
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) };
    });

    const { unmount } = renderWithQueryAndRouter(
      <Routes>
        <Route path="/community/post/:id" element={<PostPage />} />
        <Route path={ROUTES.COMMUNITY} element={<div data-testid="community-landed">Community</div>} />
      </Routes>,
      ['/community/post/item-1']
    );

    await waitFor(() => {
      expect(screen.getByText('Sample post text')).toBeTruthy();
    });

    expect(screen.getByTestId('dedicated-page-header').textContent).toContain('Post');
    const composerImg = screen.getByAltText('Your avatar') as HTMLImageElement;
    expect(composerImg.src).not.toContain('noemail.mindflow.internal');

    fireEvent.click(screen.getByRole('button', { name: /Back to Community/i }));
    await waitFor(() => {
      expect(screen.getByTestId('community-landed')).toBeTruthy();
    });

    unmount();

    renderWithQueryAndRouter(
      <Routes>
        <Route path="/community/reels/:id/comments" element={<ReelCommentsPage />} />
        <Route path={ROUTES.SOCIAL.REELS} element={<div data-testid="reels-landed">Reels</div>} />
      </Routes>,
      ['/community/reels/item-1/comments']
    );

    await waitFor(() => {
      expect(screen.getByText('Sample reel caption')).toBeTruthy();
    });

    expect(screen.getByTestId('dedicated-page-header').textContent).toContain('Comments');
    fireEvent.click(screen.getByRole('button', { name: /Back to Reels/i }));
    await waitFor(() => {
      expect(screen.getByTestId('reels-landed')).toBeTruthy();
    });
  });

  it('MainLayout suppresses global header on migrated routes and does not overflow-lock reel comments', () => {
    const routes = [
      '/profile/support',
      '/settings/my-reports',
      '/quiz/analytics',
      '/community/post/item-1',
      '/community/reels/item-1/comments',
    ];

    for (const path of routes) {
      const { unmount } = renderWithQueryAndRouter(
        <MainLayout activeTab="home" onTabChange={vi.fn()} onOpenSettings={vi.fn()}>
          <div data-testid="child-view">Child</div>
        </MainLayout>,
        [path]
      );

      expect(screen.queryByTestId('main-layout-header')).toBeNull();
      const main = screen.getByTestId('main-layout-content');
      expect(main.className).toContain('p-0');
      if (path === '/community/reels/item-1/comments') {
        expect(main.className).not.toContain('overflow-hidden');
      }
      unmount();
    }
  });
});
