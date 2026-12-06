# MindFlow — Active Session Handover Baton (`CURRENT_HANDOVER.md`)

> **Hot-Context Rule:** Keep this file under **10 KB**. Overwrite completely at the end of every versioned session (`version-ritual`).

---

## 1. Current Verified Baseline
- **Version:** `v1.0.386.1` (`package.json` = `"1.0.386.1"`)
- **Latest Shipped Step:** Gen 2 Bridge Step `6A` — Quiz/Mock UX, Durable Instant Pause, Minimal `TestsListPage`, Fullscreen Non-URL Onboarding, Learning Mode Language Toggle & Admin Local Question Sort ([`docs/versions/v1.0.386.1.md`](../versions/v1.0.386.1.md))
- **Active Branch / Slot:** Merged to `main` via PR; Slot 1 (`D:\MindFlow-main`) synced to `origin/main` (Dev Port `3000`).
- **Verification Proof (`v1.0.386.1`):**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - `npx.cmd vitest --run --pool=forks --maxWorkers=1`: **73/73 files, 502/502 tests passed**
  - `npx.cmd vite build`: **0 errors** (`5,577` modules, PWA precache `207` entries / `5145.83 KiB`, `SW_CLOSURE_BROKEN_EDGES=0`, `vendor-markdown` `429.14 kB` clean)
  - `npx.cmd playwright test --workers=1`: **3/3 passed** (`0` console/page errors, `0px` overflow)
  - Chrome DevTools MCP (`http://localhost:3000/`, Desktop `1280x800` & Mobile `390x844` Light/Dark): **0 console errors**, **0px overflow**, `0.8rem` (`12.8px`) Learning font, `Tests in this Series (0/1)` minimal layout, Admin Sort dialog, and instant durable pause verified live.
- **Database State:** `0` SQL changes in `v1.0.386.1`; all prior migrations including `20261126220000` live on Supabase `GK LLM` (`sjcfagpjstbfxuiwhlps`).
- **Pre-Existing Uncommitted User Files (DO NOT STAGE OR REVERT):**
  - `docs/prompts/mock_series_cover_template.md`
  - `.agents/skills/question-image-ritual/`

---

## 2. Workstation & Shell Rules
- **Slot 1 (`D:\MindFlow-main`):** Sole owner of local `main`, Dev Port `3000` (`http://localhost:3000/`).
- **Slot 2 (Worker 1):** Dev Port `3001`; **Slot 3 (Worker 2):** Dev Port `3002`.
- **Windows PowerShell 5.1:** Use `;` (never `&&`), `npx.cmd` / `npm.cmd`, and `& "C:\Program Files\GitHub CLI\gh.exe" auth setup-git` before pushing.
- **Git Staging Safety:** Always stage explicit paths (`git add <files>`) — NEVER `git add .` while the 2 pre-existing user files above remain in the working tree.

---

## 3. Critical Do-Not-Break Invariants Added in `v1.0.386.1` (`DEC-0064`)
1. **Durable Instant Pause (4 Rules):**
   - Never `await` Supabase network calls before closing/navigating on Pause (`pauseQuizLocalDurable` / `savePreparedMockAttemptProgress(..., { syncRemote: true, backgroundRemoteSync: true })`) — await ONLY fast local durability (`localStorage` + `MindFlowDB` IndexedDB).
   - Always optimistically patch Dashboard/Library React Query caches before exiting and preserve `localUpdatedAt > remoteUpdatedAt` freshness guards in `DashboardPage.tsx` and `SavedQuizzesList.tsx`.
   - Never ignore background pause sync failures with `.catch(() => {})` — enqueue `'quiz_progress_saved'` / `'mock_test_attempt_progress'` into `useSyncStore` / `syncService` for automatic reconnect retry (respecting `DEC-0023` `.eq('status', 'in_progress')`).
   - Never block Android HW back in `useHardwareBackButton.ts` on `quizStore.syncStatus === 'syncing'`.
2. **Fullscreen Non-URL Onboarding (`MockOnboardingOverlay.tsx`):**
   - Onboarding lives exclusively inside `<NativeDialog variant="fullscreen">` triggered only on fresh mock starts (`startFresh: true` or no active local attempt & not `instant_only`); never revive URL-bound Step 1/Step 2 onboarding or auto-opening SSC popups on `TestDetailPage.tsx`.
   - Always navigate with `{ replace: true, state: { returnTo } }` on Cancel, Pause, and Submit so Back never reopens onboarding.
3. **Minimal `TestsListPage.tsx`:** Start directly with `Tests in this Series (completed/total)` without top `<Breadcrumbs />` or duplicated intro stats; keep consolidated `Your Progress` + Series Info/Unlock at the bottom.
4. **Learning Mode Defaults & Loop Guard:** Default `zoomLevel = 0.8` (`rem`), interactive `EN | हिन्दी | EN+हिं` toggle wired through `QuizQuestionDisplay`/`QuizOption`/`QuizExplanation`/`SolutionAskAiCard`, and ref-stabilized `onSaveTimer` cleanup in `LearningSession.tsx` + `useCallback` in `PreparedMockExamPage.tsx`.
5. **Admin-Only Local Question Sorting:** `AdminQuestionSortControl.tsx` must remain strictly gated on `useAuth().isAdmin`, never mutate Supabase DB, preserve active Admin sort across background question refreshes, and chunk placeholder hydration by `100` UUIDs for `>50`-Q custom quizzes.

---

## 4. Next Session Execution Brief (`v1.0.386.2` Bridge Release)
- **Active Track:** User paused Gen 2 Step 7 (`v1.0.387`) to ship targeted bridge improvements (`v1.0.386.1`–`v1.0.386.9`).
- **Next Target:** `v1.0.386.2` (awaiting user's next concern/brief in the `v1.0.386.2`–`v1.0.386.9` series, or resume Step 7 `v1.0.387` Admin Enrollment Audit & Payment Recovery once the user signals ready).
- **Pre-Task Ritual:**
  1. Read `CURRENT_HANDOVER.md`, `docs/DECISIONS_MASTER.md`, and `docs/blueprint/v2.0_blueprint.md`.
  2. Branch cleanly from `origin/main` (`feat/v1.0.386.2-<task-slug>`).
  3. Confirm Circuit Breakers before touching `>10` files, adding deps, or altering DB/auth.
  4. Verify `tsc --noEmit`, full Vitest (`--pool=forks --maxWorkers=1`), `vite build` + SW closure audit, Playwright E2E, and Chrome DevTools MCP before executing the 7-step closeout ritual.

---

## 5. Starter Prompt for Next Chat (`v1.0.386.2`)
```text
Read docs/handovers/CURRENT_HANDOVER.md, docs/DECISIONS_MASTER.md, and docs/blueprint/v2.0_blueprint.md.
Baseline is verified v1.0.386.1 (Step 6A done; Step 7 v1.0.387 remains parked for v1.0.386.x bridge releases).
Let's plan and implement v1.0.386.2 next — tell me you're synced on v1.0.386.1 and ask for my v1.0.386.2 requirements (or whether to proceed to Step 7 v1.0.387).
```
