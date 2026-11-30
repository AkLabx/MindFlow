import { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../auth/context/AuthContext';
import { registerNativeChatPush } from '../../community/services/nativePushService';
import { DB_RPCS } from '../../../config/dbTables';

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function persistWebPushSubscription(userId: string, sub: PushSubscription): Promise<void> {
  const keys = sub.toJSON().keys;
  if (!keys?.auth || !keys?.p256dh) {
    throw new Error('Failed to retrieve push subscription keys');
  }

  const rpcFn = (supabase as any).rpc;
  if (typeof rpcFn === 'function') {
    const { error: rpcError } = await supabase.rpc(DB_RPCS.UPSERT_WEB_PUSH_SUBSCRIPTION, {
      p_endpoint: sub.endpoint,
      p_auth: keys.auth,
      p_p256dh: keys.p256dh,
    });
    if (!rpcError) return;
  }

  const { error } = await supabase
    .from('push_subscriptions')
    .upsert(
      {
        user_id: userId,
        endpoint: sub.endpoint,
        auth: keys.auth,
        p256dh: keys.p256dh,
      },
      { onConflict: 'endpoint' }
    );
  if (error) throw error;

  await supabase
    .from('notification_preferences')
    .upsert(
      { user_id: userId, push_enabled: true, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    )
    .then(() => {}, () => {});
}

export async function syncExistingWebPushIfGranted(userId?: string): Promise<boolean> {
  if (!userId || Capacitor.isNativePlatform()) return false;
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted' ||
    !VAPID_PUBLIC_KEY
  ) {
    return false;
  }
  try {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
    await navigator.serviceWorker.register(`${base}sw.js`);
    const registration = await navigator.serviceWorker.ready;
    let sub = await registration.pushManager.getSubscription();
    if (!sub) {
      sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }
    await persistWebPushSubscription(userId, sub);
    return true;
  } catch {
    return false;
  }
}

export function usePushNotifications() {
  const { user } = useAuth();
  const [isSupported, setIsSupported] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const isNative = Capacitor.isNativePlatform();

  useEffect(() => {
    if (isNative) {
      setIsSupported(true);
      setIsSubscribed(Boolean(localStorage.getItem('mindflow_active_native_push_token')));
      return;
    }
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      setIsSupported(true);
      checkSubscription();
    }
  }, [user, isNative]);

  const checkSubscription = async () => {
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      setIsSubscribed(!!subscription);
      if (subscription && user?.id) {
        persistWebPushSubscription(user.id, subscription).catch(() => {});
      }
    } catch (err) {
      console.error('Error checking subscription', err);
    }
  };

  const subscribe = async () => {
    if (!isSupported || !user) return false;

    if (isNative) {
      const ok = await registerNativeChatPush(user.id);
      setIsSubscribed(ok);
      return ok;
    }

    if (!VAPID_PUBLIC_KEY) {
      console.warn('VAPID public key not found in env variables');
      setError(new Error('Push notifications not configured (Missing VAPID key)'));
      return false;
    }

    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          setError(new Error('Notification permission denied'));
          return false;
        }
      }

      const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
      await navigator.serviceWorker.register(`${base}sw.js`);
      const registration = await navigator.serviceWorker.ready;
      const existingSub = await registration.pushManager.getSubscription();
      const subscription =
        existingSub ||
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        }));

      await persistWebPushSubscription(user.id, subscription);
      setIsSubscribed(true);
      setError(null);
      return true;
    } catch (err) {
      console.error('Failed to subscribe user:', err);
      setError(err instanceof Error ? err : new Error('Unknown error'));
      return false;
    }
  };

  const unsubscribe = async () => {
    if (!isSupported || !user) return;

    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();

      if (subscription) {
        await subscription.unsubscribe();

        // Remove from DB
        await supabase
          .from('push_subscriptions')
          .delete()
          .eq('endpoint', subscription.endpoint)
          .eq('user_id', user.id);

        setIsSubscribed(false);
      }
    } catch (err) {
      console.error('Failed to unsubscribe', err);
      setError(err instanceof Error ? err : new Error('Unknown error'));
    }
  };

  return {
    isSupported,
    isSubscribed,
    error,
    subscribe,
    unsubscribe
  };
}
