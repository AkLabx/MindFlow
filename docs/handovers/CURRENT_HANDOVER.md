# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version/wave chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.393.4` (`package.json` / `package-lock.json`: `1.0.393.4`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"` — unchanged).
- **Latest Code Release:** `v1.0.393.4` — **Consolidated Remote Config Side-Track Batch 1 of 2** (`DEC-0112`, `OLD-091`): System Ops (`ConfirmDialog` + typed `"MAINTENANCE"` publish guard), Feature Flags, Scheduled Announcements, offline-safe `useFeatureFlag`, non-lockout `<SystemOpsAndAnnouncementsGate />` inside `<AppProvider>`, and `CB#5`-approved `AuthContext` Tier-2 hydration/Realtime/sign-out purge (`10/13` Hub sections live; `0` `tsc` errors, `107/107` Vitest / `767/767` tests, `259` JS chunks / `0` ESM cycles, `251` SW precache entries / `5,385.02 KiB`).
- **Remaining Side-Track:** Final Batch 2 of 2 (`v1.0.393.5`, `<=11` pre-approved files) finishes the last 3 Hub panels (`dashboard`, `payments`, `support-legal`), wires student consumers, and cleans legacy mirrors (`13/13` live), then resumes **Gen 3 Audit Wave `W1`**.
- **Supabase & Edge Live (`sjcfagpjstbfxuiwhlps`):** `app_ui_config` `version: 9` (`intro.active: "particle"`, prod maintenance OFF), `DEC-0109` 3-tier schema + Realtime + `branding` `1 MB` MIME bucket, `chat-ai` `v36`, Cloudflare `mindflow-live-proxy` `1.0.392.2`, `0` Security Advisor ERRORs. *(Reminder: rotate disabled `enrich-ques-api_v1` secret key in Supabase Dashboard when ready).*
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout:** Local mode on repository root (`port 3000`: `npm.cmd run dev`). Never create persistent `worker-*` worktrees.
- **4-Part Version Rule:** Update `package.json` & `package-lock.json` directly for `1.0.393.x` (do NOT run `npm version 1.0.393.x`). *(Note: Pure docs-only Gen 3 Audit Waves `W1`–`W10` skip `package.json`/`build.gradle` bumps when `0` runtime files change).*
- **Windows Shell & Sequential Verification:** PowerShell 5.1 (`;` instead of `&&`). **NEVER overlap Vitest and `vite build`**:
  1. Local Fast Gate: `npx.cmd tsc --noEmit` → targeted/`--changed main` Vitest (`--pool=forks --maxWorkers=2`) → `npx.cmd vite build` (`0` ESM cycles) → Browser QA (`390x844` + `1280x800` Light/Dark).
  2. Cloud Full Regression Gate: Watch `gh pr checks <PR_NUM> --watch` before squash-merge; watch `deploy.yml` on `main` to `success`.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` overflow, zero `window.alert`/`confirm`/`prompt` (`DEC-0098`), `0` ESM cycles, `DEC-0105`–`DEC-0112`, and Zero-Leak privacy.

---

## 3. Execution Briefs

### 3A. Immediate Next Version (`v1.0.393.5` — Consolidated Remote Config Side-Track Batch 2 of 2, `<=11` Pre-Approved Files)
**Target:** **Dashboard Layout, Payments & UPI, Support & Legal, `13/13` Hub Cleanup & Student Consumer Wiring**
1. **3 Final Admin Panels (`src/features/admin/app-config/components/`):**
   - `[NEW]` `DashboardConfigPanel.tsx` (Tier 2 `runtimeConfig.dashboard` via `mergeDashboardLayoutConfig`: guarded 4-section reordering/visibility across `greeting`, `prepared_mocks`, `quick_actions`, `progress`, `greetingSubtitle`, `campaignAnnouncementId`, and 4 quick-action label/badge/enabled overrides).
   - `[NEW]` `PaymentsConfigPanel.tsx` (Tier 2 `runtimeConfig.payments` via `mergePaymentsConfig`: `isValidUpiId` `upiId`, `payeeName`, `verificationSlaText`, `instructions`, safe `refundPolicyUrl` & `paymentHelpUrl`).
   - `[NEW]` `SupportLegalConfigPanel.tsx` (Tier 2 `runtimeConfig.support_legal` via `mergeSupportLegalConfig`: `supportEmail`, Telegram/YouTube/Instagram/WhatsApp/Play Store URLs, safe `termsUrl`/`privacyUrl`/`deletionUrl`).
   - Enforce `syncedSnapshot` hydration sync (`DEC-0110`), `onDirtyChange`, `useId()` labels, and `>=44x44px` `type="button"` `active:scale-95`.
2. **Hub `13/13` Finalization:**
   - `[MODIFY]` `AppConfigHub.tsx`: Mount all 3 final panels, clear all remaining `targetRelease` / `"Soon"` tags (`13/13` live), and remove unused `UpcomingSectionPanel`.
3. **Student Consumer Wiring (0ms Offline-First):**
   - `[MODIFY]` `DashboardPage.tsx`, `DashboardGreeting.tsx`, `QuickActionsGrid.tsx`: Honor guarded 4-section `runtimeConfig.dashboard` order/visibility/subtitle/quick-action overrides without violating `DEC-0029` 4-section Home ceiling.
   - `[MODIFY]` `CourseCheckoutDialog.tsx`: Read `runtimeConfig.payments` (`upiId`, `payeeName`, `verificationSlaText`, `instructions`, help links) at `0ms` from `useAppConfigStore` with graceful fallback and legacy `upi_id` mirror cleanup.
   - `[MODIFY]` `SupportPage.tsx`: Consume `runtimeConfig.support_legal` links and support email via `isSafeHttpOrInternalUrl`.
   - `[MODIFY]` `MainLayout.tsx`: Reflect `config.branding.appName` / `logoUrl` cleanly in header branding.
4. **Tests (`<=11` Pre-Approved Files Total):**
   - `[MODIFY]` `appConfigHub.test.tsx` (verify `13/13` live, `0` `"Soon"` pills) + `[NEW]` targeted test for Dashboard/Payments/Support consumer wiring & `CourseCheckoutDialog` `0ms` store read.
   - Run sequential `npx.cmd tsc --noEmit` → targeted + `--changed main` Vitest → `npx.cmd vite build` (`0` ESM cycles) → `390x844` & `1280x800` Light/Dark QA → full PR CI.
   - **On Closeout of `v1.0.393.5`:** Promote **Section 3B (`Gen 3 Step 3 / Audit Wave W1`)** into **Section 3A** so Gen 3 audits resume immediately!

### 3B. Preserved Main-Track Brief (`Gen 3 Step 3 / Audit Wave W1` — Resumes Immediately After `v1.0.393.5`)
**Read-Only, Docs-Only Full-Platform Audit Wave `W1`: App Shell, Boot, Offline `MindFlowDB`/Sync, Navigation, Build/PWA & Android Native Core** (`docs/blueprint/v3.0_blueprint.md`): Inspect all `15` shared `src/` dirs, `App.tsx`, `MainLayout`/`SidePanel`, `features/intro`, `index.html`/Vite/Workbox SW, and `android/` Capacitor plugins across all 10 lenses (`0` `src/` edits, no `package.json` bump, outputs `docs/audit/gen3/wave-01-core-shell-pwa-android.md` + `00_FINDINGS_INDEX.md`).

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual` for `v1.0.393.5`)

