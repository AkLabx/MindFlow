# MindFlow Live Execution Handover (`CURRENT_HANDOVER.md`)

> **STRICT SIZE CAP:** Keep under **10 KB**! Overwrite this file on every Phase 4 closeout.

---

## 1. Current Verified Baseline
- **Last Shipped Version:** `v1.0.385.8.2.13` (06 Dec 2026) · Android: `versionCode 32`, `versionName "1.32"` *(unchanged per Option B; bump to `33` / `"1.33"` in Step `5Q`)*
- **Branch State:** `main` synced with PR for `feat/v1.0.385.8.2.13-ui-monolith-precache-diet`
- **Green Checks:**
  - `npm.cmd run typecheck`: **0 errors**
  - `npm.cmd run test` (`vitest --run --pool=forks --maxWorkers=1`): **68/68 files, 472/472 tests passed** (`472.92s`)
  - `npx.cmd vite build`: **5,568 modules, 205 PWA entries (`5108.41 KiB`)** *(down from `7705.25 KiB`, `-33.7%`)*; **0 broken static closure edges**; `vendor-markdown` imports only `vendor-react`
  - `npx.cmd cap sync android`: Synced at `v1.0.385.8.2.10` (`versionCode 32` / `"1.32"`; scheduled for Step `5Q` sync + `assembleDebug`)
  - Chrome DevTools MCP (`http://localhost:3000/`): Verified Desktop (`1280x800`) + Mobile Touch (`390x844`) across `#/` (Sign In + `SignUpStep`), `#/admin/test-series/tests/new`, `#/mcqs/test-series`, `#/messages`, and `#/messages/:roomId` (`0` console errors, `0px` horizontal overflow, `>=44x44px` controls).
- **What `v1.0.385.8.2.13` Shipped (Step `5P` — `DEC-0058`, `OLD-043`):**
  1. **`AuthPage.tsx` Structural Split (`3,235` $\rightarrow$ `1,881` lines):** Extracted 7 pure submodules under `src/features/auth/components/auth/` (`authTypesAndHelpers.tsx`, `SignInEmailStep.tsx`, `SignInChooserStep.tsx`, `SignInPasswordStep.tsx`, `SignInOtpAndRecoveryStep.tsx`, `SignUpStep.tsx`, `VerifyEmailWaitStep.tsx`) with zero auth/OAuth/DPDP changes (`AuthPage.test.tsx` `29/29`, `v1_0_385_8_2_5_googleLoginAndAuthAudit.test.tsx` `8/8`).
  2. **`AdminTestBuilderPage.tsx` Split (`2,494` $\rightarrow$ `924` lines):** Extracted 5 submodules under `src/features/admin/test-series/components/builder/` (`testBuilderTypesAndHelpers.ts`, `BasicDetailsStep.tsx`, `TimingScheduleStep.tsx`, `QuestionSelectionStep.tsx`, `ReviewPublishStep.tsx`), keeping `<QuestionBuilder />` outside `<form>` (`DEC-0014`) and `attempt_mode` (`DEC-0055`) + orphan pruning (`DEC-0026`) intact.
  3. **`ActiveChatRoom.tsx` Split (`2,202` $\rightarrow$ `1,981` lines):** Extracted 4 submodules under `src/features/community/components/chat/` (`chatRoomHelpers.ts`, `ChatRoomStatusBanners.tsx`, `ChatMessageFeed.tsx`, `ChatRoomOverlaysHost.tsx`), preserving `<NativeDialog>` HW Back (`DEC-0046`), Hold-to-Record (`DEC-0047`), and private `chat_media`/Realtime (`DEC-0048`, `DEC-0049`).
  4. **PWA Precache Diet (`vite.config.ts`):** Routed `@babel/runtime`+`tslib` into `vendor-react`, split `vendor-syntax` (`617.02 kB`) and `vendor-capture` (`201.42 kB`), slimmed `vendor-markdown` (`429.14 kB`) with `0` edges to `vendor-export`/`vendor-syntax`, and added curated `workbox.globIgnores` + `mf-runtime-assets-v1` `CacheFirst` `runtimeCaching`.

---

## 2. Workstation & Slot Allocation
| Slot | Directory | Branch | Dev Port |
| :--- | :--- | :--- | :---: |
| **Slot 1 (Anchor)** | `D:\MindFlow-main` | `main` | `3000` |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | `worker-1` | `3001` |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | `worker-2` | `3002` |

- Always branch from `main` / `origin/main`, use `& "C:\Program Files\GitHub CLI\gh.exe"`, run commands cleanly with PowerShell `;` (`Select-String`, never `rg`), and run `npm.cmd run test` with `--pool=forks --maxWorkers=1`.

---

