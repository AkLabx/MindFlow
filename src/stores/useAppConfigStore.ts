import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { DB_TABLES } from '@/config/dbTables';
import {
  OnboardingConfig,
  mergeOnboardingConfig,
} from '@/features/onboarding/config/onboardingConfigSchema';
import {
  AppConfig,
  AppRuntimeConfig,
  ConfigRevisionRow,
  ConfigRevisionScope,
  DEFAULT_CONFIG,
  DEFAULT_LIVE_TALK_CONFIG,
  DEFAULT_RUNTIME_CONFIG,
  FeatureFlagRow,
  LiveProxyBackend,
  LiveTalkProxyConfig,
  mergeAppConfig,
  mergeLiveTalkConfig,
  mergeRuntimeConfig,
  normalizeLiveProxyWsUrl,
  resolveLiveProxyHealthUrl,
  resolveLiveProxyUrl,
} from '@/config/remoteConfigSchema';

// Re-export all shared schema types & helpers for 100% backward compatibility
export type {
  AppConfig,
  AppRuntimeConfig,
  BrandingConfig,
  ConfigRevisionRow,
  ConfigRevisionScope,
  FeatureFlagRow,
  IntroConfig,
  LiveProxyBackend,
  LiveTalkProxyConfig,
  LoadingConfig,
  ThemeConfig,
} from '@/config/remoteConfigSchema';

export {
  DEFAULT_CONFIG,
  DEFAULT_LIVE_TALK_CONFIG,
  DEFAULT_RUNTIME_CONFIG,
  mergeLiveTalkConfig,
  normalizeLiveProxyWsUrl,
  resolveLiveProxyHealthUrl,
  resolveLiveProxyUrl,
};

export type UiConfigSection = keyof Omit<AppConfig, 'id' | 'version' | 'updated_at'>;
export type RuntimeConfigSection = keyof Omit<AppRuntimeConfig, 'id' | 'version' | 'updated_at'>;

const UI_STORAGE_KEY = 'mindflow_app_ui_config';
const RUNTIME_STORAGE_KEY = 'mindflow_app_runtime_config_v1';
const FLAGS_STORAGE_KEY = 'mindflow_app_feature_flags_v1';

let activeRealtimeChannel: ReturnType<typeof supabase.channel> | null = null;

function safeReadStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in restricted webviews
  }
}

function safeRemoveStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

function isRemoteNewer(
  remote: { version?: number; updated_at?: string },
  local: { version?: number; updated_at?: string },
  hasCache: boolean
): boolean {
  if (!hasCache) return true;
  const rVer = Number(remote.version ?? 0);
  const lVer = Number(local.version ?? 0);
  if (rVer !== lVer) return rVer > lVer;
  if (remote.updated_at && remote.updated_at !== local.updated_at) return true;
  return false;
}

async function appendConfigRevision(params: {
  scope: ConfigRevisionScope;
  section: string;
  configVersion: number | null;
  previousPayload: Record<string, unknown> | null;
  nextPayload: Record<string, unknown>;
  summary?: string;
}): Promise<void> {
  try {
    if (typeof (supabase as any)?.from !== 'function') return;
    await supabase.from(DB_TABLES.CONFIG.REVISIONS).insert({
      scope: params.scope,
      section: params.section,
      config_version: params.configVersion,
      previous_payload: params.previousPayload,
      next_payload: params.nextPayload,
      summary: params.summary ?? `Updated ${params.scope}.${params.section}`,
    });
  } catch (err) {
    // Non-blocking audit log fallback (warn only; primary save already succeeded)
    console.warn('[useAppConfigStore] Failed to record config revision:', err);
  }
}

interface AppConfigState {
  config: AppConfig;
  runtimeConfig: AppRuntimeConfig;
  featureFlags: Record<string, FeatureFlagRow>;
  revisions: ConfigRevisionRow[];

  previewConfig: Partial<AppConfig> | null;
  previewNonce: number;
  isPreviewing: boolean;
  isInitialized: boolean;
  isRuntimeInitialized: boolean;
  isLoading: boolean;
  error: string | null;

