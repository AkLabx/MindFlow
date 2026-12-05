# MindFlow Live Execution Handover (`CURRENT_HANDOVER.md`)

> **STRICT SIZE CAP:** Keep under **10 KB**! Overwrite this file on every Phase 4 closeout.

---

## 1. Current Verified Baseline
- **Last Shipped Version:** `v1.0.385.8.2.11` (05 Dec 2026) · Android: `versionCode 32`, `versionName "1.32"` *(unchanged)*
- **Branch State:** `main` synced with PR for `feat/v1.0.385.8.2.11-mock-cover-ritual`
- **Green Checks:**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - `npx.cmd vitest run --pool=forks --maxWorkers=1`: **67/67 files, 469/469 tests passed** (`466.04s`)
  - `npx.cmd vite build`: **5,550 modules, 227 PWA entries (`7700.14 KiB`)**
  - `npx.cmd cap sync android`: Synced at `v1.0.385.8.2.10` (`versionCode 32` / `"1.32"`; no native/app runtime diff in `v1.0.385.8.2.11`)
  - Cover Art QA (`MF-COVER-16x9-V1`): Verified `16:9` `.jpg` covers (`467.1 KB` Series & `559.9 KB` Category, `1376×768`, dark `18%` safe zones, `< 2 MB` Cloudinary ready)
- **What `v1.0.385.8.2.11` Shipped (Step `5O-B`):**
  1. **Permanent Cover-Art Ritual ([`.agents/skills/mock-cover-ritual/SKILL.md`](../../.agents/skills/mock-cover-ritual/SKILL.md)):** Codified the 6-phase MindFlow cover generation & QA ritual (live Supabase/screenshot discovery $\rightarrow$ 7-domain classification & copy typo sanitization $\rightarrow$ prompt registry update $\rightarrow$ parallel `image-generator` artifact creation $\rightarrow$ visual/`<= 2 MB` QA $\rightarrow$ `SeriesDrawer` Cloudinary upload).
  2. **`MF-COVER-16x9-V1` 7-Domain Prompt SSOT ([`docs/prompts/mock_series_cover_template.md`](../../docs/prompts/mock_series_cover_template.md)):** Added **Domain 7 (`Current Affairs, Monthly Issues & Policy`)** and registered copy-ready prompts for **Category `Current Affairs 2026`** and **Series `Dec 2026 latest issue`** (`slug: delimitation-bill-2026`, *132nd Amendment • Delimitation Bill*) alongside existing BPSC/SSC covers (`DEC-0056`, `OLD-041`).

---

## 2. Workstation & Slot Allocation
| Slot | Directory | Branch | Dev Port |
| :--- | :--- | :--- | :---: |
| **Slot 1 (Anchor)** | `D:\MindFlow-main` | `main` | `3000` |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | `worker-1` | `3001` |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | `worker-2` | `3002` |

- Always branch from `main` / `origin/main`, use `& "C:\Program Files\GitHub CLI\gh.exe"`, run commands cleanly with PowerShell `;` (`Select-String`, never `rg`), and run `npm.cmd run test` with `--pool=forks --maxWorkers=1`.

---

## 3. Execution Brief for Next Session: `v1.0.385.8.2.12` (Step `5P`)
- **Target Version:** **`v1.0.385.8.2.12`** on branch `feat/v1.0.385.8.2.12-ui-monolith-precache-diet`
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
- **Non-Negotiable Invariants:** `<HashRouter>`, OAuth hash interception, `MindFlowDB` v15 stores (`DEC-0004`), `showAdminUpload={false}` on student `<QuizExplanation />` (`DEC-0052`), `>=44x44px` `type="button"` `active:scale-95` controls, `DEC-0055` Attempt Mode + `get_test_leaderboard` mock-only filter, `DEC-0056` `mock-cover-ritual`, `<10 KB` `CURRENT_HANDOVER.md`.

---

## 4. Mandatory Phase 4 Closeout Checklist
1. Create `docs/versions/v1.0.385.8.2.12.md` dossier.
2. Add `DEC-0057` & `OLD-042` to `docs/DECISIONS_MASTER.md`.
3. Prepend IST entry to `docs/APP_JOURNEY_LOG.md`.
4. Mark Step `5P` `[x] DONE` in `docs/blueprint/v2.0_blueprint.md` and keep `Step 5Q` (`v1.0.385.8.3`) High-Def `NEXT`.
5. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
6. Bump `package.json`, `package-lock.json`, and `android/app/build.gradle` (if approved), run `npm run typecheck`, full `npm run test`, `vite build`, Chrome DevTools MCP checks, and secret grep.
7. Commit, push, create/merge PR via `gh`, sync local `main`, delete feature branch, and output the `v1.0.385.8.3` (`Step 5Q`) starter prompt.

---

## 5. Fresh Chat Starter Prompt (`v1.0.385.8.2.12` / Step `5P`)
```text
Read GEMINI.md cold-start files in exact order (CURRENT_HANDOVER.md, DECISIONS_MASTER.md, v1.0_blueprint.md + v2.0_blueprint.md Step 5P). We are starting v1.0.385.8.2.12 (Step 5P): UI Monolith Split (AuthPage.tsx, AdminTestBuilderPage.tsx, ActiveChatRoom.tsx) & PWA Precache Diet. Please perform your Cognitive Pre-Flight and ask upfront confirmation for CB#1 (>10 extracted UI submodule files), CB#5 (structural-only AuthPage extraction with zero auth/OAuth/DPDP behavior changes), and Android versionCode 33 / "1.33" if syncing Android before editing code.
```
