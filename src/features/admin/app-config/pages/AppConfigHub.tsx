import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Palette,
  Loader2,
  Layout,
  Image,
  Compass,
  Radio,
  Megaphone,
  ServerCrash,
  Flag,
  CreditCard,
  LifeBuoy,
  History,
  ShieldCheck,
  Clock,
} from 'lucide-react';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { IntroConfigPanel } from '../components/IntroConfigPanel';
import { ThemeConfigPanel } from '../components/ThemeConfigPanel';
import { BrandingConfigPanel } from '../components/BrandingConfigPanel';
import { LoadingConfigPanel } from '../components/LoadingConfigPanel';
import { OnboardingConfigPanel } from '../components/OnboardingConfigPanel';
import { LiveTalkConfigPanel } from '../components/LiveTalkConfigPanel';
import { ConfigHistoryPanel } from '../components/ConfigHistoryPanel';
import { SystemOpsConfigPanel } from '../components/SystemOpsConfigPanel';
import { FeatureFlagsConfigPanel } from '../components/FeatureFlagsConfigPanel';
import { AnnouncementsConfigPanel } from '../components/AnnouncementsConfigPanel';

export type AppConfigGroupId = 'experience' | 'layout-comms' | 'platform-ops' | 'governance';

export type AppConfigSectionId =
  | 'intro'
  | 'onboarding'
  | 'theme'
  | 'loading'
  | 'branding'
  | 'dashboard'
  | 'announcements'
  | 'system-ops'
  | 'feature-flags'
  | 'payments'
  | 'support-legal'
  | 'live-ai'
  | 'history';

type TierBadgeType = 'tier1' | 'tier2' | 'tier3';

interface SectionMeta {
  id: AppConfigSectionId;
  groupId: AppConfigGroupId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  tier: TierBadgeType;
  targetRelease?: string;
}

interface GroupMeta {
  id: AppConfigGroupId;
  label: string;
}

export const APP_CONFIG_GROUPS: readonly GroupMeta[] = [
  { id: 'experience', label: 'Experience' },
  { id: 'layout-comms', label: 'Layout & Comms' },
  { id: 'platform-ops', label: 'Platform & Ops' },
  { id: 'governance', label: 'Governance' },
] as const;

export const APP_CONFIG_SECTIONS: readonly SectionMeta[] = [
  // Group 1: Experience (5)
  {
    id: 'intro',
    groupId: 'experience',
    label: 'Intro',
    description: 'Startup splash animation module, duration, and skip delay.',
    icon: Sparkles,
    tier: 'tier1',
  },
  {
    id: 'onboarding',
    groupId: 'experience',
    label: 'Onboarding',
    description: 'Mindy 3D companion stages, prompts, and finale quick actions.',
    icon: Compass,
    tier: 'tier2',
  },
  {
    id: 'theme',
    groupId: 'experience',
    label: 'Theme',
    description: 'Default light/dark mode, accent color, and typography.',
    icon: Palette,
    tier: 'tier1',
  },
  {
    id: 'loading',
    groupId: 'experience',
    label: 'Loading',
    description: 'Global spinner variant, rotation speed, and brain emblem.',
    icon: Loader2,
    tier: 'tier1',
  },
  {
    id: 'branding',
    groupId: 'experience',
    label: 'Branding',
    description: 'App name, tagline, logo asset, and version notice banner.',
    icon: Image,
    tier: 'tier1',
  },
  // Group 2: Layout & Comms (2)
  {
    id: 'dashboard',
    groupId: 'layout-comms',
    label: 'Dashboard',
    description: 'Guarded 4-section Home ordering, visibility, and quick actions.',
    icon: Layout,
    tier: 'tier2',
    targetRelease: 'v1.0.393.5',
  },
  {
    id: 'announcements',
    groupId: 'layout-comms',
    label: 'Announcements',
    description: 'Scheduled campaign banners and dismissible in-app notices.',
    icon: Megaphone,
    tier: 'tier1',
  },
  // Group 3: Platform & Ops (5)
  {
    id: 'system-ops',
    groupId: 'platform-ops',
    label: 'System Ops',
    description: 'Maintenance lock screen, admin bypass, and force-update gates.',
    icon: ServerCrash,
    tier: 'tier1',
  },
  {
    id: 'feature-flags',
    groupId: 'platform-ops',
    label: 'Feature Flags',
    description: 'Authenticated module toggles, beta gates, and launch windows.',
    icon: Flag,
    tier: 'tier2',
  },
  {
    id: 'payments',
    groupId: 'platform-ops',
    label: 'Payments & UPI',
    description: 'UPI handle, payee name, SLA message, and payment help links.',
    icon: CreditCard,
    tier: 'tier2',
    targetRelease: 'v1.0.393.5',
  },
  {
    id: 'support-legal',
    groupId: 'platform-ops',
    label: 'Support & Legal',
    description: 'Support email, social links, Terms, Privacy, and Deletion URLs.',
    icon: LifeBuoy,
    tier: 'tier2',
    targetRelease: 'v1.0.393.5',
  },
  {
    id: 'live-ai',
    groupId: 'platform-ops',
    label: 'Live AI',
    description: 'Live voice proxy backend, health probes, and AI quota caps.',
    icon: Radio,
    tier: 'tier2',
  },
  // Group 4: Governance (1)
  {
    id: 'history',
    groupId: 'governance',
    label: 'History & Rollback',
    description: 'Immutable audit trail, structured diffs, rollback, and JSON I/O.',
    icon: History,
    tier: 'tier3',
  },
] as const;

