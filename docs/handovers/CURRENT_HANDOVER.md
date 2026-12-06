# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **READ THIS FIRST.** You operate on **`1 Chat = 1 Version`**. Do NOT read `docs/versions/*` or `docs/APP_JOURNEY_LOG.md` on cold start. Current Ledger Head: [`DEC-0061`](../DECISIONS_MASTER.md) (`OLD-046` retired).

---

## 1. Verified Workspace Baseline & Slot Assignment
- **Current Version:** `v1.0.385.8.4.1` (**Step 5R-B** completed & merged to `main`, `06 December 2026, 11:31 AM IST`; `package.json` & `package-lock.json` at `1.0.385.8.4.1`; Android `build.gradle` `versionCode 33` / `"1.33"`).
- **Verified Green Status:**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - Full Vitest (`npm.cmd run test` -> `vitest --run --pool=forks --maxWorkers=1`): **70/70 files, 488/488 tests passing** (`v10385_8_4_1_adminQuestionBuilder.test.tsx` + `adminQuestionsSync.test.tsx` `6/6` + `questionBuilder.test.tsx` `8/8`)
  - `npx.cmd vite build` + `DEC-0058` Precache Audit: **5,574 modules**, **208 precache entries** (`5104.72 KiB`), **`brokenClosureCount: 0`**
  - Chrome DevTools MCP (`http://localhost:3000/`): Desktop (`1280x800`) & Mobile Touch (`390x844`) verified across `#/admin/test-series/tests/new`, existing `EXPERT CURATED` `2026` `01-15 Nov 2026 • Current Affairs` `120`-Q draft, `#/admin/questions`, and `#/admin/users` (`0` console errors, `0px` overflow, `0` sub-`44px` mobile targets, exact `120` count & `Select All Matching (120)` -> `120 / 300`, `Instant Answer Mode Only` Step 2 untimed UI, masked PII emails).
- **What `v1.0.385.8.4.1` Just Shipped (`DEC-0061`):**
  1. Overhauled Admin Test Builder Step 3 (`QuestionBuilder`, `QuestionSearchPanel`, `QuestionFilterBar`, `QuestionResultCard`, `SelectedQuestionsPanel`, `questionBuilderFilterEngine.ts`) & `/admin/questions`: fixed `118` vs `120` drift via `.order('id', desc)` + student-parity cascading indexed filters, added `Select All Matching (N)`, `25|50|100` paging, Fullscreen + non-sticky Step 3 footer, `BI`/`Detailed` usage cards, `"Move to #N"`, draft recovery, and Bulk Metadata edit.
  2. Cleaned up `instant_only` tests: zeroed `duration_minutes`/`passing_marks`/`negative_marks` on switch, replaced Step 2 timing UI with `Scoring & Schedule` + opt-in cutoff/penalty toggle, updated publish validation (`duration_minutes = 0` valid for `instant_only`), and surfaced `Untimed Learning` labels across Admin & Student cards.
  3. Shipped `adminSecurityUtils.ts` (`sanitizeCsvCell`, `sanitizePostgrestSearchTerm`, `isValidUuid`, masked PII helpers, safe notification links), `ConfirmDialog` + self-demotion guard, visibility-aware polling, Overview `deleted_at` fix, live `AdminHeader` badge, and live Tests/Series Command Palette search.
- **Multi-Slot Port Rule:**
  - **Slot 1 (`d:\MindFlow-main`):** Owner of `main`, Vite port `3000` (`npm.cmd run dev`)
  - **Slot 2 (`worker-1`):** Branch off `origin/main`, Vite port `3001` (`npm.cmd run dev -- --port 3001`)
  - **Slot 3 (`worker-2`):** Branch off `origin/main`, Vite port `3002` (`npm.cmd run dev -- --port 3002`)
  - Always use `npm.cmd` / `npx.cmd` in Windows PowerShell 5.1; run `gh auth setup-git` before pushes; never commit `powershell.bat` or scratch files.

---

