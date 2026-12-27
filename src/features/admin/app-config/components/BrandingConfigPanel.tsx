import React, { useEffect, useId, useMemo, useState } from 'react';
import { Play, Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { BrandingConfig, useAppConfigStore } from '@/stores/useAppConfigStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { BrandLogo } from '@/components/brand';

export interface BrandingConfigPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

function stripLegacyFields(branding: BrandingConfig) {
  const { onboarding: _o, upi_id: _u, ...rest } = branding;
  return rest;
}

export const BrandingConfigPanel: React.FC<BrandingConfigPanelProps> = ({ onDirtyChange }) => {
  const { config, updateConfig, startPreview, isLoading } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  const appNameId = useId();
  const taglineId = useId();
  const logoUploadId = useId();
  const noticeToggleId = useId();
  const noticeMsgId = useId();
  const noticeSeverityId = useId();

  const [branding, setBranding] = useState<BrandingConfig>(config.branding);
  const [uploading, setUploading] = useState(false);
  const [hasRemoteUpdateWhileDirty, setHasRemoteUpdateWhileDirty] = useState(false);

  const savedSnapshot = useMemo(
    () => JSON.stringify(stripLegacyFields(config.branding)),
    [config.branding]
  );

  const [syncedSnapshot, setSyncedSnapshot] = useState(savedSnapshot);

  const draftSnapshot = useMemo(
    () => JSON.stringify(stripLegacyFields(branding)),
    [branding]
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
      setBranding(config.branding);
      setSyncedSnapshot(savedSnapshot);
      setHasRemoteUpdateWhileDirty(false);
    } else {
      setHasRemoteUpdateWhileDirty(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedSnapshot]);

  const handleReloadLatest = () => {
    setBranding(config.branding);
    setSyncedSnapshot(savedSnapshot);
    setHasRemoteUpdateWhileDirty(false);
  };

  const handleSave = async () => {
    try {
      await updateConfig('branding', branding);
      setSyncedSnapshot(draftSnapshot);
      setHasRemoteUpdateWhileDirty(false);
      showToast({ title: 'Saved', message: 'Branding config updated remotely', variant: 'success' });
    } catch {
      showToast({ title: 'Error', message: 'Failed to update config', variant: 'error' });
    }
  };

  const handlePreview = () => {
    startPreview({ branding });
  };

  const handleReset = () => {
    setBranding({
      appName: 'MindFlow',
      shortName: 'MindFlow',
      welcomeText: 'Welcome to MindFlow',
      tagline: 'The ultimate learning platform.',
      logoUrl: null,
      versionNotice: { enabled: false, message: '', severity: 'info', dismissible: true },
      onboarding: config.branding.onboarding,
    });
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 1024 * 1024) {
      showToast({ title: 'File Too Large', message: 'Branding logo must be 1 MB or smaller.', variant: 'error' });
      return;
    }

    try {
      setUploading(true);
      const fileExt = file.name.split('.').pop();
      const fileName = `logo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('branding')
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('branding').getPublicUrl(fileName);
      setBranding((prev) => ({ ...prev, logoUrl: data.publicUrl }));
      showToast({ title: 'Uploaded', message: 'Logo uploaded successfully', variant: 'success' });
    } catch {
      showToast({ title: 'Upload Failed', message: 'Failed to upload logo', variant: 'error' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl font-bold text-slate-800 dark:text-slate-100">Branding Configuration</h3>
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
          <span>Remote branding settings updated while you were editing. Your local draft is preserved.</span>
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

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-slate-50 dark:bg-slate-800/50 p-5 sm:p-6 rounded-2xl border border-slate-100 dark:border-slate-800">
        <div>
          <label
            htmlFor={appNameId}
            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Application Name
          </label>
          <input
            id={appNameId}
            name="brandingAppName"
            type="text"
            value={branding.appName}
            onChange={(e) => setBranding({ ...branding, appName: e.target.value })}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div>
          <label
            htmlFor={taglineId}
            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Tagline
          </label>
          <input
            id={taglineId}
            name="brandingTagline"
            type="text"
            value={branding.tagline}
            onChange={(e) => setBranding({ ...branding, tagline: e.target.value })}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div className="md:col-span-2">
          <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
            Custom Logo (PNG / WebP / JPEG / SVG, max 1 MB)
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <div className="w-16 h-16 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center overflow-hidden bg-white dark:bg-slate-900 shrink-0">
              {branding.logoUrl ? (
                <img src={branding.logoUrl} alt="Custom app logo preview" className="w-full h-full object-contain" />
              ) : (
                <BrandLogo variant="icon" size="sm" />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="file"
                accept="image/png,image/webp,image/jpeg,image/svg+xml"
                onChange={handleLogoUpload}
                className="sr-only"
                id={logoUploadId}
                name="brandingLogoUpload"
                disabled={uploading}
              />
              <label
                htmlFor={logoUploadId}
                className="min-h-[44px] px-4 rounded-xl font-semibold text-sm bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 cursor-pointer hover:bg-slate-300 dark:hover:bg-slate-600 inline-flex items-center active:scale-95 transition-all touch-manipulation"
              >
                {uploading ? 'Uploading...' : 'Upload New Logo'}
              </label>
              <button
                type="button"
                onClick={() => setBranding({ ...branding, logoUrl: null })}
                className="min-h-[44px] px-4 rounded-xl text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 active:scale-95 transition-all touch-manipulation cursor-pointer"
                disabled={!branding.logoUrl}
              >
                Clear
              </button>
            </div>
          </div>
        </div>

        {/* Version Banner Config */}
        <div className="md:col-span-2 mt-2 pt-4 border-t border-slate-200 dark:border-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h4 className="font-semibold text-slate-800 dark:text-slate-100">Global Version Notice</h4>
            <label
              htmlFor={noticeToggleId}
              className="min-h-[44px] px-3 rounded-xl flex items-center gap-2 cursor-pointer bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              <span className="text-sm font-medium text-slate-600 dark:text-slate-300">Enable</span>
              <input
                id={noticeToggleId}
                name="versionNoticeEnabled"
                type="checkbox"
                className="toggle-checkbox h-5 w-5 rounded text-indigo-600"
                checked={branding.versionNotice?.enabled || false}
                onChange={(e) =>
                  setBranding({
                    ...branding,
                    versionNotice: { ...branding.versionNotice, enabled: e.target.checked },
                  })
                }
              />
            </label>
          </div>
          {branding.versionNotice?.enabled && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor={noticeMsgId}
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Notice Message
                </label>
                <input
                  id={noticeMsgId}
                  name="versionNoticeMessage"
                  type="text"
                  value={branding.versionNotice.message}
                  onChange={(e) =>
                    setBranding({
                      ...branding,
                      versionNotice: { ...branding.versionNotice, message: e.target.value },
                    })
                  }
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                  placeholder="A new version of the app is available..."
                />
              </div>
              <div>
                <label
                  htmlFor={noticeSeverityId}
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Severity
                </label>
                <select
                  id={noticeSeverityId}
                  name="versionNoticeSeverity"
                  value={branding.versionNotice.severity}
                  onChange={(e) =>
                    setBranding({
                      ...branding,
                      versionNotice: {
                        ...branding.versionNotice,
                        severity: e.target.value as BrandingConfig['versionNotice']['severity'],
                      },
                    })
                  }
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="info">Info (Blue)</option>
                  <option value="warning">Warning (Yellow)</option>
                  <option value="error">Error (Red)</option>
                </select>
              </div>
            </div>
          )}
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
          disabled={isLoading || uploading}
          className="min-h-[44px] px-6 rounded-xl font-bold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          Publish Config
        </button>
      </div>
    </div>
  );
};
