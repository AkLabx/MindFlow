/**
 * MindFlow Live Talk Stateless Cloudflare Worker Core (v1.0.386.6)
 *
 * Bridges MindFlow Web / Android clients <-> Google Gemini BidiGenerateContent
 * over WebSockets with <50ms edge cold start, Supabase JWT + quota enforcement,
 * dynamic `ai_feature_config.live_talk.model_chain` failover, strict control
 * frame filtering (`ping`/`pong`/`auth` never reach Gemini), and post-close
 * usage + `latency_ms` flushing via `waitUntil`.
 */

export const WORKER_VERSION = '1.0.386.6';

export const DEFAULT_LIVE_MODEL_CHAIN = [
  'gemini-4-live',
  'gemini-2.5-flash-native-audio-preview-12-2025',
  'gemini-3.8-live',
];

export const ALLOWED_VOICES = new Set(['Aoede', 'Puck', 'Charon', 'Kore', 'Fenrir']);

export const DEFAULT_SYSTEM_INSTRUCTION =
  'You are MindFlow AI, a helpful bilingual voice mentor for competitive exam preparation. Keep answers concise, warm, clear, and conversational.';

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const MAX_SYSTEM_INSTRUCTION_CHARS = 4000;
const AUTH_TIMEOUT_MS = 10000;
const SETUP_TIMEOUT_MS = 5000;
const MAX_SESSION_DURATION_MS = 20 * 60 * 1000;

const sharedDecoder = new TextDecoder();

function isArrayBufferLike(data) {
  return (
    data instanceof ArrayBuffer ||
    Object.prototype.toString.call(data) === '[object ArrayBuffer]'
  );
}

/**
 * Decodes string or synchronous binary WebSocket frames into UTF-8 text.
 */
export function decodeMessageText(data) {
  if (typeof data === 'string') return data;
  if (isArrayBufferLike(data)) return sharedDecoder.decode(new Uint8Array(data));
  if (ArrayBuffer.isView(data)) {
    return sharedDecoder.decode(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  }
  return String(data ?? '');
}

/**
 * Decodes string, ArrayBuffer, ArrayBufferView, or Blob WebSocket frames into UTF-8 text.
 */
export async function decodeMessageTextAsync(data) {
  if (
    typeof data === 'string' ||
    isArrayBufferLike(data) ||
    ArrayBuffer.isView(data)
  ) {
    return decodeMessageText(data);
  }
  if (data && typeof data.text === 'function') {
    return await data.text();
  }
  if (data && typeof data.arrayBuffer === 'function') {
    return sharedDecoder.decode(new Uint8Array(await data.arrayBuffer()));
  }
  if (
    typeof FileReader === 'function' &&
    data &&
    Object.prototype.toString.call(data) === '[object Blob]'
  ) {
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error || new Error('Blob read error'));
      reader.readAsText(data);
    });
  }
  return decodeMessageText(data);
}

/**
 * Parses `model_chain` from JSON array, CSV string, or array fallback.
 */
export function parseModelChain(raw) {
  let list = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    } else if (trimmed.length > 0) {
      list = trimmed.split(',');
    }
  }

  const normalized = [];
  const seen = new Set();
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const clean = item.replace(/^models\//, '').trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    normalized.push(clean);
  }

  return normalized.length > 0 ? normalized : [...DEFAULT_LIVE_MODEL_CHAIN];
}

/**
 * Restricts requested voiceName to supported Gemini prebuilt voices.
 */
export function sanitizeVoiceName(voice) {
  if (typeof voice !== 'string') return 'Aoede';
  const trimmed = voice.trim();
  return ALLOWED_VOICES.has(trimmed) ? trimmed : 'Aoede';
}

/**
 * Builds a Gemini BidiGenerateContent `setup` payload compliant with
 * gemini-4-live, gemini-2.5-flash-native-audio-preview-12-2025, and gemini-3.8-live.
 */
