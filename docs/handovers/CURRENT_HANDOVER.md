# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **READ THIS FIRST.** You operate on **`1 Chat = 1 Version`**. Do NOT read `docs/versions/*` or `docs/APP_JOURNEY_LOG.md` on cold start. Current Ledger Head: [`DEC-0062`](../DECISIONS_MASTER.md) (`OLD-047` retired).

---

## 1. Verified Workspace Baseline & Slot Assignment
- **Current Version:** `v1.0.385.8.5` (**Step 5S** completed & merged to `main`, `06 December 2026, 01:18 PM IST`; `package.json` & `package-lock.json` at `1.0.385.8.5`; Android `build.gradle` `versionCode 33` / `"1.33"`).
- **Verified Green Status:**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - Full Vitest (`npm.cmd run test` -> `vitest --run --pool=forks --maxWorkers=1`): **71/71 files, 493/493 tests passing** (`useHardwareBackButton.test.ts` `14/14` + `v10385_8_5_headerDarkModeAudit.test.tsx` `5/5`)
  - `npx.cmd vite build` + `DEC-0058` Precache Audit: **5,574 modules**, **209 precache entries** (`5122.17 KiB`), **`brokenClosureCount: 0`**
  - Playwright E2E (`npx.cmd playwright test --workers=1` on cold dev server): **2/2 passed** (`mock-tests-smoke.spec.ts` `1.4m` + `paid-courses-cbt-ux.spec.ts` `1.6m`)
  - `supabase_mcp.get_advisors` (`security` + `performance`): **0 ERRORs** (`0` SQL/DDL edits)
  - Chrome DevTools MCP (`http://localhost:3000/`): Desktop (`1280x800`) & Mobile Touch (`390x844`) Light/Dark verified across `#/profile/support`, `#/settings/my-reports`, `#/quiz/analytics`, `#/community/post/:id`, and `#/community/reels/:id/comments` (`0` console errors, `0px` overflow, `0` sub-`44px` controls, single `<DedicatedPageHeader>`, zero scroll-lock on reel comments).
- **What `v1.0.385.8.5` Just Shipped (`DEC-0062`):**
  1. Fixed `ROUTES.SETTINGS.MY_REPORTS` in `src/routes/AppRoutes.tsx` to mount `<MyReportsPage />` (preserving `<PerformanceAnalytics />` on `ROUTES.QUIZ.ANALYTICS`), excluded `/community/reels/:id/comments` from `MainLayout.isReelsFullScreen` scroll-lock, expanded `isHeaderHiddenRoute`, and added `resolveSafeReturnPath` (`returnTo`/`from`) to `useHardwareBackButton.ts`.
  2. Migrated `SupportPage.tsx`, `MyReportsPage.tsx`, `PerformanceAnalytics.tsx`, `PostPage.tsx`, `ReelCommentsPage.tsx`, and `CommentThread.tsx` to `<DedicatedPageHeader />`, full dark mode (`dark:bg-slate-950`), `>=44x44px` `type="button"` `active:scale-95` controls, wired Help/Contact `<NativeDialog>`s (`APP.CONTACT_EMAIL`), `<ConfirmDialog>` + `useNotificationStore` (zero `window.confirm`/`alert`), canonical avatars (no synthetic email fallback), and zero `navigate(-1)`.
  3. Stabilized local Windows Playwright (`playwright.config.ts` system Chrome/Edge fallback when bundled Chromium is absent, preserving bundled Chromium on CI) and aligned `e2e/mock-tests-smoke.spec.ts` + `e2e/paid-courses-cbt-ux.spec.ts` with `gotoHydrated()` and `UnifiedResultHubView` / `UnifiedSolutionViewerView`.
- **Multi-Slot Port Rule:**
  - **Slot 1 (`d:\MindFlow-main`):** Owner of `main`, Vite port `3000` (`npm.cmd run dev`)
  - **Slot 2 (`worker-1`):** Branch off `origin/main`, Vite port `3001` (`npm.cmd run dev -- --port 3001`)
  - **Slot 3 (`worker-2`):** Branch off `origin/main`, Vite port `3002` (`npm.cmd run dev -- --port 3002`)
  - Always use `npm.cmd` / `npx.cmd` in Windows PowerShell 5.1; run `gh auth setup-git` before pushes; never commit `powershell.bat` or scratch files.

---

