# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **READ THIS FIRST.** You operate on **`1 Chat = 1 Version`**. Do NOT read `docs/versions/*` or `docs/APP_JOURNEY_LOG.md` on cold start. Current Ledger Head: [`DEC-0060`](../DECISIONS_MASTER.md) (`OLD-045` retired).

---

## 1. Verified Workspace Baseline & Slot Assignment
- **Current Version:** `v1.0.385.8.4` (**Step 5R** completed & merged to `main`, `06 December 2026, 09:38 AM IST`; `package.json` & `package-lock.json` at `1.0.385.8.4`; Android `build.gradle` `versionCode 33` / `"1.33"`).
- **Verified Green Status:**
  - `npm.cmd run typecheck`: **0 errors**
  - Full Vitest (`npx.cmd vitest --run --pool=forks --maxWorkers=1`): **69/69 files, 483/483 tests passing** (`v10385_8_4_unifiedTestArchitecture.test.tsx` `6/6` + updated `v10385_8_2_6` / `v10385_8_2_10` suites)
  - `npx.cmd vite build` + `DEC-0058` Precache Audit: **5,571 modules**, **206 precache entries** (`5091.73 KiB`), **`BROKEN_STATIC_EDGES=0`**
  - Chrome DevTools MCP (`http://localhost:3000/`): Desktop (`1280x800`) & Mobile Touch (`390x844`) verified across `#/dashboard`, `#/mcqs/test-series`, Prepared Learning & BPSC Mock `TestDetailPage`, `PreparedMockResultPage`, `CustomQuizResultPage` (`Analysis | Solutions` only), and `CustomQuizSolutionPage` (`0` console errors, `0px` overflow, `0` sub-`44px` controls)
- **What `v1.0.385.8.4` Just Shipped (`DEC-0060`):**
  1. Upgraded `LearningSession` with inline `SolutionAskAiCard` below `<QuizExplanation showAdminUpload={false} />` and `showAdminControls` flag; shared directly with Prepared `Instant Answer / Learning Mode` tests (`PreparedMockExamPage`), backed by Mode-First 1-Step onboarding (`TestDetailPage`).
  2. Retired the 4th `mindflow_quiz` CBT skin option (3 clean Mock skins: SSC CGL `TCS iON` + `Eduquity`, and `BpscDefaultExamShell` for BPSC/Expert Mocks + Custom Mock `MockSession` with zero `window.alert` anti-cheat).
  3. Extracted `UnifiedResultHubView` & `UnifiedSolutionViewerView`, upgrading Custom Quizzes (`CustomQuizResultPage` / `CustomQuizSolutionPage` at `/result/:quizId/solution`, `showLeaderboard={false}`) to full Mock Series analysis/review parity while keeping Prepared Mock Leaderboards (`showLeaderboard={true}`) limited to competitive `mock` attempts. *(Admin `GodModeSession`/`GodQuizResult` unchanged.)*
- **Multi-Slot Port Rule:**
  - **Slot 1 (`d:\MindFlow-main`):** Owner of `main`, Vite port `3000` (`npm.cmd run dev`)
  - **Slot 2 (`worker-1`):** Branch off `origin/main`, Vite port `3001` (`npm.cmd run dev -- --port 3001`)
  - **Slot 3 (`worker-2`):** Branch off `origin/main`, Vite port `3002` (`npm.cmd run dev -- --port 3002`)
  - Always use `npm.cmd` / `npx.cmd` in Windows PowerShell 5.1 (avoid bare `npm`/`npx` and bash `&&`). Run `gh auth setup-git` before pushes; never commit `powershell.bat` or scratch files.

---

