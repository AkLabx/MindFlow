# MindFlow Live Handover Baton (CURRENT_HANDOVER.md)

> **Cold-Start Instruction:** Always read `CURRENT_HANDOVER.md` -> [`docs/DECISIONS_MASTER.md`](../DECISIONS_MASTER.md) -> [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md). Never load `docs/versions/*` or `docs/APP_JOURNEY_LOG.md` during cold start.

---

## 1. Current Verified State
- **Latest Version:** `v1.0.386.9.7.4` (`22 December 2026`, `feat/v1.0.386.9.7.4-exam-ux-perf-polish` → `main`)
- **CI/CD Policy:** `.github/workflows/deploy.yml` auto-runs on PR & `main` push; `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only.
- **Android Manifest:** `versionCode 44`, `versionName "1.44"` (`android/app/build.gradle`)
- **Baseline Health (Verified Post-Final-Edit):**
  - Typecheck (`npx.cmd tsc --noEmit`): `0` errors
  - Vitest Exam & Quiz Suites: `30/30` files (`212` tests passed after fixing 6 assertions/layout regressions)
  - Build (`npx.cmd vite build`): `5587` modules transformed, `223` PWA precache entries (`5903.08 KiB`)
  - Live Supabase (`sjcfagpjstbfxuiwhlps`): Temporary audit drafts `d5ce7a07-3418-4f16-b184-c5ca09810890` and `a84e42ec-6c83-4891-a92a-2ad05d54677a` deleted cleanly; Security Advisors `0` ERRORs
  - Live Browser: Pre-implementation baseline fully audited across `390x844` & `1280x800`; post-edit live reload was blocked by temporary host outbound HTTPS timeout (`ERR_CONNECTION_TIMED_OUT` to `supabase.co`/`github.com`) — re-smoke in browser once HTTPS returns.
- **Previous Dossier:** [`docs/versions/v1.0.386.9.7.4.md`](../versions/v1.0.386.9.7.4.md)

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
- `DEC-0005` / `DEC-0006`: Never remove `<HashRouter>` (`src/App.tsx`) or OAuth hash token interception (`useAppBootstrap.ts`). Zero Guest Mode.
- `DEC-0007` / `DEC-0008`: Native Android APK feel (`>=44x44px` `type="button"` controls, `<KeyboardAwareBottomBar>`, `0px` horizontal overflow), HTML `<dialog>` / `popover="auto"` Top-Layer UI, `<16ms` INP.
- `DEC-0034`: Keep `<TestLeaderboardCard />` exclusive to Result Hub Leaderboard tab.
- `DEC-0081`: Never reintroduce mobile `< lg` `max-h-[*dvh]`, `overflow-y-auto`, or `overscroll-contain` inside `PassageReaderPanel.tsx`.
- `DEC-0083` / `DEC-0085`: Never run `DOMPurify.sanitize()` before `<ReactMarkdown>`; keep `isHindiDominantLine()` and bidirectional `LearningSession` swipe.
- `DEC-0087` / `DEC-0089`: Keep `PYQ Papers` hidden when count is `0`; keep `TestsListPage` `#E8ECF2` canvas, `Day-Wise` default, `SeriesViewSettingsSheet`, auto-hiding bottom nav, and mode-pill-free `MockTestListCard` with `bg-amber-500 text-black` index pills.
- `DEC-0090`: Keep CBT Submit dialog counts mutually exclusive summing strictly to `totalQuestions`; keep `QuizNavigationPanel` `Finish Session` visible whenever `answered > 0`; keep `useLearningTimer` anchored to `deadlineMsRef` + `visibilitychange`; keep `QuestionMapDrawer` header/close pinned outside scroll container; keep `usePaidScreenSecurity` reactive to `test` across Exam, Result, and Solution pages.
- Zero-Shortcut Rule: No dummy stubs/mocks/placeholders. Never commit secrets, personal emails, tokens, or local OS paths.

---

## 4. Sequenced 3-Release Rollout Roadmap (Remaining Two Releases)