## 2. Active Execution Brief: `Step 6` (`v1.0.386`) — NEXT
- **Title:** Remote Migration Sync (`20261126220000`), Offline Mock Caching, Entitlement/Receipt SWR Hydration & Reconnect Sync Resilience
- **Target Branch:** `feat/v1.0.386-offline-entitlements-sync` (Slot 1 from `main`, or Slot 2/3 off `origin/main`)
- **Mandates & Circuit Breakers:**
  1. **Remote Migration Sync Check:** Inspect `supabase_migrations.schema_migrations` (`project_id: sjcfagpjstbfxuiwhlps`) for `20261126220000_v1_0_384_bundles_shifts_mind_id.sql` (`mock_series_bundle_items` + remaining `MF-` student ID rows). Ask `CB#3` upfront confirmation before applying any remote SQL/DDL.
  2. **3-Tier SWR & `MindFlowDB` Entitlement/Receipt Hydration (`mockTestsApi.ts`, `syncService.ts`, `PurchasedCoursesPage.tsx`):** Harden `0ms` cached course entitlements, bundle child unlocks, and receipt metadata with strict locked-payload isolation (zero test question prefetch before entitlement verification).
  3. **Reconnect & Visibility Reconciliation (`syncService.ts`, `mockTestsApi.ts`):** Reconcile stale entitlements and flush queued `mock_test_attempt_submit` / bookmark events cleanly on `online` and `visibilitychange` without wiping in-progress CBT attempts (`mock_active_attempt_*`) or duplicating submissions.
  4. **Circuit Breakers:** Inspect `CB#1` (`>10` files), `CB#3` (remote SQL apply), and `CB#5` (auth/session/entitlement guards) up front before editing. Zero new npm/Gradle deps.
- **Do-Not-Break Constraints:** Preserve `HashRouter`, OAuth hash interception, `MindFlowDB` v15 store names (`DEC-0018`), `mock_active_attempt_*` exclusion (`DEC-0026`/`DEC-0027`), `showAdminUpload={false}`, non-persisted Reattempt Mode, `DEC-0058` precache closure, `DEC-0060` 4-Interface/Unified Result+Solution invariants, `DEC-0061` Admin parity & `adminSecurityUtils`, and `DEC-0062` header/dark-mode/Playwright stability invariants.

---

## 3. Target Completion Checklist (`v1.0.386`)
- [ ] Read cold-start files (`CURRENT_HANDOVER.md`, `DECISIONS_MASTER.md`, `v2.0_blueprint.md` Step 6), verify `20261126220000` remote migration status, run System-2 Cognitive Pre-Flight, and ask upfront confirmation for any Circuit Breakers (`CB#1`/`CB#3`/`CB#5`).
- [ ] Implement 0ms offline entitlement/receipt SWR hydration + strict locked-payload isolation + reconnect/visibility queue reconciliation in `mockTestsApi` / `syncService` without touching `mock_active_attempt_*`.
- [ ] Add automated Vitest & Playwright tests covering offline reload, entitlement expiry/reconciliation, and duplicate-free reconnect replay.
- [ ] Run `npx.cmd tsc --noEmit` (`0` errors), full `npm.cmd run test`, `npx.cmd vite build` + SW precache closure audit, `npx.cmd playwright test --workers=1`, `supabase_mcp.get_advisors`, and Desktop (`1280x800`) + Mobile Touch (`390x844`) Chrome DevTools MCP checks.
- [ ] Execute all 7 steps of Phase 4 closeout ritual (version bump, `v1.0.386.md`, `DECISIONS_MASTER.md`, `APP_JOURNEY_LOG.md`, `v2.0_blueprint.md`, overwrite `CURRENT_HANDOVER.md` `<10 KB`, PR + squash merge + sync).

---

## 4. Next-Session Starter Prompt (`v1.0.386`)
```text
Read GEMINI.md cold-start files in exact order (CURRENT_HANDOVER.md, DECISIONS_MASTER.md, v2.0_blueprint.md Step 6). We are starting v1.0.386 (Step 6): Remote Migration Sync check (20261126220000_v1_0_384_bundles_shifts_mind_id.sql), Offline Mock Caching, 3-Tier Entitlement/Receipt SWR Hydration with strict locked-payload isolation, and Reconnect/Visibility Sync Resilience. Perform your System-2 Cognitive Pre-Flight, inspect the target files and remote migration state, verify all baseline invariants, and ask upfront confirmation for any Circuit Breakers before editing code or applying SQL.
```
