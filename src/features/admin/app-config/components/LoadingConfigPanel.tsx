import React, { useEffect, useId, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { BrandSpinner } from '@/components/brand';

export interface LoadingConfigPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

export const LoadingConfigPanel: React.FC<LoadingConfigPanelProps> = ({ onDirtyChange }) => {
  const { config, updateConfig, isLoading } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  const emblemToggleId = useId();

  const [speed, setSpeed] = useState<'normal' | 'snappy' | 'relaxed'>(config.loading?.speed || 'normal');
  const [showEmblem, setShowEmblem] = useState<boolean>(config.loading?.showEmblem !== false);
  const [activeVariant, setActiveVariant] = useState<'synaptic' | 'morphing'>(
    (config.loading?.activeVariant as 'synaptic' | 'morphing') || 'synaptic'
  );
  const [hasRemoteUpdateWhileDirty, setHasRemoteUpdateWhileDirty] = useState(false);

  const savedSnapshot = useMemo(
    () =>
      JSON.stringify({
        activeVariant: (config.loading?.activeVariant as 'synaptic' | 'morphing') || 'synaptic',
        speed: config.loading?.speed || 'normal',
        showEmblem: config.loading?.showEmblem !== false,
      }),
    [config.loading?.activeVariant, config.loading?.speed, config.loading?.showEmblem]
  );

  const [syncedSnapshot, setSyncedSnapshot] = useState(savedSnapshot);

  const draftSnapshot = useMemo(
    () =>
      JSON.stringify({
        activeVariant,
        speed,
        showEmblem,
      }),
    [activeVariant, speed, showEmblem]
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
      setSpeed(config.loading?.speed || 'normal');
      setShowEmblem(config.loading?.showEmblem !== false);
      setActiveVariant((config.loading?.activeVariant as 'synaptic' | 'morphing') || 'synaptic');
      setSyncedSnapshot(savedSnapshot);
      setHasRemoteUpdateWhileDirty(false);
    } else {
      setHasRemoteUpdateWhileDirty(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSnapshot]);

  const handleReloadLatest = () => {
    setSpeed(config.loading?.speed || 'normal');
    setShowEmblem(config.loading?.showEmblem !== false);
    setActiveVariant((config.loading?.activeVariant as 'synaptic' | 'morphing') || 'synaptic');
    setSyncedSnapshot(savedSnapshot);
    setHasRemoteUpdateWhileDirty(false);
  };

  const handleSave = async () => {
    try {
      await updateConfig('loading', {
        activeVariant,
        speed,
        showEmblem,
      });
      setSyncedSnapshot(draftSnapshot);
      setHasRemoteUpdateWhileDirty(false);
      showToast({
        title: 'Saved',
        message: 'Loading spinner configuration updated remotely',
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Error',
        message: 'Failed to update loading configuration',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100">Loading & Motion System</h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Configure signature brand halo animations, compact morphing rings, inline button loaders, and pulse transitions.
          </p>
        </div>
      </div>

      {hasRemoteUpdateWhileDirty && isDirty && (
        <div
          role="status"
          className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <span>Remote loading settings updated while you were editing. Your local draft is preserved.</span>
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

      {/* Live Previews - 4 Variants */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          className={`p-5 rounded-2xl border flex flex-col items-center justify-between text-center transition-all ${
            activeVariant === 'synaptic'
              ? 'bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-500/50 shadow-sm'
              : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center gap-2 mb-4">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">1. Halo Ring</span>
            {activeVariant === 'synaptic' && (
              <span className="px-1.5 py-0.5 text-[10px] font-black rounded-md bg-indigo-600 text-white uppercase">
                Active
              </span>
            )}
          </div>
          <div className="py-4">
            <BrandSpinner variant="synaptic" size="md" speed={speed} showEmblem={showEmblem} />
          </div>
          <span className="text-[11px] text-slate-500 mt-2">Orbital glowing halo for immersive transitions</span>
        </div>

        <div
          className={`p-5 rounded-2xl border flex flex-col items-center justify-between text-center transition-all ${
            activeVariant === 'morphing'
              ? 'bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-500/50 shadow-sm'
              : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center gap-2 mb-4">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">2. Morphing Synapse</span>
            {activeVariant === 'morphing' && (
              <span className="px-1.5 py-0.5 text-[10px] font-black rounded-md bg-indigo-600 text-white uppercase">
                Active
              </span>
            )}
          </div>
          <div className="py-4 flex items-center justify-center gap-4">
            <BrandSpinner variant="morphing" size="sm" speed={speed} showEmblem={showEmblem} />
            <BrandSpinner variant="morphing" size="md" speed={speed} showEmblem={showEmblem} />
          </div>
          <span className="text-[11px] text-slate-500 mt-2">Ultra-compact morphing ring that fits anywhere</span>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-col items-center justify-between text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-4">3. Inline Arc</span>
          <div className="py-3 flex flex-col gap-2 items-center w-full">
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              className="w-full py-2 bg-indigo-600 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-sm pointer-events-none"
            >
              <BrandSpinner variant="inline" size="xs" />
              <span>Authenticating...</span>
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              className="w-full py-2 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shadow-sm pointer-events-none"
            >
              <BrandSpinner variant="inline" size="xs" />
              <span>Saving Quiz...</span>
            </button>
          </div>
          <span className="text-[11px] text-slate-500 mt-2">Single-stroke arc inheriting text color</span>
        </div>

        <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-col items-center justify-between text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-4">4. Neural Skeleton</span>
          <div className="w-full space-y-2 py-4">
            <BrandSpinner variant="skeleton" className="h-4 w-3/4 mx-auto rounded-md" />
            <BrandSpinner variant="skeleton" className="h-8 w-full rounded-xl" />
            <BrandSpinner variant="skeleton" className="h-3 w-1/2 mx-auto rounded-md" />
          </div>
          <span className="text-[11px] text-slate-500 mt-2">Content-aware placeholder shimmer</span>
        </div>
      </div>

      {/* Control Options */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 bg-slate-50 dark:bg-slate-800/50 p-5 sm:p-6 rounded-2xl border border-slate-100 dark:border-slate-800">
        <div>
          <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
            Active App-Wide Spinner
          </span>
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'synaptic', label: 'Halo Ring', desc: 'Full-screen & cards' },
              { id: 'morphing', label: 'Morphing Synapse', desc: 'Ultra-compact' },
            ].map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={activeVariant === v.id}
                onClick={() => setActiveVariant(v.id as 'synaptic' | 'morphing')}
                className={`min-h-[44px] py-2 px-3 rounded-xl text-left border transition-all active:scale-95 touch-manipulation cursor-pointer ${
                  activeVariant === v.id
                    ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/20 shadow-sm'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300'
                }`}
              >
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">{v.label}</div>
                <div className="text-[10px] text-slate-500">{v.desc}</div>
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 mt-2">Sets the default loader across all app screens and quizzes.</p>
        </div>

        <div>
          <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
            Rotation & Morph Speed
          </span>
          <div className="grid grid-cols-3 gap-2">
            {(['snappy', 'normal', 'relaxed'] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={speed === s}
                onClick={() => setSpeed(s)}
                className={`min-h-[44px] py-2 px-2 rounded-xl text-xs font-bold capitalize transition-all active:scale-95 touch-manipulation cursor-pointer ${
                  speed === s
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                }`}
              >
                {s === 'snappy' ? 'Snappy' : s === 'normal' ? 'Normal' : 'Relaxed'}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-500 mt-2">Controls duration of the spinning halo and morphing loop.</p>
        </div>

        <div>
          <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
            Center Brain Emblem
          </span>
          <label
            htmlFor={emblemToggleId}
            className="min-h-[44px] flex items-center justify-between p-3 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
          >
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Display Brain Glyph</span>
            <input
              id={emblemToggleId}
              name="loadingShowEmblem"
              type="checkbox"
              checked={showEmblem}
              onChange={(e) => setShowEmblem(e.target.checked)}
              className="toggle-checkbox h-5 w-5 text-indigo-600 rounded"
            />
          </label>
          <p className="text-xs text-slate-500 mt-2">Pulsing smooth brain glyph inside the spinner.</p>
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
          onClick={handleSave}
          disabled={isLoading}
          className="min-h-[44px] px-6 rounded-xl font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2 shadow-md shadow-indigo-500/20 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          {isLoading && <BrandSpinner variant="inline" size="sm" />}
          Publish Config
        </button>
      </div>
    </div>
  );
};
