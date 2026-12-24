# MindFlow Live Handover Baton (CURRENT_HANDOVER.md)

> **Cold-Start Instruction:** Always read `CURRENT_HANDOVER.md` -> [`docs/DECISIONS_MASTER.md`](../DECISIONS_MASTER.md) -> [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md). Never load `docs/versions/*` or `docs/APP_JOURNEY_LOG.md` during cold start.

---

## 1. Current Verified State
- **Latest Version:** `v1.0.386.9.7.6` (`24 December 2026`, `feat/v1.0.386.9.7.6-exam-security-batch-c` → `main`)
- **Prior Release Merged:** `v1.0.386.9.7.5` (`PR #1200`, `83330f3c`)
- **CI/CD Policy:** `.github/workflows/deploy.yml` auto-runs on PR & `main` push; `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only.
- **Android Manifest:** `versionCode 44`, `versionName "1.44"` (`android/app/build.gradle`)
- **Supabase Live DB (`sjcfagpjstbfxuiwhlps`):** `20261224080000_v1_0_386_9_7_6_exam_security_and_scoring.sql` applied & verified live via `execute_sql` (`schema_migrations` row not inserted because `apply_migration` hung — committed file matches live DB 1:1). Dead permissive policy `"Block all client-side mutations on questions"` (`USING (false)`) remains harmless.
- **Baseline Health (Verified Post-Final-Edit):**
  - Typecheck (`npx.cmd tsc --noEmit`): `0` errors
  - Build (`npx.cmd vite build`): `5587` modules transformed, `225` PWA precache entries (`5923.82 KiB`), `vendor-capture` decoupled at `201.42 kB`
  - Vitest (11 mock-tests suites locally post-edit; full suite runs in PR CI): `v10386_9_7_6_examSecurityBatchC` (`6/6`), `mockTestsSwrRegression` (`7/7`), `preparedMockScoringReview` (`8/8`), `v10386_offlineEntitlementsSync` (`3/3`), `v10386_9_7_5_batchBPerfAndUx` (`6/6`), `preparedMockExamRunner` (all passed), plus 5 updated legacy suites (`32/32` passed in `166.76s`)
  - Supabase Security & Performance Advisors: **`0` ERRORs**
  - Live Browser (Chrome DevTools MCP `390x844x2,mobile,touch` & `1280x800`): `0` console errors, `0px` horizontal overflow, `POST .../rpc/get_exam_solutions_for_attempt [200]`, `get_mock_test_question_stats [200]`, `get_test_leaderboard [200]`; Result↔Leaderboard parity verified on `ff1a73ce-eb10-499a-a1e8-d2af53e5ab0b` (`-0.66 / 150`, `0.0%`)
- **Previous Dossier:** [`docs/versions/v1.0.386.9.7.6.md`](../versions/v1.0.386.9.7.6.md)

---

## 2. Workstation Slot & Dev Port Rules
| Slot | Workspace Directory | Branch Rule | Dev Port | Preview URL |
| :--- | :--- | :--- | :---: | :--- |
| **Slot 1 (Host)** | Repo root (`main` host) | Sole owner of `main`; pull `origin/main` first; branch `feat/vX.Y.Z-<slug>` | `3000` | `http://localhost:3000/` |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3001` | `http://localhost:3001/` |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3002` | `http://localhost:3002/` |

- Always check `pwd` and branch on startup. Verify Vite startup output before reporting URLs.
- Preserve pre-existing unrelated working tree file `docs/prompts/mock_series_cover_template.md` untouched (never stage or discard it). Never stage `supabase/.temp/`.

---

