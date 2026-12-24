# MindFlow Live Handover Baton (CURRENT_HANDOVER.md)

> **Cold-Start Instruction:** Always read `CURRENT_HANDOVER.md` -> [`docs/DECISIONS_MASTER.md`](../DECISIONS_MASTER.md) -> [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md). Never load `docs/versions/*` or `docs/APP_JOURNEY_LOG.md` during cold start.

---

## 1. Current Verified State
- **Latest Version:** `v1.0.386.9.7.5` (`24 December 2026`, `feat/v1.0.386.9.7.5-exam-ux-perf-batch-b` → `main`)
- **Prior Release Merged:** `v1.0.386.9.7.4` (`PR #1199`, `5c679e3f`, Deploy run `51479998487` `success`)
- **CI/CD Policy:** `.github/workflows/deploy.yml` auto-runs on PR & `main` push; `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only.
- **Android Manifest:** `versionCode 44`, `versionName "1.44"` (`android/app/build.gradle`)
- **Baseline Health (Verified Post-Final-Edit):**
  - Typecheck (`npx.cmd tsc --noEmit`): `0` errors
  - Vitest Exam & Quiz Suites: `31/31` files (`218` tests verified: `214` passed in full sweep + all `4` fixed suites + `6/6` new `v10386_9_7_5_batchBPerfAndUx` + `7/7` `mockTestsSwrRegression` re-verified cleanly)
  - Build (`npx.cmd vite build`): `5587` modules transformed, `224` PWA precache entries (`5913.84 KiB`), `vendor-capture` (`html2canvas`, `201.42 kB`) dynamically imported out of `QuizQuestionDisplay`
  - Live Browser (Chrome DevTools MCP `390x844x2,mobile,touch` & `1280x800`): `0` console errors, `0px` horizontal overflow, `0` sub-44px buttons in `LearningSession` (`62.4px` merged header), live `localStorage` dropped `8511.6 KB → 2656.9 KB` (`-68.8%`, `0` question keys), `<ExamCountdownClock />` ticked live `49:04 → 48:50`, `CbtPauseExitDialog` live snapshot fix applied
- **Previous Dossier:** [`docs/versions/v1.0.386.9.7.5.md`](../versions/v1.0.386.9.7.5.md)

---

## 2. Workstation Slot & Dev Port Rules
| Slot | Workspace Directory | Branch Rule | Dev Port | Preview URL |
| :--- | :--- | :--- | :---: | :--- |
| **Slot 1 (Host)** | Repo root (`main` host) | Sole owner of `main`; pull `origin/main` first; branch `feat/vX.Y.Z-<slug>` | `3000` | `http://localhost:3000/` |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3001` | `http://localhost:3001/` |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3002` | `http://localhost:3002/` |

- Always check `pwd` and branch on startup. Verify Vite startup output before reporting URLs.
- Preserve pre-existing unrelated working tree file `docs/prompts/mock_series_cover_template.md` untouched (never stage or discard it).

---

## 3. Critical Active Invariants (Quick Reference)
- `DEC-0005` / `DEC-0006`: Never remove `<HashRouter>` (`src/App.tsx`) or OAuth hash token interception (`useAppBootstrap.ts`). Zero Guest Mode.
- `DEC-0007` / `DEC-0008`: Native Android APK feel (`>=44x44px` `type="button"` controls, `<KeyboardAwareBottomBar>`, `0px` horizontal overflow), HTML `<dialog>` / `popover="auto"` Top-Layer UI, `<16ms` INP.
- `DEC-0034`: Keep `<TestLeaderboardCard />` exclusive to Result Hub Leaderboard tab.
- `DEC-0081`: Never reintroduce mobile `< lg` `max-h-[*dvh]`, `overflow-y-auto`, or `overscroll-contain` inside `PassageReaderPanel.tsx`.
- `DEC-0083` / `DEC-0085`: Never run `DOMPurify.sanitize()` before `<ReactMarkdown>`; keep `isHindiDominantLine()` and bidirectional `LearningSession` swipe.
- `DEC-0087` / `DEC-0089`: Keep `PYQ Papers` hidden when count is `0`; keep `TestsListPage` `#E8ECF2` canvas, `Day-Wise` default, `SeriesViewSettingsSheet`, auto-hiding bottom nav, and mode-pill-free `MockTestListCard` with `bg-amber-500 text-black` index pills.
- `DEC-0090`: Keep CBT Submit dialog counts mutually exclusive summing strictly to `totalQuestions`; keep `QuizNavigationPanel` `Finish Session` visible whenever `answered > 0`; keep `useLearningTimer` anchored to `deadlineMsRef` + `visibilitychange`; keep `QuestionMapDrawer` header/close pinned outside scroll container; keep `usePaidScreenSecurity` reactive to `test` across Exam, Result, and Solution pages.
- `DEC-0091`: Keep question banks IDB-only (`MAX_CACHED_QUESTION_BANKS = 10` LRU, zero `localStorage` question keys); keep `savePreparedMockAttemptProgress` defaulting `immediate` to `true` (`immediate: false` only on periodic ticks); keep `<ExamCountdownClock />` external clock store + `clockStore.getSnapshot()` inside `CbtPauseExitDialog`; keep `html2canvas` dynamically imported; keep `Learning Mode` badge verbatim & `0` `xs:` classes; keep `data-pace-status="neutral"` on timed-without-peer-avg clocks.
- Zero-Shortcut Rule: No dummy stubs/mocks/placeholders. Never commit secrets, personal emails, tokens, or local OS paths.

