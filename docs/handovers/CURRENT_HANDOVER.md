# MindFlow Live Execution Handover (`CURRENT_HANDOVER.md`)

> **STRICT SIZE CAP:** Keep under **10 KB**! Overwrite this file on every Phase 4 closeout.

---

## 1. Current Verified Baseline
- **Last Shipped Version:** `v1.0.385.8.2.12` (05 Dec 2026) · Android: `versionCode 32`, `versionName "1.32"` *(unchanged)*
- **Branch State:** `main` synced with PR for `feat/v1.0.385.8.2.12-category-cover-upload-banners`
- **Green Checks:**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - `npx.cmd vitest run --pool=forks --maxWorkers=1`: **68/68 files, 472/472 tests passed** (`482.33s`)
  - `npx.cmd vite build`: **5,552 modules, 228 PWA entries (`7705.25 KiB`)**
  - `npx.cmd cap sync android`: Synced at `v1.0.385.8.2.10` (`versionCode 32` / `"1.32"`; no native/Capacitor edits in `v1.0.385.8.2.12`)
  - Chrome DevTools MCP (`http://localhost:3000/`): Verified Desktop (`1280x800`) + Mobile Touch (`390x844`) across `#/admin/test-series?tab=categories` (live `CategoryDrawer`), `#/mcqs/test-series`, and `#/mcqs/test-series/category/d2f7e502-9d1f-46be-a95b-362c33794cb4` (`0` console errors, `0px` horizontal overflow, `>=44x44px` controls).
- **What `v1.0.385.8.2.12` Shipped (Step `5O-C`):**
  1. **Admin Category Cover Upload (`CoverImageField.tsx`, `CategoryDrawer.tsx`, `CategoryCard.tsx`, `cmsCategoriesAndSeriesApi.ts`):** Extracted shared `<CoverImageField />` + `useCoverImageUpload` (`<= 2 MB` `.webp/.jpg/.png`, Cloudinary `mindflow/mock-series`, `f_auto,q_auto,w_800`) reused by `SeriesDrawer` & `CategoryDrawer`, sanitized `image_url` in `createExamCategory`/`updateExamCategory`, and rendered `16:9` category covers on `CategoryCard`.
  2. **Student Option-A `16:9` Category Banners (`CategoryCoverBanner.tsx`, `ExamCategoriesPage.tsx`, `TestSeriesPage.tsx`):** Added shared `<CategoryCoverBanner />` strictly on selected Category Tabs (`ExamCategoriesPage`) and the `See All` page (`TestSeriesPage`) while preserving pure Series rails on the `All` tab (`DEC-0032`, `DEC-0057`, `OLD-042`), plus [`v10385_8_2_12_categoryCovers.test.tsx`](../../src/features/mock-tests/__tests__/v10385_8_2_12_categoryCovers.test.tsx) (`3/3` tests) and updated `mock-cover-ritual` docs.

---

## 2. Workstation & Slot Allocation
| Slot | Directory | Branch | Dev Port |
| :--- | :--- | :--- | :---: |
| **Slot 1 (Anchor)** | `D:\MindFlow-main` | `main` | `3000` |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | `worker-1` | `3001` |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | `worker-2` | `3002` |

- Always branch from `main` / `origin/main`, use `& "C:\Program Files\GitHub CLI\gh.exe"`, run commands cleanly with PowerShell `;` (`Select-String`, never `rg`), and run `npm.cmd run test` with `--pool=forks --maxWorkers=1`.

---

## 3. Execution Brief for Next Session: `v1.0.385.8.2.13` (Step `5P`)
- **Target Version:** **`v1.0.385.8.2.13`** on branch `feat/v1.0.385.8.2.13-ui-monolith-precache-diet`
- **Mission:** Decompose the 3 oversized UI page monoliths (`AuthPage.tsx`, `AdminTestBuilderPage.tsx`, `ActiveChatRoom.tsx`) into clean feature subcomponents and trim the `7705.25 KiB` Workbox PWA precache payload in `vite.config.ts`.
- **Circuit Breakers to Confirm Upfront:**
  - `CB#1`: Extracting `>10` cohesive UI subcomponent files across `src/features/{auth,admin/test-series,community}`.
  - `CB#5`: Structural-only extraction inside `AuthPage.tsx` (zero auth/OAuth/OTP/DPDP behavior changes; preserve `DEC-0036`–`DEC-0039`, `DEC-0044`, `AuthPage.test.tsx`).
  - Also confirm `android/app/build.gradle` `versionCode 33` / `versionName "1.33"` if running Android sync.
