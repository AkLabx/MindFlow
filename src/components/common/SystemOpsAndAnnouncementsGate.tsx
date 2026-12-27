import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import {
  AlertTriangle,
  ArrowUpCircle,
  ExternalLink,
  Info,
  RefreshCw,
  ShieldAlert,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { APP } from '@/config/app';
import { ROUTES } from '@/config/routes';
import {
  AnnouncementItem,
  DEFAULT_SYSTEM_OPS_CONFIG,
  SystemOpsConfig,
  isSafeHttpOrInternalUrl,
  mergeAnnouncements,
  mergeSystemOpsConfig,
} from '@/config/remoteConfigSchema';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useAuth } from '@/features/auth/context/AuthContext';
import { NativeDialog } from '@/components/ui/NativeDialog';

const DISMISSED_ANNOUNCEMENTS_KEY = 'mindflow_dismissed_announcements_v1';

const GATE_EXEMPT_EXACT_ROUTES = new Set<string>([
  ROUTES.HOME,
  ROUTES.LOGIN,
  ROUTES.SIGNUP,
  ROUTES.RESET_PASSWORD,
  ROUTES.PUBLIC_DELETION_REQUEST,
  ROUTES.ABOUT.PRIVACY_POLICY,
  ROUTES.ABOUT.TERMS_OF_USE,
]);

function normalizePathname(pathname: string): string {
  if (!pathname) return '/';
  const cleaned = pathname.trim();
  if (cleaned === '/') return '/';
  return cleaned.replace(/\/+$/, '') || '/';
}

function parseVersionSegments(raw: string): number[] | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^[vV]/, '').split('-')[0].split('+')[0].trim();
  if (!cleaned) return null;
  const parts = cleaned.split('.');
  const segments: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    segments.push(Number.parseInt(part, 10));
  }
  return segments.length > 0 ? segments : null;
}

/**
 * Compares 3-part or 4-part dot-delimited versions (e.g. `1.0.393` vs `1.0.393.4`).
 * Returns -1 when current < minimum, 0 when equal or unparseable, 1 when current > minimum.
 */
export function compareAppVersions(current: string, minimum: string): number {
  const curParts = parseVersionSegments(current);
  const minParts = parseVersionSegments(minimum);
  if (!curParts || !minParts) return 0;

  const maxLen = Math.max(curParts.length, minParts.length);
  for (let i = 0; i < maxLen; i += 1) {
    const a = curParts[i] ?? 0;
    const b = minParts[i] ?? 0;
    if (a < b) return -1;
    if (a > b) return 1;
  }
  return 0;
}

export function isWebVersionOutdated(currentVersion: string, minWebVersion: string): boolean {
  const curParts = parseVersionSegments(currentVersion);
  const minParts = parseVersionSegments(minWebVersion);
  if (!curParts || !minParts) return false;
  return compareAppVersions(currentVersion, minWebVersion) < 0;
}

export function isGateExemptRoute(pathname: string): boolean {
  return GATE_EXEMPT_EXACT_ROUTES.has(normalizePathname(pathname));
}

export function isAdminRoute(pathname: string): boolean {
  const norm = normalizePathname(pathname);
  return norm === ROUTES.ADMIN.ROOT || norm.startsWith('/admin/');
}

export function isAnnouncementSuppressedRoute(pathname: string): boolean {
  const norm = normalizePathname(pathname);
  return (
    norm === '/exam' ||
    norm.startsWith('/exam/') ||
    norm === '/quiz/session' ||
    norm.startsWith('/quiz/session/')
  );
}

export function isAnnouncementActiveNow(item: AnnouncementItem, nowMs: number = Date.now()): boolean {
  if (!item || !item.enabled) return false;
  if (!item.title.trim() && !item.message.trim()) return false;

  if (item.startsAt) {
    const startMs = Date.parse(item.startsAt);
    if (Number.isFinite(startMs) && nowMs < startMs) return false;
  }
  if (item.endsAt) {
    const endMs = Date.parse(item.endsAt);
    if (Number.isFinite(endMs) && nowMs >= endMs) return false;
  }
  return true;
}

