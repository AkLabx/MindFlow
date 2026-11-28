# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 6 KB`. Full spec: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline
- **Last:** **`v1.0.385.8`** *(Step `5H`, `feat/v1.0.385.8-public-profiles-oauth-username-polish`)* — `pkg` `1.0.385.8` | Android `1.20` (`20`) *(Prior: `v1.0.385.7`)*
- **Proof:** `tsc` `0` err | `vitest` (`52`/`375`, `397.26s`) | `vite build` (`5511` mod, `216` PWA / `7338.15 KiB`) | `playwright` (`2/2`, `1.2m`) | `supabase_mcp.get_advisors` (`0` `ERROR`s; `0` RLS/policy warnings on `profiles` & `public_profiles`) | Desktop `1280x800` & Mobile `390x844` DevTools MCP (`0px` overflow, `0` sub-44px controls, `0` console err across `#/`, `#/signup`, `#/profile`, `#/settings`, `#/community`, `#/u/admin_mf`).
- **Live DB:** `20261129100000` (`public_profiles` split) & `20261129000000` **LIVE** on `sjcfagpjstbfxuiwhlps`. Check `20261126220000` (`mock_series_bundle_items`, `0` `MF-` rows) in `v1.0.386`.
- **SMTP & Slots:** Brevo (`:587`) + OTP live. Slots: `main` (`:3000`) | `worker-1` (`:3001`) | `worker-2` (`:3002`).

## 2. Critical Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0043`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`, `mindflow_auth_hydrating`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth (`DEC-0001`..`0006`,`0018`).
- Keep 13-subject `question_taxonomy`, 5-key v3.0 `explanation`, `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute` (`/mcqs`, `/notification(s)`, `/mcqs/test-series*`, `/quiz/library*`, `/purchased`, `/profile`, `/settings`), 5-tab footer, `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `>=6px` AI orb gap (`DEC-0030`–`0033`).
- Keep `<TestLeaderboardCard />` ONLY in `PreparedMockResultPage` `Leaderboard`, `1:1` `SwipeableTabViewport` + `.mf-h-rail`, `examOnboardingRegistry`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `examDomainGroups`, `compareExamDateShiftsDesc` (`DEC-0029`–`0034`).
- Keep `__cbt_meta` stripped, `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000` + `TimeoutError` guard, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`, `mindflow_recovery_otp_pending`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `scroll-mb-28`, `lang="hi"`, `<NativeDialog>`, zero `navigate(-1)` (`DEC-0035`–`0039`).
- Keep `QuizConfig` 5-color cards + `1A` lazy rows + Subject->Topic->Sub-Topic auto-unfold, non-destructive pruning + `includeTags` `<4ms`, `<TagSearchBottomSheet />`, `2A` `All (N)` + `<CreateQuizModeSheet />`, Admin-only God-Mode, and Cloudinary `mindflow/mock-series` (`DEC-0040`, `DEC-0041`).
- Keep `3–24` char `[a-z0-9_.]` usernames (`UNIQUE (lower(username))`), `resolve_login_identifier()`, read-only `ProfilePage` + Dark-Mode `SettingsPage`, strict owner/admin `public.profiles` `SELECT` RLS, trigger-synced `public.public_profiles` (`DB_TABLES.USER.PUBLIC_PROFILES`), one-time `<GoogleUsernameClaimDialog />`, `checkUsernameAvailability()` 1-shot retry, and `>=44px` outside-`<label>` legal links (`DEC-0042`, `DEC-0043`).

---

## 3. Target Execution Brief: `v1.0.386` (Gen 2 Step 6)
- **Branch:** `feat/v1.0.386-offline-entitlement-sync` | **Guards:** `<= 10` files (`CB#1`), `0` deps (`CB#2`), **STOP & confirm DDL/RLS (`CB#3`) before applying `20261126220000`**.
- **Scope (`v2.0_blueprint.md` Step 6):**
  1. **Remote Migration Sync (`20261126220000`):** Verify `20261126220000_v1_0_384_bundles_shifts_mind_id.sql` live parity (`mock_series_bundle_items`, `target_route`, `0` `MF-` rows).
  2. **3-Tier SWR & `MindFlowDB` Entitlement Hydration:** Harden `0ms` cached entitlements, bundle unlocks, and `My Purchase` receipts (`mockTestsApi.ts`, `syncService.ts`) with zero locked question prefetch before entitlement verification.
  3. **Reconnect & Visibility Reconciliation:** Flush queued `mock_test_attempt_submit` & bookmark events cleanly on `online`/`visibilitychange` without wiping `mock_active_attempt_*` or duplicating submissions.

## 4. Phase 4 Checklist (`v1.0.386`)
1. Bump `package.json` (`1.0.386`) & `android/app/build.gradle` (`21`, `"1.21"`).
2. Write `docs/versions/v1.0.386.md`; update `DECISIONS_MASTER.md` (`DEC-0044`), `APP_JOURNEY_LOG.md`, `v2.0_blueprint.md` (Step 6 DONE, Step 7 NEXT), `CURRENT_HANDOVER.md` (`< 6 KB`); secret-scan, PR/CI merge, sync `main`, output `v1.0.387` prompt.

---

## 5. Starter Prompt for `v1.0.386` (Copy-Paste into Fresh Chat)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Execute Gen 2 Step 6 (v1.0.386) on branch feat/v1.0.386-offline-entitlement-sync (<= 10 files, 0 new deps; pause & confirm with user per CB#3 before applying 20261126220000_v1_0_384_bundles_shifts_mind_id.sql or any DDL/RLS changes):
(1) Remote Migration Sync Check: verify supabase/migrations/20261126220000_v1_0_384_bundles_shifts_mind_id.sql on sjcfagpjstbfxuiwhlps (mock_series_bundle_items live, 0 MF- student_id rows);
(2) 3-Tier SWR & MindFlowDB Entitlement/Receipt Hydration: harden 0ms cached course entitlements, bundle child unlocks, and purchased series receipts in mockTestsApi.ts & syncService.ts with strict locked-payload isolation (zero test question prefetch before entitlement verification);
(3) Reconnect & Visibility Reconciliation: reconcile stale entitlements and flush queued mock_test_attempt_submit / bookmark events cleanly on online and visibilitychange events without wiping mock_active_attempt_* or duplicating submissions.
Run System-2 Pre-Flight; verify with Vitest, tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright (--workers=1), supabase_mcp.get_advisors, and Desktop/Mobile DevTools MCP, then complete all 7 Phase 4 closeout steps and output the v1.0.387 starter prompt.
```
