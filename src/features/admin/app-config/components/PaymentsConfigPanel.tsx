import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CreditCard,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  DEFAULT_PAYMENTS_CONFIG,
  PaymentsConfig,
  isSafeHttpOrInternalUrl,
  isValidUpiId,
  mergePaymentsConfig,
} from '@/config/remoteConfigSchema';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useNotificationStore } from '@/stores/useNotificationStore';

export interface PaymentsConfigPanelProps {
  onDirtyChange?: (dirty: boolean) => void;
}

export const PaymentsConfigPanel: React.FC<PaymentsConfigPanelProps> = ({ onDirtyChange }) => {
  const { runtimeConfig, updateRuntimeConfig, isLoading } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  const upiIdInputId = useId();
  const upiIdHelpId = useId();
  const payeeNameId = useId();
  const slaTextId = useId();
  const instructionsId = useId();
  const refundUrlId = useId();
  const refundUrlHelpId = useId();
  const helpUrlId = useId();
  const helpUrlHelpId = useId();

  const normalizedRemote = useMemo(
    () => mergePaymentsConfig(runtimeConfig.payments),
    [runtimeConfig.payments]
  );

  const [draft, setDraft] = useState<PaymentsConfig>(normalizedRemote);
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

  const isUpiValid = isValidUpiId(draft.upiId);
  const isRefundUrlValid = isSafeHttpOrInternalUrl(draft.refundPolicyUrl);
  const isPaymentHelpUrlValid = isSafeHttpOrInternalUrl(draft.paymentHelpUrl);

  const handleReloadLatest = () => {
    setDraft(normalizedRemote);
    setSyncedSnapshot(savedSnapshot);
    setHasRemoteUpdateWhileDirty(false);
    setValidationError(null);
  };

  const handleReset = () => {
    setDraft(DEFAULT_PAYMENTS_CONFIG);
    setValidationError(null);
  };

  const validateBeforePublish = (): boolean => {
    if (!isUpiValid) {
      setValidationError(
        'Invalid UPI ID format. Use a valid handle like mindflow@ybl (or leave blank to hide).'
      );
      return false;
    }
    if (!isRefundUrlValid) {
      setValidationError(
        'Refund Policy URL must be empty, an internal /route, or an https:// URL.'
      );
      return false;
    }
    if (!isPaymentHelpUrlValid) {
      setValidationError(
        'Payment Help URL must be empty, an internal /route, or an https:// URL.'
      );
      return false;
    }
    setValidationError(null);
    return true;
  };

  const handlePublish = async () => {
    if (!validateBeforePublish()) return;
    const sanitized = mergePaymentsConfig(draft);
    try {
      await updateRuntimeConfig('payments', sanitized, 'Updated payments & UPI config');
      setDraft(sanitized);
      setSyncedSnapshot(JSON.stringify(sanitized));
      setHasRemoteUpdateWhileDirty(false);
      showToast({
        title: 'Published',
        message: 'Payments & UPI configuration updated securely in Tier 2.',
        variant: 'success',
      });
    } catch {
      showToast({
        title: 'Publish Failed',
        message: 'Could not update payments config. Please refresh and try again.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">
            Payments & UPI Settings
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tier 2 authenticated-only (DEC-0109). Never exposed to unauthenticated callers or mirrored to Tier 1.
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
          <span>Remote payment settings updated while you were editing. Your local draft is preserved.</span>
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

      {/* 1. UPI Handle & Payee Details */}
      <fieldset className="space-y-4 bg-slate-50 dark:bg-slate-800/50 p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <legend className="px-2 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-indigo-500" aria-hidden="true" />
          <span>UPI Handle & Payee Details</span>
        </legend>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor={upiIdInputId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Official UPI ID
            </label>
            <input
              id={upiIdInputId}
              name="paymentsUpiId"
              type="text"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!isUpiValid}
              aria-describedby={upiIdHelpId}
              value={draft.upiId}
              onChange={(e) => {
                setDraft({ ...draft, upiId: e.target.value });
                setValidationError(null);
              }}
              placeholder="e.g. mindflow@ybl"
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
            <p
              id={upiIdHelpId}
              className={`text-xs mt-1 ${
                isUpiValid
                  ? 'text-slate-500 dark:text-slate-400'
                  : 'text-rose-600 dark:text-rose-400 font-semibold'
              }`}
            >
              {isUpiValid
                ? 'Served strictly to authenticated students inside checkout.'
                : 'Invalid UPI handle format (expected name@provider).'}
            </p>
          </div>

          <div>
            <label
              htmlFor={payeeNameId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Payee / Merchant Name
            </label>
            <input
              id={payeeNameId}
              name="paymentsPayeeName"
              type="text"
              value={draft.payeeName}
              onChange={(e) => setDraft({ ...draft, payeeName: e.target.value })}
              placeholder="MindFlow Education"
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor={slaTextId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Verification SLA Text
            </label>
            <input
              id={slaTextId}
              name="paymentsVerificationSlaText"
              type="text"
              value={draft.verificationSlaText}
              onChange={(e) => setDraft({ ...draft, verificationSlaText: e.target.value })}
              placeholder="Verified within 2–6 hours after UTR submission."
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <label
              htmlFor={instructionsId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Checkout Instructions
            </label>
            <textarea
              id={instructionsId}
              name="paymentsInstructions"
              rows={3}
              value={draft.instructions}
              onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
              placeholder="Pay via any UPI app and submit your 12-digit UTR reference number."
              className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      </fieldset>

      {/* 2. Policy & Help Links */}
      <fieldset className="space-y-4 bg-slate-50 dark:bg-slate-800/50 p-4 sm:p-6 rounded-2xl border border-slate-200/80 dark:border-slate-700/80">
        <legend className="px-2 text-sm font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Link2 className="w-4 h-4 text-sky-500" aria-hidden="true" />
          <span>Policy & Help Links (Optional)</span>
        </legend>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor={refundUrlId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Refund Policy URL
            </label>
            <input
              id={refundUrlId}
              name="paymentsRefundPolicyUrl"
              type="text"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!isRefundUrlValid}
              aria-describedby={refundUrlHelpId}
              value={draft.refundPolicyUrl}
              onChange={(e) => {
                setDraft({ ...draft, refundPolicyUrl: e.target.value });
                setValidationError(null);
              }}
              placeholder="/about/terms-of-use or https://..."
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
            <p
              id={refundUrlHelpId}
              className={`text-xs mt-1 ${
                isRefundUrlValid
                  ? 'text-slate-500 dark:text-slate-400'
                  : 'text-rose-600 dark:text-rose-400 font-semibold'
              }`}
            >
              {isRefundUrlValid
                ? 'Accepts internal /routes or https:// URLs.'
                : 'Blocked unsafe URL. Only internal /routes or https:// allowed.'}
            </p>
          </div>

          <div>
            <label
              htmlFor={helpUrlId}
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Payment Help URL
            </label>
            <input
              id={helpUrlId}
              name="paymentsHelpUrl"
              type="text"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={!isPaymentHelpUrlValid}
              aria-describedby={helpUrlHelpId}
              value={draft.paymentHelpUrl}
              onChange={(e) => {
                setDraft({ ...draft, paymentHelpUrl: e.target.value });
                setValidationError(null);
              }}
              placeholder="/profile/support or https://..."
              className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500"
            />
            <p
              id={helpUrlHelpId}
              className={`text-xs mt-1 ${
                isPaymentHelpUrlValid
                  ? 'text-slate-500 dark:text-slate-400'
                  : 'text-rose-600 dark:text-rose-400 font-semibold'
              }`}
            >
              {isPaymentHelpUrlValid
                ? 'Accepts internal /routes or https:// URLs.'
                : 'Blocked unsafe URL. Only internal /routes or https:// allowed.'}
            </p>
          </div>
        </div>
      </fieldset>

      {/* 3. Inline Student Checkout Preview */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Student Checkout Preview
          </span>
          <ShieldCheck className="w-4 h-4 text-emerald-500" aria-hidden="true" />
        </div>
        {draft.payeeName.trim() && (
          <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
            Payee: {draft.payeeName.trim()}
          </p>
        )}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-mono font-bold text-slate-900 dark:text-white truncate">
          {draft.upiId.trim() && isUpiValid
            ? `UPI: ${draft.upiId.trim()}`
            : 'No UPI handle configured (checkout shows fallback instructions)'}
        </div>
        {draft.instructions.trim() && (
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {draft.instructions.trim()}
          </p>
        )}
        {draft.verificationSlaText.trim() && (
          <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
            {draft.verificationSlaText.trim()}
          </p>
        )}
        {(draft.refundPolicyUrl.trim() && isRefundUrlValid) ||
        (draft.paymentHelpUrl.trim() && isPaymentHelpUrlValid) ? (
          <div className="flex flex-wrap gap-3 pt-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
            {draft.refundPolicyUrl.trim() && isRefundUrlValid && (
              <span className="inline-flex items-center gap-1">
                <span>Refund Policy</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </span>
            )}
            {draft.paymentHelpUrl.trim() && isPaymentHelpUrlValid && (
              <span className="inline-flex items-center gap-1">
                <span>Payment Help</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </span>
            )}
          </div>
        ) : null}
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
          onClick={() => void handlePublish()}
          disabled={isLoading}
          className="min-h-[44px] px-6 rounded-xl font-bold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 flex items-center gap-2 active:scale-95 transition-all touch-manipulation cursor-pointer"
        >
          {isLoading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
          <span>Publish Payments Config</span>
        </button>
      </div>
    </div>
  );
};
