# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version/wave chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.393.3` (`package.json` / `package-lock.json`: `1.0.393.3`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"` — unchanged).
- **Latest Code Release:** `v1.0.393.3` — **Implement & Register All 7 Approved Startup Intro Modules** (`DEC-0111`, `OLD-090`; `10/10` intros live in `IntroRegistry.ts`, `0` `tsc` errors, `23/23` targeted Vitest, `259` JS chunks / `0` ESM cycles, `5,370.12 KiB` SW precache).
- **Latest Governance Replan (Docs-Only PR):**
  1. **Consolidated Remaining Remote Config Side-Track (`6` steps $\rightarrow$ `2` surgical releases):** `v1.0.393.4` (`10` files: Ops/Flags/Announcements + safe inside-`<AppProvider>` gate + `AuthContext` Tier-2 hydration) and `v1.0.393.5` (`<=11` pre-approved files: Guarded 4-Section Dashboard + `0ms` UPI Checkout + Support + Header Branding + `13/13` Hub cleanup & sign-off).
  2. **Replanned `docs/blueprint/v3.0_blueprint.md` (`12` Steps):** Preserved `v1.0.392` (`DEC-0105`) & `v1.0.393` (`DEC-0108`), replacing feature Steps 3–10 with **10 Read-Only, Docs-Only Full-Platform Audit Waves (`W1`–`W10`)** across all 20 features, 15 shared `src/` dirs, Android/PWA, Edge/Cloudflare AI (folding in `v1.0.394` Mindy Voice Coach), and live Supabase DB/RLS/Free-Tier limits, feeding into **Gen 4 Hardening (`v1.0.394+`)**.