## 3. Execution Brief for Next Session: `v1.0.385.8.3` (Step `5Q`)
- **Target Version:** **`v1.0.385.8.3`** on branch `feat/v1.0.385.8.3-solution-viewer-audit-apk`
- **Mission:** Conduct a comprehensive code, UX, performance, security, and runtime audit & polish of `v1.0.385.8.2.6` / `v1.0.385.8.2.7` (`PreparedMockSolutionPage`, `PreparedMockResultPage`, `MindFlowQuizExamShell`, `SolutionAskAiCard`, `AdminReportsQueue`) plus full Android Capacitor sync (`versionCode 33` / `versionName "1.33"`) & APK build verification.
- **Circuit Breakers to Confirm Upfront:**
  - Confirm `android/app/build.gradle` `versionCode 33` / `versionName "1.33"` + `npx.cmd cap sync android` + `gradlew.bat assembleDebug`.
  - Check `CB#1` if touching `>10` files, `CB#3` if any SQL/RPC hardening is required, and `CB#5` if any auth/OAuth/session code is touched (not expected).
- **Concrete Deliverables:**
  1. **Cross-Surface Edge-Case & Performance Audit:** Audit [`PreparedMockSolutionPage.tsx`](../../src/features/mock-tests/pages/PreparedMockSolutionPage.tsx) (KaTeX wide tables/equations swipe arbitration with 1:1 `translate3d` track, diagram zoom `<NativeDialog>` accessibility, `yieldToMain()` on 150-Q tests, `SolutionAskAiCard` streaming retry UX & dark-mode contrast), [`PreparedMockResultPage.tsx`](../../src/features/mock-tests/pages/PreparedMockResultPage.tsx) compact card spacing & `Overtime` chip behavior when `avg_time_seconds` is null, and dark-mode contrast parity across [`SolutionFiltersSheet.tsx`](../../src/features/mock-tests/components/SolutionFiltersSheet.tsx) & [`QuestionMapDrawer.tsx`](../../src/features/mock-tests/components/QuestionMapDrawer.tsx).
  2. **`MindFlowQuizExamShell`, Offline Resilience & Moderation Audit:** Audit live `#/exam/:testId` execution using [`MindFlowQuizExamShell.tsx`](../../src/features/mock-tests/components/cbt/MindFlowQuizExamShell.tsx) (including `InstantAnswerReveal` when `attempt_mode` is `'instant'` or `'both'`, `DEC-0055`), exit/submit `<NativeDialog>` HW Back, offline `question_times` sync replay in [`syncService.ts`](../../src/lib/syncService.ts), and [`AdminReportsQueue.tsx`](../../src/features/admin/components/AdminReportsQueue.tsx) `Question Issues` workflow.
  3. **Android Capacitor Sync & Debug APK Verification:** Bump `android/app/build.gradle` (`versionCode 33`, `versionName "1.33"`), run `npx.cmd cap sync android`, and verify `.\gradlew.bat assembleDebug` succeeds cleanly.
- **Non-Negotiable Invariants:** `<HashRouter>`, OAuth hash interception, `MindFlowDB` v15 stores (`DEC-0004`, `DEC-0055`), `showAdminUpload={false}` on student `<QuizExplanation />` (`DEC-0052`), Option-A non-persisted Reattempt Mode (`DEC-0051`, `DEC-0052`), `>=44x44px` `type="button"` `active:scale-95` controls, `DEC-0058` PWA precache closure (`0` broken static edges, `vendor-markdown` free of `vendor-export`/`vendor-syntax`), and `<10 KB` `CURRENT_HANDOVER.md`.

---

## 4. Mandatory Phase 4 Closeout Checklist
1. Create `docs/versions/v1.0.385.8.3.md` dossier.
2. Add `DEC-0059` & `OLD-044` (if any approach is retired) to `docs/DECISIONS_MASTER.md`.
3. Prepend IST entry to `docs/APP_JOURNEY_LOG.md`.
4. Mark Step `5Q` `[x] DONE` in `docs/blueprint/v2.0_blueprint.md` and promote `Step 5R` (`v1.0.385.8.4`) to High-Def `NEXT`.
5. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
6. Bump `package.json`, `package-lock.json`, and `android/app/build.gradle` (`versionCode 33` / `"1.33"`), run `npm.cmd run typecheck`, full `npm.cmd run test`, `npx.cmd vite build`, precache closure audit, `npx.cmd cap sync android` + `assembleDebug`, Chrome DevTools MCP checks, and secret grep.
7. Commit, push, create/merge PR via `gh`, sync local `main`, delete feature branch, and output the `v1.0.385.8.4` (`Step 5R`) starter prompt.

---

## 5. Fresh Chat Starter Prompt (`v1.0.385.8.3` / Step `5Q`)
```text
Read GEMINI.md cold-start files in exact order (CURRENT_HANDOVER.md, DECISIONS_MASTER.md, v1.0_blueprint.md + v2.0_blueprint.md Step 5Q). We are starting v1.0.385.8.3 (Step 5Q): Comprehensive Code, UX, Performance, Security & Runtime Audit & Polish of v1.0.385.8.2.6 / v1.0.385.8.2.7 (PreparedMockSolutionPage, PreparedMockResultPage, MindFlowQuizExamShell, SolutionAskAiCard, AdminReportsQueue, offline question_times sync) + Android APK Verification (versionCode 33 / "1.33"). Please perform your Cognitive Pre-Flight, inspect the target files, and ask upfront confirmation for any Circuit Breakers (including Android versionCode 33 / "1.33" cap sync + assembleDebug) before editing code.
```
