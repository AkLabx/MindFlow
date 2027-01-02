import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { Capacitor } from '@capacitor/core';

export type PreferredLanguageMode = 'en' | 'hi' | 'bilingual';
export type AppThemeMode = 'light' | 'calm' | 'dark';

export const THEME_MODE_ORDER: readonly AppThemeMode[] = ['light', 'calm', 'dark'];

export function normalizeAppThemeMode(raw: unknown, fallbackDark = false): AppThemeMode {
  if (raw === 'light' || raw === 'calm' || raw === 'dark') {
    return raw;
  }
  return fallbackDark ? 'dark' : 'light';
}

export function getNextThemeMode(current: AppThemeMode): AppThemeMode {
  const idx = THEME_MODE_ORDER.indexOf(current);
  return THEME_MODE_ORDER[(idx + 1) % THEME_MODE_ORDER.length];
}

function getThemeChromeColor(themeMode: AppThemeMode): string {
  if (themeMode === 'dark') return '#020617';
  if (themeMode === 'calm') return '#f6f1e7';
  return '#ffffff';
}

/**
 * Syncs <meta name="theme-color">, <meta name="color-scheme">, and native Android Capacitor StatusBar
 * to match the active theme mode (`light` | `calm` | `dark`).
 */
export function syncSystemThemeChrome(themeModeOrIsDark: AppThemeMode | boolean): void {
  const themeMode: AppThemeMode =
    typeof themeModeOrIsDark === 'boolean'
      ? themeModeOrIsDark
        ? 'dark'
        : 'light'
      : normalizeAppThemeMode(themeModeOrIsDark);
  const isDark = themeMode === 'dark';
  const color = getThemeChromeColor(themeMode);

  if (typeof document !== 'undefined') {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = color;

    let colorSchemeMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (colorSchemeMeta) {
      colorSchemeMeta.content = isDark ? 'dark' : 'light';
    }
  }

  if (Capacitor.isNativePlatform()) {
    import('@capacitor/status-bar')
      .then(({ StatusBar, Style }) => {
        StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});
        StatusBar.setBackgroundColor({ color }).catch(() => {});
      })
      .catch(() => {});
  }
}

/**
 * Single authoritative DOM writer for MindFlow's tri-state theme contract.
 * Keeps `data-theme`, Tailwind `.dark` class, CSS `color-scheme`, meta tags, and Android StatusBar synced.
 */
export function applyThemeToDom(themeMode: AppThemeMode): void {
  const normalized = normalizeAppThemeMode(themeMode);
  const isDark = normalized === 'dark';

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', normalized);
    root.classList.toggle('dark', isDark);
    root.style.colorScheme = isDark ? 'dark' : 'light';
  }

  syncSystemThemeChrome(normalized);
}

function runThemeTransition(event: any, commit: () => void): void {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (
    typeof document === 'undefined' ||
    !(document as any).startViewTransition ||
    prefersReducedMotion ||
    !event
  ) {
    commit();
    return;
  }

  let x = 0;
  let y = 0;
  if (event.clientX !== undefined && event.clientY !== undefined) {
    x = event.clientX;
    y = event.clientY;
  } else if (event.touches && event.touches.length > 0) {
    x = event.touches[0].clientX;
    y = event.touches[0].clientY;
  } else if (event.nativeEvent && event.nativeEvent.clientX !== undefined) {
    x = event.nativeEvent.clientX;
    y = event.nativeEvent.clientY;
  } else {
    x = window.innerWidth / 2;
    y = window.innerHeight / 2;
  }

  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const transition = (document as any).startViewTransition(() => {
    commit();
  });

  transition.ready
    ?.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 500,
          easing: 'ease-in-out',
          pseudoElement: '::view-transition-new(root)',
        }
      );
    })
    .catch(() => {});
}

export interface SettingsState {
  themeMode: AppThemeMode;
  isDarkMode: boolean;
  setThemeMode: (mode: AppThemeMode, event?: React.MouseEvent | React.TouchEvent | Event | any) => void;
  cycleThemeMode: (event?: React.MouseEvent | React.TouchEvent | Event | any) => void;
  toggleDarkMode: (event?: React.MouseEvent | React.TouchEvent | Event | any) => void;
  isSoundEnabled: boolean;
  toggleSound: () => void;
  isHapticEnabled: boolean;
  toggleHaptics: () => void;
  areBgAnimationsEnabled: boolean;
  toggleBgAnimations: () => void;
  learningZoomLevel: number;
  setLearningZoomLevel: (level: number) => void;
  cbtZoomScale: number;
  setCbtZoomScale: (scale: number) => void;
  preferredLanguageMode: PreferredLanguageMode;
  setPreferredLanguageMode: (mode: PreferredLanguageMode) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      // Default values (aligning with previous useLocalStorageState defaults)
      themeMode: 'light',
      isDarkMode: false,
      isSoundEnabled: true,
      isHapticEnabled: true,
      areBgAnimationsEnabled: false,
      learningZoomLevel: 0.8,
      cbtZoomScale: 1,
      preferredLanguageMode: 'bilingual',