export function buildGeminiSetupPayload(model, setup = {}) {
  const cleanModel = String(model || DEFAULT_LIVE_MODEL_CHAIN[0]).replace(/^models\//, '').trim();
  const voiceName = sanitizeVoiceName(setup?.voiceName);
  const rawInstruction =
    typeof setup?.systemInstruction === 'string' ? setup.systemInstruction.trim() : '';
  const systemText = rawInstruction
    ? rawInstruction.slice(0, MAX_SYSTEM_INSTRUCTION_CHARS)
    : DEFAULT_SYSTEM_INSTRUCTION;
  const resumptionHandle =
    typeof setup?.resumptionHandle === 'string' ? setup.resumptionHandle.trim() : '';

  return {
    setup: {
      model: `models/${cleanModel}`,
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
      systemInstruction: {
        parts: [{ text: systemText }],
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      sessionResumption: resumptionHandle ? { handle: resumptionHandle } : {},
    },
  };
}

/**
 * Returns true if the message is an internal MindFlow control frame
 * that must never be forwarded to Gemini BidiGenerateContent.
 */
export function isInternalControlMessage(msg) {
  if (!msg || typeof msg !== 'object') return false;
  return msg.type === 'ping' || msg.type === 'pong' || msg.type === 'auth';
}

/**
 * Computes usage billing and ai_request_logs metrics, always ensuring non-negative `latencyMs`.
 */
export function calculateSessionMetrics({
  sessionStartMs,
  endedMs,
  connectStartMs,
  setupCompleteMs,
  audioInputBytes = 0,
  audioOutputBytes = 0,
}) {
  const durationMs = Math.max(0, Math.round((endedMs || Date.now()) - (sessionStartMs || Date.now())));
  const latencyBase =
    typeof setupCompleteMs === 'number' && typeof connectStartMs === 'number'
      ? setupCompleteMs - connectStartMs
      : Math.min(durationMs, 60000);
  const latencyMs = Math.max(0, Math.round(latencyBase));
  const minutesUsed = durationMs >= 5000 ? Math.max(1, Math.ceil(durationMs / 60000)) : 0;
  const inputTokens = Math.max(0, Math.ceil(audioInputBytes / 1280));
  const outputTokens = Math.max(0, Math.ceil(audioOutputBytes / 1920));

  return {
    durationMs,
    latencyMs,
    minutesUsed,
    inputTokens,
    outputTokens,
  };
}

function sendJson(socket, payload) {
  try {
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(payload));
    }
  } catch {
    // Ignore closed socket send races
  }
}

function safeClose(socket, code = 1000, reason = 'normal') {
  try {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
      socket.close(code, String(reason).slice(0, 120));
    }
  } catch {
    // Ignore already closed sockets
  }
}

async function fetchSupabaseJson(url, options) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { ok: res.ok, status: res.status, json, text };
}

