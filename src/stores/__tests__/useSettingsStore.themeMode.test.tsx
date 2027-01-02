/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import {
  applyThemeToDom,
  normalizeAppThemeMode,
  useSettingsStore,
} from '../useSettingsStore';
import { useAppConfigStore } from '../useAppConfigStore';
import { ThemeAndBrandingInjector } from '@/providers/ThemeAndBrandingInjector';
import { ThemeModeControl } from '@/components/ui/ThemeModeControl';

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => false,
  },
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

describe('Phase 8A: Tri-State Calm Theme Engine (v1.0.393.31)', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = '';
    document.head.innerHTML =
      '<meta name="color-scheme" content="light dark"><meta name="theme-color" content="#ffffff">';

    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    useSettingsStore.setState({
      themeMode: 'light',
      isDarkMode: false,
    });
    localStorage.clear();
    useAppConfigStore.setState({
      isPreviewing: false,
      previewConfig: null,
    });
  });

  it('normalizes legacy and invalid theme values safely', () => {
    expect(normalizeAppThemeMode('calm')).toBe('calm');
    expect(normalizeAppThemeMode('dark')).toBe('dark');
    expect(normalizeAppThemeMode('light')).toBe('light');
    expect(normalizeAppThemeMode(undefined, true)).toBe('dark');
    expect(normalizeAppThemeMode('sepia', false)).toBe('light');
  });

  it('applies light, calm, and dark DOM contracts accurately with zero .dark bleed in calm', () => {
    const store = useSettingsStore.getState();

    store.setThemeMode('calm');
    expect(useSettingsStore.getState().themeMode).toBe('calm');
    expect(useSettingsStore.getState().isDarkMode).toBe(false);
    expect(document.documentElement.getAttribute('data-theme')).toBe('calm');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#f6f1e7'
    );
    expect(document.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe(
      'light'
    );

    store.setThemeMode('dark');
    expect(useSettingsStore.getState().themeMode).toBe('dark');
    expect(useSettingsStore.getState().isDarkMode).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#020617'
    );

    store.setThemeMode('light');
    expect(useSettingsStore.getState().themeMode).toBe('light');
    expect(useSettingsStore.getState().isDarkMode).toBe(false);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe(
      '#ffffff'
    );
  });

  it('cycles light -> calm -> dark -> light and preserves toggleDarkMode compatibility', () => {
    const store = useSettingsStore.getState();

    store.cycleThemeMode();
    expect(useSettingsStore.getState().themeMode).toBe('calm');
    store.cycleThemeMode();
    expect(useSettingsStore.getState().themeMode).toBe('dark');
    store.cycleThemeMode();
    expect(useSettingsStore.getState().themeMode).toBe('light');

    store.toggleDarkMode();
    expect(useSettingsStore.getState().themeMode).toBe('dark');
    expect(useSettingsStore.getState().isDarkMode).toBe(true);

    store.toggleDarkMode();
    expect(useSettingsStore.getState().themeMode).toBe('light');
    expect(useSettingsStore.getState().isDarkMode).toBe(false);
  });

  it('migrates persisted v3 binary dark state seamlessly to v4 themeMode', () => {
    const persistOpts = (useSettingsStore as any).persist.getOptions();
    expect(persistOpts.version).toBe(4);

    const darkMigrated = persistOpts.migrate({ isDarkMode: true, isSoundEnabled: false }, 3);
    expect(darkMigrated.themeMode).toBe('dark');
    expect(darkMigrated.isDarkMode).toBe(true);
    expect(darkMigrated.isSoundEnabled).toBe(false);

    const lightMigrated = persistOpts.migrate({ isDarkMode: false }, 3);
    expect(lightMigrated.themeMode).toBe('light');
    expect(lightMigrated.isDarkMode).toBe(false);
  });

  it('syncs theme updates arriving via cross-tab storage event', () => {
    useSettingsStore.getState().setThemeMode('light');

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'mindflow-settings',
        newValue: JSON.stringify({ state: { themeMode: 'calm', isDarkMode: false }, version: 4 }),
      })
    );

    expect(useSettingsStore.getState().themeMode).toBe('calm');
    expect(document.documentElement.getAttribute('data-theme')).toBe('calm');
  });

  it('preserves saved calm theme in ThemeAndBrandingInjector and restores after scoped preview', () => {
    localStorage.setItem(
      'mindflow-settings',
      JSON.stringify({ state: { themeMode: 'calm', isDarkMode: false }, version: 4 })
    );
    useSettingsStore.setState({ themeMode: 'calm', isDarkMode: false });
    applyThemeToDom('calm');

    const { unmount } = render(
      <ThemeAndBrandingInjector>
        <div data-testid="child">ok</div>
      </ThemeAndBrandingInjector>
    );

    expect(document.documentElement.getAttribute('data-theme')).toBe('calm');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    // Scoped Branding preview must NOT clobber user's Calm theme
    act(() => {
      useAppConfigStore.setState({
        isPreviewing: true,
        previewConfig: { branding: { appName: 'Preview MF' } } as any,
      });
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('calm');

    // Scoped Theme preview switches DOM transiently WITHOUT mutating saved store
    act(() => {
      useAppConfigStore.setState({
        isPreviewing: true,
        previewConfig: { theme: { mode: 'dark', primaryColor: '#4f46e5', fontFamily: 'sans' } } as any,
      });
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(useSettingsStore.getState().themeMode).toBe('calm');

    // Exiting preview restores user's Calm theme immediately
    act(() => {
      useAppConfigStore.setState({
        isPreviewing: false,
        previewConfig: null,
      });
    });
    expect(document.documentElement.getAttribute('data-theme')).toBe('calm');
    expect(useSettingsStore.getState().themeMode).toBe('calm');

    unmount();
  });

  it('keeps brand-new users on OS default when no mindflow-settings key exists', () => {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: query === '(prefers-color-scheme: dark)',
        media: query,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    render(
      <ThemeAndBrandingInjector>
        <div>new-user</div>
      </ThemeAndBrandingInjector>
    );

    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(useSettingsStore.getState().themeMode).toBe('dark');
  });

  it('renders accessible 3-way segmented ThemeModeControl with click & keyboard navigation', () => {
    render(<ThemeModeControl variant="segmented" />);

    const lightBtn = screen.getByTestId('theme-mode-option-light');
    const calmBtn = screen.getByTestId('theme-mode-option-calm');
    const darkBtn = screen.getByTestId('theme-mode-option-dark');

    expect(screen.getByRole('radiogroup', { name: 'Color theme' })).toBeTruthy();
    expect(lightBtn.getAttribute('aria-checked')).toBe('true');

    fireEvent.click(calmBtn);
    expect(calmBtn.getAttribute('aria-checked')).toBe('true');
    expect(useSettingsStore.getState().themeMode).toBe('calm');

    fireEvent.keyDown(calmBtn, { key: 'ArrowRight' });
    expect(darkBtn.getAttribute('aria-checked')).toBe('true');
    expect(useSettingsStore.getState().themeMode).toBe('dark');

    fireEvent.keyDown(darkBtn, { key: 'ArrowRight' });
    expect(lightBtn.getAttribute('aria-checked')).toBe('true');
    expect(useSettingsStore.getState().themeMode).toBe('light');
  });

  it('renders compact ThemeModeControl cycling Light -> Calm -> Dark -> Light', () => {
    render(<ThemeModeControl variant="compact" />);
    const btn = screen.getByTestId('theme-mode-compact-btn');

    expect(btn.getAttribute('data-theme-mode')).toBe('light');
    fireEvent.click(btn);
    expect(btn.getAttribute('data-theme-mode')).toBe('calm');
    fireEvent.click(btn);
    expect(btn.getAttribute('data-theme-mode')).toBe('dark');
    fireEvent.click(btn);
    expect(btn.getAttribute('data-theme-mode')).toBe('light');
  });

  it('does not crash when rendered against a legacy partial store mock', () => {
    const legacyToggle = vi.fn();
    const prev = useSettingsStore.getState();
    const snapshot = {
      themeMode: prev.themeMode,
      setThemeMode: prev.setThemeMode,
      cycleThemeMode: prev.cycleThemeMode,
      isDarkMode: prev.isDarkMode,
      toggleDarkMode: prev.toggleDarkMode,
    };

    try {
      useSettingsStore.setState({
        themeMode: undefined as any,
        setThemeMode: undefined as any,
        cycleThemeMode: undefined as any,
        isDarkMode: false,
        toggleDarkMode: legacyToggle,
      } as any);

      render(<ThemeModeControl variant="compact" />);
      fireEvent.click(screen.getByTestId('theme-mode-compact-btn'));
      expect(legacyToggle).toHaveBeenCalledTimes(1);
    } finally {
      useSettingsStore.setState(snapshot);
    }
  });
});
