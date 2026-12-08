/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  CLOUDFLARE_LIVE_PROXY_URL,
  RENDER_LIVE_PROXY_URL,
} from '@/config/environment';
import {
  DEFAULT_LIVE_TALK_CONFIG,
  mergeLiveTalkConfig,
  normalizeLiveProxyWsUrl,
  resolveLiveProxyHealthUrl,
  resolveLiveProxyUrl,
  useAppConfigStore,
} from '@/stores/useAppConfigStore';
import { downsampleTo16kHz } from '@/features/ai/live/useLiveSession';
import { LiveConnection } from '@/features/ai/live/LiveConnection';
import {
  DEFAULT_LIVE_MODEL_CHAIN,
  buildGeminiSetupPayload,
  calculateSessionMetrics,
  createLiveProxyHandler,
  decodeMessageText,
  decodeMessageTextAsync,
  isInternalControlMessage,
  parseModelChain,
  sanitizeVoiceName,
} from '../../../../cloudflare-live-proxy/src/workerCore.js';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { access_token: 'mock-jwt-token' } },
        error: null,
      })),
    },
    from: vi.fn(() => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: null, error: null }),
        }),
      }),
    })),
  },
}));

describe('Live Talk Config & Proxy Resolution (v1.0.386.6)', () => {
  it('resolves Cloudflare, Render, and Custom proxy URLs deterministically', () => {
    expect(DEFAULT_LIVE_TALK_CONFIG.activeBackend).toBe('cloudflare');
    expect(resolveLiveProxyUrl(DEFAULT_LIVE_TALK_CONFIG)).toBe(CLOUDFLARE_LIVE_PROXY_URL);

    expect(
      resolveLiveProxyUrl({
        activeBackend: 'render',
        cloudflareUrl: CLOUDFLARE_LIVE_PROXY_URL,
        renderUrl: RENDER_LIVE_PROXY_URL,
        customUrl: '',
      })
    ).toBe(RENDER_LIVE_PROXY_URL);

    expect(
      resolveLiveProxyUrl({
        activeBackend: 'custom',
        customUrl: 'https://edge.mindflow.example.com/health/',
      })
    ).toBe('wss://edge.mindflow.example.com');

    expect(resolveLiveProxyHealthUrl('wss://mindflow-live-proxy.dhiraja129.workers.dev')).toBe(
      'https://mindflow-live-proxy.dhiraja129.workers.dev/health'
    );
    expect(normalizeLiveProxyWsUrl('   ')).toBeNull();
    expect(mergeLiveTalkConfig(undefined)).toEqual(DEFAULT_LIVE_TALK_CONFIG);
  });
});

describe('16kHz Capture Downsample Guard', () => {
  it('passes through 16kHz buffers untouched and downsamples 48kHz & 44.1kHz to 16kHz', () => {
    const src16 = new Float32Array([0.1, -0.2, 0.3, -0.4]);
    expect(downsampleTo16kHz(src16, 16000)).toBe(src16);

    const src48 = new Float32Array(480);
    src48.fill(0.5);
    const down48 = downsampleTo16kHz(src48, 48000);
    expect(down48.length).toBe(160);
    expect(down48[0]).toBeCloseTo(0.5, 4);

    const src44 = new Float32Array(441);
    src44.fill(-0.25);
    const down44 = downsampleTo16kHz(src44, 44100);
    expect(down44.length).toBe(160);
    expect(down44[0]).toBeCloseTo(-0.25, 4);
  });
});

describe('Cloudflare Worker Core Helpers & HTTP Health', () => {
  it('parses model_chain, sanitizes voice names, builds Gemini setup, and filters internal frames', () => {
    expect(parseModelChain('models/gemini-4-live, gemini-3.8-live, gemini-4-live')).toEqual([
      'gemini-4-live',
      'gemini-3.8-live',
    ]);
    expect(parseModelChain('')).toEqual(DEFAULT_LIVE_MODEL_CHAIN);

    expect(sanitizeVoiceName('Kore')).toBe('Kore');
    expect(sanitizeVoiceName('UnknownVoice')).toBe('Aoede');

    const payload = buildGeminiSetupPayload('gemini-4-live', {
      voiceName: 'Puck',
      systemInstruction: 'Teach SSC CGL Maths concisely',
      resumptionHandle: 'resume_abc123',
    });

    expect(payload.setup.model).toBe('models/gemini-4-live');
    expect(payload.setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe(
      'Puck'
    );
    expect(payload.setup.systemInstruction.parts[0].text).toBe('Teach SSC CGL Maths concisely');
    expect(payload.setup.sessionResumption).toEqual({ handle: 'resume_abc123' });
    expect(payload.setup.inputAudioTranscription).toEqual({});
    expect(payload.setup.outputAudioTranscription).toEqual({});

    expect(isInternalControlMessage({ type: 'ping' })).toBe(true);
    expect(isInternalControlMessage({ type: 'pong' })).toBe(true);
    expect(isInternalControlMessage({ type: 'auth', token: 'abc' })).toBe(true);
    expect(isInternalControlMessage({ realtimeInput: { audio: { data: 'AA==' } } })).toBe(false);

    const metrics = calculateSessionMetrics({
      sessionStartMs: 1000,
      endedMs: 62000,
      connectStartMs: 1000,
      setupCompleteMs: 1350,
      audioInputBytes: 25600,
      audioOutputBytes: 38400,
    });
    expect(metrics.latencyMs).toBe(350);
    expect(metrics.minutesUsed).toBe(2);
    expect(metrics.inputTokens).toBe(20);
    expect(metrics.outputTokens).toBe(20);
  });

  it('serves CORS-enabled /health JSON and 204 OPTIONS preflight', async () => {
    const handler = createLiveProxyHandler();

    const optRes = await handler.fetch(
      new Request('https://mindflow-live-proxy.dhiraja129.workers.dev/health', { method: 'OPTIONS' }),
      {},
      {}
    );
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get('Access-Control-Allow-Origin')).toBe('*');

    const healthRes = await handler.fetch(
      new Request('https://mindflow-live-proxy.dhiraja129.workers.dev/health', { method: 'GET' }),
      {
        GEMINI_API_KEY: 'test-gemini',
        SUPABASE_SERVICE_ROLE_KEY: 'test-sb',
        DEFAULT_MODEL_CHAIN: 'gemini-4-live,gemini-2.5-flash-native-audio-preview-12-2025',
      },
      {}
    );
    expect(healthRes.status).toBe(200);
    const json = await healthRes.json();
    expect(json.provider).toBe('cloudflare-worker');
    expect(json.hasSecrets).toBe(true);
    expect(json.defaultModels).toEqual([
      'gemini-4-live',
      'gemini-2.5-flash-native-audio-preview-12-2025',
    ]);
  });

  it('decodes Blob, ArrayBuffer, and string Gemini WebSocket frames cleanly', async () => {
    const setupFrame = JSON.stringify({ setupComplete: {} });
    const bytes = new TextEncoder().encode(setupFrame);
    expect(decodeMessageText(bytes.buffer)).toBe(setupFrame);
    await expect(decodeMessageTextAsync(bytes.buffer)).resolves.toBe(setupFrame);
    await expect(decodeMessageTextAsync(new Blob([setupFrame], { type: 'application/json' }))).resolves.toBe(
      setupFrame
    );
  });
});