- **Supabase & Edge Live (`sjcfagpjstbfxuiwhlps`):** `app_ui_config` `version: 9` (`intro.active: "particle"`), `DEC-0109` 3-tier schema + Realtime + `branding` `1 MB` MIME bucket, `chat-ai` `v36`, Cloudflare `mindflow-live-proxy` `1.0.392.2`, `0` Security Advisor ERRORs. *(Reminder: rotate disabled `enrich-ques-api_v1` secret key in Supabase Dashboard when ready).*
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout:** Local mode on repository root (`port 3000`: `npm.cmd run dev`). Never create persistent `worker-*` worktrees.
- **4-Part Version Rule:** Update `package.json` & `package-lock.json` directly for `1.0.393.x` (do NOT run `npm version 1.0.393.x`). *(Note: Pure docs-only Gen 3 Audit Waves `W1`–`W10` skip `package.json`/`build.gradle` bumps when `0` runtime files change).*
- **Windows Shell & Sequential Verification:** PowerShell 5.1 (`;` instead of `&&`). **NEVER overlap Vitest and `vite build`**:
  1. Local Fast Gate: `npx.cmd tsc --noEmit` $\rightarrow$ targeted/`--changed main` Vitest (`--pool=forks --maxWorkers=2`) $\rightarrow$ `npx.cmd vite build` (`0` ESM cycles) $\rightarrow$ Playwright/Browser QA (`390x844` + `1280x800` Light/Dark).
  2. Cloud Full Regression Gate: Watch `gh pr checks <PR_NUM> --watch` before squash-merge; watch `deploy.yml` on `main` to `success`.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` overflow, zero `window.alert`/`confirm`/`prompt` (`DEC-0098`), `0` ESM cycles, `DEC-0105`–`DEC-0111`, and Zero-Leak privacy.

---

## 3. Execution Briefs

### 3A. Immediate Next Version (`v1.0.393.4` — Consolidated Remote Config Side-Track Batch 1 of 2, `10` Files)
**Target:** **System Ops, Feature Flags, Scheduled Announcements, Non-Lockout `<AppProvider>` Gate & `AuthContext` Tier-2 Hydration**
1. **3 Admin Panels (`src/features/admin/app-config/components/`):**
   - `[NEW]` `SystemOpsConfigPanel.tsx` (Tier 1 `system_ops` via `mergeSystemOpsConfig`: Maintenance toggle guarded by `<ConfirmDialog>`, title/message/ETA, `allowAdminBypass`, `minWebVersion`, `minAndroidVersionCode`, `updateMessage`, safe `updateUrl`, `offlineGraceEnabled`).
   - `[NEW]` `FeatureFlagsConfigPanel.tsx` (Tier 2 `app_feature_flags`: search, `is_enabled`, `admin_only_beta`, `starts_at`/`ends_at`).
   - `[NEW]` `AnnouncementsConfigPanel.tsx` (Tier 1 `announcements` CRUD + preview: `banner`/`modal`, severity, `startsAt`/`endsAt`, `isSafeHttpOrInternalUrl` `targetRoute` & `ctaLabel`).
   - Enforce `syncedSnapshot` hydration sync (`DEC-0110`), `onDirtyChange`, `useId()` labels, and `>=44x44px` `type="button"` `active:scale-95`.
2. **Feature Flag Hook & Safe App-Provider Ops/Comms Gate:**
   - `[NEW]` `src/hooks/useFeatureFlag.ts` (`useFeatureFlag(flagKey, fallback)` evaluating `is_enabled`, `admin_only_beta` vs `isAdmin`, and `starts_at`/`ends_at` offline-safely).
   - `[NEW]` `src/components/common/SystemOpsAndAnnouncementsGate.tsx` + `[MODIFY]` `src/App.tsx`: Mount **inside `<AppProvider>`** (after `DEC-0005` OAuth hash interception and `AuthContext` role resolution — **avoiding `App.tsx`'s pre-router lockout trap!**) so `MAINTENANCE` and `UPDATE_REQUIRED` (3/4-part web version + native Android `versionCode` check) **never** brick `/`, `/reset-password`, `offlineGraceEnabled` offline launches, or `allowAdminBypass` verified admins visiting `/admin*`; suppress `announcements` banners/modals during active `/exam/*` and `/quiz/session/*` routes.
3. **Tier-2 Runtime Lifecycle & Hub Mounting:**
   - `[MODIFY]` `src/features/auth/context/AuthContext.tsx` (**Explicitly state & confirm `CB#5` review before editing!**): Call `initializeRuntimeConfig()` + `subscribeRealtime(Boolean(session?.user))` once auth state resolves, and call `clearRuntimeConfigOnSignOut()` during sign-out / `clearUserLocalStorage()` (`DEC-0109`).
   - `[MODIFY]` `AppConfigHub.tsx`: Mount all 3 panels and clear their `targetRelease` / `"Soon"` tags (`10/13` live).
4. **Tests (`10` Files Total, Never Enable Prod Maintenance):**
   - `[MODIFY]` `appConfigHub.test.tsx` + `[NEW]` `src/config/__tests__/systemOpsFlagsAnnouncements.test.tsx`, plus `--changed main` Vitest (for `AuthContext`/`App.tsx`) and `390x844` & `1280x800` Light/Dark QA.

*(Next & Final Side-Track Release: **`v1.0.393.5`** [`<=11` pre-approved files] — `DashboardConfigPanel`, `PaymentsConfigPanel`, `SupportLegalConfigPanel`, `AppConfigHub` `13/13` `"Soon"` cleanup, guarded 4-section `DashboardPage`/`DashboardGreeting`/`QuickActionsGrid` wiring, `0ms` `CourseCheckoutDialog` `runtimeConfig.payments` store read + legacy `upi_id` cleanup, `SupportPage` `support_legal`, and `MainLayout` branding).*

### 3B. Preserved Main-Track Brief (`Gen 3 Step 3 / Audit Wave W1` — Resumes Immediately After `v1.0.393.5`)
**Read-Only, Docs-Only Full-Platform Audit Wave `W1`: App Shell, Boot, Offline `MindFlowDB`/Sync, Navigation, Build/PWA & Android Native Core** (`docs/blueprint/v3.0_blueprint.md`): Inspect all `15` shared `src/` dirs, `App.tsx`, `MainLayout`/`SidePanel`, `features/intro`, `index.html`/Vite/Workbox SW, and `android/` Capacitor plugins across all 10 lenses (`0` `src/` edits, no `package.json` bump, outputs `docs/audit/gen3/wave-01-core-shell-pwa-android.md` + `00_FINDINGS_INDEX.md`).

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual` for `v1.0.393.4`)

- [ ] Bump `package.json` & `package-lock.json` directly (`1.0.393.4`).
- [ ] Run sequentially: `npx.cmd tsc --noEmit`, targeted + `--changed main` Vitest (`--pool=forks --maxWorkers=2`), `npx.cmd vite build` (`0` ESM cycles), visual QA (`390x844` + `1280x800` Light/Dark), and full PR CI.
- [ ] Create `docs/versions/v1.0.393.4.md`.
- [ ] Append `DEC-0112` to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), promoting `v1.0.393.5` (Batch 2 of 2) to Section 3A and preserving Section 3B (`Gen 3 Step 3 / W1`).
- [ ] Run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and clean local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Consolidated Remote Config Side-Track v1.0.393.4 (Batch 1 of 2: System Ops, Feature Flags, Announcements, Safe <AppProvider> Gate & AuthContext Tier-2 Hydration — 10 files) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> v3.0_blueprint.md). Note CB#5 before wiring AuthContext Tier-2 initializeRuntimeConfig/subscribeRealtime/clearRuntimeConfigOnSignOut; build SystemOpsConfigPanel (with ConfirmDialog), FeatureFlagsConfigPanel, AnnouncementsConfigPanel, useFeatureFlag, and SystemOpsAndAnnouncementsGate mounted INSIDE <AppProvider> after DEC-0005 OAuth hash extraction & role resolution (never locking out /, /reset-password, offlineGraceEnabled, or allowAdminBypass admins on /admin*, and suppressing announcements on /exam/* & /quiz/session/*). Keep <=10 files (never enable prod maintenance), run sequential tsc -> --changed main & targeted Vitest -> vite build -> 390x844 & 1280x800 Light/Dark QA + full PR CI, complete the 7-step version-ritual closeout (queuing v1.0.393.5 Batch 2 in Section 3A and preserving Gen 3 Audit Wave W1 in Section 3B), squash-merge PR, and verify deploy.yml on main.
```
