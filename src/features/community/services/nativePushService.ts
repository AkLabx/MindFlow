import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { supabase } from '../../../lib/supabase';
import { DB_RPCS } from '../../../config/dbTables';

export interface ChatPrivacySettings {
  lockscreen_preview: 'full' | 'sender_only' | 'hidden';
  read_receipts: boolean;
  online_visibility: 'everyone' | 'mutual' | 'nobody';
  chat_lock_enabled: boolean;
}

export const DEFAULT_CHAT_PRIVACY: ChatPrivacySettings = {
  lockscreen_preview: 'full',
  read_receipts: true,
  online_visibility: 'everyone',
  chat_lock_enabled: false,
};

const ACTIVE_PUSH_TOKEN_KEY = 'mindflow_active_native_push_token';
const ACTIVE_PUSH_USER_KEY = 'mindflow_active_native_push_user';
let nativeListenersRegistered = false;
let currentPushUserId: string | null = null;

async function syncDevicePushTokenToServer(userId: string, tokenValue: string): Promise<void> {
  if (!userId || !tokenValue) return;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(ACTIVE_PUSH_TOKEN_KEY, tokenValue);
    localStorage.setItem(ACTIVE_PUSH_USER_KEY, userId);
  }
  await supabase.rpc(DB_RPCS.REGISTER_DEVICE_PUSH_TOKEN, {
    p_platform: Capacitor.getPlatform() === 'ios' ? 'ios' : 'android',
    p_token: tokenValue,
    p_device_label: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 64) : 'android',
  });
}

function navigateToChatRoute(rawRoute?: string) {
  if (typeof window === 'undefined' || !rawRoute) return;
  const cleanRoute = rawRoute.startsWith('/') ? rawRoute : `/${rawRoute}`;
  if (!cleanRoute.startsWith('/') || cleanRoute.startsWith('//')) return;
  window.location.hash = `#${cleanRoute}`;
}

export async function getNativePushPermissionState(): Promise<'granted' | 'prompt' | 'denied' | 'unsupported'> {
  if (!Capacitor.isNativePlatform()) return 'unsupported';
  try {
    const status = await PushNotifications.checkPermissions();
    if (status.receive === 'granted') return 'granted';
    if (status.receive === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function registerNativeChatPush(userId: string): Promise<boolean> {
  if (!userId || !Capacitor.isNativePlatform()) return false;
  currentPushUserId = userId;

  try {
    try {
      await PushNotifications.createChannel({
        id: 'mindflow_chat_messages',
        name: 'MindFlow Chat Messages',
        description: 'Direct messages and study group notifications',
        importance: 5,
        sound: 'default',
        vibration: true,
        visibility: 1,
      });
    } catch {
      // Older Android API levels (<26) do not use channels
    }

    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'prompt' || permStatus.receive === 'prompt-with-rationale') {
      permStatus = await PushNotifications.requestPermissions();
    }
    if (permStatus.receive !== 'granted') {
      return false;
    }

    if (!nativeListenersRegistered) {
      nativeListenersRegistered = true;

      await PushNotifications.addListener('registration', async (token) => {
        const targetUid = currentPushUserId;
        if (!token?.value || !targetUid) return;
        try {
          await syncDevicePushTokenToServer(targetUid, token.value);
        } catch (err) {
          console.warn('[NativePush] Failed registering device token:', err);
        }
      });

      await PushNotifications.addListener('registrationError', (err) => {
        console.warn('[NativePush] FCM registration error:', err);
      });

      await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        const data = action?.notification?.data || {};
        const route =
          typeof data.route === 'string'
            ? data.route
            : typeof data.roomId === 'string'
            ? `/messages/${data.roomId}`
            : '/messages';
        navigateToChatRoute(route);
      });
    }

    // Re-sync cached token if this userId has not synced it yet
    if (typeof localStorage !== 'undefined') {
      const cachedToken = localStorage.getItem(ACTIVE_PUSH_TOKEN_KEY);
      const cachedUid = localStorage.getItem(ACTIVE_PUSH_USER_KEY);
      if (cachedToken && cachedUid !== userId) {
        await syncDevicePushTokenToServer(userId, cachedToken).catch(() => {});
      }
    }

    await PushNotifications.register();
    return true;
  } catch (err) {
    console.warn('[NativePush] Native push init skipped:', err);
    return false;
  }
}

export async function revokeNativeChatPushToken(): Promise<void> {
  try {
    const token =
      typeof localStorage !== 'undefined' ? localStorage.getItem(ACTIVE_PUSH_TOKEN_KEY) : null;
    if (token) {
      await supabase.rpc(DB_RPCS.REVOKE_DEVICE_PUSH_TOKEN, { p_token: token });
      localStorage.removeItem(ACTIVE_PUSH_TOKEN_KEY);
      localStorage.removeItem(ACTIVE_PUSH_USER_KEY);
    }
    currentPushUserId = null;
  } catch {
    // Best-effort cleanup on sign out
  }
}

export async function fetchChatPrivacyPreferences(userId: string): Promise<ChatPrivacySettings> {
  if (!userId) return DEFAULT_CHAT_PRIVACY;
  try {
    const { data } = await supabase
      .from('notification_preferences')
      .select('chat_privacy')
      .eq('user_id', userId)
      .maybeSingle();

    const raw = (data?.chat_privacy || {}) as Partial<ChatPrivacySettings>;
    return {
      lockscreen_preview: raw.lockscreen_preview || 'full',
      read_receipts: typeof raw.read_receipts === 'boolean' ? raw.read_receipts : true,
      online_visibility: raw.online_visibility || 'everyone',
      chat_lock_enabled: Boolean(raw.chat_lock_enabled),
    };
  } catch {
    return DEFAULT_CHAT_PRIVACY;
  }
}

export async function saveChatPrivacyPreferences(
  userId: string,
  updates: Partial<ChatPrivacySettings>
): Promise<ChatPrivacySettings> {
  const current = await fetchChatPrivacyPreferences(userId);
  const next: ChatPrivacySettings = { ...current, ...updates };

  await supabase.from('notification_preferences').upsert(
    {
      user_id: userId,
      chat_privacy: next,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );

  return next;
}