## 2. Active Execution Brief: `Step 5S` (`v1.0.385.8.5`) — NEXT
- **Title:** Legacy Header/Dark-Mode Audit (`SupportPage` / `PostPage` / `ReelCommentsPage` / `MyReportsPage`) & Playwright Stability
- **Target Branch:** `feat/v1.0.385.8.5-header-darkmode-playwright-audit` (in Slot 1 from `main`, or Slot 2/3 off `origin/main`)
- **Mandates & Circuit Breakers:**
  1. Audit remaining secondary student/community/analytics screens (`SupportPage.tsx`, `PostPage.tsx`, `ReelCommentsPage.tsx`, `MyReportsPage` / `PerformanceAnalytics.tsx`, `MainLayout.tsx`) and migrate them to `<DedicatedPageHeader />` + `isHeaderHiddenRoute` suppression where appropriate, dark-mode surfaces (`dark:bg-slate-950`), `>=44x44px` `type="button"` `active:scale-95` controls, and deterministic back targets (`resolveHardwareBackTarget` + `returnTo`, `OLD-001` zero `navigate(-1)`).
  2. Diagnose and harden local Windows Playwright hydration stability (`e2e/mock-tests-smoke.spec.ts`, `playwright.config.ts`) so cold-start `domcontentloaded` / route readiness passes reliably with `--workers=1`.
  3. Zero new npm/Gradle dependencies, zero SQL/DDL migrations, and zero auth changes; inspect `CB#1` (`>10` files) and `CB#5` (`useHardwareBackButton.ts` / navigation guards) up front before editing.
- **Do-Not-Break Constraints:** Preserve `HashRouter`, OAuth hash interception, `MindFlowDB` v15, `showAdminUpload={false}`, non-persisted Reattempt Mode, `DEC-0058` precache closure, and `DEC-0060` 4-Interface + Unified Result/Solution invariants.

---

## 3. Target Completion Checklist (`v1.0.385.8.5`)
- [ ] Read cold-start files (`CURRENT_HANDOVER.md`, `DECISIONS_MASTER.md`, `v2.0_blueprint.md` Step 5S) and run System-2 Cognitive Pre-Flight; ask confirmation for any Circuit Breakers (`CB#1`/`CB#5`).
- [ ] Migrate `SupportPage.tsx`, `PostPage.tsx`, `ReelCommentsPage.tsx`, `MyReportsPage`/`PerformanceAnalytics.tsx`, and `MainLayout.tsx` + `useHardwareBackButton.ts` cleanly with zero `navigate(-1)` regressions.
- [ ] Stabilize `playwright.config.ts` / `e2e/mock-tests-smoke.spec.ts` so Playwright passes `2/2` cleanly on a cold local dev server (`--workers=1`).
- [ ] Run `npm.cmd run typecheck` (`0` errors), full `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd vite build` + SW precache closure audit, Playwright `2/2`, `supabase_mcp.get_advisors`, and Desktop (`1280x800`) + Mobile Touch (`390x844`) Chrome DevTools MCP checks.
- [ ] Execute all 7 steps of Phase 4 closeout ritual (version bump, `v1.0.385.8.5.md`, `DECISIONS_MASTER.md`, `APP_JOURNEY_LOG.md`, `v2.0_blueprint.md`, overwrite `CURRENT_HANDOVER.md` `<10 KB`, PR + squash merge + sync).

---

## 4. Next-Session Starter Prompt (`v1.0.385.8.5`)
```text
Read GEMINI.md cold-start files in exact order (CURRENT_HANDOVER.md, DECISIONS_MASTER.md, v2.0_blueprint.md Step 5S). We are starting v1.0.385.8.5 (Step 5S): Legacy Header/Dark-Mode/Deterministic-Back Audit (SupportPage, PostPage, ReelCommentsPage, MyReportsPage/PerformanceAnalytics, MainLayout, useHardwareBackButton) + Windows Playwright Hydration Stability (e2e/mock-tests-smoke.spec.ts, playwright.config.ts). Perform your System-2 Cognitive Pre-Flight, inspect the target files, verify all baseline invariants, and ask upfront confirmation for any Circuit Breakers before editing code.
```
