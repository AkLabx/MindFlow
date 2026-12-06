import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';
import { useSettingsStore } from '../stores/useSettingsStore';

export type HapticPattern =
  | number
  | number[]
  | 'light'
  | 'medium'
  | 'heavy'
  | 'success'
  | 'warning'
  | 'error'
  | 'selection';

const ANDROID_DURATION_MS: Record<Exclude<HapticPattern, number | number[]>, number> = {
  selection: 12,
  light: 16,
  medium: 28,
  heavy: 45,
  success: 35,
  warning: 40,
  error: 65,
};

const WEB_PATTERN: Record<Exclude<HapticPattern, number | number[]>, number | number[]> = {
  selection: 12,
  light: 15,
  medium: 30,
  heavy: 45,
  success: [20, 35, 25],
  warning: [30, 30, 30],
  error: [45, 45, 45],
};

export const triggerHaptic = async (
  pattern: HapticPattern = 'light',
  options?: { force?: boolean }
) => {
  try {
    if (!options?.force && !useSettingsStore.getState().isHapticEnabled) {
      return;
    }

    if (Capacitor.isNativePlatform()) {
      const platform = typeof Capacitor.getPlatform === 'function' ? Capacitor.getPlatform() : '';

      if (platform === 'android') {
        // Android OEMs often suppress Haptics.impact() when system "Touch feedback" is disabled;
        // Haptics.vibrate() with android.permission.VIBRATE works consistently across devices.
        if (typeof pattern === 'string') {
          await Haptics.vibrate({ duration: ANDROID_DURATION_MS[pattern] ?? 18 });
        } else {
          const duration = Array.isArray(pattern) ? Math.max(10, pattern[0] ?? 20) : Math.max(10, pattern);
          await Haptics.vibrate({ duration });
        }
        return;
      }

      if (typeof pattern === 'string') {
        if (pattern === 'light') await Haptics.impact({ style: ImpactStyle.Light });
        else if (pattern === 'medium') await Haptics.impact({ style: ImpactStyle.Medium });
        else if (pattern === 'heavy') await Haptics.impact({ style: ImpactStyle.Heavy });
        else if (pattern === 'selection') await Haptics.selectionChanged();
        else if (pattern === 'success') await Haptics.notification({ type: NotificationType.Success });
        else if (pattern === 'warning') await Haptics.notification({ type: NotificationType.Warning });
        else if (pattern === 'error') await Haptics.notification({ type: NotificationType.Error });
      } else {
        await Haptics.vibrate({ duration: Array.isArray(pattern) ? pattern[0] : pattern });
      }
    } else if (
      typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function'
    ) {
      if (typeof pattern === 'number' || Array.isArray(pattern)) {
        navigator.vibrate(pattern);
      } else {
        navigator.vibrate(WEB_PATTERN[pattern] ?? 20);
      }
    }
  } catch (error) {
    console.warn('Haptics failed:', error);
  }
};