  initialize: () => Promise<void>;
  initializeRuntimeConfig: () => Promise<void>;
  clearRuntimeConfigOnSignOut: () => void;
  subscribeRealtime: (includeAuthenticatedTables?: boolean) => () => void;

  updateConfig: (section: UiConfigSection, newConfig: any, summary?: string) => Promise<void>;
  updateRuntimeConfig: (section: RuntimeConfigSection, newConfig: any, summary?: string) => Promise<void>;
  updateFeatureFlag: (
    flagKey: string,
    patch: Partial<Pick<FeatureFlagRow, 'is_enabled' | 'admin_only_beta' | 'starts_at' | 'ends_at' | 'description' | 'display_name' | 'metadata'>>
  ) => Promise<void>;
  updateOnboardingConfig: (onboarding: OnboardingConfig) => Promise<void>;
  updateLiveTalkConfig: (liveTalk: Partial<LiveTalkProxyConfig>) => Promise<void>;

  fetchRevisions: (scope?: ConfigRevisionScope, limit?: number) => Promise<ConfigRevisionRow[]>;
  rollbackRevision: (revision: ConfigRevisionRow) => Promise<void>;

  startPreview: (previewConfig: Partial<AppConfig>) => void;
  clearPreview: () => void;
}

const initialUiConfig: AppConfig = (() => {
  const cached = safeReadStorage<AppConfig>(UI_STORAGE_KEY);
  return cached ? mergeAppConfig(cached) : DEFAULT_CONFIG;
})();

const initialRuntimeConfig: AppRuntimeConfig = (() => {
  const cached = safeReadStorage<AppRuntimeConfig>(RUNTIME_STORAGE_KEY);
  return cached
    ? mergeRuntimeConfig(cached, initialUiConfig)
    : mergeRuntimeConfig(DEFAULT_RUNTIME_CONFIG, initialUiConfig);
})();

const initialFeatureFlags: Record<string, FeatureFlagRow> = (() => {
  const cached = safeReadStorage<Record<string, FeatureFlagRow>>(FLAGS_STORAGE_KEY);
  return cached && typeof cached === 'object' ? cached : {};
})();

