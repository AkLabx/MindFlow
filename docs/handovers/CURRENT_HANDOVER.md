# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.389` (`package.json`: `1.0.389`, `android/app/build.gradle`: `versionCode 52`, `versionName "1.52"`)
- **Completed Release:** `v1.0.389` — **Gen 2 `Step 9`: Mobile WebView Performance, Bundle Budget & Security Advisor Audit** (`DEC-0102`, `OLD-081`). Cut main entry chunk `-128.81 KiB` raw / `-33.44 KiB` gz (`MainLayout` direct store import isolating `tus-js-client` inside `CommunityFeed`), isolated `vendor-export` (`1,140.03 KiB`) to `0` static importers (dynamic `mammoth`/`jszip`), moved KaTeX CSS into `MarkdownRenderer.tsx`, cut `dist/sw.js` precache `-971.38 KiB` (`5,171.28 KiB`, `240` entries, `0` duplicates, `19` `KaTeX_*.woff2` precached, `3` student-imported `Admin*` helpers safely retained), added React 19 `inert={!isActive}` in `SwipeableTabViewport`, hardened `useHardwareBackButton`, `KeyboardAwareBottomBar` (`68px`, `transition-colors`), `QuizConfig`, `QuizReview`, `TextExporter`, and macrotask `yieldToMain`, and applied live core Gen 2 hardening migration `20261226113814`.
- **Live Edge / Worker / DB Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS).
  - Cloudflare `mindflow-live-proxy`: **`version 1.0.386.9.7.8.1`** (`hasSecrets: true`).
  - Supabase SQL baseline: `20261226113814_v1_0_389_gen2_grants_and_search_path.sql` live on `sjcfagpjstbfxuiwhlps`.
  - **Pending manual 3-line SQL Editor run:** `supabase/migrations/20261226170600_v1_0_389_drop_dup_idx_and_policies.sql` (`DROP INDEX public.questions_v1_id_idx` + 2 redundant `public.questions` policies; avoid legacy `20261113000001`).
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: **`0` errors**.
  - Full Vitest (`--pool=forks --maxWorkers=1`): **`99/99` files, `711/711` tests** (plus post-edit `4/4` affected suites `29/29` incl. `QuizReview.test.tsx`).
  - Full Playwright (`--workers=1 --trace=off` on `vite preview`): **`9/9` passed** (`2.0m`, zero `paid-courses-cbt-ux.spec.ts` flake).
  - `npx.cmd vite build`: `5,590` modules, **`0` ESM cycles** across `248` chunks, entry closure `1,478.55 KiB` raw / `424.41 KiB` gz, `vendor-export` `0` static importers, `dist/sw.js` `240` entries (`5,171.28 KiB`, `19` `KaTeX_*.woff2`, `0` dups).
  - Live Supabase Advisors: **`0` ERRORs** (`4` Security WARNs; `3` Perf notices).
  - Chrome DevTools MCP (`390x844` + `1280x800` on `vite preview`): `LCP 1,476 ms`, `CLS 0.00`, `INP 249 ms` (`220 ms` presentation delay noted), `overflowPx: 0`, `sub44Count: 0`, `0` console errors, live `mammoth`/`jszip` interop verified, `navHeight: 68px`, `inert` tabs, and `!px-3.5 !pt-2.5` verified.
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Work in **Local** workspace mode on repository root (`port 3000`: `npm.cmd run dev` → `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`, `npx.cmd tsc --noEmit`, `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd vite build`, `npx.cmd playwright test --workers=1 --trace=off`). Run Playwright against `vite preview` (`dist/`) on port `3000` with `serviceWorkers: 'block'` in mocked contexts. GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` horizontal overflow, zero `window.alert`/`window.confirm`/`window.prompt` & shared `src/utils/clipboard.ts` (`DEC-0098`), one-way `vite.vendorChunks.ts` (`0` ESM cycles), dynamic `<LazySyntaxHighlighter />`, `0` static importers on `vendor-export`/`vendor-syntax`, `tus-js-client` out of entry chunk, `katex.min.css` inside `MarkdownRenderer.tsx` + `KaTeX_*.woff2` precached, selective `workbox.globIgnores` keeping student-imported `Admin*` helpers (`DEC-0102`), `inert={!isActive}` on `SwipeableTabViewport`, `68px` `transition-colors` `KeyboardAwareBottomBar`, `DEC-0100` `payments` & revocation guards, `DEC-0101` RPC-synced Playwright mocks, and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.390`)

### Target: Gen 2 `Step 10` (`v1.0.390`) — Gen 2 Release Sign-Off & Gen 3 Handoff
*(Final step of `docs/blueprint/v2.0_blueprint.md` — graduates Gen 2 and scaffolds `docs/blueprint/v3.0_blueprint.md`.)*

**Deliverables:**
1. **Final Gen 2 Sign-Off Gate:** Verify status of pending 3-line `20261226170600_v1_0_389_drop_dup_idx_and_policies.sql` (and document HaveIBeenPwned / `66` legacy `SECURITY DEFINER` / `resolve_login_identifier` roadmap), re-run full `tsc --noEmit`, Vitest, Playwright (`vite preview`), `vite build` (`0` ESM cycles), Supabase `get_advisors`, and Desktop + Mobile Chrome DevTools MCP QA.
2. **Optional Triage of `v1.0.389` Minor Notes:** Evaluate `220 ms` INP presentation delay (`MainLayout` blur/Golden Ring), `67 ms` `vendor-framer` reflow, `373 ms` Google Fonts render-blocking CSS, and `2` unlabeled `#/quiz/config` inputs — fix only what user confirms, otherwise carry cleanly into Gen 3.
3. **Gen 2 Graduation & Gen 3 Blueprint Scaffolding:** Mark Gen 2 `COMPLETED` in `docs/blueprint/main_blueprint.md`, finalize `docs/blueprint/v2.0_blueprint.md`, and initialize `docs/blueprint/v3.0_blueprint.md` aligned to user-approved Gen 3 priorities.

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.390`) and `android/app/build.gradle` (`versionCode 53`, `versionName "1.53"`).
- [ ] Run `npx.cmd tsc --noEmit`, `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd playwright test --workers=1 --trace=off` (on `vite preview`), `npx.cmd vite build` (`0` ESM cycles), Supabase `get_advisors`, and Desktop/Mobile Chrome DevTools MCP QA.
- [ ] Create `docs/versions/v1.0.390.md`.
- [ ] Append `DEC-0103` (and any `OLD-082`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v2.0_blueprint.md` (mark `Step 10` `[x] DONE`), mark Gen 2 `COMPLETED` in `docs/blueprint/main_blueprint.md`, and scaffold `docs/blueprint/v3.0_blueprint.md`.
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow v1.0.390 (Gen 2 Step 10 — Gen 2 Release Sign-Off & Gen 3 Handoff) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v2.0_blueprint.md). Verify pending 20261226170600 SQL status, triage v1.0.389's minor perf/a11y follow-ups, run final tsc/vitest/playwright/vite build/Supabase advisor/Chrome DevTools QA sign-off, mark Gen 2 COMPLETED in main_blueprint.md, scaffold v3.0_blueprint.md after confirming Gen 3 priorities, and complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
