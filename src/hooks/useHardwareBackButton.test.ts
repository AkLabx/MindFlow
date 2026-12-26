/**
 * @vitest-environment jsdom
 */
import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ROUTES } from '../config/routes';
import { resolveHardwareBackTarget, dismissTopmostOverlay, useHardwareBackButton } from './useHardwareBackButton';

const mockNavigate = vi.fn();
const mockLocation = { pathname: '/dashboard', state: undefined as unknown };
const mockExitApp = vi.fn();
const mockShowToast = vi.fn();
const mockGoHome = vi.fn().mockResolvedValue(undefined);
const mockPauseQuiz = vi.fn().mockResolvedValue(undefined);
let backListener: (() => Promise<void>) | null = null;
let mockQuizState = { status: 'idle', isPaused: false };

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn((event: string, cb: () => Promise<void>) => {
      if (event === 'backButton') backListener = cb;
      return Promise.resolve({ remove: vi.fn() });
    }),
    exitApp: () => mockExitApp(),
  },
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation,
}));

vi.mock('../stores/useNotificationStore', () => ({
  useNotificationStore: {
    getState: () => ({ showToast: mockShowToast }),
  },
}));

vi.mock('../features/quiz/stores/useQuizSessionStore', () => ({
  useQuizSessionStore: {
    getState: () => ({
      ...mockQuizState,
      goHome: mockGoHome,
      pauseQuizLocalDurable: mockPauseQuiz,
    }),
  },
}));

