# MindFlow Live Handover (`CURRENT_HANDOVER.md`)

> **READ THIS FIRST (`GEMINI.md` Step 1).** This file is the live single-source baton for the next autonomous session (`DEC-0044`: strictly `< 10 KB`). Do NOT load archived dossiers in `docs/versions/` unless specifically investigating an incident.

---

## 1. Current Verified Baseline
- **Active Released Version:** **`v1.0.386.8`** (`package.json` = `"1.0.386.8"`, `package-lock.json` = `"1.0.386.8"`, branch `feat/v1.0.386.8-dual-mode-series`).
- **Timestamp:** `09 December 2026, 12:48 PM IST`
- **Active Roadmap Position:**
  - `Step 6G` (`v1.0.386.7`) = `[x] DONE`
  - `Step 6H` (`v1.0.386.8` — Flexible Series-Level Test Modes (`mock_series.default_attempt_mode = 'both'` + `apply_series_attempt_mode_to_tests` Bulk RPC), Independent Per-Mode Progress (`__mock`/`__instant` & `testId::attemptMode`), Outside (`TestModeChooserDialog`) + In-Session (`CbtPauseExitDialog`) Switching, Pure-Mock Leaderboard & `get_mock_test_question_stats`, & Mode-Sliced `AdminTestAnalyticsDrawer`) = **`[x] DONE`**
  - **NEXT Target (`Step 7` / `v1.0.387`):** Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification (`AdminTestSeriesDashboard` / `AdminFinancialsPage`, `user_course_entitlements` / `payments` / `questions` RLS stress tests, idempotent UPI / Razorpay verification retry UX) + check queued `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` & Edge Function deployments (`chat-ai` / `ask-ai-tutor`).
- **Verification Status on `v1.0.386.8`:**
  - Live SQL (`sjcfagpjstbfxuiwhlps`): `20261209120000_v1_0_386_8_series_mode_and_pure_mock_stats.sql` applied cleanly (`7` `mock_series` = `'both'`, `111` `mock_tests` preserved as `107`/`2`/`2`, partial index active, zero new `get_advisors` security lints).
  - `tsc --noEmit`: `0` errors
  - Vitest (`--run --pool=forks --maxWorkers=1`): `80/80` files, `552/552` tests passed (incl. `v10386_8_dualModeSwitching.test.tsx` `5/5`, `adminTestSeriesCms.test.tsx` `18/18`, `adminTestAnalytics.test.tsx` `7/7`, `mockTestsProgressLeaderboard.test.tsx` `10/10`, `mockTestsSwrRegression.test.tsx` `7/7`, `preparedMockExamRunner.test.tsx` `6/6`)
  - `vite build`: `0` errors (`5,600` modules, `219` precache entries / `5805.74 KiB`)
  - Live Chrome DevTools MCP: `#/admin/test-series`, `#/admin/test-series/tests/new`, `#/dashboard`, `#/mcqs/test-series`, `#/mcqs/test-series/series/:id`, `#/mcqs/test-series/test/:id`, and `#/exam/:id` verified (`0` JS/React console errors, `0px` horizontal overflow, `>=44px` controls, dark mode verified).

---

## 2. Workstation & Safety Guardrails
- **Multi-Slot Architecture:** Slot 1 (`main` host) runs on port `3000`; Worker 1 on `3001`; Worker 2 on `3002`. Never checkout `main` inside worker worktrees.
- **Pre-Existing Untouched User Working-Tree Paths:** `docs/prompts/mock_series_cover_template.md`, `src/features/dashboard/components/SubjectStrip.tsx`, `SubjectHeader.tsx`, `sscDashboardConfig.ts`, `SubjectsPage.tsx`, `questionStandardsAndExplanation.test.tsx`, `questionTaxonomyService.ts`, `.agents/skills/question-image-ritual/`, and `docs/guides/` may exist locally uncommitted — **NEVER run `git add .`**; always stage explicit file paths!
- **Windows Shell:** PowerShell 5.1 only — use `;` (never `&&`), `npm.cmd`/`npx.cmd`, and `git grep -n` / `Select-String` instead of `rg`.
- **Supabase Project:** `GK LLM` (`sjcfagpjstbfxuiwhlps`). `20261209120000_v1_0_386_8_series_mode_and_pure_mock_stats.sql` is live; verify `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` before Step 7.
- **Render Manual Redeploy Note:** `live-proxy-server/src/index.js` is fixed in Git and needs manual deploy on Render Dashboard if using Render as backup.
- **`npm version` Semver Quirk:** Edit `"version"` directly inside `package.json` & `package-lock.json`.

---

## 3. Critical Active Invariants (DO NOT BREAK)
- **`DEC-0071` (Latest `v1.0.386.8`):**
  - Keep `mock_series.default_attempt_mode` defaulting to `'both'` while leaving legacy `mock_tests.attempt_mode` untouched unless Admin checks `"Apply to existing tests in this series"` via `SECURITY INVOKER` RPC `apply_series_attempt_mode_to_tests`.
  - Keep `'mock'` and `'instant'` attempts strictly independent with zero answer carry-over (`${userId}_${testId}__${mode}` + `testId::attemptMode`, while writing legacy `${userId}_${testId}` alongside for backward cache tests).
  - Always pause/save current attempt before mid-test switching inside `<CbtPauseExitDialog />`, and return cleanly to prior mode if Mock `MockOnboardingOverlay` Cancel is tapped (`switchedFromAttemptRef`).
  - Keep `get_test_leaderboard` and `get_mock_test_question_stats` filtered strictly to `attempt_mode = 'mock'`, hide Pass/Fail cutoff badges on Learning results, and preserve `All | Mock | Learning` filters across Progress, History, and Admin Insights.
- **`DEC-0068`–`DEC-0070`:** Preserve 3D **Mindy** mascot isolation (`computeAvatarMouthEnergy` AI-only), `HarmonicStringVisualizer` below stage, Cloudflare Live Proxy (`resolveLiveProxyUrl`), and `_shared/securityGuard.ts`.

---

## 4. Next Session Execution Brief (`Step 7` / `v1.0.387`)
1. Merge/sync `v1.0.386.8` PR to `main` if still open.
2. Verify whether `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` and hardened `chat-ai`/`ask-ai-tutor` Edge Functions are live on `sjcfagpjstbfxuiwhlps`.
3. Execute **Step 7 (`v1.0.387`)**: Admin enrollment & pricing diagnostic tools (`LOOKUP_STUDENT_FOR_ENROLLMENT` by `MIND-*`, extend/revoke diagnostics, bulk course/demo controls), Supabase RLS & locked-question penetration stress tests (`user_course_entitlements`, `payments`, `questions`, `mock_test_attempts`), and idempotent mobile UPI / Razorpay verification retry UX in `CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, and `entitlementsAndPayments.ts`.

---

## 5. Copy-Paste Starter Prompt for Next Chat
```text
Read docs/handovers/CURRENT_HANDOVER.md, docs/DECISIONS_MASTER.md, and docs/blueprint/v2.0_blueprint.md.
Baseline is verified v1.0.386.8 (Step 6H done: Flexible series-level test mode policies + opt-in bulk RPC, independent mode-scoped Mock vs Learning progress & switching from outside cards/TestDetail/ContinueLearning and inside Pause dialog with onboarding cancel rollback, pure-Mock leaderboards & peer stats, and mode-sliced Admin Test Insights; 80/80 Vitest 552/552 passed, 0 tsc/build/browser console errors).
Let's plan Step 7 (v1.0.387) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification — confirm we're synced on main and highlight any Circuit Breakers before editing.
```
