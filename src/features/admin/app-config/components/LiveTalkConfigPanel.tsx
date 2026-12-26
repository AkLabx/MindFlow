import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Cloud,
  Globe,
  Loader2,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Server,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_LIVE_TALK_CONFIG,
  mergeLiveTalkConfig,
  normalizeLiveProxyWsUrl,
  resolveLiveProxyHealthUrl,
  resolveLiveProxyUrl,
  useAppConfigStore,
  type LiveProxyBackend,
  type LiveTalkProxyConfig,
} from '@/stores/useAppConfigStore';
import {
  CLOUDFLARE_LIVE_PROXY_URL,
  RENDER_LIVE_PROXY_URL,
} from '@/config/environment';
import { supabase } from '@/lib/supabase';
import { AiFeatureQuotasManager } from './AiFeatureQuotasManager';
import { useNotificationStore } from '@/stores/useNotificationStore';

interface AiFeatureConfigRow {
  feature_name: string;
  is_enabled: boolean;
  free_daily_limit: number;
  premium_daily_limit: number;
  model_chain: string[];
  updated_at?: string | null;
}

interface HealthCheckResult {
  ok: boolean;
  status?: number;
  rttMs: number;
  healthUrl: string;
  provider?: string;
  edge?: string;
  hasSecrets?: boolean;
  error?: string;
  checkedAt: string;
}

const BACKEND_OPTIONS: Array<{
  id: LiveProxyBackend;
  title: string;
  badge: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'cloudflare',
    title: 'Cloudflare Edge',
    badge: 'Primary • <1s cold start',
    description: 'Low-latency global Cloudflare Workers WebSocket proxy.',
    icon: Cloud,
  },
  {
    id: 'render',
    title: 'Render Legacy',
    badge: 'Backup',
    description: 'Fallback Node WebSocket proxy hosted on Render.',
    icon: Server,
  },
  {
    id: 'custom',
    title: 'Custom WSS Override',
    badge: 'Override',
    description: 'Route Live AI sessions through a custom staging or self-hosted WSS endpoint.',
    icon: Globe,
  },
];

const MODEL_PRESETS: Array<{ id: string; label: string; hint: string }> = [
  {
    id: 'gemini-4-live',
    label: 'gemini-4-live',
    hint: '250K TPM flagship',
  },
  {
    id: 'gemini-2.5-flash-native-audio-preview-12-2025',
    label: 'gemini-2.5-flash-native-audio-preview-12-2025',
    hint: '1M TPM high capacity',
  },
  {
    id: 'gemini-3.8-live',
    label: 'gemini-3.8-live',
    hint: '150K TPM backup',
  },
];

const HEALTH_TIMEOUT_MS = 10_000;
const MAX_DAILY_LIMIT_MINUTES = 1440;

function sanitizeModelId(raw: string): string {
  return raw.trim().replace(/^models\//i, '').trim();
}

function clampDailyLimit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_DAILY_LIMIT_MINUTES, Math.max(0, Math.round(value)));
}