describe('LiveConnection Protocol & Heartbeat Safety', () => {
  const originalWebSocket = globalThis.WebSocket;
  let sockets: MockWebSocket[] = [];

  class MockWebSocket {
    static OPEN = 1;
    static CONNECTING = 0;
    static CLOSED = 3;
    readyState = MockWebSocket.CONNECTING;
    sent: string[] = [];
    url: string;
    onopen: (() => void) | null = null;
    onmessage: ((ev: { data: string }) => void) | null = null;
    onerror: ((ev: unknown) => void) | null = null;
    onclose: ((ev: { code: number; reason: string }) => void) | null = null;

    constructor(url: string) {
      this.url = url;
      sockets.push(this);
    }

    send(data: string) {
      this.sent.push(data);
    }

    close(code = 1000, reason = '') {
      this.readyState = MockWebSocket.CLOSED;
      this.onclose?.({ code, reason });
    }

    triggerOpen() {
      this.readyState = MockWebSocket.OPEN;
      this.onopen?.();
    }

    triggerMessage(payload: unknown) {
      this.onmessage?.({ data: JSON.stringify(payload) });
    }
  }

  beforeEach(() => {
    sockets = [];
    (globalThis as unknown as { WebSocket: typeof WebSocket }).WebSocket =
      MockWebSocket as unknown as typeof WebSocket;
    useAppConfigStore.setState({
      isInitialized: true,
      config: {
        ...useAppConfigStore.getState().config,
        dashboard: {
          liveTalk: DEFAULT_LIVE_TALK_CONFIG,
        },
      },
    });
  });

  afterEach(() => {
    globalThis.WebSocket = originalWebSocket;
  });

  it('connects to active Cloudflare URL, sends auth+setup, swallows pong, and surfaces gemini_closed clearly', async () => {
    const onMessage = vi.fn();
    const onStatusChange = vi.fn();
    const onError = vi.fn();
    const onConnectedMeta = vi.fn();

    const conn = new LiveConnection({
      setup: { voiceName: 'Kore', systemInstruction: 'Teach Polity' },
      onMessage,
      onStatusChange,
      onError,
      onConnectedMeta,
    });

    await conn.connect();
    expect(sockets).toHaveLength(1);
    const sock = sockets[0];
    expect(sock.url).toBe(CLOUDFLARE_LIVE_PROXY_URL);

    sock.triggerOpen();
    expect(sock.sent).toHaveLength(1);
    expect(JSON.parse(sock.sent[0])).toEqual({
      type: 'auth',
      token: 'mock-jwt-token',
      setup: { voiceName: 'Kore', systemInstruction: 'Teach Polity' },
    });

    sock.triggerMessage({
      type: 'system',
      status: 'connected',
      model: 'gemini-4-live',
      backend: 'cloudflare',
      latencyMs: 210,
    });
    expect(conn.status).toBe('connected');
    expect(onConnectedMeta).toHaveBeenCalledWith({
      model: 'gemini-4-live',
      backend: 'cloudflare',
      latencyMs: 210,
    });

    sock.triggerMessage({ type: 'pong', ts: 12345 });
    expect(onMessage).not.toHaveBeenCalled();

    sock.triggerMessage({
      type: 'system',
      status: 'closed',
      reason: 'gemini_closed',
      detail: 'Upstream closed (1000)',
    });
    expect(onError).toHaveBeenCalledWith('gemini_closed: Upstream closed (1000)');
    expect(conn.status).toBe('disconnected');
  });
});
