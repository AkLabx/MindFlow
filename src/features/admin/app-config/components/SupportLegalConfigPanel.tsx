import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Globe,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { APP } from '@/config/app';
import { ROUTES } from '@/config/routes';
import {
  SupportLegalConfig,
  isSafeHttpOrInternalUrl,
  mergeSupportLegalConfig,
} from '@/config/remoteConfigSchema';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useNotificationStore } from '@/stores/useNotificationStore';

export interface SupportLegalConfigPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isOptionalValidEmail(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length === 0 || SIMPLE_EMAIL_RE.test(trimmed);
}

const CHANNEL_FIELDS: ReadonlyArray<{
  key: 'telegramUrl' | 'youtubeUrl' | 'instagramUrl' | 'whatsappUrl' | 'playStoreUrl';
  label: string;
  placeholder: string;
}> = [
  { key: 'telegramUrl', label: 'Telegram URL', placeholder: 'https://t.me/...' },
  { key: 'youtubeUrl', label: 'YouTube URL', placeholder: 'https://youtube.com/@...' },
  { key: 'instagramUrl', label: 'Instagram URL', placeholder: 'https://instagram.com/...' },
  { key: 'whatsappUrl', label: 'WhatsApp URL', placeholder: 'https://whatsapp.com/channel/...' },
  {
    key: 'playStoreUrl',
    label: 'Google Play Store URL',
    placeholder: 'https://play.google.com/store/apps/details?id=com.aklabxmindflow.app',
  },
];

const LEGAL_FIELDS: ReadonlyArray<{
  key: 'termsUrl' | 'privacyUrl' | 'deletionUrl';
  label: string;
  placeholder: string;
}> = [
  { key: 'termsUrl', label: 'Terms of Service URL', placeholder: ROUTES.ABOUT.TERMS_OF_USE },
  { key: 'privacyUrl', label: 'Privacy Policy URL', placeholder: ROUTES.ABOUT.PRIVACY_POLICY },
  {
    key: 'deletionUrl',
    label: 'Account Deletion URL',
    placeholder: ROUTES.SETTINGS.DELETE_ACCOUNT,
  },
];

