import React, { useEffect, useId, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { NativeDialog } from './NativeDialog';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  confirmStyle?: 'danger' | 'warning' | 'primary';
  isLoading?: boolean;
  /**
   * Optional typed confirmation guard (replaces legacy `window.prompt()`).
   * When set, the user must type this exact text before the Confirm button enables.
   */
  requiredInputText?: string;
  inputLabel?: string;
  inputPlaceholder?: string;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  confirmStyle = 'danger',
  isLoading = false,
  requiredInputText,
  inputLabel,
  inputPlaceholder,
}) => {
  const reactId = useId();
  const titleId = `confirm-dialog-title-${reactId}`;
  const messageId = `confirm-dialog-message-${reactId}`;
  const inputId = `confirm-dialog-input-${reactId}`;
  const [typedConfirmation, setTypedConfirmation] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setTypedConfirmation('');
    }
  }, [isOpen]);

  const requiresTypedConfirmation = Boolean(requiredInputText && requiredInputText.length > 0);
  const isConfirmationSatisfied = !requiresTypedConfirmation || typedConfirmation.trim() === requiredInputText;

  const getButtonStyle = () => {
    switch (confirmStyle) {
      case 'danger':
        return 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm shadow-rose-500/20';
      case 'warning':
        return 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm shadow-amber-500/20';
      case 'primary':
      default:
        return 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-500/20';
    }
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      role="alertdialog"
      dismissible={!isLoading}
      ariaLabelledBy={titleId}
      ariaDescribedBy={messageId}
      className="max-w-sm"
      panelClassName="bg-white dark:bg-slate-800 rounded-2xl p-6 w-full shadow-2xl border border-slate-200 dark:border-slate-700"
    >
      <div className="flex items-center gap-4 mb-4">
        <div
          className={`p-3 rounded-full shrink-0 ${
            confirmStyle === 'danger'
              ? 'bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400'
              : confirmStyle === 'warning'
              ? 'bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400'
              : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400'
          }`}
        >
          <AlertTriangle className="w-6 h-6" aria-hidden="true" />
        </div>
        <h3 id={titleId} className="text-lg font-bold text-slate-900 dark:text-white">
          {title}
        </h3>
      </div>
      <p
        id={messageId}
        className="text-sm text-slate-600 dark:text-slate-300 mb-5 leading-relaxed whitespace-pre-line"
      >
        {message}
      </p>

      {requiresTypedConfirmation && (
        <div className="mb-5">
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
          >
            {inputLabel ?? `Type "${requiredInputText}" to confirm`}
          </label>
          <input
            id={inputId}
            name="confirmInput"
            type="text"
            value={typedConfirmation}
            onChange={(e) => setTypedConfirmation(e.target.value)}
            placeholder={inputPlaceholder ?? requiredInputText}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      )}

      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          disabled={isLoading}
          autoFocus={!requiresTypedConfirmation && confirmStyle === 'danger'}
          className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700 transition-colors disabled:opacity-50 active:scale-95 touch-manipulation cursor-pointer"
        >
          {cancelText}
        </button>
        <button
          type="button"
          onClick={() => {
            if (!isConfirmationSatisfied || isLoading) return;
            onConfirm();
          }}
          disabled={isLoading || !isConfirmationSatisfied}
          className={`min-h-[44px] min-w-[44px] px-5 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50 active:scale-95 touch-manipulation cursor-pointer ${getButtonStyle()}`}
        >
          {isLoading ? 'Processing...' : confirmText}
        </button>
      </div>
    </NativeDialog>
  );
};