async function connectGeminiModel({ candidateModel, apiKey, setup, fetchFn, createWebSocket }) {
  const startAt = Date.now();
  const wssEndpoint = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
    apiKey
  )}`;
  const httpsEndpoint = `https://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  let gws = null;
  let needsAccept = false;
  let waitForOpen = false;
  let stage = 'init';

  if (typeof createWebSocket === 'function') {
    gws = createWebSocket(wssEndpoint);
    waitForOpen = true;
  } else if (typeof WebSocket === 'function' && fetchFn === fetch) {
    stage = 'new_websocket';
    gws = new WebSocket(wssEndpoint);
    waitForOpen = true;
  } else {
    stage = 'fetch_upgrade';
    const upgradeResponse = await fetchFn(httpsEndpoint, {
      headers: {
        Upgrade: 'websocket',
        Origin: 'https://aklabx.github.io',
        Referer: 'https://aklabx.github.io/MindFlow/',
      },
    });

    gws = upgradeResponse?.webSocket;
    if (!gws) {
      const detail = await upgradeResponse?.text?.().catch(() => '');
      throw new Error(
        `Upstream upgrade failed (${upgradeResponse?.status ?? 'unknown'}): ${String(detail).slice(0, 160)}`
      );
    }
    needsAccept = true;
  }

  return await new Promise((resolve, reject) => {
    let settled = false;
    let setupSent = false;
    const preBuffered = [];

    const cleanup = () => {
      clearTimeout(timer);
      gws.removeEventListener('open', onOpen);
      gws.removeEventListener('message', onSetupMessage);
      gws.removeEventListener('close', onSetupClose);
      gws.removeEventListener('error', onSetupError);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      safeClose(gws, 1000, 'setup_failed');
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const sendSetup = () => {
      if (setupSent || settled) return;
      setupSent = true;
      stage = 'setup_sent';
      try {
        gws.send(JSON.stringify(buildGeminiSetupPayload(candidateModel, setup)));
      } catch (err) {
        fail(new Error(`${candidateModel} [${stage}]: ${err instanceof Error ? err.message : String(err)}`));
      }
    };

    const timer = setTimeout(() => {
      const elapsed = Date.now() - startAt;
      const sample = preBuffered[0] ? String(preBuffered[0]).slice(0, 120) : 'none';
      fail(
        new Error(
          `${candidateModel}: setupComplete timeout (${SETUP_TIMEOUT_MS}ms, stage=${stage}, readyState=${gws?.readyState}, elapsed=${elapsed}ms, buffered=${preBuffered.length}, sample=${sample})`
        )
      );
    }, SETUP_TIMEOUT_MS);

    function onOpen() {
      stage = 'opened';
      sendSetup();
    }

    async function onSetupMessage(event) {
      stage = 'received_message';
      const rawText = await decodeMessageTextAsync(event.data);
      let parsed = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // Non-JSON frame during handshake; buffer safely
      }

      if (parsed?.error) {
        fail(new Error(`${candidateModel}: ${parsed.error.message || JSON.stringify(parsed.error)}`));
        return;
      }

      if (parsed && Object.prototype.hasOwnProperty.call(parsed, 'setupComplete')) {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ socket: gws, model: candidateModel, setupEventText: rawText, preBuffered });
        return;
      }

      preBuffered.push(rawText);
    }

    function onSetupClose(event) {
      fail(
        new Error(
          `${candidateModel} [${stage}]: Gemini closed during setup (${event.code}${
            event.reason ? `: ${event.reason}` : ''
          })`
        )
      );
    }

    function onSetupError() {
      fail(new Error(`${candidateModel} [${stage}]: WebSocket error during setup`));
    }

    try {
      gws.binaryType = 'arraybuffer';
    } catch {
      // Some WebSocket implementations do not permit overriding binaryType
    }

    if (needsAccept && typeof gws.accept === 'function') {
      gws.accept();
    }

    gws.addEventListener('open', onOpen);
    gws.addEventListener('message', onSetupMessage);
    gws.addEventListener('close', onSetupClose);
    gws.addEventListener('error', onSetupError);

    if (!waitForOpen || gws.readyState === WebSocket.OPEN) {
      sendSetup();
    }
  });
}

/**
 * Factory creating the Cloudflare Worker default export handler.
 * Accepts optional dependency overrides for deterministic unit testing.
 */
