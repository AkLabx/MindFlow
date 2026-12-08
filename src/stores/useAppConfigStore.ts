import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import {
  CLOUDFLARE_LIVE_PROXY_URL,
  RENDER_LIVE_PROXY_URL,
} from '@/config/environment';
import {
  OnboardingConfig,
  DEFAULT_ONBOARDING_CONFIG,
  mergeOnboardingConfig,
} from '@/features/onboarding/config/onboardingConfigSchema';

export type LiveProxyBackend = 'cloudflare' | 'render' | 'custom';

export interface LiveTalkProxyConfig {
  activeBackend: LiveProxyBackend;
  cloudflareUrl: string;
  renderUrl: string;
  customUrl: string;
}

export const DEFAULT_LIVE_TALK_CONFIG: LiveTalkProxyConfig = {
  activeBackend: 'cloudflare',
  cloudflareUrl: CLOUDFLARE_LIVE_PROXY_URL,
  renderUrl: RENDER_LIVE_PROXY_URL,
  customUrl: '',
};

/**
 * Normalizes a WebSocket proxy URL (strips trailing slashes & coerces http/https to ws/wss).
 */
export function normalizeLiveProxyWsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let normalized = trimmed.replace(/\/health\/?$/i, '').replace(/\/+$/, '');
  if (normalized.startsWith('https://')) {
    normalized = `wss://${normalized.slice('https://'.length)}`;
  } else if (normalized.startsWith('http://')) {
    normalized = `ws://${normalized.slice('http://'.length)}`;
  }
  return normalized.startsWith('wss://') || normalized.startsWith('ws://') ? normalized : null;
}

/**
 * Converts a ws:// or wss:// live proxy URL into its HTTP(S) /health endpoint URL.
 */
export function resolveLiveProxyHealthUrl(wsUrl: string): string {
  const clean = normalizeLiveProxyWsUrl(wsUrl) || CLOUDFLARE_LIVE_PROXY_URL;
  if (clean.startsWith('wss://')) return `https://${clean.slice('wss://'.length)}/health`;
  if (clean.startsWith('ws://')) return `http://${clean.slice('ws://'.length)}/health`;
  return `${clean.replace(/\/+$/, '')}/health`;
}

export function mergeLiveTalkConfig(raw: any): LiveTalkProxyConfig {
  const backend: LiveProxyBackend =
    raw?.activeBackend === 'render' || raw?.activeBackend === 'custom'
      ? raw.activeBackend
      : 'cloudflare';

  return {
    activeBackend: backend,
    cloudflareUrl: normalizeLiveProxyWsUrl(raw?.cloudflareUrl) ?? CLOUDFLARE_LIVE_PROXY_URL,
    renderUrl: normalizeLiveProxyWsUrl(raw?.renderUrl) ?? RENDER_LIVE_PROXY_URL,
    customUrl: normalizeLiveProxyWsUrl(raw?.customUrl) ?? (typeof raw?.customUrl === 'string' ? raw.customUrl.trim() : ''),
  };
}

export function resolveLiveProxyUrl(
  liveTalk?: Partial<LiveTalkProxyConfig> | null,
  fallbackUrl: string = CLOUDFLARE_LIVE_PROXY_URL
): string {
  const merged = mergeLiveTalkConfig(liveTalk);
  const safeFallback = normalizeLiveProxyWsUrl(fallbackUrl) ?? CLOUDFLARE_LIVE_PROXY_URL;

  if (merged.activeBackend === 'render') {
    return normalizeLiveProxyWsUrl(merged.renderUrl) ?? RENDER_LIVE_PROXY_URL;
  }
  if (merged.activeBackend === 'custom') {
    return normalizeLiveProxyWsUrl(merged.customUrl) ?? safeFallback;
  }
  return normalizeLiveProxyWsUrl(merged.cloudflareUrl) ?? safeFallback;
}

function mergeDashboardConfig(raw: any): Record<string, any> {
  return {
    ...(raw && typeof raw === 'object' ? raw : {}),
    liveTalk: mergeLiveTalkConfig(raw?.liveTalk),
  };
}

