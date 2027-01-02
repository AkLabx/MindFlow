/**
 * MindFlow Live Talk Stateless Cloudflare Worker Core (v1.0.386.6)
 *
 * Bridges MindFlow Web / Android clients <-> Google Gemini BidiGenerateContent
 * over WebSockets with <50ms edge cold start, Supabase JWT + quota enforcement,
 * dynamic `ai_feature_config.live_talk.model_chain` failover, strict control
 * frame filtering (`ping`/`pong`/`auth` never reach Gemini), and post-close
 * usage + `latency_ms` flushing via `waitUntil`.
 */

export const WORKER_VERSION = '1.0.393.23';

export const DEFAULT_LIVE_MODEL_CHAIN = [
  'gemini-4-live',
  'gemini-3.8-live',
  'gemini-2.5-flash-native-audio-preview-12-2025',
];

export const ALLOWED_PREFERRED_LIVE_MODELS = new Set([
  'gemini-4-live',
  'gemini-3.8-live',
  'gemini-2.5-flash-native-audio-preview-12-2025',
]);

export const ALLOWED_VOICES = new Set(['Aoede', 'Puck', 'Charon', 'Kore', 'Fenrir']);
export const ALLOWED_THINKING_MODES = new Set(['off', 'low', 'high']);

export const DEFAULT_SYSTEM_INSTRUCTION =
  'You are Mindy (she/her), a knowledgeable, warm Indian competitive-exam mentor built by Aalok (your creator and owner). Give rich, fact-backed spoken Hinglish answers with zero raw markdown.';

export const VIVA_TOOL_DECLARATION = {
  name: 'advance_viva_question',
  description:
    'Verify the student answer for the current live quiz question against ground truth and immediately receive the authoritative verified_verdict + next question payload (or clarify, repeat, jump, or finish). Call this FIRST as soon as the student commits a clear answer, BEFORE giving full feedback. If the student hums ("hmm"/"uh"/"um"), pauses, coughs, laughs, or makes meaningless background noise, call with verdict="unclear" and action="clarify" — NEVER call "correct" or congratulate without a clear answer.',
  parameters: {
    type: 'OBJECT',
    properties: {
      question_number: {
        type: 'INTEGER',
        description: '1-based question number currently being answered or navigated from (e.g. 1, 2, 3).',
      },
      student_choice_letter: {
        type: 'STRING',
        description:
          'Option letter explicitly spoken by the student ("A", "B", "C", "D", "E", "F"), or "NONE" if Blind Viva / descriptive / unclear / humming / skipped.',
      },
      student_answer_summary: {
        type: 'STRING',
        description:
          'Short verbatim transcription (<=120 chars) of what the student actually spoke. Do NOT invent an answer when audio is humming, silence, or noise.',
      },
      verdict: {
        type: 'STRING',
        description:
          'Strict examiner verdict for the current question: "correct", "wrong", "skipped", "unclear", or "repeat". Use "unclear" for humming, fillers, silence, or noise. NEVER use "correct" for vague, random, humming, or off-topic sound.',
      },
      action: {
        type: 'STRING',
        description: 'Navigation action: "next", "repeat", "jump", "end", or "clarify".',
      },
      target_question_number: {
        type: 'INTEGER',
        description: '1-based question number when action is "jump".',
      },
    },
    required: ['verdict', 'action'],
  },
};

export const END_CALL_TOOL_DECLARATION = {
  name: 'end_live_call',
  description:
    'Gracefully end the current live voice call ONLY when the user explicitly asks to hang up, disconnect, leave, or says goodbye (e.g. "bye", "disconnect the call", "I am going", "call kaat do", "call band karo", "ab main ja raha hoon", "बाय", "कॉल बंद करो"). Never call during normal Q&A or pauses.',
  parameters: {
    type: 'OBJECT',
    properties: {
      reason: {
        type: 'STRING',
        description: 'Short phrase the user said to end the call.',
      },
    },
    required: ['reason'],
  },
};

