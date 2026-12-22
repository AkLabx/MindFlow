# MindFlow Live Handover Baton (CURRENT_HANDOVER.md)

> **Cold-Start Instruction:** Always read `CURRENT_HANDOVER.md` -> [`docs/DECISIONS_MASTER.md`](../DECISIONS_MASTER.md) -> [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md). Never load `docs/versions/*` or `docs/APP_JOURNEY_LOG.md` during cold start.

---

## 1. Current Verified State
- **Latest Version:** `v1.0.386.9.7.1` (`22 December 2026`, `feat/v1.0.386.9.7.1-daywise-dual-view-rc-sync` -> `main`)
- **CI/CD Policy:** `.github/workflows/deploy.yml` auto-runs on PR & `main` push; `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only (trigger on demand via `gh workflow run android-build.yml --ref main` when requested).
- **Android Manifest:** `versionCode 44`, `versionName "1.44"` (`android/app/build.gradle`)
- **Baseline Health (Verified Post-Final-Edit):**
  - Typecheck (`tsc --noEmit`): `0` errors
  - Test Suite: `paidCoursesAndCbtUX` (`18/18`), `v10386_9_7_tre4ExpertTracks` (`3/3`), `v10386_9_7_1_dualViewAndPypHide` (`4/4`), `roadmapLockView` (`5/5`) passed (`30/30`)
  - Build (`vite build`): `5583` modules transformed, `222` PWA precache entries (`5866.36 KiB`)
  - Live Browser (Chrome DevTools MCP): Desktop (`1280x800`) & Mobile (`390x844`) verified on `BPSC TRE 4.0 English` — `PYQ Papers` hidden, `Expert Mocks 57`, `Day-Wise` default, `W1–W9` + `60` day pills, color-coded subject chips, `?view=day&day=8` + `localStorage` persistence, `POST /rpc/get_series_published_tests_summary [200]`, `0px` overflow, `0` console errors.
  - Supabase (`sjcfagpjstbfxuiwhlps`): Migration `20261222083000_add_mock_test_track_schedule_and_light_rpc.sql` applied; `57` tests (`22` RC `Day 01–22`, `7` each `Lit`/`Grammar`/`GS`/`Science`/`Math` `Day 01–07`), `53` obsolete RC questions soft-deleted (`deleted_at = now()`, `block_question_delete` kept intact), `MAT356` normalized, `audit_question_format_issues()` → **`0` rows**.
- **Previous Dossier:** [`docs/versions/v1.0.386.9.7.1.md`](../versions/v1.0.386.9.7.1.md)

---

## 2. Workstation Slot & Dev Port Rules
| Slot | Workspace Directory | Branch Rule | Dev Port | Preview URL |
| :--- | :--- | :--- | :---: | :--- |
| **Slot 1 (Host)** | Repo root (`main` host) | Sole owner of `main`; pull `origin/main` first; branch `feat/vX.Y.Z-<slug>` | `3000` | `http://localhost:3000/` |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3001` | `http://localhost:3001/` |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3002` | `http://localhost:3002/` |

- Always check `pwd` and branch on startup. Verify Vite startup output before reporting URLs.

---

## 3. Critical Active Invariants (Quick Reference)
- `DEC-0005`: Never remove `<HashRouter>` (`src/App.tsx`) or OAuth hash token interception (`useAppBootstrap.ts`). Zero Guest Mode (`DEC-0006`).
- `DEC-0007` / `DEC-0008`: Native Android APK feel (`>=44x44px` `type="button"` controls, `<KeyboardAwareBottomBar>`, `0px` horizontal overflow), HTML `<dialog>` / `popover="auto"` Top-Layer UI, `<16ms` INP.
- `DEC-0075` / `DEC-0076`: `{ includeScheduled }` defaults strictly to `false` outside Admin callers; slim `PassageReaderPanel` header, clean `Cancel | Pause & Exit` pause dialogs.
- `DEC-0079`: Always use `LazyAdminEditQuestionModal` and pause timers/shortcuts/swipes while open.
- `DEC-0083`: Never run `DOMPurify.sanitize()` before `<ReactMarkdown>`; keep `audit_question_format_issues()` at `0` rows after uploads.
- `DEC-0085`: Keep `isHindiDominantLine()` in `explanationParser.ts` and bidirectional `LearningSession` swipe (last-Q blocked).
- `DEC-0086` / `DEC-0087`: Keep `PYQ Papers` tab hidden strictly when count is `0` (`visibleSourceTabs`); keep `Day-Wise` default when `track_key`/dated multi-track schedule exists (`Subject-Wise` square-box rail intact); prefer explicit `mock_tests.track_key`/`schedule_day` over title regex; use `SECURITY INVOKER` `get_series_published_tests_summary()` for list views (omitting `question_ids`); keep `returnTo = pathname + search` & `mindflow:series-back-request` search dismissal; keep `block_question_delete` trigger intact (soft-delete via `deleted_at`).
- Zero-Shortcut Rule: No dummy stubs/mocks/placeholders. Never commit secrets, personal emails, tokens, or local OS paths.

---

## 4. Next Execution Brief: Blueprint Step 7 (`v1.0.387`)
- **Milestone:** **Step 7 (`v1.0.387`) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification**
- **Target Scope:**
  1. **Admin Course/Pricing & Enrollment Diagnostic Tools (`src/features/admin/test-series/`, `src/features/admin/financials/`):** Upgrade Admin CMS and Financials views with bulk course/demo controls, Admin `MIND-*` Student-ID enrollment diagnostic lookup, revoke/extend diagnostics, and `invalidateAdminCmsCatalogCaches()` propagation.
  2. **Hardened RLS & Locked Question Verification:** Address the verified `v1.0.386.9.7.1` RLS audit finding — `mock_tests` `SELECT` RLS enforces `release_date <= now()`, **but** does NOT yet enforce `user_course_entitlements` for paid series (`price_inr > 0`, `is_free_demo = false`), and `public.questions` `SELECT` policy is `TO public USING (true)`. Plan a non-breaking paid-gating boundary without breaking Custom Quiz Studio / Subject Hub.
  3. **Idempotent Payment Retry & Receipt Recovery (`CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, `entitlementsAndPayments.ts`):** Harden interrupted mobile UPI / Razorpay verification retry UX so flaky reconnects reconcile cleanly without double-charging or duplicating receipts.
- **Circuit Breakers to Check Before Editing:** Check `CB#1` (`>10` files), `CB#3` (RLS/RPC migrations), and `CB#5` (entitlement/payment boundary changes).

---

## 5. Starter Prompt for Next Chat
```text
Execute Gen 2 Blueprint Step 7 (v1.0.387): Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification.

First follow GEMINI.md cold-start order cleanly (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> v2.0_blueprint.md), confirm workspace slot & clean origin/main sync, inspect Admin Financials/CMS enrollment diagnostics, CourseCheckoutDialog / PurchasedCoursesPage / entitlementsAndPayments.ts idempotent retry recovery, and live Supabase RLS/RPC boundaries (note: mock_tests SELECT RLS checks release_date but NOT user_course_entitlements for paid courses, and questions SELECT is TO public USING (true)). Present a concise System-2 cognitive pre-flight & file count (checking Circuit Breakers #1/#3/#5 before editing), implement end-to-end on feat/v1.0.387-enrollment-payment-rls-audit, verify with tsc + full vitest + vite build + Supabase Advisors + Chrome DevTools MCP (Desktop & Mobile), and complete the full 7-step closeout & post-merge ritual.
```
