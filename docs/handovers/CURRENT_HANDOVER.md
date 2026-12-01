# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2.5`** *(Gen 2 Step `5L-D`, branch `feat/v1.0.385.8.2.5-play-store-google-auth-audit-fix`)*
  - `package.json`: `1.0.385.8.2.5` | `android/app/build.gradle`: `versionCode 27`, `versionName "1.27"`
- **Verification Proof (post-final-edit):**
  - `npx.cmd tsc --noEmit`: **0 errors** | `npx.cmd vite build`: **5,530 modules, 221 PWA entries (`7581.32 KiB`)**
  - `npx.cmd vitest run src/features/auth src/features/mock-tests/__tests__/v10384BundlesOnboardingSwipe.test.tsx --pool=forks --maxWorkers=1`: **6/6 files, 58/58 tests passed** (`0` failed, `0` skipped — incl. `v1_0_385_8_2_5_googleLoginAndAuthAudit.test.tsx` `8/8`)
  - `npx.cmd cap sync android` + `.\gradlew.bat :app:assembleDebug` + `apkanalyzer.bat`: **`forceCodeForRefreshToken: false` verified in `capacitor.config.json`, `app-debug.apk` (`16,005,733` bytes) built (`BUILD SUCCESSFUL`), manifest `versionCode="27"`, and `MindFlowGoogleAuthPlugin` + `MainActivity` verified inside APK DEX**
  - Chrome DevTools MCP (`http://localhost:3000/#/`): `#/settings` & `#/onboarding?preview=1` at `375x812`: `0` console errors, `0px` horizontal overflow, `19/19` settings buttons `>= 44x44px`
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):**
  - Migrations live up through `20261202003000_v1_0_385_8_2_5_harden_anon_worker_rpcs_and_session_policies.sql`: `anon_can_exec = false` on all 7 internal `SECURITY DEFINER` worker/telemetry RPC overloads (`report_execution_result`, `rollup_and_purge_telemetry`, `trigger_extraction_worker`, `trigger_enrichment_worker`, `retry_source_document`), duplicate `user_active_sessions`/`analytics_events` policies scoped to `service_role`.

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` / `npm.cmd` in PowerShell (`;`, not `&&`), `--pool=forks --maxWorkers=1` for Vitest, `--workers=1` for Playwright. For local Gradle builds on low-RAM hosts, pass `"-Dkotlin.compiler.execution.strategy=in-process" --max-workers=1`.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **strictly `< 10 KB`** (`< 10,240 bytes`).

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0050`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `3–24` `[a-z0-9_.]` `UNIQUE (lower(username))`, enumeration-safe `resolve_login_identifier()`, read-only `ProfilePage` + Dark-Mode `SettingsPage`, owner/admin `profiles` `SELECT` RLS, trigger-synced `public_profiles`, `<GoogleUsernameClaimDialog />` (excluded on `/onboarding`), `useVerificationGate`, 1-tap `Link Google Account` + post-OAuth toast, `[-#:]` regex hygiene (`DEC-0042`–`0045`, `0050`).
- Keep `forceCodeForRefreshToken: false`, native `MindFlowGoogleAuthPlugin` OIDC `idToken` + `90s` recreation recovery (`signOutNativeGoogle()` on logout), `!isTaskRoot()` `MainActivity` launch guard, `CapacitorApp.getLaunchUrl()` PKCE handling, 1-shot `signInWithIdToken` lock retry, `sanitizeTelemetryUrl()`, mounted reload-free `<RestoreAccountModal />`, `0ms` cached profile hydration, expanded cross-user cache purge (`clearUserLocalStorage` + `resetExamContext`), and revoked `anon` internal RPC grants (`DEC-0050`).
- Keep Chatroom `<NativeDialog>` overlays, `3-panel` `MediaLightbox`, `batch_id` albums, Option A composer, window Hold-to-Record + RMS meter, lazy `VoiceNotePlayer` (`Blob` fallback, `media-src https:`), `hidden="until-found"`, private `chat_media`, lazy `registerPlugin`, `useInboxRealtimeSync(userId, roomIds)` + `send-chat-push`, `192`/`512` split PNG icons, and `*/*` Android share filters (`DEC-0046`–`0049`).

---

## 4. Next Target Brief: `v1.0.385.8.3` (Step `5M` — Legacy Header/Dark-Mode Audit & Playwright Stability)
- **Full Spec in [`v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md) (`Step 5M`):** `0` new deps, `0` SQL/Edge Fn edits:
  1. **Legacy Header, Dark-Mode & `navigate(-1)` Migration (`SupportPage.tsx`, `PostPage.tsx`, `ReelCommentsPage.tsx`, `MyReportsPage.tsx` / `PerformanceAnalytics.tsx`, `MainLayout.tsx`):** Migrate remaining legacy sub-pages to `<DedicatedPageHeader />` + `isHeaderHiddenRoute` suppression where appropriate, dark-mode contrast (`dark:bg-slate-950`), `>=44x44px` `type="button"` `active:scale-95` controls, and deterministic back targets (`resolveHardwareBackTarget` + `returnTo`, zero `navigate(-1)`).
  2. **Playwright Dev-Server Hydration Stability (`e2e/mock-tests-smoke.spec.ts`, `playwright.config.ts`):** Harden cold-start `domcontentloaded` / splash readiness so `playwright test --workers=1` passes reliably on initial cold runs.
- **Circuit Breakers:** Check `CB#1` if `>10` files, `CB#5` for `MainLayout` / navigation guards (`useAppBootstrap.ts` OAuth hash parser must stay intact).
- **Queued After `v1.0.385.8.3`:** `v1.0.386` (`Step 6` Offline Mock Caching, Entitlement Hydration & Sync Resilience).

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak scan, commit, push, open & merge PR via `gh`, sync `main`, and output the `v1.0.386` starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.3`)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Plan & execute Gen 2 Bridge Release v1.0.385.8.3 (Step 5M — Legacy Header/Dark-Mode Audit & Playwright Stability) on branch feat/v1.0.385.8.3-legacy-headers-e2e ahead of Step 6 (v1.0.386):
(1) Audit remaining secondary screens (SupportPage, PostPage, ReelCommentsPage, MyReportsPage / PerformanceAnalytics, and MainLayout isHeaderHiddenRoute) — migrate to <DedicatedPageHeader />, dark mode, >=44x44px type="button" active:scale-95 controls, and deterministic returnTo/hierarchical back (zero raw navigate(-1));
(2) Harden cold-start Playwright hydration stability (e2e/mock-tests-smoke.spec.ts / playwright.config.ts) + add comprehensive Vitest unit/component coverage for all v1.0.385.8.3 changes (note: post-OAuth Google Link toast was already shipped in v1.0.385.8.2.5).

Check Circuit Breakers (CB#1 if >10 files, CB#5 for auth/navigation hooks) BEFORE editing; preserve 0 new dependencies; run System-2 Pre-Flight; verify with tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright test --workers=1, supabase_mcp.get_advisors, and Desktop/Mobile Chrome DevTools MCP; complete all 7 Phase 4 closeout steps (<10 KB CURRENT_HANDOVER.md), merge PR & sync main, and output the v1.0.386 starter prompt.
```
