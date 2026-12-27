import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Eye,
  Loader2,
  RefreshCw,
  ShieldCheck,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { APP } from '@/config/app';
import {
  DEFAULT_SYSTEM_OPS_CONFIG,
  SystemOpsConfig,
  isSafeHttpOrInternalUrl,
  mergeSystemOpsConfig,
} from '@/config/remoteConfigSchema';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { NativeDialog } from '@/components/ui/NativeDialog';

export interface SystemOpsConfigPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

const VERSION_PATTERN_RE = /^\d+\.\d+\.\d+(\.\d+)?$/;

export const SystemOpsConfigPanel: React.FC<SystemOpsConfigPanelProps> = ({ onDirtyChange }) => {
  const { config, updateConfig, isLoading } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  const maintenanceToggleId = useId();
  const maintenanceTitleId = useId();
  const maintenanceMsgId = useId();
  const maintenanceEtaId = useId();
  const adminBypassId = useId();
  const minWebVersionId = useId();
  const minWebErrorId = useId();
  const minAndroidCodeId = useId();
  const updateMsgId = useId();
  const updateUrlId = useId();
  const updateUrlErrorId = useId();
  const offlineGraceId = useId();
  const previewTitleId = useId();

  const normalizedRemote = useMemo(
    () => mergeSystemOpsConfig(config.system_ops),
    [config.system_ops]
  );

  const [draft, setDraft] = useState<SystemOpsConfig>(normalizedRemote);
  const [hasRemoteUpdateWhileDirty, setHasRemoteUpdateWhileDirty] = useState(false);
  const [confirmEnableDraftOpen, setConfirmEnableDraftOpen] = useState(false);
  const [confirmPublishMaintOpen, setConfirmPublishMaintOpen] = useState(false);
  const [previewModalMode, setPreviewModalMode] = useState<'maintenance' | 'update' | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const savedSnapshot = useMemo(() => JSON.stringify(normalizedRemote), [normalizedRemote]);
  const [syncedSnapshot, setSyncedSnapshot] = useState(savedSnapshot);
  const draftSnapshot = useMemo(() => JSON.stringify(draft), [draft]);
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
      setDraft(normalizedRemote);
      setSyncedSnapshot(savedSnapshot);
      setHasRemoteUpdateWhileDirty(false);
    } else {
      setHasRemoteUpdateWhileDirty(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSnapshot]);

  const isMinWebValid = VERSION_PATTERN_RE.test(draft.minWebVersion.trim());
  const isUpdateUrlValid = isSafeHttpOrInternalUrl(draft.updateUrl);
  const isAndroidCodeValid =
    Number.isFinite(draft.minAndroidVersionCode) &&
    draft.minAndroidVersionCode >= 1 &&
    draft.minAndroidVersionCode <= 100000;

  const handleReloadLatest = () => {
    setDraft(normalizedRemote);
    setSyncedSnapshot(savedSnapshot);
    setHasRemoteUpdateWhileDirty(false);
    setValidationError(null);
  };

  const handleReset = () => {
    setDraft(DEFAULT_SYSTEM_OPS_CONFIG);
    setValidationError(null);
  };

  const handleMaintenanceToggle = (checked: boolean) => {
    if (checked && !draft.maintenanceEnabled) {
      setConfirmEnableDraftOpen(true);
      return;
    }
    setDraft((prev) => ({ ...prev, maintenanceEnabled: false }));
  };

  const validateBeforePublish = (): boolean => {
    if (!isMinWebValid) {
      setValidationError('Minimum Web Version must use 3-part or 4-part format (e.g. 1.0.393 or 1.0.393.4).');
      return false;
    }
    if (!isAndroidCodeValid) {
      setValidationError('Minimum Android Version Code must be an integer between 1 and 100000.');
      return false;
    }
    if (!isUpdateUrlValid) {
      setValidationError('Update URL must be empty, an internal route (/path), or an https:// URL.');
      return false;
    }
    setValidationError(null);
    return true;
  };

  const executePublish = async () => {
    const sanitized = mergeSystemOpsConfig(draft);
    try {
      await updateConfig('system_ops', sanitized, 'Updated system ops & version gates');
      const nextSnap = JSON.stringify(sanitized);
      setDraft(sanitized);
      setSyncedSnapshot(nextSnap);
      setHasRemoteUpdateWhileDirty(false);
      setConfirmPublishMaintOpen(false);
      showToast({
        title: 'Published',
        message: sanitized.maintenanceEnabled
          ? 'System Ops saved with Maintenance Mode ENABLED.'
          : 'System Ops & version gates published.',
        variant: sanitized.maintenanceEnabled ? 'warning' : 'success',
      });
    } catch {
      showToast({
        title: 'Publish Failed',
        message: 'Could not update System Ops config. Please refresh and try again.',
        variant: 'error',
      });
    }
  };

  const handlePublishClick = () => {
    if (!validateBeforePublish()) return;
    if (draft.maintenanceEnabled) {
      setConfirmPublishMaintOpen(true);
      return;
    }
    void executePublish();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            System Ops & Version Gates
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Controls maintenance screen, admin bypass, force-update minimums, and offline grace launches.
          </p>
        </div>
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
          <span>Remote system ops updated while you were editing. Your local draft is preserved.</span>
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

      {validationError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs font-semibold text-rose-800 dark:text-rose-200 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{validationError}</span>
        </div>
      )}

      {/* Maintenance Card */}
      <fieldset className="space-y-4 bg-slate-50 dark:bg-slate-800/50 p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <legend className="px-2 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Wrench className="w-4 h-4 text-amber-500" aria-hidden="true" />
          <span>Maintenance Mode</span>
        </legend>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Global Maintenance Screen
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Never locks out Sign In (/), Password Reset (/reset-password), or verified admins on /admin*.
            </p>
          </div>
          <label
            htmlFor={maintenanceToggleId}
            className={`min-h-[44px] px-3.5 rounded-xl flex items-center gap-2.5 cursor-pointer border font-semibold text-sm transition-colors ${
              draft.maintenanceEnabled
                ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-700 text-rose-800 dark:text-rose-200'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <input
              id={maintenanceToggleId}
              name="maintenanceEnabled"
              type="checkbox"
              checked={draft.maintenanceEnabled}
              onChange={(e) => handleMaintenanceToggle(e.target.checked)}
              className="h-5 w-5 rounded accent-rose-600"
            />
            <span>{draft.maintenanceEnabled ? 'Enabled (Draft)' : 'Off'}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor={maintenanceTitleId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Maintenance Title
            </label>
            <input
              id={maintenanceTitleId}
              name="maintenanceTitle"
              type="text"
              value={draft.maintenanceTitle}
              onChange={(e) => setDraft({ ...draft, maintenanceTitle: e.target.value })}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label
              htmlFor={maintenanceEtaId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Estimated Return (ETA)
            </label>
            <input
              id={maintenanceEtaId}
              name="maintenanceEta"
              type="text"
              value={draft.maintenanceEta}
              onChange={(e) => setDraft({ ...draft, maintenanceEta: e.target.value })}
              placeholder="e.g. Today, 11:30 PM IST"
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="md:col-span-2">
            <label
              htmlFor={maintenanceMsgId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Maintenance Message
            </label>
            <textarea
              id={maintenanceMsgId}
              name="maintenanceMessage"
              rows={3}
              value={draft.maintenanceMessage}
              onChange={(e) => setDraft({ ...draft, maintenanceMessage: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <label
          htmlFor={adminBypassId}
          className="min-h-[44px] px-3.5 py-2 rounded-xl flex items-center gap-2.5 cursor-pointer bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
        >
          <input
            id={adminBypassId}
            name="allowAdminBypass"
            type="checkbox"
            checked={draft.allowAdminBypass}
            onChange={(e) => setDraft({ ...draft, allowAdminBypass: e.target.checked })}
            className="h-5 w-5 rounded accent-indigo-600 shrink-0"
          />
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
            <span>Allow verified admins to bypass Maintenance & Update gates</span>
          </span>
        </label>

        {!draft.allowAdminBypass && (
          <p role="alert" className="text-xs font-semibold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
            Warning: With Admin Bypass disabled, admins outside /admin* will also see the lock screen (admins on /admin* remain safe only when bypass is on — keep this enabled during upgrades).
          </p>
        )}
      </fieldset>

      {/* Version Gates & Offline Grace */}
      <fieldset className="space-y-4 bg-slate-50 dark:bg-slate-800/50 p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <legend className="px-2 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <ArrowUpCircle className="w-4 h-4 text-indigo-500" aria-hidden="true" />
          <span>Minimum Versions & Offline Grace</span>
        </legend>

        <div className="text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5">
          Current running Web build: <strong className="font-bold">v{APP.VERSION}</strong>. Android APKs compare against native <code className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800">versionCode</code> (build number).
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor={minWebVersionId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Minimum Web Version
            </label>
            <input
              id={minWebVersionId}
              name="minWebVersion"
              type="text"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!isMinWebValid}
              aria-describedby={minWebErrorId}
              value={draft.minWebVersion}
              onChange={(e) => {
                setDraft({ ...draft, minWebVersion: e.target.value });
                setValidationError(null);
              }}
              placeholder="1.0.0"
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
            <p
              id={minWebErrorId}
              className={`text-xs mt-1 ${
                isMinWebValid
                  ? 'text-slate-500 dark:text-slate-400'
                  : 'text-rose-600 dark:text-rose-400 font-semibold'
              }`}
            >
              {isMinWebValid
                ? 'Supports 3-part (1.0.393) or 4-part (1.0.393.4) versions.'
                : 'Invalid format. Use digits separated by dots (e.g. 1.0.393.4).'}
            </p>
          </div>

          <div>
            <label
              htmlFor={minAndroidCodeId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Minimum Android Version Code
            </label>
            <input
              id={minAndroidCodeId}
              name="minAndroidVersionCode"
              type="number"
              min={1}
              max={100000}
              inputMode="numeric"
              value={draft.minAndroidVersionCode}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  minAndroidVersionCode: Number.parseInt(e.target.value || '1', 10) || 1,
                })
              }
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor={updateMsgId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Update Required Message
            </label>
            <textarea
              id={updateMsgId}
              name="updateMessage"
              rows={2}
              value={draft.updateMessage}
              onChange={(e) => setDraft({ ...draft, updateMessage: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor={updateUrlId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Update URL (Optional)
            </label>
            <input
              id={updateUrlId}
              name="updateUrl"
              type="text"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!isUpdateUrlValid}
              aria-describedby={updateUrlErrorId}
              value={draft.updateUrl}
              onChange={(e) => {
                setDraft({ ...draft, updateUrl: e.target.value });
                setValidationError(null);
              }}
              placeholder="https://play.google.com/store/apps/details?id=com.aklabxmindflow.app"
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
            <p
              id={updateUrlErrorId}
              className={`text-xs mt-1 ${
                isUpdateUrlValid
                  ? 'text-slate-500 dark:text-slate-400'
                  : 'text-rose-600 dark:text-rose-400 font-semibold'
              }`}
            >
              {isUpdateUrlValid
                ? 'Leave blank to reload the app. External links must start with https://.'
                : 'Blocked unsafe URL. Only https:// or internal /routes are allowed.'}
            </p>
          </div>
        </div>

        <label
          htmlFor={offlineGraceId}
          className="min-h-[44px] px-3.5 py-2 rounded-xl flex items-center gap-2.5 cursor-pointer bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
        >
          <input
            id={offlineGraceId}
            name="offlineGraceEnabled"
            type="checkbox"
            checked={draft.offlineGraceEnabled}
            onChange={(e) => setDraft({ ...draft, offlineGraceEnabled: e.target.checked })}
            className="h-5 w-5 rounded accent-indigo-600 shrink-0"
          />
          <span className="text-sm font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <WifiOff className="w-4 h-4 text-sky-500 shrink-0" aria-hidden="true" />
            <span>Offline Grace: allow cached offline launches even if maintenance or update flags are set</span>
          </span>
        </label>
      </fieldset>

      {/* Actions */}
      <div className="flex flex-wrap justify-between items-center gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPreviewModalMode('maintenance')}
            className="min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-900/50 flex items-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer"
          >
            <Eye className="w-4 h-4" aria-hidden="true" />
            <span>Preview Maintenance</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewModalMode('update')}
            className="min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer"
          >
            <Eye className="w-4 h-4" aria-hidden="true" />
            <span>Preview Update</span>
          </button>
        </div>

        <div className="flex flex-wrap justify-end gap-2">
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
            onClick={handlePublishClick}
            disabled={isLoading}
            className={`min-h-[44px] px-6 rounded-xl font-bold text-white flex items-center gap-2 disabled:opacity-50 active:scale-95 transition-all touch-manipulation cursor-pointer ${
              draft.maintenanceEnabled
                ? 'bg-rose-600 hover:bg-rose-700'
                : 'bg-indigo-600 hover:bg-indigo-700'
            }`}
          >
            {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{draft.maintenanceEnabled ? 'Publish Maintenance Mode' : 'Publish Config'}</span>
          </button>
        </div>
      </div>

      {/* Confirm enabling maintenance in local draft */}
      <ConfirmDialog
        isOpen={confirmEnableDraftOpen}
        onClose={() => setConfirmEnableDraftOpen(false)}
        onConfirm={() => {
          setDraft((prev) => ({ ...prev, maintenanceEnabled: true }));
          setConfirmEnableDraftOpen(false);
        }}
        title="Enable Maintenance Mode in Draft?"
        message="When published, non-admin students on active routes will see the Maintenance screen. Sign In (/), Password Reset (/reset-password), offline grace launches, and verified admins on /admin* remain accessible."
        confirmText="Enable in Draft"
        cancelText="Keep Off"
        confirmStyle="danger"
      />

      {/* Typed confirmation before publishing live maintenance */}
      <ConfirmDialog
        isOpen={confirmPublishMaintOpen}
        onClose={() => setConfirmPublishMaintOpen(false)}
        onConfirm={() => {
          void executePublish();
        }}
        title="Publish Maintenance Mode Live?"
        message="This will immediately switch MindFlow into Maintenance Mode for students once Realtime pushes update. Type MAINTENANCE to confirm."
        requiredInputText="MAINTENANCE"
        inputLabel='Type "MAINTENANCE" to publish live'
        inputPlaceholder="MAINTENANCE"
        confirmText="Publish Live"
        cancelText="Cancel"
        confirmStyle="danger"
        isLoading={isLoading}
      />

      {/* Safe inline preview dialog (never locks admin out) */}
      <NativeDialog
        isOpen={previewModalMode !== null}
        onClose={() => setPreviewModalMode(null)}
        ariaLabelledBy={previewTitleId}
        className="max-w-md"
        panelClassName="bg-white dark:bg-slate-900 rounded-3xl p-6 w-full shadow-2xl border border-slate-200 dark:border-slate-700 space-y-5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
            Local Preview Only
          </span>
          <button
            type="button"
            onClick={() => setPreviewModalMode(null)}
            aria-label="Close preview"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {previewModalMode === 'maintenance' ? (
          <div className="text-center space-y-3 py-2">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300 flex items-center justify-center">
              <Wrench className="w-7 h-7" aria-hidden="true" />
            </div>
            <h3 id={previewTitleId} className="text-xl font-bold text-slate-900 dark:text-white">
              {draft.maintenanceTitle || 'Under Maintenance'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {draft.maintenanceMessage}
            </p>
            {draft.maintenanceEta && (
              <p className="inline-flex px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950/50 text-xs font-semibold text-amber-800 dark:text-amber-200">
                Expected back: {draft.maintenanceEta}
              </p>
            )}
          </div>
        ) : (
          <div className="text-center space-y-3 py-2">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
              <ArrowUpCircle className="w-7 h-7" aria-hidden="true" />
            </div>
            <h3 id={previewTitleId} className="text-xl font-bold text-slate-900 dark:text-white">
              Update Required
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {draft.updateMessage}
            </p>
            <p className="inline-flex px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Web v{draft.minWebVersion}+ • Android Build {draft.minAndroidVersionCode}+
            </p>
          </div>
        )}

        <button
          type="button"
          onClick={() => setPreviewModalMode(null)}
          className="w-full min-h-[44px] rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold active:scale-95 transition-all cursor-pointer"
        >
          Close Preview
        </button>
      </NativeDialog>
    </div>
  );
};
