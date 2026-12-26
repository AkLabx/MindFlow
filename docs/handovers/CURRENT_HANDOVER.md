# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.386.9.7.8.3` (`package.json`: `1.0.386.9.7.8.3`, `android/app/build.gradle`: `versionCode 47`, `versionName "1.47"`)
- **Completed Release:** `v1.0.386.9.7.8.3` — **Dedicated `"Your Progress"` Lifetime Analytics (`/progress`) + `"Saved Questions"` Rich Markdown/KaTeX/Explanation/Practice Upgrade** (`DEC-0097`, `OLD-076`): added `ROUTES.PROGRESS = '/progress'` unified cleanly with `/quiz/analytics` on a 0ms offline-first MindFlowDB + Supabase analytics engine (`usePerformanceAnalytics.ts` + `PerformanceAnalytics.tsx`) unifying deduplicated Custom Quizzes and Completed Prepared Mocks (without `answers` JSONB reads), local-day streaks & 7-day activity rhythm, `All | Mock | Learning` mode tabs, keyboard-accessible pure SVG Accuracy Trend chart, canonical-subject 1-tap weak-topic practice launchers (excluding `"Unknown"`/`"General"`), Subject Mastery breakdown, clickable Recent Completed Sessions, semantic `<button>` `UserProgressCard`, `MainLayout` header suppression, and deterministic hardware back; upgraded `BookmarksPage.tsx` with `katex` CSS, `<MarkdownRenderer />` bilingual stems & `A–E` options under `questionLanguagePolicy.ts` English lock, `<PassageReaderPanel />`, lazy unified `<QuizExplanation showAdminUpload={false} />` + `"Expand All"` / `"Collapse All"`, `>=44x44px` `EN | EN+हिं | हिं` switcher, lifted `<AiExplanationButton hideTrigger />` & `<PinchZoomDiagramDialog />`, `useDeferredValue` real-time search, batched `saveBookmarksBatch()` sync, and 1-tap `"Practice Saved Questions (N)"` (`<CreateQuizModeSheet />` + `quizCreationService.createQuiz`) + per-card `"Practice This Q"`.
- **Live Edge / Worker Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS verified).
  - Cloudflare `mindflow-live-proxy`: **`version 1.0.386.9.7.8.1`** (`hasSecrets: true`).
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: `0` errors
  - Vitest (`v10386_9_7_8_3_progressAndBookmarks.test.tsx` + `v10385_8_5_headerDarkModeAudit.test.tsx` + `useHardwareBackButton.test.ts`): `3 / 3` files, `25 / 25` passed (`6` + `5` + `14`)
  - `npx.cmd vite build`: `5592` modules, `227` PWA precache entries (`6082.72 KiB`)
  - Live Chrome DevTools QA (`#/dashboard` -> `#/progress` & `#/quiz/bookmarks`): Desktop `1280x800` Light & Dark + Mobile `390x844` Light & Dark (`0px` horizontal overflow, `0` sub-44px controls, `0` console errors / DevTools issues, live 14-session custom+mock unification & `CreateQuizModeSheet` verified).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Always work in **Local** workspace mode on the repository root (`port 3000`: `npm.cmd run dev` → `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`, `npx.cmd tsc --noEmit`, `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd vite build`). GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95` touch targets, `0px` horizontal overflow, zero `window.alert`/`window.confirm`, never combine `thinkingLevel` + `functionDeclarations` on `gemini-4-live` (`DEC-0088`), keep `chat-ai` backwards-compatible with `{ role, content }` callers (`DEC-0096`), keep `/progress` & `/quiz/analytics` unified on `usePerformanceAnalytics` + `PerformanceAnalytics` (`DEC-0097`), and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.386.9.7.8.4`)

### Target: `v1.0.386.9.7.8.4` — App-Wide Centralization Sweep (Shared Clipboard, Legacy `alert`/`confirm` Elimination, Dedicated Headers & Form `id`/`name` Hygiene)
*(Followed by Gen 2 `Step 7` `v1.0.387`: Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification.)*

**Deliverables to Audit, Design & Implement (Check Circuit Breaker `#1` `>10` files upfront before editing!):**
1. **Shared Cross-Platform Clipboard Utility (`src/utils/clipboard.ts`):**
   - Grep `navigator.clipboard.writeText` and `@capacitor/clipboard` across `src/` to consolidate duplicated web + Capacitor Android clipboard copy + fallback helpers into one single source of truth (`copyTextToClipboard(text)`), keeping toast feedback via `useNotificationStore`.
2. **Legacy `window.alert` / `window.confirm` / `window.prompt` Elimination Sweep:**
   - Grep `window.alert`, `window.confirm`, `window.prompt`, and bare `alert(`/`confirm(` across `src/` (excluding tests) and migrate any remaining occurrences to MWG Top-Layer `<ConfirmDialog />` / `<NativeDialog />` and `useNotificationStore` Popover toasts (`DEC-0007`, `DEC-0029`, `DEC-0096`).
3. **Remaining Dedicated Page Header & Minor Form Hygiene Audit:**
   - Audit remaining student sub-pages (`MistakeNotebookPage.tsx`, `SubjectsPage.tsx`, `TodaysPlanPage.tsx`, etc.) for `<DedicatedPageHeader />` + `MainLayout.isHeaderHiddenRoute` consistency, and add missing `id`/`name` attributes on `AIChatPage.tsx` / `ChatInput.tsx` search/composer inputs so Chrome DevTools Issues stays strictly `0`.
   - Keep scope disciplined (batch high-impact targets cleanly or confirm `CB#1` upfront if touching `>10` files).

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.386.9.7.8.4`) and `android/app/build.gradle` (`versionCode 48`, `versionName "1.48"`).
- [ ] Run `npx.cmd tsc --noEmit`, targeted Vitest suites, `npx.cmd vite build`, and live Chrome DevTools QA (Desktop `1280x800` + Mobile `390x844`, Light & Dark, `0` console errors, `0px` overflow).
- [ ] Create `docs/versions/v1.0.386.9.7.8.4.md`.
- [ ] Append `DEC-0098` (and any `OLD-077`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v2.0_blueprint.md`.
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow v1.0.386.9.7.8.4 following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v2.0_blueprint.md). Execute the App-Wide Centralization Sweep (shared web+Capacitor clipboard utility, remaining window.alert/window.confirm migration to ConfirmDialog/useNotification, DedicatedPageHeader consistency, and ChatInput/AIChatPage form id/name hygiene — checking Circuit Breaker #1 upfront if >10 files), verify with tsc, vitest, vite build, and Chrome DevTools QA (Desktop + Mobile Light/Dark), then complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
