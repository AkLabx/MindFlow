# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.393.1` (`package.json`: `1.0.393.1`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"` — unchanged).
- **Completed Release:** `v1.0.393.1` — **Remote App Config 3-Tier Least-Privilege Foundation, Realtime Sync Engine & `BrandSpinner` Fix** (`DEC-0109`, `OLD-088`).
  - **Active Side-Track:** `v1.0.393.1` → `v1.0.393.9` (Remote App Admin & Config Overhaul), paused cleanly ahead of **Gen 3 Step 3 (`v1.0.394` — Mindy Voice Coach)** (brief preserved in Section 3B below).
  - **Supabase Live (`sjcfagpjstbfxuiwhlps`):** Applied non-destructive migration `20261227022000_v1_0_393_1_remote_config_three_tier.sql`:
    - Tier 1 `public.app_ui_config`: `anon` writes revoked (`SELECT` only for pre-auth Intro/Branding/Maintenance), added `system_ops` & `announcements` JSONB columns.
    - Tier 2 `public.app_runtime_config` (backfilled `onboarding` & `live_talk` idempotently) & `public.app_feature_flags` (seeded 6 flags): strictly `authenticated`-only `SELECT`, `is_admin()` writes, `REVOKE ALL FROM PUBLIC, anon`.
    - Tier 3 `public.app_config_revisions`: append-only `is_admin()`-only audit & rollback table with `(scope, section, created_at DESC)` index.
    - `storage.buckets` (`branding`): `1 MB` limit + PNG/WebP/JPEG/SVG allowlist.
    - `supabase_realtime`: added `app_ui_config`, `app_runtime_config`, `app_feature_flags`.
  - **Code:** Added `DB_TABLES.CONFIG`, pure-TS `src/config/remoteConfigSchema.ts` (zero new deps — `zod` not installed), upgraded `src/stores/useAppConfigStore.ts` (3-tier + dual-read legacy fallback + Realtime + optimistic `version` lock + revision snapshots + `rollbackRevision()` + sign-out cleanup), fixed `src/components/brand/BrandSpinner.tsx` (`variant` default bug + `useId()` + `prefers-reduced-motion`), fixed `ThemeConfigPanel.tsx` `normalizeFontFamily()`.
  - **Recorded `v1.0.393.3` Intro Decisions:** **Approved (5):** `liquid`, `glass`, `logo-explosion`, `circular-mask`, `premium-dark`. **Tweak (2 — refined in session artifact `intro_previews.html`, awaiting final sign-off):** `ripple` (golden-ratio harmonic wavefront Canvas), `gradient` (5-layer Fourier silk ribbon Canvas). **Skip (0):** None.
