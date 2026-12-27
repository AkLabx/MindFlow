# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.393.3` (`package.json` / `package-lock.json`: `1.0.393.3`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"` — unchanged).
- **Completed Release:** `v1.0.393.3` — **Implement & Register All 7 Approved Startup Intro Modules** (`DEC-0111`, `OLD-090`).
  - **Active Side-Track:** `v1.0.393.1` → `v1.0.393.9` (Remote App Admin & Config Overhaul), paused cleanly ahead of **Gen 3 Step 3 (`v1.0.394` — Mindy Voice Coach)** (brief preserved in Section 3B below).
  - **Delivered Code (`10` code files):**
    - `src/features/intro/modules/shared/introMotion.tsx` (`getSafeIntroDuration`, `usePrefersReducedMotion`, `useIntroLifecycle`, `attachResponsiveCanvas`, `<IntroBrandGlyph />` via `SMOOTH_BRAIN_PATHS`, `<ReducedMotionIntroFrame />`).
    - 4 pure-CSS modules: `liquid/LiquidMorphIntro.tsx`, `glass/GlassBlurIntro.tsx`, `circular-mask/CircularMaskIntro.tsx` (full-viewport `<svg preserveAspectRatio="xMidYMid slice">` + `useId()` iris mask), `premium-dark/PremiumDarkIntro.tsx`.
    - 3 Canvas modules (`dpr <= 2`, `ResizeObserver`, `canvas.width/height = 0` cleanup, zero `rAF` under reduced motion): `ripple/MaterialRippleIntro.tsx` (φ-harmonic wavefront), `gradient/GradientWaveIntro.tsx` (5-layer Fourier silk ribbons with layered glow strokes), `logo-explosion/LogoExplosionIntro.tsx` (shockwave + 64 elapsed-time normalized sparks).
    - `src/features/intro/registry/IntroRegistry.ts`: All **10** intros (`3` existing + `7` new) registered with `isAvailable: true` and distinct lazy `import()` targets.
    - `src/features/intro/IntroEngine.test.tsx`: Expanded to `9/9` tests (registry, ref stability, `rAF`/canvas teardown, `prefers-reduced-motion: reduce`, `IntroConfigPanel` live preview).
  - **Supabase Live (`sjcfagpjstbfxuiwhlps`):** Unchanged (`app_ui_config` `version: 9`, `intro.active: "particle"`, `DEC-0109` 3-tier schema, `branding` `1 MB` MIME bucket, Realtime publication, `0` Security Advisor ERRORs).
