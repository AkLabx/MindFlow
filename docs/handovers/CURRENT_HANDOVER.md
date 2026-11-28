# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Keep `< 6 KB`. Full spec: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline
- **Last:** **`v1.0.385.7`** *(Step `5G`, `feat/v1.0.385.7-username-signin-profile-rls`)* — `pkg` `1.0.385.7` | Android `1.19` (`19`) *(Prior: `v1.0.385.6`)*
- **Proof:** `tsc` `0` err | `vitest` (`51`/`368`, `364s`) | `vite build` (`5510` mod, `216` PWA / `7327.51 KiB`) | `playwright` (`2/2`, `1.8m`) | `supabase_mcp.get_advisors` (`0` `ERROR`s) | Desktop `1280x800` & Mobile `390x844` DevTools MCP (`0px` overflow, `0` console err on `/profile` & `/settings`).
- **PENDING DB:** [`20261126220000_v1_0_384_bundles_shifts_mind_id.sql`](../../supabase/migrations/20261126220000_v1_0_384_bundles_shifts_mind_id.sql) — queued for `v1.0.386` (`sjcfagpjstbfxuiwhlps`). (`20261129000000_v1_0_385_7_username_signin_profile_rls.sql` is **LIVE**.)
- **SMTP & Slots:** Brevo (`:587`) + OTP live. Slots: `main` (`:3000`) | `worker-1` (`:3001`) | `worker-2` (`:3002`).

## 2. Critical Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0042`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`, `mindflow_auth_hydrating`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth (`DEC-0001`..`0006`,`0018`).
- Keep 13-subject `question_taxonomy`, 5-key v3.0 `explanation`, `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute` (`/mcqs`, `/notification(s)`, `/mcqs/test-series*`, `/quiz/library*`, `/purchased`, `/profile`, `/settings`), 5-tab footer, `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `>=6px` AI orb gap (`DEC-0030`–`0033`).
- Keep `<TestLeaderboardCard />` ONLY in `PreparedMockResultPage` `Leaderboard`, `1:1` `SwipeableTabViewport` + `.mf-h-rail`, `examOnboardingRegistry`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `examDomainGroups`, `compareExamDateShiftsDesc` (`DEC-0029`–`0034`).
- Keep `__cbt_meta` stripped, `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000` + `TimeoutError` guard, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`, `mindflow_recovery_otp_pending`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `scroll-mb-28`, `lang="hi"`, `<NativeDialog>`, zero `navigate(-1)` (`DEC-0035`–`0039`).
- Keep `QuizConfig` 5-color cards + `1A` lazy rows + progressive Subject->Topic->Sub-Topic auto-unfold, non-destructive pruning + lazy `includeTags` `<4ms`, `<TagSearchBottomSheet />`, `2A` `All (N)` + `<CreateQuizModeSheet />`, Admin-only God-Mode Blueprints, and Cloudinary `mindflow/mock-series` (`DEC-0040`, `DEC-0041`).
- Keep `3–24` char `[a-z0-9_.]` `UNIQUE (lower(username))`, enumeration-safe `resolve_login_identifier()` (never probe `auth.users` on email inputs; keep `resolved_email` volatile + display `@username` & `masked_email`), `0` `anon` grants on `public.profiles`, read-only Style A `ProfilePage` (6 fields + `FREE`/`PLUS`/`PRO` avatar rings with `'spark'->'PLUS'`, `"Saved Quizzes"`, `profile-student-id` Copy, `ManageTargetExamsModal`), and Dark-Mode `SettingsPage` (`DEC-0042`).

---

## 3. Target Execution Brief: `v1.0.386` (Gen 2 Step 6)
- **Branch:** `feat/v1.0.386-offline-entitlement-sync` | **Guards:** `<= 10` files (`CB#1`), `0` deps (`CB#2`), **STOP & confirm DDL/RLS (`CB#3`) before applying `20261126220000`**.
- **Scope (`v2.0_blueprint.md` Step 6):**
  1. **Remote Migration Sync (`20261126220000`):** Verify/apply `20261126220000_v1_0_384_bundles_shifts_mind_id.sql` remotely (`mock_series_bundle_items`, `target_route`, `0` `MF-` rows).
  2. **3-Tier SWR & `MindFlowDB` Entitlement Hydration:** Harden `0ms` cached entitlements, bundle unlocks, and `My Purchase` receipts (`mockTestsApi.ts`, `syncService.ts`) with zero locked question prefetch before entitlement verification.
  3. **Reconnect & Visibility Reconciliation:** Flush queued `mock_test_attempt_submit` & bookmark events cleanly on `online`/`visibilitychange` without wiping `mock_active_attempt_*` or duplicating submissions.

## 4. Phase 4 Checklist (`v1.0.386`)
1. Bump `package.json` (`1.0.386`) & `android/app/build.gradle` (`20`, `"1.20"`).
2. Write `docs/versions/v1.0.386.md`; update `DECISIONS_MASTER.md` (`DEC-0043`), `APP_JOURNEY_LOG.md`, `v2.0_blueprint.md` (Step 6 DONE, Step 7 NEXT), `CURRENT_HANDOVER.md` (`< 6 KB`); secret-scan, PR/CI merge, sync `main`, output `v1.0.387` prompt.

---

## 5. Starter Prompt for `v1.0.386` (Copy-Paste into Fresh Chat)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Execute Gen 2 Step 6 (v1.0.386) on branch feat/v1.0.386-offline-entitlement-sync (<= 10 files, 0 new deps; pause & confirm with user per CB#3 before applying 20261126220000_v1_0_384_bundles_shifts_mind_id.sql or any DDL/RLS changes):
(1) Remote Migration Sync Check: verify/apply supabase/migrations/20261126220000_v1_0_384_bundles_shifts_mind_id.sql on sjcfagpjstbfxuiwhlps (mock_series_bundle_items live, 0 MF- student_id rows);
(2) 3-Tier SWR & MindFlowDB Entitlement/Receipt Hydration: harden 0ms cached course entitlements, bundle child unlocks, and purchased series receipts in mockTestsApi.ts & syncService.ts with strict locked-payload isolation (zero test question prefetch before entitlement verification);
(3) Reconnect & Visibility Reconciliation: reconcile stale entitlements and flush queued mock_test_attempt_submit / bookmark events cleanly on online and visibilitychange events without wiping mock_active_attempt_* or duplicating submissions.
Run System-2 Pre-Flight; verify with Vitest, tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright (--workers=1), supabase_mcp.get_advisors, and Desktop/Mobile DevTools MCP, then complete all 7 Phase 4 closeout steps and output the v1.0.387 starter prompt.
```
