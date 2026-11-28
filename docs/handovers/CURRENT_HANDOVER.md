# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (amended from `< 6 KB` per user governance directive in `v1.0.385.8.1` / `DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.1`** *(Gen 2 Bridge Step `5I`, branch `feat/v1.0.385.8.1-modular-auth-sidepanel-header`)*
  - `package.json`: `1.0.385.8.1` | `android/app/build.gradle`: `versionCode 21`, `versionName "1.21"`
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - `npx.cmd vitest --run --pool=forks --maxWorkers=1`: **53/53 files, 383/383 tests passed**
  - `npx.cmd vite build`: **5,513 modules, 217 PWA entries (`7360.49 KiB`)**
  - `npx.cmd playwright test --workers=1`: **2/2 passed (`1.5m`)**
  - `supabase_mcp.get_advisors` (`sjcfagpjstbfxuiwhlps`): **0 security `ERROR`s, 0 `auth_rls_initplan` warnings, 0 `unindexed_foreign_keys` warnings**
  - Chrome DevTools MCP (`1280x800` & Mobile): **`0px` horizontal overflow, `0` sub-44px visible controls, `0` app runtime console errors**
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):**
  - Migrations live: `20261129000000`, `20261129100000`, `v1_0_385_8_1_modular_auth_search_chat_rls_part1`, `v1_0_385_8_1_chat_rls_initplan_fix`.
  - Edge Function live: `register-username-account` (`ACTIVE`, `verify_jwt: false`, bounce-free `<uuid>@noemail.mindflow.internal` signup).
  - *Pending manual Dashboard SQL Editor / CLI apply (MCP auto-cancels `DROP` / DDL prompts):*
    1. `20261126220000_v1_0_384_bundles_shifts_mind_id.sql` (bundles + `MIND-` backfill).
    2. Single non-destructive cleanup line `DROP INDEX IF EXISTS public.profiles_full_name_trgm_idx;` from `20261129150000_v1_0_385_8_1_modular_auth_search_chat_rls.sql`.

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`D:\MindFlow-main`, `main` owner) = `:3000` (`npx.cmd vite --port 3000`) | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` (not `npm`) in PowerShell (`;`, not `&&`), and run full Vitest with `--pool=forks --maxWorkers=1` and Playwright with `--workers=1`.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **under `< 10 KB`** so detailed next-session handovers fit cleanly inside the `< 20 KB` Cold-Start Hot Context budget.

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0044`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `3–24` `[a-z0-9_.]` `UNIQUE (lower(username))`, enumeration-safe `resolve_login_identifier()`, read-only `ProfilePage` + Dark-Mode `SettingsPage`, owner/admin `profiles` `SELECT` RLS, trigger-synced `public_profiles`, `<GoogleUsernameClaimDialog />`, `checkUsernameAvailability()` 1-shot retry, `>=44px` outside-`<label>` legal links (`DEC-0042`, `DEC-0043`).
- **New (`DEC-0044`):** Never expose `@noemail.mindflow.internal` in any UI or dispatch Email OTP/Recovery to synthetic emails (`isSyntheticPlaceholderEmail()`, `getVisibleAccountEmail()`, `resolve_login_identifier.has_real_email`); keep `sync_user_profile` syncing `NEW.email`; keep modular `identityVerificationService` (`email_otp` live, `phone_otp` extensible) + `VerifyIdentityModal` gating Paid Checkout (`CourseCheckoutDialog`); keep `SidePanel` compact (`~72px` top, Play badge hidden on native); keep `MainLayout` global header `fixed top-0` + `<main>` top offset on `Capacitor.isNativePlatform()` and `relative` (zero `sticky` collision) on web.

---

## 4. Next Target Brief: `v1.0.385.8.2` (Polish Bridge — User-Selected) OR `v1.0.386` (Gen 2 Step 6)
- **Option A (`v1.0.385.8.2` Bridge — Recommended if refining Auth/Profile/APK UX first):**
  1. Community/Chat write guard for `basic_username` unverified accounts (triggering `VerifyIdentityModal` before posting/commenting/messaging).
  2. Dedicated `AuthPage` unit tests for `Username + Password` signup (`register-username-account`), failed Password Sign-In Google/OTP fallbacks, `ProfilePage` `Copy @username`, and `SettingsPage` inline `Retry`.
  3. One-tap `Link Google Account` (`supabase.auth.linkIdentity({ provider: 'google' })`) inside `SettingsPage` Security Settings + `DedicatedPageHeader` native safe-area top polish.
- **Option B (`v1.0.386` Gen 2 Step 6):**
  1. Verify/apply pending `20261126220000` remote migration (`mock_series_bundle_items` + `MIND-` backfill).
  2. Harden 3-tier SWR & `MindFlowDB` entitlement/receipt hydration with strict locked-payload isolation.
  3. Reconnect & visibility reconciliation (`syncService.ts`, `mockTestsApi.ts`) without wiping `mock_active_attempt_*`.

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak secret/path scan, commit, push, open & merge PR via `gh`, sync `main`, and output the next fresh-chat starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.2` — adjustable after discussion)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Execute Bridge Release v1.0.385.8.2 on branch feat/v1.0.385.8.2-verification-guards-auth-polish (0 new deps; pause & confirm with user per CB#1/CB#3/CB#5 before >10 files, SQL/Edge Fn, or auth edits):
(1) Community & Chat Progressive Verification Gate: prompt VerifyIdentityModal (email_otp) before community posts, comments, or chat writes for basic_username accounts while keeping read/browse instant;
(2) Account Linking & Native APK Polish: add 1-tap Link Google Account in SettingsPage Security Settings, verify DedicatedPageHeader safe-area-inset-top & Android back ergonomics, and apply/confirm pending SQL cleanup (profiles_full_name_trgm_idx);
(3) Auth & Profile Regression Coverage: add Vitest tests covering Username+Password signup via register-username-account, failed Password Sign-In Google/OTP fallbacks, ProfilePage Copy @username, and SettingsPage username Retry.
Run System-2 Pre-Flight; verify with tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright (--workers=1), supabase_mcp.get_advisors, and Desktop/Mobile DevTools MCP, then complete all 7 Phase 4 closeout steps (keeping CURRENT_HANDOVER.md < 10 KB) and output the v1.0.386 starter prompt.
```
