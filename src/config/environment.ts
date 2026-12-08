/**
 * Environment Constants Single Source of Truth (SSOT)
 *
 * Centralizes Supabase URL, Supabase public anon key, and Gemini Live Proxy URL
 * with safe production fallbacks so GitHub Pages and Android Capacitor APK builds
 * boot deterministically even when optional CI/local env overrides are omitted.
 */

export const DEFAULT_SUPABASE_URL = 'https://sjcfagpjstbfxuiwhlps.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNqY2ZhZ3Bqc3RiZnh1aXdobHBzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjA5NDQ5OTUsImV4cCI6MjA3NjUyMDk5NX0.8p6tIdBum2uhi0mRYENtF81WryaVlZFCwukwAAwJwJA';
export const CLOUDFLARE_LIVE_PROXY_URL = 'wss://mindflow-live-proxy.dhiraja129.workers.dev';
export const RENDER_LIVE_PROXY_URL = 'wss://mindflow-live-proxy.onrender.com';
export const DEFAULT_LIVE_PROXY_URL = CLOUDFLARE_LIVE_PROXY_URL;

export interface EnvironmentOverrides {
  isDev?: boolean;
  isProd?: boolean;
  viteSupabaseUrl?: unknown;
  viteSupabaseAnonKey?: unknown;
  viteLiveProxyUrl?: unknown;
  processEnv?: Record<string, string | undefined>;
}

const readNonEmptyString = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const stripTrailingSlash = (url: string): string => url.replace(/\/+$/, '');

const extractSupabaseProjectId = (supabaseUrl: string): string => {
  try {
    const hostname = new URL(supabaseUrl).hostname;
    const firstSegment = hostname.split('.')[0]?.trim();
    return firstSegment || 'sjcfagpjstbfxuiwhlps';
  } catch {
    return 'sjcfagpjstbfxuiwhlps';
  }
};

const getSafeProcessEnv = (): Record<string, string | undefined> | undefined => {
  if (typeof globalThis === 'undefined') return undefined;
  return (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
};

/**
 * Resolves runtime environment settings from Vite `import.meta.env`, optional Node/test
 * `process.env`, and safe production defaults.
 */
export const createEnvironmentConfig = (overrides: EnvironmentOverrides = {}) => {
  const procEnv = overrides.processEnv ?? getSafeProcessEnv();

  const rawSupabaseUrl =
    readNonEmptyString(overrides.viteSupabaseUrl) ??
    readNonEmptyString(procEnv?.VITE_SUPABASE_URL) ??
    readNonEmptyString(procEnv?.SUPABASE_URL) ??
    DEFAULT_SUPABASE_URL;

  const rawSupabaseAnonKey =
    readNonEmptyString(overrides.viteSupabaseAnonKey) ??
    readNonEmptyString(procEnv?.VITE_SUPABASE_ANON_KEY) ??
    readNonEmptyString(procEnv?.SUPABASE_ANON_KEY) ??
    DEFAULT_SUPABASE_ANON_KEY;

  const rawLiveProxyUrl =
    readNonEmptyString(overrides.viteLiveProxyUrl) ??
    readNonEmptyString(procEnv?.VITE_LIVE_PROXY_URL) ??
    readNonEmptyString(procEnv?.LIVE_PROXY_URL) ??
    DEFAULT_LIVE_PROXY_URL;

  const SUPABASE_URL = stripTrailingSlash(rawSupabaseUrl);
  const SUPABASE_ANON_KEY = rawSupabaseAnonKey;
  const LIVE_PROXY_URL = stripTrailingSlash(rawLiveProxyUrl);

  return {
    IS_DEV: overrides.isDev ?? Boolean(import.meta.env?.DEV),
    IS_PROD: overrides.isProd ?? Boolean(import.meta.env?.PROD),
    SUPABASE_URL,
    SUPABASE_ANON_KEY,
    LIVE_PROXY_URL,
    SUPABASE_PROJECT_ID: extractSupabaseProjectId(SUPABASE_URL),
  } as const;
};

// Static `import.meta.env.VITE_*` property reads ensure Vite `define` replacement works in production bundles.
export const ENV = createEnvironmentConfig({
  isDev: Boolean(import.meta.env?.DEV),
  isProd: Boolean(import.meta.env?.PROD),
  viteSupabaseUrl: import.meta.env?.VITE_SUPABASE_URL,
  viteSupabaseAnonKey: import.meta.env?.VITE_SUPABASE_ANON_KEY,
  viteLiveProxyUrl: import.meta.env?.VITE_LIVE_PROXY_URL,
});

export const { SUPABASE_URL, SUPABASE_ANON_KEY, LIVE_PROXY_URL, SUPABASE_PROJECT_ID } = ENV;
