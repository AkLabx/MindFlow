import { useEffect } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';

interface MindFlowSecurityPluginInterface {
  setSecureScreen(options: { enabled: boolean }): Promise<{ applied: boolean; enabled?: boolean }>;
}

let cachedSecurityPlugin: MindFlowSecurityPluginInterface | null = null;

/**
 * Lazy Capacitor plugin accessor (strictly avoids module top-level registerPlugin per DEC-0048).
 */
function getSecurityPlugin(): MindFlowSecurityPluginInterface | null {
  if (!Capacitor.isNativePlatform()) return null;
  if (!cachedSecurityPlugin) {
    cachedSecurityPlugin = registerPlugin<MindFlowSecurityPluginInterface>('MindFlowSecurity');
  }
  return cachedSecurityPlugin;
}

export async function setNativeSecureScreen(enabled: boolean): Promise<boolean> {
  const plugin = getSecurityPlugin();
  if (!plugin) return false;
  try {
    const res = await plugin.setSecureScreen({ enabled });
    return Boolean(res?.applied);
  } catch {
    return false;
  }
}

/**
 * SOTA #5 / Security #30: Scoped native Android FLAG_SECURE hook.
 * Enables screen-capture protection ONLY when `isProtected` is true (e.g. paid mock exam / paid solutions)
 * and guarantees clean teardown on unmount so free screens and scorecard sharing remain unaffected.
 */
export function usePaidScreenSecurity(isProtected: boolean): void {
  useEffect(() => {
    if (!isProtected) return;
    void setNativeSecureScreen(true);
    return () => {
      void setNativeSecureScreen(false);
    };
  }, [isProtected]);
}
