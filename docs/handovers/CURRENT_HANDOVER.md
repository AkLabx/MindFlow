# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2.9`** *(Gen 2 Step `5N`, branch `feat/v1.0.385.8.2.9-auth-deps-config-ssot`)*
  - `package.json`: `1.0.385.8.2.9` | `android/app/build.gradle`: `versionCode 31`, `versionName "1.31"`
- **Verification Proof (post-final-edit):**
  - `npm.cmd run typecheck` (`tsc --noEmit`): **0 errors** | `npx.cmd vite build`: **5,535 modules, 223 PWA entries (`7678.62 KiB`) in 1m 45s**
  - `npm.cmd run test` (`vitest --run --pool=forks --maxWorkers=1`): **65/65 files, 461/461 tests passed in 438.34s** (incl. `4/4` in `src/config/__tests__/environmentAndConfig.test.ts` and `3/3` in `src/features/quiz/__tests__/quizLibraryLongPressDelete.test.tsx`)
  - Android: `npx.cmd cap sync android` (`10` plugins in `4.46s`) + `gradlew.bat assembleDebug` (`BUILD SUCCESSFUL in 4m 11s`, `app-debug.apk` `15.29 MB`, `:app:dependencyInsight` confirmed `com.google.android.gms:play-services-auth:18.1.0` across `:app` and `:codetrix-studio-capacitor-google-auth`)
  - Chrome DevTools MCP (`http://localhost:3000/`): verified isolated `#/` Desktop (`1280x800`) + Mobile (`390x844`, touch) (`0` console errors, `0px` overflow, `0` `<44px` controls, live `admin_mf` username lookup via `ENV.SUPABASE_URL`), and signed-in `#/dashboard` + `#/quiz/library` (`0` console errors, `0px` overflow, visible `44x44px` `Delete Quiz` buttons on touch, horizontal card swipe switching tabs cleanly, and `550ms` long-press opening `<ConfirmDialog>`)
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):** Migration `20261202094500_v1_0_385_8_2_6_mock_question_stats_reports_feedback.sql` live (`0` advisor errors).

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` / `npm.cmd` in PowerShell (`;`, not `&&`), `--pool=forks --maxWorkers=1` for Vitest, `--workers=1` for Playwright. For Gradle builds on low-RAM hosts, pass `"-Dkotlin.compiler.execution.strategy=in-process" --max-workers=1`.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **strictly `< 10 KB`** (`< 10,240 bytes`).

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0054`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` native IndexedDB (`MindFlowDB` v15 in `src/lib/db.ts`), `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`, `0053`, `0054`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `public_profiles` security split, owner/admin `profiles` `SELECT`, `<GoogleUsernameClaimDialog />`, `MindFlowGoogleAuthPlugin` (`forceCodeForRefreshToken: false`), Chatroom `<NativeDialog>` overlays, private `chat_media`, `send-chat-push`, and revoked `anon` RPC grants (`DEC-0042`–`0050`).
- Keep `PreparedMockSolutionPage` edge-to-edge (`showAdminUpload={false}` on `<QuizExplanation />`, Option-A Reattempt, `hide-scrollbar mf-h-rail`, lazy `RUNTIME_CONFIG`, `MindFlow Quiz` unselected by default), `downloadHelper.ts` on `useNotificationStore`, CI `typecheck`+`test` gates, pinned `play-services-auth:18.1.0`, `environment.ts` `ENV` SSOT (no `src/config/api.ts`, no `react-hot-toast`), and `useQuizCardLongPressDelete` (no `drag="x"`) (`DEC-0051`–`0054`).

---

## 4. Next Target Brief: `v1.0.385.8.2.10` (Step `5O` — Data/API & Storage Monolith Decomposition)
- **Circuit Breaker Warning (`CB#1` & `CB#4`):** Splitting `mockTestsApi.ts` (`6,787` lines), `adminTestSeriesApi.ts` (`2,036` lines), and `src/lib/db.ts` (`1,392` lines) creates `>10` new submodule files (`CB#1`) and restructures shared module boundaries (`CB#4`). **Confirm explicitly with the user before creating submodule files or refactoring module exports.**
- **Priority Scope (`v1.0.385.8.2.10` — Wave 3 of 4 Architectural Hardening Releases):**
  1. **Decompose `src/features/mock-tests/api/mockTestsApi.ts` (`6,787` lines):** Extract focused domain modules under `src/features/mock-tests/api/` (catalog/bundles, entitlements/payments, exam questions/attempts, scoring/analytics, solutions/reports, cache/sync) while keeping `mockTestsApi.ts` as a 100% backwards-compatible barrel re-export so existing consumers and Vitest `vi.mock(...)` suites pass unchanged.
  2. **Decompose `src/features/admin/test-series/api/adminTestSeriesApi.ts` (`2,036` lines):** Split CMS cache/constants, categories/series CRUD, tests/bundles CRUD, and admin mock analytics into focused modules under `src/features/admin/test-series/api/`, keeping `adminTestSeriesApi.ts` as a complete barrel re-export.
  3. **Decompose `src/lib/db.ts` (`1,392` lines):** Modularize `MindFlowDB` v15 core connection/upgrades, quiz/history stores, vocab/chat stores, and `sync_metadata` cache helpers under `src/lib/db/` while preserving every `indexedDB` store name (`DEC-0004`, `DEC-0018`) and keeping `src/lib/db.ts` exporting `db` and all named helpers intact.
  4. **Verification:** Add barrel/contract smoke checks if helpful, confirm zero circular chunk warnings in `npx.cmd vite build`, pass `npm.cmd run typecheck` + full `npm.cmd run test` (`65/65`+ green without rewriting existing test assertions), and run Desktop/Mobile Chrome DevTools MCP smoke checks (`0` console errors, `0px` overflow).