const VALID_SECTION_IDS = new Set<string>(APP_CONFIG_SECTIONS.map((s) => s.id));

const TIER_BADGE_MAP: Record<TierBadgeType, { label: string; className: string }> = {
  tier1: {
    label: 'Tier 1 • Public Shell',
    className: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200',
  },
  tier2: {
    label: 'Tier 2 • Auth Only',
    className: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200',
  },
  tier3: {
    label: 'Tier 3 • Admin Only',
    className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200',
  },
};

function resolveValidSection(raw: string | null): AppConfigSectionId {
  if (raw && VALID_SECTION_IDS.has(raw)) return raw as AppConfigSectionId;
  return 'intro';
}

const UpcomingSectionPanel: React.FC<{ meta: SectionMeta; stats: Array<{ label: string; value: string }> }> = ({
  meta,
  stats,
}) => {
  const Icon = meta.icon;
  return (
    <div className="py-10 px-4 sm:px-6 text-center max-w-xl mx-auto space-y-5">
      <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/70 dark:border-indigo-800/60 flex items-center justify-center text-indigo-600 dark:text-indigo-300">
        <Icon className="w-7 h-7" aria-hidden="true" />
      </div>
      <div className="space-y-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
          Editor scheduled for {meta.targetRelease}
        </div>
        <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100">{meta.label}</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400">{meta.description}</p>
      </div>

      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left pt-2">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700"
          >
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {stat.label}
            </dt>
            <dd className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-0.5">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Underlying 3-tier schema, RLS policies, and JSON Export/Import support are already live in Governance → History & Rollback.
      </p>
    </div>
  );
};