## 3. Critical Active Invariants (Quick Reference)
- `DEC-0005` / `DEC-0006`: Never remove `<HashRouter>` (`src/App.tsx`) or OAuth hash token interception (`useAppBootstrap.ts`). Zero Guest Mode.
- `DEC-0007` / `DEC-0008`: Native Android APK feel (`>=44x44px` `type="button"` controls, `<KeyboardAwareBottomBar>`, `0px` horizontal overflow), HTML `<dialog>` / `popover="auto"` Top-Layer UI, `<16ms` INP.
- `DEC-0034`: Keep `<TestLeaderboardCard />` exclusive to Result Hub Leaderboard tab.
- `DEC-0060`: Zero `window.alert()` popups in mocks/quizzes (silent `useAntiCheat({ telemetryOnly: true })` / `useNotification()` toasts).
- `DEC-0063`: Offline queue coalescing & locked payload isolation without deleting `mock_active_attempt_*`.
- `DEC-0081`: Never reintroduce mobile `< lg` `max-h-[*dvh]`, `overflow-y-auto`, or `overscroll-contain` inside `PassageReaderPanel.tsx`.
- `DEC-0083` / `DEC-0085`: Never run `DOMPurify.sanitize()` before `<ReactMarkdown>`; keep `isHindiDominantLine()` and bidirectional `LearningSession` swipe.
- `DEC-0087` / `DEC-0089`: Keep `PYQ Papers` hidden when count is `0`; keep `TestsListPage` `#E8ECF2` canvas, `Day-Wise` default, `SeriesViewSettingsSheet`, auto-hiding bottom nav, and mode-pill-free `MockTestListCard` with `bg-amber-500 text-black` index pills.
- `DEC-0090` / `DEC-0091`: Mutually exclusive CBT Submit counts; `QuizNavigationPanel` `Finish Session`; wall-clock `useLearningTimer`; IDB-only LRU question banks (`MAX_CACHED_QUESTION_BANKS = 10`); external `<ExamCountdownClock />`; dynamic `html2canvas`; `data-pace-status="neutral"`.
- `DEC-0092`: Never expose `correct`/`explanation*`/`ask_ai_explanation`/`ai_metadata` inside `get_exam_questions_for_attempt`; never fall back to `public.questions` on hard security/lock RPC errors; keep `enforce_mock_attempt_write_guard()` strictly **`SECURITY INVOKER`**; keep `submit_mock_test_attempt` idempotent for offline `syncService.ts` replay; keep `mock_tests` RLS enforcing `is_free_demo = true OR has_mock_series_access(series_id)`; keep `integrity_flagged = false` on leaderboard & peer stats.
- Zero-Shortcut Rule: No dummy stubs/mocks/placeholders. Never commit secrets, personal emails, tokens, or local OS paths.

---

## 4. Next Planned Release — Blueprint Step 7 (`v1.0.387`): Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification

- **1. Admin Course/Pricing & Enrollment Diagnostic Tools (`src/features/admin/test-series/`, `src/features/admin/financials/`):**
  - Upgrade Admin CMS and Financials views with bulk course/demo controls, Admin `MIND-*` Student-ID enrollment diagnostic lookup (`LOOKUP_STUDENT_FOR_ENROLLMENT`), revoke/extend entitlement diagnostics, and `invalidateAdminCmsCatalogCaches()` propagation.
- **2. Hardened RLS & Locked Question Verification (`supabase/migrations/*`, `PreparedMockExamPage.tsx`, `examQuestionsAndAttempts.ts`):**
  - Stress-test Postgres RLS/RPC policies (`user_course_entitlements`, `payments`, `questions`, `mock_tests`, `mock_test_attempts`) under expired/revoked entitlements so unauthorized question fetches and attempt starts fail closed at both DB and client layers (note: all `11` published series currently have `is_premium = false, price_inr = 0` — test paid entitlement enforcement via rollback-wrapped SQL!).
  - Optional housekeeping check: verify whether to record `20261224080000` in `supabase_migrations.schema_migrations` or remove harmless dead policy `"Block all client-side mutations on questions"` if user approves (`CB#3`).
- **3. Idempotent Payment Retry & Receipt Recovery (`CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, `entitlementsAndPayments.ts`):**
  - Harden interrupted mobile UPI / Razorpay verification retry UX so flaky reconnects reconcile cleanly without double-charging or duplicating `My Purchase` receipt records.

*(Check `CB#1` `>10` files, `CB#3` if any DDL/RLS migration is needed, and `CB#5` entitlement/payment flows upfront before editing.)*

---

## 5. Starter Prompt for Next Chat
```text
Execute MindFlow Blueprint Step 7: v1.0.387 (Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification).

First follow GEMINI.md cold-start order cleanly (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> v2.0_blueprint.md), verify workspace slot & clean origin/main sync (confirm v1.0.386.9.7.6 PR is merged). Check CB#1 (>10 files), CB#3 (DB/RLS migrations if any), and CB#5 (payment/entitlement flows) upfront before modifying code or remote Supabase DDL. Deliver: (1) Admin Course/Pricing & MIND-* Student-ID enrollment diagnostics (bulk demo/paid toggles, LOOKUP_STUDENT_FOR_ENROLLMENT, extend/revoke diagnostics, invalidateAdminCmsCatalogCaches propagation), (2) end-to-end hardened RLS verification under expired/revoked paid entitlements across mock_tests, questions, user_course_entitlements, payments, and mock_test_attempts (rollback-wrapped SQL), and (3) idempotent mobile UPI / Razorpay verification retry & receipt recovery UX on CourseCheckoutDialog, PurchasedCoursesPage, and entitlementsAndPayments.ts. Strictly preserve all active invariants (DEC-0031, DEC-0034, DEC-0060, DEC-0063, DEC-0081, DEC-0083, DEC-0089, DEC-0090, DEC-0091, DEC-0092) and keep docs/prompts/mock_series_cover_template.md untouched. Verify with tsc + vitest + vite build + Supabase Advisors (0 ERRORs) + Chrome DevTools MCP (390x844 & 1280x800), then execute the full 7-step closeout ritual advancing to Blueprint Step 8 (v1.0.388).
```