export function createLiveProxyHandler({ waitUntil: injectedWaitUntil, fetchFn = fetch, createWebSocket } = {}) {
  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);

      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      if (url.pathname === '/health') {
        const body = {
          status: 'ok',
          provider: 'cloudflare-worker',
          version: WORKER_VERSION,
          edge: request.cf?.colo || 'unknown',
          hasSecrets: Boolean(env?.GEMINI_API_KEY && env?.SUPABASE_SERVICE_ROLE_KEY),
          defaultModels: parseModelChain(env?.DEFAULT_MODEL_CHAIN),
          timestamp: new Date().toISOString(),
        };
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: {
            ...CORS_HEADERS,
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
          },
        });
      }

      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response(
          JSON.stringify({
            service: 'MindFlow Live Talk Edge Proxy',
            version: WORKER_VERSION,
            health: '/health',
          }),
          {
            status: 426,
            headers: {
              ...CORS_HEADERS,
              'Content-Type': 'application/json',
            },
          }
        );
      }

      const pair = new WebSocketPair();
      const clientSocket = pair[0];
      const serverSocket = pair[1];
      serverSocket.accept();

      const sessionStartMs = Date.now();
      let connectStartMs = null;
      let setupCompleteMs = null;
      let authenticatedUserId = null;
      let activeModel = null;
      let geminiSocket = null;
      let authInFlight = false;
      let isAuthenticated = false;
      let sessionClosed = false;
      let flushed = false;
      let audioInputBytes = 0;
      let audioOutputBytes = 0;
      let configuredFallbackChain = parseModelChain(env?.DEFAULT_MODEL_CHAIN);

      const scheduleBackground = (promise) => {
        const safePromise = Promise.resolve(promise).catch((err) => {
          console.error('[MindFlow CF Proxy] background flush error:', err);
        });
        if (typeof injectedWaitUntil === 'function') {
          try {
            injectedWaitUntil(safePromise);
            return;
          } catch {
            // Fall through to ctx.waitUntil
          }
        }
        if (ctx && typeof ctx.waitUntil === 'function') {
          try {
            ctx.waitUntil(safePromise);
          } catch {
            // Ignore in synthetic test environments
          }
        }
      };

      const flushOnce = async (disconnectReason) => {
        if (flushed) return;
        flushed = true;
        if (!authenticatedUserId) return;

        const supabaseUrl = String(env?.SUPABASE_URL || '').replace(/\/+$/, '');
        const serviceKey = env?.SUPABASE_SERVICE_ROLE_KEY;
        if (!supabaseUrl || !serviceKey) return;

        const metrics = calculateSessionMetrics({
          sessionStartMs,
          endedMs: Date.now(),
          connectStartMs,
          setupCompleteMs,
          audioInputBytes,
          audioOutputBytes,
        });

        const baseHeaders = {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        };

        if (metrics.minutesUsed > 0 && activeModel) {
          await fetchFn(`${supabaseUrl}/rest/v1/rpc/flush_live_audio_usage`, {
            method: 'POST',
            headers: baseHeaders,
            body: JSON.stringify({
              p_user_id: authenticatedUserId,
              p_minutes_used: metrics.minutesUsed,
              p_input_tokens: metrics.inputTokens,
              p_output_tokens: metrics.outputTokens,
            }),
          }).catch((err) => console.error('[MindFlow CF Proxy] flush_live_audio_usage failed:', err));
        }

        await fetchFn(`${supabaseUrl}/rest/v1/ai_request_logs`, {
          method: 'POST',
          headers: {
            ...baseHeaders,
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            user_id: authenticatedUserId,
            feature: 'live_talk',
            provider: 'google',
            model: activeModel || configuredFallbackChain[0] || DEFAULT_LIVE_MODEL_CHAIN[0],
            latency_ms: metrics.latencyMs,
            session_duration_ms: metrics.durationMs,
            audio_input_bytes: audioInputBytes,
            audio_output_bytes: audioOutputBytes,
            input_tokens: metrics.inputTokens,
            output_tokens: metrics.outputTokens,
            disconnect_reason: disconnectReason,
            reconnect_count: 0,
            session_success: Boolean(activeModel),
            request_type: 'live_audio',
            response_status: activeModel ? 'closed' : 'error',
          }),
        }).catch((err) => console.error('[MindFlow CF Proxy] ai_request_logs insert failed:', err));
      };

      let authTimeout = null;
      let maxDurationTimeout = null;

      const teardownSession = (reason, notifyClient = false, code = 1000, detail = '') => {
        if (sessionClosed) return;
        sessionClosed = true;
        clearTimeout(authTimeout);
        clearTimeout(maxDurationTimeout);

        if (notifyClient) {
          sendJson(serverSocket, {
            type: 'system',
            status: 'closed',
            reason,
            code,
            detail,
          });
        }

        safeClose(geminiSocket, 1000, reason);
        geminiSocket = null;
        safeClose(serverSocket, code >= 1000 && code <= 4999 ? code : 1000, reason);
        scheduleBackground(flushOnce(reason));
      };

      authTimeout = setTimeout(() => {
        if (!isAuthenticated && !sessionClosed) {
          sendJson(serverSocket, { type: 'error', error: 'Authentication timeout' });
          teardownSession('auth_timeout', false, 4001, 'Authentication timeout');
        }
      }, AUTH_TIMEOUT_MS);

      maxDurationTimeout = setTimeout(() => {
        teardownSession('max_session_duration', true, 1000, 'Maximum 20-minute live session reached.');
      }, MAX_SESSION_DURATION_MS);

      const handleAuthAndConnect = async (msg) => {
        if (isAuthenticated || authInFlight || sessionClosed) return;
        authInFlight = true;
        clearTimeout(authTimeout);
        connectStartMs = Date.now();

        try {
          const supabaseUrl = String(env?.SUPABASE_URL || '').replace(/\/+$/, '');
          const serviceKey = env?.SUPABASE_SERVICE_ROLE_KEY;
          const geminiApiKey = env?.GEMINI_API_KEY;

          if (!supabaseUrl || !serviceKey || !geminiApiKey) {
            sendJson(serverSocket, {
              type: 'error',
              error:
                'Cloudflare Worker secrets (GEMINI_API_KEY / SUPABASE_SERVICE_ROLE_KEY) are not configured yet.',
            });
            teardownSession('missing_worker_secrets', false, 1011, 'Missing Worker secrets');
            return;
          }

          if (!msg.token || typeof msg.token !== 'string') {
            sendJson(serverSocket, { type: 'error', error: 'Missing authentication token.' });
            teardownSession('missing_token', false, 4001, 'Missing token');
            return;
          }

          const userResp = await fetchSupabaseJson(`${supabaseUrl}/auth/v1/user`, {
            method: 'GET',
            headers: {
              apikey: serviceKey,
              Authorization: `Bearer ${msg.token}`,
            },
          });

          if (!userResp.ok || !userResp.json?.id) {
            sendJson(serverSocket, { type: 'error', error: 'Invalid or expired session token.' });
            teardownSession('invalid_token', false, 4001, 'Invalid token');
            return;
          }

          authenticatedUserId = userResp.json.id;

          const baseHeaders = {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            'Content-Type': 'application/json',
          };

          const [quotaResp, featureResp] = await Promise.all([
            fetchSupabaseJson(`${supabaseUrl}/rest/v1/rpc/check_live_audio_quota`, {
              method: 'POST',
              headers: baseHeaders,
              body: JSON.stringify({ p_user_id: authenticatedUserId }),
            }),
            fetchSupabaseJson(
              `${supabaseUrl}/rest/v1/ai_feature_config?feature_name=eq.live_talk&select=is_enabled,model_chain`,
              {
                method: 'GET',
                headers: {
                  apikey: serviceKey,
                  Authorization: `Bearer ${serviceKey}`,
                },
              }
            ),
          ]);

          const remainingMinutes =
            typeof quotaResp.json?.remaining_minutes === 'number'
              ? quotaResp.json.remaining_minutes
              : quotaResp.json?.allowed
                ? 1
                : 0;

          if (!quotaResp.ok || remainingMinutes <= 0) {
            const rpcMessage = String(quotaResp.json?.message || quotaResp.text || '');
            const errorMsg = rpcMessage.includes('kill_switch_active')
              ? 'Live AI Talk is currently disabled by administrator.'
              : 'Daily voice chat limit reached.';
            sendJson(serverSocket, {
              type: 'error',
              error: errorMsg,
            });
            teardownSession(
              rpcMessage.includes('kill_switch_active') ? 'feature_disabled' : 'quota_exceeded',
              false,
              4003,
              errorMsg
            );
            return;
          }

          const featureRow = Array.isArray(featureResp.json) ? featureResp.json[0] : null;
          if (featureRow && featureRow.is_enabled === false) {
            sendJson(serverSocket, {
              type: 'error',
              error: 'Live AI Talk is currently disabled by administrator.',
            });
            teardownSession('feature_disabled', false, 4003, 'Feature disabled');
            return;
          }

          const modelChain = parseModelChain(featureRow?.model_chain ?? env?.DEFAULT_MODEL_CHAIN);
          configuredFallbackChain = modelChain;

          const failures = [];
          let connected = null;

          for (const candidateModel of modelChain) {
            if (sessionClosed) break;
            try {
              connected = await connectGeminiModel({
                candidateModel,
                apiKey: geminiApiKey,
                setup: msg.setup,
                fetchFn,
                createWebSocket,
              });
              break;
            } catch (err) {
              failures.push(err instanceof Error ? err.message : String(err));
            }
          }

          if (sessionClosed) {
            if (connected?.socket) safeClose(connected.socket, 1000, 'client_closed');
            return;
          }

          if (!connected) {
            const detail = failures.join(' | ').slice(0, 320);
            sendJson(serverSocket, {
              type: 'error',
              error: `All configured Gemini Live models failed (${detail || 'connection failed'}).`,
            });
            teardownSession('gemini_handshake_failed', false, 1011, detail);
            return;
          }

          clearTimeout(authTimeout);
          isAuthenticated = true;
          activeModel = connected.model;
          geminiSocket = connected.socket;
          setupCompleteMs = Date.now();
          const latencyMs = Math.max(0, setupCompleteMs - connectStartMs);

          const forwardGeminiFrame = (rawText) => {
            try {
              const parsed = JSON.parse(rawText);
              const parts = parsed?.serverContent?.modelTurn?.parts;
              if (Array.isArray(parts)) {
                for (const part of parts) {
                  if (part?.inlineData?.data) {
                    audioOutputBytes += part.inlineData.data.length;
                  }
                }
              }
            } catch {
              // Forward raw frame even if non-JSON
            }
            if (!sessionClosed && serverSocket.readyState === WebSocket.OPEN) {
              serverSocket.send(rawText);
            }
          };

          geminiSocket.addEventListener('message', (event) => {
            if (
              typeof event.data === 'string' ||
              isArrayBufferLike(event.data) ||
              ArrayBuffer.isView(event.data)
            ) {
              forwardGeminiFrame(decodeMessageText(event.data));
              return;
            }
            void decodeMessageTextAsync(event.data).then((rawText) => {
              forwardGeminiFrame(rawText);
            });
          });

          geminiSocket.addEventListener('close', (event) => {
            teardownSession(
              'gemini_closed',
              true,
              1011,
              event?.reason ? String(event.reason) : `Upstream closed (${event?.code ?? 1006})`
            );
          });

          geminiSocket.addEventListener('error', () => {
            teardownSession('gemini_error', true, 1011, 'Gemini upstream WebSocket error');
          });

          sendJson(serverSocket, {
            type: 'system',
            status: 'connected',
            model: activeModel,
            backend: 'cloudflare',
            latencyMs,
            remaining_minutes: remainingMinutes,
            ...(failures.length > 0 ? { modelFailures: failures } : {}),
          });

          if (connected.setupEventText) {
            forwardGeminiFrame(connected.setupEventText);
          }
          for (const queuedText of connected.preBuffered || []) {
            forwardGeminiFrame(queuedText);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Unexpected proxy authentication failure';
          sendJson(serverSocket, { type: 'error', error: message });
          teardownSession('proxy_exception', false, 1011, message);
        } finally {
          authInFlight = false;
        }
      };

      serverSocket.addEventListener('message', (event) => {
        if (sessionClosed) return;
        const rawText = decodeMessageText(event.data);
        let msg = null;
        try {
          msg = JSON.parse(rawText);
        } catch {
          sendJson(serverSocket, { type: 'error', error: 'Invalid JSON frame.' });
          return;
        }

        if (msg?.type === 'ping') {
          sendJson(serverSocket, { type: 'pong', ts: Date.now() });
          return;
        }

        if (msg?.type === 'pong') {
          return;
        }

        if (!isAuthenticated) {
          if (msg?.type === 'auth') {
            void handleAuthAndConnect(msg);
          } else {
            sendJson(serverSocket, { type: 'error', error: 'Please authenticate before streaming.' });
          }
          return;
        }

        if (isInternalControlMessage(msg)) {
          return;
        }

        if (typeof msg?.realtimeInput?.audio?.data === 'string') {
          audioInputBytes += msg.realtimeInput.audio.data.length;
        } else if (Array.isArray(msg?.realtimeInput?.mediaChunks)) {
          for (const chunk of msg.realtimeInput.mediaChunks) {
            if (typeof chunk?.data === 'string') {
              audioInputBytes += chunk.data.length;
            }
          }
        }

        if (geminiSocket && geminiSocket.readyState === WebSocket.OPEN) {
          geminiSocket.send(rawText);
        }
      });

      serverSocket.addEventListener('close', (event) => {
        teardownSession(event?.reason || 'client_closed', false, event?.code || 1000);
      });

      serverSocket.addEventListener('error', () => {
        teardownSession('client_socket_error', false, 1011);
      });

      return new Response(null, {
        status: 101,
        webSocket: clientSocket,
      });
    },
  };
}
