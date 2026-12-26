# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.391` (`package.json`: `1.0.391`, `android/app/build.gradle`: `versionCode 54`, `versionName "1.54"`)
- **Completed Release:** `v1.0.391` — **Gen 2 Release Sign-Off, MWG Font/Form Hygiene & Gen 3 Handoff** (`DEC-0104`, `OLD-083`). Graduated **Generation 2 (`v1.0.381` → `v1.0.391`)** as `COMPLETED` in `docs/blueprint/main_blueprint.md` & `docs/blueprint/v2.0_blueprint.md`, switched primary `Inter` Google Fonts CSS in `index.html` to non-blocking `media="print" onload="this.media='all'"` (+ `<noscript>`) with MWG `font-size-adjust: from-font` on `body` (cutting cold Mobile `390x844` LCP by `414 ms`: `1,476 ms` → **`1,062 ms`**, `CLS: 0.00`, Google Fonts render-blocking `373 ms` → **`0 ms`**), added React `useId()` `id`/`name`/`sr-only` `<label htmlFor>` across `QuizConfig.tsx`, `TagSearchBottomSheet.tsx`, and `CreateQuizModeSheet.tsx` (`2` DevTools form notices → **`0`**), and scaffolded **`docs/blueprint/v3.0_blueprint.md`** anchored on **Gen 3: Adaptive Learning & AI Mastery Engine** (`v1.0.392` → `v1.0.401`).
- **Live Edge / Worker / DB Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS).
  - Cloudflare `mindflow-live-proxy`: **`version 1.0.390.1`** (`hasSecrets: true`, `edge: SIN`, `defaultModels: ["gemini-4-live","gemini-3.8-live","gemini-2.5-flash-native-audio-preview-12-2025"]`).
  - Supabase Advisors (`sjcfagpjstbfxuiwhlps`): **`0` ERRORs** (Security `4` WARNs; Performance `2` WARNs, `1` INFO).
  - **Pending manual 3-line SQL Editor run (carried to Gen 3 Step 1):** `supabase/migrations/20261226170600_v1_0_389_drop_dup_idx_and_policies.sql` (`DROP INDEX public.questions_v1_id_idx` + 2 redundant `public.questions` policies — confirmed still present; never run legacy `20261113000001`).
