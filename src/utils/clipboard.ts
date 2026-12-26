import { Capacitor } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';
import { useNotificationStore } from '@/stores/useNotificationStore';

export interface CopyWithFeedbackOptions {
  successTitle?: string;
  successMessage?: string;
  errorTitle?: string;
  errorMessage?: string;
  duration?: number;
}

/**
 * Single Source of Truth (SSOT) cross-platform clipboard copy utility.
 *
 * Cascade:
 * 1. Capacitor native Clipboard plugin when running on Android/iOS APK.
 * 2. Standard Web Async Clipboard API (`navigator.clipboard.writeText`).
 * 3. Legacy off-screen `<textarea>` + `document.execCommand('copy')` fallback
 *    (with guaranteed DOM cleanup and scroll-safe focus restoration).
 *
 * Always resolves to `true` on success and `false` on failure — never throws.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof text !== 'string' || text.length === 0) {
    return false;
  }

  // 1. Native Android / iOS Capacitor Clipboard
  try {
    if (typeof Capacitor?.isNativePlatform === 'function' && Capacitor.isNativePlatform()) {
      await Clipboard.write({ string: text });
      return true;
    }
  } catch {
    // Fall through to Web Clipboard API / legacy DOM fallback
  }

  // 2. Modern Web Async Clipboard API
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy DOM fallback (e.g. unfocused document / HTTP context)
  }

  // 3. Capacitor Web fallback (if plugin is shimmed in non-standard WebView)
  try {
    if (typeof Clipboard?.write === 'function') {
      await Clipboard.write({ string: text });
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  // 4. Legacy execCommand fallback
  if (typeof document === 'undefined' || !document.body) {
    return false;
  }

  const previousActive =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let textarea: HTMLTextAreaElement | null = null;

  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.setAttribute('aria-hidden', 'true');
    textarea.tabIndex = -1;
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);

    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);

    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
    if (previousActive && document.contains(previousActive)) {
      try {
        previousActive.focus({ preventScroll: true });
      } catch {
        // Ignore focus restoration errors
      }
    }
  }
}

/**
 * Copies text via `copyTextToClipboard` and displays standardized Top-Layer
 * Popover toast feedback through `useNotificationStore`.
 */
export async function copyTextWithFeedback(
  text: string,
  options: CopyWithFeedbackOptions = {}
): Promise<boolean> {
  const copied = await copyTextToClipboard(text);
  const showToast = useNotificationStore.getState().showToast;

  if (copied) {
    showToast({
      variant: 'success',
      title: options.successTitle,
      message: options.successMessage ?? 'Copied to clipboard!',
      duration: options.duration ?? 2500,
    });
  } else {
    showToast({
      variant: 'error',
      title: options.errorTitle,
      message: options.errorMessage ?? 'Could not copy to clipboard.',
      duration: options.duration ?? 3000,
    });
  }

  return copied;
}
