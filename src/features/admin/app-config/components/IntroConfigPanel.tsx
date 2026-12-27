import React, { useEffect, useId, useMemo, useState } from 'react';
import { Play, Loader2, RefreshCw } from 'lucide-react';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { getAllIntroModules } from '@/features/intro/registry';

export interface IntroConfigPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

export const IntroConfigPanel: React.FC<IntroConfigPanelProps> = ({ onDirtyChange }) => {
  const { config, updateConfig, isLoading, startPreview } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);
  const introModules = useMemo(() => getAllIntroModules(), []);

  const enabledId = useId();
  const durationId = useId();
  const skipDelayId = useId();

  const [activeTab, setActiveTab] = useState(config.intro.active);
  const [duration, setDuration] = useState(config.intro.duration);
  const [skipDelay, setSkipDelay] = useState(config.intro.skipDelay);
  const [enabled, setEnabled] = useState(config.intro.enabled);
  const [hasRemoteUpdateWhileDirty, setHasRemoteUpdateWhileDirty] = useState(false);

  const savedSnapshot = useMemo(
    () =>
      JSON.stringify({
        active: config.intro.active,
        duration: config.intro.duration,
        skipDelay: config.intro.skipDelay,
        enabled: config.intro.enabled,
      }),
    [config.intro.active, config.intro.duration, config.intro.skipDelay, config.intro.enabled]
  );

  const [syncedSnapshot, setSyncedSnapshot] = useState(savedSnapshot);

  const draftSnapshot = useMemo(
    () =>
      JSON.stringify({
        active: activeTab,
        duration,
        skipDelay,
        enabled,
      }),
    [activeTab, duration, skipDelay, enabled]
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

  // Hydrate draft from remote store only when draft has not diverged from last synced baseline
  useEffect(() => {
    if (savedSnapshot === syncedSnapshot) return;
    if (draftSnapshot === syncedSnapshot || draftSnapshot === savedSnapshot) {
      setActiveTab(config.intro.active);
      setDuration(config.intro.duration);
      setSkipDelay(config.intro.skipDelay);
      setEnabled(config.intro.enabled);
      setSyncedSnapshot(savedSnapshot);
      setHasRemoteUpdateWhileDirty(false);
    } else {
      setHasRemoteUpdateWhileDirty(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSnapshot]);

  const handleReloadLatest = () => {
    setActiveTab(config.intro.active);
    setDuration(config.intro.duration);
    setSkipDelay(config.intro.skipDelay);
    setEnabled(config.intro.enabled);
    setSyncedSnapshot(savedSnapshot);
    setHasRemoteUpdateWhileDirty(false);
  };

  const handleSave = async () => {
    try {
      await updateConfig('intro', {
        active: activeTab,
        duration,
        skipDelay,
        enabled,
      });
      setSyncedSnapshot(draftSnapshot);
      setHasRemoteUpdateWhileDirty(false);
      showToast({ title: 'Saved', message: 'Intro config updated remotely', variant: 'success' });
    } catch {
      showToast({ title: 'Error', message: 'Failed to update config', variant: 'error' });
    }
  };

  const handlePreview = () => {
    startPreview({
      intro: {
        active: activeTab,
        duration,
        skipDelay,
        enabled,
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100">Startup Experience</h3>
        <label
          htmlFor={enabledId}
          className="min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 cursor-pointer bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
        >
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Enable Intro</span>
          <input
            id={enabledId}
            name="introEnabled"
            type="checkbox"
            className="toggle-checkbox h-5 w-5 rounded text-indigo-600"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
          />
        </label>
      </div>

      {hasRemoteUpdateWhileDirty && isDirty && (
        <div
          role="status"
          className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <span>Remote intro settings updated while you were editing. Your local draft is preserved.</span>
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

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {introModules.map((mod) => {
          const isSelected = activeTab === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              disabled={!mod.isAvailable}
              aria-pressed={isSelected}
              onClick={() => mod.isAvailable && setActiveTab(mod.id)}
              className={`min-h-[44px] p-4 rounded-xl border-2 text-left transition-all active:scale-95 touch-manipulation ${
                isSelected
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20'
                  : mod.isAvailable
                  ? 'border-slate-200 dark:border-slate-700 hover:border-indigo-300 cursor-pointer bg-white dark:bg-slate-900'
                  : 'border-slate-100 dark:border-slate-800 opacity-60 cursor-not-allowed bg-slate-50 dark:bg-slate-900/50'
              }`}
            >
              <div className="flex justify-between items-start gap-2 mb-2">
                <h4 className="font-bold text-slate-800 dark:text-slate-100">{mod.name}</h4>
                {!mod.isAvailable && (
                  <span className="text-[10px] uppercase font-bold bg-slate-200 dark:bg-slate-700 px-2 py-0.5 rounded text-slate-500 dark:text-slate-400 shrink-0">
                    Soon
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{mod.description}</p>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50 dark:bg-slate-800/50 p-5 sm:p-6 rounded-2xl border border-slate-100 dark:border-slate-800">
        <div>
          <label
            htmlFor={durationId}
            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Duration (ms)
          </label>
          <input
            id={durationId}
            name="introDuration"
            type="number"
            min={500}
            max={6000}
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
          />
          <p className="text-xs text-slate-500 mt-1">Total animation length before continuing (500–6000ms).</p>
        </div>
        <div>
          <label
            htmlFor={skipDelayId}
            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Skip Delay (ms)
          </label>
          <input
            id={skipDelayId}
            name="introSkipDelay"
            type="number"
            min={0}
            max={6000}
            value={skipDelay}
            onChange={(e) => setSkipDelay(Number(e.target.value))}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
          />
          <p className="text-xs text-slate-500 mt-1">When to show the skip button (0 to hide).</p>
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
