# MindFlow Live Handover (`CURRENT_HANDOVER.md`)

> **READ THIS FIRST (`GEMINI.md` Step 1).** This file is the live single-source baton for the next autonomous session (`DEC-0044`: strictly `< 10 KB`). Do NOT load archived dossiers in `docs/versions/` unless specifically investigating an incident.

---

## 1. Current Verified Baseline
- **Active Released Version:** **`v1.0.386.6`** (`package.json` = `"1.0.386.6"`, `package-lock.json` = `"1.0.386.6"`, Android `versionCode 34` / `versionName "1.34"`, branch `feat/v1.0.386.6-live-talk-cloudflare-proxy`).
- **Timestamp:** `08 December 2026, 12:20 PM IST`
- **Active Roadmap Position:**
  - `Step 6E` (`v1.0.386.5`) = `[x] DONE`
  - `Step 6F` (`v1.0.386.6` — Live AI Cloudflare Worker Edge Proxy `<1s` Cold Start, Fixed Render Backup Proxy, `ping`/`pong`/`auth` Frame Isolation, Cross-Realm `ArrayBuffer`/`Blob` Frame Decoding, `16kHz`/`24kHz` Barge-In Audio Pipeline, `<AITalkSummary />` Hang-Up Fix, & Super-Admin `Live AI` Backend Switcher + Dynamic `model_chain` Control) = **`[x] DONE`**
  - **NEXT Target (`Step 7` / `v1.0.387`):** Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification (`AdminTestSeriesDashboard` / `AdminFinancialsPage`, `user_course_entitlements` / `payments` / `questions` RLS stress tests, idempotent UPI / Razorpay verification retry UX) + apply queued remote SQL `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` & deploy hardened `chat-ai` / `ask-ai-tutor` Edge Functions if still pending.
- **Verification Status on `v1.0.386.6`:**
  - `tsc --noEmit`: `0` errors
  - Vitest (`--run --pool=forks --maxWorkers=1`): `78/78` files, `543/543` tests passed (incl. `liveTalkProxyAndAudio.test.ts` `6/6` & `environmentAndConfig.test.ts` `4/4`)
  - `vite build`: `0` errors (`5,597` modules, `218` precache entries / `5755.07 KiB`)
  - Live Cloudflare Worker (`wss://mindflow-live-proxy.dhiraja129.workers.dev`): deployed & verified (`hasSecrets: true`, edge `SIN`, `201 ms` warm `/health`)
  - Live Chrome DevTools E2E: Admin `Live AI` `/health` (`729 ms`), `app_ui_config` persisted (`version: 8`), `#/ai/talk?crew=milo` `ws_open` `533 ms` -> `gemini-4-live` `setupComplete` `2,675 ms` -> `2` turns + `2x` `ping->pong` over `27.3s` with `0` drops & `ai_request_logs.latency_ms = 2008`.

---

## 2. Workstation & Safety Guardrails
- **Multi-Slot Architecture:** Slot 1 (`main` host) runs on port `3000`; Worker 1 on `3001`; Worker 2 on `3002`. Never checkout `main` inside worker worktrees.
- **Pre-Existing Untouched User Working-Tree Paths:** `docs/prompts/mock_series_cover_template.md` and `.agents/skills/question-image-ritual/` may exist locally uncommitted — **NEVER run `git add .`**; always stage explicit file paths!
- **Windows Shell:** PowerShell 5.1 only — use `;` (never `&&`), `npm.cmd`/`npx.cmd`, and `Get-ChildItem ... | Select-String` instead of `rg`.
- **Supabase Project:** `GK LLM` (`sjcfagpjstbfxuiwhlps`). Migration `20261208000000_live_talk_admin_rls_and_models.sql` is applied live; note `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` from `v1.0.386.5` may still need remote check before Step 7.
- **Render Manual Redeploy Note:** `live-proxy-server/src/index.js` is fixed in Git, and needs manual deploy on Render Dashboard if using Render as active backup.
- **`npm version` Semver Quirk:** Edit `"version"` cleanly inside `package.json` & `package-lock.json` directly.