      setThemeMode: (mode: AppThemeMode, event?: any) => {
        const nextMode = normalizeAppThemeMode(mode);
        const currentMode = normalizeAppThemeMode(get().themeMode, get().isDarkMode);
        if (nextMode === currentMode) {
          applyThemeToDom(nextMode);
          return;
        }

        const commit = () => {
          applyThemeToDom(nextMode);
          set({ themeMode: nextMode, isDarkMode: nextMode === 'dark' });
        };

        runThemeTransition(event, commit);
      },

      cycleThemeMode: (event?: any) => {
        const currentMode = normalizeAppThemeMode(get().themeMode, get().isDarkMode);
        get().setThemeMode(getNextThemeMode(currentMode), event);
      },

      toggleDarkMode: (event?: any) => {
        const { isDarkMode } = get();
        const nextMode: AppThemeMode = isDarkMode ? 'light' : 'dark';
        get().setThemeMode(nextMode, event);
      },

      toggleSound: () => set((state) => ({ isSoundEnabled: !state.isSoundEnabled })),

      toggleHaptics: () => {
        const { isHapticEnabled } = get();
        const willBeEnabled = !isHapticEnabled;
        set({ isHapticEnabled: willBeEnabled });
        if (navigator.vibrate && willBeEnabled) {
          navigator.vibrate(50);
        }
      },

      toggleBgAnimations: () => {
        const { areBgAnimationsEnabled } = get();
        const willBeEnabled = !areBgAnimationsEnabled;
        if (willBeEnabled) {
          document.body.classList.add('background-animated');
        } else {
          document.body.classList.remove('background-animated');
        }
        set({ areBgAnimationsEnabled: willBeEnabled });
      },

      setLearningZoomLevel: (level: number) => {
        const clamped = Math.max(0.7, Math.min(1.6, Number(level.toFixed(2))));
        set({ learningZoomLevel: clamped });
      },

      setCbtZoomScale: (scale: number) => {
        const clamped = Math.max(0.85, Math.min(1.4, Number(scale.toFixed(2))));
        set({ cbtZoomScale: clamped });
      },

      setPreferredLanguageMode: (mode: PreferredLanguageMode) => {
        set({ preferredLanguageMode: mode });
      },
    }),
    {
      name: 'mindflow-settings', // Unique name for localStorage
      storage: createJSONStorage(() => localStorage),
      // Sync initial hydrated state with DOM attributes, classes, and system chrome
      onRehydrateStorage: () => (state) => {
        if (state) {
          const resolvedMode = normalizeAppThemeMode(state.themeMode, state.isDarkMode);
          applyThemeToDom(resolvedMode);
          if (state.areBgAnimationsEnabled) {
            document.body.classList.add('background-animated');
          } else {
            document.body.classList.remove('background-animated');
          }
        }
      },
      // Migrate old localStorage keys and binary v3 state seamlessly to v4 tri-state themeMode
      version: 4,
      migrate: (persistedState: any, version: number) => {
        let state: Record<string, any> =
          persistedState && typeof persistedState === 'object' ? { ...persistedState } : {};

        if (version === 0) {
          const oldDarkMode = localStorage.getItem('mindflow_settings_v1_darkMode');
          const oldSound = localStorage.getItem('soundEnabled');
          const oldHaptics = localStorage.getItem('hapticsEnabled');
          const oldAnimations = localStorage.getItem('bgAnimationsEnabled');

          state = {
            isDarkMode: oldDarkMode ? JSON.parse(oldDarkMode) : false,
            isSoundEnabled: oldSound ? JSON.parse(oldSound) : true,
            isHapticEnabled: oldHaptics ? JSON.parse(oldHaptics) : true,
            areBgAnimationsEnabled: oldAnimations ? JSON.parse(oldAnimations) : false,
            learningZoomLevel: 0.8,
            cbtZoomScale: 1,
            preferredLanguageMode: 'bilingual',
          };
        } else if (version === 1) {
          state = {
            ...state,
            areBgAnimationsEnabled: false,
            learningZoomLevel: 0.8,
            cbtZoomScale: 1,
            preferredLanguageMode: 'bilingual',
          };
        } else if (version === 2) {
          state = {
            learningZoomLevel: 0.8,
            cbtZoomScale: 1,
            preferredLanguageMode: 'bilingual',
            ...state,
          };
        }

        if (version < 4) {
          const themeMode = normalizeAppThemeMode(state.themeMode, Boolean(state.isDarkMode));
          state = {
            ...state,
            themeMode,
            isDarkMode: themeMode === 'dark',
          };
        }

        return state as SettingsState;
      },
    }
  )
);

// Cross-tab theme sync (MWG dark-mode-toggle): reflects changes made in another tab immediately
if (typeof window !== 'undefined' && !(window as any).__mindflowThemeStorageListenerAttached) {
  (window as any).__mindflowThemeStorageListenerAttached = true;
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key !== 'mindflow-settings' || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue);
      const st = parsed?.state ?? parsed;
      const nextMode = normalizeAppThemeMode(st?.themeMode, Boolean(st?.isDarkMode));
      const current = useSettingsStore.getState();
      if (nextMode !== current.themeMode || (nextMode === 'dark') !== current.isDarkMode) {
        applyThemeToDom(nextMode);
        useSettingsStore.setState({ themeMode: nextMode, isDarkMode: nextMode === 'dark' });
      }
    } catch {
      // Ignore malformed external storage payloads
    }
  });
}