export interface SystemOpsGateDecision {
  blockMode: 'none' | 'maintenance' | 'update_required';
  showAdminBypassNotice: boolean;
}

export interface ResolveSystemOpsGateParams {
  pathname: string;
  systemOps: SystemOpsConfig;
  isAdmin: boolean;
  authLoading: boolean;
  isOnline: boolean;
  isNativePlatform: boolean;
  currentWebVersion: string;
  androidVersionCode: number | null;
  isPreviewingSystemOps?: boolean;
}

export function resolveSystemOpsGateDecision(
  params: ResolveSystemOpsGateParams
): SystemOpsGateDecision {
  const {
    pathname,
    systemOps,
    isAdmin,
    authLoading,
    isOnline,
    isNativePlatform,
    currentWebVersion,
    androidVersionCode,
    isPreviewingSystemOps = false,
  } = params;

  if (isGateExemptRoute(pathname)) {
    return { blockMode: 'none', showAdminBypassNotice: false };
  }

  // Wait for AuthContext role resolution before locking out admins or returning students
  if (authLoading) {
    return { blockMode: 'none', showAdminBypassNotice: false };
  }

  if (!isOnline && systemOps.offlineGraceEnabled && !isPreviewingSystemOps) {
    return { blockMode: 'none', showAdminBypassNotice: false };
  }

  // Hard non-lockout invariant: verified admins on /admin* are never blocked when allowAdminBypass is enabled
  if (systemOps.allowAdminBypass && isAdmin && isAdminRoute(pathname)) {
    return { blockMode: 'none', showAdminBypassNotice: false };
  }

  const needsMaintenance = Boolean(systemOps.maintenanceEnabled);
  const needsUpdate = isNativePlatform
    ? androidVersionCode !== null &&
      androidVersionCode > 0 &&
      systemOps.minAndroidVersionCode > 1 &&
      androidVersionCode < systemOps.minAndroidVersionCode
    : isWebVersionOutdated(currentWebVersion, systemOps.minWebVersion);

  if (systemOps.allowAdminBypass && isAdmin && !isPreviewingSystemOps) {
    return {
      blockMode: 'none',
      showAdminBypassNotice: needsMaintenance || needsUpdate,
    };
  }

  if (needsMaintenance) {
    return { blockMode: 'maintenance', showAdminBypassNotice: false };
  }
  if (needsUpdate) {
    return { blockMode: 'update_required', showAdminBypassNotice: false };
  }

  return { blockMode: 'none', showAdminBypassNotice: false };
}

