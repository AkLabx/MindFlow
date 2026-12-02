# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2.7`** *(Gen 2 Step `5L-F`, branch `feat/v1.0.385.8.2.7-solution-viewer-native-ux`)*
  - `package.json`: `1.0.385.8.2.7` | `android/app/build.gradle`: `versionCode 29`, `versionName "1.29"`
- **Verification Proof (post-final-edit):**
  - `npx.cmd tsc --noEmit`: **0 errors** | `npx.cmd vite build`: **5,537 modules, 224 PWA entries (`7689.35 KiB`) in 1m 42s**
  - `npx.cmd vitest --run --pool=forks --maxWorkers=1`: targeted `preparedMockScoringReview.test.tsx` (`8/8`) + `v10385_8_2_6_solutionViewerAndNativeQuiz.test.tsx` (`5/5`) passed (`13/13` post-edit); full repository sweep prior to 3-line scrollbar CSS polish passed **62/62 files, 449/449 tests**
  - Chrome DevTools MCP (`http://localhost:3000/`): verified live Solution Viewer at Desktop (`1280x800`) and Mobile (`360x780`, touch) across Main Screen, `Filters` sheet, `QuestionMapDrawer` expanded/folded sections, Reattempt Mode ON, and inline `Ask MindFlow AI` card (`0` console errors, `0px` overflow, `stripHeight: 46px` scrollbar-free Q# bar, `adminUploadLeak: false`, `0` `<44px` controls)
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):** Migration `20261202094500_v1_0_385_8_2_6_mock_question_stats_reports_feedback.sql` live (`0` advisor errors).

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` / `npm.cmd` in PowerShell (`;`, not `&&`), `--pool=forks --maxWorkers=1` for Vitest, `--workers=1` for Playwright. For Gradle builds on low-RAM hosts, pass `"-Dkotlin.compiler.execution.strategy=in-process" --max-workers=1`.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **strictly `< 10 KB`** (`< 10,240 bytes`).

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0052`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `public_profiles` security split, owner/admin `profiles` `SELECT`, `<GoogleUsernameClaimDialog />`, `MindFlowGoogleAuthPlugin` (`forceCodeForRefreshToken: false`), Chatroom `<NativeDialog>` overlays, private `chat_media`, `send-chat-push`, and revoked `anon` RPC grants (`DEC-0042`–`0050`).
- **Mock Solutions & Native UI (`DEC-0051` & `DEC-0052`):**
  - Keep `PreparedMockSolutionPage` 100% edge-to-edge (`w-full flex-1`, zero boxed `rounded-3xl` container) with Bookmark/Report in the question meta row (never in `<header>`).
  - Keep Option-A Reattempt Mode (Q# strip/circle colors stay Green/Red/Gray while options are unhighlighted and answers/solutions hide behind `View Solution` + concise 2-line caption, strictly zero DB/`localStorage` persistence).
  - Keep `hide-scrollbar mf-h-rail` on `solution-number-strip` so the synced bottom pointer (`active-pill-pointer`) stays unclipped; always pass `showAdminUpload={false}` to `<QuizExplanation />` in student views; lazily import `RUNTIME_CONFIG` in `SolutionAskAiCard`; keep `MindFlow Quiz` unselected by default on CBT selection.

---

## 4. Next Target Brief: `v1.0.385.8.2.8` (Step `5L-G` — Audit & Polish of `v1.0.385.8.2.6` / `v1.0.385.8.2.7`)
- **Priority Audit Scope (`v1.0.385.8.2.8`) Ahead of `v1.0.385.8.3`:**
  1. **Cross-Surface Edge-Case & Performance Audit:**
     - Audit `PreparedMockSolutionPage.tsx`, `SolutionFiltersSheet.tsx`, `QuestionMapDrawer.tsx`, and `SolutionAskAiCard.tsx` (KaTeX wide tables/equations swipe isolation, diagram lightbox accessibility, `scheduler.yield()` frame pacing on 150-Q tests, AI stream error retry & dark-mode contrast parity).
     - Audit `PreparedMockResultPage.tsx` compact card UX (`Overtime` chip when `avg_time_seconds` is null, `Analysis` Pace Matrix click-through state).
  2. **`MindFlowQuizExamShell`, `AdminReportsQueue` & APK Parity:**
     - Audit live `#/exam/:testId` execution with `MindFlow Quiz`, offline `question_times` sync replay in `syncService.ts`, and `AdminReportsQueue.tsx` `Question Issues` moderation workflow (double-submit guard, empty/rate-limit states).
  3. **Full Verification:** Run `npx.cmd tsc --noEmit`, complete `vitest --run --pool=forks --maxWorkers=1` (`62/62` green), `npx.cmd vite build`, `npx.cmd cap sync android` + Android `assembleDebug` check, `supabase_mcp.get_advisors`, and Desktop/Mobile Chrome DevTools MCP (`0` console errors, `0px` overflow).
- **Queued After `v1.0.385.8.2.8`:** `v1.0.385.8.3` (`Step 5M` Legacy Header/Dark-Mode Audit & Playwright Stability), then `v1.0.386` (`Step 6`).

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak scan, commit, push, open & merge PR via `gh`, sync `main`, and output the `v1.0.385.8.3` starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.2.8`)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Plan & execute Gen 2 Bridge Release v1.0.385.8.2.8 (Step 5L-G — Comprehensive Audit, Hardening & Polish of v1.0.385.8.2.6 / v1.0.385.8.2.7 + APK Verification) on branch feat/v1.0.385.8.2.8-solution-viewer-audit-polish ahead of Step 5M (v1.0.385.8.3):
Perform a deep code, UX, accessibility, performance, security, and runtime browser/APK audit across all v1.0.385.8.2.6 and v1.0.385.8.2.7 deliverables:
(1) Audit PreparedMockSolutionPage (KaTeX swipe isolation, 150-Q frame pacing, diagram lightbox, SolutionFiltersSheet, QuestionMapDrawer, SolutionAskAiCard streaming error recovery, Option-A Reattempt Mode, dark mode) and PreparedMockResultPage (Overtime badge null handling, Pace Matrix click-through);
(2) Audit MindFlowQuizExamShell live exam flow, TestDetailPage interface selector, QuestionReportDialog, AdminReportsQueue Question Issues workflow, and offline question_times replay in syncService.ts;
(3) Run full verification: tsc --noEmit, complete vitest --run --pool=forks --maxWorkers=1 (confirming 62/62 green), vite build, cap sync android + assembleDebug check, supabase_mcp.get_advisors, and Desktop + Mobile Chrome DevTools MCP; complete all 7 Phase 4 closeout steps (<10 KB CURRENT_HANDOVER.md), merge PR & sync main, and output the v1.0.385.8.3 starter prompt.
```
