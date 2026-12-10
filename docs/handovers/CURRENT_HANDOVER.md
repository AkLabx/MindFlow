# MindFlow Live Handover (`CURRENT_HANDOVER.md`)

> **Hot-Context Baton File (< 10 KB):** Read ONLY this file, [DECISIONS_MASTER.md](../DECISIONS_MASTER.md), and [v2.0_blueprint.md](../blueprint/v2.0_blueprint.md) at cold start. All version dossiers reside in [docs/versions/](../versions/).

---

## 1. Current Verified Baseline

- **Current Version:** `v1.0.386.8.2` (`package.json` `1.0.386.8.2`, `android/app/build.gradle` `versionCode 36` / `versionName "1.36"`)
- **Feature Branch / PR:** `feat/v1.0.386.8.2-learning-timer-policy` (Dossier: [v1.0.386.8.2.md](../versions/v1.0.386.8.2.md))
- **Live DB Schema:** Migration [20261210123000_v1_0_386_8_2_learning_timer_policy.sql](../../supabase/migrations/20261210123000_v1_0_386_8_2_learning_timer_policy.sql) applied live on `sjcfagpjstbfxuiwhlps` (`mock_tests` & `mock_series` learning timer columns + 4 CHECK constraints + 4-arg `SECURITY INVOKER` `apply_series_attempt_mode_to_tests` RPC, `0` advisor errors).
- **Verified Checks (`v1.0.386.8.2`):**
  - `npm.cmd test`: `82 / 82` Vitest files, `563 / 563` tests passed (`612.70s`), including 6/6 tests in [v10386_8_2_learningTimerPolicy.test.tsx](../../src/features/mock-tests/__tests__/v10386_8_2_learningTimerPolicy.test.tsx).
  - `npx.cmd tsc --noEmit`: exit `0` (`0` errors).
  - `npx.cmd vite build`: `✓ built in 1m 27s`, `5602` modules, `219` PWA precache entries (`5855.59 KiB`).
  - Live Browser Check (`http://localhost:3000/`): Desktop `#/dashboard` (`v1.0.386.8.2`), Admin Test Builder Step 1/2/4 Learning timer selection (`1m 30s` / `90s`), live `#/exam/...` Learning Mode (`Untimed` badge, Admin-locked `QuizSettingsModal`, `Pause Learning Session?` dialog, `0px` horizontal overflow, `>=44px` controls, zero React console errors).

---

## 2. Workstation Rules & Pre-Existing Untouched Working-Tree Paths

1. **Shell & Tooling:** Windows PowerShell 5.1 — use `;` (never `&&`/`||`), run `npm.cmd` / `npx.cmd`, authenticate Git with GitHub CLI (`gh auth setup-git`) before pushing. Never run `git add .` — ALWAYS stage explicit paths.
2. **Pre-Existing Untouched User Files (DO NOT MODIFY OR STAGE WITHOUT USER INSTRUCTION):**
   - `docs/prompts/mock_series_cover_template.md`
   - `src/features/dashboard/components/SubjectStrip.tsx`
   - `src/features/dashboard/components/subject/SubjectHeader.tsx`
   - `src/features/dashboard/constants/sscDashboardConfig.ts`
   - `src/features/dashboard/pages/SubjectsPage.tsx`
   - `src/features/quiz/__tests__/questionStandardsAndExplanation.test.tsx`
   - `src/features/quiz/services/questionTaxonomyService.ts`
   - `.agents/skills/question-image-ritual/...`
   - `docs/guides/LIVE_TALK_CLOUDFLARE_EDGE_ARCHITECTURE.md`
3. **Ports & Multi-Slot Invariant:** Slot 1 (`main` host) uses port `3000`; Worker 1 uses `3001`; Worker 2 uses `3002`. Inspect `pwd` and `git branch --show-current` first.

---

## 3. Active Architecture & Do-Not-Break Invariants (`DEC-0073`)

- **SSOT Timer Policy Helper:** Always normalize, validate, and format Learning timer policies through [learningTimerPolicy.ts](../../src/features/mock-tests/utils/learningTimerPolicy.ts) (`'untimed'` $\leftrightarrow$ `NULL`; `'per_question'` $\leftrightarrow$ `15..1800` integer seconds).
- **Precedence Split:** Prepared Mock Tests (`isAdminControlled: true`) strictly obey Admin policy and lock the student timer switch inside [QuizSettingsModal.tsx](../../src/features/quiz/components/ui/QuizSettingsModal.tsx) (`quiz-settings-admin-timer-lock`); Custom Quizzes (`isAdminControlled: false`) retain unlocked student toggles (`60s` default).
- **Runtime Progress & Recovery:** [LearningSession.tsx](../../src/features/quiz/learning/LearningSession.tsx) scales bar width via `configuredSecondsPerQuestion`, guards `50:50` timeout lockouts behind `effectiveTimerEnabled`, and [PreparedMockExamPage.tsx](../../src/features/mock-tests/pages/PreparedMockExamPage.tsx) hydrates/persists `learningRemainingTimes` + `timedOutQuestionIds` inside `__cbt_meta`.
- **Test Harness Guardrail:** Keep exact `TEST_SELECT_QUERY` in `cmsCacheAndConstants.ts` and avoid duplicate `"Untimed"` label rendering inside `MockTestListCard` for `instant_only` + `'untimed'` rows (handled by `TestCard` / session badge).

---

## 4. Next Version Target — Step 7 (`v1.0.387`) Execution Brief

- **Target:** **Step 7 (`v1.0.387`) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification**
- **Focus Scope:**
  1. Audit Student Series / Course entitlement grants, bulk overrides by `MIND-*` Student ID, expiry edge cases, and Admin enrollment diagnostics across CMS panels.
  2. Verify hardened Postgres RLS & RPC policies (`user_course_entitlements`, `payments`, `questions`, `mock_test_attempts`) via live SQL checks and `get_advisors(security)` so expired or revoked entitlements block unauthorized fetches and attempt starts cleanly.
  3. Harden idempotent mobile UPI / Razorpay verification retry UX (`CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, `entitlementsAndPayments.ts`) with `>=44px` touch targets, offline/online cache invalidation, and zero console noise.

---

## 5. Copy-Paste Starter Prompt for Next Chat

```text
Continue MindFlow development from docs/handovers/CURRENT_HANDOVER.md (v1.0.386.8.2 -> v1.0.387, Blueprint Step 7). Follow GEMINI.md cold-start order first, respect all pre-existing untouched working-tree files in Section 2, sync cleanly with origin/main onto a new feature branch, audit enrollment/payment recovery edge cases & Supabase RLS, present a concise System-2 pre-flight + implementation plan before edits, implement end-to-end, verify via Vitest + tsc + vite build + live Chrome DevTools MCP, and execute the full 7-step closeout ritual.
```
