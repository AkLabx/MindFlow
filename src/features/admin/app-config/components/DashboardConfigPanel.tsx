import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Layout,
  Loader2,
  Megaphone,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  DEFAULT_DASHBOARD_LAYOUT_CONFIG,
  DashboardLayoutConfig,
  HomeSectionId,
  QuickActionOverride,
  mergeAnnouncements,
  mergeDashboardLayoutConfig,
} from '@/config/remoteConfigSchema';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useNotificationStore } from '@/stores/useNotificationStore';

export interface DashboardConfigPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

const HOME_SECTION_META: Record<HomeSectionId, { label: string; description: string }> = {
  greeting: {
    label: 'Greeting & Resume Strip',
    description: "Hero greeting, Mindy button, Today's Plan, Saved Questions, Resume Quiz, and Quiz History.",
  },
  prepared_mocks: {
    label: 'Prepared Mock Tests Shortcut',
    description: 'Entry shortcut card to curated BPSC, SSC, and state exam mock series.',
  },
  quick_actions: {
    label: 'Quick Actions Grid',
    description: '4 systematic study-path tiles below the mock tests shortcut.',
  },
  progress: {
    label: 'User Progress Card',
    description: 'Average score, completed quizzes, correct answers, and time spent summary.',
  },
};

const QUICK_ACTION_DESTINATIONS: Record<QuickActionOverride['id'], string> = {
  'chapter-practice': 'Routes to /dashboard/subjects',
  custom: 'Routes to /mcqs (Custom Quiz Studio)',
  english: 'Routes to /english (Vocab & Grammar)',
  'mistake-notebook': 'Routes to /mistake-notebook',
};

