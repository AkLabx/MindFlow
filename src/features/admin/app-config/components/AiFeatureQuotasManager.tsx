import React, { useCallback, useEffect, useState } from 'react';
import {
  Gauge,
  RotateCcw,
  Save,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useAuth } from '@/features/auth';
import { useNotificationStore } from '@/stores/useNotificationStore';
import {
  fetchAllAiFeatureConfigs,
  resetAdminAllAiQuotas,
  updateAiFeatureConfig,
  type AiFeatureConfigRow,
} from '@/features/ai/quota';

interface DraftLimits {
  is_enabled: boolean;
  is_visible_to_user: boolean;
  free_daily_limit: number;
  premium_daily_limit: number;
  free_weekly_limit: string;
  premium_weekly_limit: string;
}

function toDraft(row: AiFeatureConfigRow): DraftLimits {
  return {
    is_enabled: row.is_enabled,
    is_visible_to_user: row.is_visible_to_user,
    free_daily_limit: row.free_daily_limit,
    premium_daily_limit: row.premium_daily_limit,
    free_weekly_limit: row.free_weekly_limit === null ? '' : String(row.free_weekly_limit),
    premium_weekly_limit: row.premium_weekly_limit === null ? '' : String(row.premium_weekly_limit),
  };
}

function parseOptionalCap(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  const num = Number(clean);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num);
}