describe('resolveHardwareBackTarget (Phase 9 Hierarchical Back Navigation)', () => {
  it('routes /quiz/subject/:name/topics back to /quiz/subject/:name', () => {
    expect(resolveHardwareBackTarget('/quiz/subject/Indian%20Polity/topics')).toBe('/quiz/subject/Indian%20Polity');
    expect(resolveHardwareBackTarget('/quiz/subject/History/topics/')).toBe('/quiz/subject/History');
  });

  it('routes legacy /subject/:name/topics back to /subject/:name', () => {
    expect(resolveHardwareBackTarget('/subject/History/topics')).toBe('/subject/History');
    expect(resolveHardwareBackTarget('/subject/Geography/topics/')).toBe('/subject/Geography');
  });

  it('routes /vocab/* and legacy vocab routes back to /english', () => {
    expect(resolveHardwareBackTarget('/vocab/idioms/config')).toBe('/english');
    expect(resolveHardwareBackTarget('/vocab/synonyms/session/deck-1')).toBe('/english');
    expect(resolveHardwareBackTarget('/vocab/ows/library')).toBe('/english');
    expect(resolveHardwareBackTarget('/flashcards/summary')).toBe('/english');
    expect(resolveHardwareBackTarget('/idioms')).toBe('/english');
    expect(resolveHardwareBackTarget('/synonyms')).toBe('/english');
    expect(resolveHardwareBackTarget('/ows')).toBe('/english');
  });

  it('preserves multi-level Test Series and MCQs hierarchy', () => {
    expect(resolveHardwareBackTarget('/mcqs/test-series/category/ssc')).toBe('/mcqs/test-series');
    expect(resolveHardwareBackTarget('/mcqs/test-series/series/cgl-1')).toBe('/mcqs/test-series');
    expect(resolveHardwareBackTarget('/mcqs/test-series/test/mock-1')).toBe('/mcqs/test-series');
    expect(resolveHardwareBackTarget('/mcqs/test-series/test/mock-1/result/att-1')).toBe('/mcqs/test-series/test/mock-1');
    expect(
      resolveHardwareBackTarget('/mcqs/test-series/test/mock-1/result/att-1', {
        returnTo: '/mcqs/test-series/series/cgl-1',
      })
    ).toBe('/mcqs/test-series/series/cgl-1');
    expect(
      resolveHardwareBackTarget('/mcqs/test-series/test/mock-1/result/att-1', {
        returnTo: '//evil.com',
      })
    ).toBe('/mcqs/test-series/test/mock-1');
    expect(
      resolveHardwareBackTarget('/mcqs/test-series/test/mock-1', {
        returnTo: '/mcqs/test-series/bpsc',
      })
    ).toBe('/mcqs/test-series/bpsc');
    expect(
      resolveHardwareBackTarget('/mcqs/test-series/test/mock-1', {
        from: '/mcqs/test-series/series/cgl-1',
      })
    ).toBe('/mcqs/test-series/series/cgl-1');
    expect(
      resolveHardwareBackTarget('/mcqs/test-series/test/mock-1', {
        returnTo: '//evil.com',
      })
    ).toBe('/mcqs/test-series');
    expect(resolveHardwareBackTarget('/mcqs/test-series')).toBe('/mcqs');
    expect(resolveHardwareBackTarget('/mcqs/uploadcustomquiz')).toBe('/mcqs');
    expect(resolveHardwareBackTarget('/mcqs')).toBe('/dashboard');
  });

  it('preserves Community, Reels, and Messaging parent hierarchy', () => {
    expect(resolveHardwareBackTarget('/messages/room-42')).toBe('/messages');
    expect(resolveHardwareBackTarget('/messages')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/messages', { returnTo: '/profile' })).toBe('/profile');
    expect(resolveHardwareBackTarget('/messages', { from: '/community' })).toBe('/community');
    expect(resolveHardwareBackTarget('/messages', { returnTo: '//evil.com' })).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/community/reels/abc/comments')).toBe('/community/reels');
    expect(
      resolveHardwareBackTarget('/community/reels/abc/comments', { returnTo: '/community' })
    ).toBe('/community');
    expect(
      resolveHardwareBackTarget('/community/reels/abc/comments', { returnTo: '//evil.com' })
    ).toBe('/community/reels');
    expect(resolveHardwareBackTarget('/community/reels')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/community/post/99')).toBe('/community');
    expect(resolveHardwareBackTarget('/community/post/99', { returnTo: '/u/aalok' })).toBe('/u/aalok');
    expect(resolveHardwareBackTarget('/community/post/99', { returnTo: '//evil.com' })).toBe('/community');
    expect(resolveHardwareBackTarget('/community/search')).toBe('/community');
    expect(resolveHardwareBackTarget('/u/aalok')).toBe('/community');
    expect(resolveHardwareBackTarget('/community')).toBe('/dashboard');
  });

  it('preserves Settings, Profile, About, School, Tools, and AI hierarchies', () => {
    expect(resolveHardwareBackTarget('/settings/deleteaccount')).toBe('/settings');
    expect(resolveHardwareBackTarget('/settings/my-reports')).toBe('/settings');
    expect(
      resolveHardwareBackTarget('/settings/my-reports', { returnTo: '/profile/support' })
    ).toBe('/profile/support');
    expect(
      resolveHardwareBackTarget('/settings/my-reports', { returnTo: '//evil.com' })
    ).toBe('/settings');
    expect(resolveHardwareBackTarget('/settings')).toBe('/profile');
    expect(resolveHardwareBackTarget('/profile/preferences')).toBe('/profile');
    expect(resolveHardwareBackTarget('/profile/subscription')).toBe('/profile');
    expect(resolveHardwareBackTarget('/profile/support')).toBe('/profile');
    expect(resolveHardwareBackTarget('/profile/support', { returnTo: '/settings' })).toBe('/settings');
    expect(resolveHardwareBackTarget('/profile')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/quiz/analytics')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/quiz/analytics', { returnTo: '/profile' })).toBe('/profile');
    expect(resolveHardwareBackTarget('/about/terms-of-use')).toBe('/about');
    expect(resolveHardwareBackTarget('/about')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/school/download')).toBe('/school');
    expect(resolveHardwareBackTarget('/school')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/tools/text-exporter')).toBe('/tools');
    expect(resolveHardwareBackTarget('/tools')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/ai/talk')).toBe('/ai');
    expect(resolveHardwareBackTarget('/ai')).toBe('/dashboard');
  });

  it('routes admin sub-routes cleanly to parent admin hub and /admin to /dashboard', () => {
    expect(resolveHardwareBackTarget('/admin/test-series/tests/new')).toBe('/admin/test-series?tab=tests');
    expect(resolveHardwareBackTarget('/admin/test-series/tests/abc/edit')).toBe('/admin/test-series?tab=tests');
    expect(resolveHardwareBackTarget('/admin/test-series')).toBe('/admin');
    expect(resolveHardwareBackTarget('/admin/questions')).toBe('/admin');
    expect(resolveHardwareBackTarget('/admin/analytics')).toBe('/admin');
    expect(resolveHardwareBackTarget('/admin')).toBe('/dashboard');
  });

  it('routes main section and quiz sub-routes cleanly to /dashboard', () => {
    expect(resolveHardwareBackTarget('/quiz/config')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/quiz/library')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/quiz/session/learning/123')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/quiz/subject/Polity')).toBe('/dashboard');
    expect(resolveHardwareBackTarget('/unknown-deep-link')).toBe('/dashboard');
  });

  it('preserves caller return state on /quiz/config (returnTo > from > fixedSubjectContext > /dashboard)', () => {
    expect(
      resolveHardwareBackTarget('/quiz/config', {
        returnTo: '/bookmarks',
        from: '/mcqs',
        fixedSubjectContext: true,
        initialFilters: { subject: ['History'] },
      })
    ).toBe('/bookmarks');

    expect(
      resolveHardwareBackTarget('/quiz/config', {
        from: '/mcqs',
        fixedSubjectContext: true,
        initialFilters: { subject: ['History'] },
      })
    ).toBe('/mcqs');

    expect(
      resolveHardwareBackTarget('/quiz/config', {
        fixedSubjectContext: true,
        initialFilters: { subject: ['Indian Polity'] },
      })
    ).toBe(ROUTES.SUBJECT.view('Indian Polity'));

    expect(
      resolveHardwareBackTarget('/quiz/config/', {
        fixedSubjectContext: false,
        initialFilters: { subject: ['Indian Polity'] },
      })
    ).toBe('/dashboard');

    // Reject open-redirect returnTo / from values on /quiz/config
    expect(
      resolveHardwareBackTarget('/quiz/config', {
        returnTo: '//evil.com',
        from: '/mcqs',
      })
    ).toBe('/dashboard');

    expect(
      resolveHardwareBackTarget('/quiz/config', {
        returnTo: 'https://evil.com/phish',
        fixedSubjectContext: true,
        initialFilters: { subject: ['History'] },
      })
    ).toBe(ROUTES.SUBJECT.view('History'));

    expect(
      resolveHardwareBackTarget('/quiz/config', {
        from: '//evil.com',
      })
    ).toBe('/dashboard');

    // Reject backslash-relative and control-character paths, and fall back when returnTo is empty
    expect(
      resolveHardwareBackTarget('/quiz/config', {
        returnTo: '/\\evil.com',
        from: '/mcqs',
      })
    ).toBe('/dashboard');

    expect(
      resolveHardwareBackTarget('/quiz/config', {
        returnTo: '/dashboard\n',
        from: '/mcqs',
      })
    ).toBe('/dashboard');

    expect(
      resolveHardwareBackTarget('/quiz/config', {
        returnTo: '',
        from: '/mcqs',
      })
    ).toBe('/mcqs');
  });
});

describe('useHardwareBackButton lifecycle & timestamps', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T12:00:00Z'));
    mockNavigate.mockReset();
    mockExitApp.mockReset();
    mockShowToast.mockReset();
    mockGoHome.mockClear();
    mockPauseQuiz.mockClear();
    backListener = null;
    mockLocation.pathname = '/profile';
    mockLocation.state = undefined;
    mockQuizState = { status: 'idle', isPaused: false };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not exit app immediately on /dashboard after navigating back from a sub-route within 2s', async () => {
    const { rerender } = renderHook(() => useHardwareBackButton());
    expect(backListener).toBeTruthy();

    // First press on /profile navigates to /dashboard
    await act(async () => {
      await backListener!();
    });
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
    expect(mockExitApp).not.toHaveBeenCalled();

    // Move to /dashboard and press back 500ms later (>300ms debounce, <2000ms window)
    mockLocation.pathname = '/dashboard';
    rerender();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    await act(async () => {
      await backListener!();
    });
    expect(mockExitApp).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledTimes(1);

    // Pressing back again within 2s exits the app
    act(() => {
      vi.advanceTimersByTime(500);
    });
    await act(async () => {
      await backListener!();
    });
    expect(mockExitApp).toHaveBeenCalledTimes(1);
  });

  it('calls goHome(), navigates to parent target, and returns early when quiz is paused', async () => {
    mockLocation.pathname = '/quiz/session/learning/quiz-123';
    mockQuizState = { status: 'quiz', isPaused: true };

    renderHook(() => useHardwareBackButton());
    await act(async () => {
      await backListener!();
    });

    expect(mockGoHome).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
    expect(mockExitApp).not.toHaveBeenCalled();
  });

  it('resets lastExitPress when leaving /dashboard via in-app navigation and returning within 2s', async () => {
    mockLocation.pathname = '/dashboard';
    const { rerender } = renderHook(() => useHardwareBackButton());

    await act(async () => {
      await backListener!();
    });
    expect(mockExitApp).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledTimes(1);

    // Navigate via UI link to /profile and return to /dashboard within 2s
    mockLocation.pathname = '/profile';
    rerender();
    act(() => {
      vi.advanceTimersByTime(400);
    });
    mockLocation.pathname = '/dashboard';
    rerender();
    act(() => {
      vi.advanceTimersByTime(400);
    });

    await act(async () => {
      await backListener!();
    });
    expect(mockExitApp).not.toHaveBeenCalled();
    expect(mockShowToast).toHaveBeenCalledTimes(2);
  });

  it('debounces rapid duplicate back press 150ms after pausing an active quiz', async () => {
    mockLocation.pathname = '/quiz/session/learning/quiz-123';
    mockQuizState = { status: 'quiz', isPaused: false };

    renderHook(() => useHardwareBackButton());
    await act(async () => {
      await backListener!();
    });
    expect(mockPauseQuiz).toHaveBeenCalledTimes(1);
    expect(mockGoHome).not.toHaveBeenCalled();

    // Simulate store transitioning to paused and a bounce firing 150ms later
    mockQuizState = { status: 'quiz', isPaused: true };
    act(() => {
      vi.advanceTimersByTime(150);
    });
    await act(async () => {
      await backListener!();
    });
    expect(mockGoHome).not.toHaveBeenCalled();
    expect(mockNavigate).not.toHaveBeenCalled();

    // Pressing back again after 300ms debounce window exits cleanly
    act(() => {
      vi.advanceTimersByTime(200);
    });
    await act(async () => {
      await backListener!();
    });
    expect(mockGoHome).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/dashboard', { replace: true });
  });
});

describe('dismissTopmostOverlay (LIFO Top Layer Priority)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('closes only the topmost open <dialog> when multiple dialogs are stacked', () => {
    const baseDialog = document.createElement('dialog');
    const confirmDialog = document.createElement('dialog');
    baseDialog.setAttribute('open', '');
    confirmDialog.setAttribute('open', '');
    baseDialog.close = vi.fn(() => baseDialog.removeAttribute('open'));
    confirmDialog.close = vi.fn(() => confirmDialog.removeAttribute('open'));

    document.body.append(baseDialog, confirmDialog);

    const handled = dismissTopmostOverlay(document);
    expect(handled).toBe(true);
    expect(confirmDialog.close).toHaveBeenCalledTimes(1);
    expect(baseDialog.close).not.toHaveBeenCalled();
    expect(baseDialog.hasAttribute('open')).toBe(true);
  });

  it('respects cancel event preventDefault() for non-dismissible or dirty dialogs', () => {
    const dirtyDialog = document.createElement('dialog');
    dirtyDialog.setAttribute('open', '');
    dirtyDialog.close = vi.fn();
    dirtyDialog.addEventListener('cancel', (e) => e.preventDefault());
    document.body.appendChild(dirtyDialog);

    const handled = dismissTopmostOverlay(document);
    expect(handled).toBe(true);
    expect(dirtyDialog.close).not.toHaveBeenCalled();
    expect(dirtyDialog.hasAttribute('open')).toBe(true);
  });

  it('dispatches synthetic Escape fallback for legacy role=dialog or alertdialog overlays', () => {
    const legacy = document.createElement('div');
    legacy.setAttribute('role', 'alertdialog');
    document.body.appendChild(legacy);

    const keyListener = vi.fn();
    document.addEventListener('keydown', keyListener);

    const handled = dismissTopmostOverlay(document);
    expect(handled).toBe(true);
    expect(keyListener).toHaveBeenCalledTimes(1);
    expect((keyListener.mock.calls[0][0] as KeyboardEvent).key).toBe('Escape');
    document.removeEventListener('keydown', keyListener);
  });

  it('ignores non-dismissible session-paused-overlay dialog so second back press exits session', () => {
    const pausedOverlay = document.createElement('dialog');
    pausedOverlay.setAttribute('open', '');
    pausedOverlay.setAttribute('data-testid', 'session-paused-overlay');
    pausedOverlay.close = vi.fn();
    document.body.appendChild(pausedOverlay);

    const handled = dismissTopmostOverlay(document);
    expect(handled).toBe(false);
    expect(pausedOverlay.close).not.toHaveBeenCalled();
    expect(pausedOverlay.hasAttribute('open')).toBe(true);
  });

  it('returns false when no overlays are open', () => {
    expect(dismissTopmostOverlay(document)).toBe(false);
  });
});
