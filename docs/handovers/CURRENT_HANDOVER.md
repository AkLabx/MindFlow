# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2.6`** *(Gen 2 Step `5L-E`, branch `feat/v1.0.385.8.2.6-mock-solutions-reattempt-native-quiz`)*
  - `package.json`: `1.0.385.8.2.6` | `android/app/build.gradle`: `versionCode 28`, `versionName "1.28"`
- **Verification Proof (post-final-edit):**
  - `npx.cmd tsc --noEmit`: **0 errors** | `npx.cmd vite build`: **5,534 modules, 223 PWA entries (`7670.60 KiB`) in 1m 25s**
  - `npx.cmd vitest`: `v10385_8_2_6_solutionViewerAndNativeQuiz.test.tsx` (`5/5`), `preparedMockScoringReview.test.tsx` (`8/8`), `adminTestSeriesCms.test.tsx` (`18/18`), `mockTestsSwrRegression.test.tsx` (`7/7` standalone in `14.96s`; `61/62` files / `448/449` tests passed in full sweep with 1 single-worker `15s` timeout in `mockTestsSwrRegression.test.tsx:1095`)
  - Chrome DevTools MCP (`http://localhost:3000/`): verified `TestDetailPage` (`mindflow_quiz` unselected option), `PreparedMockResultPage` (`150` compact `Solutions` cards + `Speed vs Accuracy`), and `PreparedMockSolutionPage` (`1..150` Q# strip, Reattempt Mode toggle, 10-category `Report Question Issue` bottom sheet) at `360x780` & `1280x800` with `0` console errors, `0px` horizontal overflow, and `badTargetsCount: 0`
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):**
  - Migration `20261202094500_v1_0_385_8_2_6_mock_question_stats_reports_feedback.sql` live (`0` advisor `ERROR`s; `anon_exec = false`, `auth_exec = true`): `mock_test_attempts.question_times`, `question_solution_feedback`, `question_reports`, `get_mock_test_question_stats(uuid)`, `submit_question_report(...)`.

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` / `npm.cmd` in PowerShell (`;`, not `&&`), `--pool=forks --maxWorkers=1` for Vitest, `--workers=1` for Playwright. For Gradle builds on low-RAM hosts, pass `"-Dkotlin.compiler.execution.strategy=in-process" --max-workers=1`.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **strictly `< 10 KB`** (`< 10,240 bytes`).

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0051`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `public_profiles` security split, owner/admin `profiles` `SELECT`, `<GoogleUsernameClaimDialog />`, `useVerificationGate`, `MindFlowGoogleAuthPlugin` (`forceCodeForRefreshToken: false`), `!isTaskRoot()` guard, Chatroom `<NativeDialog>` overlays, private `chat_media`, `send-chat-push`, and revoked `anon` internal RPC grants (`DEC-0042`–`0050`).
- **New `DEC-0051` Invariants:** Never persist Reattempt Mode answers to `localStorage`/IDB/Supabase; keep `MindFlow Quiz` unselected by default and never save `'mindflow_quiz'` to `SSC_CGL_CBT_SKIN_STORAGE_KEY`; keep per-question timing in `question_times` (never `__cbt_meta` in submitted `answers`); preserve `resultReturnTo` breadcrumb across Result Hub $\leftrightarrow$ Solution Viewer; keep `get_mock_test_question_stats` & `submit_question_report` `authenticated`-only (`zero` PII).

---

## 4. Next Target Brief: `v1.0.385.8.2.7` (Step `5L-F` — Audit & Polish of `v1.0.385.8.2.6`)
- **Priority Fixes & Audit Scope (`v1.0.385.8.2.7`) Ahead of `v1.0.385.8.3`:**
  1. **Hide Admin Upload Box in Student Solution Viewer (`QuizExplanation.tsx`, `PreparedMockSolutionPage.tsx`):** During `v1.0.385.8.2.6` live Chrome audit on `PreparedMockSolutionPage`, `<QuizExplanation />` rendered `"Admin: Attach Explanation Diagram"` when viewed by an admin account. Gate `<AdminQuestionImage />` cleanly (e.g. `showAdminUpload = false` prop on `QuizExplanation`) in student result/solution surfaces while preserving Admin CMS editing!
  2. **End-to-End Code, UX, Perf & Security Audit of `v1.0.385.8.2.6` Modules:**
     - Audit `PreparedMockSolutionPage.tsx` (KaTeX tables/equations touch-pan edge cases, adjacent image prefetch cleanup, language persistence `EN/HI/BI`, Reattempt Mode + filter interaction, diagram lightbox `aria-modal`/zoom usability on Android WebView, `scheduler.yield()` frame pacing on 150-question tests).
     - Audit `PreparedMockResultPage.tsx` compact card UX (`Ask MindFlow AI` vs mobile card spacing, `Overtime` chip accuracy when `avg_time_seconds` is null, `Analysis` Pace Matrix click-through state).
     - Audit `MindFlowQuizExamShell.tsx` + `TestDetailPage.tsx` (live browser test in `#/exam/:testId` using `MindFlow Quiz`, exit/submit `<NativeDialog>`, 2D swipe, language switch, dark mode).
     - Audit `QuestionReportDialog.tsx` + `AdminReportsQueue.tsx` (`Question Issues` moderation workflow, empty states, double-submit protection, rate-limit error UX) & offline `question_times` replay in `syncService.ts`.
  3. **Verification & APK Parity:** Verify `npx.cmd tsc --noEmit`, full `62/62` `vitest` (`mockTestsSwrRegression.test.tsx:1095` timing check too), `vite build`, `npx.cmd cap sync android`, Android debug build check (if changes touch native/Capacitor), and live Chrome DevTools MCP (`360x780` & `1280x800`).
- **Queued After `v1.0.385.8.2.7`:** `v1.0.385.8.3` (`Step 5M` Legacy Header/Dark-Mode Audit & Playwright Stability), then `v1.0.386` (`Step 6`).

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak scan, commit, push, open & merge PR via `gh`, sync `main`, and output the `v1.0.385.8.3` starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.2.7`)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Plan & execute Gen 2 Bridge Release v1.0.385.8.2.7 (Step 5L-F — Comprehensive Audit, Hardening & Polish of v1.0.385.8.2.6) on branch feat/v1.0.385.8.2.7-solution-viewer-audit-polish ahead of Step 5M (v1.0.385.8.3):
Perform a deep code, UX, accessibility, performance, security, and runtime browser audit across all v1.0.385.8.2.6 deliverables:
(1) Fix the observed Chrome audit bug where <QuizExplanation /> renders "Admin: Attach Explanation Diagram" inside student-facing PreparedMockSolutionPage (add explicit prop/opt-out without breaking Admin question editing);
(2) Audit PreparedMockSolutionPage, PreparedMockResultPage, QuestionReportDialog, PaceSmileyBadge, MindFlowQuizExamShell, TestDetailPage interface selector, AiExplanationButton, mockTestsApi peer stats/question_times/feedback/reports, syncService offline replay, and AdminReportsQueue Question Issues tab — polish edge cases, 360px Android WebView ergonomics, dark mode, KaTeX swipe isolation, Reattempt Mode interactions, and offline fallbacks;
(3) Run full verification: tsc --noEmit, complete vitest --run --pool=forks --maxWorkers=1 (confirming 62/62 files clean), vite build, cap sync android check, supabase_mcp.get_advisors, and Desktop + Mobile Chrome DevTools MCP; complete all 7 Phase 4 closeout steps (<10 KB CURRENT_HANDOVER.md), merge PR & sync main, and output the v1.0.385.8.3 starter prompt.
```
