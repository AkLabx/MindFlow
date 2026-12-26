# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.392.2` (`package.json`: `1.0.392.2`, `android/app/build.gradle`: `versionCode 57`, `versionName "1.55.2"`)
- **Completed Release:** `v1.0.392.2` — **Live Viva Anti-Humming Fix, Floating Ask-Live Mini-Pill, Motion Polish, Premium CTA, Admin-Only Backend Label & DB Cleanups** (`DEC-0107`, `OLD-086`).
  - Hardened `vivaEngine.ts` (`isFillerOrNoiseUtterance()`, `hasMeaningfulVivaSpeech()`, 3 anti-humming gates, withheld MCQ `[CONFIDENTIAL ANSWER_KEY]` in native-tool payloads) + `rawUserTranscript` snapshot in `LiveConnection`/`useLiveSession` + tightened `VIVA_TOOL_DECLARATION` (`workerCore.js` `1.0.392.2`).
  - Converted `QuestionLiveDoubtDialog.tsx` from fullscreen blocking `<NativeDialog>` to a non-blocking Gemini-Live-style floating mini-pill docked safely above the footer (`pointer-events-none` outer layer, expandable subtitles/settings bottom-sheet); upgraded `SolutionAskAiCard.tsx` `Ask Live` to an in-place toggle with animated wave bars inside the button.
  - Removed the `360ms` blocking delay after Mindy's `840ms` curved flight in `MindyAiOrbFlightOverlay.tsx` (+ `prefetchRoute('ai')` on click) and slowed `VivaButterflyTransitionOverlay.tsx` to `700ms / 1400ms` (`2.1s`, `WATCHDOG_MS = 5500`).
  - Removed duplicate bottom-left `Customize` and main-canvas quota badge on `LiveQuizRoom.tsx`; added single full-width `Start Hands-Free Viva` button with `<Mic />` + reduced-motion-safe `mf-silver-shimmer`, and placed a compact **Daily Voice Quota** progress bar inside the Customization sheet.
  - Restricted `Cloudflare Edge` / `Render Proxy` label in `AITalkPage.tsx` strictly to `isAdmin`.
  - Applied deferred live DB cleanups: `cron.alter_job(3)` (`delete_old_quizzes`) -> `public.quiz_sessions`; disabled HTTP `400` `enrich-ques-api_v1` rows (`gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`) in `public.ai_model_runtime` until the user rotates that secret key in Supabase Dashboard.
- **Live Edge / Worker / DB Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS).
  - Supabase Migration: **`v1_0_392_1_unified_ai_quota_engine`** active (`0` new errors, `anon: false` on all 10 quota/reset/helper RPCs, `0` ambiguous overloads); `pg_cron` job #3 targeting `public.quiz_sessions` (`active: true`); broken `enrich-ques-api_v1` rows `enabled: false`.
  - Cloudflare `mindflow-live-proxy`: **`1.0.392.2` LIVE** (`edge: SIN`, `hasSecrets: true`, Version ID `e920486a-f84b-43df-be1d-ccf970892f7e`).
  - Supabase Advisors (`sjcfagpjstbfxuiwhlps`): `0` ERRORs, `duplicate_index: 0`.
