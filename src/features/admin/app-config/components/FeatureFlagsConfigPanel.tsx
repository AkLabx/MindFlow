import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Flag,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Shield,
} from 'lucide-react';
import { FeatureFlagRow } from '@/config/remoteConfigSchema';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { evaluateFeatureFlag } from '@/hooks/useFeatureFlag';

export interface FeatureFlagsConfigPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

type FlagFilter = 'all' | 'enabled' | 'disabled' | 'beta' | 'scheduled';

interface FlagDraft {
  is_enabled: boolean;
  admin_only_beta: boolean;
  starts_at: string | null;
  ends_at: string | null;
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function fromDatetimeLocalValue(localVal: string): string | null {
  const trimmed = localVal.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

function extractDraftMap(flags: Record<string, FeatureFlagRow>): Record<string, FlagDraft> {
  const out: Record<string, FlagDraft> = {};
  Object.keys(flags)
    .sort()
    .forEach((key) => {
      const f = flags[key];
      out[key] = {
        is_enabled: Boolean(f.is_enabled),
        admin_only_beta: Boolean(f.admin_only_beta),
        starts_at: f.starts_at ?? null,
        ends_at: f.ends_at ?? null,
      };
    });
  return out;
}

function getEffectiveStatusBadge(draft: FlagDraft, nowMs: number): { label: string; className: string } {
  if (!draft.is_enabled) {
    return {
      label: 'Disabled',
      className: 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200',
    };
  }
  const startMs = draft.starts_at ? Date.parse(draft.starts_at) : NaN;
  const endMs = draft.ends_at ? Date.parse(draft.ends_at) : NaN;
  if (Number.isFinite(startMs) && nowMs < startMs) {
    return {
      label: 'Scheduled',
      className: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
    };
  }
  if (Number.isFinite(endMs) && nowMs >= endMs) {
    return {
      label: 'Expired',
      className: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200',
    };
  }
  const studentVisible = evaluateFeatureFlag(
    {
      flag_key: '_preview',
      display_name: '',
      description: '',
      is_enabled: draft.is_enabled,
      admin_only_beta: draft.admin_only_beta,
      starts_at: draft.starts_at,
      ends_at: draft.ends_at,
      metadata: {},
      updated_at: null,
      updated_by: null,
    },
    { isAdmin: false, nowMs }
  );
  if (studentVisible) {
    return {
      label: 'Live for All',
      className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
    };
  }
  return {
    label: 'Admin Beta Only',
    className: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200',
  };
}

function getWindowError(draft: FlagDraft): string | null {
  if (!draft.starts_at || !draft.ends_at) return null;
  const startMs = Date.parse(draft.starts_at);
  const endMs = Date.parse(draft.ends_at);
  if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs <= startMs) {
    return 'End time must be after start time.';
  }
  return null;
}

export const FeatureFlagsConfigPanel: React.FC<FeatureFlagsConfigPanelProps> = ({
  onDirtyChange,
}) => {
  const { featureFlags, updateFeatureFlag, initializeRuntimeConfig, isLoading } =
    useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  const searchId = useId();
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FlagFilter>('all');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [hasRemoteUpdateWhileDirty, setHasRemoteUpdateWhileDirty] = useState(false);

  const remoteDrafts = useMemo(() => extractDraftMap(featureFlags), [featureFlags]);
  const [drafts, setDrafts] = useState<Record<string, FlagDraft>>(remoteDrafts);
  const savedSnapshot = useMemo(() => JSON.stringify(remoteDrafts), [remoteDrafts]);
  const [syncedSnapshot, setSyncedSnapshot] = useState(savedSnapshot);

  const draftSnapshot = useMemo(() => JSON.stringify(drafts), [drafts]);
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
      setDrafts(remoteDrafts);
      setSyncedSnapshot(savedSnapshot);
      setHasRemoteUpdateWhileDirty(false);
    } else {
      setHasRemoteUpdateWhileDirty(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSnapshot]);

  const syncedDraftsObj = useMemo<Record<string, FlagDraft>>(() => {
    try {
      return JSON.parse(syncedSnapshot);
    } catch {
      return {};
    }
  }, [syncedSnapshot]);

  const dirtyKeys = useMemo(() => {
    return Object.keys(drafts).filter((key) => {
      const current = drafts[key];
      const base = syncedDraftsObj[key];
      return JSON.stringify(current) !== JSON.stringify(base);
    });
  }, [drafts, syncedDraftsObj]);

