# MindFlow Live Handover (`CURRENT_HANDOVER.md`)

> **READ THIS FIRST (`GEMINI.md` Step 1).** This file is the live single-source baton for the next autonomous session (`DEC-0044`: strictly `< 10 KB`). Do NOT load archived dossiers in `docs/versions/` unless specifically investigating an incident.

---

## 1. Current Verified Baseline
- **Active Released Version:** **`v1.0.386.4`** (`package.json` = `"1.0.386.4"`, `package-lock.json` = `"1.0.386.4"`, `main` synced with `origin/main`).
- **Timestamp:** `07 December 2026, 04:04 AM IST`
- **Active Roadmap Position:**
  - `Step 6C` (`v1.0.386.3`) = `[x] DONE`
  - `Step 6D` (`v1.0.386.4` — Remaining 17 Test, Series & Solution Elevation Upgrades: Keyboard Shortcuts `1–4`/`N`/`P`/`M`/`B`, Series Search/Status Filtering, Fullscreen Pinch-to-Zoom Diagrams, Mistake Bookmarks + KaTeX Options, Idle Next-Diagram Pre-Hydration, SW Cloudinary/Logout Hygiene & React Memoization, Signed Exam Identity Privacy & Live `>=44px` Audit Fixes) = **`[x] DONE`**
  - **NEXT Target (`Step 7` / `v1.0.387`):** Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification (`AdminTestSeriesDashboard` / `AdminFinancialsPage`, `user_course_entitlements` / `payments` / `questions` RLS stress tests, idempotent UPI / Razorpay verification retry UX).
- **Verification Status on `v1.0.386.4`:**
  - `tsc.cmd --noEmit`: `0` errors
  - Post-edit Vitest (`6/6` affected files): `52/52` tests passed (`v10386_4_testSolutionElevation.test.tsx` `12/12`, `mockTestsProgressLeaderboard.test.tsx` `10/10`, `examPreparedMockTests.test.tsx` `8/8`, `v10386_1_quizMockOnboardingPauseSort.test.tsx` `6/6`, `v10386_3_learningTimerSwipeMetadataBackFix.test.tsx` `6/6`, `questionStandardsAndExplanation.test.tsx` `10/10`; prior full-repo sweep `75/76` files / `528/529` before `'Ongoing'` filter label rename)
  - `vite.cmd build`: `0` errors (`5584 modules`, PWA `213` entries `5219.33 KiB`, SW closure `missingCount=0`)
  - `playwright.cmd test --workers=1`: `3/3` passed (`1.0m`)
  - Chrome DevTools MCP (`http://localhost:3000/`): `0` console errors, `0px` horizontal overflow, `0` sub-44px interactive controls (`360x780` Mobile Dark & `1280x800` Desktop Light) across `#/dashboard`, `#/mcqs/test-series`, `#/mcqs/test-series/series/...`, `#/mcqs/test-series/test/.../solution`, and `#/mistake-notebook`.

---

## 2. Workstation & Safety Guardrails
- **Multi-Slot Architecture:** Slot 1 (`main` host) runs on port `3000`; Worker 1 on `3001`; Worker 2 on `3002`. Never checkout `main` inside worker worktrees.
- **Pre-Existing Untouched User Working-Tree Paths:** `docs/prompts/mock_series_cover_template.md` and `.agents/skills/question-image-ritual/` may exist locally uncommitted — **NEVER run `git add .`**; always stage explicit file paths!
- **Windows Shell:** PowerShell 5.1 only — use `;` (never `&&`), `npm.cmd`/`npx.cmd`, and `Get-ChildItem ... | Select-String` instead of `rg`.
- **Supabase Project:** `GK LLM` (`sjcfagpjstbfxuiwhlps`). Live `ask-ai-tutor` v86 + SQL `20261206234500` active (no SQL changes in `v1.0.386.4`).
- **`npm version` Semver Quirk:** `npm version` rewrites 4-part strings like `1.0.386.4` to `1.0.38-6.4`! Set `"version"` cleanly inside `package.json` & `package-lock.json` directly or verify right after bumping.

