# MindFlow Live Handover Baton (CURRENT_HANDOVER.md)

> **Cold-Start Instruction:** Always read `CURRENT_HANDOVER.md` -> [`docs/DECISIONS_MASTER.md`](../DECISIONS_MASTER.md) -> [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md). Never load `docs/versions/*` or `docs/APP_JOURNEY_LOG.md` during cold start.

---

## 1. Current Verified State
- **Latest Merged Version:** `v1.0.386.8.5.3` (`13 December 2026, 06:20 PM IST`)
- **Android Manifest:** `versionCode 41`, `versionName "1.41"` (`android/app/build.gradle`)
- **Baseline Health (Verified Post-Final-Edit on Slot 1 `main`):**
  - Typecheck (`tsc --noEmit`): `0` errors
  - Test Suite (`vitest --run --pool=forks --maxWorkers=1`): `85/85` test files, `590/590` tests passed (`831.09s`)
  - Production Build (`npx.cmd vite build`): `5,606` modules, lazy `AdminEditQuestionModal` chunk (`53.41 kB`), `222` PWA precache entries (`5906.83 KiB`)
  - Live Browser Check (Chrome DevTools MCP Desktop `1280x637` & Mobile `500x637`): Verified Instant Mode (`LearningSession`), CBT Mock Mode (`BpscDefaultExamShell`), and Full Solution Viewer (`UnifiedSolutionViewerView` / `PreparedMockSolutionPage`) with `>=44x44px` Edit controls, paused timers/shortcuts, `0px` horizontal overflow, and `0` console errors
  - Supabase Security & Taxonomy (`sjcfagpjstbfxuiwhlps`): `public.questions` `UPDATE` RLS verified for `admin` + `super_admin` (`is_admin()`), `0` Security Advisor `ERROR`s, `15` canonical subjects / `378` tuples (`0` drift across `12,135` rows)
- **Previous Dossier:** [`docs/versions/v1.0.386.8.5.3.md`](../versions/v1.0.386.8.5.3.md)

---

## 2. Workstation Slot & Dev Port Rules
| Slot | Workspace Directory | Branch Rule | Dev Port | Preview URL |
| :--- | :--- | :--- | :---: | :--- |
| **Slot 1 (Host)** | `D:\MindFlow-main` | Sole owner of `main`; pull `origin/main` first; branch `feat/vX.Y.Z-<slug>` | `3000` | `http://localhost:3000/` |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3001` | `http://localhost:3001/` |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3002` | `http://localhost:3002/` |

- Always check `pwd` and branch on startup. Verify Vite startup output before reporting URLs.

---

## 3. Critical Active Invariants (Quick Reference)
- `DEC-0005`: Never remove `<HashRouter>` (`src/App.tsx`) or OAuth hash token interception (`useAppBootstrap.ts`). Zero Guest Mode (`DEC-0006`).
- `DEC-0007` / `DEC-0008`: Native Android APK feel (`>=44x44px` `type="button"` controls, `<KeyboardAwareBottomBar>`, `0px` horizontal overflow), HTML `<dialog>` / `popover="auto"` Top-Layer UI, `<16ms` INP.
- `DEC-0075` / `DEC-0076`: `{ includeScheduled }` defaults strictly to `false` outside Admin callers; keep 2-tab series header (`PYQ Papers | Expert Mocks`), slim `PassageReaderPanel`, and clean `Cancel | Pause & Exit` pause dialogs.
- `DEC-0077` / `DEC-0078`: Haladyna/NBME checks stay non-blocking advisory warnings for PYQs; preserve `15` canonical subjects (`378` tuples) and `questions_taxonomy_fkey` + `questions_taxonomy_completeness_check` + `user_question_mastery` sync triggers.
- `DEC-0079`: Never eagerly import `AdminEditQuestionModal` inside student components — always use `LazyAdminEditQuestionModal` and pause timers/shortcuts/swipes while open.
- Zero-Shortcut Rule: No dummy stubs/mocks/placeholders. Never commit secrets, personal emails, tokens, or local paths (`C:\Users\...`, `D:\...`).

---

## 4. Next Execution Brief: Blueprint Step 7 (`v1.0.387`)
- **Milestone:** **Step 7 (`v1.0.387`) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification**
- **Target Scope:**
  1. **Admin Course/Pricing & Enrollment Diagnostic Tools (`src/features/admin/test-series/`, `src/features/admin/financials/`):** Upgrade Admin CMS and Financials views with bulk course/demo controls, Admin `MIND-*` Student-ID enrollment diagnostic lookup (`LOOKUP_STUDENT_FOR_ENROLLMENT`), revoke/extend entitlement diagnostics, and `invalidateAdminCmsCatalogCaches()` propagation.
  2. **Hardened RLS & Locked Question Verification (`supabase/migrations/*`, `PreparedMockExamPage.tsx`, `examQuestionsAndAttempts.ts`):** Verify database RLS/RPC policies (`user_course_entitlements`, `payments`, `questions`, `mock_test_attempts`) so expired or revoked entitlements cleanly reject unauthorized question fetches and attempt starts at both Postgres RLS and client layers.
  3. **Idempotent Payment Retry & Receipt Recovery (`CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, `entitlementsAndPayments.ts`):** Harden interrupted mobile UPI / Razorpay verification retry UX so flaky reconnects reconcile cleanly without double-charging or duplicating `My Purchase` receipt records.
- **Circuit Breakers to Check Before Editing:** Check `CB#1` (`>10` files), `CB#3` (if any Postgres RLS/RPC migration is needed), and `CB#5` (entitlement/payment boundary changes).

---

## 5. Starter Prompt for Next Chat
```text
Execute Gen 2 Blueprint Step 7 (v1.0.387): Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification.

First follow GEMINI.md cold-start order cleanly (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> v2.0_blueprint.md), confirm workspace slot & clean origin/main sync, inspect Admin Financials/CMS enrollment diagnostics, CourseCheckoutDialog / PurchasedCoursesPage / entitlementsAndPayments.ts idempotent retry recovery, and live Supabase RLS/RPC boundaries (user_course_entitlements, payments, questions, mock_test_attempts) on sjcfagpjstbfxuiwhlps. Present a concise System-2 cognitive pre-flight & file count (checking Circuit Breakers #1/#3/#5 before editing), implement end-to-end on feat/v1.0.387-enrollment-payment-rls-audit, verify with tsc + full vitest + vite build + Supabase Advisors + Chrome DevTools MCP (Desktop & Mobile), and complete the full 7-step closeout & post-merge ritual.
```