export const useAppConfigStore = create<AppConfigState>((set, get) => ({
  config: initialUiConfig,
  runtimeConfig: initialRuntimeConfig,
  featureFlags: initialFeatureFlags,
  revisions: [],

  previewConfig: null,
  previewNonce: 0,
  isPreviewing: false,
  isInitialized: false,
  isRuntimeInitialized: false,
  isLoading: false,
  error: null,

  initialize: async () => {
    const { config } = get();
    try {
      set({ isLoading: true, error: null });

      const { data, error } = await supabase
        .from(DB_TABLES.CONFIG.UI_CONFIG)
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
        const hasCache = Boolean(safeReadStorage(UI_STORAGE_KEY));
        if (isRemoteNewer(data, config, hasCache)) {
          const nextConfig = mergeAppConfig(data);
          safeWriteStorage(UI_STORAGE_KEY, nextConfig);
          set((state) => ({
            config: nextConfig,
            runtimeConfig: mergeRuntimeConfig(state.runtimeConfig, nextConfig),
          }));
        }
      }
    } catch (err: any) {
      console.error('Failed to sync app UI config:', err);
      set({ error: err?.message || 'Failed to sync app UI config' });
    } finally {
      set({ isInitialized: true, isLoading: false });
    }
  },

  initializeRuntimeConfig: async () => {
    const { config, runtimeConfig } = get();
    try {
      const [runtimeRes, flagsRes] = await Promise.all([
        supabase
          .from(DB_TABLES.CONFIG.RUNTIME_CONFIG)
          .select('*')
          .eq('id', 1)
          .maybeSingle(),
        supabase
          .from(DB_TABLES.CONFIG.FEATURE_FLAGS)
          .select('*')
          .order('flag_key', { ascending: true }),
      ]);

      if (runtimeRes.error) {
        console.warn('[useAppConfigStore] Runtime config sync warning:', runtimeRes.error.message);
      } else if (runtimeRes.data) {
        const hasCache = Boolean(safeReadStorage(RUNTIME_STORAGE_KEY));
        if (isRemoteNewer(runtimeRes.data, runtimeConfig, hasCache)) {
          const mergedRuntime = mergeRuntimeConfig(runtimeRes.data, config);
          safeWriteStorage(RUNTIME_STORAGE_KEY, mergedRuntime);
          // Keep legacy mirror hydrated in-memory so older consumers stay aligned
          set((state) => ({
            runtimeConfig: mergedRuntime,
            config: {
              ...state.config,
              dashboard: {
                ...state.config.dashboard,
                liveTalk: mergedRuntime.live_talk,
              },
              branding: {
                ...state.config.branding,
                onboarding: mergedRuntime.onboarding,
              },
            },
          }));
        }
      }

      if (flagsRes.error) {
        console.warn('[useAppConfigStore] Feature flags sync warning:', flagsRes.error.message);
      } else if (Array.isArray(flagsRes.data)) {
        const flagMap: Record<string, FeatureFlagRow> = {};
        flagsRes.data.forEach((row: FeatureFlagRow) => {
          if (row?.flag_key) flagMap[row.flag_key] = row;
        });
        safeWriteStorage(FLAGS_STORAGE_KEY, flagMap);
        set({ featureFlags: flagMap });
      }
    } catch (err: any) {
      console.warn('[useAppConfigStore] Runtime config hydration failed:', err?.message || err);
    } finally {
      set({ isRuntimeInitialized: true });
    }
  },

  clearRuntimeConfigOnSignOut: () => {
    safeRemoveStorage(RUNTIME_STORAGE_KEY);
    safeRemoveStorage(FLAGS_STORAGE_KEY);
    set({
      runtimeConfig: DEFAULT_RUNTIME_CONFIG,
      featureFlags: {},
      revisions: [],
      isRuntimeInitialized: false,
    });
  },

  subscribeRealtime: (includeAuthenticatedTables = false) => {
    if (typeof (supabase as any)?.channel !== 'function') {
      return () => {};
    }

    if (activeRealtimeChannel) {
      void supabase.removeChannel(activeRealtimeChannel);
      activeRealtimeChannel = null;
    }

    const channel = supabase.channel(
      includeAuthenticatedTables ? 'mindflow-remote-config-auth' : 'mindflow-remote-config-public'
    );

    channel.on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: DB_TABLES.CONFIG.UI_CONFIG, filter: 'id=eq.1' },
      (payload: any) => {
        if (payload?.new) {
          const nextConfig = mergeAppConfig(payload.new);
          safeWriteStorage(UI_STORAGE_KEY, nextConfig);
          set((state) => ({
            config: nextConfig,
            runtimeConfig: mergeRuntimeConfig(state.runtimeConfig, nextConfig),
          }));
        }
      }
    );

    if (includeAuthenticatedTables) {
      channel.on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: DB_TABLES.CONFIG.RUNTIME_CONFIG, filter: 'id=eq.1' },
        (payload: any) => {
          if (payload?.new) {
            set((state) => {
              const nextRuntime = mergeRuntimeConfig(payload.new, state.config);
              safeWriteStorage(RUNTIME_STORAGE_KEY, nextRuntime);
              return {
                runtimeConfig: nextRuntime,
                config: {
                  ...state.config,
                  dashboard: { ...state.config.dashboard, liveTalk: nextRuntime.live_talk },
                  branding: { ...state.config.branding, onboarding: nextRuntime.onboarding },
                },
              };
            });
          }
        }
      );

      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: DB_TABLES.CONFIG.FEATURE_FLAGS },
        (payload: any) => {
          if (payload?.eventType === 'DELETE' && payload?.old?.flag_key) {
            set((state) => {
              const nextFlags = { ...state.featureFlags };
              delete nextFlags[payload.old.flag_key];
              safeWriteStorage(FLAGS_STORAGE_KEY, nextFlags);
              return { featureFlags: nextFlags };
            });
          } else if (payload?.new?.flag_key) {
            set((state) => {
              const nextFlags = {
                ...state.featureFlags,
                [payload.new.flag_key]: payload.new as FeatureFlagRow,
              };
              safeWriteStorage(FLAGS_STORAGE_KEY, nextFlags);
              return { featureFlags: nextFlags };
            });
          }
        }
      );
    }

    channel.subscribe();
    activeRealtimeChannel = channel;

    return () => {
      if (activeRealtimeChannel === channel) {
        void supabase.removeChannel(channel);
        activeRealtimeChannel = null;
      }
    };
  },

  updateConfig: async (section, newConfig, summary) => {
    const currentConfig = get().config;
    const previousPayload =
      currentConfig[section] && typeof currentConfig[section] === 'object'
        ? (currentConfig[section] as Record<string, unknown>)
        : null;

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
        ? {
            ...(currentConfig.dashboard || {}),
            ...(newConfig || {}),
            liveTalk: mergeLiveTalkConfig(newConfig?.liveTalk ?? currentConfig.dashboard?.liveTalk),
          }
        : newConfig;

    try {
      set({ isLoading: true, error: null });

      const query = supabase
        .from(DB_TABLES.CONFIG.UI_CONFIG)
        .update({ [section]: safeSectionPayload })
        .eq('id', 1);

      const { data, error } = await (currentConfig.version > 0
        ? query.eq('version', currentConfig.version)
        : query
      )
        .select()
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        throw new Error(
          'Config version conflict: another admin updated this configuration. Refresh to load the latest version.'
        );
      }

      const finalConfig = mergeAppConfig(data);
      safeWriteStorage(UI_STORAGE_KEY, finalConfig);
      set({ config: finalConfig });

      void appendConfigRevision({
        scope: 'ui_config',
        section,
        configVersion: finalConfig.version,
        previousPayload,
        nextPayload: safeSectionPayload as Record<string, unknown>,
        summary: summary ?? `Updated ui_config.${section}`,
      });
    } catch (err: any) {
      console.error(`Failed to update config for ${section}:`, err);
      set({ error: err?.message || 'Failed to update config' });
      void get().initialize();
      throw err;
    } finally {
      set({ isLoading: false });
    }
  },

  updateRuntimeConfig: async (section, newConfig, summary) => {
    const currentRuntime = get().runtimeConfig;
    const previousPayload =
      currentRuntime[section] && typeof currentRuntime[section] === 'object'
        ? (currentRuntime[section] as unknown as Record<string, unknown>)
        : null;

    const mergedCandidate = mergeRuntimeConfig(
      { ...currentRuntime, [section]: newConfig },
      get().config
    );
    const sectionPayload = mergedCandidate[section];

    try {
      set({ isLoading: true, error: null });

      const query = supabase
        .from(DB_TABLES.CONFIG.RUNTIME_CONFIG)
        .update({ [section]: sectionPayload })
        .eq('id', 1);

      const { data, error } = await (currentRuntime.version > 0
        ? query.eq('version', currentRuntime.version)
        : query
      )
        .select()
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        throw new Error(
          'Runtime config version conflict: another admin updated this configuration. Refresh and try again.'
        );
      }

      const finalRuntime = mergeRuntimeConfig(data, get().config);
      safeWriteStorage(RUNTIME_STORAGE_KEY, finalRuntime);
      set((state) => ({
        runtimeConfig: finalRuntime,
        config: {
          ...state.config,
          dashboard: { ...state.config.dashboard, liveTalk: finalRuntime.live_talk },
          branding: { ...state.config.branding, onboarding: finalRuntime.onboarding },
        },
      }));

      void appendConfigRevision({
        scope: 'runtime_config',
        section,
        configVersion: finalRuntime.version,
        previousPayload,
        nextPayload: sectionPayload as unknown as Record<string, unknown>,
        summary: summary ?? `Updated runtime_config.${section}`,
      });
    } catch (err: any) {
      console.error(`Failed to update runtime config for ${section}:`, err);
      set({ error: err?.message || 'Failed to update runtime config' });
      void get().initializeRuntimeConfig();
      throw err;
    } finally {
      set({ isLoading: false });
    }
  },

  updateFeatureFlag: async (flagKey, patch) => {
    const previousRow = get().featureFlags[flagKey] ?? null;
    try {
      set({ isLoading: true, error: null });
      const { data, error } = await supabase
        .from(DB_TABLES.CONFIG.FEATURE_FLAGS)
        .update(patch)
        .eq('flag_key', flagKey)
        .select()
        .single();

      if (error) throw error;
      if (data) {
        const updatedRow = data as FeatureFlagRow;
        set((state) => {
          const nextFlags = { ...state.featureFlags, [flagKey]: updatedRow };
          safeWriteStorage(FLAGS_STORAGE_KEY, nextFlags);
          return { featureFlags: nextFlags };
        });

        void appendConfigRevision({
          scope: 'feature_flags',
          section: flagKey,
          configVersion: null,
          previousPayload: previousRow as unknown as Record<string, unknown> | null,
          nextPayload: updatedRow as unknown as Record<string, unknown>,
          summary: `Updated feature flag "${flagKey}"`,
        });
      }
    } catch (err: any) {
      set({ error: err?.message || `Failed to update feature flag ${flagKey}` });
      throw err;
    } finally {
      set({ isLoading: false });
    }
  },

  updateOnboardingConfig: async (onboarding: OnboardingConfig) => {
    const normalized = mergeOnboardingConfig(onboarding);
    await get().updateRuntimeConfig('onboarding', normalized, 'Updated Mindy onboarding config');
    // Best-effort legacy mirror so pre-v1.0.393.1 APKs continue reading onboarding from app_ui_config
    const currentBranding = get().config.branding;
    await get().updateConfig(
      'branding',
      { ...currentBranding, onboarding: normalized },
      'Synced legacy onboarding mirror'
    ).catch(() => {});
  },

  updateLiveTalkConfig: async (liveTalkUpdates: Partial<LiveTalkProxyConfig>) => {
    const mergedLiveTalk = mergeLiveTalkConfig({
      ...(get().runtimeConfig.live_talk || {}),
      ...liveTalkUpdates,
    });
    await get().updateRuntimeConfig('live_talk', mergedLiveTalk, 'Updated Live AI proxy backend');
    // Best-effort legacy mirror for pre-v1.0.393.1 APKs
    const currentDashboard = get().config.dashboard || {};
    await get().updateConfig(
      'dashboard',
      { ...currentDashboard, liveTalk: mergedLiveTalk },
      'Synced legacy liveTalk mirror'
    ).catch(() => {});
  },

  fetchRevisions: async (scope, limit = 40) => {
    let query = supabase
      .from(DB_TABLES.CONFIG.REVISIONS)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (scope) {
      query = query.eq('scope', scope);
    }
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data || []) as ConfigRevisionRow[];
    set({ revisions: rows });
    return rows;
  },

  rollbackRevision: async (revision) => {
    const targetPayload = revision.previous_payload ?? revision.next_payload;
    if (revision.scope === 'ui_config') {
      await get().updateConfig(
        revision.section as UiConfigSection,
        targetPayload,
        `Rolled back ui_config.${revision.section} from revision ${revision.id.slice(0, 8)}`
      );
      return;
    }
    if (revision.scope === 'runtime_config') {
      await get().updateRuntimeConfig(
        revision.section as RuntimeConfigSection,
        targetPayload,
        `Rolled back runtime_config.${revision.section} from revision ${revision.id.slice(0, 8)}`
      );
      return;
    }
    if (revision.scope === 'feature_flags' && targetPayload) {
      await get().updateFeatureFlag(revision.section, {
        is_enabled: Boolean((targetPayload as any).is_enabled),
        admin_only_beta: Boolean((targetPayload as any).admin_only_beta),
        starts_at: (targetPayload as any).starts_at ?? null,
        ends_at: (targetPayload as any).ends_at ?? null,
      });
    }
  },

  startPreview: (previewConfigUpdates) => {
    set((state) => ({
      // Keep previewConfig scoped to explicitly previewed sections (never spread state.config.intro)
      // so Theme/Branding/Onboarding previews never trigger IntroEngine's fullscreen splash.
      previewConfig: {
        ...(state.isPreviewing && state.previewConfig ? state.previewConfig : {}),
        ...previewConfigUpdates,
      },
      previewNonce:
        previewConfigUpdates.intro !== undefined
          ? state.previewNonce + 1
          : state.previewNonce,
      isPreviewing: true,
    }));
  },

  clearPreview: () => {
    set({ previewConfig: null, isPreviewing: false });
  },
}));
