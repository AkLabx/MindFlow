# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.393` (`package.json`: `1.0.393`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"`)
- **Completed Release:** `v1.0.393` — **Gen 3 Step 2: Smart Weak-Topic & Mistake Mastery Drills** (`DEC-0108`, `OLD-087`).
  - Added 2-phase `0ms` offline-first mastery hydration (`getLocalQuestionIndex`, `hydrateMasteryRecordsLocally`, `getCachedMasteryWithLocalQuestions`), FSRS v5 drill ranking (`rankMasteryRecordsForDrill`), strict canonical 15-subject guard (`isStrictCanonicalPracticeSubject` — accepts 15 canonical + `Economy` -> `Economics`; combined `Science`/`General Studies`/`General`/`Unknown` display-only), exam-scoped DB top-up (`fetchAdaptiveDrillQuestions`), and additive `{ mode, timerConfig, examNames, topics }` on `startMasteryRevisionDrill()` in `masteryService.ts`.
  - Upgraded `useVulnerabilityEngine.ts` to 2-phase `0ms` local-first hydration with `loadSeqRef` race guard, `MASTERY_CACHE_UPDATED_EVENT` refresh, real `accuracyPct`/`dueCount`/`retrievabilityPct`, zero `'General'`/`'Mixed Subject Drill'` defaults, and `launchTargetedDrill(target, { count, mode })`.
  - Upgraded `MasteryDrillBar.tsx` + `MistakeNotebookPage.tsx` (`limit: 300`, `Offline Snapshot` pill, syllabus-ordered canonical subject chips) with `10 / 15 / 25 Q` sizing, Exam+Subject pool scoping (active on `Mastered` tab), pure mistake count badges (`"6 of 15 Qs"` / `"1 uncached"`), explicit uncached notice, and `<CreateQuizModeSheet />` (`Learning Mode` vs `Mock Exam Mode` + custom timers).
  - Wired `/progress` weak-topic action cards (`PerformanceAnalytics.tsx`) to `10 / 15 / 25 Q` + `<CreateQuizModeSheet />` + `masteryService.startMasteryRevisionDrill()`, fixed `AIAdaptiveQuizModal.tsx` hardcoded `questionCount: 15` bug + a11y buttons, and upgraded `CognitiveSummaryDeck.tsx` (`type="button"`, `min-h-[44px]`, `aria-pressed`, `active:scale-95`, nowrap `PANACEA CMME` badge).
- **Live Edge / Worker / DB Infrastructure (unchanged in `v1.0.393`):**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS).
  - Supabase Migration: **`v1_0_392_1_unified_ai_quota_engine`** active (`0` ERRORs, `duplicate_index: 0`); `pg_cron` job #3 targeting `public.quiz_sessions`; broken `enrich-ques-api_v1` rows `enabled: false` (remind user optionally to rotate that secret key in Supabase Dashboard when ready).
  - Cloudflare `mindflow-live-proxy`: **`1.0.392.2` LIVE** (`edge: SIN`, Version ID `e920486a-f84b-43df-be1d-ccf970892f7e`).
- **Verification Proof (`v1.0.393`):**
  - `npx.cmd tsc --noEmit`: **`0` errors**.
  - Targeted Vitest (`--pool=forks --maxWorkers=2`): **`4/4` files, `29/29` tests passed** (`useVulnerabilityEngine.test.ts`, `v10393_smartMasteryDrills.test.tsx`, `v10386_9_7_8_3_progressAndBookmarks.test.tsx`, `v10386_4_testSolutionElevation.test.tsx`).
  - `npx.cmd vite build`: `5,601` modules, **`251` JS chunks, `0` ESM cycles, `0` static importers on `vendor-export`/`vendor-syntax`**, `19` `KaTeX_*.woff2` precached (`dist/sw.js`: `243` entries, `5,311.17 KiB`).
  - Chrome DevTools MCP QA (`dist/` via `vite preview`): `0px` overflow & `0` sub-44px buttons across `/mistake-notebook` `390x844` Light/Dark & `1280x800` Dark and `/progress` `1280x800`; `PANACEA CMME` single-line `19px`; honest `1 uncached`/`2 uncached` + `mastery-uncached-notice` verified; canonical syllabus subject chips `History | Geography | Polity` (`0` `"Unknown"`).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Local workspace mode on repository root (`port 3000`: `npm.cmd run dev`). Never create persistent `worker-*` worktrees.