- **Verification Proof (`v1.0.391`):**
  - `npx.cmd tsc --noEmit`: **`0` errors** (`64.01s`).
  - Full Vitest (`--pool=forks --maxWorkers=2`): **`101/101` files, `722/722` tests passed** (`816.56s`, `0` flakes).
  - `npx.cmd vite build`: `5,593` modules, **`0` ESM cycles** across `250` chunks, `0` static importers on `vendor-export`/`vendor-syntax`, `dist/sw.js` `242` entries (`5,217.75 KiB`, `19` `KaTeX_*.woff2`).
  - Full Playwright E2E (`--workers=1 --trace=off` on `vite preview`): **`9/9` passed** (`2.1m`).
  - Chrome DevTools MCP (`vite preview`, `390x844` + `1280x800`): `LCP 1,062 ms`, `CLS 0.00`, `0 ms` Google Fonts render-blocking, `0px` overflow, `0` sub-44px targets, `0` `#/quiz/config` DevTools form notices, `0` console errors/warnings/issues across `#/`, `#/dashboard`, `#/quiz/config`, `#/mcqs/test-series`, `#/purchased`.
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Work in **Local** workspace mode on repository root (`port 3000`: `npm.cmd run dev` → `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell & Fast/Safe Split Verification (CRITICAL):** PowerShell 5.1 (`;` instead of `&&`). Always run verification **strictly sequentially** — **NEVER run Vitest and `vite build` concurrently on the same machine** (2-core / 4-thread i5-3320M, 15.8 GB RAM):
  1. **Local Fast Gate (~2–3 min):**
     - `npx.cmd tsc --noEmit` (warm incremental cache in `node_modules/.tmp/tsconfig.tsbuildinfo`, ~22s; `*.tsbuildinfo` gitignored).
     - Targeted Vitest (`npx.cmd vitest --run --pool=forks --maxWorkers=2 <affected-tests>`, ~20–40s) for feature edits, or `--changed main` when modifying shared core files (note: bumping `package.json` expands `--changed main` to all 101 files, so run scoped Vitest *before* bumping `package.json` if you want the 30s fast local run, and let GitHub Actions PR CI run the full `101/101` suite!).
     - `npx.cmd vite build` (`0` ESM cycles) + real browser QA (`vite preview` / `localhost:3000`; Playwright uses `--workers=1 --trace=off` with `serviceWorkers: 'block'`).
  2. **Cloud Full Regression Gate (~2.5–3 min):** Open PR and watch `gh pr checks <PR_NUM> --watch` — GitHub Actions CI runs clean cold `tsc --noEmit`, the **full `101/101` Vitest suite** (`npm run test`), and `vite build` before merge.
  - GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` horizontal overflow, zero `window.alert`/`window.confirm`/`window.prompt` & shared `src/utils/clipboard.ts` (`DEC-0098`), one-way `vite.vendorChunks.ts` (`0` ESM cycles), dynamic `<LazySyntaxHighlighter />`, `0` static importers on `vendor-export`/`vendor-syntax`, `tus-js-client` out of entry chunk, `katex.min.css` in `MarkdownRenderer.tsx` + `KaTeX_*.woff2` precached, selective `workbox.globIgnores` (`DEC-0102`), non-blocking `Inter` font + `font-size-adjust: from-font` + `id`/`name`/`<label>` form hygiene (`DEC-0104`), `inert={!isActive}` on `SwipeableTabViewport`, `68px` `transition-colors` `KeyboardAwareBottomBar`, `DEC-0100` `payments` & revocation guards, `DEC-0101` RPC-synced Playwright mocks, `DEC-0103` Live Viva deterministic verifier / mutually exclusive Layer-1 state machine / root `<VivaButterflyTransitionOverlay />` / lazy `<QuestionLiveDoubtDialog />`, and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.392` — Gen 3 Step 1)

### Target: Gen 3 `Step 1` (`v1.0.392`) — FSRS v5 Daily Plan Deep Wiring, Offline Due-Queue Sync & Gen 2 Maintenance Carry-Over
*(First step of `docs/blueprint/v3.0_blueprint.md` — Adaptive Learning & AI Mastery Engine.)*

**Deliverables:**
1. **Unified Offline-First FSRS v5 Due-Queue (`fsrsMasteryEngine.ts`, `masteryService.ts`, `todaysPlanAlgorithm.ts`, `useTodaysPlan.ts`):** Wire deterministic offline due/overdue/weak-question queue computation and retention curve calculations respecting active `examContext` and `15`-subject canonical taxonomy (`DEC-0078`), synced cleanly in the background with `user_question_mastery` (`DEC-0004`, `DEC-0099`).
2. **Actionable `Today's Plan` & `Daily Mission` UX (`TodaysPlanPage.tsx`, `DailyMissionPage.tsx`, `TodaysPlanHeroCard.tsx`, `FsrsMemoryCurveCard.tsx`):** Guarantee 0ms local render, real due counts + 1-tap `quizCreationService` review launch, actionable caught-up/empty states (zero dead ends), `<DedicatedPageHeader />`, `>=44x44px` `type="button"` `active:scale-95`, and `0px` overflow.
3. **Gen 2 Maintenance Carry-Over Check:** Re-verify whether manual 3-line `20261226170600_v1_0_389_drop_dup_idx_and_policies.sql` was run in Supabase Dashboard SQL Editor, and ask user (`CB#1`) whether to opt the `19` verified pure-Node `.test.ts` files into `// @vitest-environment node` (`621s` cumulative `jsdom` env overhead).

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.392`) and `android/app/build.gradle` (`versionCode 55`, `versionName "1.55"`).
- [ ] Run **sequentially**: local fast gate (`npx.cmd tsc --noEmit`, targeted Vitest `--maxWorkers=2`, `npx.cmd vite build` `0` ESM cycles), real browser Chrome DevTools MCP QA (`390x844` + `1280x800` Light/Dark), and full cold `tsc` + full Vitest on GitHub Actions PR CI before merge.
- [ ] Create `docs/versions/v1.0.392.md`.
- [ ] Append `DEC-0105` (and any `OLD-084`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `Step 1` `[x] DONE`, promote `Step 2` to High-Def, refine `Step 6` to Medium) and update Gen 3 progress in `docs/blueprint/main_blueprint.md`.
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Gen 3 Step 1 (v1.0.392 — FSRS v5 Daily Plan Deep Wiring, Offline Due-Queue Sync & Gen 2 Maintenance Carry-Over) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v3.0_blueprint.md). Audit fsrsMasteryEngine.ts, masteryService.ts, todaysPlanAlgorithm.ts, useTodaysPlan.ts, TodaysPlanPage.tsx, DailyMissionPage.tsx, TodaysPlanHeroCard.tsx, and FsrsMemoryCurveCard.tsx for 0ms offline-first FSRS v5 due-queue & 1-tap drill launch; check pending 20261226170600 SQL status and confirm CB#1 if opting the 19 pure-.ts unit tests into // @vitest-environment node; run sequential local fast gate (warm tsc -> targeted Vitest -> vite build -> Chrome DevTools MCP QA 390x844 & 1280x800 Light/Dark) + full GitHub Actions PR CI; and complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
