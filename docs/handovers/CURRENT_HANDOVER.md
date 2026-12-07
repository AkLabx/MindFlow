# MindFlow Live Handover (`CURRENT_HANDOVER.md`)

> **READ THIS FIRST (`GEMINI.md` Step 1).** This file is the live single-source baton for the next autonomous session (`DEC-0044`: strictly `< 10 KB`). Do NOT load archived dossiers in `docs/versions/` unless specifically investigating an incident.

---

## 1. Current Verified Baseline
- **Active Released Version:** **`v1.0.386.5`** (`package.json` = `"1.0.386.5"`, `package-lock.json` = `"1.0.386.5"`, Android `versionCode 34` / `versionName "1.34"`, `main` synced with `origin/main`).
- **Timestamp:** `07 December 2026, 01:15 PM IST`
- **Active Roadmap Position:**
  - `Step 6D` (`v1.0.386.4`) = `[x] DONE`
  - `Step 6E` (`v1.0.386.5` — 4 SOTA Platform Engines: Procedural Three.js 3D Claymorphic Crew Avatars `Ada`+6, Offline FSRS v5 Cognitive Digital Twin + Smart Daily 15, MWG View Transitions + Pointer-Intent Prefetch, Zero-Trust Edge AI Firewall + Scoped Android `FLAG_SECURE` + Attempt Integrity Guard + 30 Surgical UI/UX, Perf & Security Upgrades; SOTA #4 excluded per user direction) = **`[x] DONE`**
  - **NEXT Target (`Step 7` / `v1.0.387`):** Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification (`AdminTestSeriesDashboard` / `AdminFinancialsPage`, `user_course_entitlements` / `payments` / `questions` RLS stress tests, idempotent UPI / Razorpay verification retry UX) + apply queued remote SQL `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` & deploy hardened `chat-ai` / `ask-ai-tutor` Edge Functions when Supabase MCP responds cleanly.
- **Verification Status on `v1.0.386.5`:**
  - `tsc --noEmit`: `0` errors
  - Vitest (`3/3` suites): `22/22` tests passed (`v10386_5_sotaElevation.test.tsx` `8/8`, `v10386_4_testSolutionElevation.test.tsx` `12/12`, `useAIChat.test.ts` `2/2`)
  - `vite build`: `0` errors (`5596` modules, `CrewAvatar3D` lazy-isolated, `AIChatPage` decoupled from `vendor-capture`/`vendor-export`, PWA `218` entries)
  - `playwright test --workers=1`: `3/3` passed (`mock-tests-smoke.spec.ts` `1/1` in `41.4s`, `paid-courses-cbt-ux.spec.ts` `2/2`)
  - Chrome DevTools MCP (`http://localhost:3000/`): Live Three.js WebGL `<canvas>` confirmed on `#/ai` (`156x156`) & `#/ai/talk` (`224x224`), real FSRS v5 readout, `Ask Ada` dashboard chip, `0` console errors, `0px` horizontal overflow, `0` sub-44px controls across `1280x800` Desktop Light & `360x780` Mobile Dark.

---

## 2. Workstation & Safety Guardrails
- **Multi-Slot Architecture:** Slot 1 (`main` host) runs on port `3000`; Worker 1 on `3001`; Worker 2 on `3002`. Never checkout `main` inside worker worktrees.
- **Pre-Existing Untouched User Working-Tree Paths:** `docs/prompts/mock_series_cover_template.md` and `.agents/skills/question-image-ritual/` may exist locally uncommitted — **NEVER run `git add .`**; always stage explicit file paths!
- **Windows Shell:** PowerShell 5.1 only — use `;` (never `&&`), `npm.cmd`/`npx.cmd`, and `Get-ChildItem ... | Select-String` instead of `rg`.
- **Supabase Project:** `GK LLM` (`sjcfagpjstbfxuiwhlps`). Local migration `supabase/migrations/20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` and hardened `chat-ai`/`ask-ai-tutor` (`_shared/securityGuard.ts`) are committed; apply/deploy remotely once Supabase MCP connectivity is responsive.
- **`npm version` Semver Quirk:** `npm version` rewrites 4-part strings like `1.0.386.5`; edit `"version"` cleanly inside `package.json` & `package-lock.json` directly.

---

## 3. Critical Active Invariants (DO NOT BREAK)
- **`DEC-0068` (Latest `v1.0.386.5`):**
  - Keep `CrewAvatar3D` lazy-loaded via `<CrewAvatarStage />` with `dpr <= 1.75`, `document.hidden` / `IntersectionObserver` pause, and automatic `<CrewMascot />` SVG fallback on WebGL loss or `prefers-reduced-motion`.
  - Keep `'/ai'` in `MainLayout.isHeaderHiddenRoute` with `<DedicatedPageHeader>`, zero `navigate(-1)` across `/ai*`, and dynamic `import('jspdf')`/`import('html2canvas')` inside `AIChatPage.exportToPDF()`.
  - Keep `useLiveSession.ts` on `AudioWorkletNode` + ref-read `audioVolumeRef` (never 4Hz React `setState`), pre-allocated `Uint8Array` buffers in `VoiceBlobVisualizer.tsx`, and `scaleY` GPU waves in `AIHomeSVGs.tsx`.
  - Keep `MindFlowSecurityPlugin` registered lazily inside `usePaidScreenSecurity()` (`DEC-0048`) strictly for paid mock exams/solutions, keep explicit-origin `connect-src` CSP in `index.html`, keep `_shared/securityGuard.ts` strict CORS + prompt-injection + 60s burst + PII redaction, and keep `guard_mock_attempt_integrity()` flagging impossible bots without rejecting legitimate offline replays.
- **`DEC-0067` (`v1.0.386.4`):** Keep `useExamKeyboardShortcuts`, pure Series rails root (`/mcqs/test-series`) + `'Ongoing'` filter label, `showAdminUpload={false}` on student images/explanations, `<PinchZoomDiagramDialog />`, bounded Cloudinary SW cache, and `getUserDisplayName()` synthetic-email safety.
- **`DEC-0063`–`DEC-0066`:** Keep 3-tier `MindFlowDB` entitlement SWR + `purgeLockedTestQuestionPayload`, instant local pause + `MockOnboardingOverlay`, unified `useSettingsStore` audio/haptics/theme-color SSOT, ref-stabilized `useLearningTimer`, and 1:1 `ActiveQuestionSwipeStage`.

---

## 4. Next Session Execution Brief (`Step 7` / `v1.0.387`)
1. Confirm baseline `v1.0.386.5` is synced cleanly on `main`.
2. Verify/apply queued remote SQL migration `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` and deploy hardened `chat-ai` & `ask-ai-tutor` Edge Functions via `supabase_mcp` (`sjcfagpjstbfxuiwhlps`), then run `get_advisors(type="security")`.
3. Execute **Step 7 (`v1.0.387`)**: Admin enrollment & pricing diagnostic tools (`LOOKUP_STUDENT_FOR_ENROLLMENT` by `MIND-*`, extend/revoke diagnostics, bulk course/demo controls), Supabase RLS & locked-question penetration stress tests (`user_course_entitlements`, `payments`, `questions`, `mock_test_attempts`), and idempotent mobile UPI / Razorpay verification retry UX in `CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, and `entitlementsAndPayments.ts`.
4. Trigger `CB#1` / `CB#3` / `CB#5` confirmations upfront if modifying `>10` files, SQL RLS/RPC migrations, or entitlement security contracts.

---

## 5. Copy-Paste Starter Prompt for Next Chat
```text
Read docs/handovers/CURRENT_HANDOVER.md, docs/DECISIONS_MASTER.md, and docs/blueprint/v2.0_blueprint.md.
Baseline is verified v1.0.386.5 (Step 6E done: 3D Claymorphic AI Crew Avatars, Offline FSRS v5 Digital Twin, MWG View Transitions + Intent Prefetch, AudioWorklet voice engine, -400 KiB AI Chat split, Explicit CSP, Edge AI Firewall, Scoped Android FLAG_SECURE & Attempt Integrity Guard live on main).
Let's plan Step 7 (v1.0.387) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification (plus applying queued SQL 20261207130000 & deploying hardened chat-ai/ask-ai-tutor Edge Functions) — confirm we're synced on v1.0.386.5 and highlight any Circuit Breakers before editing.
```