---

## 4. Next Planned Release — `v1.0.386.9.7.6` (Batch C: Security, Server Scoring & Hardened RLS)

> **CIRCUIT BREAKER NOTICE (`CB#3` & `CB#5`):** This release modifies Postgres RLS/RPCs, question exposure, and mock-test scoring write paths. Present the exact migration SQL & security-model diff and obtain explicit user approval before applying destructive/breaking DB changes. Strictly preserve offline-first queued submission sync (`syncService.ts` + `useSyncStore`)!

- **`SEC-01` — Split Active vs Solution Question Fetch & Tighten `public.questions` RLS:**
  - Add `get_exam_questions_for_attempt` RPC (omits `correct` and `explanation*` during active `mock` attempts, verifies `user_course_entitlements` server-side, cuts Mock payload ~60%).
  - Add `get_exam_solutions_for_attempt` RPC (post-submit, `instant` mode, or `admin`/`super_admin` only).
  - Tighten `public.questions` table grants & RLS policies so direct student `SELECT` cannot exfiltrate answer keys for active mocks.
- **`SEC-02` — Idempotent Server-Side Mock Scoring RPC & Result↔Leaderboard Parity:**
  - Add `submit_mock_test_attempt(p_attempt_id, p_answers, p_question_times)` RPC (`FOR UPDATE` row lock, server-bounded `time_taken_seconds`, server-side scoring from live `questions.correct` + blueprint marking rules).
  - Restrict direct client writes on `mock_test_attempts` for `score`, `accuracy`, `is_qualified`, and `end_time`.
  - Update `syncService.ts` offline replay to invoke `submit_mock_test_attempt` idempotently (preserving offline queue coalescing & `DEC-0063`).
  - Reconcile live Result↔Leaderboard score discrepancy observed in audit (`ff1a73ce-...`: `-0.66 / 0%` vs `1.13 / 50%`).
- **`SEC-03` (DB/RPC Remainder):**
  - Enforce paid `user_course_entitlements` inside `mock_tests` `SELECT` RLS (coordinate cleanly with Blueprint Step 7 `v1.0.387`).
  - Add `AND q.deleted_at IS NULL` guard inside `submit_question_report`.
  - Fix `get_mock_test_question_stats` `correct_percentage` denominator (`NULLIF(answered_count, 0)`).
  - Evaluate opt-in `useAntiCheat` tab-switch telemetry in Mock Mode (no `window.alert` popups per `DEC-0060`).

*(After `v1.0.386.9.7.6`, resume Blueprint Step 7 `v1.0.387`: Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification.)*

---

## 5. Starter Prompt for Next Chat
```text
Execute v1.0.386.9.7.6 (Batch C — Exam Security, Server-Side Scoring & Hardened RLS from the v1.0.386.9.7.4 audit).

First follow GEMINI.md cold-start order cleanly (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> v2.0_blueprint.md), verify workspace slot & clean origin/main sync (confirm v1.0.386.9.7.5 PR is merged). Check CB#3 (DB migrations/RLS/RPCs) and CB#5 (security/entitlement write model) upfront and present the exact SQL/RPC plan for my confirmation before executing any remote Supabase DDL. Implement SEC-01 (get_exam_questions_for_attempt + get_exam_solutions_for_attempt + tightened public.questions RLS), SEC-02 (idempotent submit_mock_test_attempt RPC, restricted direct mock_test_attempts scoring writes, offline-first syncService.ts replay parity, Result↔Leaderboard reconciliation), and DB SEC-03 remainder (mock_tests entitlement RLS, submit_question_report deleted_at guard, get_mock_test_question_stats denominator fix, opt-in Mock tab-switch telemetry without window.alert). Strictly preserve 100% of existing features, offline-first flows, DEC-0034, DEC-0060, DEC-0063, DEC-0081, DEC-0083, DEC-0089, DEC-0090, and DEC-0091. Verify with tsc + vitest + vite build + Supabase Advisors (0 ERRORs) + Chrome DevTools MCP (390x844 & 1280x800), then execute the full 7-step closeout ritual advancing to Blueprint Step 7 (v1.0.387).
```