- **Live Edge / Worker / DB Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`).
  - Cloudflare `mindflow-live-proxy`: **`1.0.392.2` LIVE** (`edge: SIN`, Version ID `e920486a-f84b-43df-be1d-ccf970892f7e`).
  - Reminder: rotate `enrich-ques-api_v1` secret key in Supabase Dashboard when ready (currently `enabled: false`).
- **Verification Proof (`v1.0.393.1`):**
  - `npx.cmd tsc --noEmit`: **`0` errors**.
  - Targeted Vitest (`--pool=forks --maxWorkers=2`): **`4/4` files, `38/38` tests passed** (`remoteConfigFoundation.test.tsx` `8/8`, `liveTalkProxyAndAudio.test.ts` `8/8`, `IntroEngine.test.tsx` `4/4`, `paidCoursesAndCbtUX.test.tsx` `18/18`).
  - `npx.cmd vite build`: `5,602` modules, **`251` JS chunks, `0` ESM cycles, `0` static importers on `vendor-export`/`vendor-syntax`**, `19` `KaTeX_*.woff2` precached (`dist/sw.js`: `243` entries, `5,325.18 KiB`).
  - Chrome DevTools MCP QA (`http://localhost:4173/MindFlow/`, `index-D2CGY0XR.js`): `overflowX: 0`, `0` console errors, `uiVersion: 9`, `loadingVariant: "morphing"`, `hasSystemOps: true`, `hasAnnouncementsArray: true`, `hasRuntimeCacheBeforeAuth: false`.
  - Supabase Security Advisors: `0` ERRORs, `0` findings on new/modified tables or `branding` bucket.
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout:** Local workspace mode on repository root (`port 3000`: `npm.cmd run dev`). Never create persistent `worker-*` worktrees.
- **Windows Shell & Sequential Verification:** PowerShell 5.1 (`;` instead of `&&`). **NEVER overlap Vitest and `vite build`**:
  1. Local Fast Gate: `npx.cmd tsc --noEmit` -> targeted Vitest (`--pool=forks --maxWorkers=2`) -> `npx.cmd vite build` (`0` ESM cycles) -> Chrome DevTools MCP QA.
  2. Cloud Full Regression Gate: Watch `gh pr checks <PR_NUM> --watch` before squash-merge; watch `deploy.yml` on `main` to `success`.
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` overflow, zero `window.alert`/`confirm`/`prompt` (`DEC-0098`), `0` ESM cycles, `DEC-0105`–`DEC-0108`, `DEC-0109` (3-tier Remote Config, `anon` strictly `SELECT`-only on `app_ui_config`, Tier 2 `authenticated`-only, Tier 3 `is_admin()`-only, `BrandSpinner` optional `variant` + `useId()`), and strict Zero-Leak privacy.

---

## 3. Execution Briefs

### 3A. Immediate Next Version (`v1.0.393.2` — Remote Config Side-Track Step 2)
**Target:** **Hub Shell Overhaul, 13 Grouped Sections Navigation, Preview Banner & Config History/Rollback**
1. Redesign `src/features/admin/app-config/pages/AppConfigHub.tsx` into 4 clean groups (`Experience`: Intro, Onboarding, Theme, Loading, Branding | `Layout & Comms`: Dashboard, Announcements | `Platform & Ops`: System Ops, Feature Flags, Payments/UPI, Support/Legal, Live AI | `Governance`: History & Rollback) with `?section=` URL sync, `>=44x44px` `type="button"` `active:scale-95`, and dirty-edit confirmation guard.
2. Add `useEffect` hydration sync across `IntroConfigPanel`, `ThemeConfigPanel`, `BrandingConfigPanel`, and `LoadingConfigPanel` so edits never overwrite freshly hydrated remote values.
3. Add global `RemoteConfigPreviewBanner` (`Exit Preview`, visible whenever `isPreviewing === true`) in `App.tsx` (or `MainLayout.tsx`).
4. Build `ConfigHistoryPanel.tsx` backed by `useAppConfigStore.fetchRevisions()` + `rollbackRevision()` with JSON diff preview, 1-click rollback (`<ConfirmDialog>`), and JSON Export/Import.
5. Keep placeholder stubs clean for upcoming `v1.0.393.4`–`.8` panels (`System Ops`, `Feature Flags`, `Announcements`, `Dashboard`, `Payments/UPI`, `Support/Legal`). Keep `<=10` files!

*(Remaining Side-Track Sequence: `v1.0.393.3` Approved Intros → `v1.0.393.4` System Ops & Maintenance/Force-Update Wiring → `v1.0.393.5` Feature Flags → `v1.0.393.6` Announcements & Campaigns → `v1.0.393.7` Guarded 4-Section Dashboard Config & Loading Polish → `v1.0.393.8` Branding/Theme/Payments/Support Live Wiring → `v1.0.393.9` Legacy Parity Cleanup & Sign-Off.)*

### 3B. Preserved Main-Track Brief (`v1.0.394` — Gen 3 Step 3, resumes after `v1.0.393.9`)
**Mindy Voice Coach `AudioWorklet`, Mobile Audio-Focus & Low-Bandwidth Reconnect Hardening** (`docs/blueprint/v3.0_blueprint.md`): Audit `audio-helpers.ts`, `LiveConnection.ts`, `useLiveSession.ts`, `AITalkPage.tsx`, `LiveQuizRoom.tsx`, `QuestionLiveDoubtDialog.tsx` preserving `DEC-0088`, `DEC-0106`, and `DEC-0107`.

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.393.2`).
- [ ] Run sequentially: `npx.cmd tsc --noEmit`, targeted Vitest (`--pool=forks --maxWorkers=2`), `npx.cmd vite build` (`0` ESM cycles), Chrome DevTools MCP QA (`390x844` + `1280x800` Light/Dark), and full PR CI.
- [ ] Create `docs/versions/v1.0.393.2.md`.
- [ ] Append `DEC-0110` (and any `OLD-089`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), preserving Section 3B (`v1.0.394`).
- [ ] Run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and clean local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Remote Config Side-Track v1.0.393.2 (Hub Shell Overhaul, 13 Grouped Sections Navigation, Preview Banner & Config History/Rollback) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active blueprint). Redesign src/features/admin/app-config/pages/AppConfigHub.tsx into 4 clean groups (Experience, Layout & Comms, Platform & Ops, Governance) with ?section= URL sync, >=44px type="button" active:scale-95 controls, unsaved-changes dirty guard, useEffect hydration sync in existing panels, global RemoteConfigPreviewBanner (Exit Preview), and ConfigHistoryPanel.tsx wired to useAppConfigStore.fetchRevisions() / rollbackRevision() + JSON diff/export/import while strictly honoring DEC-0109 (3-Tier least-privilege DB split) and preserving Section 3B (v1.0.394). Stay <=10 code files, run sequential local fast gate (tsc -> targeted Vitest -> vite build -> Chrome DevTools MCP QA 390x844 & 1280x800 Light/Dark) + full GitHub Actions PR CI, complete the 7-step version-ritual closeout, squash-merge PR, and verify deploy.yml on main.
```
