# MindFlow Live Handover (`CURRENT_HANDOVER.md`)

> **READ THIS FIRST (`GEMINI.md` Step 1).** This file is the live single-source baton for the next autonomous session (`DEC-0044`: strictly `< 10 KB`). Do NOT load archived dossiers in `docs/versions/` unless specifically investigating an incident.

---

## 1. Current Verified Baseline
- **Active Released Version:** **`v1.0.386.7`** (`package.json` = `"1.0.386.7"`, `package-lock.json` = `"1.0.386.7"`, Android `versionCode 35` / `versionName "1.35"`, branch `feat/v1.0.386.7-mindy-3d-avatar-stage`).
- **Timestamp:** `08 December 2026, 11:25 PM IST`
- **Active Roadmap Position:**
  - `Step 6F` (`v1.0.386.6`) = `[x] DONE`
  - `Step 6G` (`v1.0.386.7` — Unified Cute Articulated 3D **`Mindy`** Companion Bot, Deep Radial-Alpha 3D Studio Floor + Ground Choreography (`wave`/`hop`/`spin`/`flip` + Drag-Orbit/Tap), Strict AI-Only Mouth Isolation, NotebookLM-Style 3-Strand `HarmonicStringVisualizer`, Mindy-Wide 9-Step Onboarding + Legacy Guard + `app_ui_config` v9 Sync, & Android `versionCode 35`) = **`[x] DONE`**
  - **NEXT Target (`Step 7` / `v1.0.387`):** Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification (`AdminTestSeriesDashboard` / `AdminFinancialsPage`, `user_course_entitlements` / `payments` / `questions` RLS stress tests, idempotent UPI / Razorpay verification retry UX) + apply queued remote SQL `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` & deploy hardened `chat-ai` / `ask-ai-tutor` Edge Functions if still pending.
- **Verification Status on `v1.0.386.7`:**
  - `tsc --noEmit`: `0` errors
  - Vitest (`--run --pool=forks --maxWorkers=1`): `79/79` files, `547/547` tests passed (incl. `v10386_5_sotaElevation.test.tsx` `8/8`, `v10386_7_mindyStageAndOnboarding.test.tsx` `4/4`, `v1_0_385_8_2_5_googleLoginAndAuthAudit.test.tsx` `8/8`)
  - `vite build`: `0` errors (`5,598` modules, `218` precache entries / `5763.67 KiB`, `CrewAvatar3D` split cleanly at `516.33 kB` / `131.55 kB` gzip)
  - Live Supabase `public.app_ui_config`: `id=1` updated to `version: 9` (`branding.onboarding` = `Mindy`, `dashboard.liveTalk` = `Cloudflare Edge` preserved)
  - Live Chrome DevTools MCP (`Desktop 1280x637` & `Mobile 390x844`): `#/ai/talk` borderless 3D stage + strings + CTA above fold, all 9 steps of `#/onboarding?preview=1`, `#/ai`, and `#/dashboard` verified with `0` console errors & `0px` horizontal overflow.

---

## 2. Workstation & Safety Guardrails
- **Multi-Slot Architecture:** Slot 1 (`main` host) runs on port `3000`; Worker 1 on `3001`; Worker 2 on `3002`. Never checkout `main` inside worker worktrees.
- **Pre-Existing Untouched User Working-Tree Paths:** `docs/prompts/mock_series_cover_template.md`, `.agents/skills/question-image-ritual/`, and `docs/guides/` may exist locally uncommitted — **NEVER run `git add .`**; always stage explicit file paths!
- **Windows Shell:** PowerShell 5.1 only — use `;` (never `&&`), `npm.cmd`/`npx.cmd`, and `Get-ChildItem ... | Select-String` instead of `rg`.
- **Supabase Project:** `GK LLM` (`sjcfagpjstbfxuiwhlps`). `app_ui_config` `version: 9` and `20261208000000_live_talk_admin_rls_and_models.sql` are live; verify `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` before Step 7.
- **Render Manual Redeploy Note:** `live-proxy-server/src/index.js` is fixed in Git, and needs manual deploy on Render Dashboard if using Render as active backup.
- **`npm version` Semver Quirk:** Edit `"version"` cleanly inside `package.json` & `package-lock.json` directly.

