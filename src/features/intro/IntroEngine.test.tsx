/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { IntroEngine } from './IntroEngine';

const mockIsNativePlatform = vi.fn(() => false);
const mockSplashHide = vi.fn(() => Promise.resolve());
const mockInitialize = vi.fn();
const mockClearPreview = vi.fn();
const mockStartPreview = vi.fn();
const mockUpdateConfig = vi.fn(() => Promise.resolve());

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockIsNativePlatform(),
  },
}));

vi.mock('@capacitor/splash-screen', () => ({
  SplashScreen: {
    hide: () => mockSplashHide(),
  },
}));

vi.mock('../../stores/useAppConfigStore', () => ({
  useAppConfigStore: () => ({
    config: {
      intro: {
        active: 'blue',
        duration: 2000,
        skipDelay: 100,
        enabled: true,
      },
    },
    initialize: mockInitialize,
    updateConfig: mockUpdateConfig,
    startPreview: mockStartPreview,
    isLoading: false,
    previewConfig: null,
    previewNonce: 0,
    clearPreview: mockClearPreview,
  }),
}));

vi.mock('@/stores/useAppConfigStore', () => ({
  useAppConfigStore: () => ({
    config: {
      intro: {
        active: 'blue',
        duration: 2000,
        skipDelay: 100,
        enabled: true,
      },
    },
    initialize: mockInitialize,
    updateConfig: mockUpdateConfig,
    startPreview: mockStartPreview,
    isLoading: false,
    previewConfig: null,
    previewNonce: 0,
    clearPreview: mockClearPreview,
  }),
}));

vi.mock('./registry', async () => {
  const actual = await vi.importActual<typeof import('./registry/IntroRegistry')>(
    './registry/IntroRegistry'
  );
  return {
    ...actual,
    getIntroModule: () => ({
      id: 'blue',
      name: 'Mock Intro',
      description: 'Mock',
      isAvailable: true,
      load: async () => ({
        default: ({ onComplete }: { onComplete: () => void }) => (
          <div data-testid="mock-intro-canvas">
            <button type="button" onClick={onComplete}>Finish Module</button>
          </div>
        ),
      }),
    }),
  };
});

describe('IntroEngine (ADR-0005 / Option B)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    window.location.hash = '';
    mockIsNativePlatform.mockReturnValue(false);
  });

  afterEach(() => {
    cleanup();
    window.location.hash = '';
  });

  it('calls SplashScreen.hide() only on native platforms', async () => {
    mockIsNativePlatform.mockReturnValue(true);
    render(
      <IntroEngine isBootstrapReady={true}>
        <div data-testid="app-router">Router Content</div>
      </IntroEngine>
    );

    await waitFor(() => {
      expect(mockSplashHide).toHaveBeenCalledTimes(1);
    });
  });

  it('skips SplashScreen.hide() on web browsers', async () => {
    mockIsNativePlatform.mockReturnValue(false);
    render(
      <IntroEngine isBootstrapReady={true}>
        <div data-testid="app-router">Router Content</div>
      </IntroEngine>
    );

    expect(mockSplashHide).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId('mock-intro-canvas')).toBeTruthy();
    });
  });

  it('completes intro only after BOTH animation finishes and bootstrap becomes ready', async () => {
    const { rerender } = render(
      <IntroEngine isBootstrapReady={false}>
        {false ? <div data-testid="app-router">Router Content</div> : null}
      </IntroEngine>
    );

    await waitFor(() => {
      expect(screen.getByTestId('mock-intro-canvas')).toBeTruthy();
    });

    // Finish module playback while bootstrap is still running
    fireEvent.click(screen.getByText('Finish Module'));
    expect(screen.queryByTestId('app-router')).toBeNull();
    expect(screen.getByTestId('mock-intro-canvas')).toBeTruthy();

    // Now bootstrap finishes
    rerender(
      <IntroEngine isBootstrapReady={true}>
        <div data-testid="app-router">Router Content</div>
      </IntroEngine>
    );

    await waitFor(() => {
      expect(screen.queryByTestId('mock-intro-canvas')).toBeNull();
      expect(screen.getByTestId('app-router')).toBeTruthy();
    });
  });

  it('bypasses intro during OAuth hash callback without rendering children until bootstrap finishes', () => {
    window.location.hash = '#access_token=abc&refresh_token=def';
    const { rerender } = render(
      <IntroEngine isBootstrapReady={false}>
        <div data-testid="app-router">Router Content</div>
      </IntroEngine>
    );

    expect(screen.queryByTestId('mock-intro-canvas')).toBeNull();
    expect(screen.queryByTestId('app-router')).toBeNull();

    rerender(
      <IntroEngine isBootstrapReady={true}>
        <div data-testid="app-router">Router Content</div>
      </IntroEngine>
    );
    expect(screen.getByTestId('app-router')).toBeTruthy();
  });
});