export const LiveTalkConfigPanel: React.FC = () => {
  const { config, updateLiveTalkConfig, isLoading: isStoreSaving } = useAppConfigStore();
  const showToast = useNotificationStore((state) => state.showToast);

  // --- Section A: Live Proxy Backend Switcher state ---
  const storeLiveTalk = useMemo(
    () => mergeLiveTalkConfig(config.dashboard?.liveTalk),
    [config.dashboard?.liveTalk]
  );

  const [proxyDraft, setProxyDraft] = useState<LiveTalkProxyConfig>(storeLiveTalk);
  const [isProxyDirty, setIsProxyDirty] = useState(false);
  const [proxySaveStatus, setProxySaveStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [isTestingHealth, setIsTestingHealth] = useState(false);
  const [healthResult, setHealthResult] = useState<HealthCheckResult | null>(null);
  const healthAbortRef = useRef<AbortController | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      healthAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isProxyDirty) {
      setProxyDraft(storeLiveTalk);
    }
  }, [storeLiveTalk, isProxyDirty]);

  const normalizedCloudflare = normalizeLiveProxyWsUrl(proxyDraft.cloudflareUrl);
  const normalizedRender = normalizeLiveProxyWsUrl(proxyDraft.renderUrl);
  const normalizedCustom = normalizeLiveProxyWsUrl(proxyDraft.customUrl);

  const isCloudflareValid = Boolean(normalizedCloudflare);
  const isRenderValid = Boolean(normalizedRender);
  const isCustomInputEmpty = proxyDraft.customUrl.trim().length === 0;
  const isCustomValid =
    proxyDraft.activeBackend === 'custom'
      ? Boolean(normalizedCustom)
      : isCustomInputEmpty || Boolean(normalizedCustom);

  const hasProxyValidationError = !isCloudflareValid || !isRenderValid || !isCustomValid;

  const activeResolvedUrl = useMemo(() => {
    if (proxyDraft.activeBackend === 'custom' && !normalizedCustom) {
      return '';
    }
    return resolveLiveProxyUrl(proxyDraft, CLOUDFLARE_LIVE_PROXY_URL);
  }, [proxyDraft, normalizedCustom]);

  const activeHealthUrl = useMemo(
    () => (activeResolvedUrl ? resolveLiveProxyHealthUrl(activeResolvedUrl) : ''),
    [activeResolvedUrl]
  );

  const updateProxyField = <K extends keyof LiveTalkProxyConfig>(
    key: K,
    value: LiveTalkProxyConfig[K]
  ) => {
    setIsProxyDirty(true);
    setProxySaveStatus(null);
    setProxyDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetProxyDefaults = () => {
    setIsProxyDirty(true);
    setProxySaveStatus(null);
    setProxyDraft({
      ...DEFAULT_LIVE_TALK_CONFIG,
      cloudflareUrl: CLOUDFLARE_LIVE_PROXY_URL,
      renderUrl: RENDER_LIVE_PROXY_URL,
      customUrl: '',
    });
  };

  const handleTestHealth = useCallback(async () => {
    if (!activeResolvedUrl || !activeHealthUrl) {
      setHealthResult({
        ok: false,
        rttMs: 0,
        healthUrl: '',
        error: 'Enter a valid active WebSocket URL (wss:// or ws://) before testing latency.',
        checkedAt: new Date().toLocaleTimeString(),
      });
      return;
    }

    healthAbortRef.current?.abort();
    const controller = new AbortController();
    healthAbortRef.current = controller;
    const timeoutId = window.setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

    setIsTestingHealth(true);
    const startMs = performance.now();

    try {
      const response = await fetch(activeHealthUrl, {
        cache: 'no-store',
        signal: controller.signal,
      });
      const rttMs = Math.max(1, Math.round(performance.now() - startMs));
      const payload = await response.json().catch(() => null);

      if (!isMountedRef.current) return;

      if (!response.ok) {
        setHealthResult({
          ok: false,
          status: response.status,
          rttMs,
          healthUrl: activeHealthUrl,
          provider: typeof payload?.provider === 'string' ? payload.provider : undefined,
          edge:
            typeof payload?.edge === 'string'
              ? payload.edge
              : typeof payload?.colo === 'string'
              ? payload.colo
              : undefined,
          hasSecrets: typeof payload?.hasSecrets === 'boolean' ? payload.hasSecrets : undefined,
          error:
            typeof payload?.error === 'string'
              ? payload.error
              : `Health probe returned HTTP ${response.status} (${response.statusText || 'Error'})`,
          checkedAt: new Date().toLocaleTimeString(),
        });
        return;
      }

      setHealthResult({
        ok: true,
        status: response.status,
        rttMs,
        healthUrl: activeHealthUrl,
        provider: typeof payload?.provider === 'string' ? payload.provider : 'unknown',
        edge:
          typeof payload?.edge === 'string'
            ? payload.edge
            : typeof payload?.colo === 'string'
            ? payload.colo
            : undefined,
        hasSecrets: typeof payload?.hasSecrets === 'boolean' ? payload.hasSecrets : undefined,
        checkedAt: new Date().toLocaleTimeString(),
      });
    } catch (err: any) {
      if (!isMountedRef.current) return;
      const rttMs = Math.max(1, Math.round(performance.now() - startMs));
      const isTimeout = err?.name === 'AbortError';
      setHealthResult({
        ok: false,
        rttMs,
        healthUrl: activeHealthUrl,
        error: isTimeout
          ? `Health check timed out after ${HEALTH_TIMEOUT_MS / 1000}s.`
          : err?.message || 'Network request failed while probing /health endpoint.',
        checkedAt: new Date().toLocaleTimeString(),
      });
    } finally {
      window.clearTimeout(timeoutId);
      if (isMountedRef.current) {
        setIsTestingHealth(false);
      }
    }
  }, [activeHealthUrl, activeResolvedUrl]);

  const handleSaveProxySettings = async () => {
    if (hasProxyValidationError || !normalizedCloudflare || !normalizedRender) {
      setProxySaveStatus({
        type: 'error',
        message: 'Fix invalid WebSocket URLs before saving proxy settings.',
      });
      return;
    }

    const payload: LiveTalkProxyConfig = {
      activeBackend: proxyDraft.activeBackend,
      cloudflareUrl: normalizedCloudflare,
      renderUrl: normalizedRender,
      customUrl: normalizedCustom ?? '',
    };

    try {
      setProxySaveStatus(null);
      await updateLiveTalkConfig(payload);
      if (!isMountedRef.current) return;
      setProxyDraft(payload);
      setIsProxyDirty(false);
      setProxySaveStatus({
        type: 'success',
        message: `Live proxy backend updated to ${payload.activeBackend.toUpperCase()}.`,
      });
      showToast({
        title: 'Proxy Settings Saved',
        message: `Active Live AI proxy set to ${payload.activeBackend}.`,
        variant: 'success',
      });
    } catch (err: any) {
      if (!isMountedRef.current) return;
      const errMsg = err?.message || 'Failed to save live proxy settings.';
      setProxySaveStatus({ type: 'error', message: errMsg });
      showToast({
        title: 'Save Failed',
        message: errMsg,
        variant: 'error',
      });
    }
  };

  // --- Section B: Gemini Live Model Chain & Quotas state ---
  const [featureLoading, setFeatureLoading] = useState(true);
  const [featureLoadError, setFeatureLoadError] = useState<string | null>(null);
  const [featureSaving, setFeatureSaving] = useState(false);
  const [featureSaveStatus, setFeatureSaveStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [isEnabled, setIsEnabled] = useState(true);
  const [freeDailyLimit, setFreeDailyLimit] = useState(10);
  const [premiumDailyLimit, setPremiumDailyLimit] = useState(60);
  const [modelChain, setModelChain] = useState<string[]>([]);
  const [featureUpdatedAt, setFeatureUpdatedAt] = useState<string | null>(null);

  const [customModelInput, setCustomModelInput] = useState('');
  const [modelInputError, setModelInputError] = useState<string | null>(null);

  const loadFeatureConfig = useCallback(async () => {
    setFeatureLoading(true);
    setFeatureLoadError(null);

    try {
      const { data, error } = await supabase
        .from('ai_feature_config')
        .select('feature_name, is_enabled, free_daily_limit, premium_daily_limit, model_chain, updated_at')
        .eq('feature_name', 'live_talk')
        .single();

      if (error) throw error;
      if (!data) throw new Error('No ai_feature_config row found for feature_name = "live_talk".');

      if (!isMountedRef.current) return;

      const row = data as AiFeatureConfigRow;
      const sanitizedChain = Array.isArray(row.model_chain)
        ? row.model_chain
            .filter((item): item is string => typeof item === 'string')
            .map(sanitizeModelId)
            .filter((item, idx, arr) => item.length > 0 && arr.indexOf(item) === idx)
        : [];

      setIsEnabled(Boolean(row.is_enabled));
      setFreeDailyLimit(clampDailyLimit(Number(row.free_daily_limit ?? 0)));
      setPremiumDailyLimit(clampDailyLimit(Number(row.premium_daily_limit ?? 0)));
      setModelChain(sanitizedChain);
      setFeatureUpdatedAt(row.updated_at ?? null);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      setFeatureLoadError(
        err?.message || 'Unable to load Live AI model chain & quota configuration from Supabase.'
      );
    } finally {
      if (isMountedRef.current) {
        setFeatureLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadFeatureConfig();
  }, [loadFeatureConfig]);

  const handleMoveModel = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= modelChain.length) return;
    setFeatureSaveStatus(null);
    setModelChain((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleRemoveModel = (index: number) => {
    if (modelChain.length <= 1) return;
    setFeatureSaveStatus(null);
    setModelChain((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleAddModel = (rawModel: string) => {
    const clean = sanitizeModelId(rawModel);
    if (!clean) {
      setModelInputError('Enter a valid Gemini Live model identifier.');
      return;
    }
    if (modelChain.includes(clean)) {
      setModelInputError(`"${clean}" is already in the failover chain.`);
      return;
    }
    setModelInputError(null);
    setFeatureSaveStatus(null);
    setModelChain((prev) => [...prev, clean]);
    setCustomModelInput('');
  };

  const handleSaveFeatureConfig = async () => {
    if (modelChain.length === 0) {
      setFeatureSaveStatus({
        type: 'error',
        message: 'At least 1 model is required in the failover chain.',
      });
      return;
    }

    setFeatureSaving(true);
    setFeatureSaveStatus(null);

    const payload = {
      is_enabled: isEnabled,
      free_daily_limit: clampDailyLimit(freeDailyLimit),
      premium_daily_limit: clampDailyLimit(premiumDailyLimit),
      model_chain: modelChain,
      updated_at: new Date().toISOString(),
    };

    try {
      const { data, error } = await supabase
        .from('ai_feature_config')
        .update(payload)
        .eq('feature_name', 'live_talk')
        .select()
        .single();

      if (error) throw error;
      if (!isMountedRef.current) return;

      const updated = data as AiFeatureConfigRow | null;
      if (updated) {
        setIsEnabled(Boolean(updated.is_enabled));
        setFreeDailyLimit(clampDailyLimit(Number(updated.free_daily_limit ?? payload.free_daily_limit)));
        setPremiumDailyLimit(
          clampDailyLimit(Number(updated.premium_daily_limit ?? payload.premium_daily_limit))
        );
        if (Array.isArray(updated.model_chain) && updated.model_chain.length > 0) {
          setModelChain(updated.model_chain.map(sanitizeModelId).filter(Boolean));
        }
        setFeatureUpdatedAt(updated.updated_at ?? payload.updated_at);
      }

      setFeatureSaveStatus({
        type: 'success',
        message: 'Live AI model chain & daily quotas saved to Supabase.',
      });
      showToast({
        title: 'Model & Quota Config Saved',
        message: `Live Talk ${isEnabled ? 'enabled' : 'disabled'} with ${modelChain.length} model(s).`,
        variant: 'success',
      });
    } catch (err: any) {
      if (!isMountedRef.current) return;
      const errMsg = err?.message || 'Failed to update ai_feature_config for live_talk.';
      setFeatureSaveStatus({ type: 'error', message: errMsg });
      showToast({
        title: 'Update Failed',
        message: errMsg,
        variant: 'error',
      });
    } finally {
      if (isMountedRef.current) {
        setFeatureSaving(false);
      }
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Radio className="w-5 h-5 text-indigo-500" />
            Live AI Proxy & Model Failover Control
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Switch the real-time Gemini Multimodal Live WebSocket proxy backend and manage the live failover model chain & daily quotas.
          </p>
        </div>
      </div>

      {/* SECTION A: Live Proxy Backend Switcher */}
      <section
        aria-labelledby="live-proxy-heading"
        className="space-y-5 bg-slate-50 dark:bg-slate-800/40 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4
              id="live-proxy-heading"
              className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2"
            >
              <Cloud className="w-4 h-4 text-indigo-500" />
              Section A: Live Proxy Backend Switcher
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Stored in <code className="font-mono text-[11px]">app_ui_config.dashboard.liveTalk</code> and synced to all clients in real time.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetProxyDefaults}
            className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 active:scale-95 transition-all self-start sm:self-auto"
          >
            Reset defaults
          </button>
        </div>

        {/* 3 Tactile Radio/Card Options */}
        <div role="radiogroup" aria-label="Live Proxy Backend" className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {BACKEND_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = proxyDraft.activeBackend === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => updateProxyField('activeBackend', opt.id)}
                className={`min-h-[44px] active:scale-95 text-left p-4 rounded-2xl border-2 transition-all flex flex-col justify-between gap-2 ${
                  selected
                    ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30 dark:border-indigo-500 shadow-sm'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div className="flex items-center gap-2">
                    <span
                      className={`p-2 rounded-xl ${
                        selected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {opt.title}
                      </div>
                      <span
                        className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full mt-0.5 ${
                          opt.id === 'cloudflare'
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : opt.id === 'render'
                            ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {opt.badge}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`w-4 h-4 rounded-full border-2 mt-1 flex items-center justify-center ${
                      selected ? 'border-indigo-600 dark:border-indigo-400' : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {selected && <span className="w-2 h-2 rounded-full bg-indigo-600 dark:bg-indigo-400" />}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {opt.description}
                </p>
              </button>
            );
          })}
        </div>

        {/* Editable Endpoint Inputs */}
        <div className="grid grid-cols-1 gap-4">
          <div>
            <label
              htmlFor="cloudflare-proxy-url"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Cloudflare Edge URL (Primary)
            </label>
            <input
              id="cloudflare-proxy-url"
              type="url"
              value={proxyDraft.cloudflareUrl}
              onChange={(e) => updateProxyField('cloudflareUrl', e.target.value)}
              placeholder={CLOUDFLARE_LIVE_PROXY_URL}
              className={`w-full min-h-[44px] px-4 py-2 rounded-xl border bg-white dark:bg-slate-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isCloudflareValid
                  ? 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                  : 'border-rose-400 dark:border-rose-500 text-rose-700 dark:text-rose-300'
              }`}
            />
            {!isCloudflareValid && (
              <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                Enter a valid WebSocket or HTTP URL (e.g. {CLOUDFLARE_LIVE_PROXY_URL}).
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="render-proxy-url"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Render Legacy URL (Backup)
            </label>
            <input
              id="render-proxy-url"
              type="url"
              value={proxyDraft.renderUrl}
              onChange={(e) => updateProxyField('renderUrl', e.target.value)}
              placeholder={RENDER_LIVE_PROXY_URL}
              className={`w-full min-h-[44px] px-4 py-2 rounded-xl border bg-white dark:bg-slate-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isRenderValid
                  ? 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                  : 'border-rose-400 dark:border-rose-500 text-rose-700 dark:text-rose-300'
              }`}
            />
            {!isRenderValid && (
              <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                Enter a valid WebSocket or HTTP URL (e.g. {RENDER_LIVE_PROXY_URL}).
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="custom-proxy-url"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Custom WSS Override URL {proxyDraft.activeBackend === 'custom' ? '(Required when Custom is active)' : '(Optional)'}
            </label>
            <input
              id="custom-proxy-url"
              type="url"
              value={proxyDraft.customUrl}
              onChange={(e) => updateProxyField('customUrl', e.target.value)}
              placeholder="wss://custom-live-proxy.example.com"
              className={`w-full min-h-[44px] px-4 py-2 rounded-xl border bg-white dark:bg-slate-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                isCustomValid
                  ? 'border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100'
                  : 'border-rose-400 dark:border-rose-500 text-rose-700 dark:text-rose-300'
              }`}
            />
            {!isCustomValid && (
              <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                Enter a valid wss:// or ws:// URL (https:// and http:// are auto-normalized).
              </p>
            )}
          </div>
        </div>

        {/* Resolved Preview + Health URL */}
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-500 dark:text-slate-400">
              Resolved Active WebSocket Endpoint
            </span>
            <code className="font-mono text-indigo-600 dark:text-indigo-400 break-all">
              {activeResolvedUrl || 'Invalid / incomplete custom WSS URL'}
            </code>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-500 dark:text-slate-400">
              Derived HTTP /health Probe URL
            </span>
            <code className="font-mono text-slate-700 dark:text-slate-300 break-all">
              {activeHealthUrl || '—'}
            </code>
          </div>
        </div>

        {/* Health Probe Result Banner */}
        {healthResult && (
          <div
            role="status"
            className={`rounded-2xl p-4 border text-xs space-y-2 ${
              healthResult.ok
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                {healthResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                )}
                <span>
                  {healthResult.ok
                    ? `Healthy • ${healthResult.rttMs} ms RTT`
                    : `Health Check Failed${healthResult.status ? ` (HTTP ${healthResult.status})` : ''}`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] opacity-75">Checked {healthResult.checkedAt}</span>
                {!healthResult.ok && (
                  <button
                    type="button"
                    onClick={handleTestHealth}
                    disabled={isTestingHealth}
                    className="min-h-[36px] px-3 py-1 rounded-lg font-bold bg-rose-600 text-white hover:bg-rose-700 active:scale-95 transition-all inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Retry
                  </button>
                )}
              </div>
            </div>

            {healthResult.error && <p className="font-medium">{healthResult.error}</p>}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {healthResult.provider && (
                <span className="px-2.5 py-1 rounded-full bg-white/80 dark:bg-slate-900/70 border border-current/15 font-mono text-[11px]">
                  provider: {healthResult.provider}
                </span>
              )}
              {healthResult.edge && (
                <span className="px-2.5 py-1 rounded-full bg-white/80 dark:bg-slate-900/70 border border-current/15 font-mono text-[11px]">
                  edge: {healthResult.edge}
                </span>
              )}
              {healthResult.rttMs > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-white/80 dark:bg-slate-900/70 border border-current/15 font-mono text-[11px]">
                  rtt: {healthResult.rttMs} ms
                </span>
              )}
              {healthResult.hasSecrets === true && (
                <span className="px-2.5 py-1 rounded-full bg-emerald-600 text-white font-semibold text-[11px]">
                  Secrets configured
                </span>
              )}
            </div>

            {healthResult.hasSecrets === false && (
              <div className="mt-2 p-3 rounded-xl bg-amber-100/90 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div>
                  <span className="font-bold">Missing Worker Secrets (`hasSecrets: false`):</span>{' '}
                  Add <code className="font-mono font-semibold">GEMINI_API_KEY</code> and{' '}
                  <code className="font-mono font-semibold">SUPABASE_SERVICE_ROLE_KEY</code> in the
                  Cloudflare Dashboard under Workers &amp; Pages &rarr; Settings &rarr; Variables and Secrets.
                </div>
              </div>
            )}
          </div>
        )}

        {proxySaveStatus && (
          <div
            role="status"
            className={`px-4 py-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
              proxySaveStatus.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
            }`}
          >
            {proxySaveStatus.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{proxySaveStatus.message}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={handleTestHealth}
            disabled={isTestingHealth || !activeResolvedUrl}
            className="min-h-[44px] px-5 py-2.5 rounded-xl font-bold text-sm bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 active:scale-95 transition-all inline-flex items-center justify-center gap-2"
          >
            {isTestingHealth ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Activity className="w-4 h-4 text-emerald-500" />
            )}
            Test Live Latency (/health)
          </button>

          <button
            type="button"
            onClick={handleSaveProxySettings}
            disabled={isStoreSaving || hasProxyValidationError}
            className="min-h-[44px] px-6 py-2.5 rounded-xl font-bold text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 active:scale-95 transition-all inline-flex items-center justify-center gap-2"
          >
            {isStoreSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Save Proxy Settings
          </button>
        </div>
      </section>

      {/* SECTION B: Gemini Live Model Chain & Quotas */}
      <section
        aria-labelledby="live-model-chain-heading"
        className="space-y-5 bg-slate-50 dark:bg-slate-800/40 p-5 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-800"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4
              id="live-model-chain-heading"
              className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-indigo-500" />
              Section B: Gemini Live Model Chain &amp; Quotas
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Stored in <code className="font-mono text-[11px]">public.ai_feature_config</code> (
              <code className="font-mono text-[11px]">feature_name = &apos;live_talk&apos;</code>).
              {featureUpdatedAt && (
                <span className="ml-2 opacity-75">
                  Last updated: {new Date(featureUpdatedAt).toLocaleString()}
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadFeatureConfig()}
            disabled={featureLoading}
            className="min-h-[44px] px-3 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 active:scale-95 transition-all inline-flex items-center gap-1.5 self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${featureLoading ? 'animate-spin' : ''}`} />
            Reload
          </button>
        </div>

        {featureLoading ? (
          <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading Live AI model config">
            <div className="h-14 rounded-xl bg-slate-200 dark:bg-slate-800" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="h-16 rounded-xl bg-slate-200 dark:bg-slate-800" />
              <div className="h-16 rounded-xl bg-slate-200 dark:bg-slate-800" />
            </div>
            <div className="h-32 rounded-xl bg-slate-200 dark:bg-slate-800" />
          </div>
        ) : featureLoadError ? (
          <div
            role="alert"
            className="rounded-2xl p-5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <h5 className="text-sm font-bold">Failed to load Live Talk configuration</h5>
                <p className="text-xs mt-1">{featureLoadError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadFeatureConfig()}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 text-white hover:bg-rose-700 active:scale-95 transition-all inline-flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Retry Loading Config
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Master Enable Switch */}
            <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Enable Live AI Talk (`live_talk`)
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Master switch controlling voice &amp; video Live AI sessions across all MindFlow clients.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isEnabled}
                aria-label="Enable Live AI Talk"
                onClick={() => {
                  setFeatureSaveStatus(null);
                  setIsEnabled((prev) => !prev);
                }}
                className={`min-h-[44px] min-w-[68px] px-2 rounded-full flex items-center transition-colors active:scale-95 ${
                  isEnabled
                    ? 'bg-indigo-600 justify-end'
                    : 'bg-slate-300 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="w-7 h-7 rounded-full bg-white shadow-sm block" />
              </button>
            </div>

            {/* Daily Limits */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="free-daily-limit"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Free Tier Daily Limit (minutes / day, 0–1440)
                </label>
                <input
                  id="free-daily-limit"
                  type="number"
                  min={0}
                  max={MAX_DAILY_LIMIT_MINUTES}
                  value={freeDailyLimit}
                  onChange={(e) => {
                    setFeatureSaveStatus(null);
                    const parsed = Number(e.target.value);
                    setFreeDailyLimit(clampDailyLimit(Number.isNaN(parsed) ? 0 : parsed));
                  }}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="premium-daily-limit"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Premium Tier Daily Limit (minutes / day, 0–1440)
                </label>
                <input
                  id="premium-daily-limit"
                  type="number"
                  min={0}
                  max={MAX_DAILY_LIMIT_MINUTES}
                  value={premiumDailyLimit}
                  onChange={(e) => {
                    setFeatureSaveStatus(null);
                    const parsed = Number(e.target.value);
                    setPremiumDailyLimit(clampDailyLimit(Number.isNaN(parsed) ? 0 : parsed));
                  }}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* Ordered Failover Model Chain */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Ordered Failover Model Chain ({modelChain.length})
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Tried top-to-bottom on rate limit or 503
                </span>
              </div>

              {modelChain.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-amber-300 dark:border-amber-700 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
                  No models configured. Add at least one model from the presets or custom input below.
                </div>
              ) : (
                <ul className="space-y-2">
                  {modelChain.map((modelId, index) => (
                    <li
                      key={modelId}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0 ${
                            index === 0
                              ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          #{index + 1} {index === 0 ? 'Primary' : 'Failover'}
                        </span>
                        <code className="font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100 truncate">
                          {modelId}
                        </code>
                      </div>

                      <div className="flex items-center gap-1.5 self-end sm:self-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => handleMoveModel(index, -1)}
                          disabled={index === 0}
                          aria-label={`Move ${modelId} up`}
                          title="Move Up"
                          className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none active:scale-95 transition-all inline-flex items-center justify-center"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveModel(index, 1)}
                          disabled={index === modelChain.length - 1}
                          aria-label={`Move ${modelId} down`}
                          title="Move Down"
                          className="min-h-[44px] min-w-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:pointer-events-none active:scale-95 transition-all inline-flex items-center justify-center"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveModel(index)}
                          disabled={modelChain.length <= 1}
                          aria-label={`Remove ${modelId}`}
                          title={
                            modelChain.length <= 1
                              ? 'At least 1 model must remain'
                              : 'Remove model'
                          }
                          className="min-h-[44px] min-w-[44px] rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/60 disabled:opacity-40 disabled:pointer-events-none active:scale-95 transition-all inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Quick-Add Preset Chips */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Quick-Add Presets
              </div>
              <div className="flex flex-wrap gap-2">
                {MODEL_PRESETS.map((preset) => {
                  const alreadyAdded = modelChain.includes(preset.id);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleAddModel(preset.id)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-left transition-all active:scale-95 inline-flex items-center gap-2 ${
                        alreadyAdded
                          ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                          : 'border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-indigo-400 dark:hover:border-indigo-500'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      <span>
                        <span className="block font-mono text-xs font-bold">{preset.label}</span>
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                          {alreadyAdded ? 'Already in chain' : preset.hint}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Model Input */}
            <div className="space-y-1.5">
              <label
                htmlFor="custom-live-model-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Add Custom Model ID
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="custom-live-model-input"
                  type="text"
                  value={customModelInput}
                  onChange={(e) => {
                    setCustomModelInput(e.target.value);
                    if (modelInputError) setModelInputError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddModel(customModelInput);
                    }
                  }}
                  placeholder="e.g. gemini-2.5-flash-native-audio-preview-12-2025"
                  className="flex-1 min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  onClick={() => handleAddModel(customModelInput)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl font-bold text-sm bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 active:scale-95 transition-all inline-flex items-center justify-center gap-2 shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  Add
                </button>
              </div>
              {modelInputError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{modelInputError}</p>
              )}
            </div>

            {featureSaveStatus && (
              <div
                role="status"
                className={`px-4 py-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                  featureSaveStatus.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                }`}
              >
                {featureSaveStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>{featureSaveStatus.message}</span>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={handleSaveFeatureConfig}
                disabled={featureSaving || modelChain.length === 0}
                className="min-h-[44px] px-6 py-2.5 rounded-xl font-bold text-sm bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 active:scale-95 transition-all inline-flex items-center justify-center gap-2"
              >
                {featureSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                Save Model &amp; Quota Config
              </button>
            </div>
          </div>
        )}
      </section>

      {/* SECTION C: All AI Feature Quotas & Global Reset */}
      <AiFeatureQuotasManager />
    </div>
  );
};
