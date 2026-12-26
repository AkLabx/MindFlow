# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.390.1` (`package.json`: `1.0.390.1`, `android/app/build.gradle`: `versionCode 53`, `versionName "1.53"`)
- **Completed Release:** `v1.0.390.1` — **Hands-Free Live Viva Root-Cause Overhaul, Half-Speed Mindy Flight, Cross-Route 26-Butterfly Reveal, Reusable "Ask Live" Voice Doubt & Build/Test Speed Optimization** (`DEC-0103`, `OLD-082`). Added deterministic pure `vivaEngine.ts` anti-sycophancy verifier & bilingual option-key resolver, mutually exclusive Layer-1 (`advance_viva_question`) vs Layer-2 turn state machine, `hasOutputTranscriptionForTurnRef` subtitle dedup, `isFullyHydratedQuestionList()` Live Viva hydration (`name`/`sort_order`/`source_quiz_id`/`v1_id`), full-screen `h-[100dvh]` Viva stage with expandable `bg-white/95` HUD + `With Options (A–D)` / `Blind Viva` toggle + auditable Scorecard & 1-tap **"Retry Wrong Questions Only"**, live Cloudflare Worker `v1.0.390.1`, half-speed Dashboard flight (`840ms`), root-mounted capped-`dt` 26-butterfly transition (`VivaButterflyTransitionOverlay`) on Created/Completed Viva buttons, lazy fullscreen MWG `<QuestionLiveDoubtDialog />` inside `<SolutionAskAiCard />` (Learning Mode + Solution Review, pausing timer/shortcuts/swipe), and incremental `tsc` + sequential `--maxWorkers=2` Vitest.
- **Live Edge / Worker / DB Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS).
  - Cloudflare `mindflow-live-proxy`: **`version 1.0.390.1`** (`hasSecrets: true`, `edge: SIN`, upgraded `advance_viva_question` schema).
  - Supabase SQL baseline: `20261226113814_v1_0_389_gen2_grants_and_search_path.sql` live on `sjcfagpjstbfxuiwhlps` (zero new DDL in `v1.0.390.1`).
  - **Pending manual 3-line SQL Editor run:** `supabase/migrations/20261226170600_v1_0_389_drop_dup_idx_and_policies.sql` (`DROP INDEX public.questions_v1_id_idx` + 2 redundant `public.questions` policies; avoid legacy `20261113000001`).
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: **`0` errors** (`126.27s` cold $\rightarrow$ **`22.21s`** warm incremental, `5.7x` faster).
  - Full Vitest (`npm.cmd run test` → `--pool=forks --maxWorkers=2`): **`101/101` files, `722/722` tests passed** (`812.32s`, `0` flakes).
  - `npx.cmd vite build`: `5,593` modules, **`0` ESM cycles** across `250` chunks, `dist/sw.js` `242` entries (`5,217.15 KiB`).
  - Cloudflare `/health`: `{"status":"ok","provider":"cloudflare-worker","version":"1.0.390.1","edge":"SIN","hasSecrets":true}`.
  - Real Chromium Preview (`vite preview` `390x844` + `1280x800`): Live Viva `844/844` & `800/800` fullscreen, `overflowPx: 0`, `sub44: 0`, `26` butterflies across `["expand","shatter"]` with zero white flash, Learning Mode **Ask Live** `44px` trigger + edge-to-edge `<NativeDialog>` with full bilingual attempt context, `0` console/page errors.
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Work in **Local** workspace mode on repository root (`port 3000`: `npm.cmd run dev` → `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell & Fast/Safe Split Verification (CRITICAL):** PowerShell 5.1 (`;` instead of `&&`). Always run verification **strictly sequentially** — **NEVER run Vitest and `vite build` concurrently on the same machine** (2-core / 4-thread i5-3320M, 15.8 GB RAM):
  1. **Local Fast Gate (~2–3 min):**
     - `npx.cmd tsc --noEmit` (warm incremental cache in `node_modules/.tmp/tsconfig.tsbuildinfo`, ~22s; `*.tsbuildinfo` gitignored).
     - Targeted Vitest (`npx.cmd vitest --run --pool=forks --maxWorkers=2 <affected-tests>`, ~20–40s) for feature edits, or `--changed main` when modifying shared core files (`src/lib/*`, `db.ts`, `dbTables.ts`, `AuthContext`, `MainLayout`). Skip routine 13m local full-suite runs unless explicitly requested.
     - `npx.cmd vite build` (`0` ESM cycles) + real browser QA (`vite preview` / `localhost:3000`; Playwright uses `--workers=1 --trace=off` with `serviceWorkers: 'block'`).
  2. **Cloud Full Regression Gate (~2.5–3 min):** Open PR and watch `gh pr checks <PR_NUM> --watch` — GitHub Actions CI runs clean cold `tsc --noEmit`, the **full `101/101` Vitest suite** (`npm run test`), and `vite build` before merge.
  - GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` horizontal overflow, zero `window.alert`/`window.confirm`/`window.prompt` & shared `src/utils/clipboard.ts` (`DEC-0098`), one-way `vite.vendorChunks.ts` (`0` ESM cycles), dynamic `<LazySyntaxHighlighter />`, `0` static importers on `vendor-export`/`vendor-syntax`, `tus-js-client` out of entry chunk, `katex.min.css` in `MarkdownRenderer.tsx` + `KaTeX_*.woff2` precached, selective `workbox.globIgnores` (`DEC-0102`), `inert={!isActive}` on `SwipeableTabViewport`, `68px` `transition-colors` `KeyboardAwareBottomBar`, `DEC-0100` `payments` & revocation guards, `DEC-0101` RPC-synced Playwright mocks, `DEC-0103` Live Viva deterministic verifier / mutually exclusive Layer-1 state machine / root `<VivaButterflyTransitionOverlay />` / lazy `<QuestionLiveDoubtDialog />`, and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.390` — Gen 2 Step 10)

### Target: Gen 2 `Step 10` (`v1.0.390` or `v1.0.391` SemVer — confirm tag with user if `> 1.0.390.1`) — Gen 2 Release Sign-Off & Gen 3 Handoff
*(Final step of `docs/blueprint/v2.0_blueprint.md` — graduates Gen 2 and scaffolds `docs/blueprint/v3.0_blueprint.md`.)*

**Deliverables:**
1. **Final Gen 2 Sign-Off Gate:** Verify status of pending 3-line `20261226170600_v1_0_389_drop_dup_idx_and_policies.sql` (and document HaveIBeenPwned / `66` legacy `SECURITY DEFINER` / `resolve_login_identifier` roadmap), run sequential local fast gate (`tsc --noEmit` → targeted/`--changed main` Vitest → `vite build` `0` ESM cycles → Playwright on `vite preview`), Supabase `get_advisors`, Desktop + Mobile Chrome DevTools MCP QA, and full `101/101` Vitest via GitHub Actions PR CI.
2. **Optional Triage of Minor Perf/Test Notes:** Evaluate `v1.0.389` notes (`220 ms` INP presentation delay on `MainLayout` blur/Golden Ring, `67 ms` `vendor-framer` reflow, `373 ms` Google Fonts CSS, `2` unlabeled `#/quiz/config` inputs) and optional `// @vitest-environment node` opt-in for pure `.ts` unit tests (`602s` cumulative `jsdom` init overhead) — fix only what user confirms, else carry into Gen 3.
3. **Gen 2 Graduation & Gen 3 Blueprint Scaffolding:** Mark Gen 2 `COMPLETED` in `docs/blueprint/main_blueprint.md`, finalize `docs/blueprint/v2.0_blueprint.md`, and initialize `docs/blueprint/v3.0_blueprint.md` aligned to user-approved Gen 3 priorities.

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.391` or user-confirmed Gen 2 graduation tag) and `android/app/build.gradle` (`versionCode 54`, `versionName "1.54"`).
- [ ] Run **sequentially**: local fast gate (`npx.cmd tsc --noEmit`, targeted/`--changed main` Vitest `--maxWorkers=2`, `npx.cmd vite build` `0` ESM cycles, Playwright on `vite preview`), Supabase `get_advisors`, Desktop/Mobile Chrome DevTools MCP QA, and full cold `tsc` + full Vitest on GitHub Actions PR CI before merge.
- [ ] Create `docs/versions/vX.Y.Z.md`.
- [ ] Append `DEC-0104` (and any `OLD-083`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v2.0_blueprint.md` (mark `Step 10` `[x] DONE`), mark Gen 2 `COMPLETED` in `docs/blueprint/main_blueprint.md`, and scaffold `docs/blueprint/v3.0_blueprint.md`.
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Gen 2 Step 10 (Gen 2 Release Sign-Off & Gen 3 Handoff — confirm release tag v1.0.391 vs v1.0.390 after v1.0.390.1) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v2.0_blueprint.md). Verify pending 20261226170600 SQL status, triage v1.0.389's minor perf/a11y notes and optional pure-.ts Vitest node-env speedup, run sequential local fast gate (warm tsc -> targeted/--changed Vitest -> vite build -> playwright -> Supabase advisor -> Chrome DevTools QA) plus full GitHub Actions PR CI, mark Gen 2 COMPLETED in main_blueprint.md, scaffold v3.0_blueprint.md after confirming Gen 3 priorities, and complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
