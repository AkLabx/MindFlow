import { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../auth/context/AuthContext';
import { registerNativeChatPush } from '../../community/services/nativePushService';

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY;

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

  const urlBase64ToUint8Array = (base64String: string) => {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
      .replace(/-/g, '+')
      .replace(/_/g, '/');

    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  };

  const checkSubscription = async () => {
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      setIsSubscribed(!!subscription);
    } catch (err) {
      console.error('Error checking subscription', err);
    }
  };

  const subscribe = async () => {
    if (!isSupported || !user) return;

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
      const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
      const registration = await navigator.serviceWorker.register(`${base}sw.js`);
      await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
      });

      // Save to Supabase
      const p256dh = btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(subscription.getKey('p256dh') as ArrayBuffer))));
      const auth = btoa(String.fromCharCode.apply(null, Array.from(new Uint8Array(subscription.getKey('auth') as ArrayBuffer))));

      const { error: dbError } = await supabase
        .from('push_subscriptions')
        .upsert({
          user_id: user.id,
          endpoint: subscription.endpoint,
          p256dh: p256dh,
          auth: auth
        }, { onConflict: 'endpoint' });

      if (dbError) throw dbError;

      setIsSubscribed(true);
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
