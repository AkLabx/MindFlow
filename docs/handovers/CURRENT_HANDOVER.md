# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.392` (`package.json`: `1.0.392`, `android/app/build.gradle`: `versionCode 55`, `versionName "1.55"`)
- **Completed Release:** `v1.0.392` — **Gen 3 Step 1: FSRS v5 Daily Plan Deep Wiring, Offline Due-Queue Sync & Gen 2 Maintenance Carry-Over** (`DEC-0105`, `OLD-084`). Upgraded `masteryService.ts` (`DB_TABLES.BANK.MASTERY`/`DB_RPCS.*`, optimistic `MindFlowDB` cache `user_mastery_cache_v1_<userId>`, SQL-parity `computeOptimisticMasteryUpdate()`, `mastery_interactions_recorded` offline queue replay in `useSyncStore.ts`/`syncService.ts`, canonical `InitialFilters`), fixed `fsrsMasteryEngine.ts` `QuizHistoryRecord` parsing (`date`/`subjectStats` + legacy compatibility) & added power-law `computeRetentionCurve()` (`[0,1,3,7,14,30]d`), upgraded `todaysPlanAlgorithm.ts` & `useTodaysPlan.ts` (0ms local-first 2-phase load, `loadSeqRef` race guards, continuous FSRS intervals w/ zero day gaps, active `examContext` priority, full `mistakeItems`/`spacedItems`, `caught_up` tier, offline-safe hydration merging), replaced `DailyMissionPage.tsx` `"Coming Soon"` stub with 3 live FSRS mission cards, upgraded `FsrsMemoryCurveCard.tsx` with decay curve bars & 1-tap `Smart Daily 15`, executed approved `20261226170600` (`duplicate_index: 0`), and opted **`17` verified pure-Node `.test.ts` suites** into `// @vitest-environment node`.
- **Live Edge / Worker / DB Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS).
  - Cloudflare `mindflow-live-proxy`: **`version 1.0.390.1`** (`hasSecrets: true`, `edge: SIN`).
  - Supabase Advisors (`sjcfagpjstbfxuiwhlps`): **`0` ERRORs**, **`duplicate_index: 0`** (`20261226170600` applied live; `idx_questions_v1_id` & `questions_v1_id_unique` preserved). Performance: `1` WARN (`multiple_permissive_policies: 68`), `1` INFO (`unused_index: 70`). Security: `4` WARNs (`extension_in_public: 2`, `anon_security_definer_function_executable: 2`, `authenticated_security_definer_function_executable: 90`, `auth_leaked_password_protection: 1`).
  - `public.user_question_mastery`: **`579` rows, `6` users, `545` due now, `0` non-canonical subject rows**.
