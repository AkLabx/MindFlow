# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.393.2` (`package.json` / `package-lock.json`: `1.0.393.2`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"` — unchanged).
- **Completed Release:** `v1.0.393.2` — **Remote Config Hub Shell Overhaul, 13 Grouped Sections Navigation, Global Preview Banner & Tier 3 Config History/Rollback** (`DEC-0110`, `OLD-089`).
  - **Active Side-Track:** `v1.0.393.1` → `v1.0.393.9` (Remote App Admin & Config Overhaul), paused cleanly ahead of **Gen 3 Step 3 (`v1.0.394` — Mindy Voice Coach)** (brief preserved in Section 3B below).
  - **Delivered Code (`12` production files + `1` test suite):**
    - `AppConfigHub.tsx`: 4 groups (`Experience`, `Layout & Comms`, `Platform & Ops`, `Governance`), 13 sections, Desktop `240px` rail + Mobile sticky 2-row switcher, `?section=` (`replace: true`), Tier metadata pill, live-state upcoming cards (`v1.0.393.4`–`.8`), `beforeunload` + `<ConfirmDialog>` dirty guard.
    - `ConfigHistoryPanel.tsx`: Tier 3 `app_config_revisions` viewer, scope filters, responsive leaf-path diff (`< sm` stacked cards / `sm+` table), raw JSON toggle, `<ConfirmDialog>` rollback, validated `<=512 KB` 3-tier JSON Export/Import (`<NativeDialog>` review + sequential optimistic-locked store writes).
    - `RemoteConfigPreviewBanner.tsx` (mounted in `App.tsx`) + fixed `state.isPreviewing` in `VersionBanner.tsx` & `ThemeAndBrandingInjector.tsx` + scoped `useAppConfigStore.startPreview()` (fixes non-intro splash hijack).
    - `syncedSnapshot` `useEffect` hydration sync + `onDirtyChange` + `>=44x44px` `type="button"` `active:scale-95` + `useId()` labels across `IntroConfigPanel`, `ThemeConfigPanel` (dead `"serif"` → `"hindi"` + contrast pill), `BrandingConfigPanel` (`1 MB` client check), `LoadingConfigPanel`, and `OnboardingConfigPanel` (canonical Tier 2 `runtimeConfig.onboarding` read).
  - **Supabase Live (`sjcfagpjstbfxuiwhlps`):** Unchanged from `v1.0.393.1` (`DEC-0109` 3-tier schema, `branding` `1 MB` MIME bucket, Realtime publication, `0` Security Advisor ERRORs).
  - **Recorded `v1.0.393.3` Intro Decisions:** **Approved (5):** `liquid`, `glass`, `logo-explosion`, `circular-mask`, `premium-dark`. **Tweak (2 — refined in prior session artifact `intro_previews.html`, awaiting final sign-off):** `ripple` (golden-ratio harmonic wavefront Canvas), `gradient` (5-layer Fourier silk ribbon Canvas). **Skip (0):** None.
