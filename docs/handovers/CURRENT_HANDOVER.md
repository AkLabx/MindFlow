# MindFlow Live Execution Handover (`CURRENT_HANDOVER.md`)

> **STRICT SIZE CAP:** Keep under **10 KB**! Overwrite this file on every Phase 4 closeout.

---

## 1. Current Verified Baseline
- **Last Shipped Version:** `v1.0.385.8.2.10` (05 Dec 2026) · Android: `versionCode 32`, `versionName "1.32"`
- **Branch State:** `main` synced with PR for `feat/v1.0.385.8.2.10-data-storage-modularization`
- **Green Checks:**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - `npx.cmd vitest run --pool=forks --maxWorkers=1`: **67/67 files, 469/469 tests passed** (incl. `dataStorageBarrels.test.ts` `3/3` & `v10385_8_2_10_attemptMode.test.tsx` `5/5`)
  - `npx.cmd vite build`: **5,550 modules, 227 PWA entries (`7700.14 KiB`)**
  - `npx.cmd cap sync android`: Synced (`versionCode 32` / `"1.32"`)
  - Supabase SQL (`sjcfagpjstbfxuiwhlps`): Migration `20261205140000_v1_0_385_8_2_10_mock_attempt_mode.sql` applied; `get_advisors` (`0` errors, trigger RPC `EXECUTE` revoked)
  - Chrome DevTools MCP (`http://localhost:3000/`): Desktop (`1280x800`) + Mobile Touch (`390x844`) verified across `#/dashboard`, `#/mcqs/test-series`, `#/quiz/library`, `#/admin/test-series`, `#/admin/test-series/tests/new`, and live `TestDetailPage` (`0` console errors, `0px` horizontal overflow, `>=44px` targets).
- **What `v1.0.385.8.2.10` Shipped (Step `5O`):**
  1. **Data/API & Storage Monolith Decomposition (`DEC-0055`):** Split `mockTestsApi.ts` (`6,787` $\rightarrow$ `165` lines / 6 DAG submodules), `adminTestSeriesApi.ts` (`2,036` $\rightarrow$ `65` lines / 4 DAG submodules), and `src/lib/db.ts` (`1,392` $\rightarrow$ `41` lines / 4 modules preserving `MindFlowDB` v15 & lazy `getDb()` spies).
  2. **Admin/Student Mock Test Attempt Mode (`Mock Mode` vs `Instant Answer Mode` vs `Both`):** Added `mock_tests.attempt_mode` (`'mock_only' | 'instant_only' | 'both'`), `mock_test_attempts.attempt_mode` (`'mock' | 'instant'`), `enforce_mock_test_attempt_mode()` trigger, `get_test_leaderboard()` mock-only filter, `AdminTestBuilderPage` Step 1 mode selector + `cloneTest` carry-over, `TestDetailPage` chooser/resume preservation, `PreparedMockExamPage` answer lock + disabled Clear, shared `<InstantAnswerReveal />` (`<QuizExplanation showAdminUpload={false} />`) across all 4 CBT shells, and `PreparedMockResultPage` Leaderboard notice.

---

## 2. Workstation & Slot Allocation
| Slot | Directory | Branch | Dev Port |
| :--- | :--- | :--- | :---: |
| **Slot 1 (Anchor)** | `D:\MindFlow-main` | `main` | `3000` |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | `worker-1` | `3001` |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | `worker-2` | `3002` |

- Always branch from `main` / `origin/main`, use `& "C:\Program Files\GitHub CLI\gh.exe"`, run commands cleanly with PowerShell `;` (`Select-String`, never `rg`), and run `npm.cmd run test` with `--pool=forks --maxWorkers=1`.

---

## 3. Execution Brief for Next Session: `v1.0.385.8.2.11` (Step `5P`)
- **Target Version:** **`v1.0.385.8.2.11`** on branch `feat/v1.0.385.8.2.11-ui-monolith-precache-diet`
- **Mission:** Decompose the 3 oversized UI page monoliths (`AuthPage.tsx`, `AdminTestBuilderPage.tsx`, `ActiveChatRoom.tsx`) into clean feature subcomponents and trim the `7700.14 KiB` Workbox PWA precache payload in `vite.config.ts`.
- **Circuit Breakers to Confirm Upfront:**
  - `CB#1`: Extracting `>10` cohesive UI subcomponent files across `src/features/{auth,admin/test-series,community}`.
  - `CB#5`: Structural-only extraction inside `AuthPage.tsx` (zero auth/OAuth/OTP/DPDP behavior changes; preserve `DEC-0036`–`DEC-0039`, `DEC-0044`, `AuthPage.test.tsx`).
  - Also confirm `android/app/build.gradle` `versionCode 33` / `versionName "1.33"` if running Android sync.
- **Concrete Deliverables:**
  1. **`src/features/auth/components/AuthPage.tsx` (`3,235` lines):** Extract step subviews & shared UI helpers into `src/features/auth/components/auth/` keeping `AuthPage.tsx` as clean orchestrator + `0` auth logic regressions (`AuthPage.test.tsx` green).
  2. **`src/features/admin/test-series/pages/AdminTestBuilderPage.tsx` (`2,494` lines):** Extract Steps 1–4 (`BasicDetailsStep`, `TimingScheduleStep`, `QuestionSelectionStep`, `ReviewPublishStep`) and validation/form types into `src/features/admin/test-series/components/builder/`, preserving `?step=` URL sync, Attempt Mode (`DEC-0055`), and `adminQuestionsSync.test.tsx`.
  3. **`src/features/community/pages/ActiveChatRoom.tsx` (`2,202` lines):** Extract subcomponents under `src/features/community/components/chat/` while preserving `<NativeDialog>` HW Back (`DEC-0046`), Hold-to-Record & Option A composer (`DEC-0047`), and private `chat_media`/push (`DEC-0048`, `DEC-0049`).
  4. **`vite.config.ts` PWA Precache Diet:** Trim non-core heavy optional chunks (e.g., `vendor-export`, `three`, large secondary static bundles) from Workbox initial `globPatterns` / `globIgnores` while keeping core offline mock/quiz runtime routes cached (`DEC-0004`, `DEC-0026`), measurably reducing `7700.14 KiB`.
- **Non-Negotiable Invariants:** `<HashRouter>`, OAuth hash interception, `MindFlowDB` v15 stores (`DEC-0004`), `showAdminUpload={false}` on student `<QuizExplanation />` (`DEC-0052`), `>=44x44px` `type="button"` `active:scale-95` controls, `DEC-0055` Attempt Mode + `get_test_leaderboard` mock-only filter, `<10 KB` `CURRENT_HANDOVER.md`.

---

## 4. Mandatory Phase 4 Closeout Checklist
1. Create `docs/versions/v1.0.385.8.2.11.md` dossier.
2. Add `DEC-0056` & `OLD-041` to `docs/DECISIONS_MASTER.md`.
3. Prepend IST entry to `docs/APP_JOURNEY_LOG.md`.
4. Mark Step `5P` `[x] DONE` in `docs/blueprint/v2.0_blueprint.md` and keep `Step 5Q` (`v1.0.385.8.3`) High-Def `NEXT`.
5. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
6. Bump `package.json`, `package-lock.json`, and `android/app/build.gradle` (if approved), run `npm run typecheck`, full `npm run test`, `vite build`, Chrome DevTools MCP checks, and secret grep.
7. Commit, push, create/merge PR via `gh`, sync local `main`, delete feature branch, and output the `v1.0.385.8.2.12` (`v1.0.385.8.3` / Step `5Q`) starter prompt.