  const flagRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return Object.values(featureFlags)
      .sort((a, b) => a.flag_key.localeCompare(b.flag_key))
      .filter((row) => {
        const draft = drafts[row.flag_key] ?? row;
        if (q) {
          const haystack = `${row.flag_key} ${row.display_name} ${row.description}`.toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        if (filter === 'enabled') return Boolean(draft.is_enabled);
        if (filter === 'disabled') return !draft.is_enabled;
        if (filter === 'beta') return Boolean(draft.admin_only_beta);
        if (filter === 'scheduled') return Boolean(draft.starts_at || draft.ends_at);
        return true;
      });
  }, [featureFlags, drafts, searchQuery, filter]);

  const handleReloadLatest = () => {
    setDrafts(remoteDrafts);
    setSyncedSnapshot(savedSnapshot);
    setHasRemoteUpdateWhileDirty(false);
  };

  const updateDraftField = (flagKey: string, patch: Partial<FlagDraft>) => {
    setDrafts((prev) => {
      const existing = prev[flagKey] ?? remoteDrafts[flagKey];
      if (!existing) return prev;
      return {
        ...prev,
        [flagKey]: { ...existing, ...patch },
      };
    });
  };

  const handleSaveOne = async (flagKey: string) => {
    const draft = drafts[flagKey];
    if (!draft) return;
    const windowErr = getWindowError(draft);
    if (windowErr) {
      showToast({ title: 'Invalid Schedule', message: `${flagKey}: ${windowErr}`, variant: 'error' });
      return;
    }

    try {
      setSavingKey(flagKey);
      await updateFeatureFlag(flagKey, {
        is_enabled: draft.is_enabled,
        admin_only_beta: draft.admin_only_beta,
        starts_at: draft.starts_at,
        ends_at: draft.ends_at,
      });
      setSyncedSnapshot((prev) => {
        try {
          const parsed = JSON.parse(prev) as Record<string, FlagDraft>;
          parsed[flagKey] = draft;
          return JSON.stringify(
            Object.fromEntries(Object.keys(parsed).sort().map((k) => [k, parsed[k]]))
          );
        } catch {
          return prev;
        }
      });
      showToast({ title: 'Flag Updated', message: `Saved "${flagKey}".`, variant: 'success' });
    } catch {
      showToast({ title: 'Save Failed', message: `Could not update "${flagKey}".`, variant: 'error' });
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveAll = async () => {
    if (dirtyKeys.length === 0) return;
    for (const key of dirtyKeys) {
      const err = getWindowError(drafts[key]);
      if (err) {
        showToast({ title: 'Invalid Schedule', message: `${key}: ${err}`, variant: 'error' });
        return;
      }
    }

    try {
      setSavingAll(true);
      for (const key of dirtyKeys) {
        const draft = drafts[key];
        await updateFeatureFlag(key, {
          is_enabled: draft.is_enabled,
          admin_only_beta: draft.admin_only_beta,
          starts_at: draft.starts_at,
          ends_at: draft.ends_at,
        });
      }
      setSyncedSnapshot(draftSnapshot);
      setHasRemoteUpdateWhileDirty(false);
      showToast({
        title: 'All Flags Saved',
        message: `Updated ${dirtyKeys.length} feature flag${dirtyKeys.length === 1 ? '' : 's'}.`,
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Partial Save Error',
        message: 'One or more flags failed to save. Please refresh and review.',
        variant: 'error',
      });
    } finally {
      setSavingAll(false);
    }
  };

  const nowMs = Date.now();
  const totalFlags = Object.keys(featureFlags).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            Feature Flags & Beta Gates
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tier 2 authenticated-only flags synced via Realtime. Never visible to unauthenticated callers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void initializeRuntimeConfig()}
          disabled={isLoading || savingAll}
          className="min-h-[44px] px-3.5 rounded-xl text-sm font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span>Reload Flags</span>
        </button>
      </div>

      {hasRemoteUpdateWhileDirty && isDirty && (
        <div
          role="status"
          className="p-3 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200"
        >
          <span>Feature flags changed remotely while you were editing. Your draft is preserved.</span>
          <button
            type="button"
            onClick={handleReloadLatest}
            className="min-h-[44px] px-3 rounded-lg font-bold bg-amber-200/80 dark:bg-amber-900/60 hover:bg-amber-300 dark:hover:bg-amber-800 flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Reload latest
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <search className="space-y-3 bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <div>
          <label htmlFor={searchId} className="sr-only">
            Search feature flags
          </label>
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id={searchId}
              name="featureFlagSearch"
              type="search"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search flag key, title, or description..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter feature flags">
          {(
            [
              { id: 'all', label: `All (${totalFlags})` },
              { id: 'enabled', label: 'Enabled' },
              { id: 'disabled', label: 'Disabled' },
              { id: 'beta', label: 'Admin Beta' },
              { id: 'scheduled', label: 'Scheduled' },
            ] as const
          ).map((pill) => {
            const active = filter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(pill.id)}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold border active:scale-95 transition-all touch-manipulation cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </search>

      {/* Flag Cards */}
      {totalFlags === 0 ? (
        <div className="py-10 px-4 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 space-y-3">
          <Flag className="w-8 h-8 mx-auto text-slate-400" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            No feature flags loaded yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ensure Tier 2 runtime hydration succeeded and reload.
          </p>
          <button
            type="button"
            onClick={() => void initializeRuntimeConfig()}
            className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold active:scale-95 transition-all cursor-pointer"
          >
            Reload Flags
          </button>
        </div>
      ) : flagRows.length === 0 ? (
        <div className="py-8 px-4 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500 dark:text-slate-400">
          No feature flags match your current search or filter.
        </div>
      ) : (
        <div className="space-y-4">
          {flagRows.map((row) => {
            const draft = drafts[row.flag_key] ?? {
              is_enabled: row.is_enabled,
              admin_only_beta: row.admin_only_beta,
              starts_at: row.starts_at,
              ends_at: row.ends_at,
            };
            const isRowDirty = dirtyKeys.includes(row.flag_key);
            const statusBadge = getEffectiveStatusBadge(draft, nowMs);
            const windowError = getWindowError(draft);
            const startsInputId = `flag-start-${row.flag_key}`;
            const endsInputId = `flag-end-${row.flag_key}`;
            const enabledInputId = `flag-enabled-${row.flag_key}`;
            const betaInputId = `flag-beta-${row.flag_key}`;

            return (
              <article
                key={row.flag_key}
                className={`p-4 sm:p-5 rounded-2xl border space-y-4 transition-colors ${
                  isRowDirty
                    ? 'bg-indigo-50/40 dark:bg-indigo-950/20 border-indigo-300 dark:border-indigo-700'
                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/80'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {row.display_name}
                      </h3>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${statusBadge.className}`}>
                        {statusBadge.label}
                      </span>
                      {isRowDirty && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                          Modified
                        </span>
                      )}
                    </div>
                    <code className="inline-block text-xs px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-900 text-slate-700 dark:text-slate-300">
                      {row.flag_key}
                    </code>
                    {row.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400">{row.description}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleSaveOne(row.flag_key)}
                    disabled={!isRowDirty || Boolean(windowError) || savingKey === row.flag_key || savingAll}
                    className="min-h-[44px] px-4 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40 flex items-center gap-1.5 shrink-0 active:scale-95 transition-all touch-manipulation cursor-pointer"
                  >
                    {savingKey === row.flag_key ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Save Flag</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    htmlFor={enabledInputId}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center gap-2.5 cursor-pointer"
                  >
                    <input
                      id={enabledInputId}
                      name={`${row.flag_key}_is_enabled`}
                      type="checkbox"
                      checked={draft.is_enabled}
                      onChange={(e) => updateDraftField(row.flag_key, { is_enabled: e.target.checked })}
                      className="h-5 w-5 rounded accent-emerald-600 shrink-0"
                    />
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      Enabled
                    </span>
                  </label>

                  <label
                    htmlFor={betaInputId}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center gap-2.5 cursor-pointer"
                  >
                    <input
                      id={betaInputId}
                      name={`${row.flag_key}_admin_only_beta`}
                      type="checkbox"
                      checked={draft.admin_only_beta}
                      onChange={(e) =>
                        updateDraftField(row.flag_key, { admin_only_beta: e.target.checked })
                      }
                      className="h-5 w-5 rounded accent-indigo-600 shrink-0"
                    />
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <Shield className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden="true" />
                      <span>Admin-Only Beta</span>
                    </span>
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor={startsInputId}
                        className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1"
                      >
                        <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Starts At (Optional)</span>
                      </label>
                      {draft.starts_at && (
                        <button
                          type="button"
                          onClick={() => updateDraftField(row.flag_key, { starts_at: null })}
                          className="text-xs font-semibold text-rose-600 dark:text-rose-400 underline min-h-[28px] px-1 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      id={startsInputId}
                      name={`${row.flag_key}_starts_at`}
                      type="datetime-local"
                      value={toDatetimeLocalValue(draft.starts_at)}
                      onChange={(e) =>
                        updateDraftField(row.flag_key, {
                          starts_at: fromDatetimeLocalValue(e.target.value),
                        })
                      }
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor={endsInputId}
                        className="text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1"
                      >
                        <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ends At (Optional)</span>
                      </label>
                      {draft.ends_at && (
                        <button
                          type="button"
                          onClick={() => updateDraftField(row.flag_key, { ends_at: null })}
                          className="text-xs font-semibold text-rose-600 dark:text-rose-400 underline min-h-[28px] px-1 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <input
                      id={endsInputId}
                      name={`${row.flag_key}_ends_at`}
                      type="datetime-local"
                      value={toDatetimeLocalValue(draft.ends_at)}
                      aria-invalid={Boolean(windowError)}
                      onChange={(e) =>
                        updateDraftField(row.flag_key, {
                          ends_at: fromDatetimeLocalValue(e.target.value),
                        })
                      }
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>

                {windowError && (
                  <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{windowError}</span>
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Bulk Action Footer */}
      {isDirty && (
        <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={handleReloadLatest}
            className="min-h-[44px] px-4 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all touch-manipulation cursor-pointer"
          >
            Discard Drafts
          </button>
          <button
            type="button"
            onClick={() => void handleSaveAll()}
            disabled={savingAll || isLoading}
            className="min-h-[44px] px-6 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 flex items-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
          >
            {savingAll && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>Save All Changes ({dirtyKeys.length})</span>
          </button>
        </div>
      )}
    </div>
  );
};