export const SEARCH_TOOL_DECLARATION = {
  name: 'search_latest_news_and_facts',
  description:
    'Fetch live current affairs, today India headlines, government appointments, schemes, exams, sports, and latest facts from Indian news feeds and Wikipedia. Call whenever the user asks about today news, current affairs, recent events, or up-to-date facts.',
  behavior: 'NON_BLOCKING',
  parameters: {
    type: 'OBJECT',
    properties: {
      query: {
        type: 'STRING',
        description: 'Concise search query (e.g. "India news today" or "SSC CGL notification 2026")',
      },
    },
    required: ['query'],
  },
};

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const MAX_SYSTEM_INSTRUCTION_CHARS = 6000;
const AUTH_TIMEOUT_MS = 10000;
const SETUP_TIMEOUT_MS = 5000;
export const PROACTIVE_ROLLOVER_MS = 18 * 60 * 1000;
const MAX_SESSION_DURATION_MS = 20 * 60 * 1000;
export const DEFAULT_CONTEXT_COMPRESSION = {
  triggerTokens: '32000',
  slidingWindow: { targetTokens: '16000' },
};
const ALLOWED_CLIENT_CLOSE_REASONS = new Set([
  'user_ended',
  'voice_ended',
  'viva_completed',
  'session_rollover',
  'go_away_rollover',
  'heartbeat_timeout',
  'page_exit',
]);
const RSS_TIMEOUT_MS = 2500;
const HEADLINE_CACHE_TTL_MS = 5 * 60 * 1000;

