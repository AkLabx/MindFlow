# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Keep `< 6 KB`. Full spec: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline
- **Last:** **`v1.0.385.5`** *(Step 5E, `feat/v1.0.385.5-quiz-config-hierarchy-perf`)* — `pkg` `1.0.385.5` | Android `1.17` (`17`) *(Prior: `v1.0.385.4` `#1142`)*
- **Proof:** `tsc` `0` err | `vitest` (`51`/`357` in `310.91s`) | `vite build` (`5509` mod, `216` PWA / `7298.96 KiB`) | `playwright` (`2/2`) | Live Desktop `1280x800` & Mobile `390x844` Chromium/DevTools (`0` err, `0px` overflow, `0` `<44px`).
- **PENDING DB:** [`20261126220000_v1_0_384_bundles_shifts_mind_id.sql`](../../supabase/migrations/20261126220000_v1_0_384_bundles_shifts_mind_id.sql) — verify/apply in `v1.0.386` (`sjcfagpjstbfxuiwhlps`).
- **SMTP & Slots:** Brevo (`:587`) + OTP live (`961ms`/`75ms`). Slots: `main` (`:3000`) | `worker-1` (`:3001`) | `worker-2` (`:3002`).

## 2. Critical Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0040`)
- Preserve `<HashRouter>`, auth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`, `mindflow_auth_hydrating`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth (`DEC-0001`..`0006`,`0018`).
- Keep 13-subject `question_taxonomy`, 5-key v3.0 `explanation`, `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer, `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `>=6px` AI orb gap (`DEC-0030`–`0033`).
- Keep `<TestLeaderboardCard />` ONLY in `PreparedMockResultPage` `Leaderboard`, `1:1` `SwipeableTabViewport` + `.mf-h-rail`, `examOnboardingRegistry`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `examDomainGroups`, `compareExamDateShiftsDesc` (`DEC-0029`,`0030`,`0034`).
- Keep `__cbt_meta` stripped, `mindflow_mock_attempt_timing_*`, `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000` + `TimeoutError` guard, zero-tab `AuthPage` (`ReadOnlyEmailField`, stacked Password/OTP, vertical Signup, `AuthHeroShowcase` `<h2>`), `<EmailOtpInput />` (`shouldCreateUser: false`, `mindflow_recovery_otp_pending`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `scroll-mb-28`, `lang="hi"`, `<NativeDialog>`, zero `navigate(-1)` (`DEC-0035`–`0039`).
- Keep `QuizConfig` 5 color-coded cards (`Indigo`/`Emerald`/`Amber`/`Sky`/`Violet`) + `1A` lazy `>=48px` collapsible rows + matching `ActiveFiltersBar` chips, route-locked exam separation + `hasHydratedInitialFiltersRef`, non-destructive pruning + lazy `includeTags` `<4ms` engine, `visibleOptions.length === 0`, `3A` `<TagSearchBottomSheet />`, `2A` default `All (N)` up to `300`, `<CreateQuizModeSheet />`, and `initialMode === 'god'` (`DEC-0040`).

---

## 3. Target Execution Brief: `v1.0.386` (Gen 2 Step 6)
- **Branch:** `feat/v1.0.386-offline-entitlements-sync-resilience` | **Guards:** `<= 10` files (`CB#1`), `0` deps (`CB#2`), ask before remote DDL (`CB#3`).
- **Scope (`v2.0_blueprint.md` Step 6):**
  1. **Remote Migration Sync Check:** Verify `supabase_migrations.schema_migrations` (`sjcfagpjstbfxuiwhlps`) for `20261126220000_v1_0_384_bundles_shifts_mind_id.sql` (`0` `MF-` rows + `mock_series_bundle_items` live); report status or apply with user authorization (`CB#3`).
  2. **3-Tier SWR & `MindFlowDB` Entitlement/Receipt Hydration (`mockTestsApi.ts`, `syncService.ts`):** Harden 0ms cached course entitlements, bundle child unlocks, and purchased series metadata with strict locked-payload isolation (zero test question prefetch before entitlement verification, preserving `MindFlowDB` store names `DEC-0018`).
  3. **Reconnect & Visibility Reconciliation (`syncService.ts`, `mockTestsApi.ts`):** Reconcile stale entitlements and flush queued `mock_test_attempt_submit` / bookmark events cleanly on `online` and `visibilitychange` events without wiping in-progress CBT attempts (`mock_active_attempt_*`, `DEC-0026`/`DEC-0027`) or duplicating submissions.

## 4. Phase 4 Checklist (`v1.0.386`)
1. Bump `package.json` (`1.0.386`) & `android/app/build.gradle` (`18`, `"1.18"`).
2. Write `docs/versions/v1.0.386.md`; update `DECISIONS_MASTER.md` (`DEC-0041`), `APP_JOURNEY_LOG.md`, `v2.0_blueprint.md` (Step 7 `v1.0.387` -> `NEXT`), `CURRENT_HANDOVER.md` (`< 6 KB`); secret-scan, PR/CI merge, sync `main`, output `v1.0.387` prompt.

---

## 5. Starter Prompt for `v1.0.386` (Copy-Paste into Fresh Chat)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Execute Gen 2 Step 6 (v1.0.386) on branch feat/v1.0.386-offline-entitlements-sync-resilience (<= 10 files, 0 new deps): (1) verify remote migration sync status for 20261126220000_v1_0_384_bundles_shifts_mind_id.sql on sjcfagpjstbfxuiwhlps (stop & ask per CB#3 if DDL apply is needed); (2) harden 0ms 3-tier SWR & MindFlowDB course entitlement, bundle child unlock, and receipt hydration in mockTestsApi.ts & syncService.ts with strict locked-payload isolation (zero question prefetch before entitlement verification, preserving MindFlowDB store names and mock_active_attempt_*); (3) reconcile stale entitlements and flush queued mock_test_attempt_submit & bookmark events idempotently on online and visibilitychange reconnects without duplicate submissions.
Run System-2 Pre-Flight; verify with Vitest (offline reload, entitlement expiry/reconciliation & reconnect replay), tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright (--workers=1), and Desktop/Mobile DevTools MCP, then complete all 7 Phase 4 closeout steps and output the v1.0.387 starter prompt.
```