- **Live Edge / Worker / DB Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`).
  - Cloudflare `mindflow-live-proxy`: **`1.0.392.2` LIVE** (`edge: SIN`, Version ID `e920486a-f84b-43df-be1d-ccf970892f7e`).
  - Reminder: rotate `enrich-ques-api_v1` secret key in Supabase Dashboard when ready (`enabled: false`).
- **Verification Proof (`v1.0.393.2`):**
  - `npx.cmd tsc --noEmit`: **`0` errors**.
  - Targeted Vitest (`--pool=forks --maxWorkers=2`): **`3/3` files, `18/18` tests passed** (`appConfigHub.test.tsx` `6/6`, `remoteConfigFoundation.test.tsx` `8/8`, `IntroEngine.test.tsx` `4/4`).
  - `npx.cmd vite build`: `5,604` modules, **`251` JS chunks, `0` ESM cycles, `0` static importers on `vendor-export`/`vendor-syntax`**, `19` `KaTeX_*.woff2` precached (`dist/sw.js`: `243` entries, `5,330.06 KiB`).
  - Visual & DOM QA (`vite preview` `http://localhost:4173/MindFlow/`): Chrome DevTools MCP (`index-C3tyHe06.js`, unauth gate: `overflowX: 0`, `hasRuntimeCacheBeforeAuth: false`, `0` errors) + Playwright Chrome channel (`serviceWorkers: 'block'`, `index-DFYQJqAm.js`, `390x844` & `1280x800` Light/Dark across Intro, Theme Live Preview + Exit Preview, Dirty Guard, and History Diff): `previewGone: true`, `consoleErrors: []`, `overflowX: 0` (`9/9`), `sub44: []` & `untyped: []`.
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout:** Local workspace mode on repository root (`port 3000`: `npm.cmd run dev`). Never create persistent `worker-*` worktrees.
- **4-Part Version Rule:** Update `package.json` / `package-lock.json` directly (do NOT run `npm version 1.0.393.x` — npm misparses 4-part versions as `1.0.39-3.x`).
- **Windows Shell & Sequential Verification:** PowerShell 5.1 (`;` instead of `&&`). **NEVER overlap Vitest and `vite build`**:
  1. Local Fast Gate: `npx.cmd tsc --noEmit` -> targeted Vitest (`--pool=forks --maxWorkers=2`) -> `npx.cmd vite build` (`0` ESM cycles) -> browser/Playwright QA (`390x844` + `1280x800` Light/Dark).
  2. Cloud Full Regression Gate: Watch `gh pr checks <PR_NUM> --watch` before squash-merge; watch `deploy.yml` on `main` to `success`.
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` overflow, zero `window.alert`/`confirm`/`prompt` (`DEC-0098`), `0` ESM cycles, `DEC-0105`–`DEC-0110`, and strict Zero-Leak privacy.

---

## 3. Execution Briefs

### 3A. Immediate Next Version (`v1.0.393.3` — Remote Config Side-Track Step 3)
**Target:** **Implement & Register Approved Intro Modules (`src/features/intro/`)**
1. Review the 2 tweaked intros (`ripple` golden-ratio harmonic wavefront Canvas & `gradient` 5-layer Fourier silk ribbon Canvas) for final user sign-off alongside the 5 approved intros (`liquid`, `glass`, `logo-explosion`, `circular-mask`, `premium-dark`).
2. Build lazy-loaded Intro components matching `IntroEngine` contract (`onComplete`, `duration`, `skipDelay`, `prefers-reduced-motion`, `0px` overflow, zero external assets, clean `requestAnimationFrame`/Canvas unmount cleanup).
3. Flip `isAvailable: true` in `src/features/intro/registry.ts` so they become selectable and live-previewable inside `AppConfigHub?section=intro` (`v1.0.393.2` hub already renders them as semantic `<button type="button">` cards!).
4. Keep `<=10` code files (ask user before widening if building all 7 modules in one PR exceeds 10 files, or group clean registry + module batching).

*(Remaining Side-Track Sequence: `v1.0.393.4` System Ops & Maintenance/Force-Update Wiring → `v1.0.393.5` Feature Flags → `v1.0.393.6` Announcements & Campaigns → `v1.0.393.7` Guarded 4-Section Dashboard Config & Loading Polish → `v1.0.393.8` Branding/Theme/Payments/Support Live Wiring → `v1.0.393.9` Legacy Parity Cleanup & Sign-Off.)*

### 3B. Preserved Main-Track Brief (`v1.0.394` — Gen 3 Step 3, resumes after `v1.0.393.9`)
**Mindy Voice Coach `AudioWorklet`, Mobile Audio-Focus & Low-Bandwidth Reconnect Hardening** (`docs/blueprint/v3.0_blueprint.md`): Audit `audio-helpers.ts`, `LiveConnection.ts`, `useLiveSession.ts`, `AITalkPage.tsx`, `LiveQuizRoom.tsx`, `QuestionLiveDoubtDialog.tsx` preserving `DEC-0088`, `DEC-0106`, and `DEC-0107`.

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` & `package-lock.json` directly (`1.0.393.3`).
- [ ] Run sequentially: `npx.cmd tsc --noEmit`, targeted Vitest (`--pool=forks --maxWorkers=2`), `npx.cmd vite build` (`0` ESM cycles), visual QA (`390x844` + `1280x800` Light/Dark), and full PR CI.
- [ ] Create `docs/versions/v1.0.393.3.md`.
- [ ] Append `DEC-0111` (and any `OLD-090`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), preserving Section 3B (`v1.0.394`).
- [ ] Run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and clean local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Remote Config Side-Track v1.0.393.3 (Implement & Register Approved Intro Modules) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active blueprint). Review the 5 approved intros (liquid, glass, logo-explosion, circular-mask, premium-dark) and confirm final sign-off on the 2 tweaked Canvas intros (ripple, gradient) before building lazy-loaded IntroEngine modules with prefers-reduced-motion, clean unmount rAF/Canvas cleanup, 0px overflow, and flipping isAvailable in src/features/intro/registry.ts (selectable & previewable via AppConfigHub?section=intro). Strictly honor DEC-0109/DEC-0110 and preserve Section 3B (v1.0.394). Check <=10 file Circuit Breaker before editing, run sequential local fast gate (tsc -> targeted Vitest -> vite build -> 390x844 & 1280x800 Light/Dark QA) + full GitHub Actions PR CI, complete the 7-step version-ritual closeout, squash-merge PR, and verify deploy.yml on main.
```
