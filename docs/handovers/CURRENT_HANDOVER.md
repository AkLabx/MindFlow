# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at close of every version/sub-wave per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Code Version:** `v1.0.393.24` (`package.json` / `package-lock.json`: `1.0.393.24`, `cloudflare-live-proxy`: `1.0.393.23` deployed live `edge: SIN`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"`).
- **Latest Audit Wave (`W1D` — Docs-Only, `0` code/DB edits — COMPLETES `W1`!):** Completed **`docs/audit/gen3/wave-01d-stores-hooks-components.md`** (`0` `P0`, `3` `P1`, `5` `P2`, `2` `P3`).
  - **`W1` Rollup (`W1A–W1D`, `100% DONE`):** **`44` findings** (`0` `P0`, **`13` `P1`**, **`21` `P2`**, **`10` `P3`**) — `W1A` (`11`: `0/2/6/3`), `W1B` (`11`: `0/4/5/2`), `W1C` (`12`: `0/4/5/3`), `W1D` (`10`: `0/3/5/2`).
  - Key `W1D` catches: `AUD-W1D-001` (`useAppBootstrap.ts` logs raw PKCE `?code=`/`token_hash=` + unguarded `sessionStorage` + stale `"guest"` log), `AUD-W1D-002` (`useSyncStore` unbounded `localStorage` queue + zero retry metadata confirming `AUD-W1C-003`), `AUD-W1D-003` (`PWAUpdateManager` leaked timer/listener + blind mid-exam reload + dup SW poller confirming `AUD-W1A-002`), `AUD-W1D-004` (`useAppConfigStore` realtime teardown OK, Tier-1 mirrors & stale sign-out memory + version-tie bug), `AUD-W1D-005` (`mediaUploadService` unsigned XHR missing size/MIME/timeout/abort/`JSON.parse` guard), `AUD-W1D-006` (`useDebugStore` capped at `100`, `HydrationDebugger` exposed in prod), `AUD-W1D-007` (`usePushNotifications` unsafe `process.env` RHS + raw table names), `AUD-W1D-008` (`useSettingsStore` cold-boot chrome desync / `useAppVisibilityReawakening` / `Fireballs`), `AUD-W1D-009` (`7` pure-dead/archive files `~653` LOC + `76.1 KB`), `AUD-W1D-010` (`avatar.ts:16` DiceBear raw email seed -> `W2` DPDP).
- **Latest Code Releases:** **`v1.0.393.24` (`DEC-0120`)** — `em`-relative quiz/solution zoom, SSOT `optionRationalePolicy.ts`, 15-subject multi-turn inline AI doubt chat. Prior: `v1.0.393.23` (`DEC-0119`).
- **Pre-Captured Live Facts (do NOT re-query):** `dist/` (`v1.0.393.9` baseline) = `259` JS chunks, `0` ESM cycles, `0` broken SW edges, `251` SW precache entries. Live Supabase (`sjcfagpjstbfxuiwhlps`): `178.53 MB` / `500 MB` DB, `25` users, `app_ui_config` `v11` (`intro: "ripple"`), `app_runtime_config` `v2`, `14` cron jobs, `95` `authenticated_security_definer_function_executable` + `2` `anon_security_definer_function_executable` (`check_username_available`, `resolve_login_identifier`) + `1` `auth_leaked_password_protection` disabled (`0` ERRORs).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Token-Safe Audit Rules (MANDATORY)