const INDIA_RSS_FEEDS = [
  { name: 'The Hindu', url: 'https://www.thehindu.com/news/national/feeder/default.rss' },
  { name: 'Indian Express', url: 'https://indianexpress.com/section/india/feed/' },
  { name: 'Times of India', url: 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms' },
  { name: 'BBC India', url: 'https://feeds.bbci.co.uk/news/world/asia/india/rss.xml' },
];

let headlineCache = {
  fetchedAt: 0,
  items: [],
};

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
 * Reorders `configuredChain` so an allowed user-selected `preferredModel` is tried first,
 * while preserving the rest of the chain for seamless automatic failover.
 */
export function resolveEffectiveModelChain(configuredChain, preferredModel) {
  const baseChain = Array.isArray(configuredChain) && configuredChain.length > 0
    ? [...configuredChain]
    : [...DEFAULT_LIVE_MODEL_CHAIN];
  if (typeof preferredModel !== 'string') return baseChain;
  const cleanPref = preferredModel.replace(/^models\//, '').trim();
  if (!cleanPref || cleanPref === 'auto' || !ALLOWED_PREFERRED_LIVE_MODELS.has(cleanPref)) {
    return baseChain;
  }
  return [cleanPref, ...baseChain.filter((m) => m !== cleanPref)];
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
 * Normalizes Thinking Mode to 'off' | 'low' | 'high'.
 */
export function sanitizeThinkingMode(mode) {
  if (typeof mode !== 'string') return 'off';
  const lower = mode.trim().toLowerCase();
  return ALLOWED_THINKING_MODES.has(lower) ? lower : 'off';
}

function decodeXmlEntities(text) {
  return String(text || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts item titles from an RSS XML payload cleanly without heavy XML dependencies.
 */
export function parseRssTitles(xmlText, limit = 6) {
  const results = [];
  const itemMatches = String(xmlText || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
  for (const match of itemMatches) {
    const titleMatch = match[1].match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    if (!titleMatch) continue;
    const clean = decodeXmlEntities(titleMatch[1]);
    if (clean && clean.length >= 12) {
      results.push(clean);
      if (results.length >= limit) break;
    }
  }
  return results;
}

async function fetchTextWithTimeout(fetchFn, url, timeoutMs = RSS_TIMEOUT_MS) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchFn(url, {
      headers: { 'User-Agent': 'MindFlowBot/1.0 (+https://aklabx.github.io/MindFlow/)' },
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function formatIstDateStamp() {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/**
 * Fetches & caches top India headlines from 4 free RSS sources for 5 minutes.
 */
export async function fetchTopIndiaHeadlines(fetchFn = fetch, options = {}) {
  const now = Date.now();
  const force = Boolean(options?.force);
  if (!force && headlineCache.items.length > 0 && now - headlineCache.fetchedAt < HEADLINE_CACHE_TTL_MS) {
    return headlineCache.items;
  }

  const settled = await Promise.all(
    INDIA_RSS_FEEDS.map(async (feed) => {
      const xml = await fetchTextWithTimeout(fetchFn, feed.url, RSS_TIMEOUT_MS);
      if (!xml) return [];
      return parseRssTitles(xml, 5).map((title) => ({ source: feed.name, title }));
    })
  );

  const seen = new Set();
  const combined = [];
  for (const list of settled) {
    for (const entry of list) {
      const norm = entry.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      combined.push(entry);
    }
  }

  if (combined.length > 0) {
    headlineCache = { fetchedAt: now, items: combined.slice(0, 20) };
  }
  return combined.length > 0 ? combined.slice(0, 20) : headlineCache.items;
}

/**
 * Formats top cached headlines into a compact (~100 token) system prompt injection block.
 */
export function formatCachedHeadlinesBlock(items, maxItems = 5) {
  if (!Array.isArray(items) || items.length === 0) return '';
  const lines = items
    .slice(0, maxItems)
    .map((h, i) => `${i + 1}. [${h.source}] ${h.title}`);
  return `\n<todays_india_headlines date="${formatIstDateStamp()}">\n${lines.join('\n')}\n</todays_india_headlines>`;
}

/**
 * Zero-cost Cloudflare Edge Aggregator fulfilling `search_latest_news_and_facts(query)`
 * via parallel RSS feeds (The Hindu, Indian Express, TOI, BBC India, Google News query RSS)
 * + Wikipedia Search API (<300ms warm, ₹0 cost, unlimited quota).
 */
export async function fetchLiveNewsAndFacts(query, fetchFn = fetch) {
  const cleanQuery = String(query || 'India news today').trim().slice(0, 140) || 'India news today';
  const gnewsUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(cleanQuery)}&hl=en-IN&gl=IN&ceid=IN:en`;
  const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(cleanQuery)}&format=json&srlimit=3&utf8=1`;

  const [indiaHeadlines, gnewsXml, wikiText] = await Promise.all([
    fetchTopIndiaHeadlines(fetchFn),
    fetchTextWithTimeout(fetchFn, gnewsUrl, RSS_TIMEOUT_MS),
    fetchTextWithTimeout(fetchFn, wikiUrl, RSS_TIMEOUT_MS),
  ]);

  const gnewsTitles = parseRssTitles(gnewsXml, 4).map((t) => `[Google News] ${t}`);

  const queryTerms = cleanQuery
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !['the', 'and', 'for', 'today', 'latest', 'news', 'what', 'india', 'happened'].includes(w));

  const rankedIndia = [...indiaHeadlines].sort((a, b) => {
    const scoreA = queryTerms.reduce((s, kw) => s + (a.title.toLowerCase().includes(kw) ? 1 : 0), 0);
    const scoreB = queryTerms.reduce((s, kw) => s + (b.title.toLowerCase().includes(kw) ? 1 : 0), 0);
    return scoreB - scoreA;
  });

  const sections = [`Date (IST): ${formatIstDateStamp()}`, `Query: ${cleanQuery}`];

  const newsLines = [
    ...gnewsTitles,
    ...rankedIndia.slice(0, 6).map((h) => `[${h.source}] ${h.title}`),
  ];
  const dedupNews = [];
  const seen = new Set();
  for (const line of newsLines) {
    const norm = line.toLowerCase().replace(/^\[[^\]]+\]\s*/, '').replace(/[^a-z0-9]+/g, ' ').trim();
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    dedupNews.push(`- ${line}`);
    if (dedupNews.length >= 7) break;
  }
  if (dedupNews.length > 0) {
    sections.push(`Latest Headlines:\n${dedupNews.join('\n')}`);
  }

  if (wikiText) {
    try {
      const wikiJson = JSON.parse(wikiText);
      const hits = wikiJson?.query?.search || [];
      const wikiLines = hits
        .slice(0, 2)
        .map((h) => `- ${decodeXmlEntities(h.title)}: ${decodeXmlEntities(h.snippet).slice(0, 180)}`)
        .filter((l) => l.length > 10);
      if (wikiLines.length > 0) {
        sections.push(`Background Reference (Wikipedia):\n${wikiLines.join('\n')}`);
      }
    } catch {
      // Ignore malformed Wikipedia JSON
    }
  }

  if (sections.length === 2) {
    sections.push('No live external results returned right now; answer clearly from your verified knowledge and mention live feed is temporarily unavailable.');
  }

  return sections.join('\n\n').slice(0, 1400);
}

/**
 * Builds a Gemini BidiGenerateContent `setup` payload compliant with:
 *  - gemini-4-live (primary #1):
 *      * thinkingMode === 'off' -> NON_BLOCKING search function tool (no thinkingConfig)
 *      * thinkingMode === 'low'|'high' -> thinkingLevel (NO functionDeclarations to prevent upstream crash) + cached headlines
 *  - gemini-3.8-live: NON_BLOCKING search function tool (no thinkingLevel)
 *  - gemini-2.5-flash-native-audio-*: native googleSearch + thinkingBudget
 *  - gemini-3.8-live-extended-thinking: thinkingLevel only (required by model)
 */
export function buildGeminiSetupPayload(model, setup = {}, options = {}) {
  const cleanModel = String(model || DEFAULT_LIVE_MODEL_CHAIN[0]).replace(/^models\//, '').trim();
  const voiceName = sanitizeVoiceName(setup?.voiceName);
  const thinkingMode = sanitizeThinkingMode(setup?.thinkingMode);
  const enableSearch = setup?.enableSearch !== false;
  const enableVivaTool = Boolean(setup?.enableVivaTool);
  const enableEndCallTool = Boolean(setup?.enableEndCallTool);
  const disableCompression = Boolean(options?.disableCompression || setup?.disableCompression);

  const rawInstruction =
    typeof setup?.systemInstruction === 'string' ? setup.systemInstruction.trim() : '';
  const baseSystemText = rawInstruction || DEFAULT_SYSTEM_INSTRUCTION;

  const isG4 = cleanModel.startsWith('gemini-4-live');
  const isG38Ext = cleanModel === 'gemini-3.8-live-extended-thinking';
  const isG25Native = cleanModel.startsWith('gemini-2.5-flash-native-audio');

  const generationConfig = {
    responseModalities: ['AUDIO'],
    speechConfig: {
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName },
      },
    },
  };

  let tools = undefined;
  let headlinesSuffix = '';

  const buildFunctionDeclarations = () => {
    const decls = [];
    if (enableSearch) decls.push(SEARCH_TOOL_DECLARATION);
    if (enableVivaTool) decls.push(VIVA_TOOL_DECLARATION);
    if (enableEndCallTool) decls.push(END_CALL_TOOL_DECLARATION);
    return decls;
  };

  if (isG4) {
    if (thinkingMode === 'low' || thinkingMode === 'high') {
      // NEVER combine thinkingLevel and functionDeclarations on gemini-4-live (upstream server error)
      generationConfig.thinkingConfig = { thinkingLevel: thinkingMode.toUpperCase() };
      if (options?.cachedHeadlinesText) {
        headlinesSuffix = options.cachedHeadlinesText;
      }
    } else {
      const decls = buildFunctionDeclarations();
      if (decls.length > 0) {
        tools = [{ functionDeclarations: decls }];
      }
    }
  } else if (isG25Native) {
    const budget = thinkingMode === 'high' ? 2048 : thinkingMode === 'low' ? 512 : 0;
    generationConfig.thinkingConfig = { thinkingBudget: budget };
    const nativeTools = [];
    if (enableSearch) nativeTools.push({ googleSearch: {} });
    const g25Decls = [];
    if (enableVivaTool) g25Decls.push(VIVA_TOOL_DECLARATION);
    if (enableEndCallTool) g25Decls.push(END_CALL_TOOL_DECLARATION);
    if (g25Decls.length > 0) nativeTools.push({ functionDeclarations: g25Decls });
    if (nativeTools.length > 0) tools = nativeTools;
  } else if (isG38Ext) {
    generationConfig.thinkingConfig = { thinkingLevel: thinkingMode === 'high' ? 'HIGH' : 'LOW' };
    if (options?.cachedHeadlinesText) {
      headlinesSuffix = options.cachedHeadlinesText;
    }
  } else {
    // gemini-3.8-live & other live models
    const decls = buildFunctionDeclarations();
    if (decls.length > 0) {
      tools = [{ functionDeclarations: decls }];
    }
    if (options?.cachedHeadlinesText) {
      headlinesSuffix = options.cachedHeadlinesText;
    }
  }

  const combinedText = headlinesSuffix
    ? `${baseSystemText.slice(0, MAX_SYSTEM_INSTRUCTION_CHARS - headlinesSuffix.length)}${headlinesSuffix}`
    : baseSystemText.slice(0, MAX_SYSTEM_INSTRUCTION_CHARS);

  const resumptionHandle =
    typeof setup?.resumptionHandle === 'string' ? setup.resumptionHandle.trim() : '';

  const payload = {
    setup: {
      model: `models/${cleanModel}`,
      generationConfig,
      systemInstruction: {
        parts: [{ text: combinedText }],
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      sessionResumption: resumptionHandle ? { handle: resumptionHandle } : {},
      ...(!disableCompression
        ? {
            contextWindowCompression: {
              triggerTokens: DEFAULT_CONTEXT_COMPRESSION.triggerTokens,
              slidingWindow: {
                targetTokens: DEFAULT_CONTEXT_COMPRESSION.slidingWindow.targetTokens,
              },
            },
          }
        : {}),
      ...(tools ? { tools } : {}),
    },
  };

  return payload;
}

/**
 * Returns true if the message is an internal MindFlow control frame
 * that must never be forwarded to Gemini BidiGenerateContent.
 */
export function isInternalControlMessage(msg) {
  if (!msg || typeof msg !== 'object') return false;
  return (
    msg.type === 'ping' ||
    msg.type === 'pong' ||
    msg.type === 'auth' ||
    msg.type === 'close_intent'
  );
}

const UPSTREAM_ZERO_AUDIO_ERROR_REASONS = new Set([
  'gemini_error',
  'gemini_closed',
  'gemini_handshake_failed',
]);

const PRE_GEMINI_REJECT_REASONS = new Set([
  'quota_exceeded',
  'weekly_quota_exceeded',
  'feature_disabled',
  'auth_timeout',
  'missing_token',
  'invalid_token',
  'missing_worker_secrets',
]);

/**
 * Exact cumulative-seconds billing with 5s short-drop grace and zero-audio upstream waiver.
 * Legacy `minutesUsed` is kept only as a shadow column while `secondsUsed` is authoritative.
 */
export function computeLiveSessionBilling({
  durationMs = 0,
  audioOutputBytes = 0,
  disconnectReason = 'client_closed',
} = {}) {
  const safeDurationMs = Math.max(0, Math.round(Number(durationMs) || 0));
  const safeOutBytes = Math.max(0, Number(audioOutputBytes) || 0);
  const cleanReason = String(disconnectReason || '');

  if (safeDurationMs < 5000) {
    return { secondsUsed: 0, minutesUsed: 0, waived: true, waiveReason: 'under_5s_grace' };
  }

  if (safeOutBytes === 0 && UPSTREAM_ZERO_AUDIO_ERROR_REASONS.has(cleanReason)) {
    return { secondsUsed: 0, minutesUsed: 0, waived: true, waiveReason: 'upstream_zero_audio' };
  }

  const maxSec = Math.floor(MAX_SESSION_DURATION_MS / 1000);
  const secondsUsed = Math.min(maxSec, Math.max(1, Math.round(safeDurationMs / 1000)));
  const minutesUsed = Math.max(1, Math.ceil(secondsUsed / 60));

  return { secondsUsed, minutesUsed, waived: false, waiveReason: null };
}

/**
 * Caps live WebSocket session duration to the user's remaining daily/weekly quota seconds.
 */
export function computeEffectiveMaxDurationMs(remainingSeconds) {
  if (typeof remainingSeconds !== 'number' || !Number.isFinite(remainingSeconds)) {
    return MAX_SESSION_DURATION_MS;
  }
  const safeMs = Math.max(1000, Math.floor(remainingSeconds) * 1000);
  return Math.min(MAX_SESSION_DURATION_MS, safeMs);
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
  disconnectReason = 'client_closed',
}) {
  const durationMs = Math.max(0, Math.round((endedMs || Date.now()) - (sessionStartMs || Date.now())));
  const latencyBase =
    typeof setupCompleteMs === 'number' && typeof connectStartMs === 'number'
      ? setupCompleteMs - connectStartMs
      : Math.min(durationMs, 60000);
  const latencyMs = Math.max(0, Math.round(latencyBase));
  const billing = computeLiveSessionBilling({
    durationMs,
    audioOutputBytes,
    disconnectReason,
  });
  const inputTokens = Math.max(0, Math.ceil(audioInputBytes / 1280));
  const outputTokens = Math.max(0, Math.ceil(audioOutputBytes / 1920));

  return {
    durationMs,
    latencyMs,
    secondsUsed: billing.secondsUsed,
    minutesUsed: billing.minutesUsed,
    billingWaived: billing.waived,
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

function isCompressionRejectionError(err) {
  const msg = String(err instanceof Error ? err.message : err || '').toLowerCase();
  return (
    msg.includes('contextwindowcompression') ||
    msg.includes('context_window_compression') ||
    msg.includes('slidingwindow') ||
    msg.includes('unknown name') ||
    msg.includes('invalid_argument') ||
    msg.includes('(1007') ||
    msg.includes('(1008')
  );
}

async function connectGeminiModel({
  candidateModel,
  apiKey,
  setup,
  fetchFn,
  createWebSocket,
  cachedHeadlinesText,
  disableCompression = false,
}) {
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
        gws.send(
          JSON.stringify(
            buildGeminiSetupPayload(candidateModel, setup, {
              cachedHeadlinesText,
              disableCompression,
            })
          )
        );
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
        resolve({
          socket: gws,
          model: candidateModel,
          setupEventText: rawText,
          preBuffered,
          resumed: Boolean(typeof setup?.resumptionHandle === 'string' && setup.resumptionHandle.trim()),
        });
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
      let sessionUsageDateIst = null;
      let lastErrorMessage = null;
      let fallbackDepth = 0;
      let clientReconnectCount = 0;
      let pendingClientCloseReason = null;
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
          disconnectReason,
        });

        const baseHeaders = {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        };

        if (metrics.secondsUsed > 0 && activeModel) {
          await fetchFn(`${supabaseUrl}/rest/v1/rpc/flush_live_audio_usage`, {
            method: 'POST',
            headers: baseHeaders,
            body: JSON.stringify({
              p_user_id: authenticatedUserId,
              p_minutes_used: metrics.minutesUsed,
              p_seconds_used: metrics.secondsUsed,
              p_input_tokens: metrics.inputTokens,
              p_output_tokens: metrics.outputTokens,
              ...(sessionUsageDateIst ? { p_usage_date: sessionUsageDateIst } : {}),
            }),
          }).catch((err) => console.error('[MindFlow CF Proxy] flush_live_audio_usage failed:', err));
        }

        const isPreGeminiReject = PRE_GEMINI_REJECT_REASONS.has(String(disconnectReason || ''));
        const loggedModel = activeModel
          ? activeModel
          : isPreGeminiReject
            ? 'none'
            : configuredFallbackChain[0] || DEFAULT_LIVE_MODEL_CHAIN[0];
        const loggedErrorType = activeModel ? null : String(disconnectReason || 'error');
        const loggedErrorMessage = activeModel
          ? null
          : lastErrorMessage
            ? String(lastErrorMessage).slice(0, 500)
            : String(disconnectReason || 'Live session failed');

        await fetchFn(`${supabaseUrl}/rest/v1/ai_request_logs`, {
          method: 'POST',
          headers: {
            ...baseHeaders,
            Prefer: 'return=minimal',
          },
          body: JSON.stringify({
            user_id: authenticatedUserId,
            feature: 'live_talk',
            provider: isPreGeminiReject ? 'mindflow_quota' : 'google',
            model: loggedModel,
            latency_ms: metrics.latencyMs,
            session_duration_ms: metrics.durationMs,
            audio_input_bytes: audioInputBytes,
            audio_output_bytes: audioOutputBytes,
            input_tokens: metrics.inputTokens,
            output_tokens: metrics.outputTokens,
            disconnect_reason: disconnectReason,
            error_type: loggedErrorType,
            error_message: loggedErrorMessage,
            fallback_depth: fallbackDepth,
            reconnect_count: clientReconnectCount,
            session_success: Boolean(activeModel),
            request_type: 'live_audio',
            response_status: activeModel ? 'closed' : 'error',
          }),
        }).catch((err) => console.error('[MindFlow CF Proxy] ai_request_logs insert failed:', err));
      };

      let authTimeout = null;
      let maxDurationTimeout = null;
      let quotaWarningTimeout = null;
      let rolloverWarningTimeout = null;

      const teardownSession = (reason, notifyClient = false, code = 1000, detail = '') => {
        if (sessionClosed) return;
        sessionClosed = true;
        clearTimeout(authTimeout);
        clearTimeout(maxDurationTimeout);
        clearTimeout(quotaWarningTimeout);
        clearTimeout(rolloverWarningTimeout);
        if (detail && !activeModel) {
          lastErrorMessage = detail;
        }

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

          const requestedThinking = sanitizeThinkingMode(msg.setup?.thinkingMode);
          const [quotaResp, featureResp, prefetchedHeadlines] = await Promise.all([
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
            requestedThinking !== 'off'
              ? fetchTopIndiaHeadlines(fetchFn).catch(() => [])
              : Promise.resolve([]),
          ]);
          const cachedHeadlinesText = formatCachedHeadlinesBlock(prefetchedHeadlines, 5);

          const remainingSeconds =
            typeof quotaResp.json?.remaining_seconds === 'number'
              ? Math.max(0, Math.floor(quotaResp.json.remaining_seconds))
              : typeof quotaResp.json?.remaining_minutes === 'number'
                ? Math.max(0, Math.floor(quotaResp.json.remaining_minutes) * 60)
                : quotaResp.json?.allowed
                  ? 60
                  : 0;
          const remainingMinutes = Math.ceil(remainingSeconds / 60);
          const dailyLimitSeconds =
            typeof quotaResp.json?.daily_limit_seconds === 'number'
              ? quotaResp.json.daily_limit_seconds
              : null;
          const usedSeconds =
            typeof quotaResp.json?.used_seconds === 'number'
              ? quotaResp.json.used_seconds
              : null;
          const resetAt =
            typeof quotaResp.json?.reset_at === 'string' ? quotaResp.json.reset_at : null;
          const quotaTier =
            typeof quotaResp.json?.tier === 'string' ? quotaResp.json.tier : 'free';
          const isStaffTier = Boolean(quotaResp.json?.is_staff_tier);
          if (typeof quotaResp.json?.usage_date_ist === 'string') {
            sessionUsageDateIst = quotaResp.json.usage_date_ist;
          }

          if (!quotaResp.ok || remainingSeconds <= 0) {
            const rpcMessage = String(quotaResp.json?.message || quotaResp.text || '');
            const isKillSwitch = rpcMessage.includes('kill_switch_active');
            const isWeeklyLimit = rpcMessage.includes('weekly_quota_exceeded');
            const errorCode = isKillSwitch
              ? 'feature_disabled'
              : isWeeklyLimit
                ? 'weekly_quota_exceeded'
                : 'quota_exceeded';
            const errorMsg = isKillSwitch
              ? 'Live AI Talk is currently disabled by administrator.'
              : isWeeklyLimit
                ? 'Weekly voice chat limit reached.'
                : 'Daily voice chat limit reached.';
            lastErrorMessage = errorMsg;
            sendJson(serverSocket, {
              type: 'error',
              code: errorCode,
              error: errorMsg,
              remaining_seconds: 0,
              reset_at: resetAt,
            });
            teardownSession(errorCode, false, 4003, errorMsg);
            return;
          }

          const featureRow = Array.isArray(featureResp.json) ? featureResp.json[0] : null;
          if (featureRow && featureRow.is_enabled === false) {
            const errorMsg = 'Live AI Talk is currently disabled by administrator.';
            lastErrorMessage = errorMsg;
            sendJson(serverSocket, {
              type: 'error',
              code: 'feature_disabled',
              error: errorMsg,
              remaining_seconds: remainingSeconds,
              reset_at: resetAt,
            });
            teardownSession('feature_disabled', false, 4003, 'Feature disabled');
            return;
          }

          const baseChain = parseModelChain(featureRow?.model_chain ?? env?.DEFAULT_MODEL_CHAIN);
          const modelChain = resolveEffectiveModelChain(baseChain, msg.setup?.preferredModel);
          configuredFallbackChain = modelChain;
          clientReconnectCount = Math.min(
            50,
            Math.max(0, Math.floor(Number(msg.setup?.reconnectCount) || 0))
          );

          const hasInitialHandle = Boolean(
            typeof msg.setup?.resumptionHandle === 'string' && msg.setup.resumptionHandle.trim()
          );
          const failures = [];
          let connected = null;

          for (const candidateModel of modelChain) {
            if (sessionClosed) break;
            let disableCompressionForCandidate = false;
            try {
              connected = await connectGeminiModel({
                candidateModel,
                apiKey: geminiApiKey,
                setup: msg.setup,
                fetchFn,
                createWebSocket,
                cachedHeadlinesText,
                disableCompression: disableCompressionForCandidate,
              });
              break;
            } catch (err) {
              const firstErr = err instanceof Error ? err.message : String(err);
              if (isCompressionRejectionError(err)) {
                disableCompressionForCandidate = true;
                try {
                  connected = await connectGeminiModel({
                    candidateModel,
                    apiKey: geminiApiKey,
                    setup: msg.setup,
                    fetchFn,
                    createWebSocket,
                    cachedHeadlinesText,
                    disableCompression: true,
                  });
                  break;
                } catch (retryCompErr) {
                  failures.push(retryCompErr instanceof Error ? retryCompErr.message : String(retryCompErr));
                }
              }
              if (!connected && hasInitialHandle && !sessionClosed) {
                try {
                  connected = await connectGeminiModel({
                    candidateModel,
                    apiKey: geminiApiKey,
                    setup: { ...(msg.setup || {}), resumptionHandle: undefined },
                    fetchFn,
                    createWebSocket,
                    cachedHeadlinesText,
                    disableCompression: disableCompressionForCandidate,
                  });
                  break;
                } catch (retryHandleErr) {
                  failures.push(
                    retryHandleErr instanceof Error ? retryHandleErr.message : String(retryHandleErr)
                  );
                  continue;
                }
              }
              if (!isCompressionRejectionError(err)) {
                failures.push(firstErr);
              }
            }
          }
          fallbackDepth = connected
            ? Math.max(0, modelChain.indexOf(connected.model))
            : failures.length;

          if (sessionClosed) {
            if (connected?.socket) safeClose(connected.socket, 1000, 'client_closed');
            return;
          }

          if (!connected) {
            const detail = failures.join(' | ').slice(0, 320);
            lastErrorMessage = detail || 'connection failed';
            sendJson(serverSocket, {
              type: 'error',
              code: 'gemini_handshake_failed',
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

          // Cap active session duration precisely to remaining daily/weekly quota (<=20 min hop ceiling)
          // and send proactive rollover_soon at 18 min when quota still remains so the client rolls over seamlessly.
          clearTimeout(maxDurationTimeout);
          clearTimeout(quotaWarningTimeout);
          clearTimeout(rolloverWarningTimeout);
          const effectiveMaxDurationMs = computeEffectiveMaxDurationMs(remainingSeconds);
          const cappedByQuota = remainingSeconds * 1000 < MAX_SESSION_DURATION_MS;
          if (effectiveMaxDurationMs > 65000 && cappedByQuota) {
            quotaWarningTimeout = setTimeout(() => {
              if (!sessionClosed) {
                sendJson(serverSocket, {
                  type: 'system',
                  status: 'quota_warning',
                  remaining_seconds: 60,
                  reset_at: resetAt,
                });
              }
            }, effectiveMaxDurationMs - 60000);
          } else if (!cappedByQuota && effectiveMaxDurationMs > PROACTIVE_ROLLOVER_MS) {
            rolloverWarningTimeout = setTimeout(() => {
              if (!sessionClosed) {
                sendJson(serverSocket, {
                  type: 'system',
                  status: 'rollover_soon',
                  seconds_remaining: Math.max(
                    30,
                    Math.round((effectiveMaxDurationMs - PROACTIVE_ROLLOVER_MS) / 1000)
                  ),
                  reason: 'hop_rollover',
                });
              }
            }, PROACTIVE_ROLLOVER_MS);
          }
          maxDurationTimeout = setTimeout(() => {
            if (cappedByQuota) {
              teardownSession(
                'quota_exceeded',
                true,
                4003,
                'Daily voice chat limit reached.'
              );
            } else {
              teardownSession(
                'max_session_duration',
                true,
                1000,
                'Maximum 20-minute live session reached.'
              );
            }
          }, effectiveMaxDurationMs);

          const handleSearchToolCalls = async (functionCalls) => {
            for (const call of functionCalls) {
              if (!call || call.name !== SEARCH_TOOL_DECLARATION.name) continue;
              const query = String(call.args?.query || 'India news today').trim();
              sendJson(serverSocket, {
                type: 'tool_status',
                name: call.name,
                status: 'searching',
                query,
              });
              try {
                const result = await fetchLiveNewsAndFacts(query, fetchFn);
                if (!sessionClosed && geminiSocket && geminiSocket.readyState === WebSocket.OPEN) {
                  geminiSocket.send(
                    JSON.stringify({
                      toolResponse: {
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: { result },
                            scheduling: 'WHEN_IDLE',
                          },
                        ],
                      },
                    })
                  );
                }
              } catch (err) {
                if (!sessionClosed && geminiSocket && geminiSocket.readyState === WebSocket.OPEN) {
                  geminiSocket.send(
                    JSON.stringify({
                      toolResponse: {
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: {
                              result: `Search temporarily unavailable (${err instanceof Error ? err.message : 'error'}). Answer with verified knowledge and mention live updates could not be fetched.`,
                            },
                            scheduling: 'WHEN_IDLE',
                          },
                        ],
                      },
                    })
                  );
                }
              } finally {
                sendJson(serverSocket, {
                  type: 'tool_status',
                  name: call.name,
                  status: 'done',
                });
              }
            }
          };

          const forwardGeminiFrame = (rawText) => {
            let parsed = null;
            try {
              parsed = JSON.parse(rawText);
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

            if (Array.isArray(parsed?.toolCall?.functionCalls) && parsed.toolCall.functionCalls.length > 0) {
              const serverSearchCalls = [];
              const clientForwardedCalls = [];
              for (const fc of parsed.toolCall.functionCalls) {
                if (fc?.name === SEARCH_TOOL_DECLARATION.name) {
                  serverSearchCalls.push(fc);
                } else if (
                  fc?.name === VIVA_TOOL_DECLARATION.name ||
                  fc?.name === END_CALL_TOOL_DECLARATION.name
                ) {
                  clientForwardedCalls.push(fc);
                }
              }
              if (serverSearchCalls.length > 0) {
                // Non-blocking background execution: never stalls the live audio relay loop!
                scheduleBackground(handleSearchToolCalls(serverSearchCalls));
              }
              for (const fc of clientForwardedCalls) {
                sendJson(serverSocket, {
                  type: 'client_tool_call',
                  id: String(fc.id || ''),
                  name: fc.name,
                  args: fc.args && typeof fc.args === 'object' ? fc.args : {},
                });
              }
              if (serverSearchCalls.length > 0 || clientForwardedCalls.length > 0) {
                return;
              }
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
            resumed: Boolean(connected.resumed),
            remaining_minutes: remainingMinutes,
            remaining_seconds: remainingSeconds,
            daily_limit_seconds: dailyLimitSeconds,
            used_seconds: usedSeconds,
            reset_at: resetAt,
            tier: quotaTier,
            is_staff_tier: isStaffTier,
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

        if (msg?.type === 'close_intent') {
          if (typeof msg.reason === 'string' && ALLOWED_CLIENT_CLOSE_REASONS.has(msg.reason)) {
            pendingClientCloseReason = msg.reason;
          }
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
        const closeReason = pendingClientCloseReason || event?.reason || 'client_closed';
        teardownSession(closeReason, false, event?.code || 1000);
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
