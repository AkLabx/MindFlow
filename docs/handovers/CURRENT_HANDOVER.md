# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2.1`** *(Gen 2 Bridge Step `5K`, `feat/v1.0.385.8.2.1-chatroom-media-ux-inbox`)*
  - `package.json`: `1.0.385.8.2.1` | `android/app/build.gradle`: `versionCode 23`, `versionName "1.23"`
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - `npx.cmd vitest --run --pool=forks --maxWorkers=1`: **55/55 files, 402/402 tests passed** (`v1_0_385_8_2_1_chatroomMediaUx.test.tsx` `9/9`, `useHardwareBackButton.test.ts` `14/14`, `communityApi.publicProfiles.test.ts` `4/4`, `AuthPage.test.tsx` `29/29`)
  - `npx.cmd vite build`: **5,515 modules, 217 PWA entries (`7397.77 KiB`), 0 CSS minifier warnings**
  - `npx.cmd playwright test --workers=1`: **2/2 passed (`1.4m`)** (`mock-tests-smoke.spec.ts` `38.1s`, `paid-courses-cbt-ux.spec.ts` `36.2s`)
  - `supabase_mcp.get_advisors` (`sjcfagpjstbfxuiwhlps`): **0 security `ERROR`s, 0 `auth_rls_initplan`, 0 `unindexed_foreign_keys`**
  - Chrome DevTools MCP (`1280x800` & Mobile `390x844`): `#/profile`, `#/messages`, `#/messages/:roomId`, and `#/dashboard` `SidePanel` verified with **`0px` overflow, `0` sub-44px controls, `0` console errors**
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):**
  - Migrations live (`0` pending SQL): `20261126220000` (`mock_series_bundle_items`, `0` `MF-` / `14` `MIND-` rows), `20261129000000`, `20261129100000`, `v1_0_385_8_1_modular_auth_search_chat_rls_part1`, `v1_0_385_8_1_chat_rls_initplan_fix`, `profiles_full_name_trgm_idx` dropped.
  - Edge Function live: `register-username-account` (`ACTIVE`, `verify_jwt: false`).

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` in PowerShell (`;`, not `&&`), `--pool=forks --maxWorkers=1` for Vitest, `--workers=1` for Playwright.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **strictly `< 10 KB`** (`< 10,240 bytes`).

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0046`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `3–24` `[a-z0-9_.]` `UNIQUE (lower(username))`, enumeration-safe `resolve_login_identifier()`, read-only `ProfilePage` + Dark-Mode `SettingsPage`, owner/admin `profiles` `SELECT` RLS, trigger-synced `public_profiles`, `<GoogleUsernameClaimDialog />`, `checkUsernameAvailability()` 1-shot retry, `>=44px` outside-`<label>` legal links (`DEC-0042`, `DEC-0043`).
- Keep `isSyntheticPlaceholderEmail()`, `getVisibleAccountEmail()`, `sync_user_profile` `NEW.email` sync, modular `identityVerificationService` + `VerifyIdentityModal`, compact `SidePanel`, `Capacitor.isNativePlatform()` `fixed top-0` header (`DEC-0044`).
- Keep Community/Chat writes gated via `useVerificationGate` + `<VerifyIdentityModal />`, 1-tap `Link Google Account`, `<UnverifiedAccountBanner />`, scrubbed exports, `overscroll-behavior: none`, active-tab scroll-to-top, `SidePanel` active-route/badge, `[-#:]` regex hygiene (`DEC-0045`).
- Keep chat overlays inside `<NativeDialog>`, `URL.revokeObjectURL()` cleanup, `VoiceNotePlayer` `totalDuration`-free `Audio` deps, `MediaLightbox` zoom/swipe lock, `returnTo`/`inboxReturnTo` back state, `useNotificationStore` copy toasts, real `unread_count` + `last_message_status`, and badged `↓` smart scroll (`DEC-0046`).

