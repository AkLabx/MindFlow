# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at close of every version/sub-wave per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Code Version:** `v1.0.393.24` (`package.json` / `package-lock.json`: `1.0.393.24`, `cloudflare-live-proxy`: `1.0.393.23` deployed live `edge: SIN`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"`).
- **Latest Audit Wave (`W1B` — Docs-Only, `0` code/DB edits):** Completed **`docs/audit/gen3/wave-01b-shell-routing-intro.md`** (`0` `P0`, `4` `P1`, `5` `P2`, `2` `P3`). Promoted `SEED-W1-003` -> `AUD-W1B-001` (eager entry imports bloating `774.93 KiB` raw / `217.6 KiB` gz) and `SEED-W1-004` -> `AUD-W1B-002` (`PresenceProvider` permanent `global_presence` + `beforeunload` async `getSession()` race + missing `removeChannel`). Verified `AUD-W1A-002` -> `AUD-W1B-003` (`0` `vite:preloadError`/`ChunkLoadError` handlers + missing session EB/Suspense + stale `state.quizId` bug) and `AUD-W1A-006` -> `AUD-W1B-004` (`//evil.com` slips past `MINDFLOW_NAVIGATE`, raw `handlePushNavigate`, `SidePanel` `HOME_LINK` breaks APK/offline). Prior: `W1A` (`0` `P0`, `2` `P1`, `6` `P2`, `3` `P3`).
- **Latest Code Releases:** **`v1.0.393.24` (`DEC-0120`)** — `em`-relative quiz/solution zoom, SSOT `optionRationalePolicy.ts`, 15-subject multi-turn inline AI doubt chat. Prior: `v1.0.393.23` (`DEC-0119`, Live AI resilience & voice-end).
- **Pre-Captured Live Facts (do NOT re-query):** `dist/` (`v1.0.393.9` baseline) = `259` JS chunks, `0` ESM cycles, `0` broken SW edges, `251` SW precache entries (`254` on `v1.0.393.24`). Live Supabase (`sjcfagpjstbfxuiwhlps`): `178.53 MB` / `500 MB` DB, `25` users, `app_ui_config` `v11` (`intro: "ripple"`), `app_runtime_config` `v2`, `14` cron jobs, `95–96` `authenticated_security_definer_function_executable` WARNs (`0` ERRORs).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Token-Safe Audit Rules (MANDATORY)