export const AppConfigHub: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { config, runtimeConfig, isRuntimeInitialized, initializeRuntimeConfig } =
    useAppConfigStore();

  const activeSectionId = resolveValidSection(searchParams.get('section'));
  const activeMeta = useMemo(
    () => APP_CONFIG_SECTIONS.find((s) => s.id === activeSectionId) ?? APP_CONFIG_SECTIONS[0],
    [activeSectionId]
  );

  const [dirtyMap, setDirtyMap] = useState<Partial<Record<AppConfigSectionId, boolean>>>({});
  const [pendingSectionId, setPendingSectionId] = useState<AppConfigSectionId | null>(null);

  const isActiveDirty = Boolean(dirtyMap[activeSectionId]);
  const hasAnyDirty = useMemo(() => Object.values(dirtyMap).some(Boolean), [dirtyMap]);

  // Ensure Tier 2 runtime config & flags are hydrated when entering Admin Hub
  useEffect(() => {
    if (!isRuntimeInitialized) {
      void initializeRuntimeConfig();
    }
  }, [isRuntimeInitialized, initializeRuntimeConfig]);

  // Normalize missing or invalid ?section= query param deterministically
  useEffect(() => {
    const raw = searchParams.get('section');
    if (raw !== activeSectionId) {
      const next = new URLSearchParams(searchParams);
      next.set('section', activeSectionId);
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, activeSectionId, setSearchParams]);

  // Warn before browser refresh/tab close when edits are unsaved
  useEffect(() => {
    if (!hasAnyDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasAnyDirty]);

  const handleDirtyChange = useCallback((sectionId: AppConfigSectionId, dirty: boolean) => {
    setDirtyMap((prev) => {
      if (Boolean(prev[sectionId]) === dirty) return prev;
      return { ...prev, [sectionId]: dirty };
    });
  }, []);

  const commitSectionSwitch = useCallback(
    (nextSectionId: AppConfigSectionId) => {
      const next = new URLSearchParams(searchParams);
      next.set('section', nextSectionId);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const requestSectionSwitch = (nextSectionId: AppConfigSectionId) => {
    if (nextSectionId === activeSectionId) return;
    if (isActiveDirty) {
      setPendingSectionId(nextSectionId);
      return;
    }
    commitSectionSwitch(nextSectionId);
  };

  const handleGroupSwitch = (groupId: AppConfigGroupId) => {
    const firstInGroup = APP_CONFIG_SECTIONS.find((s) => s.groupId === groupId);
    if (firstInGroup) {
      requestSectionSwitch(firstInGroup.id);
    }
  };

  const handleConfirmDiscard = () => {
    const target = pendingSectionId;
    setDirtyMap((prev) => ({ ...prev, [activeSectionId]: false }));
    setPendingSectionId(null);
    if (target) {
      commitSectionSwitch(target);
    }
  };

  const activeGroupSections = useMemo(
    () => APP_CONFIG_SECTIONS.filter((s) => s.groupId === activeMeta.groupId),
    [activeMeta.groupId]
  );

  const upcomingStats = useMemo<Record<string, Array<{ label: string; value: string }>>>(() => {
    return {
      dashboard: [
        { label: 'Visible Home Sections', value: `${4 - (runtimeConfig.dashboard.hiddenSections?.length ?? 0)} / 4` },
        { label: 'Quick Actions Enabled', value: `${runtimeConfig.dashboard.quickActions.filter((q) => q.enabled).length} / 4` },
      ],
      payments: [
        { label: 'UPI ID Configured', value: runtimeConfig.payments.upiId ? 'Yes' : 'Not set' },
        { label: 'Payee Name', value: runtimeConfig.payments.payeeName || 'Not set' },
      ],
      'support-legal': [
        { label: 'Support Email', value: runtimeConfig.support_legal.supportEmail ? 'Configured' : 'Not set' },
        { label: 'Legal Routes', value: 'Terms / Privacy / Delete' },
      ],
    };
  }, [runtimeConfig]);

  const introDirtyCb = useCallback((d: boolean) => handleDirtyChange('intro', d), [handleDirtyChange]);
  const onboardingDirtyCb = useCallback((d: boolean) => handleDirtyChange('onboarding', d), [handleDirtyChange]);
  const themeDirtyCb = useCallback((d: boolean) => handleDirtyChange('theme', d), [handleDirtyChange]);
  const loadingDirtyCb = useCallback((d: boolean) => handleDirtyChange('loading', d), [handleDirtyChange]);
  const brandingDirtyCb = useCallback((d: boolean) => handleDirtyChange('branding', d), [handleDirtyChange]);
  const announcementsDirtyCb = useCallback(
    (d: boolean) => handleDirtyChange('announcements', d),
    [handleDirtyChange]
  );
  const systemOpsDirtyCb = useCallback(
    (d: boolean) => handleDirtyChange('system-ops', d),
    [handleDirtyChange]
  );
  const featureFlagsDirtyCb = useCallback(
    (d: boolean) => handleDirtyChange('feature-flags', d),
    [handleDirtyChange]
  );

  const tierBadge = TIER_BADGE_MAP[activeMeta.tier];

  return (
    <div className="space-y-5 pb-12 overflow-x-clip">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-500 shrink-0" aria-hidden="true" />
            <span>Remote App Administration & Config</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            3-tier least-privilege remote controls across Experience, Layout & Comms, Platform & Ops, and Governance.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 shrink-0 self-start sm:self-auto">
          <ShieldCheck className="w-4 h-4 text-emerald-500" aria-hidden="true" />
          <span>UI v{config.version} • Runtime v{runtimeConfig.version}</span>
        </div>
      </div>

      {/* Mobile Sticky Group Switcher + Section Pills (< lg) */}
      <div className="lg:hidden sticky top-0 z-20 -mx-1 px-1 py-2 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-md space-y-2 border-b border-slate-200/80 dark:border-slate-800/80">
        <nav aria-label="Configuration groups" className="flex gap-2 overflow-x-auto hide-scrollbar pb-0.5">
          {APP_CONFIG_GROUPS.map((group) => {
            const isGroupActive = group.id === activeMeta.groupId;
            const groupHasDirty = APP_CONFIG_SECTIONS.some(
              (s) => s.groupId === group.id && dirtyMap[s.id]
            );
            return (
              <button
                key={group.id}
                type="button"
                aria-pressed={isGroupActive}
                onClick={() => handleGroupSwitch(group.id)}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 shrink-0 active:scale-95 transition-all touch-manipulation cursor-pointer ${
                  isGroupActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
                }`}
              >
                <span>{group.label}</span>
                {groupHasDirty && (
                  <span
                    className="w-2 h-2 rounded-full bg-amber-400 shrink-0"
                    aria-label="Unsaved changes"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div
          role="tablist"
          aria-label={`${APP_CONFIG_GROUPS.find((g) => g.id === activeMeta.groupId)?.label ?? ''} sections`}
          className="flex gap-2 overflow-x-auto hide-scrollbar pb-0.5"
        >
          {activeGroupSections.map((section) => {
            const Icon = section.icon;
            const isActive = section.id === activeSectionId;
            const isDirty = Boolean(dirtyMap[section.id]);
            return (
              <button
                key={section.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => requestSectionSwitch(section.id)}
                className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap flex items-center gap-1.5 shrink-0 border active:scale-95 transition-all touch-manipulation cursor-pointer ${
                  isActive
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 border-indigo-300 dark:border-indigo-700'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{section.label}</span>
                {isDirty && (
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" aria-label="Unsaved changes" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Grouped Vertical Rail + Active Content Panel */}
      <div className="lg:grid lg:grid-cols-[240px_1fr] lg:gap-6 items-start">
        <aside className="hidden lg:block sticky top-4">
          <nav
            aria-label="Remote configuration sections"
            className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-3 space-y-4 shadow-sm"
          >
            {APP_CONFIG_GROUPS.map((group) => {
              const items = APP_CONFIG_SECTIONS.filter((s) => s.groupId === group.id);
              return (
                <div key={group.id} className="space-y-1">
                  <p className="px-3 pt-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    {group.label}
                  </p>
                  {items.map((section) => {
                    const Icon = section.icon;
                    const isActive = section.id === activeSectionId;
                    const isDirty = Boolean(dirtyMap[section.id]);
                    return (
                      <button
                        key={section.id}
                        type="button"
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => requestSectionSwitch(section.id)}
                        className={`w-full min-h-[44px] px-3 rounded-xl text-sm font-semibold flex items-center justify-between gap-2 text-left active:scale-95 transition-all touch-manipulation cursor-pointer ${
                          isActive
                            ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-500/20'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{section.label}</span>
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          {isDirty && (
                            <span
                              className="w-2 h-2 rounded-full bg-amber-400"
                              aria-label="Unsaved changes"
                            />
                          )}
                          {section.targetRelease && !isActive && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                              Soon
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </nav>
        </aside>

        {/* Active Panel Container */}
        <section
          aria-label={activeMeta.label}
          className="bg-white dark:bg-slate-900 rounded-3xl p-4 sm:p-6 md:p-8 shadow-sm border border-slate-200 dark:border-slate-800 min-w-0"
        >
          {/* Active Section Tier Metadata Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${tierBadge.className}`}>
                {tierBadge.label}
              </span>
              {isActiveDirty && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
                  Unsaved changes
                </span>
              )}
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {APP_CONFIG_GROUPS.find((g) => g.id === activeMeta.groupId)?.label} / {activeMeta.label}
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={activeSectionId}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16 }}
            >
              {activeSectionId === 'intro' && <IntroConfigPanel onDirtyChange={introDirtyCb} />}
              {activeSectionId === 'onboarding' && (
                <OnboardingConfigPanel onDirtyChange={onboardingDirtyCb} />
              )}
              {activeSectionId === 'theme' && <ThemeConfigPanel onDirtyChange={themeDirtyCb} />}
              {activeSectionId === 'loading' && (
                <LoadingConfigPanel onDirtyChange={loadingDirtyCb} />
              )}
              {activeSectionId === 'branding' && (
                <BrandingConfigPanel onDirtyChange={brandingDirtyCb} />
              )}
              {activeSectionId === 'announcements' && (
                <AnnouncementsConfigPanel onDirtyChange={announcementsDirtyCb} />
              )}
              {activeSectionId === 'system-ops' && (
                <SystemOpsConfigPanel onDirtyChange={systemOpsDirtyCb} />
              )}
              {activeSectionId === 'feature-flags' && (
                <FeatureFlagsConfigPanel onDirtyChange={featureFlagsDirtyCb} />
              )}
              {activeSectionId === 'live-ai' && <LiveTalkConfigPanel />}
              {activeSectionId === 'history' && <ConfigHistoryPanel />}

              {activeMeta.targetRelease && (
                <UpcomingSectionPanel
                  meta={activeMeta}
                  stats={upcomingStats[activeSectionId] ?? []}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </section>
      </div>

      {/* Unsaved-Changes Dirty Guard */}
      <ConfirmDialog
        isOpen={pendingSectionId !== null}
        onClose={() => setPendingSectionId(null)}
        onConfirm={handleConfirmDiscard}
        title="Discard unsaved changes?"
        message={`You have unsaved edits in "${activeMeta.label}". Leave without publishing and discard your local draft?`}
        confirmText="Discard & Switch"
        cancelText="Stay Here"
        confirmStyle="warning"
      />
    </div>
  );
};
