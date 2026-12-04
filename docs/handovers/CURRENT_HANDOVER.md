# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2.8`** *(Gen 2 Step `5M`, branch `feat/v1.0.385.8.2.8-ci-toast-cleanup`)*
  - `package.json`: `1.0.385.8.2.8` | `android/app/build.gradle`: `versionCode 30`, `versionName "1.30"`
- **Verification Proof (post-final-edit):**
  - `npm.cmd run typecheck` (`tsc --noEmit`): **0 errors** | `npx.cmd vite build`: **5,534 modules, 223 PWA entries (`7678.22 KiB`) in 1m 46s**
  - `npm.cmd run test` (`vitest --run --pool=forks --maxWorkers=1`): **63/63 files, 454/454 tests passed in 473.61s** (incl. 5 new tests in `src/lib/tools/downloadHelper.test.ts` and `testTimeout: 30000` in `vitest.config.ts`)
  - Chrome DevTools MCP (`http://localhost:3000/`): verified Desktop (`1280x800`) `#/dashboard` (`0px` overflow, `0` `<44px` controls, `0` console errors) + `#/mcqs/test-series/coming-soon` redirect away from retired placeholder, and Mobile (`390x844`, touch) `#/tools/ascii-art/number` & `#/mcqs/test-series` (`0px` overflow, `0` console errors on `#/mcqs/test-series` navigation)
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):** Migration `20261202094500_v1_0_385_8_2_6_mock_question_stats_reports_feedback.sql` live (`0` advisor errors).

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` / `npm.cmd` in PowerShell (`;`, not `&&`), `--pool=forks --maxWorkers=1` for Vitest, `--workers=1` for Playwright. For Gradle builds on low-RAM hosts, pass `"-Dkotlin.compiler.execution.strategy=in-process" --max-workers=1`.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **strictly `< 10 KB`** (`< 10,240 bytes`).

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0053`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` native IndexedDB (`MindFlowDB` v15 in `src/lib/db.ts`), `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`, `0053`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `public_profiles` security split, owner/admin `profiles` `SELECT`, `<GoogleUsernameClaimDialog />`, `MindFlowGoogleAuthPlugin` (`forceCodeForRefreshToken: false`), Chatroom `<NativeDialog>` overlays, private `chat_media`, `send-chat-push`, and revoked `anon` RPC grants (`DEC-0042`–`0050`).
- Keep `PreparedMockSolutionPage` edge-to-edge (`showAdminUpload={false}` on `<QuizExplanation />`, Option-A Reattempt, `hide-scrollbar mf-h-rail`, lazy `RUNTIME_CONFIG`, `MindFlow Quiz` unselected by default), keep `downloadHelper.ts` on `useNotificationStore`, and preserve CI `npm run typecheck` + `npm run test` gates (`DEC-0051`–`0053`).

---

## 4. Next Target Brief: `v1.0.385.8.2.9` (Step `5N` — Android Google Auth Pinning, Env/Config SSOT & Unused `react-hot-toast` Removal)
- **Circuit Breaker Warning (`CB#2` & `CB#5`):** Modifying Gradle/npm dependencies (`play-services-auth`, `react-hot-toast`, `@codetrix-studio/capacitor-google-auth`) and touching Google Auth plugin configuration triggers `CB#2` and `CB#5` in `AGENTS.md`. **Confirm explicitly with the user before editing `package.json` deps or `android/app/build.gradle` auth deps.**
- **Priority Scope (`v1.0.385.8.2.9` — Wave 2 of 4 Architectural Hardening Releases):**
  1. **Android Auth Dependency Pinning (`android/app/build.gradle`, `package.json`):** Replace dynamic `com.google.android.gms:play-services-auth:18.+` with an explicit pinned version, audit `@codetrix-studio/capacitor-google-auth` (`^3.4.0-rc.4`) compatibility with Capacitor 8 / `MindFlowGoogleAuthPlugin` (`DEC-0050`), and verify `npx.cmd cap sync android` + `assembleDebug`.
  2. **Env/Config Single Source of Truth (`src/lib/supabase.ts`, `src/lib/runtimeConfig.ts`, `src/config/environment.ts`, `src/config/api.ts`, `src/config/dbTables.ts`):** Route `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `LIVE_PROXY_URL` through `environment.ts` (`import.meta.env` / Vite `define`) with safe production fallbacks so existing GH Pages & Capacitor builds never fail when optional secrets are absent; retire stale `src/config/api.ts` placeholders into `DB_TABLES`.
  3. **Dependency Hygiene (`package.json`, `package-lock.json`):** Uninstall unused `react-hot-toast` (zero callers remain after `v1.0.385.8.2.8`).
  4. **Verification:** `npm.cmd run typecheck`, `npm.cmd run test` (`63/63` green), `npx.cmd vite build`, `npx.cmd cap sync android` + `assembleDebug`, and Chrome DevTools MCP auth/bootstrap smoke check (`0` console errors, `0px` overflow).
- **Queued After `v1.0.385.8.2.9`:** `v1.0.385.8.2.10` (`Step 5O` Data/API & Storage Split) -> `v1.0.385.8.2.11` (`Step 5P` UI Monolith Split & PWA Precache Diet) -> `v1.0.385.8.3` (`Step 5Q`, shifted Solution Viewer/APK Audit) -> `v1.0.385.8.4` (`Step 5R`, shifted Legacy Headers/Playwright) -> `v1.0.386` (`Step 6`).

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak scan, commit, push, open & merge PR via `gh`, sync `main`, and output the `v1.0.385.8.2.10` starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.2.9`)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Plan & execute Gen 2 Bridge Release v1.0.385.8.2.9 (Step 5N — Android Google Auth Dependency Pinning, Env/Config SSOT & Unused react-hot-toast Removal) on branch feat/v1.0.385.8.2.9-auth-deps-config-ssot ahead of Step 5O (v1.0.385.8.2.10):
NOTE: Confirm CB#2 (npm/Gradle dependency changes) and CB#5 (auth dependency verification) explicitly with the user before modifying package.json dependencies or android/app/build.gradle auth dependencies.
(1) Pin com.google.android.gms:play-services-auth:18.+ in android/app/build.gradle and audit @codetrix-studio/capacitor-google-auth (^3.4.0-rc.4) alongside MindFlowGoogleAuthPlugin (DEC-0050), verifying cap sync android + assembleDebug;
(2) Centralize SUPABASE_URL, SUPABASE_ANON_KEY, and LIVE_PROXY_URL via src/config/environment.ts (import.meta.env / Vite define) with safe production fallbacks for GH Pages & Android APK builds, and retire stale placeholders in src/config/api.ts in favor of DB_TABLES;
(3) Uninstall unused react-hot-toast from package.json (using npm install/uninstall --legacy-peer-deps);
(4) Run npm run typecheck, full npm run test, vite build, cap sync android + assembleDebug, and Desktop/Mobile Chrome DevTools MCP auth/bootstrap smoke check; complete all 7 Phase 4 closeout steps (<10 KB CURRENT_HANDOVER.md), merge PR & sync main, and output the v1.0.385.8.2.10 starter prompt.
```
