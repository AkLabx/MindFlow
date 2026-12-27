import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Eye, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { ROUTES } from '@/config/routes';

function getPreviewedSectionLabels(
  config: ReturnType<typeof useAppConfigStore.getState>['config'],
  previewConfig: ReturnType<typeof useAppConfigStore.getState>['previewConfig']
): string[] {
  if (!previewConfig) return [];
  const labels: string[] = [];
  if (previewConfig.intro && JSON.stringify(previewConfig.intro) !== JSON.stringify(config.intro)) {
    labels.push('Intro');
  }
  if (previewConfig.theme && JSON.stringify(previewConfig.theme) !== JSON.stringify(config.theme)) {
    labels.push('Theme');
  }
  if (previewConfig.loading && JSON.stringify(previewConfig.loading) !== JSON.stringify(config.loading)) {
    labels.push('Loading');
  }
  if (previewConfig.branding) {
    const onboardingChanged =
      JSON.stringify(previewConfig.branding.onboarding) !==
      JSON.stringify(config.branding.onboarding);
    if (onboardingChanged) labels.push('Onboarding');

    const { onboarding: _po, ...previewBrand } = previewConfig.branding;
    const { onboarding: _co, ...currentBrand } = config.branding;
    if (JSON.stringify(previewBrand) !== JSON.stringify(currentBrand)) {
      labels.push('Branding');
    }
  }
  if (
    previewConfig.system_ops &&
    JSON.stringify(previewConfig.system_ops) !== JSON.stringify(config.system_ops)
  ) {
    labels.push('System Ops');
  }
  if (
    previewConfig.announcements &&
    JSON.stringify(previewConfig.announcements) !== JSON.stringify(config.announcements)
  ) {
    labels.push('Announcements');
  }
  return labels;
}

export const RemoteConfigPreviewBanner: React.FC = () => {
  const { config, previewConfig, isPreviewing, clearPreview } = useAppConfigStore(
    useShallow((state) => ({
      config: state.config,
      previewConfig: state.previewConfig,
      isPreviewing: state.isPreviewing,
      clearPreview: state.clearPreview,
    }))
  );
  const location = useLocation();
  const navigate = useNavigate();

  if (!isPreviewing) return null;

  const changedLabels = getPreviewedSectionLabels(config, previewConfig);
  const detailText =
    changedLabels.length > 0 ? changedLabels.join(', ') : 'Draft remote configuration';

  const handleExitPreview = () => {
    const isOnboardingPreview =
      location.pathname === ROUTES.ONBOARDING &&
      new URLSearchParams(location.search).get('preview') === '1';
    clearPreview();
    if (isOnboardingPreview) {
      navigate(`${ROUTES.ADMIN.APP_CONFIG}?section=onboarding`, { replace: true });
    }
  };

  return (
    <div
      role="region"
      aria-label="Remote configuration preview mode"
      className="fixed top-0 inset-x-0 z-[9500] pt-[env(safe-area-inset-top)] pointer-events-none px-3 sm:px-4"
    >
      <div className="mt-2 mx-auto max-w-3xl pointer-events-auto rounded-2xl border border-amber-400/70 dark:border-amber-500/60 bg-amber-50/95 dark:bg-amber-950/95 text-amber-950 dark:text-amber-100 shadow-lg shadow-amber-900/15 backdrop-blur-md px-3.5 py-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
            <Eye className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-extrabold uppercase tracking-wider leading-tight">
              Preview Mode Active
            </p>
            <p className="text-xs text-amber-800 dark:text-amber-200 truncate">
              {detailText} — changes are local only until published
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleExitPreview}
          className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          <X className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Exit Preview</span>
        </button>
      </div>
    </div>
  );
};