---

## 4. Next Target Brief: `v1.0.385.8.3` (Legacy Header/Dark-Mode Audit, Link Toast & E2E Stability — Step `5L`)
- **Active Target (`v1.0.385.8.3` — Step `5L`, ahead of `v1.0.386`, `0` new deps, `0` SQL/Edge Fn edits):**
  1. **Legacy Header, Dark-Mode & `navigate(-1)` Migration (`SupportPage.tsx`, `PostPage.tsx`, `ReelCommentsPage.tsx`, `MyReportsPage` / `PerformanceAnalytics`):** Audit and migrate remaining legacy sub-pages to `<DedicatedPageHeader />` (`isHeaderHiddenRoute` in `MainLayout.tsx` where needed), full dark mode (`dark:bg-slate-950`), `>=44x44px` `type="button"` `active:scale-95` controls, `env(safe-area-inset-top/bottom)`, and deterministic logical back (`resolveHardwareBackTarget` + `returnTo`, zero `navigate(-1)` per `DEC-0002`).
  2. **Post-OAuth `Link Google Account` Confirmation Toast (`SettingsPage.tsx`, `AuthContext.tsx`):** Surface clear toast/feedback when returning from `supabase.auth.linkIdentity({ provider: 'google' })` OAuth redirect, ensuring `Google Connected` + `Password Enabled` badges sync cleanly.
  3. **Playwright Hydration Stability (`e2e/mock-tests-smoke.spec.ts`, `playwright.config.ts`):** Inspect and harden cold Vite dev-server readiness / `domcontentloaded` wait paths so both Playwright E2E specs pass reliably on Windows.
  4. **Vitest Regression Coverage:** Add unit/integration tests covering migrated legacy headers/back targets, post-OAuth Google-link toast state, and dark-mode/`>=44px` compliance.
- **After `v1.0.385.8.3`:** Proceed to **`v1.0.386`** (Gen 2 Step `6`: Offline Mock Caching, Entitlement/Receipt SWR Hydration & Reconnect Sync Resilience).

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak secret/path scan, commit, push, open & merge PR via `gh`, sync `main`, and output the next starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.3`)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Execute Bridge Release v1.0.385.8.3 (Legacy Header/Dark-Mode Audit, Post-OAuth Link Toast & Playwright Stability) on branch feat/v1.0.385.8.3-legacy-headers-oauth-toast-e2e (0 new deps, 0 SQL/Edge Fn edits; pause & confirm per CB#1/CB#5 before >10 files or navigation/auth callback edits):

(1) Legacy Header, Dark-Mode & Logical Back Audit: migrate SupportPage, PostPage, ReelCommentsPage, and MyReportsPage (plus MainLayout isHeaderHiddenRoute & useHardwareBackButton where applicable) to DedicatedPageHeader, full dark mode, >=44x44px type="button" active:scale-95 controls, safe-area insets, and deterministic back routing (zero navigate(-1) per DEC-0002);
(2) Post-OAuth Link Google Account Confirmation Toast: ensure SettingsPage / AuthContext display a clear confirmation toast after returning from supabase.auth.linkIdentity({ provider: 'google' }) OAuth redirect and sync Google Connected + Password Enabled badges immediately;
(3) Playwright Dev-Server Hydration Stability: audit e2e/mock-tests-smoke.spec.ts and playwright.config.ts to eliminate cold-start domcontentloaded timeouts on Windows;
(4) Comprehensive Vitest Coverage: add tests for the migrated pages, back routing, and post-OAuth link confirmation toast.

Run System-2 Pre-Flight; verify with tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright (--workers=1), supabase_mcp.get_advisors, and Desktop/Mobile Chrome DevTools MCP, then complete all 7 Phase 4 closeout steps (keeping CURRENT_HANDOVER.md < 10 KB per DEC-0044), merge PR & sync main, and output the v1.0.386 starter prompt.
```
