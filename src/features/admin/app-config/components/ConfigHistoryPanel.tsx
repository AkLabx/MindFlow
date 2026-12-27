import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileJson,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import {
  AppConfig,
  AppRuntimeConfig,
  ConfigRevisionRow,
  ConfigRevisionScope,
  FeatureFlagRow,
  useAppConfigStore,
} from '@/stores/useAppConfigStore';
import {
  mergeAnnouncements,
  mergeDashboardLayoutConfig,
  mergeLiveTalkConfig,
  mergePaymentsConfig,
  mergeSupportLegalConfig,
  mergeSystemOpsConfig,
  normalizeFontFamily,
  normalizeIntroConfig,
  normalizeLoadingConfig,
  normalizeThemeConfig,
  sanitizeSafeUrl,
} from '@/config/remoteConfigSchema';
import { mergeOnboardingConfig } from '@/features/onboarding/config/onboardingConfigSchema';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { NativeDialog } from '@/components/ui/NativeDialog';

const MAX_IMPORT_BYTES = 512 * 1024;
const MAX_DIFF_DEPTH = 6;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export type DiffKind = 'added' | 'removed' | 'changed';

export interface DiffEntry {
  path: string;
  kind: DiffKind;
  before: unknown;
  after: unknown;
}

export interface ExportedConfigBundle {
  schemaVersion: 1;
  exportedAt: string;
  sourceVersion: {
    ui: number;
    runtime: number;
  };
  uiConfig: {
    intro: AppConfig['intro'];
    theme: AppConfig['theme'];
    loading: AppConfig['loading'];
    branding: Omit<AppConfig['branding'], 'upi_id' | 'onboarding'>;
    system_ops: NonNullable<AppConfig['system_ops']>;
    announcements: NonNullable<AppConfig['announcements']>;
  };
  runtimeConfig: {
    dashboard: AppRuntimeConfig['dashboard'];
    onboarding: AppRuntimeConfig['onboarding'];
    live_talk: AppRuntimeConfig['live_talk'];
    payments: AppRuntimeConfig['payments'];
    support_legal: AppRuntimeConfig['support_legal'];
  };
  featureFlags: Array<
    Pick<
      FeatureFlagRow,
      | 'flag_key'
      | 'display_name'
      | 'description'
      | 'is_enabled'
      | 'admin_only_beta'
      | 'starts_at'
      | 'ends_at'
      | 'metadata'
    >
  >;
}