---

## 3. Critical Active Invariants (DO NOT BREAK)
- **`DEC-0069` (Latest `v1.0.386.6`):**
  - Never forward internal `{ type: 'ping' | 'pong' | 'auth' }` frames to Gemini `BidiGenerateContent`; always gate client `connected` on Gemini `setupComplete` (decoding `string`, `ArrayBuffer`, & `Blob`).
  - Keep `check_live_audio_quota` parsed via `remaining_minutes` + PostgREST RPC exceptions (`quota_exceeded` / `kill_switch_active`), and always write `NOT NULL` `latency_ms` on `ai_request_logs`.
  - Keep `resolveLiveProxyUrl(app_ui_config.dashboard.liveTalk, RUNTIME_CONFIG.LIVE_PROXY_URL)` routing deterministically (`Cloudflare Edge` default; no silent 50s fallback to Render) and keep `https://*.workers.dev wss://*.workers.dev` allowed alongside Render in `index.html` CSP `connect-src`.
  - Pass persona `voiceName`, `systemInstruction`, and `resumptionHandle` inside `setup` (never `[Voice: ...]` user text turns), keep `downsampleTo16kHz()` capture guard & split `24kHz` gapless `nextStartTime` playback with `interrupted` queue flush, and preserve `<AITalkSummary />` hang-up transitions.
  - Keep `<LiveTalkConfigPanel />` (`Live AI` tab in `AppConfigHub`) & Admin `UPDATE` RLS on `ai_feature_config`; keep all Gemini/Supabase `service_role` keys server-side (`no Path A`).
- **`DEC-0068` (`v1.0.386.5`):** Keep `CrewAvatar3D` lazy-loaded (`CrewAvatarStage`), `'/ai'` in `isHeaderHiddenRoute`, `AudioWorkletNode` + ref-read `audioVolumeRef`, lazy `jsPDF`/`html2canvas`, `_shared/securityGuard.ts`, and `MindFlowSecurityPlugin` scoped to paid mocks/solutions.
- **`DEC-0063`–`DEC-0067`:** Keep 3-tier `MindFlowDB` entitlement SWR, instant local pause + `MockOnboardingOverlay`, unified `useSettingsStore`, `useLearningTimer` refs, and `showAdminUpload={false}` on student views.

---

## 4. Next Session Execution Brief (`Step 7` / `v1.0.387`)
1. Merge/sync `v1.0.386.6` PR to `main` (and optionally push/redeploy `live-proxy-server` on Render Dashboard so the backup server has the same code fixes live).
2. Verify whether `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` and hardened `chat-ai`/`ask-ai-tutor` Edge Functions are live on `sjcfagpjstbfxuiwhlps`.
3. Execute **Step 7 (`v1.0.387`)**: Admin enrollment & pricing diagnostic tools (`LOOKUP_STUDENT_FOR_ENROLLMENT` by `MIND-*`, extend/revoke diagnostics, bulk course/demo controls), Supabase RLS & locked-question penetration stress tests (`user_course_entitlements`, `payments`, `questions`, `mock_test_attempts`), and idempotent mobile UPI / Razorpay verification retry UX in `CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, and `entitlementsAndPayments.ts`.

---

## 5. Copy-Paste Starter Prompt for Next Chat
```text
Read docs/handovers/CURRENT_HANDOVER.md, docs/DECISIONS_MASTER.md, and docs/blueprint/v2.0_blueprint.md.
Baseline is verified v1.0.386.6 (Step 6F done: Stateless Cloudflare Worker Edge Proxy live with 533ms WS open, Render backup fixes, ping/Blob/setupComplete & audio/AITalkSummary fixes, and Super-Admin Live AI tab + dynamic model_chain verified).
Let's plan Step 7 (v1.0.387) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification — confirm we're synced on main and highlight any Circuit Breakers before editing.
```