function readDismissedAnnouncementIds(): string[] {
  try {
    const raw = sessionStorage.getItem(DISMISSED_ANNOUNCEMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function persistDismissedAnnouncementIds(ids: string[]): void {
  try {
    sessionStorage.setItem(DISMISSED_ANNOUNCEMENTS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore restricted sessionStorage errors
  }
}

function isInternalRoute(url: string): boolean {
  return url.startsWith('/') && !url.startsWith('//');
}

export interface SystemOpsAndAnnouncementsGateProps {
  children: React.ReactNode;
  currentWebVersion?: string;
}

/**
 * Mounted INSIDE `<AppProvider>` (after DEC-0005 OAuth hash extraction & AuthContext role resolution).
 * Enforces maintenance / version-update gates without locking out auth recovery, offline grace,
 * or verified admins on `/admin*`, and renders scheduled announcements outside active exam/quiz sessions.
 */
export const SystemOpsAndAnnouncementsGate: React.FC<SystemOpsAndAnnouncementsGateProps> = ({
  children,
  currentWebVersion = APP.VERSION,
}) => {
  const location = useLocation();
  const navigate = useNavigate();

  const { config, previewConfig, isPreviewing } = useAppConfigStore(
    useShallow((state) => ({
      config: state.config,
      previewConfig: state.previewConfig,
      isPreviewing: state.isPreviewing,
    }))
  );

  const { isAdmin, loading: authLoading, user } = useAuth();

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const [androidVersionCode, setAndroidVersionCode] = useState<number | null>(null);
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => readDismissedAnnouncementIds());

  const isNativePlatform = useMemo(() => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!isNativePlatform) return;
    let active = true;
    const fetchBuildInfo = async () => {
      try {
        if (typeof CapacitorApp?.getInfo !== 'function') return;
        const info = await CapacitorApp.getInfo();
        const parsed = Number.parseInt(String(info?.build ?? ''), 10);
        if (active && Number.isFinite(parsed) && parsed > 0) {
          setAndroidVersionCode(parsed);
        }
      } catch {
        // Ignore gracefully on unsupported platforms
      }
    };
    void fetchBuildInfo();
    return () => {
      active = false;
    };
  }, [isNativePlatform]);

  const isPreviewingSystemOps = Boolean(isPreviewing && previewConfig?.system_ops);
  const isPreviewingAnnouncements = Boolean(isPreviewing && previewConfig?.announcements);

  const activeSystemOps = useMemo(
    () =>
      mergeSystemOpsConfig(
        isPreviewingSystemOps
          ? previewConfig?.system_ops
          : (config.system_ops ?? DEFAULT_SYSTEM_OPS_CONFIG)
      ),
    [config.system_ops, isPreviewingSystemOps, previewConfig?.system_ops]
  );

  const activeAnnouncementSource = useMemo(
    () =>
      mergeAnnouncements(
        isPreviewingAnnouncements ? previewConfig?.announcements : config.announcements
      ),
    [config.announcements, isPreviewingAnnouncements, previewConfig?.announcements]
  );

  const decision = resolveSystemOpsGateDecision({
    pathname: location.pathname,
    systemOps: activeSystemOps,
    isAdmin,
    authLoading,
    isOnline,
    isNativePlatform,
    currentWebVersion,
    androidVersionCode,
    isPreviewingSystemOps,
  });

  const handleDismissAnnouncement = (id: string) => {
    setDismissedIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      persistDismissedAnnouncementIds(next);
      return next;
    });
  };

  const handleAnnouncementCta = (item: AnnouncementItem) => {
    const safeUrl = isSafeHttpOrInternalUrl(item.targetRoute) ? item.targetRoute.trim() : '';
    if (!safeUrl) return;
    if (isInternalRoute(safeUrl)) {
      navigate(safeUrl);
    } else {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    }
    if (item.dismissible) {
      handleDismissAnnouncement(item.id);
    }
  };

  // Block Screen: Maintenance
  if (decision.blockMode === 'maintenance') {
    return (
      <main
        role="alert"
        aria-live="assertive"
        className="min-h-[100dvh] w-full flex flex-col items-center justify-center px-6 py-10 pb-[calc(2.5rem+env(safe-area-inset-bottom))] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      >
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300 flex items-center justify-center">
            <Wrench className="w-8 h-8" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {activeSystemOps.maintenanceTitle}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeSystemOps.maintenanceMessage}
            </p>
          </div>
          {activeSystemOps.maintenanceEta && (
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-xs font-semibold text-amber-800 dark:text-amber-200">
              <span>Expected back:</span>
              <span>{activeSystemOps.maintenanceEta}</span>
            </div>
          )}
          <div className="flex flex-col gap-3 pt-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Refresh</span>
            </button>
            {!user && (
              <button
                type="button"
                onClick={() => navigate(ROUTES.HOME)}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all touch-manipulation cursor-pointer"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  // Block Screen: Update Required
  if (decision.blockMode === 'update_required') {
    const rawUpdateUrl = activeSystemOps.updateUrl.trim();
    const safeUpdateUrl =
      rawUpdateUrl && isSafeHttpOrInternalUrl(rawUpdateUrl) ? rawUpdateUrl : '';
    const isExternalUpdate = Boolean(safeUpdateUrl) && !isInternalRoute(safeUpdateUrl);
    const currentDisplayVersion = isNativePlatform
      ? `Build ${androidVersionCode ?? 'Unknown'}`
      : `v${currentWebVersion}`;
    const requiredDisplayVersion = isNativePlatform
      ? `Build ${activeSystemOps.minAndroidVersionCode}+`
      : `v${activeSystemOps.minWebVersion}+`;

    return (
      <main
        role="alert"
        aria-live="assertive"
        className="min-h-[100dvh] w-full flex flex-col items-center justify-center px-6 py-10 pb-[calc(2.5rem+env(safe-area-inset-bottom))] bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      >
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300 flex items-center justify-center">
            <ArrowUpCircle className="w-8 h-8" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Update Required
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeSystemOps.updateMessage}
            </p>
          </div>
          <div className="inline-flex flex-wrap items-center justify-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <span>Current: {currentDisplayVersion}</span>
            <span aria-hidden="true">•</span>
            <span>Required: {requiredDisplayVersion}</span>
          </div>
          <div className="flex flex-col gap-3 pt-2">
            {isExternalUpdate ? (
              <a
                href={safeUpdateUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all touch-manipulation"
              >
                <span>Update Now</span>
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            ) : safeUpdateUrl ? (
              <button
                type="button"
                onClick={() => navigate(safeUpdateUrl)}
                className="w-full min-h-[44px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
              >
                <span>Update Now</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="w-full min-h-[44px] px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>Update Now</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all touch-manipulation cursor-pointer"
            >
              Refresh
            </button>
          </div>
        </div>
      </main>
    );
  }

  // Announcements evaluation (strictly suppressed on active /exam/* and /quiz/session/* routes)
  const suppressAnnouncements = isAnnouncementSuppressedRoute(location.pathname);
  const nowMs = Date.now();
  const visibleAnnouncements = suppressAnnouncements
    ? []
    : activeAnnouncementSource.filter((item) => {
        if (!isAnnouncementActiveNow(item, nowMs)) return false;
        if (!isPreviewingAnnouncements && dismissedIds.includes(item.id)) return false;
        return true;
      });

  const bannerAnnouncements = visibleAnnouncements.filter((item) => item.displayType === 'banner');
  const activeModalAnnouncement =
    !isAdminRoute(location.pathname) || isPreviewingAnnouncements
      ? (visibleAnnouncements.find((item) => item.displayType === 'modal') ?? null)
      : null;

  const getSeverityStyles = (severity: AnnouncementItem['severity']) => {
    switch (severity) {
      case 'error':
        return {
          bar: 'bg-rose-600 text-white border-rose-700',
          iconWrap: 'bg-rose-100 text-rose-600 dark:bg-rose-900/40 dark:text-rose-300',
          cta: 'bg-white/20 hover:bg-white/30 text-white',
          Icon: XCircle,
        };
      case 'warning':
        return {
          bar: 'bg-amber-500 text-slate-950 border-amber-600',
          iconWrap: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
          cta: 'bg-slate-950/15 hover:bg-slate-950/25 text-slate-950',
          Icon: AlertTriangle,
        };
      default:
        return {
          bar: 'bg-indigo-600 text-white border-indigo-700',
          iconWrap: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-300',
          cta: 'bg-white/20 hover:bg-white/30 text-white',
          Icon: Info,
        };
    }
  };

  const modalStyles = activeModalAnnouncement
    ? getSeverityStyles(activeModalAnnouncement.severity)
    : null;
  const modalSafeUrl =
    activeModalAnnouncement && isSafeHttpOrInternalUrl(activeModalAnnouncement.targetRoute)
      ? activeModalAnnouncement.targetRoute.trim()
      : '';

  return (
    <>
      {decision.showAdminBypassNotice && !isAdminRoute(location.pathname) && (
        <div
          role="status"
          className="w-full px-3 sm:px-4 py-2 bg-amber-100 dark:bg-amber-950/70 border-b border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-100"
        >
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Maintenance / Update gate active for students (Admin Bypass)</span>
            </span>
            <button
              type="button"
              onClick={() => navigate(`${ROUTES.ADMIN.APP_CONFIG}?section=system-ops`)}
              className="min-h-[44px] px-3 rounded-xl bg-amber-200/80 dark:bg-amber-900/60 hover:bg-amber-300 dark:hover:bg-amber-800 font-bold active:scale-95 transition-all touch-manipulation cursor-pointer"
            >
              Open System Ops
            </button>
          </div>
        </div>
      )}

      {bannerAnnouncements.length > 0 && (
        <div className="w-full relative z-[8900]" aria-label="Announcements">
          {bannerAnnouncements.map((item) => {
            const styles = getSeverityStyles(item.severity);
            const Icon = styles.Icon;
            const safeUrl = isSafeHttpOrInternalUrl(item.targetRoute)
              ? item.targetRoute.trim()
              : '';
            return (
              <div
                key={item.id}
                role="region"
                aria-label={item.title || 'Announcement'}
                className={`w-full px-3 sm:px-4 py-2 border-b ${styles.bar}`}
              >
                <div className="max-w-6xl mx-auto flex items-center gap-3 min-w-0">
                  <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1 text-xs sm:text-sm leading-snug">
                    {item.title && <span className="font-bold mr-1.5">{item.title}</span>}
                    {item.message && <span>{item.message}</span>}
                  </div>
                  {safeUrl && item.ctaLabel && (
                    <button
                      type="button"
                      onClick={() => handleAnnouncementCta(item)}
                      className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 active:scale-95 transition-all touch-manipulation cursor-pointer ${styles.cta}`}
                    >
                      {item.ctaLabel}
                    </button>
                  )}
                  {item.dismissible && (
                    <button
                      type="button"
                      onClick={() => handleDismissAnnouncement(item.id)}
                      aria-label={`Dismiss announcement ${item.title || item.id}`}
                      className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center shrink-0 hover:bg-black/10 active:scale-95 transition-all touch-manipulation cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {children}

      {activeModalAnnouncement && modalStyles && (
        <NativeDialog
          isOpen
          onClose={() => handleDismissAnnouncement(activeModalAnnouncement.id)}
          dismissible={activeModalAnnouncement.dismissible}
          ariaLabelledBy="mf-announcement-modal-title"
          ariaDescribedBy="mf-announcement-modal-desc"
          className="max-w-md"
          panelClassName="bg-white dark:bg-slate-900 rounded-3xl p-6 w-full shadow-2xl border border-slate-200 dark:border-slate-700 space-y-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${modalStyles.iconWrap}`}>
                <modalStyles.Icon className="w-5 h-5" aria-hidden="true" />
              </div>
              <h2
                id="mf-announcement-modal-title"
                className="text-lg font-bold text-slate-900 dark:text-white leading-snug"
              >
                {activeModalAnnouncement.title || 'Announcement'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => handleDismissAnnouncement(activeModalAnnouncement.id)}
              aria-label="Close announcement"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 active:scale-95 transition-all touch-manipulation cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          <p
            id="mf-announcement-modal-desc"
            className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line"
          >
            {activeModalAnnouncement.message}
          </p>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleDismissAnnouncement(activeModalAnnouncement.id)}
              className="min-h-[44px] px-4 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all touch-manipulation cursor-pointer"
            >
              {activeModalAnnouncement.dismissible ? 'Dismiss' : 'Close'}
            </button>
            {modalSafeUrl && activeModalAnnouncement.ctaLabel && (
              <button
                type="button"
                onClick={() => handleAnnouncementCta(activeModalAnnouncement)}
                className="min-h-[44px] px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold active:scale-95 transition-all touch-manipulation cursor-pointer"
              >
                {activeModalAnnouncement.ctaLabel}
              </button>
            )}
          </div>
        </NativeDialog>
      )}
    </>
  );
};