- **Windows Shell & Sequential Verification (CRITICAL):** PowerShell 5.1 (`;` instead of `&&`). Always run **strictly sequentially** — **NEVER overlap Vitest and `vite build`** (2-core / 4-thread workstation):
  1. **Local Fast Gate (~2–3 min):** `npx.cmd tsc --noEmit` -> targeted Vitest (`--pool=forks --maxWorkers=2`) -> `npx.cmd vite build` (`0` ESM cycles) -> real browser QA (Chrome DevTools MCP).
  2. **Cloud Full Regression Gate (~2.5–3 min):** Open PR and watch `gh pr checks <PR_NUM> --watch` before merge.
  - GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` overflow, zero `window.alert`/`window.confirm`/`window.prompt` (`DEC-0098`), `0` ESM cycles, `0` static importers on `vendor-export`/`vendor-syntax`, `KaTeX_*.woff2` precached (`DEC-0102`), non-blocking `Inter` font + `font-size-adjust: from-font` (`DEC-0104`), `DEC-0105` offline `user_mastery_cache_v1_` + `mastery_interactions_recorded` queue replay, `DEC-0106` IST exact-seconds AI quota + `is_super_admin()` Reset-All, `DEC-0107` anti-humming Viva grading + withheld MCQ keys + floating Ask-Live pill + admin-only backend label, `DEC-0108` pure `10/15/25 Q` mistake drills + `isStrictCanonicalPracticeSubject()` + `<CreateQuizModeSheet />` + `N uncached` honesty, and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.394` — Gen 3 Step 3)

### Target: Gen 3 `Step 3` (`v1.0.394`) — Mindy Voice Coach `AudioWorklet`, Mobile Audio-Focus & Low-Bandwidth Reconnect Hardening
*(Active step in `docs/blueprint/v3.0_blueprint.md` — Adaptive Learning & AI Mastery Engine. Remind user optionally to rotate `enrich-ques-api_v1` API key secret in Supabase Dashboard whenever ready.)*

**Deliverables:**
1. **Audio Capture & WebView Focus Recovery (`src/features/ai/talk/audio-helpers.ts`, `src/features/ai/live/LiveConnection.ts`):** Harden `AudioContext` resume on `visibilitychange`/`statechange`, clean mic track & object URL teardown, and adaptive VAD / echo-suppression guards keeping `16kHz` input / `24kHz` output contracts.
2. **Session Resumption & Backoff (`src/features/ai/live/useLiveSession.ts`):** Track `sessionResumption` handle across transient WebSocket drops with bounded exponential backoff, exposing clear `reconnecting`/`networkQuality` states while preserving `DEC-0107` anti-humming gates and `DEC-0106` IST exact-seconds quota billing.
3. **Accessible Recovery UX (`AITalkPage.tsx`, `LiveQuizRoom.tsx`, `QuestionLiveDoubtDialog.tsx`):** Surface clean reconnect indicators and `>=44x44px` `type="button"` `active:scale-95` **Retry Voice** / **Switch to Text Chat** fallbacks without exposing proxy provider names to non-admins (`DEC-0107`). Watch `CB#4` if Cloudflare Worker protocol changes are needed (`workerCore.js` & `live-proxy-server/src/index.js` parity).

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.394`) and `android/app/build.gradle` (`versionCode 59`, `versionName "1.57"`).
- [ ] Run **sequentially**: local fast gate (`npx.cmd tsc --noEmit`, targeted Vitest `--maxWorkers=2`, `npx.cmd vite build` `0` ESM cycles), Chrome DevTools MCP QA (`390x844` + `1280x800` Light/Dark), and full GitHub Actions PR CI before merge.
- [ ] Create `docs/versions/v1.0.394.md`.
- [ ] Append `DEC-0109` (and any `OLD-088`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `Step 3` `[x] DONE`, promote `Step 4` to High-Def, refine `Step 8` to Medium) and update Gen 3 progress in `docs/blueprint/main_blueprint.md` (`3/10 Done`).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Gen 3 Step 3 (v1.0.394 — Mindy Voice Coach AudioWorklet, Mobile Audio-Focus & Low-Bandwidth Reconnect Hardening) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v3.0_blueprint.md). Audit src/features/ai/talk/audio-helpers.ts, src/features/ai/live/LiveConnection.ts, src/features/ai/live/useLiveSession.ts, src/features/ai/talk/AITalkPage.tsx, src/features/quiz/live/LiveQuizRoom.tsx, and src/features/ai/components/QuestionLiveDoubtDialog.tsx to harden AudioContext focus resume, clean teardown, bounded exponential-backoff session resumption, and accessible >=44px Retry/Text-Chat recovery UX while preserving DEC-0088, DEC-0106 IST quota billing, and DEC-0107 anti-humming/admin-only-provider invariants; run sequential local fast gate (warm tsc -> targeted Vitest -> vite build -> Chrome DevTools MCP QA 390x844 & 1280x800 Light/Dark) + full GitHub Actions PR CI; and complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
