# MindFlow Live Handover (`CURRENT_HANDOVER.md`)

> **Hot-Context Baton File (< 10 KB):** Read ONLY this file, [DECISIONS_MASTER.md](../DECISIONS_MASTER.md), and [v2.0_blueprint.md](../blueprint/v2.0_blueprint.md) at cold start. All version dossiers reside in [docs/versions/](../versions/).

---

## 1. Current Verified Baseline

- **Current Version:** `v1.0.386.8.5.2` (`package.json` `1.0.386.8.5.2`, `package-lock.json` `1.0.386.8.5.2`, `android/app/build.gradle` `versionCode 40` / `versionName "1.40"`)
- **Feature Branch / PR:** `feat/v1.0.386.8.5.2-taxonomy-hardening-and-sort` $\rightarrow$ `main` (Dossier: [v1.0.386.8.5.2.md](../versions/v1.0.386.8.5.2.md))
- **Live DB Schema & Edge Functions (`sjcfagpjstbfxuiwhlps`):**
  - Migrations [`20261209015226_add_english_and_hindi_subjects_and_taxonomy.sql`](../../supabase/migrations/20261209015226_add_english_and_hindi_subjects_and_taxonomy.sql), [`20261213100000_mcq_creation_standard_and_15_subject_prompts.sql`](../../supabase/migrations/20261213100000_mcq_creation_standard_and_15_subject_prompts.sql), and [`20261213094129_phase6_permanent_taxonomy_hardening.sql`](../../supabase/migrations/20261213094129_phase6_permanent_taxonomy_hardening.sql) live: `15` canonical subjects (`378` active tuples), `0` taxonomy drift across `12,135` `public.questions` rows (`11,463` active + `672` soft-deleted), `questions_taxonomy_completeness_check`, composite FK `questions_taxonomy_fkey` (`ON UPDATE CASCADE ON DELETE RESTRICT`), hardened `enforce_question_taxonomy_on_write()`, and `user_question_mastery` cascade sync (`0` out-of-sync across `264` rows).
  - Prompts & Edge Functions: `question_generate_v1` (`v1`, `batch_size = 1`), `question_taxonomy_v1` (`v3`), and `enrich-taxonomy` (`v28`, `verify_jwt: false`, dynamic `${treeBySubject.size} Subjects`). *(Note: `extract-questions` inserts `PENDING_REVIEW` drafts with `NULL` taxonomy and `{}` explanation; drafts must pass enrichment before promoting `status = 'APPROVED'` via `reviewAdminService.ts`.)*
- **Verified Checks (`v1.0.386.8.5.2`):**
  - `npx.cmd tsc --noEmit`: exit `0` (`0` errors).
  - `npx.cmd vitest --run --pool=forks --maxWorkers=1`: `84 / 84` Vitest files, `578 / 578` tests passed (`693.29s`).
  - `npx.cmd vite build`: `✓ built in 1m 41s`, `5,605` modules, `220` PWA precache entries (`5891.42 KiB`).

---

## 2. Workstation Rules & Repo Hygiene

1. **Shell & Tooling:** Windows PowerShell 5.1 — use `;` (never `&&`/`||`), run `npm.cmd` / `npx.cmd`, authenticate Git with GitHub CLI (`gh auth setup-git`) before pushing. Keep `powershell.bat` / `powershell.cmd` gitignored and ALWAYS verify zero email/account-ID/local-path leaks before committing.
2. **Clean Working Tree:** Temporary `_tmp_taxonomy_cleanup` workspace deleted cleanly (`0` stray temp artifacts); `QuizConfig` / `useDependentFilters` canonical `sort_order` sorting and repo migrations synced for `main`.
3. **Ports & Multi-Slot Invariant:** Slot 1 (`main` host) uses port `3000`; Worker 1 uses `3001`; Worker 2 uses `3002`. Inspect `pwd` and `git branch --show-current` first.

---

## 3. Active Architecture & Do-Not-Break Invariants (`DEC-0073` – `DEC-0078`)

- **SSOT Timer Policy Helper:** Normalize, validate, and format Learning timer policies through [learningTimerPolicy.ts](../../src/features/mock-tests/utils/learningTimerPolicy.ts) (`QuizSettingsModal` Admin lock precedence `isAdminControlled`).
- **Roadmap Lock Preview & Admin Bypass (`DEC-0074`, `DEC-0075`):** Fetch upcoming scheduled tests (`release_date > now()`) via [fetchSeriesUpcomingTestsPreview](../../src/features/mock-tests/api/catalogAndBundles.ts), keeping `includeScheduled = false` by default and passing `{ includeScheduled: isAdminUser }` / `bypassScheduleLock={isAdminUser}` strictly for Admins.
- **Global Passage Reader & Mobile CBT Toolbar (`DEC-0074`, `DEC-0076`):** Render [`<PassageReaderPanel />`](../../src/features/quiz/components/PassageReaderPanel.tsx) (`~34px` bar with `min-h-[44px]` toggle, `max-h-[56dvh] sm:max-h-[54dvh]`) across Quiz/Learning/CBT/Solutions; keep [`BpscDefaultExamShell.tsx`](../../src/features/mock-tests/components/cbt/BpscDefaultExamShell.tsx) toolbar single-row non-wrapping with Top-Layer `popover="auto"` `ⓘ` source info, [`TestsListPage.tsx`](../../src/features/mock-tests/pages/TestsListPage.tsx) to 2 tabs + header search (`<mark>` highlights), and [`CbtPauseExitDialog.tsx`](../../src/features/mock-tests/components/cbt/CbtPauseExitDialog.tsx) strictly `Cancel` + `Pause & Exit`.
- **15-Subject Pipeline & Haladyna Quality Contract (`DEC-0077`):** Preserve `15` canonical subjects (`378` tuples adding `English` `ENG` & `Hindi` `HIN`), `question_generate_v1` (`batch_size = 1`), and [`mcqQualityValidator.ts`](../../src/features/quiz/utils/mcqQualityValidator.ts) non-blocking advisory lint on importers/editors (blocking only duplicate/blank options, HTML, `key_takeaway`, flattened GFM tables).
- **Permanent Taxonomy DB Locks & Canonical `sort_order` UI (`DEC-0078`):** Keep `questions_taxonomy_completeness_check` (`NULL` tuples strictly for `('EXTRACTED', 'PENDING_REVIEW', 'REJECTED', 'FAILED')`), `questions_taxonomy_fkey` (`ON UPDATE CASCADE ON DELETE RESTRICT`), `user_question_mastery` cascade sync triggers, and parent-scoped `question_taxonomy.sort_order` sorting in [`QuizConfig.tsx`](../../src/features/quiz/components/QuizConfig.tsx) / [`useDependentFilters.ts`](../../src/features/quiz/hooks/useDependentFilters.ts).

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
Continue MindFlow development from docs/handovers/CURRENT_HANDOVER.md (v1.0.386.8.5.2 -> v1.0.387, Blueprint Step 7). Follow GEMINI.md cold-start order first, sync cleanly with origin/main onto a new feature branch, audit enrollment/payment recovery edge cases & Supabase RLS, present a concise System-2 pre-flight + implementation plan before edits, implement end-to-end, verify via Vitest + tsc + vite build + live Chrome DevTools MCP, and execute the full 7-step closeout ritual.
```
