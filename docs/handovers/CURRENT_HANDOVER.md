# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at close of every version/sub-wave per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Code Version:** `v1.0.393.23` (`package.json` / `package-lock.json`: `1.0.393.23`, `cloudflare-live-proxy`: `1.0.393.23` deployed live `edge: SIN`, Version ID `24cd1686-8d90-4889-9221-7623d167e6c7`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"`).
- **Latest Code Releases:** **`v1.0.393.23` (`DEC-0119`)** — Fixed Live AI/Viva dead auto-retry bug (`'reconnecting'` preserves `AudioContext`/mic + 28s `pong` watchdog), enabled Gemini `contextWindowCompression` (`slidingWindow`) + proactive 18-min/`goAway` turn-boundary rollover with `sessionResumption`, added silent Q# re-anchor + 3-way Viva offline recovery (`Resume from Q#` / `View Scorecard` / `Restart from Q1`), added bilingual English/Hinglish/Hindi `end_live_call` + transcript voice-end across `LiveQuizRoom`, `AITalkPage`, `QuestionLiveDoubtDialog` & both proxies (`close_intent` telemetry, `DEC-0088`/`DEC-0069`/`DEC-0106` preserved). Verification: `node --check` both proxies, `npx.cmd tsc --noEmit` (`0` errors), `30/30` targeted Live AI Vitest tests, `npx.cmd vite build` (`0` ESM cycles, `253` precached entries), real browser QA (`390×844`, `0` errors, `0` overflow), live Worker `/health` `ok`. Prior: `v1.0.393.10`–`v1.0.393.22` (`DEC-0116`–`DEC-0118`, quiz-v4 typography/inline formatting).
- **Latest Governance Update:** **Token-Safety & `W1A`–`W1D` Split PR (#1235)** — Created `docs/DECISIONS_INDEX.md` (`~15 KB`, **-94.6%** vs `278+ KB` `DECISIONS_MASTER.md`, covering all `118` `DEC-0001..DEC-0118` rows), updated `GEMINI.md` / `version-ritual` / `v3.0_blueprint.md` with mandatory targeted-read & zero-parallel-subagent rules, split `W1` into 4 compact chats (`W1A`–`W1D`), and seeded `docs/audit/gen3/00_FINDINGS_INDEX.md` with pre-captured `dist/` + Supabase metrics & 9 verified leads (`SEED-GOV-001`, `SEED-W1-002..009`).
- **Pre-Captured Live Facts (do NOT re-query):** `dist/` (`v1.0.393.9` baseline) = `259` JS chunks, `0` ESM cycles, `0` broken SW edges, `251` SW precache entries (`5,584.63 KiB`, `252` on `v1.0.393.13`), initial static JS `1,551.77 KiB` raw / `~445.5 KiB` gz (`index-DUUJUs0d.js`: `774.93 KiB` raw). Live Supabase (`sjcfagpjstbfxuiwhlps`): `178.53 MB` / `500 MB` DB, `25` users, `app_ui_config` `v11` (`intro: "ripple"`), `app_runtime_config` `v2`, `14` cron jobs, `96` `authenticated_security_definer_function_executable` WARNs (`0` ERRORs).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Token-Safe Audit Rules (MANDATORY)

- **Recommended Model / Effort for Docs Audits:** **Flash** or **Low/Medium** reasoning effort (never XHigh on routine file audits).
- **Zero Parallel High-Cost Subagents:** Run `W1A` directly in **one lean chat** (NO `research`/`self` fan-out!).
- **Targeted Reads Only:** Read `CURRENT_HANDOVER.md` + `docs/DECISIONS_INDEX.md` + `docs/audit/gen3/00_FINDINGS_INDEX.md` (Section 2–3 only) + Step `3A` of `v3.0_blueprint.md`. Use `Select-String` / grep + `40–150`-line slices instead of full-file dumps. NEVER read `docs/DECISIONS_MASTER.md` (`278+ KB`) end-to-end.
- **Docs-Only Audit Wave Rule:** `0` edits to `src/**`, `supabase/**`, `android/**`, `package.json`, `package-lock.json`, `android/app/build.gradle`. Skip `docs/versions/*`, `APP_JOURNEY_LOG.md`, and browser sweeps. Watch `gh pr checks <PR_NUM> --watch` before squash-merge (`--delete-branch`), verify `deploy.yml` on `main`, and clean local branch.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`). Never overlap Vitest and `vite build`.
- **Hard Invariants:** `<HashRouter>` & OAuth hash safety (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, zero `alert`/`confirm`/`prompt` (`DEC-0098`), `0` ESM cycles, Zero-Leak privacy (no secrets, personal emails, or OS paths in committed docs).

---

## 3. Execution Brief — `W1A` (`Step 3A` — Read-Only, Docs-Only, Lean Single-Chat PR)

**Target:** **Audit Wave 1A — Build, CSP, Workbox PWA, CI/CD & Android Native Core**
- **Exact Scope (targeted reads + grep scans):**
  1. Root/PWA/CI: `index.html`, `vite.config.ts`, `vite.vendorChunks.ts`, `vitest.config.ts`, `capacitor.config.ts`, `package.json` (unused/heavy deps), `public/sw-custom.js`, `public/404.html`, `public/robots.txt`, `public/sitemap.xml`, `public/images/Temp`, `.github/workflows/deploy.yml`, `.github/workflows/android-build.yml`.
  2. Android Native: `android/build.gradle`, `android/variables.gradle`, `android/app/build.gradle`, `android/app/proguard-rules.pro`, `android/app/src/main/AndroidManifest.xml`, `MainActivity.java`, `MindFlowGoogleAuthPlugin.java`, `MindFlowSecurityPlugin.java`, `SharedInboxPlugin.java`, `res/xml/file_paths.xml`, `res/values/strings.xml`, `res/values/styles.xml`.
- **Focus Checks (10 Lenses `L1`–`L10`):**
  - Verify & promote `SEED-W1-005` (`index.html` CSP), `SEED-W1-006` (CI workflows), `SEED-W1-007` (`MindFlowGoogleAuthPlugin` `idToken` in `SharedPreferences` + deprecated API), `SEED-W1-008` (`SharedInboxPlugin` API 33+ deprecated `getParcelableExtra` + cache dir cleanup).
  - Check SW `skipWaiting`/prompt update race vs lazy chunk 404s on GH Pages (`L10`), push notification URL validation (`L4`), `sw-custom.js` logout purge (`L3`/`L4`), Play Store `targetSdk 36` & permissions (`CAMERA`, `RECORD_AUDIO`, `POST_NOTIFICATIONS`, `allowBackup`), signing config hygiene, and `public/images/Temp` cleanup (`L8`).
  - Do **NOT** re-run `dist/` size scripts or Supabase advisor dumps — reuse `00_FINDINGS_INDEX.md` Section 2.
- **Deliverables:**
  1. Create `docs/audit/gen3/wave-01a-build-pwa-android.md` (file checklist noting *full-read* vs *targeted*, 10-lens scorecard, 7-field `AUD-W1A-NNN` cards).
  2. Append `AUD-W1A-*` rows & mark `SEED-W1-005..008` promoted in `docs/audit/gen3/00_FINDINGS_INDEX.md`.
  3. Mark `3A` `[x] DONE` with PR `#` and promote `W1B` (`3B`) to High-Def in `docs/blueprint/v3.0_blueprint.md`.
  4. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) with `W1B`'s starter prompt.
  5. Zero-Leak scan → docs-only PR (`docs(audit): complete Gen 3 Wave W1A - build, PWA, CI & Android`) → `gh pr checks` → squash-merge (`--delete-branch`) → verify `deploy.yml` on `main` → clean local branch.
