# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 6 KB`. Full spec: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md) (`Step 5I`).

---

## 1. Verified Baseline
- **Last:** **`v1.0.385.8`** *(Step `5H`, `PR #1147` `e8bbe6dc`)* — `pkg` `1.0.385.8` | Android `1.20` (`20`)
- **Proof:** `tsc` `0` err | `vitest` (`52`/`375`, `397s`) | `vite build` (`5511` mod, `216` PWA) | `playwright` (`2/2`) | `get_advisors` (`0` `ERROR`s) | DevTools `1280x800` & `390x844` (`0px` overflow, `0` sub-44px, `0` console err).
- **Live DB & Slots:** `20261129100000` (`public_profiles`) & `20261129000000` **LIVE** (`sjcfagpjstbfxuiwhlps`). Brevo (`:587`) + OTP live. Slots: `main` (`:3000`) | `worker-1` (`:3001`) | `worker-2` (`:3002`). (`v1.0.386` queued next.)

## 2. Critical Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0043`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth (`DEC-0001`..`0006`,`0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer, `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `3–24` `[a-z0-9_.]` `UNIQUE (lower(username))`, enumeration-safe `resolve_login_identifier()`, read-only `ProfilePage` + Dark-Mode `SettingsPage`, owner/admin `profiles` `SELECT` RLS, trigger-synced `public_profiles`, `<GoogleUsernameClaimDialog />`, `checkUsernameAvailability()` 1-shot retry, `>=44px` outside-`<label>` legal links (`DEC-0042`, `DEC-0043`).

---

## 3. Target Brief: `v1.0.385.8.1` (Bridge Step 5I — see `v2.0_blueprint.md`)
- **Branch:** `feat/v1.0.385.8.1-modular-auth-sidepanel-header` | **Guards:** `0` deps (`CB#2`); **STOP & confirm per `CB#1`/`CB#3`/`CB#5` before >10 files, SQL/Edge Fn, or Auth edits**.
- **Items:** (1) Unified Google/Email collision & password-fail recovery (`AuthPage`, `ProfilePage`, `SettingsPage`); (2) `register-username-account` Edge Fn (`<uuid>@noemail.mindflow.internal` hidden, `sync_user_profile` `NEW.email` sync) + modular `'email_otp' | 'phone_otp'` `identityVerificationService` (`VerifyIdentityModal`); (3) Compact `SidePanel.tsx` chrome + `MainLayout.tsx` `Capacitor.isNativePlatform()` `fixed top-0` header vs flexible browser header; (4) `search_profiles_trgm` `@`-strip + prefix `ILIKE`, `chat_*` `auth_rls_initplan`/FK indexes, drop `profiles_full_name_trgm_idx`, `Copy @username` & `SettingsPage` `Retry`.

## 4. Phase 4 Checklist (`v1.0.385.8.1`)
1. Bump `package.json` (`1.0.385.8.1`) & `android/app/build.gradle` (`21`, `"1.21"`).
2. Write `docs/versions/v1.0.385.8.1.md`; update `DECISIONS_MASTER.md` (`DEC-0044`), `APP_JOURNEY_LOG.md`, `v2.0_blueprint.md` (`5I` DONE, `Step 6` `v1.0.386` NEXT), `CURRENT_HANDOVER.md` (`< 6 KB`); secret-scan, PR/CI merge, sync `main`, output `v1.0.386` prompt.

---

## 5. Starter Prompt for `v1.0.385.8.1` (Copy-Paste into Fresh Chat)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Execute Bridge Release v1.0.385.8.1 (Step 5I, ahead of v1.0.386) on branch feat/v1.0.385.8.1-modular-auth-sidepanel-header (0 new deps; pause & confirm with user per CB#1/CB#3/CB#5 before >10 files, SQL/Edge Function deploy, or auth edits):
(1) Unified Google vs Email Account UX: keep 1 Email = 1 Account; add 3 >=44px 1-tap actions (Continue with Google, Login with Email OTP, Set/Reset Password via Recovery OTP) on Create Account existing-email collisions, enumeration-safe Google/OTP fallback buttons on failed Password Sign-In, and clear Password-Link guidance for Google-only users;
(2) Username+Password-Only Signup & Modular Progressive Verification: build bounce-free register-username-account Edge Function (<uuid>@noemail.mindflow.internal, email_confirm: true, hidden from UI), update resolve_login_identifier & sync_user_profile (syncing NEW.email on email_change), grant basic app features immediately with no-recovery signup notice, and ship modular identityVerificationService ('email_otp' live via updateUser+verifyOtp email_change; 'phone_otp' extensible) unlocking Email login, recovery & Paid Checkout;
(3) Compact SidePanel & Native APK Fixed Header: compact SidePanel.tsx top profile & bottom legal/Sign-Out fixed sections so scrollable nav items breathe; fix MainLayout.tsx sticky/relative collision so Capacitor.isNativePlatform() locks the global header fixed at top (with main top offset) while browser mode stays flexible;
(4) Search, Chat RLS & Profile Polish: add '@'-strip + prefix ILIKE in search_profiles_trgm, resolve chat_room_messages/chat_message_reactions auth_rls_initplan + unindexed FKs & drop profiles_full_name_trgm_idx, add 1-tap Copy @username on ProfilePage, and inline Retry on SettingsPage.
Run System-2 Pre-Flight; verify with Vitest, tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright (--workers=1), supabase_mcp.get_advisors, and Desktop/Mobile DevTools MCP, then complete all 7 Phase 4 closeout steps and output the v1.0.386 starter prompt.
```
