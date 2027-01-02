# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at close of every version/sub-wave per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Code Version:** `v1.0.393.24` (`package.json` / `package-lock.json`: `1.0.393.24`, `cloudflare-live-proxy`: `1.0.393.23` deployed live `edge: SIN`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"`).
- **Latest Audit Wave (`W1A` — Docs-Only, `0` code/DB edits):** Completed **`docs/audit/gen3/wave-01a-build-pwa-android.md`** (`0` `P0`, `2` `P1`, `6` `P2`, `3` `P3`). Promoted `SEED-W1-005..008` -> `AUD-W1A-001` (prod CSP), `AUD-W1A-003` (CI drift + missing `VITE_CLOUDINARY_*` in `android-build.yml` breaking APK uploads), `AUD-W1A-004` (`MindFlowGoogleAuthPlugin` plaintext `idToken` + deprecated `GoogleSignIn`), `AUD-W1A-005` (`SharedInboxPlugin` API 33+ extras + orphan file/MIME filters). Key extra `P1`: `AUD-W1A-002` (GH Pages lazy-chunk 404 race, `controller`-only logout cache purge, missing `purgeOnQuotaError`).
- **Latest Code Releases:** **`v1.0.393.24` (`DEC-0120`)** — `em`-relative quiz/solution zoom, SSOT `optionRationalePolicy.ts` selective reveal, 15-subject multi-turn inline AI doubt chat. Prior: `v1.0.393.23` (`DEC-0119`, Live AI resilience & voice-end).
- **Pre-Captured Live Facts (do NOT re-query):** `dist/` (`v1.0.393.9` baseline) = `259` JS chunks, `0` ESM cycles, `0` broken SW edges, `251` SW precache entries (`254` on `v1.0.393.24`). Live Supabase (`sjcfagpjstbfxuiwhlps`): `178.53 MB` / `500 MB` DB, `25` users, `app_ui_config` `v11` (`intro: "ripple"`), `app_runtime_config` `v2`, `14` cron jobs, `95–96` `authenticated_security_definer_function_executable` WARNs (`0` ERRORs).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Token-Safe Audit Rules (MANDATORY)