- **Recommended Model / Effort for Docs Audits:** **Flash** or **Low/Medium** reasoning effort (never XHigh on routine file audits).
- **Zero Parallel High-Cost Subagents:** Run `W1C` directly in **one lean chat** (NO `research`/`self` fan-out!).
- **Targeted Reads Only:** Read `CURRENT_HANDOVER.md` + `docs/DECISIONS_INDEX.md` + `docs/audit/gen3/00_FINDINGS_INDEX.md` (Sections 2–4 only) + Step `3C` of `v3.0_blueprint.md`. Use `Select-String` / grep + `40–150`-line slices instead of full-file dumps. NEVER read `docs/DECISIONS_MASTER.md` (`278+ KB`) end-to-end.
- **Docs-Only Audit Wave Rule:** `0` edits to `src/**`, `supabase/**`, `android/**`, `package.json`, `package-lock.json`, `android/app/build.gradle`. Skip `docs/versions/*`, `APP_JOURNEY_LOG.md`, and browser sweeps. Watch `gh pr checks <PR_NUM> --watch` before squash-merge (`--delete-branch`), verify `deploy.yml` on `main`, and clean local branch.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`). Never overlap Vitest and `vite build`.
- **Hard Invariants:** `<HashRouter>` & OAuth hash safety (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, zero `alert`/`confirm`/`prompt` (`DEC-0098`), native `indexedDB` `MindFlowDB` v15 (`DEC-0053`, never rename stores `DEC-0018`), Zero-Leak privacy (no secrets, personal emails, or OS paths in committed docs).

---

## 3. Execution Brief — `W1C` (`Step 3C` — Read-Only, Docs-Only, Lean Single-Chat PR)

**Target:** **Audit Wave 1C — Offline `MindFlowDB` v15, `syncService`, Supabase, Navigation & Config/Types**
- **Exact Scope (targeted reads + grep scans):**
  1. Offline Storage & Sync: `src/lib/db.ts`, `src/lib/db/*` (all `15` `MindFlowDB` stores, v15 schema upgrade safety, shared-device sign-out wipe), `src/lib/syncService.ts`, `src/lib/queryClient.ts`.
  2. Network, Runtime & Platform Libs: `src/lib/supabase.ts`, `src/lib/fetchWithTimeout.ts`, `src/lib/runtimeConfig.ts`, `src/lib/haptics.ts`, `src/lib/nativeScreenSecurity.ts`, `src/lib/touchScrollGuard.ts`.
  3. Core Lib Subdirs: `src/lib/navigation/*`, `src/lib/performance/*`, `src/lib/recovery/*`, `src/lib/security/*`, `src/lib/state/*`, `src/lib/telemetry/*`, `src/lib/tools/*` (clutter check on `invisibleInk`/`numberArt`/`stego`).
  4. Config, Constants & Types: `src/config/*` (duplicate check e.g. `config/app.ts` vs `constants/config.ts`, `routes.ts`, `environment.ts`, `dbTables.ts`, `remoteConfigSchema.ts`), `src/constants/*`, `src/types/*`.
- **Focus Checks (10 Lenses `L1`–`L10`):**
  - Verify & promote **`SEED-W1-002`** (`src/lib/syncService.ts:322–352` unclosed JSDoc comment accidentally swallowing `deleteQuizHistory` body).
  - Verify & promote **`SEED-W1-009`** (Tier 1–3 DB grant hygiene + `app_ui_config` `v11` legacy mirror drift — reuse `00_FINDINGS_INDEX.md` Section 2 facts, do NOT re-dump advisors).
  - Check shared-device sign-out wipe across ALL `15` `MindFlowDB` stores, unbounded `syncOnLogin` `.select('*')`, poison-pill retry loops in `processEventQueue`, and duplicate config files.
  - Cross-wave handoffs: `AUD-W1A-002` (offline/SW sign-out coordination), `AUD-W1B-004` (canonical home for `sanitizeInternalRoute` in `src/lib/navigation/*`), `AUD-W1B-006` (whether `useAppConfigStore` persists `config.intro` before `IntroEngine` Frame-0 read).
- **Deliverables:**
  1. Create `docs/audit/gen3/wave-01c-storage-sync-nav-config.md` (file checklist noting *full-read* vs *targeted*, 10-lens scorecard, 7-field `AUD-W1C-NNN` cards).
  2. Append `AUD-W1C-*` rows & mark `SEED-W1-002`, `SEED-W1-009` promoted in `docs/audit/gen3/00_FINDINGS_INDEX.md`.
  3. Mark `3C` `[x] DONE` and promote `W1D` (`3D`) to High-Def in `docs/blueprint/v3.0_blueprint.md`.
  4. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) with `W1D`'s starter prompt.
  5. Zero-Leak scan -> docs-only PR (`docs(audit): complete Gen 3 Wave W1C - storage, sync, nav & config`) -> `gh pr checks` -> squash-merge (`--delete-branch`) -> verify `deploy.yml` on `main` -> clean local branch.
- **Next After `W1C`:** `W1D` (Stores/Hooks/Components/Utils/Services/Archive — completing `W1`!) -> `W2` (Auth/Identity/DPDP/Legal).

---

## 4. Mandatory Closeout Checklist (`W1C`)

- [ ] Confirm `0` `src/` / `android/` / DB edits and NO `package.json` / `build.gradle` bumps.
- [ ] Write `docs/audit/gen3/wave-01c-storage-sync-nav-config.md` with checklist, 10-lens scorecard, and 7-field `AUD-W1C-NNN` cards.
- [ ] Update `docs/audit/gen3/00_FINDINGS_INDEX.md` (append `AUD-W1C-*` rows, mark `W1C` DONE, promote `SEED-W1-002` & `SEED-W1-009`).
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `3C` `[x] DONE`, promote `W1D`).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) pointing to `W1D`.
- [ ] Zero-Leak scan -> PR -> CI green -> squash-merge -> `deploy.yml` green -> cleanup local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat (`W1C`)

```text
Run MindFlow Gen 3 Audit Sub-Wave W1C (Step 3C — Read-Only, Docs-Only, Lean Single-Chat: Offline MindFlowDB v15, syncService, Supabase, Navigation & Config/Types). Use LOW/MEDIUM reasoning and ZERO parallel subagents. Follow lean cold start: CURRENT_HANDOVER.md -> docs/DECISIONS_INDEX.md (NEVER read full 278+ KB DECISIONS_MASTER.md) -> docs/audit/gen3/00_FINDINGS_INDEX.md Sections 2-4 (reuse pre-captured metrics, do not re-query DB or dist/) -> Step 3C of v3.0_blueprint.md. Make 0 code/DB edits and skip version bumps. Use targeted grep + line-range reads across W1C scope, verify SEED-W1-002, SEED-W1-009, sign-out wipe across all 15 MindFlowDB stores, syncOnLogin/processEventQueue, duplicate configs, and W1B handoffs (sanitizeInternalRoute placement, IntroEngine config persistence), write docs/audit/gen3/wave-01c-storage-sync-nav-config.md (checklist, 10-lens scorecard, 7-field AUD-W1C-NNN cards), update 00_FINDINGS_INDEX.md, mark 3C DONE & promote W1D in v3.0_blueprint.md, overwrite CURRENT_HANDOVER.md (<10 KB) for W1D, run Zero-Leak scan, open docs-only PR, watch CI checks, squash-merge, verify deploy.yml on main, and clean local branch.
```