### NEXT — `v1.0.386.9.7.5` (Remaining Batch B: Structural UX & Core Performance)
- **`PERF-01`:** Isolate 1-second exam timer tick from root 150-question React tree (`useSyncExternalStore` → memoized `<ExamCountdownClock />`).
- **`PERF-02`:** Move heavy question caches (`5.6 MB` live `localStorage` usage) exclusively to IndexedDB (`MindFlowDB`) with LRU eviction + drop redundant legacy active-attempt `localStorage` mirror key + debounced IDB saves.
- **`PERF-03`:** Virtualize/window the 150-Q Result Hub Solutions list (`5,155` DOM nodes → batch/observer or `content-visibility` + lifted single AI modal) and convert static `html2canvas` imports to dynamic `await import('html2canvas')`.
- **`UX-03`:** Fix `in_progress` attempt rows showing `Score: 0 / 7 | Accuracy: 0%`, investigate `time_taken_seconds = 90` init, reduce duplicate Resume CTAs, hide RC passage titles on preview cards, and keep `student_id` out of test metadata clutter.
- **`UX-06`:** Consume `startFresh` launch flag once so mid-exam reload resumes active attempt instead of returning to onboarding; show `"Resume Paused Mock"` banner inside `MockOnboardingOverlay`.
- **`UX-13`:** Standardize CBT palette filter labels (`All | Unanswered | Marked`), add section grouping to Eduquity, and prune unreachable `isInstantAnswerMode` branches inside CBT-only shells.
- **`UX-15`:** Unify competing AI tutor buttons (`AiExplanationButton` vs inline `SolutionAskAiCard`) in Learning Mode & Solution Viewer; move secondary utilities (`Copy`, `Download`) into mobile `⋯` popover.
- **`UX-17`:** Merge double-stacked `LearningSession` headers, unify top-left `←` Pause/Back iconography, and bump mobile Zoom buttons (`40px`) & coach-mark dismiss (`32px`) to `>=44x44px`.
- **`UX-20`:** Fix `classifyQuestionPace` returning `"Rushed & Wrong"` when untimed (`userSeconds == null`), add exact pace-quadrant solution filter keys, and scroll to top on quadrant jump.
- **`UX-21` (Remaining):** Add Hindi/bilingual toggle to Result Hub Solutions tab list, replace `"TEST"` fallback heading with `"All Questions"`, and fix `--:--` blank smiley when untimed (RPC denominator handled in `v1.0.386.9.7.6`).
- **`UX-25`:** Enhance `TestLeaderboardCard` with pinned `"Your Rank"` / percentile strip, avatars + initials fallback, Refresh button + timestamp, and friendly offline empty state (`DEC-0034` preserved).
- **`UX-26`:** Short-circuit `fetchWithTimeout` immediately when `!navigator.onLine` (stopping `"stale session"` recovery storms offline), unify `hasAdminRole(isAdmin, profile)` helper (fixes `super_admin` drift), align Result Hub UI/HW back-target fallback, and remove `'offline-student'` cache-key fallback.

### QUEUED — `v1.0.386.9.7.6` (Batch C: Security, Server Scoring & Hardened RLS)
*(Note: Requires `CB#3` DB migration & `CB#5` security-model sign-off; preserve offline-first queued submission sync!)*
- **`SEC-01`:** Split question fetch into `get_exam_questions_for_attempt` (omits `correct` & `explanation*` during active Mock attempts, checks `user_course_entitlements`, cuts Mock payload ~60%) and `get_exam_solutions_for_attempt` (post-submit/instant/admin only). Tighten `public.questions` table grants & RLS.
- **`SEC-02`:** Add idempotent server-side RPC `submit_mock_test_attempt(p_attempt_id, p_answers, p_question_times)` (`FOR UPDATE`, server-bounded `time_taken_seconds`, server-side scoring from live `questions.correct` + blueprint rules). Restrict direct `mock_test_attempts` client writes to `score`/`accuracy`/`is_qualified`/`end_time`, update `syncService.ts` offline replay to call the RPC idempotently, and resolve live Result↔Leaderboard contradiction (`ff1a73ce-...`: `-0.66 / 0%` vs `1.13 / 50%`).
- **`SEC-03` (DB/RPC Remainder):** Enforce paid `user_course_entitlements` in `mock_tests` `SELECT` RLS (coordinate with `v1.0.387`), add `AND q.deleted_at IS NULL` in `submit_question_report`, fix `get_mock_test_question_stats` `correct_percentage` denominator (`NULLIF(answered_count, 0)`), and evaluate opt-in `useAntiCheat` tab-switch telemetry in Mock Mode.

*(After `v1.0.386.9.7.6`, resume Blueprint Step 7 `v1.0.387`: Admin Enrollment Audit & Payment Recovery.)*

---

## 5. Starter Prompt for Next Chat
```text
Execute v1.0.386.9.7.5 (Batch B — Structural UX & Core Performance from the v1.0.386.9.7.4 audit).

First follow GEMINI.md cold-start order cleanly (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> v2.0_blueprint.md), verify workspace slot & clean origin/main sync (confirm v1.0.386.9.7.4 PR is merged & re-smoke live mobile 390x844 / desktop 1280x800 if host HTTPS was down). Implement PERF-01, PERF-02, PERF-03, UX-03, UX-06, UX-13, UX-15, UX-17, UX-20, remaining UX-21 UI, UX-25, and UX-26 strictly preserving 100% of existing features, offline-first flows, DEC-0034, DEC-0081, DEC-0083, DEC-0089, and DEC-0090. Verify with tsc + vitest + vite build + Chrome DevTools MCP (390x844 & 1280x800), run the full 7-step closeout ritual queuing Batch C (SEC-01, SEC-02, remaining DB SEC-03) for v1.0.386.9.7.6.
```