- **Recommended Model / Effort for Docs Audits:** **Flash** or **Low/Medium** reasoning effort (never XHigh on routine file audits).
- **Zero Parallel High-Cost Subagents:** Run `W1B` directly in **one lean chat** (NO `research`/`self` fan-out!).
- **Targeted Reads Only:** Read `CURRENT_HANDOVER.md` + `docs/DECISIONS_INDEX.md` + `docs/audit/gen3/00_FINDINGS_INDEX.md` (Sections 2–4 only) + Step `3B` of `v3.0_blueprint.md`. Use `Select-String` / grep + `40–150`-line slices instead of full-file dumps. NEVER read `docs/DECISIONS_MASTER.md` (`278+ KB`) end-to-end.
- **Docs-Only Audit Wave Rule:** `0` edits to `src/**`, `supabase/**`, `android/**`, `package.json`, `package-lock.json`, `android/app/build.gradle`. Skip `docs/versions/*`, `APP_JOURNEY_LOG.md`, and browser sweeps. Watch `gh pr checks <PR_NUM> --watch` before squash-merge (`--delete-branch`), verify `deploy.yml` on `main`, and clean local branch.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`). Never overlap Vitest and `vite build`.
- **Hard Invariants:** `<HashRouter>` & OAuth hash safety (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, zero `alert`/`confirm`/`prompt` (`DEC-0098`), `0` ESM cycles, Zero-Leak privacy (no secrets, personal emails, or OS paths in committed docs).

---

## 3. Execution Brief — `W1B` (`Step 3B` — Read-Only, Docs-Only, Lean Single-Chat PR)

**Target:** **Audit Wave 1B — Bootstrap Entry, Global CSS, Routing, Providers, Shell & Intro Engine**
- **Exact Scope (targeted reads + grep scans):**
  1. Entry & CSS: `src/index.tsx`, `src/App.tsx`, `src/index.css` (GPU/`backdrop-blur`/dark-mode/safe-area/animations), `src/routes/AppRoutes.tsx` (eager vs lazy imports, missing `<Suspense>`/`<ErrorBoundary>`, dead routes).
  2. Providers: `src/providers/*` (`AppProvider`, `ErrorBoundary`, `PresenceProvider`, `ThemeAndBrandingInjector`).
  3. Shell & Layouts: `src/layouts/*` (`AppLayout`, `MainLayout.tsx`, `SidePanel.tsx`).
  4. Intro Engine: `src/features/intro/*` (`IntroEngine`, `IntroRegistry`, 10 modules — targeted diff of older `Blue`/`Particle`/`MinimalFade` vs `introMotion.tsx` safeguards).
- **Focus Checks (10 Lenses `L1`–`L10`):**
  - Verify & promote **`SEED-W1-003`** (`index-DUUJUs0d.js` `774.93 KiB` raw / `217.6 KiB` gz — trace exact eager imports bloating entry chunk in `App.tsx`/`MainLayout.tsx`/`AppRoutes.tsx`).
  - Verify & promote **`SEED-W1-004`** (`PresenceProvider.tsx:15–70` permanent `global_presence` channel + `beforeunload` async `getSession().then()` race).
  - Cross-wave from `W1A`: check `vite:preloadError` / `ErrorBoundary` stale lazy-chunk 404 recovery (`AUD-W1A-002`) and `MainLayout.tsx:132–145` `MINDFLOW_NAVIGATE` relative-route validation (`AUD-W1A-006`).
  - Check `isHeaderHiddenRoute` drift, `SidePanel` touch targets/focus trap/HW back, `ThemeAndBrandingInjector` CSS injection safety, and `intro.active: "ripple"` vs older intro `rAF` / `prefers-reduced-motion` compliance.
  - Do **NOT** re-run `dist/` size scripts or Supabase advisor dumps — reuse `00_FINDINGS_INDEX.md` Section 2.
- **Deliverables:**
  1. Create `docs/audit/gen3/wave-01b-shell-routing-intro.md` (file checklist noting *full-read* vs *targeted*, 10-lens scorecard, 7-field `AUD-W1B-NNN` cards).
  2. Append `AUD-W1B-*` rows & mark `SEED-W1-003..004` promoted in `docs/audit/gen3/00_FINDINGS_INDEX.md`.
  3. Mark `3B` `[x] DONE` and promote `W1C` (`3C`) to High-Def in `docs/blueprint/v3.0_blueprint.md`.
  4. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) with `W1C`'s starter prompt.
  5. Zero-Leak scan -> docs-only PR (`docs(audit): complete Gen 3 Wave W1B - shell, routing, providers & intro`) -> `gh pr checks` -> squash-merge (`--delete-branch`) -> verify `deploy.yml` on `main` -> clean local branch.
- **Next After `W1B`:** `W1C` (`MindFlowDB`/Sync/Nav/Config) -> `W1D` (Stores/Hooks/Components/Utils/Archive).

---

## 4. Mandatory Closeout Checklist (`W1B`)

- [ ] Confirm `0` `src/` / `android/` / DB edits and NO `package.json` / `build.gradle` bumps.
- [ ] Write `docs/audit/gen3/wave-01b-shell-routing-intro.md` with checklist, 10-lens scorecard, and 7-field `AUD-W1B-NNN` cards.
- [ ] Update `docs/audit/gen3/00_FINDINGS_INDEX.md` (append `AUD-W1B-*` rows, mark `W1B` DONE, promote `SEED-W1-003..004`).
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `3B` `[x] DONE`, promote `W1C`).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) pointing to `W1C`.
- [ ] Zero-Leak scan -> PR -> CI green -> squash-merge -> `deploy.yml` green -> cleanup local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat (`W1B`)

```text
Run MindFlow Gen 3 Audit Sub-Wave W1B (Step 3B — Read-Only, Docs-Only, Lean Single-Chat: Bootstrap Entry, Global CSS, Routing, Providers, Shell & Intro Engine). Use LOW/MEDIUM reasoning and ZERO parallel subagents. Follow lean cold start: CURRENT_HANDOVER.md -> docs/DECISIONS_INDEX.md (NEVER read full 278+ KB DECISIONS_MASTER.md) -> docs/audit/gen3/00_FINDINGS_INDEX.md Sections 2-4 (reuse pre-captured metrics, do not re-query DB or dist/) -> Step 3B of v3.0_blueprint.md. Make 0 code/DB edits and skip version bumps. Use targeted grep + line-range reads across W1B scope, verify SEED-W1-003..004 and W1A handoffs (AUD-W1A-002 preload recovery, AUD-W1A-006 MINDFLOW_NAVIGATE validation), write docs/audit/gen3/wave-01b-shell-routing-intro.md (checklist, 10-lens scorecard, 7-field AUD-W1B-NNN cards), update 00_FINDINGS_INDEX.md, mark 3B DONE & promote W1C in v3.0_blueprint.md, overwrite CURRENT_HANDOVER.md (<10 KB) for W1C, run Zero-Leak scan, open docs-only PR, watch CI checks, squash-merge, verify deploy.yml on main, and clean local branch.
```
