# Live Talk Architecture & Cross-App Reuse Blueprint (Cloudflare Edge + Gemini Live + Supabase)

> **Purpose:** Reusable engineering blueprint for adding low-latency, bidirectional **Live Audio Talk** (Gemini Multimodal Live API `BidiGenerateContent`) to **other apps** using a shared **Cloudflare account** (`<your-cloudflare-subdomain>`).
> **Reference Implementation:** MindFlow `v1.0.386.6` ([`cloudflare-live-proxy/src/workerCore.js`](../../cloudflare-live-proxy/src/workerCore.js), [`src/features/ai/live/LiveConnection.ts`](../../src/features/ai/live/LiveConnection.ts), [`src/features/ai/live/useLiveSession.ts`](../../src/features/ai/live/useLiveSession.ts)).
> **Security Policy:** **Zero secrets** are stored in code or documentation. All API keys and service-role tokens live exclusively as Cloudflare Worker Secrets (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`).

---

## 1. End-to-End Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│ Client App (Web / PWA / Capacitor Android)                              │
│  • Capture: AudioContext (16kHz target + downsampleTo16kHz)             │
│             + AudioWorkletNode -> Int16 PCM -> base64 chunks            │
│  • Playback: Separate AudioContext (24kHz) + gapless nextStartTime      │
│  • Control: { type: 'auth', token, setup } + 15s { type: 'ping' }       │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ wss://<worker>.<your-cloudflare-subdomain>.workers.dev
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Cloudflare Edge Worker (Stateless WebSocket Proxy)                      │
│  • Edge cold start: < 1s (no 45–60s Render sleep stall)                 │
│  • Verifies Supabase JWT (/auth/v1/user)                                │
│  • Checks quota via RPC: check_live_audio_quota(p_user_id)              │
│  • Fetches dynamic model_chain from ai_feature_config                   │
│  • Intercepts { type: 'ping' } -> replies { type: 'pong' } (never sent  │
│    to Gemini!)                                                          │
│  • Opens outbound WSS to Gemini BidiGenerateContent + model failover    │
│  • Decodes string / ArrayBuffer / Uint8Array / Blob frames              │
│  • On close: ctx.waitUntil() flushes usage + latency_ms to Supabase     │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ wss://generativelanguage.googleapis.com
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Google Gemini Live API (BidiGenerateContent)                            │
│  • Model chain: gemini-4-live -> gemini-2.5-flash-native-audio-...      │
│                 -> gemini-3.8-live                                      │
│  • Waits for setupComplete before streaming client audio/content        │
│  • Supports sessionResumptionUpdate.newHandle & interrupted barge-in    │
└─────────────────────────────────────────────────────────────────────────┘
```

### Why Cloudflare Stateless Worker Proxy (Over Alternatives)
1. **Why not Direct Client Ephemeral Tokens?**
   - Exposes upstream session orchestration directly to clients and cannot enforce server-side per-minute quota (`check_live_audio_quota`), kill switches (`kill_switch_active`), dynamic `model_chain` fallback, or exact server-side billing/telemetry (`flush_live_audio_usage`, `ai_request_logs`).
2. **Why not Render Free Tier Alone?**
   - Render Free Tier sleeps after 15 minutes of inactivity, causing `48s+` (`Stalled`) cold starts on the first WebSocket upgrade. Render (`live-proxy-server/src/index.js`) is kept as a warm-capable backup backend toggled from Super Admin.
3. **Why not Supabase Edge Functions for Long Live Audio?**
   - Edge Functions have strict request execution ceilings unsuitable for 15–20 minute continuous bidirectional audio WebSocket streams.

---

## 2. Reusing the Same Cloudflare Account Across Multiple Apps

Your Cloudflare account (`<your-cloudflare-account>`, `<YOUR_CLOUDFLARE_ACCOUNT_ID>`, `workers.dev` subdomain `<your-cloudflare-subdomain>`) can power multiple apps in two ways:

| Option | When to Choose | Endpoint Pattern | Shared Quota |
| :--- | :--- | :--- | :--- |
| **Option A: Deploy a Separate Worker per App (Recommended)** | The other app has its **own Supabase project**, its **own Gemini API key**, or its **own rate-limit/persona rules**. | `wss://<app-name>-live-proxy.<your-cloudflare-subdomain>.workers.dev` | Shares account-wide `100,000 req/day` Free Plan allowance. |
| **Option B: Share `mindflow-live-proxy`** | The other app uses the **exact same Supabase Auth & DB**, quota table, and `GEMINI_API_KEY`. | `wss://mindflow-live-proxy.<your-cloudflare-subdomain>.workers.dev` | Shares both requests and upstream Gemini RPM/TPM quota. |

> **Recommendation:** Use **Option A** for any separate product/app so each app gets isolated `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and independent observability logs, while still staying under **one Cloudflare account** at **$0/month** on the Free Plan.

---

## 3. Cloudflare Workers Free Plan Limits & Deploy Rules

Verified production limits and operational invariants for this architecture:
- **Daily Request Quota:** `100,000` requests/day across the account. Crucially, **1 entire live audio call = 1 HTTP WebSocket Upgrade request** (subsequent WebSocket audio frames do **not** count as new HTTP requests).
- **CPU Budget:** `10 ms` CPU time evaluated **per WebSocket message event invocation** (not cumulative across the whole 15-minute call). Keep per-frame JSON/binary forwarding lightweight.
- **Session Grace & Cleanup:** Up to `20 min` runtime deploy grace period; `30s` `ctx.waitUntil(...)` envelope after WebSocket `close` to reliably flush usage and telemetry to Supabase.
- **CRITICAL Deploy Rule (`keep_bindings`):** When updating Worker code via Cloudflare API or Wrangler, **preserve secret bindings** (`keep_bindings: ["secret_text"]` in API deploys) so `GEMINI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are never wiped.
- **Observability:** Enable `observability.enabled: true` and `traces.enabled: true` in `wrangler.jsonc` ([`cloudflare-live-proxy/wrangler.jsonc`](../../cloudflare-live-proxy/wrangler.jsonc)).

---

## 4. Step-by-Step Setup for a New App (Option A)

### Step 1: Prepare Supabase Schema & RPCs (If Using a Separate Supabase Project)
Your new app's Supabase database needs:
1. **`public.ai_feature_config`** — Stores `live_talk` configuration including `model_chain` (ordered JSON array of Gemini Live model IDs) and admin `UPDATE` RLS policy for live model switching.
   - Reference migration: [`supabase/migrations/20261208000000_live_talk_admin_rls_and_models.sql`](../../supabase/migrations/20261208000000_live_talk_admin_rls_and_models.sql).
2. **`public.ai_user_usage_daily`** — Tracks per-user daily `request_count` / minutes consumed.
3. **`public.ai_request_logs`** — Logs each session (`latency_ms integer NOT NULL`, model used, status).
4. **RPC `check_live_audio_quota(p_user_id uuid)`** — Called right after Supabase JWT verification (`/auth/v1/user`). Returns `{ remaining_minutes, is_premium }` or raises `'quota_exceeded'` / `'kill_switch_active'`.
5. **RPC `flush_live_audio_usage(p_user_id uuid, p_minutes_used integer, p_input_tokens integer, p_output_tokens integer)`** — Called inside `ctx.waitUntil()` on session close to record billed minutes and token counts.

### Step 2: Copy & Configure the Worker Directory
Copy [`cloudflare-live-proxy/`](../../cloudflare-live-proxy/src/workerCore.js) into your new app repository (e.g. `cloudflare-live-proxy/`):
- [`cloudflare-live-proxy/wrangler.jsonc`](../../cloudflare-live-proxy/wrangler.jsonc):
  - Change `"name"` from `"mindflow-live-proxy"` to `"<your-app>-live-proxy"`.
  - Keep `"main": "src/index.js"`, `"compatibility_date": "2026-12-01"`, `"workers_dev": true`.
  - Update `"vars"`:
    - `SUPABASE_URL`: `"https://<your-project-ref>.supabase.co"`
    - `DEFAULT_MODEL_CHAIN`: `"gemini-4-live,gemini-2.5-flash-native-audio-preview-12-2025,gemini-3.8-live"`
- [`cloudflare-live-proxy/src/index.js`](../../cloudflare-live-proxy/src/index.js):
  - Imports `{ waitUntil }` from `'cloudflare:workers'` and exports `createLiveProxyHandler({ waitUntil })`.
- [`cloudflare-live-proxy/src/workerCore.js`](../../cloudflare-live-proxy/src/workerCore.js):
  - Reusable stateless proxy handler (`GET /health`, `WebSocketPair`, Supabase auth + quota check, Gemini `BidiGenerateContent` model failover, binary frame decoding, `waitUntil` telemetry flush).

### Step 3: Deploy & Provision Secrets on Cloudflare
Authenticate Wrangler against your Cloudflare account (`<your-cloudflare-subdomain>`), deploy, and set the two secrets (never commit these to git):
```powershell
cd cloudflare-live-proxy
npx wrangler deploy
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
```
Verify the deployed Worker health endpoint:
```text
GET https://<your-app>-live-proxy.<your-cloudflare-subdomain>.workers.dev/health
```
Expected response includes `"ok": true`, `"hasSecrets": true`, and the serving Cloudflare edge colo (e.g. `"SIN"`).

### Step 4: Wire the Client App
Use MindFlow's client modules as your exact template:
1. **CSP (`index.html`)** — Allow `wss://*.workers.dev` and `https://*.workers.dev` in `connect-src` ([`index.html`](../../index.html#L1-L20)).
2. **WebSocket Client ([`LiveConnection.ts`](../../src/features/ai/live/LiveConnection.ts))**:
   - On `open`, send `{ type: 'auth', token: supabaseAccessToken, setup }` (including persona/system instruction and voice).
   - Send `{ type: 'ping' }` every `15s` and ignore incoming `{ type: 'pong' }` frames.
   - Gate mic/content streaming until `{ type: 'system', status: 'connected' }` (which the proxy emits only after Gemini returns `setupComplete`).
3. **Audio Capture & Playback ([`useLiveSession.ts`](../../src/features/ai/live/useLiveSession.ts))**:
   - **Capture (`16kHz`):** Request `AudioContext({ sampleRate: 16000 })`, attach `AudioWorkletNode`, and always pass frames through `downsampleTo16kHz()` in case mobile/Bluetooth hardware forces `44.1kHz` or `48kHz`.
   - **Playback (`24kHz`):** Use a **dedicated** `24000Hz` `AudioContext` (`playbackCtxRef`) with gapless `nextStartTime` scheduling (`AudioBufferSourceNode`).
   - **Barge-in (`interrupted`):** On `serverContent.interrupted`, stop all queued playback nodes immediately and reset `nextStartTime` so the AI stops talking the instant the user interrupts.
   - **Resumption:** Track `sessionResumptionUpdate.newHandle` for seamless reconnects.
4. **Remote Failover Config (Optional, Recommended):**
   - Mirror [`useAppConfigStore.ts`](../../src/stores/useAppConfigStore.ts) (`normalizeLiveProxyWsUrl`, `resolveLiveProxyHealthUrl`, `resolveLiveProxyUrl`) and [`LiveTalkConfigPanel.tsx`](../../src/features/admin/app-config/components/LiveTalkConfigPanel.tsx) so you can switch proxy URLs or Gemini `model_chain` live from Super Admin without rebuilding web or APK binaries.

---

## 5. Verified Pitfalls Checklist (Lessons Learned in MindFlow `v1.0.386.6`)

| # | Bug / Trap | Root Cause | Required Fix |
| :--- | :--- | :--- | :--- |
| 1 | **Gemini drops connection after 15s (`gemini_closed`)** | Client sends `{"type":"ping"}` every 15s; proxy only blocked `pong` and forwarded `ping` to Gemini, which rejected the unknown schema. | Intercept **both** `ping` and `pong` (and `auth`) in `isInternalControlMessage()` inside the proxy; reply `{"type":"pong"}` directly. |
| 2 | **`48.57s` cold-start stall** | Render Free Tier sleeps after 15 min idle. | Use Cloudflare Workers as primary (`< 1s` edge start); keep Render only as admin-toggleable backup. |
| 3 | **Proxy drops or corrupts Gemini replies** | Gemini `BidiGenerateContent` sends binary WebSocket frames (`ArrayBuffer`/`Blob`), not always UTF-8 strings. | Set `gws.binaryType = 'arraybuffer'` and decode `string`, `ArrayBuffer`, `ArrayBuffer.isView`, and `Blob` via `decodeMessageTextAsync()`. |
| 4 | **`auth_timeout` during model failover** | `AUTH_TIMEOUT_MS` was cleared only after Gemini `setupComplete`, causing timeouts if the first model in `model_chain` failed over. | Clear `authTimeout` immediately upon receiving valid `{ type: 'auth' }` before entering the model failover loop. |
| 5 | **Gemini setup rejected on `gemini-4-live`** | Sending `thinking_budget` or `XHIGH` config to `gemini-4-live`. | Do **not** include `thinking_budget` / `XHIGH` in `buildGeminiSetupPayload()` for `gemini-4-live`. |
| 6 | **Audio distortion / Bluetooth chipmunk sound** | Mobile/Bluetooth `AudioContext` ignores `{ sampleRate: 16000 }` and captures at `44.1kHz`/`48kHz`; single context or unscheduled playback glitches. | Always run `downsampleTo16kHz()` before Int16 PCM encoding, and isolate `24kHz` gapless `nextStartTime` playback in a separate `AudioContext`. |
| 7 | **30s silent mic trap on upstream close** | Old `RECONNECT_WINDOW_MS` held client open for 30s while Gemini was already closed. | Emit `{ type: 'system', status: 'closed', reason: 'gemini_closed' }` immediately on unrecoverable upstream close. |