export const DashboardConfigPanel: React.FC<DashboardConfigPanelProps> = ({ onDirtyChange }) => {
  const { config, runtimeConfig, updateRuntimeConfig, isLoading } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  const greetingSubtitleId = useId();
  const campaignSelectId = useId();

  const normalizedRemote = useMemo(
    () => mergeDashboardLayoutConfig(runtimeConfig.dashboard),
    [runtimeConfig.dashboard]
  );
  const availableAnnouncements = useMemo(
    () => mergeAnnouncements(config.announcements),
    [config.announcements]
  );

  const [draft, setDraft] = useState<DashboardLayoutConfig>(normalizedRemote);
  const [hasRemoteUpdateWhileDirty, setHasRemoteUpdateWhileDirty] = useState(false);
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

  const handleReloadLatest = () => {
    setDraft(normalizedRemote);
    setSyncedSnapshot(savedSnapshot);
    setHasRemoteUpdateWhileDirty(false);
    setValidationError(null);
  };

  const handleReset = () => {
    setDraft(DEFAULT_DASHBOARD_LAYOUT_CONFIG);
    setValidationError(null);
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    setDraft((prev) => {
      const targetIndex = index + delta;
      if (targetIndex < 0 || targetIndex >= prev.sectionOrder.length) return prev;
      const nextOrder = [...prev.sectionOrder];
      const [moved] = nextOrder.splice(index, 1);
      nextOrder.splice(targetIndex, 0, moved);
      return { ...prev, sectionOrder: nextOrder };
    });
    setValidationError(null);
  };

  const toggleSectionVisibility = (sectionId: HomeSectionId, isVisible: boolean) => {
    setDraft((prev) => {
      const hiddenSet = new Set(prev.hiddenSections);
      if (isVisible) {
        hiddenSet.delete(sectionId);
      } else {
        const remainingVisible = prev.sectionOrder.filter(
          (id) => id !== sectionId && !hiddenSet.has(id)
        );
        if (remainingVisible.length === 0) {
          setValidationError('At least one Home section must remain visible.');
          return prev;
        }
        hiddenSet.add(sectionId);
      }
      setValidationError(null);
      return {
        ...prev,
        hiddenSections: prev.sectionOrder.filter((id) => hiddenSet.has(id)),
      };
    });
  };

  const updateQuickAction = (
    id: QuickActionOverride['id'],
    patch: Partial<Pick<QuickActionOverride, 'label' | 'badge' | 'enabled'>>
  ) => {
    setDraft((prev) => ({
      ...prev,
      quickActions: prev.quickActions.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
    setValidationError(null);
  };

  const handlePublish = async () => {
    const visibleCount = draft.sectionOrder.filter(
      (id) => !draft.hiddenSections.includes(id)
    ).length;
    if (visibleCount === 0) {
      setValidationError('At least one Home section must remain visible.');
      return;
    }

    const sanitized = mergeDashboardLayoutConfig(draft);
    setValidationError(null);
    try {
      await updateRuntimeConfig('dashboard', sanitized, 'Updated dashboard layout config');
      setDraft(sanitized);
      setSyncedSnapshot(JSON.stringify(sanitized));
      setHasRemoteUpdateWhileDirty(false);
      showToast({
        title: 'Published',
        message: 'Dashboard layout updated for students.',
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Publish Failed',
        message: 'Could not update dashboard layout. Please refresh and try again.',
        variant: 'error',
      });
    }
  };

  const missingCampaignSelected =
    Boolean(draft.campaignAnnouncementId) &&
    !availableAnnouncements.some((item) => item.id === draft.campaignAnnouncementId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            Dashboard Layout & Quick Actions
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tier 2 guarded 4-section Home ceiling (DEC-0029): reorder, toggle visibility, and tune quick actions.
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
          <span>Remote dashboard settings updated while you were editing. Your local draft is preserved.</span>
          <button
            type="button"
            onClick={handleReloadLatest}
            className="min-h-[44px] px-3 rounded-lg font-bold bg-amber-200/80 dark:bg-amber-900/60 hover:bg-amber-300 dark:hover:bg-amber-800 flex items-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reload latest</span>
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

      {/* 1. Guarded 4-Section Home Ordering & Visibility */}
      <fieldset className="space-y-3 bg-slate-50 dark:bg-slate-800/50 p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <legend className="px-2 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Layout className="w-4 h-4 text-indigo-500" aria-hidden="true" />
          <span>Home Section Order & Visibility (4 Sections Max)</span>
        </legend>

        <div className="space-y-2.5">
          {draft.sectionOrder.map((sectionId, idx) => {
            const meta = HOME_SECTION_META[sectionId];
            const isVisible = !draft.hiddenSections.includes(sectionId);
            const checkboxId = `home-section-visible-${sectionId}`;

            return (
              <div
                key={sectionId}
                className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-colors ${
                  isVisible
                    ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'
                    : 'bg-slate-100/70 dark:bg-slate-900/40 border-dashed border-slate-300 dark:border-slate-700 opacity-80'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold shrink-0">
                      {idx + 1}
                    </span>
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {meta.label}
                    </p>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 pl-8">
                    {meta.description}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <label
                    htmlFor={checkboxId}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <input
                      id={checkboxId}
                      name={`homeSectionVisible_${sectionId}`}
                      type="checkbox"
                      checked={isVisible}
                      onChange={(e) => toggleSectionVisibility(sectionId, e.target.checked)}
                      className="h-4 w-4 rounded accent-indigo-600"
                    />
                    <span>Visible</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => moveSection(idx, -1)}
                    disabled={idx === 0}
                    aria-label={`Move ${meta.label} up`}
                    className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 active:scale-95 transition-all touch-manipulation cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveSection(idx, 1)}
                    disabled={idx === draft.sectionOrder.length - 1}
                    aria-label={`Move ${meta.label} down`}
                    className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 active:scale-95 transition-all touch-manipulation cursor-pointer"
                  >
                    <ArrowDown className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>

      {/* 2. Greeting Subtitle & Linked Campaign Announcement */}
      <fieldset className="space-y-4 bg-slate-50 dark:bg-slate-800/50 p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <legend className="px-2 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-amber-500" aria-hidden="true" />
          <span>Greeting Subtitle & Campaign Highlight</span>
        </legend>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor={greetingSubtitleId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Greeting Subtitle (Optional)
            </label>
            <input
              id={greetingSubtitleId}
              name="dashboardGreetingSubtitle"
              type="text"
              maxLength={120}
              value={draft.greetingSubtitle}
              onChange={(e) => setDraft({ ...draft, greetingSubtitle: e.target.value })}
              placeholder="e.g. BPSC 71st Prelims countdown is on!"
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Displayed right below the student greeting inside Section 1.
            </p>
          </div>

          <div>
            <label
              htmlFor={campaignSelectId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Campaign Announcement Highlight
            </label>
            <select
              id={campaignSelectId}
              name="dashboardCampaignAnnouncementId"
              value={draft.campaignAnnouncementId ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  campaignAnnouncementId: e.target.value.trim() ? e.target.value : null,
                })
              }
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">None</option>
              {missingCampaignSelected && draft.campaignAnnouncementId && (
                <option value={draft.campaignAnnouncementId}>
                  {draft.campaignAnnouncementId} (Not found in Announcements)
                </option>
              )}
              {availableAnnouncements.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title || item.id} ({item.enabled ? 'Active' : 'Paused'})
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Shows inside the Greeting card only while the linked announcement is active.
            </p>
          </div>
        </div>
      </fieldset>

      {/* 3. 4 Quick Action Overrides */}
      <fieldset className="space-y-4 bg-slate-50 dark:bg-slate-800/50 p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <legend className="px-2 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-emerald-500" aria-hidden="true" />
          <span>Quick Action Card Overrides</span>
        </legend>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {draft.quickActions.map((action) => {
            const enabledId = `qa-enabled-${action.id}`;
            const labelId = `qa-label-${action.id}`;
            const badgeId = `qa-badge-${action.id}`;

            return (
              <div
                key={action.id}
                className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 font-mono truncate">
                      {action.id}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {QUICK_ACTION_DESTINATIONS[action.id]}
                    </p>
                  </div>
                  <label
                    htmlFor={enabledId}
                    className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                  >
                    <input
                      id={enabledId}
                      name={`qaEnabled_${action.id}`}
                      type="checkbox"
                      checked={action.enabled}
                      onChange={(e) => updateQuickAction(action.id, { enabled: e.target.checked })}
                      className="h-4 w-4 rounded accent-emerald-600"
                    />
                    <span>Enabled</span>
                  </label>
                </div>

                <div>
                  <label
                    htmlFor={labelId}
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Custom Label
                  </label>
                  <input
                    id={labelId}
                    name={`qaLabel_${action.id}`}
                    type="text"
                    maxLength={40}
                    value={action.label}
                    onChange={(e) => updateQuickAction(action.id, { label: e.target.value })}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label
                    htmlFor={badgeId}
                    className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Optional Badge (max 12 chars)
                  </label>
                  <input
                    id={badgeId}
                    name={`qaBadge_${action.id}`}
                    type="text"
                    maxLength={12}
                    value={action.badge}
                    onChange={(e) => updateQuickAction(action.id, { badge: e.target.value })}
                    placeholder="e.g. NEW or HOT"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </fieldset>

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
          onClick={() => void handlePublish()}
          disabled={isLoading}
          className="min-h-[44px] px-6 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 flex items-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          <span>Publish Dashboard Layout</span>
        </button>
      </div>
    </div>
  );
};