- **Verification Proof (`v1.0.392.2`):**
  - `npx.cmd tsc --noEmit`: **`0` errors**.
  - Targeted Vitest (`--pool=forks --maxWorkers=2`): **`3/3` files, `24/24` tests passed** (`v10390_1_liveVivaButterflyAndDoubt.test.tsx`, `v10386_9_7_8_1_mindyVivaAndCentralUi.test.tsx`, `liveTalkProxyAndAudio.test.ts`).
  - `npx.cmd vite build`: `5,601` modules, **`252` chunks, `0` ESM cycles, `0` static importers on `vendor-export`/`vendor-syntax`**, `19` `KaTeX_*.woff2` precached (`dist/sw.js` `244` entries, `5,290.10 KiB`).
  - Real Chromium Playwright QA (`vite preview` `dist/`): `0` console errors, `0px` overflow (`390x844` & `1280x800`), `0` duplicate `Customize` buttons, `0` inline main-canvas quota badge, `0` sub-44px targets (header/Start + all `27` Customization sheet buttons), shimmer + mic icon verified, `35%` progress bar card rendered inside sheet.
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Work in **Local** workspace mode on repository root (`port 3000`: `npm.cmd run dev` -> `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell & Fast/Safe Split Verification (CRITICAL):** PowerShell 5.1 (`;` instead of `&&`). Always run verification **strictly sequentially** — **NEVER overlap Vitest and `vite build`** (2-core / 4-thread i5-3320M, 15.8 GB RAM):
  1. **Local Fast Gate (~2–3 min):** `npx.cmd tsc --noEmit` (warm cache ~25–30s) -> targeted Vitest (`--pool=forks --maxWorkers=2`) -> `npx.cmd vite build` (`0` ESM cycles) -> real browser QA.
  2. **Cloud Full Regression Gate (~2.5–3 min):** Open PR and watch `gh pr checks <PR_NUM> --watch` before merge.
  - GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` horizontal overflow, zero `window.alert`/`window.confirm`/`window.prompt` & shared `src/utils/clipboard.ts` (`DEC-0098`), one-way `vite.vendorChunks.ts` (`0` ESM cycles), dynamic `<LazySyntaxHighlighter />`, `0` static importers on `vendor-export`/`vendor-syntax`, `tus-js-client` out of entry chunk, `katex.min.css` in `MarkdownRenderer.tsx` + `KaTeX_*.woff2` precached, selective `workbox.globIgnores` (`DEC-0102`), non-blocking `Inter` font + `font-size-adjust: from-font` + `id`/`name`/`<label>` form hygiene (`DEC-0104`), `DEC-0105` offline `user_mastery_cache_v1_` + `mastery_interactions_recorded` queue replay, `DEC-0106` IST exact-seconds AI quota + non-destructive `reset_credit_*` + `user_ai_quota_tier` + `is_super_admin()` Reset-All + router/QueryClient-safe `AiQuotaBadge`/`useAiQuotaOverview`, `DEC-0107` anti-humming Viva grading + withheld MCQ tool keys + non-blocking floating Ask-Live pill + `0ms` post-merge `/ai` open + `700/1400ms` butterfly shatter + admin-only backend provider label, and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.393` — Gen 3 Step 2)

### Target: Gen 3 `Step 2` (`v1.0.393`) — Smart Weak-Topic & Mistake Mastery Drills
*(Active step in `docs/blueprint/v3.0_blueprint.md` — Adaptive Learning & AI Mastery Engine. Remind user optionally to rotate the `enrich-ques-api_v1` API key secret in Supabase Dashboard whenever ready, then re-enable those 2 `ai_model_runtime` rows.)*

**Deliverables:**
1. **Adaptive Selector & Offline Diagnosis (`useVulnerabilityEngine.ts`, `masteryService.ts`):** Read cached `user_question_mastery` in `0ms` offline, validate all subjects against the 15 canonical subjects (`DEC-0078`, zero `"Unknown"` launchers per `DEC-0097`), and prioritize unresolved mistakes + lowest FSRS retrievability.
2. **1-Tap `MasteryDrillBar` & `MistakeNotebookPage` Polish (`MasteryDrillBar.tsx`, `MistakeNotebookPage.tsx`):** Offer `10 / 15 / 25 Q` adaptive drill sizing, offline-safe fallback when network drops, `>=44x44px` `type="button"` `active:scale-95` controls, and `<CreateQuizModeSheet />` (`Learning` vs `Timed`).
3. **`/progress` Weak-Topic Action Cards (`PerformanceAnalytics.tsx`):** Wire weak-subject cards directly into 1-tap `masteryService.startMasteryRevisionDrill()` / exam-scoped adaptive launch respecting `activeExamId` (`DEC-0097`).

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.393`) and `android/app/build.gradle` (`versionCode 58`, `versionName "1.56"`).
- [ ] Run **sequentially**: local fast gate (`npx.cmd tsc --noEmit`, targeted Vitest `--maxWorkers=2`, `npx.cmd vite build` `0` ESM cycles), real browser QA (`390x844` + `1280x800` Light/Dark), and full cold `tsc` + full Vitest on GitHub Actions PR CI before merge.
- [ ] Create `docs/versions/v1.0.393.md`.
- [ ] Append `DEC-0108` (and any `OLD-087`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `Step 2` `[x] DONE`, promote `Step 3` to High-Def, refine `Step 7` to Medium) and update Gen 3 progress in `docs/blueprint/main_blueprint.md` (`2/10 Done`).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Gen 3 Step 2 (v1.0.393 — Smart Weak-Topic & Mistake Mastery Drills) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v3.0_blueprint.md). Audit src/features/ai/hooks/useVulnerabilityEngine.ts, src/features/quiz/services/masteryService.ts, src/features/mistakes/components/MasteryDrillBar.tsx, src/features/mistakes/pages/MistakeNotebookPage.tsx, and src/features/quiz/components/PerformanceAnalytics.tsx to wire 0ms offline-first 10/15/25-Q adaptive weak-topic & mistake micro-drills with <CreateQuizModeSheet /> (Learning vs Timed), canonical 15-subject taxonomy (DEC-0078), and zero-"Unknown" launchers (DEC-0097); run sequential local fast gate (warm tsc -> targeted Vitest -> vite build -> Chrome DevTools MCP QA 390x844 & 1280x800 Light/Dark) + full GitHub Actions PR CI; and complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