- [ ] Bump `package.json` & `package-lock.json` directly (`1.0.393.5`).
- [ ] Run sequentially: `npx.cmd tsc --noEmit`, targeted + `--changed main` Vitest (`--pool=forks --maxWorkers=2`), `npx.cmd vite build` (`0` ESM cycles), visual QA (`390x844` + `1280x800` Light/Dark), and full PR CI.
- [ ] Create `docs/versions/v1.0.393.5.md`.
- [ ] Append `DEC-0113` to `docs/DECISIONS_MASTER.md` (and note completion of Side-Track `v1.0.393.1`–`v1.0.393.5`).
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark Remote Config Side-Track complete) and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), promoting **Gen 3 Step 3 / Audit Wave `W1`** into Section 3A.
- [ ] Run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and clean local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Consolidated Remote Config Side-Track v1.0.393.5 (Batch 2 of 2: Dashboard Layout, Payments & UPI, Support & Legal, 13/13 Hub Cleanup & Student Consumer Wiring — <=11 pre-approved files) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> v3.0_blueprint.md). Build DashboardConfigPanel, PaymentsConfigPanel, and SupportLegalConfigPanel with syncedSnapshot hydration sync (DEC-0110), mount them in AppConfigHub clearing all remaining "Soon" badges (13/13 live, remove UpcomingSectionPanel), wire DashboardPage/DashboardGreeting/QuickActionsGrid to guarded 4-section runtimeConfig.dashboard (DEC-0029), CourseCheckoutDialog to 0ms runtimeConfig.payments (with legacy upi_id cleanup), SupportPage to runtimeConfig.support_legal, and MainLayout header branding. Run sequential tsc -> targeted & --changed main Vitest -> vite build -> 390x844 & 1280x800 Light/Dark QA + full PR CI, complete the 7-step version-ritual closeout (marking Remote Config Side-Track complete and promoting Gen 3 Audit Wave W1 from Section 3B to Section 3A), squash-merge PR, and verify deploy.yml on main.
```