- **Next After `W1A`:** `W1B` (Shell/Routing/Providers/Intro) → `W1C` (`MindFlowDB`/Sync/Nav/Config) → `W1D` (Stores/Hooks/Components/Utils/Archive).

---

## 4. Mandatory Closeout Checklist (`W1A`)

- [ ] Confirm `0` `src/` / `android/` / DB edits and NO `package.json` / `build.gradle` bumps.
- [ ] Write `docs/audit/gen3/wave-01a-build-pwa-android.md` with checklist, 10-lens scorecard, and 7-field `AUD-W1A-NNN` cards.
- [ ] Update `docs/audit/gen3/00_FINDINGS_INDEX.md` (append `AUD-W1A-*` rows, mark `W1A` DONE).
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `3A` `[x] DONE` w/ PR `#`, promote `W1B`).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) pointing to `W1B`.
- [ ] Zero-Leak scan → PR → CI green → squash-merge → `deploy.yml` green → cleanup local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat (`W1A`)

```text
Run MindFlow Gen 3 Audit Sub-Wave W1A (Step 3A — Read-Only, Docs-Only, Lean Single-Chat: Build, CSP, Workbox PWA, CI/CD & Android Native Core). Use LOW/MEDIUM reasoning and ZERO parallel subagents. Follow lean cold start: CURRENT_HANDOVER.md -> docs/DECISIONS_INDEX.md (NEVER read full 278+ KB DECISIONS_MASTER.md) -> docs/audit/gen3/00_FINDINGS_INDEX.md Sections 2-3 (reuse pre-captured metrics, do not re-query DB or dist/) -> Step 3A of v3.0_blueprint.md. Make 0 code/DB edits and skip version bumps. Use targeted grep + line-range reads across W1A scope, verify SEED-W1-005..008, write docs/audit/gen3/wave-01a-build-pwa-android.md (checklist, 10-lens scorecard, 7-field AUD-W1A-NNN cards), update 00_FINDINGS_INDEX.md, mark 3A DONE & promote W1B in v3.0_blueprint.md, overwrite CURRENT_HANDOVER.md (<10 KB) for W1B, run Zero-Leak scan, open docs-only PR, watch CI checks, squash-merge, verify deploy.yml on main, and clean local branch.
```
