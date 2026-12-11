# MindFlow Live Handover (`CURRENT_HANDOVER.md`)

> **Hot-Context Baton File (< 10 KB):** Read ONLY this file, [DECISIONS_MASTER.md](../DECISIONS_MASTER.md), and [v2.0_blueprint.md](../blueprint/v2.0_blueprint.md) at cold start. All version dossiers reside in [docs/versions/](../versions/).

---

## 1. Current Verified Baseline

- **Current Version:** `v1.0.386.8.3` (`package.json` `1.0.386.8.3`, `package-lock.json` `1.0.386.8.3`, `android/app/build.gradle` `versionCode 37` / `versionName "1.37"`)
- **Feature Branch / PR:** `feat/v1.0.386.8.3-bpsc-tre4-rc-passage-ux` (Dossier: [v1.0.386.8.3.md](../versions/v1.0.386.8.3.md))
- **Live DB Schema & Content (`sjcfagpjstbfxuiwhlps`):**
  - Migration [20261211130000_roadmap_upcoming_tests_preview_rpc.sql](../../supabase/migrations/20261211130000_roadmap_upcoming_tests_preview_rpc.sql) applied live (`public.get_series_upcoming_tests_preview`, `authenticated`-only `SECURITY DEFINER`, `0` security advisor errors).
  - Seeded `200` `ENRICHED` BPSC TRE 4 English RC MCQs (`ENG175`–`ENG374`) across `30` scheduled daily free-demo `MOCK` tests (`14 Dec 2026` – `12 Jan 2027` IST) inside `TRE 3.0 ENGLISH`.
- **Verified Checks (`v1.0.386.8.3`):**
  - `npx.cmd tsc --noEmit`: exit `0` (`0` errors).
  - `npx.cmd vitest --run --pool=forks --maxWorkers=1`: `84 / 84` Vitest files, `572 / 572` tests passed (`616.28s`), including [roadmapLockView.test.tsx](../../src/features/mock-tests/__tests__/roadmapLockView.test.tsx) (`3/3`) and [passageReaderAndParser.test.tsx](../../src/features/quiz/__tests__/passageReaderAndParser.test.tsx) (`6/6`).
  - `npx.cmd vite build`: `✓ built in 1m 15s`, `5,604` modules, `219` PWA precache entries (`5877.42 KiB`).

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

## 3. Active Architecture & Do-Not-Break Invariants (`DEC-0073` & `DEC-0074`)

- **SSOT Timer Policy Helper:** Always normalize, validate, and format Learning timer policies through [learningTimerPolicy.ts](../../src/features/mock-tests/utils/learningTimerPolicy.ts) (`'untimed'` $\leftrightarrow$ `NULL`; `'per_question'` $\leftrightarrow$ `15..1800` integer seconds; `QuizSettingsModal` Admin lock precedence `isAdminControlled`).
- **Roadmap Lock Preview (`DEC-0074`):** Fetch upcoming scheduled tests (`release_date > now()`) strictly via [fetchSeriesUpcomingTestsPreview](../../src/features/mock-tests/api/catalogAndBundles.ts) (`DB_RPCS.GET_SERIES_UPCOMING_TESTS_PREVIEW`) which redacts `question_ids` and `sections`, excludes upcoming cards from unlocked progress denominators/caches, blocks card clicks until release, and prioritizes explicit child `test.test_type` over `isSeriesPyq`.
- **Global Passage Reader & Bilingual Toggle (`DEC-0074`):** Parse RC blockquotes via [passageParser.ts](../../src/features/quiz/utils/passageParser.ts), render [`<PassageReaderPanel />`](../../src/features/quiz/components/PassageReaderPanel.tsx) + `<PassageStemDivider />` + `PASSAGE_STEM_MARKDOWN_CLASS` across `QuizQuestionDisplay`, `LearningSession`, all 3 CBT shells, and `UnifiedSolutionViewerView` with per-`passageKey` persistent collapse state, and use `hasDevanagariInExplanation()` when computing `hasHindiContent`.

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
Continue MindFlow development from docs/handovers/CURRENT_HANDOVER.md (v1.0.386.8.3 -> v1.0.387, Blueprint Step 7). Follow GEMINI.md cold-start order first, respect all pre-existing untouched working-tree files in Section 2, sync cleanly with origin/main onto a new feature branch, audit enrollment/payment recovery edge cases & Supabase RLS, present a concise System-2 pre-flight + implementation plan before edits, implement end-to-end, verify via Vitest + tsc + vite build + live Chrome DevTools MCP, and execute the full 7-step closeout ritual.
```