export const AiFeatureQuotasManager: React.FC = () => {
  const { roles } = useAuth();
  const isSuperAdmin = Boolean(roles?.includes('super_admin'));
  const showToast = useNotificationStore((s) => s.showToast);

  const [rows, setRows] = useState<AiFeatureConfigRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftLimits>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const [resetFeature, setResetFeature] = useState<string>('ALL');
  const [resetReason, setResetReason] = useState('');
  const [confirmResetAllOpen, setConfirmResetAllOpen] = useState(false);
  const [resettingAll, setResettingAll] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadConfigs = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchAllAiFeatureConfigs();
      setRows(data);
      const nextDrafts: Record<string, DraftLimits> = {};
      data.forEach((r) => {
        nextDrafts[r.feature_name] = toDraft(r);
      });
      setDrafts(nextDrafts);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load AI feature quota table.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConfigs();
  }, [loadConfigs]);

  const updateDraft = <K extends keyof DraftLimits>(
    featureName: string,
    field: K,
    value: DraftLimits[K]
  ) => {
    setStatusBanner(null);
    setDrafts((prev) => ({
      ...prev,
      [featureName]: {
        ...prev[featureName],
        [field]: value,
      },
    }));
  };

  const handleSaveRow = async (row: AiFeatureConfigRow) => {
    const draft = drafts[row.feature_name];
    if (!draft) return;
    setSavingKey(row.feature_name);
    setStatusBanner(null);
    try {
      const updated = await updateAiFeatureConfig(row.feature_name, {
        is_enabled: draft.is_enabled,
        is_visible_to_user: draft.is_visible_to_user,
        free_daily_limit: Math.max(0, Math.round(Number(draft.free_daily_limit) || 0)),
        premium_daily_limit: Math.max(0, Math.round(Number(draft.premium_daily_limit) || 0)),
        free_weekly_limit: parseOptionalCap(draft.free_weekly_limit),
        premium_weekly_limit: parseOptionalCap(draft.premium_weekly_limit),
      });
      setRows((prev) => prev.map((r) => (r.feature_name === updated.feature_name ? updated : r)));
      setDrafts((prev) => ({ ...prev, [updated.feature_name]: toDraft(updated) }));
      showToast({
        variant: 'success',
        title: 'Quota Config Saved',
        message: `Updated ${updated.display_name || updated.feature_name}.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        message: err?.message || `Failed to save ${row.feature_name}.`,
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleExecuteResetAll = async () => {
    setResettingAll(true);
    setStatusBanner(null);
    try {
      const result = await resetAdminAllAiQuotas(
        resetFeature === 'ALL' ? null : resetFeature,
        resetReason || 'Global admin quota reset'
      );
      setStatusBanner({
        type: 'success',
        message: `Reset complete for ${result.usage_date_ist} (IST): ${result.users_affected ?? 0} user(s), ${result.rows_updated} feature row(s) credited.`,
      });
      showToast({
        variant: 'success',
        title: 'Global Quota Reset Applied',
        message: `Credited ${result.users_affected ?? 0} user(s) for today (IST).`,
      });
      setResetReason('');
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        message: err?.message || 'Could not reset quotas for all users.',
      });
    } finally {
      setResettingAll(false);
      setConfirmResetAllOpen(false);
    }
  };

  return (
    <section
      data-testid="admin-ai-feature-quotas-section"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-5 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Gauge className="w-4 h-4 text-indigo-500" aria-hidden="true" />
            Section C: All AI Feature Quotas &amp; Global Reset (IST)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Dynamically lists every row in <code className="font-mono text-[11px]">public.ai_feature_config</code>. Future AI features added to this table appear here and in student <code className="font-mono text-[11px]">/profile/ai-usage</code> automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadConfigs()}
          disabled={loading}
          className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 active:scale-95 shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* Super Admin Reset-All Controls */}
      <div className="rounded-2xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-0.5">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              Reset Today&apos;s Quota for ALL Users (Non-Destructive Credit)
            </h4>
            <p className="text-xs text-amber-800/90 dark:text-amber-300/90">
              Restores full daily allowance via reset credits while preserving real Gemini token/cost analytics and writing an audit log entry.
            </p>
          </div>
        </div>

        {isSuperAdmin ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label htmlFor="admin-reset-all-feature" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Target Feature
              </label>
              <select
                id="admin-reset-all-feature"
                value={resetFeature}
                onChange={(e) => setResetFeature(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All AI Features</option>
                {rows.map((r) => (
                  <option key={r.feature_name} value={r.feature_name}>
                    {r.display_name || r.feature_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="admin-reset-all-reason" className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                Reason (Audit Log)
              </label>
              <input
                id="admin-reset-all-reason"
                type="text"
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                maxLength={200}
                placeholder="e.g. Festival bonus / outage apology"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                data-testid="admin-reset-all-ai-quotas-btn"
                onClick={() => setConfirmResetAllOpen(true)}
                disabled={resettingAll}
                className="w-full min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                Reset All Users Today
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
            Global reset requires <span className="font-mono">super_admin</span> privilege. Admins can reset individual users from Admin → Users → AI Quota.
          </p>
        )}
      </div>

      {statusBanner && (
        <div
          role="status"
          className={`px-4 py-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span>{statusBanner.message}</span>
        </div>
      )}

      {loadError && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
          {loadError}
        </div>
      )}

      {loading ? (
        <div className="py-8 flex justify-center text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin" />
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => {
            const draft = drafts[row.feature_name] || toDraft(row);
            const unitLabel = row.quota_unit === 'seconds' ? 'min' : row.quota_unit;
            return (
              <div
                key={row.feature_name}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {row.display_name || row.feature_name}
                    </h4>
                    <p className="text-[11px] font-mono text-slate-500">
                      {row.feature_name} · stored in {unitLabel}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={draft.is_enabled}
                      onClick={() => updateDraft(row.feature_name, 'is_enabled', !draft.is_enabled)}
                      className={`min-h-[44px] px-3 rounded-xl text-xs font-bold border active:scale-95 cursor-pointer ${
                        draft.is_enabled
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {draft.is_enabled ? 'Enabled' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      aria-pressed={draft.is_visible_to_user}
                      onClick={() =>
                        updateDraft(row.feature_name, 'is_visible_to_user', !draft.is_visible_to_user)
                      }
                      className={`min-h-[44px] px-3 rounded-xl text-xs font-bold border active:scale-95 cursor-pointer ${
                        draft.is_visible_to_user
                          ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                          : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {draft.is_visible_to_user ? 'Visible in Profile' : 'Hidden'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label
                      htmlFor={`fd-${row.feature_name}`}
                      className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Free Daily ({unitLabel})
                    </label>
                    <input
                      id={`fd-${row.feature_name}`}
                      type="number"
                      min={0}
                      value={draft.free_daily_limit}
                      onChange={(e) => updateDraft(row.feature_name, 'free_daily_limit', Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`pd-${row.feature_name}`}
                      className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Premium Daily ({unitLabel})
                    </label>
                    <input
                      id={`pd-${row.feature_name}`}
                      type="number"
                      min={0}
                      value={draft.premium_daily_limit}
                      onChange={(e) => updateDraft(row.feature_name, 'premium_daily_limit', Number(e.target.value))}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`fw-${row.feature_name}`}
                      className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Free Weekly (opt.)
                    </label>
                    <input
                      id={`fw-${row.feature_name}`}
                      type="number"
                      min={0}
                      placeholder="No cap"
                      value={draft.free_weekly_limit}
                      onChange={(e) => updateDraft(row.feature_name, 'free_weekly_limit', e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`pw-${row.feature_name}`}
                      className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Premium Weekly (opt.)
                    </label>
                    <input
                      id={`pw-${row.feature_name}`}
                      type="number"
                      min={0}
                      placeholder="No cap"
                      value={draft.premium_weekly_limit}
                      onChange={(e) => updateDraft(row.feature_name, 'premium_weekly_limit', e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleSaveRow(row)}
                    disabled={savingKey === row.feature_name}
                    className="min-h-[44px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    {savingKey === row.feature_name ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Save {row.feature_name}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmResetAllOpen}
        onClose={() => setConfirmResetAllOpen(false)}
        onConfirm={() => void handleExecuteResetAll()}
        title="Reset Today's AI Quota for ALL Users?"
        message={`This will grant a non-destructive reset credit for ${
          resetFeature === 'ALL' ? 'all AI features' : resetFeature
        } across every user who used quota today (IST). Real cost/token logs remain untouched.`}
        confirmText="Reset All Users Today"
        confirmStyle="danger"
        isLoading={resettingAll}
      />
    </section>
  );
};