- **Queued After `v1.0.385.8.2.10`:** `v1.0.385.8.2.11` (`Step 5P` UI Monolith Split & PWA Precache Diet) -> `v1.0.385.8.3` (`Step 5Q`, Solution Viewer/APK Audit) -> `v1.0.385.8.4` (`Step 5R`, Legacy Headers/Playwright) -> `v1.0.386` (`Step 6`).

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json`, `package-lock.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak scan, commit, push, open & merge PR via `gh`, sync `main`, and output the `v1.0.385.8.2.11` starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.2.10`)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Plan & execute Gen 2 Bridge Release v1.0.385.8.2.10 (Step 5O — Data/API & Storage Monolith Decomposition) on branch feat/v1.0.385.8.2.10-data-storage-modularization ahead of Step 5P (v1.0.385.8.2.11):
NOTE: Confirm CB#1 (>10 new submodule files) and CB#4 (shared API/DB barrel contract preservation) explicitly with the user before creating submodule files.
(1) Decompose src/features/mock-tests/api/mockTestsApi.ts (6,787 lines) into cohesive domain submodules under src/features/mock-tests/api/ while keeping mockTestsApi.ts as a 100% backwards-compatible barrel re-export (zero breaking consumer or Vitest vi.mock changes);
(2) Decompose src/features/admin/test-series/api/adminTestSeriesApi.ts (2,036 lines) into cohesive CMS/analytics submodules under src/features/admin/test-series/api/ while preserving adminTestSeriesApi.ts as a full barrel re-export;
(3) Decompose src/lib/db.ts (1,392 lines) into focused submodules under src/lib/db/ while preserving MindFlowDB v15 schema/object store names (DEC-0004, DEC-0018) and all existing src/lib/db.ts exports;
(4) Run npm run typecheck, full npm run test (zero test rewrites/regressions), vite build (zero circular-import regressions), and Desktop/Mobile Chrome DevTools MCP smoke check across #/dashboard, #/mcqs/test-series, #/quiz/library, and #/admin/test-series; complete all 7 Phase 4 closeout steps (<10 KB CURRENT_HANDOVER.md), merge PR & sync main, and output the v1.0.385.8.2.11 starter prompt.
```