---

## 3. Critical Active Invariants (DO NOT BREAK)
- **`DEC-0070` (Latest `v1.0.386.7`):**
  - Never feed `userAnalyser` or user mic volume into `CrewAvatar3D` mouth visemes (`computeAvatarMouthEnergy()` strictly returns `0` whenever `agentState !== 'speaking'`).
  - Keep **Mindy** (`MINDY_NAME`) as MindFlow's unified 3D companion across Onboarding, `AIHome`, `AITalkPage`, `AIChatPage`, and `DashboardGreeting` (mapping legacy `?crew=` focus links seamlessly without reviving `Ada/Gigi/Olo/Pip/Quinn/Dex/Bo`).
  - Keep `HarmonicStringVisualizer` positioned below the 3D stage (User `Emerald/Cyan`, AI `Indigo/Violet`), keep `CrewAvatar3D` lazy-loaded (`0 KB` `.glb`, `<= 1.75` dpr) with radial-alpha floor blending, avoid 3-keyframe arrays on Framer Motion `type: 'spring'`, and keep `mergeOnboardingConfig()`'s legacy-template upgrade guard active.
- **`DEC-0069` (`v1.0.386.6`):** Never forward `ping`/`pong`/`auth` frames to Gemini; keep `setupComplete` gate, `resolveLiveProxyUrl` (`Cloudflare Edge` default), `16kHz`/`24kHz` barge-in audio, `<AITalkSummary />` hang-up transition, and `<LiveTalkConfigPanel />`.
- **`DEC-0068` (`v1.0.386.5`):** Keep `CrewAvatar3D` lazy-loaded (`CrewAvatarStage`), `'/ai'` in `isHeaderHiddenRoute`, `AudioWorkletNode`, lazy `jsPDF`/`html2canvas`, `_shared/securityGuard.ts`, and `MindFlowSecurityPlugin` scoped to paid mocks/solutions.
- **`DEC-0063`–`DEC-0067`:** Keep 3-tier `MindFlowDB` entitlement SWR, instant local pause + `MockOnboardingOverlay`, unified `useSettingsStore`, `useLearningTimer` refs, and `showAdminUpload={false}` on student views.

---

## 4. Next Session Execution Brief (`Step 7` / `v1.0.387`)
1. Merge/sync `v1.0.386.7` PR to `main` if still open.
2. Verify whether `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` and hardened `chat-ai`/`ask-ai-tutor` Edge Functions are live on `sjcfagpjstbfxuiwhlps`.
3. Execute **Step 7 (`v1.0.387`)**: Admin enrollment & pricing diagnostic tools (`LOOKUP_STUDENT_FOR_ENROLLMENT` by `MIND-*`, extend/revoke diagnostics, bulk course/demo controls), Supabase RLS & locked-question penetration stress tests (`user_course_entitlements`, `payments`, `questions`, `mock_test_attempts`), and idempotent mobile UPI / Razorpay verification retry UX in `CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, and `entitlementsAndPayments.ts`.

---

## 5. Copy-Paste Starter Prompt for Next Chat
```text
Read docs/handovers/CURRENT_HANDOVER.md, docs/DECISIONS_MASTER.md, and docs/blueprint/v2.0_blueprint.md.
Baseline is verified v1.0.386.7 (Step 6G done: Unified cute 3D Mindy companion bot + deep 3D studio stage/choreography, strict AI-only mouth isolation, 3-strand HarmonicStringVisualizer, Mindy 9-step onboarding + app_ui_config v9 sync, 79/79 Vitest 547/547 passed, 0 tsc/build/browser console errors).
Let's plan Step 7 (v1.0.387) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification — confirm we're synced on main and highlight any Circuit Breakers before editing.
```