---

## 3. Critical Active Invariants (DO NOT BREAK)
- **`DEC-0067` (Latest `v1.0.386.4`):**
  - Keep `useExamKeyboardShortcuts` ignoring inputs/textareas/modifier keys/open `<dialog open>` & `[popover]:popover-open` overlays across Learning, all 3 CBT skins, Custom Mock, and `UnifiedSolutionViewerView`.
  - Keep `/mcqs/test-series` default root pure Series rails (`DEC-0032` / `DEC-0057`), hosting optional search/status filtering inside `series-hub-search-toggle`, and keep `TestsListPage` `in_progress` filter labeled `'Ongoing'` (so `MockTestListCard` `'In Progress'` badges stay unambiguous).
  - Always pass `showAdminUpload={false}` to `<AdminQuestionImage />` and `<QuizExplanation />` inside student views (`MistakeQuestionCard`, `QuizQuestionDisplay`, `InstantAnswerReveal`, `UnifiedSolutionViewerView`) and route zoom clicks through Top-Layer `<PinchZoomDiagramDialog />`.
  - Keep `usePreloadQuestionDiagrams` offline/`saveData`-aware (`decoding="async"`, `fetchPriority="low"`), keep `mf-question-diagrams-v1` bounded (`150` entries), ignore opaque responses in `public/sw-custom.js`, and keep `AuthContext.clearUserLocalStorage()` calling `clearPreparedMockTestsCache()` (`memoryAttemptTimingCache` included) + SW `MINDFLOW_CLEAR_USER_CACHES`.
  - Route candidate identity display through `getUserDisplayName()` (never leak `@noemail.mindflow.internal` synthetic UUID prefixes) and keep `data-privacy-exclude="true"` on CBT identity strips.
- **`DEC-0066` (`v1.0.386.3`):** Keep ref-stabilized `useLearningTimer`, `autoScrollToExplanation: false` default (`version: 2`), single-row `QuizQuestionDisplay` metadata header, 1:1 `useActiveQuestionSwipe`, and `QuizSessionGuard` `status === 'result'` redirect + `returnTo` back hygiene.
- **`DEC-0063`–`DEC-0065`:** Keep 3-tier `MindFlowDB` entitlement/receipt SWR + `purgeLockedTestQuestionPayload`, instant local pause + `MockOnboardingOverlay`, and unified `useSettingsStore` audio/haptics SSOT.

---

## 4. Next Session Execution Brief (`Step 7` / `v1.0.387`)
1. Confirm baseline `v1.0.386.4` is synced cleanly on `main`.
2. Inspect and plan **Step 7 (`v1.0.387`)**: Admin enrollment & pricing diagnostic tools (`LOOKUP_STUDENT_FOR_ENROLLMENT` by `MIND-*`, extend/revoke diagnostics, bulk course/demo controls), Supabase RLS & locked-question penetration stress tests (`user_course_entitlements`, `payments`, `questions`, `mock_test_attempts`), and idempotent mobile UPI / Razorpay verification retry UX in `CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, and `entitlementsAndPayments.ts`.
3. Trigger `CB#1` / `CB#3` / `CB#5` confirmations upfront if modifying `>10` files, SQL RLS/RPC migrations, or entitlement security contracts.

---

## 5. Copy-Paste Starter Prompt for Next Chat
```text
Read docs/handovers/CURRENT_HANDOVER.md, docs/DECISIONS_MASTER.md, and docs/blueprint/v2.0_blueprint.md.
Baseline is verified v1.0.386.4 (Step 6D done; all 17 test, series, solution, mistake-notebook, SW/memo perf & signed exam privacy upgrades live on main).
Let's plan Step 7 (v1.0.387) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification — confirm we're synced on v1.0.386.4 and highlight any Circuit Breakers before editing.
```