export interface IntroConfig {
  active: string;
  duration: number;
  skipDelay: number;
  enabled: boolean;
}

export interface ThemeConfig {
  mode: 'system' | 'light' | 'dark';
  primaryColor: string;
  fontFamily: string;
}

export interface BrandingConfig {
  appName: string;
  welcomeText: string;
  tagline: string;
  logoUrl: string | null;
  versionNotice: {
    enabled: boolean;
    message: string;
    severity: 'info' | 'warning' | 'error';
    dismissible: boolean;
  };
  onboarding?: OnboardingConfig;
}

export interface LoadingConfig {
  activeVariant: 'synaptic' | 'morphing' | 'inline' | 'skeleton';
  speed: 'normal' | 'snappy' | 'relaxed';
  showEmblem: boolean;
}

export interface AppConfig {
  id: number;
  version: number;
  intro: IntroConfig;
  theme: ThemeConfig;
  loading: LoadingConfig;
  dashboard: Record<string, any>;
  branding: BrandingConfig;
  updated_at?: string;
}

export const DEFAULT_CONFIG: AppConfig = {
  id: 1,
  version: 1,
  intro: {
    active: 'blue',
    duration: 2000,
    skipDelay: 3000,
    enabled: true,
  },
  theme: {
    mode: 'system',
    primaryColor: '#4f46e5', // indigo-600
    fontFamily: 'sans', // Matches Inter
  },
  loading: {
    activeVariant: 'synaptic',
    speed: 'normal',
    showEmblem: true,
  },
  dashboard: {
    liveTalk: DEFAULT_LIVE_TALK_CONFIG,
  },
  branding: {
    appName: 'MindFlow',
    welcomeText: 'Welcome to MindFlow',
    tagline: 'The ultimate learning platform.',
    logoUrl: null,
    versionNotice: {
      enabled: false,
      message: 'A new version is available.',
      severity: 'info',
      dismissible: true,
    },
    onboarding: DEFAULT_ONBOARDING_CONFIG,
  },
};

interface AppConfigState {
  config: AppConfig;
  // Consolidated preview config containing all previewable sections
  previewConfig: Partial<AppConfig> | null;
  previewNonce: number;
  isInitialized: boolean;
  isLoading: boolean;
  error: string | null;

  initialize: () => Promise<void>;
  updateConfig: (section: keyof Omit<AppConfig, 'id' | 'version' | 'updated_at' | 'updated_by'>, newConfig: any) => Promise<void>;
  updateOnboardingConfig: (onboarding: OnboardingConfig) => Promise<void>;
  updateLiveTalkConfig: (liveTalk: Partial<LiveTalkProxyConfig>) => Promise<void>;
  startPreview: (previewConfig: Partial<AppConfig>) => void;
  clearPreview: () => void;
}

const LOCAL_STORAGE_KEY = 'mindflow_app_ui_config';