- **Recommended Model / Effort for Docs Audits:** **Flash** or **Low/Medium** reasoning effort (never XHigh on routine file audits).
- **Zero Parallel High-Cost Subagents:** Run `W2` directly in **one lean chat** (NO `research`/`self` fan-out!).
- **Targeted Reads Only:** Read `CURRENT_HANDOVER.md` + `docs/DECISIONS_INDEX.md` + `docs/audit/gen3/00_FINDINGS_INDEX.md` (Sections 2–4 only) + Step `4` of `v3.0_blueprint.md`. Use `Select-String` / grep + `40–150`-line slices. NEVER read `docs/DECISIONS_MASTER.md` (`278+ KB`) end-to-end.
- **Docs-Only Audit Wave Rule:** `0` edits to `src/**`, `supabase/**`, `android/**`, `package.json`, `package-lock.json`, `android/app/build.gradle`. Skip `docs/versions/*`, `APP_JOURNEY_LOG.md`, and browser sweeps. Watch `gh pr checks <PR_NUM> --watch` before squash-merge (`--delete-branch`), verify `deploy.yml` on `main`, and clean local branch.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`). Never overlap Vitest and `vite build`.
- **Hard Invariants:** `<HashRouter>` & OAuth hash safety (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, zero `alert`/`confirm`/`prompt` (`DEC-0098`), native `indexedDB` `MindFlowDB` v15 (`DEC-0053`, `DEC-0018`), Zero-Leak privacy (no secrets, personal emails, or OS paths in committed docs).

---

## 3. Execution Brief — `W2` (`Step 4` — Read-Only, Docs-Only, Lean Single-Chat)

**Target:** **Audit Wave 2 — Auth, Identity, Onboarding, Profile, Settings, Notifications & India DPDP / Legal Compliance**
- **Exact Scope (targeted reads + grep scans):**
  1. **Auth & Identity (`src/features/auth/*`):** `AuthPage` linear steps, `@username` + synthetic `@noemail.mindflow.internal` guard (`DEC-0044`), Google OIDC bridge (`DEC-0050`), Email+OTP timeout resilience (`DEC-0037`/`DEC-0038`), `AuthContext` (`1,060`L — session lifecycle, `resetUserScopedStores`, `clearUserLocalStorage`, realtime channel `L366`), `ProfilePage`, `SettingsPage`, `SubscriptionPage`, `SupportPage`, `VerifyIdentityModal`.
  2. **Onboarding, Settings, Notifications & Legal:** `src/features/onboarding/*`, `src/features/settings/*` (`AppPreferencesPage`, `MyReportsPage`, `DeleteAccountPage`), `src/features/notifications/*`, `src/features/about/*`, `src/pages/` (`TermsOfUse.tsx`, `PrivacyPolicy.tsx`, `PublicDeletionRequest.tsx`, `NotificationsPage.tsx`).
  3. **Backend / Edge (Read-Only):** `supabase/functions/register-username-account`, `supabase/functions/push-notifications`; targeted read-only DB check ONLY for `profiles`, `public_profiles`, `user_roles`, `user_active_sessions`, `notifications`, `resolve_login_identifier`, `check_username_available`, `sync_user_profile`, `export_user_data`, and account deletion workflows (reuse advisor counts from `00_FINDINGS_INDEX.md` Sec 2).
- **Cross-Wave Handoffs to Verify:**
  - `AUD-W1D-010`: `src/utils/avatar.ts:16,62` raw `user.email`/`full_name` sent to `api.dicebear.com` (DPDP).
  - `AUD-W1C-002`: Shared-device sign-out wipe (`clearUserLocalStorage` + `MindFlowDB.sync_metadata`) gaps.
  - `AUD-W1D-001` & `AUD-W1A-004`: Auth redirect/deep-link token handling & Android `SharedPreferences`.
  - `AUD-W1A-002` & `AUD-W1D-007`: `MINDFLOW_CLEAR_USER_CACHES` (`AuthContext.tsx:525`) & push prefs.
- **Deliverables:**
  1. Create `docs/audit/gen3/wave-02-auth-identity-dpdp-legal.md` (checklist, 10-lens scorecard, 7-field `AUD-W2-NNN` cards, DPDP/Play Data Safety matrix).
  2. Append `AUD-W2-*` rows & mark `W2` `[x] DONE` / `W3` `[ ] NEXT` in `docs/audit/gen3/00_FINDINGS_INDEX.md`.
  3. Mark `4` `[x] DONE` & promote `W3` (`Step 5`) to High-Def in `docs/blueprint/v3.0_blueprint.md`.
  4. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) for `W3`.
  5. Zero-Leak scan -> docs-only PR (`docs(audit): complete Gen 3 Wave W2 - auth, identity, notifs & DPDP/legal`) -> `gh pr checks` -> squash-merge (`--delete-branch`) -> verify `deploy.yml` on `main` -> clean local branch.
- **Next After `W2`:** `W3` (`Step 5` — Prepared Mock Discovery, Paid Courses, Bundles, UPI Checkout & Catalog Cache).

---

## 4. Mandatory Closeout Checklist (`W2`)

- [ ] Confirm `0` `src/` / `android/` / DB edits and NO `package.json` / `build.gradle` bumps.
- [ ] Write `docs/audit/gen3/wave-02-auth-identity-dpdp-legal.md` with checklist, 10-lens scorecard, 7-field `AUD-W2-NNN` cards, and DPDP/Data Safety matrix.
- [ ] Update `docs/audit/gen3/00_FINDINGS_INDEX.md` (append `AUD-W2-*`, mark `W2` DONE, `W3` NEXT).
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `4` `[x] DONE`, promote `W3` to High-Def).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) pointing to `W3`.
- [ ] Zero-Leak scan -> PR -> CI green -> squash-merge -> `deploy.yml` green -> cleanup local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat (`W2`)

```text
Run MindFlow Gen 3 Audit Wave W2 (Step 4 — Read-Only, Docs-Only, Lean Single-Chat: Auth, Identity, Onboarding, Profile, Settings, Notifications & India DPDP / Legal Compliance). Use LOW/MEDIUM reasoning and ZERO parallel subagents. Follow lean cold start: CURRENT_HANDOVER.md -> docs/DECISIONS_INDEX.md (NEVER read full 278+ KB DECISIONS_MASTER.md) -> docs/audit/gen3/00_FINDINGS_INDEX.md Sections 2-4 (reuse pre-captured metrics; only run targeted read-only SQL checks for auth/profile/deletion RLS & grants not yet captured) -> Step 4 of v3.0_blueprint.md. Make 0 code/DB edits and skip version bumps. Use targeted grep + line-range reads across src/features/auth/*, src/features/onboarding/*, src/features/settings/*, src/features/notifications/*, src/features/about/*, src/pages/* legal/deletion pages, and supabase/functions/{register-username-account,push-notifications}, verify cross-wave handoffs (avatar.ts DiceBear email seed DPDP, AuthContext sign-out wipes & realtime channel, MINDFLOW_CLEAR_USER_CACHES, deep-link/token hygiene), write docs/audit/gen3/wave-02-auth-identity-dpdp-legal.md (checklist, 10-lens scorecard, 7-field AUD-W2-NNN cards, DPDP/Play Data Safety matrix), update 00_FINDINGS_INDEX.md, mark 4 DONE & promote W3 in v3.0_blueprint.md, overwrite CURRENT_HANDOVER.md (<10 KB) for W3, run Zero-Leak scan, open docs-only PR, watch CI checks, squash-merge, verify deploy.yml on main, and clean local branch.
```
