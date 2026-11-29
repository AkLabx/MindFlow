# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2`** *(Gen 2 Bridge Step `5J`, branch `feat/v1.0.385.8.2-verification-gates-apk-polish`)*
  - `package.json`: `1.0.385.8.2` | `android/app/build.gradle`: `versionCode 22`, `versionName "1.22"`
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - `npx.cmd vitest --run --pool=forks --maxWorkers=1`: **54/54 files, 392/392 tests passed** (`AuthPage.test.tsx` `29/29`, `v1_0_385_8_2_verificationGatesAndApkPolish.test.tsx` `5/5`)
  - `npx.cmd vite build`: **5,514 modules, 217 PWA entries (`7370.57 KiB`), 0 CSS minifier warnings** (`.[-:#]{-:#}` eliminated)
  - `npx.cmd playwright test --workers=1`: `e2e/paid-courses-cbt-ux.spec.ts` **passed (`36.7s`)** *(note: `mock-tests-smoke.spec.ts` timed out on local Windows Vite dev-server `domcontentloaded`; zero changes to mock-test runner/listing)*
  - `supabase_mcp.get_advisors` (`sjcfagpjstbfxuiwhlps`): **0 security `ERROR`s, 0 `auth_rls_initplan` warnings, 0 `unindexed_foreign_keys` warnings**
  - Chrome DevTools MCP (`1280x637` & Mobile): **`0px` horizontal overflow, `html/body overscroll-behavior: none`, `SidePanel` active route (`aria-current="page"`), `0` sub-44px visible controls, `0` console errors**
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):**
  - All migrations live & verified: `20261126220000` (`mock_series_bundle_items` live, `0` legacy `MF-` rows, `14` `MIND-` rows), `20261129000000`, `20261129100000`, `v1_0_385_8_1_modular_auth_search_chat_rls_part1`, `v1_0_385_8_1_chat_rls_initplan_fix`, and `public.profiles_full_name_trgm_idx` dropped (`null`).
  - Edge Function live: `register-username-account` (`ACTIVE`, `verify_jwt: false`, bounce-free `<uuid>@noemail.mindflow.internal` signup).
  - **Pending SQL / DDL items:** **None** (`0` pending).

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` (`npx.cmd vite --port 3000`) | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` in PowerShell (`;`, not `&&`), and run full Vitest with `--pool=forks --maxWorkers=1` and Playwright with `--workers=1`.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **under `< 10 KB`** so cold-start hot context stays `< 20 KB`.

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0045`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `3–24` `[a-z0-9_.]` `UNIQUE (lower(username))`, enumeration-safe `resolve_login_identifier()`, read-only `ProfilePage` + Dark-Mode `SettingsPage`, owner/admin `profiles` `SELECT` RLS, trigger-synced `public_profiles`, `<GoogleUsernameClaimDialog />`, `checkUsernameAvailability()` 1-shot retry, `>=44px` outside-`<label>` legal links (`DEC-0042`, `DEC-0043`).
- Keep `isSyntheticPlaceholderEmail()`, `getVisibleAccountEmail()`, `sync_user_profile` `NEW.email` sync, modular `identityVerificationService` + `VerifyIdentityModal`, compact `SidePanel`, `Capacitor.isNativePlatform()` `fixed top-0` header (`DEC-0044`).
- **New (`DEC-0045`):** Keep Community/Chat reads instant while gating writes via `useVerificationGate` + `<VerifyIdentityModal />`; preserve 1-tap `Link Google Account` (`supabase.auth.linkIdentity`) in `SettingsPage` with dual `Google Connected` + `Password Enabled` badges; keep `<UnverifiedAccountBanner />` session-dismissible on `DashboardPage` & `ProfilePage`; scrub `@noemail.mindflow.internal` in `DeleteAccountPage` JSON exports & reject it in `PublicDeletionRequest`; keep `html`/`body` `overscroll-behavior: none`, active-tab scroll-to-top, Android gesture-bar `max(..., env(safe-area-inset-bottom))` clearance, `SidePanel` active-route + pending-verification badge, and `[-#:]` regex hygiene.

---

## 4. Next Target Brief: `v1.0.385.8.3` (APK Polish & E2E Stability Bridge) OR `v1.0.386` (Gen 2 Step 6)
- **Option A (`v1.0.385.8.3` Bridge — Native APK & Auth/UX Polish):**
  1. **Android Capacitor Sync & Native StatusBar/NavigationBar Edge-to-Edge Polish:** Audit `SupportPage` & remaining legacy headers (`PostPage`, `ReelCommentsPage`, `MyReportsPage`) for `<DedicatedPageHeader />` + zero `navigate(-1)` (`OLD-001`) + dark mode parity.
  2. **Email Change & Unlink/Security Guardrails in `SettingsPage`:** Allow verified users to inspect linked providers clearly, handle OAuth link return feedback toast via URL/bootstrap state, and ensure `SettingsPage` reflects newly linked Google identity without reload.
  3. **Playwright E2E Cold-Start Resilience:** Harden `e2e/mock-tests-smoke.spec.ts` initial route hydration wait & add a focused E2E spec covering `AuthPage` / `ProfilePage` / `SidePanel` active-route & verification gates.
- **Option B (`v1.0.386` Gen 2 Step 6):**
  1. Harden 3-tier SWR & `MindFlowDB` entitlement/receipt hydration (`user_course_entitlements` + `mock_series_bundle_items`) with strict locked-payload isolation.
  2. Reconnect & visibility reconciliation (`syncService.ts`, `mockTestsApi.ts`) without wiping `mock_active_attempt_*`.

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak secret/path scan, commit, push, open & merge PR via `gh`, sync `main`, and output the next fresh-chat starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.3` — adjustable after discussion)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Execute Bridge Release v1.0.385.8.3 (Gen 2 Step 5K, ahead of v1.0.386) on branch feat/v1.0.385.8.3-apk-headers-link-ux-e2e (0 new deps; pause & confirm with user per CB#1/CB#3/CB#5 before >10 files, SQL/Edge Fn, or auth edits):
(1) Remaining Legacy Header & Dark-Mode Audit: migrate SupportPage, PostPage, ReelCommentsPage, and MyReportsPage to DedicatedPageHeader + logical back (eliminating raw navigate(-1) per DEC-0002) with full Dark Mode & >=44px touch parity;
(2) Google Account Linking Return-State & Security UX: surface a clear post-OAuth "Google Account Linked" confirmation toast when returning from supabase.auth.linkIdentity() and refresh user identities cleanly without manual reload;
(3) Playwright E2E Stability & Auth/Profile Smoke Coverage: harden e2e/mock-tests-smoke.spec.ts cold Vite startup hydration so 2/2 existing specs pass reliably on Windows, and add a fast E2E check for SidePanel active-route highlighting and unverified soft-banner dismissal.
Run System-2 Pre-Flight; verify with tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright (--workers=1), supabase_mcp.get_advisors, and Desktop/Mobile Chrome DevTools MCP, then complete all 7 Phase 4 closeout steps (keeping CURRENT_HANDOVER.md < 10 KB per DEC-0044), merge PR & sync main, and discuss the v1.0.386 starter prompt.
```