- **Live Edge / Worker / DB Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`).
  - Cloudflare `mindflow-live-proxy`: **`1.0.392.2` LIVE** (`edge: SIN`, Version ID `e920486a-f84b-43df-be1d-ccf970892f7e`).
  - Reminder: rotate `enrich-ques-api_v1` secret key in Supabase Dashboard when ready (`enabled: false`).
- **Verification Proof (`v1.0.393.3`):**
  - `npx.cmd tsc --noEmit`: **`0` errors**.
  - Targeted Vitest (`--pool=forks --maxWorkers=2`): **`3/3` files, `23/23` tests passed** (`IntroEngine.test.tsx` `9/9`, `appConfigHub.test.tsx` `6/6`, `remoteConfigFoundation.test.tsx` `8/8`).
  - `npx.cmd vite build`: `5,612` modules, **`259` JS chunks (`7` lazy intro chunks `3.59–7.71 kB` raw + `3.23 kB` `introMotion`), `0` ESM cycles, `vendor-export`/`vendor-syntax` static importers `[]`**, `19` `KaTeX_*.woff2` (`dist/sw.js`: `251` entries, `5,370.12 KiB`).
  - Playwright Chrome QA (`vite preview`, `serviceWorkers: 'block'`): `390x844` & `1280x800` Light/Dark across `#/admin/app-config?section=intro` (`disabledIntroBtns: 0`, `untyped: []`, `sub44: []` on mobile; pre-existing desktop `AdminHeader` `"Healthy · 0 Pending"` pill `138x34px` noted outside scope) and `10` live preview captures (`7` desktop + `3` mobile incl. `ripple`, `gradient`, fixed `circular-mask`): `overflowX: 0`, `Skip intro` `44x61px`, `hasCanvas: 0` on `prefers-reduced-motion: reduce`, `consoleErrors: []`, `pageErrors: []`.
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout:** Local workspace mode on repository root (`port 3000`: `npm.cmd run dev`). Never create persistent `worker-*` worktrees.
- **4-Part Version Rule:** Update `package.json` / `package-lock.json` directly (do NOT run `npm version 1.0.393.x` — npm misparses 4-part versions as `1.0.39-3.x`).
- **Windows Shell & Sequential Verification:** PowerShell 5.1 (`;` instead of `&&`). **NEVER overlap Vitest and `vite build`**:
  1. Local Fast Gate: `npx.cmd tsc --noEmit` -> targeted Vitest (`--pool=forks --maxWorkers=2`) -> `npx.cmd vite build` (`0` ESM cycles) -> browser/Playwright QA (`390x844` + `1280x800` Light/Dark).
  2. Cloud Full Regression Gate: Watch `gh pr checks <PR_NUM> --watch` before squash-merge; watch `deploy.yml` on `main` to `success`.
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` overflow, zero `window.alert`/`confirm`/`prompt` (`DEC-0098`), `0` ESM cycles, `DEC-0105`–`DEC-0111`, and strict Zero-Leak privacy.

---

## 3. Execution Briefs

### 3A. Immediate Next Version (`v1.0.393.4` — Remote Config Side-Track Step 4)
**Target:** **System Ops Panel, Maintenance Mode Gate & Force-Update Wiring (`AppConfigHub?section=system-ops`)**
1. Build `SystemOpsConfigPanel.tsx` backed by Tier 1 `app_ui_config.system_ops` (`mergeSystemOpsConfig()` in `remoteConfigSchema.ts`): Maintenance toggle, title/message/ETA, admin bypass toggle, `minWebVersion`, `minAndroidVersionCode`, `updateMessage`, safe `updateUrl`, and `offlineGraceEnabled`, with `syncedSnapshot` hydration guard, `onDirtyChange`, `>=44x44px` `type="button"` `active:scale-95`, `useId()` labels, and `<ConfirmDialog>` confirmation before enabling live Maintenance Mode.
2. Wire live `App.tsx` / `useAppBootstrap.ts` `MAINTENANCE` and `UPDATE_REQUIRED` checks to `useAppConfigStore.config.system_ops` (honoring `allowAdminBypass` for verified admins, preserving `offlineGraceEnabled`, never locking out `/auth` or admin recovery during accidental misconfig, and honoring `DEC-0005`/`DEC-0006`).
3. Replace the `System Ops` upcoming card in `AppConfigHub.tsx` with `<SystemOpsConfigPanel />`, remove its `"Soon"` pill, and add unit + Playwright QA tests (`390x844` & `1280x800` Light/Dark).
4. Keep `<=10` files (check Circuit Breaker before editing; do NOT touch `app_ui_config` live maintenance toggle on prod).

*(Remaining Side-Track Sequence: `v1.0.393.5` Feature Flags → `v1.0.393.6` Announcements & Campaigns → `v1.0.393.7` Guarded 4-Section Dashboard Config & Loading Polish → `v1.0.393.8` Branding/Theme/Payments/Support Live Wiring → `v1.0.393.9` Legacy Parity Cleanup & Sign-Off.)*

### 3B. Preserved Main-Track Brief (`v1.0.394` — Gen 3 Step 3, resumes after `v1.0.393.9`)
**Mindy Voice Coach `AudioWorklet`, Mobile Audio-Focus & Low-Bandwidth Reconnect Hardening** (`docs/blueprint/v3.0_blueprint.md`): Audit `audio-helpers.ts`, `LiveConnection.ts`, `useLiveSession.ts`, `AITalkPage.tsx`, `LiveQuizRoom.tsx`, `QuestionLiveDoubtDialog.tsx` preserving `DEC-0088`, `DEC-0106`, and `DEC-0107`.

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` & `package-lock.json` directly (`1.0.393.4`).
- [ ] Run sequentially: `npx.cmd tsc --noEmit`, targeted Vitest (`--pool=forks --maxWorkers=2`), `npx.cmd vite build` (`0` ESM cycles), visual QA (`390x844` + `1280x800` Light/Dark), and full PR CI.
- [ ] Create `docs/versions/v1.0.393.4.md`.
- [ ] Append `DEC-0112` (and any `OLD-091`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), preserving Section 3B (`v1.0.394`).
- [ ] Run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and clean local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Remote Config Side-Track v1.0.393.4 (System Ops Panel, Maintenance Mode Gate & Force-Update Wiring) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active blueprint). Build SystemOpsConfigPanel backed by Tier 1 app_ui_config.system_ops with syncedSnapshot hydration sync, dirty guard, >=44px type="button" active:scale-95 controls, ConfirmDialog before enabling Maintenance Mode, and wire live MAINTENANCE/UPDATE_REQUIRED checks (preserving allowAdminBypass, offlineGraceEnabled, DEC-0005/DEC-0006, DEC-0109/DEC-0110/DEC-0111, and Section 3B v1.0.394). Check <=10 file Circuit Breaker before editing, run sequential local fast gate (tsc -> targeted Vitest -> vite build -> 390x844 & 1280x800 Light/Dark QA) + full GitHub Actions PR CI, complete the 7-step version-ritual closeout, squash-merge PR, and verify deploy.yml on main.
```
