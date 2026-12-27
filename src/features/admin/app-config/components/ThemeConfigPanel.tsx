import React, { useEffect, useId, useMemo, useState } from 'react';
import { Play, Loader2, RefreshCw } from 'lucide-react';
import { ThemeConfig, useAppConfigStore } from '@/stores/useAppConfigStore';
import {
  getContrastRatioAgainstWhite,
  isValidHexColor,
  normalizeFontFamily,
} from '@/config/remoteConfigSchema';
import { useNotificationStore } from '@/stores/useNotificationStore';

export interface ThemeConfigPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

export const ThemeConfigPanel: React.FC<ThemeConfigPanelProps> = ({ onDirtyChange }) => {
  const { config, updateConfig, startPreview, isLoading } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  const colorModeId = useId();
  const typographyId = useId();
  const colorPickerId = useId();
  const hexInputId = useId();

  const [theme, setTheme] = useState<ThemeConfig>(config.theme);
  const [hasRemoteUpdateWhileDirty, setHasRemoteUpdateWhileDirty] = useState(false);

  const savedSnapshot = useMemo(
    () =>
      JSON.stringify({
        mode: config.theme.mode,
        primaryColor: config.theme.primaryColor,
        fontFamily: normalizeFontFamily(config.theme.fontFamily),
        festiveAccent: Boolean(config.theme.festiveAccent),
      }),
    [config.theme.mode, config.theme.primaryColor, config.theme.fontFamily, config.theme.festiveAccent]
  );

  const [syncedSnapshot, setSyncedSnapshot] = useState(savedSnapshot);

  const draftSnapshot = useMemo(
    () =>
      JSON.stringify({
        mode: theme.mode,
        primaryColor: theme.primaryColor,
        fontFamily: normalizeFontFamily(theme.fontFamily),
        festiveAccent: Boolean(theme.festiveAccent),
      }),
    [theme.mode, theme.primaryColor, theme.fontFamily, theme.festiveAccent]
  );

  const isDirty = draftSnapshot !== syncedSnapshot;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  useEffect(() => {
    if (savedSnapshot === syncedSnapshot) return;
    if (draftSnapshot === syncedSnapshot || draftSnapshot === savedSnapshot) {
      setTheme({
        ...config.theme,
        fontFamily: normalizeFontFamily(config.theme.fontFamily),
      });
      setSyncedSnapshot(savedSnapshot);
      setHasRemoteUpdateWhileDirty(false);
    } else {
      setHasRemoteUpdateWhileDirty(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSnapshot]);

  const handleReloadLatest = () => {
    setTheme({
      ...config.theme,
      fontFamily: normalizeFontFamily(config.theme.fontFamily),
    });
    setSyncedSnapshot(savedSnapshot);
    setHasRemoteUpdateWhileDirty(false);
  };

  const handleSave = async () => {
    try {
      await updateConfig('theme', {
        ...theme,
        fontFamily: normalizeFontFamily(theme.fontFamily),
      });
      setSyncedSnapshot(draftSnapshot);
      setHasRemoteUpdateWhileDirty(false);
      showToast({ title: 'Saved', message: 'Theme config updated remotely', variant: 'success' });
    } catch {
      showToast({ title: 'Error', message: 'Failed to update config', variant: 'error' });
    }
  };

  const handlePreview = () => {
    startPreview({
      theme: {
        ...theme,
        fontFamily: normalizeFontFamily(theme.fontFamily),
      },
    });
  };

  const handleReset = () => {
    setTheme({
      mode: 'system',
      primaryColor: '#4f46e5',
      fontFamily: 'sans',
      festiveAccent: false,
    });
  };

  const contrastRatio = useMemo(
    () => (isValidHexColor(theme.primaryColor) ? getContrastRatioAgainstWhite(theme.primaryColor) : null),
    [theme.primaryColor]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100">Theme Configuration</h3>
        <button
          type="button"
          onClick={handleReset}
          className="min-h-[44px] px-3 rounded-xl text-sm font-medium text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 underline active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          Reset to defaults
        </button>
      </div>

      {hasRemoteUpdateWhileDirty && isDirty && (
        <div
          role="status"
          className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <span>Remote theme settings updated while you were editing. Your local draft is preserved.</span>
          <button
            type="button"
            onClick={handleReloadLatest}
            className="min-h-[44px] px-3 rounded-lg font-bold bg-amber-200/80 dark:bg-amber-900/60 hover:bg-amber-300 dark:hover:bg-amber-800 flex items-center gap-1.5 active:scale-95 transition-all"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Reload latest
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50 dark:bg-slate-800/50 p-5 sm:p-6 rounded-2xl border border-slate-100 dark:border-slate-800">
        <div>
          <label
            htmlFor={colorModeId}
            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Color Mode (Default)
          </label>
          <select
            id={colorModeId}
            name="themeColorMode"
            value={theme.mode}
            onChange={(e) => setTheme({ ...theme, mode: e.target.value as ThemeConfig['mode'] })}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
          >
            <option value="system">System Preference</option>
            <option value="light">Force Light Mode</option>
            <option value="dark">Force Dark Mode</option>
          </select>
        </div>
        <div>
          <label
            htmlFor={typographyId}
            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Typography
          </label>
          <select
            id={typographyId}
            name="themeFontFamily"
            value={normalizeFontFamily(theme.fontFamily)}
            onChange={(e) => setTheme({ ...theme, fontFamily: normalizeFontFamily(e.target.value) })}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
          >
            <option value="sans">System Default (Inter)</option>
            <option value="poppins">Modern (Poppins)</option>
            <option value="hindi">Devanagari (Hindi)</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
            <label
              htmlFor={hexInputId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Primary Accent Color
            </label>
            {contrastRatio !== null && (
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                  contrastRatio >= 4.5
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                }`}
              >
                Contrast vs white: {contrastRatio}:1 {contrastRatio >= 4.5 ? '(AA)' : '(Low)'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <label htmlFor={colorPickerId} className="sr-only">
              Pick primary accent color
            </label>
            <input
              id={colorPickerId}
              name="themePrimaryColorPicker"
              type="color"
              value={isValidHexColor(theme.primaryColor) ? theme.primaryColor : '#4f46e5'}
              onChange={(e) => setTheme({ ...theme, primaryColor: e.target.value })}
              className="w-12 h-12 rounded-xl cursor-pointer border border-slate-200 dark:border-slate-700 p-0.5 bg-white dark:bg-slate-900 shrink-0"
            />
            <input
              id={hexInputId}
              name="themePrimaryColorHex"
              type="text"
              value={theme.primaryColor}
              onChange={(e) => setTheme({ ...theme, primaryColor: e.target.value })}
              className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 font-mono focus:ring-2 focus:ring-indigo-500"
              placeholder="#4f46e5"
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
        {isDirty && (
          <button
            type="button"
            onClick={handleReloadLatest}
            className="min-h-[44px] px-4 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all touch-manipulation cursor-pointer"
          >
            Discard Draft
          </button>
        )}
        <button
          type="button"
          onClick={handlePreview}
          className="min-h-[44px] px-5 rounded-xl font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          <Play className="w-4 h-4" aria-hidden="true" /> Live Preview
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={isLoading}
          className="min-h-[44px] px-6 rounded-xl font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          Publish Config
        </button>
      </div>
    </div>
  );
};