- **Concrete Deliverables:**
  1. **`src/features/auth/components/AuthPage.tsx` (`3,235` lines):** Extract step subviews & shared UI helpers into `src/features/auth/components/auth/` keeping `AuthPage.tsx` as clean orchestrator + `0` auth logic regressions (`AuthPage.test.tsx` green).
  2. **`src/features/admin/test-series/pages/AdminTestBuilderPage.tsx` (`2,494` lines):** Extract Steps 1–4 (`BasicDetailsStep`, `TimingScheduleStep`, `QuestionSelectionStep`, `ReviewPublishStep`) and validation/form types into `src/features/admin/test-series/components/builder/`, preserving `?step=` URL sync, Attempt Mode (`DEC-0055`), and `adminQuestionsSync.test.tsx`.
  3. **`src/features/community/pages/ActiveChatRoom.tsx` (`2,202` lines):** Extract subcomponents under `src/features/community/components/chat/` while preserving `<NativeDialog>` HW Back (`DEC-0046`), Hold-to-Record & Option A composer (`DEC-0047`), and private `chat_media`/push (`DEC-0048`, `DEC-0049`).
  4. **`vite.config.ts` PWA Precache Diet:** Trim non-core heavy optional chunks (e.g., `vendor-export`, `three`, large secondary static bundles) from Workbox initial `globPatterns` / `globIgnores` while keeping core offline mock/quiz runtime routes cached (`DEC-0004`, `DEC-0026`), measurably reducing `7705.25 KiB`.
- **Non-Negotiable Invariants:** `<HashRouter>`, OAuth hash interception, `MindFlowDB` v15 stores (`DEC-0004`), `showAdminUpload={false}` on student `<QuizExplanation />` (`DEC-0052`), `>=44x44px` `type="button"` `active:scale-95` controls, `DEC-0055` Attempt Mode + `get_test_leaderboard` mock-only filter, `DEC-0056` `mock-cover-ritual`, `DEC-0057` Option-A category banners & `<CoverImageField />`, `<10 KB` `CURRENT_HANDOVER.md`.

---

## 4. Mandatory Phase 4 Closeout Checklist
1. Create `docs/versions/v1.0.385.8.2.13.md` dossier.
2. Add `DEC-0058` & `OLD-043` to `docs/DECISIONS_MASTER.md`.
3. Prepend IST entry to `docs/APP_JOURNEY_LOG.md`.
4. Mark Step `5P` `[x] DONE` in `docs/blueprint/v2.0_blueprint.md` and keep `Step 5Q` (`v1.0.385.8.3`) High-Def `NEXT`.
5. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
6. Bump `package.json`, `package-lock.json`, and `android/app/build.gradle` (if approved), run `npm run typecheck`, full `npm run test`, `vite build`, Chrome DevTools MCP checks, and secret grep.
7. Commit, push, create/merge PR via `gh`, sync local `main`, delete feature branch, and output the `v1.0.385.8.3` (`Step 5Q`) starter prompt.

---

## 5. Fresh Chat Starter Prompt (`v1.0.385.8.2.13` / Step `5P`)
```text
Read GEMINI.md cold-start files in exact order (CURRENT_HANDOVER.md, DECISIONS_MASTER.md, v1.0_blueprint.md + v2.0_blueprint.md Step 5P). We are starting v1.0.385.8.2.13 (Step 5P): UI Monolith Split (AuthPage.tsx, AdminTestBuilderPage.tsx, ActiveChatRoom.tsx) & PWA Precache Diet. Please perform your Cognitive Pre-Flight and ask upfront confirmation for CB#1 (>10 extracted UI submodule files), CB#5 (structural-only AuthPage extraction with zero auth/OAuth/DPDP behavior changes), and Android versionCode 33 / "1.33" if syncing Android before editing code.
```