export const useAppConfigStore = create<AppConfigState>((set, get) => ({
  config: (() => {
    try {
      const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) {
        // Deep merge with defaults to ensure new fields are populated for old clients
        const parsed = JSON.parse(cached) as AppConfig;
        return {
          ...DEFAULT_CONFIG,
          ...parsed,
          intro: { ...DEFAULT_CONFIG.intro, ...(parsed.intro || {}) },
          theme: { ...DEFAULT_CONFIG.theme, ...(parsed.theme || {}) },
          loading: { ...DEFAULT_CONFIG.loading, ...(parsed.loading || {}) },
          dashboard: mergeDashboardConfig(parsed.dashboard),
          branding: {
            ...DEFAULT_CONFIG.branding,
            ...(parsed.branding || {}),
            onboarding: mergeOnboardingConfig(parsed.branding?.onboarding),
          },
        };
      }
    } catch (e) {
      console.warn('Failed to parse cached app config', e);
    }
    return DEFAULT_CONFIG;
  })(),

  previewConfig: null,
  previewNonce: 0,
  isInitialized: false,
  isLoading: false,
  error: null,

  initialize: async () => {
    const { config } = get();

    try {
      set({ isLoading: true, error: null });

      const { data, error } = await supabase
        .from('app_ui_config')
        .select('*')
        .eq('id', 1)
        .single();

      if (error) {
        if (error.code === 'PGRST116') {
          console.warn('No app config found in DB, using default/cache.');
        } else {
          throw error;
        }
      } else if (data) {
        if (data.version > (config.version || 0) || !localStorage.getItem(LOCAL_STORAGE_KEY)) {
           const nextConfig: AppConfig = {
              id: data.id,
              version: data.version,
              intro: { ...DEFAULT_CONFIG.intro, ...(data.intro || {}) },
              // Merge db objects with local defaults to fill in any missing Phase 2 fields if DB has old format
              theme: { ...DEFAULT_CONFIG.theme, ...(data.theme || {}) },
              loading: { ...DEFAULT_CONFIG.loading, ...(data.loading || {}) },
              dashboard: mergeDashboardConfig(data.dashboard),
              branding: {
                ...DEFAULT_CONFIG.branding,
                ...(data.branding || {}),
                onboarding: mergeOnboardingConfig(data.branding?.onboarding),
              },
              updated_at: data.updated_at
           };

           localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(nextConfig));
           set({ config: nextConfig });
        }
      }
    } catch (err: any) {
      console.error('Failed to sync app UI config:', err);
      set({ error: err.message });
    } finally {
      set({ isInitialized: true, isLoading: false });
    }
  },

  updateConfig: async (section, newConfig) => {
    try {
      set({ isLoading: true, error: null });

      const currentConfig = get().config;
      const safeSectionPayload =
        section === 'branding'
          ? {
              ...currentConfig.branding,
              ...newConfig,
              onboarding: mergeOnboardingConfig(
                newConfig?.onboarding ?? currentConfig.branding.onboarding
              ),
            }
          : section === 'dashboard'
          ? mergeDashboardConfig({ ...currentConfig.dashboard, ...(newConfig || {}) })
          : newConfig;

      const updatedConfig = {
        ...currentConfig,
        [section]: safeSectionPayload
      };

      set({ config: updatedConfig });

      const { data, error } = await supabase
        .from('app_ui_config')
        .update({ [section]: safeSectionPayload })
        .eq('id', 1)
        .select()
        .single();

      if (error) throw error;

      if (data) {
         const finalConfig: AppConfig = {
            id: data.id,
            version: data.version,
            intro: { ...DEFAULT_CONFIG.intro, ...(data.intro || {}) },
            theme: { ...DEFAULT_CONFIG.theme, ...(data.theme || {}) },
            loading: { ...DEFAULT_CONFIG.loading, ...(data.loading || {}) },
            dashboard: mergeDashboardConfig(data.dashboard),
            branding: {
              ...DEFAULT_CONFIG.branding,
              ...(data.branding || {}),
              onboarding: mergeOnboardingConfig(data.branding?.onboarding),
            },
            updated_at: data.updated_at
         };
         localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(finalConfig));
         set({ config: finalConfig });
      }

    } catch (err: any) {
      console.error(`Failed to update config for ${section}:`, err);
      set({ error: err.message });
      get().initialize();
      throw err;
    } finally {
      set({ isLoading: false });
    }
  },

  updateOnboardingConfig: async (onboarding: OnboardingConfig) => {
    const currentBranding = get().config.branding;
    await get().updateConfig('branding', {
      ...currentBranding,
      onboarding: mergeOnboardingConfig(onboarding),
    });
  },

  updateLiveTalkConfig: async (liveTalkUpdates: Partial<LiveTalkProxyConfig>) => {
    const currentDashboard = get().config.dashboard || {};
    const mergedLiveTalk = mergeLiveTalkConfig({
      ...(currentDashboard.liveTalk || {}),
      ...liveTalkUpdates,
    });
    await get().updateConfig('dashboard', {
      ...currentDashboard,
      liveTalk: mergedLiveTalk,
    });
  },

  startPreview: (previewConfigUpdates) => {
    set((state) => ({
      previewConfig: {
         ...state.config, // base preview on current config
         ...previewConfigUpdates // override with preview changes
      },
      previewNonce: state.previewNonce + 1
    }));
  },

  clearPreview: () => {
    set({ previewConfig: null });
  }
}));