export interface ImportSectionCandidate {
  id: string;
  scope: ConfigRevisionScope;
  section: string;
  label: string;
  tierLabel: string;
  normalizedPayload: unknown;
  diffCount: number;
  diffs: DiffEntry[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatDiffValue(value: unknown): string {
  if (value === undefined) return '—';
  if (value === null) return 'null';
  if (typeof value === 'string') return value.length > 90 ? `"${value.slice(0, 87)}…"` : `"${value}"`;
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  try {
    const str = JSON.stringify(value);
    return str.length > 90 ? `${str.slice(0, 87)}…` : str;
  } catch {
    return '[unserializable]';
  }
}

export function computeConfigLeafDiff(
  before: unknown,
  after: unknown,
  prefix = '',
  depth = 0
): DiffEntry[] {
  if (Object.is(before, after)) return [];
  if (depth >= MAX_DIFF_DEPTH) {
    if (JSON.stringify(before) === JSON.stringify(after)) return [];
    return [{ path: prefix || '(root)', kind: before === undefined ? 'added' : after === undefined ? 'removed' : 'changed', before, after }];
  }

  if (Array.isArray(before) || Array.isArray(after)) {
    if (JSON.stringify(before) === JSON.stringify(after)) return [];
    return [
      {
        path: prefix || '(root)',
        kind: before === undefined ? 'added' : after === undefined ? 'removed' : 'changed',
        before,
        after,
      },
    ];
  }

  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    const entries: DiffEntry[] = [];
    for (const key of keys) {
      if (FORBIDDEN_KEYS.has(key)) continue;
      const nextPath = prefix ? `${prefix}.${key}` : key;
      const hasBefore = Object.prototype.hasOwnProperty.call(before, key);
      const hasAfter = Object.prototype.hasOwnProperty.call(after, key);
      if (!hasBefore && hasAfter) {
        entries.push({ path: nextPath, kind: 'added', before: undefined, after: after[key] });
      } else if (hasBefore && !hasAfter) {
        entries.push({ path: nextPath, kind: 'removed', before: before[key], after: undefined });
      } else {
        entries.push(...computeConfigLeafDiff(before[key], after[key], nextPath, depth + 1));
      }
    }
    return entries;
  }

  return [
    {
      path: prefix || '(root)',
      kind: before === undefined ? 'added' : after === undefined ? 'removed' : 'changed',
      before,
      after,
    },
  ];
}

export function buildRemoteConfigExportBundle(
  config: AppConfig,
  runtimeConfig: AppRuntimeConfig,
  featureFlags: Record<string, FeatureFlagRow>
): ExportedConfigBundle {
  const { onboarding: _legacyOnboarding, upi_id: _legacyUpi, ...cleanBranding } = config.branding;

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    sourceVersion: {
      ui: config.version,
      runtime: runtimeConfig.version,
    },
    uiConfig: {
      intro: normalizeIntroConfig(config.intro),
      theme: normalizeThemeConfig(config.theme),
      loading: normalizeLoadingConfig(config.loading),
      branding: {
        ...cleanBranding,
        logoUrl: cleanBranding.logoUrl ? sanitizeSafeUrl(cleanBranding.logoUrl, '') || null : null,
      },
      system_ops: mergeSystemOpsConfig(config.system_ops),
      announcements: mergeAnnouncements(config.announcements),
    },
    runtimeConfig: {
      dashboard: mergeDashboardLayoutConfig(runtimeConfig.dashboard),
      onboarding: mergeOnboardingConfig(runtimeConfig.onboarding),
      live_talk: mergeLiveTalkConfig(runtimeConfig.live_talk),
      payments: mergePaymentsConfig(runtimeConfig.payments),
      support_legal: mergeSupportLegalConfig(runtimeConfig.support_legal),
    },
    featureFlags: Object.values(featureFlags)
      .sort((a, b) => a.flag_key.localeCompare(b.flag_key))
      .map((flag) => ({
        flag_key: flag.flag_key,
        display_name: flag.display_name,
        description: flag.description,
        is_enabled: flag.is_enabled,
        admin_only_beta: flag.admin_only_beta,
        starts_at: flag.starts_at,
        ends_at: flag.ends_at,
        metadata: isPlainObject(flag.metadata) ? flag.metadata : {},
      })),
  };
}

function normalizeBrandingImport(raw: Record<string, unknown>, currentBranding: AppConfig['branding']) {
  const versionNoticeRaw = isPlainObject(raw.versionNotice) ? raw.versionNotice : {};
  const severity =
    versionNoticeRaw.severity === 'warning' || versionNoticeRaw.severity === 'error'
      ? versionNoticeRaw.severity
      : 'info';

  return {
    appName: typeof raw.appName === 'string' && raw.appName.trim() ? raw.appName.trim() : currentBranding.appName,
    shortName: typeof raw.shortName === 'string' && raw.shortName.trim() ? raw.shortName.trim() : currentBranding.shortName,
    welcomeText: typeof raw.welcomeText === 'string' ? raw.welcomeText.trim() : currentBranding.welcomeText,
    tagline: typeof raw.tagline === 'string' ? raw.tagline.trim() : currentBranding.tagline,
    logoUrl:
      raw.logoUrl === null
        ? null
        : typeof raw.logoUrl === 'string' && raw.logoUrl.trim()
        ? sanitizeSafeUrl(raw.logoUrl, '') || null
        : currentBranding.logoUrl,
    versionNotice: {
      enabled: Boolean(versionNoticeRaw.enabled),
      message: typeof versionNoticeRaw.message === 'string' ? versionNoticeRaw.message.trim() : '',
      severity,
      dismissible: versionNoticeRaw.dismissible !== false,
    },
    onboarding: currentBranding.onboarding,
  };
}