## 2. Active Execution Brief: `Step 5S` (`v1.0.385.8.5`) — NEXT
- **Title:** Legacy Header/Dark-Mode Audit (`SupportPage` / `PostPage` / `ReelCommentsPage` / `MyReportsPage`) & Playwright Stability
- **Target Branch:** `feat/v1.0.385.8.5-header-darkmode-playwright-audit` (Slot 1 from `main`, or Slot 2/3 off `origin/main`)
- **Mandates & Circuit Breakers:**
  1. Audit remaining secondary student/community/analytics screens (`SupportPage.tsx`, `PostPage.tsx`, `ReelCommentsPage.tsx`, `MyReportsPage` / `PerformanceAnalytics.tsx`, `MainLayout.tsx`) and migrate them to `<DedicatedPageHeader />` + `isHeaderHiddenRoute` suppression where appropriate, dark-mode surfaces (`dark:bg-slate-950`), `>=44x44px` `type="button"` `active:scale-95` controls, and deterministic back targets (`resolveHardwareBackTarget` + `returnTo`, `OLD-001` zero `navigate(-1)`).
  2. Diagnose and harden local Windows Playwright hydration stability (`e2e/mock-tests-smoke.spec.ts`, `playwright.config.ts`) so cold-start `domcontentloaded` / route readiness passes reliably with `--workers=1`.
  3. Zero new npm/Gradle dependencies, zero SQL/DDL migrations, and zero auth changes; inspect `CB#1` (`>10` files) and `CB#5` (`useHardwareBackButton.ts` / navigation guards) up front before editing.
- **Do-Not-Break Constraints:** Preserve `HashRouter`, OAuth hash interception, `MindFlowDB` v15, `showAdminUpload={false}`, non-persisted Reattempt Mode, `DEC-0058` precache closure, `DEC-0060` 4-Interface + Unified Result/Solution invariants, and `DEC-0061` Admin Filter Parity + `adminSecurityUtils` invariants.

---

## 3. Target Completion Checklist (`v1.0.385.8.5`)
- [ ] Read cold-start files (`CURRENT_HANDOVER.md`, `DECISIONS_MASTER.md`, `v2.0_blueprint.md` Step 5S) and run System-2 Cognitive Pre-Flight; ask confirmation for any Circuit Breakers (`CB#1`/`CB#5`).
- [ ] Migrate `SupportPage.tsx`, `PostPage.tsx`, `ReelCommentsPage.tsx`, `MyReportsPage`/`PerformanceAnalytics.tsx`, and `MainLayout.tsx` + `useHardwareBackButton.ts` cleanly with zero `navigate(-1)` regressions.
- [ ] Stabilize `playwright.config.ts` / `e2e/mock-tests-smoke.spec.ts` so Playwright passes `2/2` cleanly on a cold local dev server (`--workers=1`).
- [ ] Run `npx.cmd tsc --noEmit` (`0` errors), full `npm.cmd run test`, `npx.cmd vite build` + SW precache closure audit, Playwright `2/2`, `supabase_mcp.get_advisors`, and Desktop (`1280x800`) + Mobile Touch (`390x844`) Chrome DevTools MCP checks.
- [ ] Execute all 7 steps of Phase 4 closeout ritual (version bump, `v1.0.385.8.5.md`, `DECISIONS_MASTER.md`, `APP_JOURNEY_LOG.md`, `v2.0_blueprint.md`, overwrite `CURRENT_HANDOVER.md` `<10 KB`, PR + squash merge + sync).

---

## 4. Next-Session Starter Prompt (`v1.0.385.8.5`)
```text
Read GEMINI.md cold-start files in exact order (CURRENT_HANDOVER.md, DECISIONS_MASTER.md, v2.0_blueprint.md Step 5S). We are starting v1.0.385.8.5 (Step 5S): Legacy Header/Dark-Mode/Deterministic-Back Audit (SupportPage, PostPage, ReelCommentsPage, MyReportsPage/PerformanceAnalytics, MainLayout, useHardwareBackButton) + Windows Playwright Hydration Stability (e2e/mock-tests-smoke.spec.ts, playwright.config.ts). Perform your System-2 Cognitive Pre-Flight, inspect the target files, verify all baseline invariants, and ask upfront confirmation for any Circuit Breakers before editing code.
```