export const SupportLegalConfigPanel: React.FC<SupportLegalConfigPanelProps> = ({
  onDirtyChange,
}) => {
  const { runtimeConfig, updateRuntimeConfig, isLoading } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  const supportEmailId = useId();
  const supportEmailHelpId = useId();

  const normalizedRemote = useMemo(
    () => mergeSupportLegalConfig(runtimeConfig.support_legal),
    [runtimeConfig.support_legal]
  );

  const [draft, setDraft] = useState<SupportLegalConfig>(normalizedRemote);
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

  const isEmailValid = isOptionalValidEmail(draft.supportEmail);

  const handleReloadLatest = () => {
    setDraft(normalizedRemote);
    setSyncedSnapshot(savedSnapshot);
    setHasRemoteUpdateWhileDirty(false);
    setValidationError(null);
  };

  const handleReset = () => {
    setDraft({
      supportEmail: '',
      telegramUrl: '',
      youtubeUrl: '',
      instagramUrl: '',
      whatsappUrl: '',
      playStoreUrl: '',
      termsUrl: ROUTES.ABOUT.TERMS_OF_USE,
      privacyUrl: ROUTES.ABOUT.PRIVACY_POLICY,
      deletionUrl: ROUTES.SETTINGS.DELETE_ACCOUNT,
    });
    setValidationError(null);
  };

  const validateBeforePublish = (): boolean => {
    if (!isEmailValid) {
      setValidationError('Support Email must be a valid email address (or leave blank to use default).');
      return false;
    }

    for (const field of [...CHANNEL_FIELDS, ...LEGAL_FIELDS]) {
      if (!isSafeHttpOrInternalUrl(draft[field.key])) {
        setValidationError(
          `${field.label} contains an unsafe URL. Only internal /routes or https:// URLs are allowed.`
        );
        return false;
      }
    }

    setValidationError(null);
    return true;
  };

  const handlePublish = async () => {
    if (!validateBeforePublish()) return;
    const sanitized = mergeSupportLegalConfig(draft);
    try {
      await updateRuntimeConfig('support_legal', sanitized, 'Updated support & legal config');
      setDraft(sanitized);
      setSyncedSnapshot(JSON.stringify(sanitized));
      setHasRemoteUpdateWhileDirty(false);
      showToast({
        title: 'Published',
        message: 'Support & legal links updated.',
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Publish Failed',
        message: 'Could not update support & legal config. Please refresh and try again.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            Support & Legal Links
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tier 2 settings consumed by Help & Support for email, social channels, and DPDP legal routes.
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
          <span>Remote support & legal settings updated while you were editing. Your local draft is preserved.</span>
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

      {/* 1. Support Contact */}
      <fieldset className="space-y-4 bg-slate-50 dark:bg-slate-800/50 p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <legend className="px-2 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Mail className="w-4 h-4 text-indigo-500" aria-hidden="true" />
          <span>Support Contact</span>
        </legend>

        <div>
          <label
            htmlFor={supportEmailId}
            className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Support Email (Optional)
          </label>
          <input
            id={supportEmailId}
            name="supportEmail"
            type="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={!isEmailValid}
            aria-describedby={supportEmailHelpId}
            value={draft.supportEmail}
            onChange={(e) => {
              setDraft({ ...draft, supportEmail: e.target.value });
              setValidationError(null);
            }}
            placeholder={APP.CONTACT_EMAIL}
            className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
          />
          <p
            id={supportEmailHelpId}
            className={`text-xs mt-1 ${
              isEmailValid
                ? 'text-slate-500 dark:text-slate-400'
                : 'text-rose-600 dark:text-rose-400 font-semibold'
            }`}
          >
            {isEmailValid
              ? `Leave blank to fall back to ${APP.CONTACT_EMAIL}.`
              : 'Enter a valid email address (e.g. help@example.com).'}
          </p>
        </div>
      </fieldset>

      {/* 2. Official Community & Store Channels */}
      <fieldset className="space-y-4 bg-slate-50 dark:bg-slate-800/50 p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <legend className="px-2 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Globe className="w-4 h-4 text-sky-500" aria-hidden="true" />
          <span>Official Community & Store Channels (Optional)</span>
        </legend>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CHANNEL_FIELDS.map((field) => {
            const inputId = `support-channel-${field.key}`;
            const helpId = `support-channel-help-${field.key}`;
            const isValid = isSafeHttpOrInternalUrl(draft[field.key]);
            return (
              <div key={field.key}>
                <label
                  htmlFor={inputId}
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {field.label}
                </label>
                <input
                  id={inputId}
                  name={field.key}
                  type="text"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={!isValid}
                  aria-describedby={helpId}
                  value={draft[field.key]}
                  onChange={(e) => {
                    setDraft({ ...draft, [field.key]: e.target.value });
                    setValidationError(null);
                  }}
                  placeholder={field.placeholder}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                />
                <p
                  id={helpId}
                  className={`text-xs mt-1 ${
                    isValid
                      ? 'text-slate-500 dark:text-slate-400'
                      : 'text-rose-600 dark:text-rose-400 font-semibold'
                  }`}
                >
                  {isValid
                    ? 'Leave blank to hide this channel.'
                    : 'Blocked unsafe URL. Only https:// or internal /routes allowed.'}
                </p>
              </div>
            );
          })}
        </div>
      </fieldset>

      {/* 3. Legal & DPDP Routes */}
      <fieldset className="space-y-4 bg-slate-50 dark:bg-slate-800/50 p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <legend className="px-2 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-500" aria-hidden="true" />
          <span>Legal & DPDP Routes</span>
        </legend>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {LEGAL_FIELDS.map((field) => {
            const inputId = `support-legal-${field.key}`;
            const helpId = `support-legal-help-${field.key}`;
            const isValid = isSafeHttpOrInternalUrl(draft[field.key]);
            return (
              <div key={field.key}>
                <label
                  htmlFor={inputId}
                  className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  {field.label}
                </label>
                <input
                  id={inputId}
                  name={field.key}
                  type="text"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={!isValid}
                  aria-describedby={helpId}
                  value={draft[field.key]}
                  onChange={(e) => {
                    setDraft({ ...draft, [field.key]: e.target.value });
                    setValidationError(null);
                  }}
                  placeholder={field.placeholder}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
                />
                <p
                  id={helpId}
                  className={`text-xs mt-1 ${
                    isValid
                      ? 'text-slate-500 dark:text-slate-400'
                      : 'text-rose-600 dark:text-rose-400 font-semibold'
                  }`}
                >
                  {isValid
                    ? `Canonical fallback: ${field.placeholder}`
                    : 'Blocked unsafe URL. Only internal /routes or https:// allowed.'}
                </p>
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
          <span>Publish Support & Legal</span>
        </button>
      </div>
    </div>
  );
};