export function parseAndValidateImportBundle(
  rawText: string,
  currentConfig: AppConfig,
  currentRuntime: AppRuntimeConfig,
  currentFlags: Record<string, FeatureFlagRow>
): { candidates: ImportSectionCandidate[]; error?: string } {
  if (rawText.length > MAX_IMPORT_BYTES) {
    return { candidates: [], error: 'Import file exceeds the 512 KB safety limit.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { candidates: [], error: 'Selected file is not valid JSON.' };
  }

  if (!isPlainObject(parsed)) {
    return { candidates: [], error: 'Root JSON value must be an object.' };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      candidates: [],
      error: `Unsupported schemaVersion (${String(parsed.schemaVersion)}). Expected schemaVersion: 1.`,
    };
  }

  const candidates: ImportSectionCandidate[] = [];

  if (isPlainObject(parsed.uiConfig)) {
    const ui = parsed.uiConfig;
    const { onboarding: _co, upi_id: _cu, ...currentCleanBranding } = currentConfig.branding;

    if (isPlainObject(ui.intro)) {
      const normalized = normalizeIntroConfig(ui.intro);
      const diffs = computeConfigLeafDiff(currentConfig.intro, normalized);
      candidates.push({
        id: 'ui_config:intro',
        scope: 'ui_config',
        section: 'intro',
        label: 'Startup Intro',
        tierLabel: 'Tier 1 Public',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
    if (isPlainObject(ui.theme)) {
      const normalized = normalizeThemeConfig({
        ...ui.theme,
        fontFamily: normalizeFontFamily(ui.theme.fontFamily),
      });
      const diffs = computeConfigLeafDiff(currentConfig.theme, normalized);
      candidates.push({
        id: 'ui_config:theme',
        scope: 'ui_config',
        section: 'theme',
        label: 'Theme & Typography',
        tierLabel: 'Tier 1 Public',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
    if (isPlainObject(ui.loading)) {
      const normalized = normalizeLoadingConfig(ui.loading);
      const diffs = computeConfigLeafDiff(currentConfig.loading, normalized);
      candidates.push({
        id: 'ui_config:loading',
        scope: 'ui_config',
        section: 'loading',
        label: 'Loading & Motion',
        tierLabel: 'Tier 1 Public',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
    if (isPlainObject(ui.branding)) {
      const normalized = normalizeBrandingImport(ui.branding, currentConfig.branding);
      const { onboarding: _no, ...normClean } = normalized;
      const diffs = computeConfigLeafDiff(currentCleanBranding, normClean);
      candidates.push({
        id: 'ui_config:branding',
        scope: 'ui_config',
        section: 'branding',
        label: 'Branding & Version Notice',
        tierLabel: 'Tier 1 Public',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
    if (isPlainObject(ui.system_ops)) {
      const normalized = mergeSystemOpsConfig(ui.system_ops);
      const diffs = computeConfigLeafDiff(currentConfig.system_ops, normalized);
      candidates.push({
        id: 'ui_config:system_ops',
        scope: 'ui_config',
        section: 'system_ops',
        label: 'System Ops & Maintenance',
        tierLabel: 'Tier 1 Public',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
    if (Array.isArray(ui.announcements)) {
      const normalized = mergeAnnouncements(ui.announcements);
      const diffs = computeConfigLeafDiff(currentConfig.announcements ?? [], normalized);
      candidates.push({
        id: 'ui_config:announcements',
        scope: 'ui_config',
        section: 'announcements',
        label: 'Announcements',
        tierLabel: 'Tier 1 Public',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
  }

  if (isPlainObject(parsed.runtimeConfig)) {
    const rt = parsed.runtimeConfig;

    if (isPlainObject(rt.dashboard)) {
      const normalized = mergeDashboardLayoutConfig(rt.dashboard);
      const diffs = computeConfigLeafDiff(currentRuntime.dashboard, normalized);
      candidates.push({
        id: 'runtime_config:dashboard',
        scope: 'runtime_config',
        section: 'dashboard',
        label: 'Dashboard Layout',
        tierLabel: 'Tier 2 Auth',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
    if (isPlainObject(rt.onboarding)) {
      const normalized = mergeOnboardingConfig(rt.onboarding);
      const diffs = computeConfigLeafDiff(currentRuntime.onboarding, normalized);
      candidates.push({
        id: 'runtime_config:onboarding',
        scope: 'runtime_config',
        section: 'onboarding',
        label: 'Mindy Onboarding',
        tierLabel: 'Tier 2 Auth',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
    if (isPlainObject(rt.live_talk)) {
      const normalized = mergeLiveTalkConfig(rt.live_talk);
      const diffs = computeConfigLeafDiff(currentRuntime.live_talk, normalized);
      candidates.push({
        id: 'runtime_config:live_talk',
        scope: 'runtime_config',
        section: 'live_talk',
        label: 'Live AI Proxy',
        tierLabel: 'Tier 2 Auth',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
    if (isPlainObject(rt.payments)) {
      const normalized = mergePaymentsConfig(rt.payments);
      const diffs = computeConfigLeafDiff(currentRuntime.payments, normalized);
      candidates.push({
        id: 'runtime_config:payments',
        scope: 'runtime_config',
        section: 'payments',
        label: 'Payments & UPI',
        tierLabel: 'Tier 2 Auth',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
    if (isPlainObject(rt.support_legal)) {
      const normalized = mergeSupportLegalConfig(rt.support_legal);
      const diffs = computeConfigLeafDiff(currentRuntime.support_legal, normalized);
      candidates.push({
        id: 'runtime_config:support_legal',
        scope: 'runtime_config',
        section: 'support_legal',
        label: 'Support & Legal',
        tierLabel: 'Tier 2 Auth',
        normalizedPayload: normalized,
        diffCount: diffs.length,
        diffs,
      });
    }
  }

  if (Array.isArray(parsed.featureFlags)) {
    for (const rawFlag of parsed.featureFlags) {
      if (!isPlainObject(rawFlag) || typeof rawFlag.flag_key !== 'string') continue;
      const flagKey = rawFlag.flag_key.trim();
      const existing = currentFlags[flagKey];
      // Only allow updating existing seeded flags (never inject arbitrary keys client-side)
      if (!flagKey || !existing) continue;
      const patch = {
        display_name:
          typeof rawFlag.display_name === 'string' && rawFlag.display_name.trim()
            ? rawFlag.display_name.trim()
            : existing.display_name,
        description:
          typeof rawFlag.description === 'string' ? rawFlag.description.trim() : existing.description,
        is_enabled: Boolean(rawFlag.is_enabled),
        admin_only_beta: Boolean(rawFlag.admin_only_beta),
        starts_at: typeof rawFlag.starts_at === 'string' && rawFlag.starts_at.trim() ? rawFlag.starts_at.trim() : null,
        ends_at: typeof rawFlag.ends_at === 'string' && rawFlag.ends_at.trim() ? rawFlag.ends_at.trim() : null,
        metadata: isPlainObject(rawFlag.metadata) ? rawFlag.metadata : existing.metadata,
      };
      const existingComparable = {
        display_name: existing.display_name,
        description: existing.description,
        is_enabled: existing.is_enabled,
        admin_only_beta: existing.admin_only_beta,
        starts_at: existing.starts_at,
        ends_at: existing.ends_at,
        metadata: isPlainObject(existing.metadata) ? existing.metadata : {},
      };
      const diffs = computeConfigLeafDiff(existingComparable, patch);
      candidates.push({
        id: `feature_flags:${flagKey}`,
        scope: 'feature_flags',
        section: flagKey,
        label: `Flag: ${existing.display_name || flagKey}`,
        tierLabel: 'Tier 2 Flag',
        normalizedPayload: patch,
        diffCount: diffs.length,
        diffs,
      });
    }
  }

  if (candidates.length === 0) {
    return {
      candidates: [],
      error: 'No valid remote config sections or matching feature flags were found in this file.',
    };
  }

  return { candidates };
}

const SCOPE_META: Record<ConfigRevisionScope, { label: string; badgeClass: string }> = {
  ui_config: {
    label: 'Tier 1 • UI',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
  },
  runtime_config: {
    label: 'Tier 2 • Runtime',
    badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200',
  },
  feature_flags: {
    label: 'Tier 2 • Flag',
    badgeClass: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200',
  },
};

function formatIstTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(iso)) + ' IST';
  } catch {
    return iso;
  }
}

export const ConfigHistoryPanel: React.FC = () => {
  const {
    config,
    runtimeConfig,
    featureFlags,
    revisions,
    fetchRevisions,
    rollbackRevision,
    updateConfig,
    updateRuntimeConfig,
    updateOnboardingConfig,
    updateLiveTalkConfig,
    updateFeatureFlag,
  } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  const fileInputId = useId();
  const importDialogTitleId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef(true);
  const fetchSeqRef = useRef(0);

  const [scopeFilter, setScopeFilter] = useState<'all' | ConfigRevisionScope>('all');
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showRawJsonMap, setShowRawJsonMap] = useState<Record<string, boolean>>({});
  const [rollbackTarget, setRollbackTarget] = useState<ConfigRevisionRow | null>(null);
  const [isRollingBack, setIsRollingBack] = useState(false);

  const [importError, setImportError] = useState<string | null>(null);
  const [importCandidates, setImportCandidates] = useState<ImportSectionCandidate[]>([]);
  const [selectedImportIds, setSelectedImportIds] = useState<Record<string, boolean>>({});
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isImportConfirmOpen, setIsImportConfirmOpen] = useState(false);
  const [isApplyingImport, setIsApplyingImport] = useState(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadRevisions = useCallback(
    async (scope: 'all' | ConfigRevisionScope) => {
      const seq = ++fetchSeqRef.current;
      setIsFetching(true);
      setFetchError(null);
      try {
        await fetchRevisions(scope === 'all' ? undefined : scope, 40);
      } catch (err: any) {
        if (isMountedRef.current && seq === fetchSeqRef.current) {
          setFetchError(
            err?.message || 'Unable to load revision history. Check connection and admin access.'
          );
        }
      } finally {
        if (isMountedRef.current && seq === fetchSeqRef.current) {
          setIsFetching(false);
        }
      }
    },
    [fetchRevisions]
  );

  useEffect(() => {
    void loadRevisions(scopeFilter);
  }, [loadRevisions, scopeFilter]);

  const handleExportJson = () => {
    try {
      const bundle = buildRemoteConfigExportBundle(config, runtimeConfig, featureFlags);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `mindflow-remote-config-v1-${dateStamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast({
        title: 'Exported',
        message: '3-tier remote config bundle downloaded.',
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Export Failed',
        message: 'Could not generate configuration JSON bundle.',
        variant: 'error',
      });
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input so re-selecting the same file fires onChange again
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setImportError('File exceeds the 512 KB limit.');
      return;
    }

    try {
      const rawText = await file.text();
      const { candidates, error } = parseAndValidateImportBundle(
        rawText,
        config,
        runtimeConfig,
        featureFlags
      );
      if (error) {
        setImportError(error);
        showToast({ title: 'Invalid JSON', message: error, variant: 'error' });
        return;
      }

      const initialSelection: Record<string, boolean> = {};
      candidates.forEach((c) => {
        initialSelection[c.id] = c.diffCount > 0;
      });
      setImportCandidates(candidates);
      setSelectedImportIds(initialSelection);
      setIsImportModalOpen(true);
    } catch {
      setImportError('Unable to read the selected file.');
    }
  };

  const selectedCandidates = useMemo(
    () => importCandidates.filter((c) => selectedImportIds[c.id]),
    [importCandidates, selectedImportIds]
  );

  const handleConfirmRollback = async () => {
    if (!rollbackTarget) return;
    setIsRollingBack(true);
    try {
      await rollbackRevision(rollbackTarget);
      showToast({
        title: 'Rolled Back',
        message: `Restored ${rollbackTarget.scope}.${rollbackTarget.section} successfully.`,
        variant: 'success',
      });
      setRollbackTarget(null);
      await loadRevisions(scopeFilter);
    } catch (err: any) {
      showToast({
        title: 'Rollback Failed',
        message: err?.message || 'Failed to roll back this revision.',
        variant: 'error',
      });
    } finally {
      if (isMountedRef.current) setIsRollingBack(false);
    }
  };

  const handleApplyImport = async () => {
    if (selectedCandidates.length === 0) return;
    setIsApplyingImport(true);
    const succeeded: string[] = [];
    const failed: string[] = [];

    for (const candidate of selectedCandidates) {
      try {
        if (candidate.scope === 'ui_config') {
          await updateConfig(
            candidate.section as any,
            candidate.normalizedPayload,
            `Imported ui_config.${candidate.section} from JSON bundle`
          );
        } else if (candidate.scope === 'runtime_config') {
          if (candidate.section === 'onboarding') {
            await updateOnboardingConfig(candidate.normalizedPayload as any);
          } else if (candidate.section === 'live_talk') {
            await updateLiveTalkConfig(candidate.normalizedPayload as any);
          } else {
            await updateRuntimeConfig(
              candidate.section as any,
              candidate.normalizedPayload,
              `Imported runtime_config.${candidate.section} from JSON bundle`
            );
          }
        } else if (candidate.scope === 'feature_flags') {
          await updateFeatureFlag(candidate.section, candidate.normalizedPayload as any);
        }
        succeeded.push(candidate.label);
      } catch (err: any) {
        failed.push(`${candidate.label}: ${err?.message || 'error'}`);
      }
    }

    if (!isMountedRef.current) return;
    setIsApplyingImport(false);
    setIsImportConfirmOpen(false);

    if (failed.length === 0) {
      setIsImportModalOpen(false);
      showToast({
        title: 'Import Complete',
        message: `Applied ${succeeded.length} section${succeeded.length === 1 ? '' : 's'} with revision audit entries.`,
        variant: 'success',
      });
    } else {
      showToast({
        title: 'Partial Import',
        message: `Applied ${succeeded.length}, failed ${failed.length}: ${failed[0]}`,
        variant: 'warning',
      });
    }
    await loadRevisions(scopeFilter);
  };

  return (
    <div className="space-y-6">
      {/* Header + Export / Import */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div>
          <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <History className="w-5 h-5 text-indigo-500" aria-hidden="true" />
            Config History & Rollback
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Append-only audit trail for Tier 1 UI, Tier 2 Runtime, and Feature Flags. Export or import validated 3-tier JSON bundles with diff preview.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            id={fileInputId}
            name="remoteConfigImport"
            type="file"
            accept="application/json,.json"
            onChange={handleImportFileChange}
            className="sr-only"
          />
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 flex items-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-2 shadow-sm shadow-indigo-500/20 active:scale-95 transition-all touch-manipulation cursor-pointer"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            Import JSON
          </button>
        </div>
      </div>

      {importError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-200 text-xs sm:text-sm flex items-center justify-between gap-3"
        >
          <span>{importError}</span>
          <button
            type="button"
            onClick={() => setImportError(null)}
            className="min-h-[44px] min-w-[44px] px-3 rounded-lg text-xs font-bold hover:bg-rose-100 dark:hover:bg-rose-900/40 active:scale-95 transition-all"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div
          role="tablist"
          aria-label="Filter revisions by scope"
          className="flex flex-wrap items-center gap-2"
        >
          {(
            [
              { id: 'all', label: 'All Scopes' },
              { id: 'ui_config', label: 'UI Config' },
              { id: 'runtime_config', label: 'Runtime Config' },
              { id: 'feature_flags', label: 'Feature Flags' },
            ] as const
          ).map((tab) => {
            const active = scopeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setScopeFilter(tab.id)}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadRevisions(scopeFilter)}
          disabled={isFetching}
          className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 disabled:opacity-60 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* Revisions Content */}
      {fetchError && (
        <div
          role="alert"
          className="p-4 rounded-2xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-sm text-amber-900 dark:text-amber-200">{fetchError}</p>
          <button
            type="button"
            onClick={() => void loadRevisions(scopeFilter)}
            className="min-h-[44px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 active:scale-95 transition-all"
          >
            Retry
          </button>
        </div>
      )}

      {isFetching && revisions.length === 0 ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500" aria-hidden="true" />
          <p className="text-sm">Loading revision history...</p>
        </div>
      ) : revisions.length === 0 && !fetchError ? (
        <div className="py-14 px-4 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30">
          <FileJson className="w-10 h-10 mx-auto text-slate-400 mb-3" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No revisions recorded yet for this filter
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Every Publish, Flag Toggle, Rollback, or JSON Import appends an immutable snapshot here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {revisions.map((rev) => {
            const meta = SCOPE_META[rev.scope] ?? SCOPE_META.ui_config;
            const isExpanded = expandedId === rev.id;
            const showRaw = Boolean(showRawJsonMap[rev.id]);
            const diffs = computeConfigLeafDiff(rev.previous_payload, rev.next_payload);
            const canRollback = rev.previous_payload !== null;

            return (
              <article
                key={rev.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden"
              >
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                      <span className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100">
                        {rev.section}
                      </span>
                      {rev.config_version !== null && (
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          v{rev.config_version}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {diffs.length} change{diffs.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      {rev.summary || `Updated ${rev.scope}.${rev.section}`}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {formatIstTimestamp(rev.created_at)}
                      {' • '}
                      ID <span className="font-mono">{rev.id.slice(0, 8)}</span>
                      {rev.changed_by ? (
                        <>
                          {' • '}Admin <span className="font-mono">{rev.changed_by.slice(0, 8)}</span>
                        </>
                      ) : null}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : rev.id)}
                      aria-expanded={isExpanded}
                      className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-4 h-4" aria-hidden="true" />
                          Hide Diff
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4" aria-hidden="true" />
                          View Diff
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={!canRollback || isRollingBack}
                      onClick={() => setRollbackTarget(rev)}
                      title={
                        canRollback
                          ? 'Restore the previous snapshot for this section'
                          : 'Initial snapshot has no previous payload to restore'
                      }
                      className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-900 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-900/60 border border-amber-300/70 dark:border-amber-700/60 flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-all touch-manipulation cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                      Rollback
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Structured Key-Path Diff
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setShowRawJsonMap((prev) => ({ ...prev, [rev.id]: !prev[rev.id] }))
                        }
                        className="min-h-[44px] px-3 rounded-xl text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 active:scale-95 transition-all touch-manipulation cursor-pointer"
                      >
                        {showRaw ? 'Hide Raw JSON' : 'Show Raw JSON'}
                      </button>
                    </div>

                    {diffs.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                        No leaf value differences detected between previous and next payloads.
                      </p>
                    ) : (
                      <>
                        {/* Mobile stacked diff cards (< sm) — prevents mid-word wrapping on 390px */}
                        <div className="sm:hidden space-y-2">
                          {diffs.map((entry) => (
                            <div
                              key={`${entry.path}-${entry.kind}-m`}
                              className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-1.5 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono font-bold text-slate-800 dark:text-slate-100 break-words min-w-0">
                                  {entry.path}
                                </span>
                                <span
                                  className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    entry.kind === 'added'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                                      : entry.kind === 'removed'
                                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200'
                                      : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                                  }`}
                                >
                                  {entry.kind}
                                </span>
                              </div>
                              <div className="font-mono break-words space-y-0.5">
                                <div className="text-rose-700 dark:text-rose-300">
                                  <span className="text-slate-500 dark:text-slate-400 font-sans font-semibold mr-1">Prev:</span>
                                  {formatDiffValue(entry.before)}
                                </div>
                                <div className="text-emerald-700 dark:text-emerald-300">
                                  <span className="text-slate-500 dark:text-slate-400 font-sans font-semibold mr-1">Next:</span>
                                  {formatDiffValue(entry.after)}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Tablet / Desktop table (>= sm) */}
                        <div className="hidden sm:block overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300">
                              <tr>
                                <th className="py-2 px-3 font-bold">Path</th>
                                <th className="py-2 px-3 font-bold">Change</th>
                                <th className="py-2 px-3 font-bold">Previous</th>
                                <th className="py-2 px-3 font-bold">Next</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                              {diffs.map((entry) => (
                                <tr key={`${entry.path}-${entry.kind}`}>
                                  <td className="py-2 px-3 font-mono font-semibold text-slate-800 dark:text-slate-100 break-words">
                                    {entry.path}
                                  </td>
                                  <td className="py-2 px-3 whitespace-nowrap">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                        entry.kind === 'added'
                                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                                          : entry.kind === 'removed'
                                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200'
                                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'
                                      }`}
                                    >
                                      {entry.kind}
                                    </span>
                                  </td>
                                  <td className="py-2 px-3 font-mono text-rose-700 dark:text-rose-300 break-words">
                                    {formatDiffValue(entry.before)}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-emerald-700 dark:text-emerald-300 break-words">
                                    {formatDiffValue(entry.after)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}

                    {showRaw && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        <div>
                          <p className="text-[11px] font-bold uppercase text-rose-600 dark:text-rose-400 mb-1">
                            Previous Payload
                          </p>
                          <pre className="p-3 rounded-xl bg-slate-950 text-slate-100 text-[11px] overflow-x-auto max-h-64">
                            {JSON.stringify(rev.previous_payload, null, 2)}
                          </pre>
                        </div>
                        <div>
                          <p className="text-[11px] font-bold uppercase text-emerald-600 dark:text-emerald-400 mb-1">
                            Next Payload
                          </p>
                          <pre className="p-3 rounded-xl bg-slate-950 text-slate-100 text-[11px] overflow-x-auto max-h-64">
                            {JSON.stringify(rev.next_payload, null, 2)}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Rollback Confirmation */}
      <ConfirmDialog
        isOpen={rollbackTarget !== null}
        onClose={() => setRollbackTarget(null)}
        onConfirm={() => void handleConfirmRollback()}
        title="Confirm Config Rollback"
        confirmText="Restore Previous"
        cancelText="Cancel"
        confirmStyle="warning"
        isLoading={isRollingBack}
        message={
          rollbackTarget
            ? `Restore "${rollbackTarget.scope}.${rollbackTarget.section}" to the snapshot before revision ${rollbackTarget.id.slice(0, 8)}?\n\nA new Tier 3 audit revision will be appended automatically.`
            : ''
        }
      />

      {/* Pre-Import Review Dialog */}
      <NativeDialog
        isOpen={isImportModalOpen}
        onClose={() => !isApplyingImport && setIsImportModalOpen(false)}
        ariaLabelledBy={importDialogTitleId}
        dismissible={!isApplyingImport}
        className="max-w-2xl"
        panelClassName="bg-white dark:bg-slate-900 rounded-2xl p-5 sm:p-6 w-full shadow-2xl border border-slate-200 dark:border-slate-700 max-h-[85dvh] flex flex-col"
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h3 id={importDialogTitleId} className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Review JSON Import Bundle
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Validated via MindFlow pure-TS schema sanitizers. Select which sections to apply.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsImportModalOpen(false)}
            disabled={isApplyingImport}
            className="min-h-[44px] min-w-[44px] px-3 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all"
          >
            Close
          </button>
        </div>

        <div className="overflow-y-auto space-y-2.5 flex-1 pr-1">
          {importCandidates.map((cand) => {
            const checked = Boolean(selectedImportIds[cand.id]);
            const checkboxId = `import-sec-${cand.id}`;
            return (
              <div
                key={cand.id}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor={checkboxId}
                    className="flex items-center gap-3 cursor-pointer flex-1 min-w-0"
                  >
                    <input
                      id={checkboxId}
                      name={checkboxId}
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setSelectedImportIds((prev) => ({
                          ...prev,
                          [cand.id]: e.target.checked,
                        }))
                      }
                      className="h-5 w-5 rounded border-slate-300 text-indigo-600 shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-slate-800 dark:text-slate-100 block truncate">
                        {cand.label}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {cand.tierLabel} • {cand.diffCount} change{cand.diffCount === 1 ? '' : 's'}
                      </span>
                    </div>
                  </label>
                </div>

                {cand.diffs.length > 0 && (
                  <div className="text-[11px] font-mono bg-white dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-700 p-2.5 space-y-1 max-h-32 overflow-y-auto">
                    {cand.diffs.slice(0, 8).map((d) => (
                      <div key={d.path} className="break-all">
                        <span className="font-bold text-slate-700 dark:text-slate-200">{d.path}</span>
                        {': '}
                        <span className="text-rose-600 dark:text-rose-400">{formatDiffValue(d.before)}</span>
                        {' → '}
                        <span className="text-emerald-600 dark:text-emerald-400">{formatDiffValue(d.after)}</span>
                      </div>
                    ))}
                    {cand.diffs.length > 8 && (
                      <div className="text-slate-400">+{cand.diffs.length - 8} more changes</div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap justify-end gap-2.5 pt-4 mt-4 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setIsImportModalOpen(false)}
            disabled={isApplyingImport}
            className="min-h-[44px] px-4 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedCandidates.length === 0 || isApplyingImport}
            onClick={() => setIsImportConfirmOpen(true)}
            className="min-h-[44px] px-5 rounded-xl text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40 active:scale-95 transition-all"
          >
            Apply {selectedCandidates.length} Selected
          </button>
        </div>
      </NativeDialog>

      <ConfirmDialog
        isOpen={isImportConfirmOpen}
        onClose={() => !isApplyingImport && setIsImportConfirmOpen(false)}
        onConfirm={() => void handleApplyImport()}
        title="Apply Imported Configuration?"
        confirmText="Apply Now"
        cancelText="Back"
        confirmStyle="warning"
        isLoading={isApplyingImport}
        message={`Apply ${selectedCandidates.length} selected section${selectedCandidates.length === 1 ? '' : 's'}?\n\n${selectedCandidates.map((c) => `• ${c.label}`).join('\n')}\n\nEach section saves through optimistic version locking and records a Tier 3 revision snapshot.`}
      />
    </div>
  );
};
