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
  sanitizeVoiceSpeed,
  timeScaleFloat32PCM,
  VOICE_SPEED_OPTIONS,
} from '@/features/ai/talk/audio-helpers';
import {
  DEFAULT_LIVE_MODEL_CHAIN,
  DEFAULT_CONTEXT_COMPRESSION,
  END_CALL_TOOL_DECLARATION,
  PROACTIVE_ROLLOVER_MS,
  SEARCH_TOOL_DECLARATION,
  WORKER_VERSION,
  buildGeminiSetupPayload,
  calculateSessionMetrics,
  computeEffectiveMaxDurationMs,
  computeLiveSessionBilling,
  createLiveProxyHandler,
  decodeMessageText,
  decodeMessageTextAsync,
  fetchLiveNewsAndFacts,
  formatCachedHeadlinesBlock,
  isInternalControlMessage,
  parseModelChain,
  parseRssTitles,
  sanitizeThinkingMode,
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

describe('Live Talk Config & Proxy Resolution (v1.0.386.9.7.2)', () => {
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

describe('16kHz Capture Downsample & WSOLA Voice Speed Guards', () => {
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

  it('keeps zero-copy passthrough at 1.0x and pitch-preserved time scales at 0.85x / 1.25x', () => {
    expect(VOICE_SPEED_OPTIONS.map((o) => o.value)).toEqual([0.85, 1.0, 1.15, 1.25]);
    expect(sanitizeVoiceSpeed(1.25)).toBe(1.25);
    expect(sanitizeVoiceSpeed(99)).toBe(1.0);

    const signal = new Float32Array(4800);
    for (let i = 0; i < signal.length; i++) {
      signal[i] = 0.5 * Math.sin((2 * Math.PI * 220 * i) / 24000);
    }

    // Zero-copy passthrough at 1.0x
    expect(timeScaleFloat32PCM(signal, 1.0, 24000)).toBe(signal);

    // Faster playback produces shorter buffer with clamped values
    const faster = timeScaleFloat32PCM(signal, 1.25, 24000);
    expect(faster).not.toBe(signal);
    expect(faster.length).toBeLessThan(signal.length);
    expect(Math.max(...Array.from(faster))).toBeLessThanOrEqual(1.0);

    // Slower playback produces longer buffer
    const slower = timeScaleFloat32PCM(signal, 0.85, 24000);
    expect(slower.length).toBeGreaterThan(signal.length);
  });
});

describe('Cloudflare Worker Core: Hybrid gemini-4-live + Free Edge Search Bridge', () => {
  it('keeps gemini-4-live #1, isolates thinkingLevel vs functionDeclarations, and configures fallbacks', () => {
    expect(DEFAULT_LIVE_MODEL_CHAIN[0]).toBe('gemini-4-live');
    expect(DEFAULT_LIVE_MODEL_CHAIN[1]).toBe('gemini-3.8-live');
    expect(DEFAULT_LIVE_MODEL_CHAIN[2]).toBe('gemini-2.5-flash-native-audio-preview-12-2025');

    expect(parseModelChain('models/gemini-4-live, gemini-3.8-live, gemini-4-live')).toEqual([
      'gemini-4-live',
      'gemini-3.8-live',
    ]);
    expect(parseModelChain('')).toEqual(DEFAULT_LIVE_MODEL_CHAIN);

    expect(sanitizeVoiceName('Kore')).toBe('Kore');
    expect(sanitizeVoiceName('UnknownVoice')).toBe('Aoede');
    expect(sanitizeThinkingMode('HIGH')).toBe('high');
    expect(sanitizeThinkingMode('invalid')).toBe('off');

    // gemini-4-live in Standard ('off') mode: NON_BLOCKING search tool, NO thinkingConfig
    const g4Off = buildGeminiSetupPayload('gemini-4-live', {
      voiceName: 'Aoede',
      systemInstruction: 'Teach SSC CGL',
      thinkingMode: 'off',
      enableSearch: true,
    });
    expect(g4Off.setup.model).toBe('models/gemini-4-live');
    expect(g4Off.setup.generationConfig.thinkingConfig).toBeUndefined();
    expect(g4Off.setup.tools).toEqual([{ functionDeclarations: [SEARCH_TOOL_DECLARATION] }]);
    expect(SEARCH_TOOL_DECLARATION.behavior).toBe('NON_BLOCKING');

    // gemini-4-live in High Thinking mode: thinkingLevel HIGH, NO tools, pre-injected headlines!
    const headlinesBlock = formatCachedHeadlinesBlock([
      { source: 'The Hindu', title: 'Supreme Court reaches full sanctioned strength today' },
    ]);
    const g4High = buildGeminiSetupPayload(
      'gemini-4-live',
      {
        voiceName: 'Kore',
        systemInstruction: 'Teach BPSC Polity',
        thinkingMode: 'high',
        enableSearch: true,
      },
      { cachedHeadlinesText: headlinesBlock }
    );
    expect(g4High.setup.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'HIGH' });
    expect(g4High.setup.tools).toBeUndefined();
    expect(g4High.setup.systemInstruction.parts[0].text).toContain('todays_india_headlines');
    expect(g4High.setup.systemInstruction.parts[0].text).toContain('Supreme Court');

    // gemini-2.5-flash-native-audio fallback supports BOTH thinkingBudget and googleSearch
    const g25 = buildGeminiSetupPayload('gemini-2.5-flash-native-audio-preview-12-2025', {
      voiceName: 'Aoede',
      systemInstruction: 'Fallback mentor',
      thinkingMode: 'low',
      enableSearch: true,
    });
    expect(g25.setup.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 512 });
    expect(g25.setup.tools).toEqual([{ googleSearch: {} }]);

    expect(isInternalControlMessage({ type: 'ping' })).toBe(true);
    expect(isInternalControlMessage({ type: 'pong' })).toBe(true);
    expect(isInternalControlMessage({ type: 'auth', token: 'abc' })).toBe(true);
    expect(isInternalControlMessage({ type: 'close_intent', reason: 'voice_ended' })).toBe(true);
    expect(isInternalControlMessage({ realtimeInput: { audio: { data: 'AA==' } } })).toBe(false);

    // contextWindowCompression enabled by default with proto int64 strings & opt-in end_live_call tool
    expect(PROACTIVE_ROLLOVER_MS).toBe(18 * 60 * 1000);
    expect(g4Off.setup.contextWindowCompression).toEqual(DEFAULT_CONTEXT_COMPRESSION);
    const g4WithEndCall = buildGeminiSetupPayload('gemini-4-live', {
      voiceName: 'Aoede',
      systemInstruction: 'Teach SSC CGL',
      thinkingMode: 'off',
      enableSearch: false,
      enableEndCallTool: true,
    });
    expect(g4WithEndCall.setup.tools).toEqual([{ functionDeclarations: [END_CALL_TOOL_DECLARATION] }]);
    const g4NoCompression = buildGeminiSetupPayload(
      'gemini-4-live',
      { voiceName: 'Aoede', thinkingMode: 'off', enableSearch: false },
      { disableCompression: true }
    );
    expect(g4NoCompression.setup.contextWindowCompression).toBeUndefined();
    // DEC-0088 preserved: Thinking Mode never mixes functionDeclarations even if enableEndCallTool=true
    const g4HighWithEnd = buildGeminiSetupPayload('gemini-4-live', {
      voiceName: 'Aoede',
      thinkingMode: 'high',
      enableEndCallTool: true,
    });
    expect(g4HighWithEnd.setup.tools).toBeUndefined();

    const metrics = calculateSessionMetrics({
      sessionStartMs: 1000,
      endedMs: 62000,
      connectStartMs: 1000,
      setupCompleteMs: 1350,
      audioInputBytes: 25600,
      audioOutputBytes: 38400,
    });
    expect(metrics.latencyMs).toBe(350);
    expect(metrics.secondsUsed).toBe(61);
    expect(metrics.minutesUsed).toBe(2);
    expect(metrics.inputTokens).toBe(20);
    expect(metrics.outputTokens).toBe(20);

    // Exact cumulative-seconds billing, <5s grace, zero-audio upstream waiver & quota cap
    expect(computeLiveSessionBilling({ durationMs: 4999, audioOutputBytes: 1000, disconnectReason: 'client_closed' })).toMatchObject({
      secondsUsed: 0,
      waived: true,
      waiveReason: 'under_5s_grace',
    });
    expect(computeLiveSessionBilling({ durationMs: 22200, audioOutputBytes: 0, disconnectReason: 'gemini_closed' })).toMatchObject({
      secondsUsed: 0,
      waived: true,
      waiveReason: 'upstream_zero_audio',
    });
    expect(computeLiveSessionBilling({ durationMs: 138300, audioOutputBytes: 5000, disconnectReason: 'client_closed' })).toMatchObject({
      secondsUsed: 138,
      minutesUsed: 3,
      waived: false,
    });
    expect(computeEffectiveMaxDurationMs(173)).toBe(173_000);
    expect(computeEffectiveMaxDurationMs(3600)).toBe(20 * 60 * 1000);
  });

  it('parses RSS feeds and aggregates live headlines + Wikipedia via zero-cost mock fetch', async () => {
    const sampleRss = `
      <rss><channel>
        <item><title><![CDATA[ISRO schedules Gaganyaan uncrewed orbital test mission]]></title></item>
        <item><title>RBI keeps repo rate unchanged at MPC meeting</title></item>
      </channel></rss>
    `;
    expect(parseRssTitles(sampleRss, 2)).toEqual([
      'ISRO schedules Gaganyaan uncrewed orbital test mission',
      'RBI keeps repo rate unchanged at MPC meeting',
    ]);

    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('wikipedia.org')) {
        return new Response(
          JSON.stringify({
            query: {
              search: [
                { title: 'Gaganyaan', snippet: 'Indian <b>crewed</b> orbital spacecraft programme.' },
              ],
            },
          }),
          { status: 200 }
        );
      }
      return new Response(sampleRss, { status: 200 });
    });

    const summary = await fetchLiveNewsAndFacts('ISRO Gaganyaan', mockFetch);
    expect(summary).toContain('ISRO schedules Gaganyaan');
    expect(summary).toContain('Gaganyaan: Indian crewed orbital spacecraft programme.');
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
        DEFAULT_MODEL_CHAIN: 'gemini-4-live,gemini-3.8-live,gemini-2.5-flash-native-audio-preview-12-2025',
      },
      {}
    );
    expect(healthRes.status).toBe(200);
    const json = await healthRes.json();
    expect(json.provider).toBe('cloudflare-worker');
    expect(json.version).toBe('1.0.393.23');
    expect(WORKER_VERSION).toBe('1.0.393.23');
    expect(json.hasSecrets).toBe(true);
    expect(json.defaultModels).toEqual([
      'gemini-4-live',
      'gemini-3.8-live',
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

describe('LiveConnection Protocol, tool_status & Heartbeat Safety', () => {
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

  it('forwards tool_status events, sends thinkingMode + enableSearch, swallows pong, and surfaces gemini_closed', async () => {
    const onMessage = vi.fn();
    const onStatusChange = vi.fn();
    const onError = vi.fn();
    const onConnectedMeta = vi.fn();
    const onToolStatus = vi.fn();

    const conn = new LiveConnection({
      setup: {
        voiceName: 'Kore',
        systemInstruction: 'Teach Polity',
        thinkingMode: 'off',
        enableSearch: true,
        reconnectCount: 0,
      },
      onMessage,
      onStatusChange,
      onError,
      onConnectedMeta,
      onToolStatus,
    });

    await conn.connect();
    expect(sockets).toHaveLength(1);
    const sock = sockets[0];
    expect(sock.url).toBe(CLOUDFLARE_LIVE_PROXY_URL);

    sock.triggerOpen();
    expect(JSON.parse(sock.sent[0])).toEqual({
      type: 'auth',
      token: 'mock-jwt-token',
      setup: {
        voiceName: 'Kore',
        systemInstruction: 'Teach Polity',
        thinkingMode: 'off',
        enableSearch: true,
        reconnectCount: 0,
      },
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

    sock.triggerMessage({
      type: 'tool_status',
      name: 'search_latest_news_and_facts',
      status: 'searching',
      query: 'India news today',
    });
    expect(onToolStatus).toHaveBeenCalledWith({
      name: 'search_latest_news_and_facts',
      status: 'searching',
      query: 'India news today',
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

  it('fixes dead-retry bug: mid-session 1006 drop transitions to reconnecting and opens a 2nd socket with resumptionHandle', async () => {
    vi.useFakeTimers();
    try {
      const onStatusChange = vi.fn();
      const onError = vi.fn();
      const conn = new LiveConnection({
        autoResumeOnUpstreamClose: true,
        setup: { voiceName: 'Aoede', resumptionHandle: 'handle-abc', enableEndCallTool: true },
        onMessage: vi.fn(),
        onStatusChange,
        onError,
      });

      await conn.connect();
      expect(sockets).toHaveLength(1);
      sockets[0].triggerOpen();
      sockets[0].triggerMessage({ type: 'system', status: 'connected', model: 'gemini-4-live', latencyMs: 100 });
      expect(conn.status).toBe('connected');

      // Simulate abrupt mid-session network drop (code 1006)
      sockets[0].close(1006, '');
      expect(conn.status).toBe('reconnecting');
      expect(onError).not.toHaveBeenCalled();

      // Advance past first retry backoff (800ms)
      await vi.advanceTimersByTimeAsync(900);
      expect(sockets).toHaveLength(2);
      sockets[1].triggerOpen();
      const authFrame = JSON.parse(sockets[1].sent[0]);
      expect(authFrame.type).toBe('auth');
      expect(authFrame.setup.resumptionHandle).toBe('handle-abc');
      expect(authFrame.setup.reconnectCount).toBe(1);

      sockets[1].triggerMessage({
        type: 'system',
        status: 'connected',
        model: 'gemini-4-live',
        resumed: true,
        latencyMs: 90,
      });
      expect(conn.status).toBe('connected');
      expect(onStatusChange).toHaveBeenCalledWith('reconnecting', 'network_drop');
    } finally {
      vi.useRealTimers();
    }
  });

  it('triggers rollover notice on rollover_soon / goAway and auto-resumes gemini_closed when enabled', async () => {
    vi.useFakeTimers();
    try {
      const onRolloverNotice = vi.fn();
      const onError = vi.fn();
      const conn = new LiveConnection({
        autoResumeOnUpstreamClose: true,
        heartbeatIntervalMs: 100,
        pongTimeoutMs: 250,
        setup: { voiceName: 'Aoede' },
        onMessage: vi.fn(),
        onStatusChange: vi.fn(),
        onError,
        onRolloverNotice,
      });

      await conn.connect();
      sockets[0].triggerOpen();
      sockets[0].triggerMessage({ type: 'system', status: 'connected', model: 'gemini-4-live', latencyMs: 80 });

      sockets[0].triggerMessage({ type: 'system', status: 'rollover_soon', seconds_remaining: 120, reason: 'hop_rollover' });
      expect(onRolloverNotice).toHaveBeenCalledWith({
        source: 'worker_rollover',
        secondsRemaining: 120,
        reason: 'hop_rollover',
      });

      sockets[0].triggerMessage({ goAway: { timeLeft: '45s' } });
      expect(onRolloverNotice).toHaveBeenCalledWith({
        source: 'gemini_go_away',
        secondsRemaining: 45,
        reason: 'go_away_rollover',
      });

      // Recoverable gemini_closed should auto-resume instead of failing fatally
      sockets[0].triggerMessage({ type: 'system', status: 'closed', reason: 'gemini_closed', detail: '1011' });
      expect(conn.status).toBe('reconnecting');
      expect(onError).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(900);
      expect(sockets).toHaveLength(2);
      sockets[1].triggerOpen();
      sockets[1].triggerMessage({ type: 'system', status: 'connected', model: 'gemini-4-live', latencyMs: 90 });
      expect(conn.status).toBe('connected');

      // Heartbeat pong watchdog should detect half-open socket and reconnect
      await vi.advanceTimersByTimeAsync(350);
      expect(conn.status).toBe('reconnecting');
    } finally {
      vi.useRealTimers();
    }
  });
});