- **Verification Proof (`v1.0.392`):**
  - `npx.cmd tsc --noEmit`: **`0` errors** (`25.97s` warm).
  - Targeted Vitest (`--pool=forks --maxWorkers=2`): **`17` verified `node`-env `.test.ts` suites** (incl. new `fsrsDailyPlan.test.ts` `5/5`) + `v10386_5_sotaElevation.test.tsx`, `useVulnerabilityEngine.test.ts` (`3/3`), `html.test.ts` (`6/6`, kept `jsdom`), `liveTalkProxyAndAudio.test.ts` (`8/8`, kept `jsdom`), `v10386_4_testSolutionElevation.test.tsx` (`12/12`) — **`0` failures**.
  - `npx.cmd vite build`: `5,593` modules, **`251` chunks, `0` ESM cycles, `0` static importers on `vendor-export`/`vendor-syntax`**, `19` `KaTeX_*.woff2` precached (`dist/sw.js` `243` entries, `5,250.20 KiB`).
  - Chrome DevTools MCP (`vite preview`): `#/todays-plan` (`390x844` Light/Dark & `1280x800` Light: `0px` overflow, `0/17` sub-44px targets, live decay curve rendered) and `#/daily-mission` (`390x844` Dark: `0px` overflow, `0/11` sub-44px targets, 3 live mission cards).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Work in **Local** workspace mode on repository root (`port 3000`: `npm.cmd run dev` → `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell & Fast/Safe Split Verification (CRITICAL):** PowerShell 5.1 (`;` instead of `&&`). Always run verification **strictly sequentially** — **NEVER overlap Vitest and `vite build`** (2-core / 4-thread i5-3320M, 15.8 GB RAM):
  1. **Local Fast Gate (~2–3 min):**
     - `npx.cmd tsc --noEmit` (warm incremental cache in `node_modules/.tmp/tsconfig.tsbuildinfo`, ~25s; `*.tsbuildinfo` gitignored).
     - Targeted Vitest (`npx.cmd vitest --run --pool=forks --maxWorkers=2 <affected-tests>`) — run *before* bumping `package.json` if using `--changed main`.
     - `npx.cmd vite build` (`0` ESM cycles) + real browser Chrome DevTools MCP QA (`vite preview` / `localhost:3000`).
  2. **Cloud Full Regression Gate (~2.5–3 min):** Open PR and watch `gh pr checks <PR_NUM> --watch` — GitHub Actions CI runs clean cold `tsc --noEmit`, the **full `102`-file Vitest suite**, and `vite build` before merge.
  - GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` horizontal overflow, zero `window.alert`/`window.confirm`/`window.prompt` & shared `src/utils/clipboard.ts` (`DEC-0098`), one-way `vite.vendorChunks.ts` (`0` ESM cycles), dynamic `<LazySyntaxHighlighter />`, `0` static importers on `vendor-export`/`vendor-syntax`, `tus-js-client` out of entry chunk, `katex.min.css` in `MarkdownRenderer.tsx` + `KaTeX_*.woff2` precached, selective `workbox.globIgnores` (`DEC-0102`), non-blocking `Inter` font + `font-size-adjust: from-font` + `id`/`name`/`<label>` form hygiene (`DEC-0104`), `DEC-0105` offline `user_mastery_cache_v1_` + `mastery_interactions_recorded` queue replay + `html.test.ts`/`liveTalkProxyAndAudio.test.ts` kept in `jsdom`, and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.393` — Gen 3 Step 2)

### Target: Gen 3 `Step 2` (`v1.0.393`) — Smart Weak-Topic & Mistake Mastery Drills
*(Active step in `docs/blueprint/v3.0_blueprint.md` — Adaptive Learning & AI Mastery Engine.)*

**Deliverables:**
1. **Adaptive Selector & Offline Diagnosis (`useVulnerabilityEngine.ts`, `masteryService.ts`):** Read cached `user_question_mastery` in `0ms` offline, validate all subjects against the 15 canonical subjects (`DEC-0078`, zero `"Unknown"` launchers per `DEC-0097`), and prioritize unresolved mistakes + lowest FSRS retrievability.
2. **1-Tap `MasteryDrillBar` & `MistakeNotebookPage` Polish (`MasteryDrillBar.tsx`, `MistakeNotebookPage.tsx`):** Offer `10 / 15 / 25 Q` adaptive drill sizing, offline-safe fallback when network drops, `>=44x44px` `type="button"` `active:scale-95` controls, and `<CreateQuizModeSheet />` (`Learning` vs `Timed`).
3. **`/progress` Weak-Topic Action Cards (`PerformanceAnalytics.tsx`):** Wire weak-subject cards directly into 1-tap `masteryService.startMasteryRevisionDrill()` / exam-scoped adaptive launch respecting `activeExamId` (`DEC-0097`).

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.393`) and `android/app/build.gradle` (`versionCode 56`, `versionName "1.56"`).
- [ ] Run **sequentially**: local fast gate (`npx.cmd tsc --noEmit`, targeted Vitest `--maxWorkers=2`, `npx.cmd vite build` `0` ESM cycles), real browser Chrome DevTools MCP QA (`390x844` + `1280x800` Light/Dark), and full cold `tsc` + full Vitest on GitHub Actions PR CI before merge.
- [ ] Create `docs/versions/v1.0.393.md`.
- [ ] Append `DEC-0106` (and any `OLD-085`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `Step 2` `[x] DONE`, promote `Step 3` to High-Def, refine `Step 7` to Medium) and update Gen 3 progress in `docs/blueprint/main_blueprint.md` (`2/10 Done`).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Gen 3 Step 2 (v1.0.393 — Smart Weak-Topic & Mistake Mastery Drills) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v3.0_blueprint.md). Audit src/features/ai/hooks/useVulnerabilityEngine.ts, src/features/quiz/services/masteryService.ts, src/features/mistakes/components/MasteryDrillBar.tsx, src/features/mistakes/pages/MistakeNotebookPage.tsx, and src/features/quiz/components/PerformanceAnalytics.tsx to wire 0ms offline-first 10/15/25-Q adaptive weak-topic & mistake micro-drills with <CreateQuizModeSheet /> (Learning vs Timed), canonical 15-subject taxonomy (DEC-0078), and zero-"Unknown" launchers (DEC-0097); run sequential local fast gate (warm tsc -> targeted Vitest -> vite build -> Chrome DevTools MCP QA 390x844 & 1280x800 Light/Dark) + full GitHub Actions PR CI; and complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
