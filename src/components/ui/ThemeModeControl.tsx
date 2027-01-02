import React, { useRef } from 'react';
import { BookOpen, Moon, Sun } from 'lucide-react';
import {
  getNextThemeMode,
  useSettingsStore,
  type AppThemeMode,
  type SettingsState,
} from '@/stores/useSettingsStore';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';

export interface ThemeModeControlProps {
  /** `segmented` for deliberate settings surfaces; `compact` for space-constrained headers. */
  variant?: 'segmented' | 'compact';
  className?: string;
}

const THEME_OPTIONS: ReadonlyArray<{
  id: AppThemeMode;
  label: string;
  title: string;
}> = [
  { id: 'light', label: 'Light', title: 'Light Mode' },
  { id: 'calm', label: 'Calm', title: 'Calm Warm Paper Mode' },
  { id: 'dark', label: 'Dark', title: 'Dark Mode' },
];

const THEME_LABEL_MAP: Record<AppThemeMode, string> = {
  light: 'Light',
  calm: 'Calm (Warm Paper)',
  dark: 'Dark',
};

/**
 * Single authoritative theme selector across MindFlow (`light` | `calm` | `dark`).
 * Includes defensive fallback for legacy unit-test mocks exposing only `{ isDarkMode, toggleDarkMode }`.
 */
export const ThemeModeControl: React.FC<ThemeModeControlProps> = ({
  variant = 'segmented',
  className,
}) => {
  const store = useSettingsStore() as Partial<SettingsState>;
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeMode: AppThemeMode =
    store.themeMode === 'light' || store.themeMode === 'calm' || store.themeMode === 'dark'
      ? store.themeMode
      : store.isDarkMode
        ? 'dark'
        : 'light';

  const selectMode = (mode: AppThemeMode, event?: React.MouseEvent | React.KeyboardEvent) => {
    if (typeof store.setThemeMode === 'function') {
      store.setThemeMode(mode, event);
    } else if (typeof store.toggleDarkMode === 'function') {
      store.toggleDarkMode(event);
    }
  };

  const handleCycle = (event: React.MouseEvent<HTMLButtonElement>) => {
    triggerHaptic('light');
    if (typeof store.cycleThemeMode === 'function') {
      store.cycleThemeMode(event);
    } else if (typeof store.setThemeMode === 'function') {
      store.setThemeMode(getNextThemeMode(activeMode), event);
    } else if (typeof store.toggleDarkMode === 'function') {
      store.toggleDarkMode(event);
    }
  };

  if (variant === 'compact') {
    const nextMode = getNextThemeMode(activeMode);
    const ariaLabel = `Theme: ${THEME_LABEL_MAP[activeMode]}. Switch to ${THEME_LABEL_MAP[nextMode]}`;

    return (
      <button
        type="button"
        data-testid="theme-mode-compact-btn"
        data-theme-mode={activeMode}
        onClick={handleCycle}
        aria-label={ariaLabel}
        title={ariaLabel}
        className={cn(
          'min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
          activeMode === 'calm'
            ? 'bg-[#f3ecdf] text-[#694a1f] border border-[#c8b89d] hover:bg-[#efe8da]'
            : activeMode === 'dark'
              ? 'text-indigo-300 hover:bg-slate-800 border border-transparent'
              : 'text-amber-600 hover:bg-slate-100 border border-transparent',
          className
        )}
      >
        {activeMode === 'dark' ? (
          <Moon className="w-5 h-5" aria-hidden="true" />
        ) : activeMode === 'calm' ? (
          <BookOpen className="w-5 h-5" aria-hidden="true" />
        ) : (
          <Sun className="w-5 h-5" aria-hidden="true" />
        )}
      </button>
    );
  }

  const handleRadioKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
    let targetIndex = -1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      targetIndex = (currentIndex + 1) % THEME_OPTIONS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      targetIndex = (currentIndex - 1 + THEME_OPTIONS.length) % THEME_OPTIONS.length;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = THEME_OPTIONS.length - 1;
    }

    if (targetIndex < 0) return;
    event.preventDefault();
    triggerHaptic('selection');
    const nextOption = THEME_OPTIONS[targetIndex];
    buttonRefs.current[targetIndex]?.focus();
    selectMode(nextOption.id, event);
  };

  return (
    <div
      role="radiogroup"
      aria-label="Color theme"
      data-testid="theme-mode-segmented"
      data-theme-mode={activeMode}
      className={cn(
        'grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100 dark:bg-slate-900/75 calm:bg-[#efe8da] border border-slate-200/90 dark:border-slate-800 calm:border-[#d2c5ae]',
        className
      )}
    >
      {THEME_OPTIONS.map((opt, idx) => {
        const isActive = activeMode === opt.id;
        return (
          <button
            key={opt.id}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={isActive}
            tabIndex={isActive ? 0 : -1}
            data-testid={`theme-mode-option-${opt.id}`}
            title={opt.title}
            onClick={(e) => {
              triggerHaptic('selection');
              selectMode(opt.id, e);
            }}
            onKeyDown={(e) => handleRadioKeyDown(e, idx)}
            className={cn(
              'min-h-[44px] px-2.5 rounded-xl flex items-center justify-center gap-1.5 text-sm font-semibold transition-all active:scale-95 touch-manipulation cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500',
              isActive
                ? opt.id === 'calm'
                  ? 'bg-[#fffdf9] text-[#2b2318] border border-[#c8b89d] shadow-sm'
                  : opt.id === 'dark'
                    ? 'bg-slate-800 text-slate-50 border border-slate-700 shadow-sm'
                    : 'bg-white text-slate-900 border border-slate-200/90 shadow-sm'
                : 'border border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 calm:text-[#594b38] calm:hover:text-[#2b2318]'
            )}
          >
            {opt.id === 'light' && (
              <Sun
                className={cn('w-4 h-4 shrink-0', isActive ? 'text-amber-500' : 'opacity-80')}
                aria-hidden="true"
              />
            )}
            {opt.id === 'calm' && (
              <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
                <BookOpen
                  className={cn('w-4 h-4', isActive ? 'text-[#7c4d12]' : 'opacity-80')}
                />
                <span className="w-2 h-2 rounded-full bg-[#f6f1e7] border border-[#b49f7f]" />
              </span>
            )}
            {opt.id === 'dark' && (
              <Moon
                className={cn('w-4 h-4 shrink-0', isActive ? 'text-indigo-300' : 'opacity-80')}
                aria-hidden="true"
              />
            )}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
};