describe('v1.0.393.3 Approved Intro Modules & Registry', () => {
  const APPROVED_IDS = [
    'liquid',
    'glass',
    'ripple',
    'gradient',
    'logo-explosion',
    'circular-mask',
    'premium-dark',
  ] as const;

  const CANVAS_IDS = ['ripple', 'gradient', 'logo-explosion'] as const;

  const mockMatchMedia = (matches: boolean) => {
    const original = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion') ? matches : false,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
    return () => {
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: original,
      });
    };
  };

  const createMockCanvasContext = () => {
    const grad = { addColorStop: vi.fn() };
    return {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      rect: vi.fn(),
      clip: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      setTransform: vi.fn(),
      setLineDash: vi.fn(),
      createRadialGradient: vi.fn(() => grad),
      createLinearGradient: vi.fn(() => grad),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
    };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('registers all 10 intro modules as available with distinct lazy loaders', async () => {
    const { getAllIntroModules, introRegistry } = await vi.importActual<
      typeof import('./registry/IntroRegistry')
    >('./registry/IntroRegistry');

    const modules = getAllIntroModules();
    expect(modules).toHaveLength(10);
    modules.forEach((mod) => {
      expect(mod.isAvailable).toBe(true);
      expect(typeof mod.load).toBe('function');
    });

    const loadedComponents = new Set<unknown>();
    for (const id of APPROVED_IDS) {
      expect(introRegistry[id]?.isAvailable).toBe(true);
      const mod = await introRegistry[id].load();
      expect(typeof mod.default).toBe('function');
      loadedComponents.add(mod.default);
    }
    expect(loadedComponents.size).toBe(APPROVED_IDS.length);
  });

  it('completes all 7 modules once even when onComplete reference changes mid-playback', async () => {
    const restoreMatchMedia = mockMatchMedia(false);
    const { introRegistry } = await vi.importActual<
      typeof import('./registry/IntroRegistry')
    >('./registry/IntroRegistry');

    try {
      for (const id of APPROVED_IDS) {
        const mod = await introRegistry[id].load();
        const Comp = mod.default;
        const firstCb = vi.fn();
        const latestCb = vi.fn();
        const cfg = { active: id, duration: 2000, skipDelay: 300, enabled: true };

        const { rerender, unmount } = render(<Comp config={cfg} onComplete={firstCb} />);
        act(() => {
          vi.advanceTimersByTime(500);
        });
        // Re-render with a fresh callback reference — effect must NOT reset timer
        rerender(<Comp config={cfg} onComplete={latestCb} />);
        act(() => {
          vi.advanceTimersByTime(1500);
        });

        expect(firstCb).not.toHaveBeenCalled();
        expect(latestCb).toHaveBeenCalledTimes(1);
        unmount();
      }
    } finally {
      restoreMatchMedia();
    }
  });

  it('cancels requestAnimationFrame and releases canvas buffers on unmount for Canvas intros', async () => {
    const restoreMatchMedia = mockMatchMedia(false);
    const mockCtx = createMockCanvasContext();
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(mockCtx as unknown as RenderingContext);

    let nextRafId = 100;
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => {
      nextRafId += 1;
      return nextRafId;
    });
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const { introRegistry } = await vi.importActual<
      typeof import('./registry/IntroRegistry')
    >('./registry/IntroRegistry');

    try {
      for (const id of CANVAS_IDS) {
        rafSpy.mockClear();
        cancelRafSpy.mockClear();
        const mod = await introRegistry[id].load();
        const Comp = mod.default;
        const onComplete = vi.fn();

        const { container, unmount } = render(
          <Comp
            config={{ active: id, duration: 2200, skipDelay: 300, enabled: true }}
            onComplete={onComplete}
          />
        );
        const canvas = container.querySelector('canvas');
        expect(canvas).not.toBeNull();
        expect(rafSpy).toHaveBeenCalled();

        unmount();
        expect(cancelRafSpy).toHaveBeenCalled();
        expect(canvas?.width).toBe(0);
        expect(canvas?.height).toBe(0);

        act(() => {
          vi.advanceTimersByTime(5000);
        });
        expect(onComplete).not.toHaveBeenCalled();
      }
    } finally {
      getContextSpy.mockRestore();
      restoreMatchMedia();
    }
  });

  it('skips rAF and completes within <= 600ms under prefers-reduced-motion: reduce', async () => {
    const restoreMatchMedia = mockMatchMedia(true);
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame');

    const { introRegistry } = await vi.importActual<
      typeof import('./registry/IntroRegistry')
    >('./registry/IntroRegistry');

    try {
      for (const id of APPROVED_IDS) {
        rafSpy.mockClear();
        const mod = await introRegistry[id].load();
        const Comp = mod.default;
        const onComplete = vi.fn();

        const { container, unmount } = render(
          <Comp
            config={{ active: id, duration: 3000, skipDelay: 500, enabled: true }}
            onComplete={onComplete}
          />
        );

        expect(container.querySelector('[data-reduced-motion="true"]')).not.toBeNull();
        expect(container.querySelector('canvas')).toBeNull();
        expect(rafSpy).not.toHaveBeenCalled();

        act(() => {
          vi.advanceTimersByTime(599);
        });
        expect(onComplete).not.toHaveBeenCalled();

        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(onComplete).toHaveBeenCalledTimes(1);
        unmount();
      }
    } finally {
      restoreMatchMedia();
    }
  });

  it('renders all 10 intro cards enabled in IntroConfigPanel and triggers Live Preview', async () => {
    vi.useRealTimers();
    const { IntroConfigPanel } = await import(
      '@/features/admin/app-config/components/IntroConfigPanel'
    );

    render(<IntroConfigPanel />);
    expect(screen.queryByText('Soon')).toBeNull();

    const rippleCard = screen.getByRole('button', { name: /Material Ripple/i }) as HTMLButtonElement;
    expect(rippleCard.disabled).toBe(false);
    fireEvent.click(rippleCard);
    expect(rippleCard.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: /Live Preview/i }));
    expect(mockStartPreview).toHaveBeenCalledWith({
      intro: {
        active: 'ripple',
        duration: 2000,
        skipDelay: 100,
        enabled: true,
      },
    });
  });
});
