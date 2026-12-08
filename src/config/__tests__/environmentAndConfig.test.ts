/**
 * @vitest-environment jsdom
 */
import { describe, it, expect } from 'vitest';
import * as ConfigBarrel from '@/config';
import {
  CLOUDFLARE_LIVE_PROXY_URL,
  DEFAULT_LIVE_PROXY_URL,
  DEFAULT_SUPABASE_ANON_KEY,
  DEFAULT_SUPABASE_URL,
  ENV,
  RENDER_LIVE_PROXY_URL,
  createEnvironmentConfig,
} from '@/config/environment';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { RUNTIME_CONFIG } from '@/lib/runtimeConfig';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase';

describe('Environment & Config SSOT (v1.0.385.8.2.9)', () => {
  it('provides safe production fallbacks when optional Vite or process env vars are absent or blank', () => {
    const resolved = createEnvironmentConfig({
      viteSupabaseUrl: '   ',
      viteSupabaseAnonKey: undefined,
      viteLiveProxyUrl: '',
      processEnv: {},
    });

    expect(resolved.SUPABASE_URL).toBe(DEFAULT_SUPABASE_URL);
    expect(resolved.SUPABASE_ANON_KEY).toBe(DEFAULT_SUPABASE_ANON_KEY);
    expect(DEFAULT_LIVE_PROXY_URL).toBe(CLOUDFLARE_LIVE_PROXY_URL);
    expect(CLOUDFLARE_LIVE_PROXY_URL).toContain('.workers.dev');
    expect(RENDER_LIVE_PROXY_URL).toBe('wss://mindflow-live-proxy.onrender.com');
    expect(resolved.LIVE_PROXY_URL).toBe(DEFAULT_LIVE_PROXY_URL);
    expect(resolved.SUPABASE_PROJECT_ID).toBe('sjcfagpjstbfxuiwhlps');
  });

  it('prefers VITE_* overrides and strips trailing slashes while supporting CI secret names', () => {
    const fromVite = createEnvironmentConfig({
      viteSupabaseUrl: 'https://staging-proj.supabase.co///',
      viteSupabaseAnonKey: 'staging-anon-key',
      viteLiveProxyUrl: 'wss://staging-live.example.com/',
      processEnv: {
        SUPABASE_URL: 'https://legacy-ci.supabase.co',
        SUPABASE_ANON_KEY: 'legacy-ci-key',
      },
    });

    expect(fromVite.SUPABASE_URL).toBe('https://staging-proj.supabase.co');
    expect(fromVite.SUPABASE_ANON_KEY).toBe('staging-anon-key');
    expect(fromVite.LIVE_PROXY_URL).toBe('wss://staging-live.example.com');
    expect(fromVite.SUPABASE_PROJECT_ID).toBe('staging-proj');

    const fromCiSecrets = createEnvironmentConfig({
      viteSupabaseUrl: '',
      viteSupabaseAnonKey: '',
      viteLiveProxyUrl: '',
      processEnv: {
        SUPABASE_URL: 'https://ci-proj.supabase.co/',
        SUPABASE_ANON_KEY: 'ci-anon-key',
        LIVE_PROXY_URL: 'wss://ci-proxy.example.com/',
      },
    });

    expect(fromCiSecrets.SUPABASE_URL).toBe('https://ci-proj.supabase.co');
    expect(fromCiSecrets.SUPABASE_ANON_KEY).toBe('ci-anon-key');
    expect(fromCiSecrets.LIVE_PROXY_URL).toBe('wss://ci-proxy.example.com');
    expect(fromCiSecrets.SUPABASE_PROJECT_ID).toBe('ci-proj');
  });

  it('wires supabase.ts and runtimeConfig.ts directly from ENV SSOT', () => {
    expect(SUPABASE_URL).toBe(ENV.SUPABASE_URL);
    expect(SUPABASE_ANON_KEY).toBe(ENV.SUPABASE_ANON_KEY);
    expect(RUNTIME_CONFIG.LIVE_PROXY_URL).toBe(ENV.LIVE_PROXY_URL);
    expect(RUNTIME_CONFIG.CHAT_AI_URL).toBe(`${ENV.SUPABASE_URL}/functions/v1/chat-ai`);
    expect(RUNTIME_CONFIG.TTS_AI_URL).toBe(`${ENV.SUPABASE_URL}/functions/v1/tts-gateway`);
  });

  it('retires stale API placeholders in favor of DB_TABLES and DB_RPCS on @/config', () => {
    expect((ConfigBarrel as Record<string, unknown>).API).toBeUndefined();
    expect(ConfigBarrel.DB_TABLES).toBe(DB_TABLES);
    expect(ConfigBarrel.DB_RPCS).toBe(DB_RPCS);
    expect(ConfigBarrel.DB_TABLES.QUIZ.SESSIONS).toBe('quiz_sessions');
  });
});
