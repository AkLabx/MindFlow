# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at close of every version/sub-wave per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Code Version:** `v1.0.393.24` (`package.json` / `package-lock.json`: `1.0.393.24`, `cloudflare-live-proxy`: `1.0.393.23` deployed live `edge: SIN`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"`).
- **Latest Audit Wave (`W1C` — Docs-Only, `0` code/DB edits):** Completed **`docs/audit/gen3/wave-01c-storage-sync-nav-config.md`** (`0` `P0`, `4` `P1`, `5` `P2`, `3` `P3`). Promoted `SEED-W1-002` -> `AUD-W1C-001` (unclosed JSDoc swallowing `deleteQuizHistory` in `syncService.ts:344-356`) and `SEED-W1-009` -> `AUD-W1C-005` (broad Tier 1–3 config DB grants + live code still reading/writing Tier 1 `app_ui_config.dashboard.liveTalk`). Confirmed 15-store `MindFlowDB` sign-out gap (`AUD-W1C-002`), `syncOnLogin` unbounded pulls / `processEventQueue` poison-pill retries (`AUD-W1C-003`), unhandled `RouteAccessType` members + `sanitizeInternalRoute` canonical home (`AUD-W1C-004`), `openDB()` leaks (`AUD-W1C-006`), `fetchWithTimeout`/`RecoveryManager` gaps (`AUD-W1C-007`), unbatched telemetry (`AUD-W1C-008`), `'MindflowDB'` case bug + dup configs (`AUD-W1C-009`), `lib/tools` clutter (`AUD-W1C-010`), and warm `IntroEngine` cache vs legacy cold `'blue'` default (`AUD-W1C-011`). Prior: `W1A` (`0` P0, `2` P1, `6` P2, `3` P3), `W1B` (`0` P0, `4` P1, `5` P2, `2` P3).
- **Latest Code Releases:** **`v1.0.393.24` (`DEC-0120`)** — `em`-relative quiz/solution zoom, SSOT `optionRationalePolicy.ts`, 15-subject multi-turn inline AI doubt chat. Prior: `v1.0.393.23` (`DEC-0119`, Live AI resilience & voice-end).
- **Pre-Captured Live Facts (do NOT re-query):** `dist/` (`v1.0.393.9` baseline) = `259` JS chunks, `0` ESM cycles, `0` broken SW edges, `251` SW precache entries (`254` on `v1.0.393.24`). Live Supabase (`sjcfagpjstbfxuiwhlps`): `178.53 MB` / `500 MB` DB, `25` users, `app_ui_config` `v11` (`intro: "ripple"`), `app_runtime_config` `v2`, `14` cron jobs, `95–96` `authenticated_security_definer_function_executable` WARNs (`0` ERRORs).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Token-Safe Audit Rules (MANDATORY)

- **Recommended Model / Effort for Docs Audits:** **Flash** or **Low/Medium** reasoning effort (never XHigh on routine file audits).
- **Zero Parallel High-Cost Subagents:** Run `W1D` directly in **one lean chat** (NO `research`/`self` fan-out!).
- **Targeted Reads Only:** Read `CURRENT_HANDOVER.md` + `docs/DECISIONS_INDEX.md` + `docs/audit/gen3/00_FINDINGS_INDEX.md` (Sections 2–4 only) + Step `3D` of `v3.0_blueprint.md`. Use `Select-String` / grep + `40–150`-line slices instead of full-file dumps. NEVER read `docs/DECISIONS_MASTER.md` (`278+ KB`) end-to-end.
- **Docs-Only Audit Wave Rule:** `0` edits to `src/**`, `supabase/**`, `android/**`, `package.json`, `package-lock.json`, `android/app/build.gradle`. Skip `docs/versions/*`, `APP_JOURNEY_LOG.md`, and browser sweeps. Watch `gh pr checks <PR_NUM> --watch` before squash-merge (`--delete-branch`), verify `deploy.yml` on `main`, and clean local branch.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`). Never overlap Vitest and `vite build`.
- **Hard Invariants:** `<HashRouter>` & OAuth hash safety (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, zero `alert`/`confirm`/`prompt` (`DEC-0098`), native `indexedDB` `MindFlowDB` v15 (`DEC-0053`, never rename stores `DEC-0018`), Zero-Leak privacy (no secrets, personal emails, or OS paths in committed docs).

---

## 3. Execution Brief — `W1D` (`Step 3D` — Read-Only, Docs-Only, Lean Single-Chat — Completes `W1`!)

**Target:** **Audit Wave 1D — Zustand Stores, Shared Hooks, Shared UI Components, Utils, Services & Archive Dead-Code**
- **Exact Scope (targeted reads + grep scans):**
  1. Zustand Stores (`src/stores/*` — all `8` files): `useAppConfigStore`, `useSyncStore` (if in `features/quiz/stores`, cross-ref), `useDebugStore`, `useSettingsStore`, `usePresenceStore`, `useNotificationStore`, `useRecoveryStore`, `useLayoutStore`.
  2. Shared Hooks (`src/hooks/*` — all `21` files): focus on `useAppBootstrap` (OAuth hash safety `DEC-0005`), `useFeatureFlag`, `usePushNotifications` (VAPID SSOT from `AUD-W1A-011`), `useNetworkStatus`, cleanup/leak hygiene.
  3. Shared UI Components (`src/components/*` — targeted scan of `49` files): `PWAUpdateManager`, `SystemOpsAndAnnouncementsGate`, `HydrationDebugger`, `NativeDialog`, `ConfirmDialog`, `SwipeableTabViewport`, `KeyboardAwareBottomBar`, `MarkdownRenderer` (`DEC-0083`), `BrandSpinner`, `ToastContainer`/`Popup`, `MindFlowAiIcon`.
  4. Utils, Shared Services, Assets & Archive: `src/utils/*`, `src/services/mediaUploadService.ts`, `src/assets/*`, and grep-verified dead-code inventory across `src/archive/*` + orphaned hooks/components/stores.
- **Cross-Wave Focus Checks (`L1`–`L10`):**
  - `AUD-W1C-005`: `useAppConfigStore` realtime teardown + legacy `onboarding` mirror.
  - `AUD-W1C-003`: `useSyncStore` queue persistence, cap, and retry metadata shape.
  - `AUD-W1B-011`: `HydrationDebugger` prod exposure & `useDebugStore` memory growth.
  - `AUD-W1A-002`: `PWAUpdateManager` prompt/evicted-chunk UX gap.
  - Dead-code/archive verification: grep every file in `src/archive/*` and orphan shared hooks/components/stores.
- **Deliverables:**
  1. Create `docs/audit/gen3/wave-01d-stores-hooks-components.md` (checklist noting *full-read* vs *targeted*, 10-lens scorecard, 7-field `AUD-W1D-NNN` cards, plus brief `W1A–W1D` rollup summary).
  2. Append `AUD-W1D-*` rows & mark `W1D` `[x] DONE` in `docs/audit/gen3/00_FINDINGS_INDEX.md`.
  3. Mark `3D` `[x] DONE` and promote `W2` (`Step 4`) to High-Def in `docs/blueprint/v3.0_blueprint.md`.
  4. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) with `W2`'s starter prompt.
  5. Zero-Leak scan -> docs-only PR (`docs(audit): complete Gen 3 Wave W1D - stores, hooks, components & archive`) -> `gh pr checks` -> squash-merge (`--delete-branch`) -> verify `deploy.yml` on `main` -> clean local branch.
- **Next After `W1D`:** `W2` (Auth, Identity, Onboarding, Profile, Settings, Notifs & India DPDP / Legal Compliance).

---

## 4. Mandatory Closeout Checklist (`W1D`)

- [ ] Confirm `0` `src/` / `android/` / DB edits and NO `package.json` / `build.gradle` bumps.
- [ ] Write `docs/audit/gen3/wave-01d-stores-hooks-components.md` with checklist, 10-lens scorecard, 7-field `AUD-W1D-NNN` cards, and `W1` rollup.
- [ ] Update `docs/audit/gen3/00_FINDINGS_INDEX.md` (append `AUD-W1D-*` rows, mark `W1D` DONE).
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `3D` `[x] DONE`, promote `W2` to High-Def).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) pointing to `W2`.
- [ ] Zero-Leak scan -> PR -> CI green -> squash-merge -> `deploy.yml` green -> cleanup local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat (`W1D`)

```text
Run MindFlow Gen 3 Audit Sub-Wave W1D (Step 3D — Read-Only, Docs-Only, Lean Single-Chat: Zustand Stores, Shared Hooks, Shared UI Components, Utils, Services & Archive Dead-Code — completing W1!). Use LOW/MEDIUM reasoning and ZERO parallel subagents. Follow lean cold start: CURRENT_HANDOVER.md -> docs/DECISIONS_INDEX.md (NEVER read full 278+ KB DECISIONS_MASTER.md) -> docs/audit/gen3/00_FINDINGS_INDEX.md Sections 2-4 (reuse pre-captured metrics, do not re-query DB or dist/) -> Step 3D of v3.0_blueprint.md. Make 0 code/DB edits and skip version bumps. Use targeted grep + line-range reads across src/stores/*, src/hooks/*, src/components/* (key shell/UI primitives), src/utils/*, src/services/mediaUploadService.ts, src/assets/*, and src/archive/* dead-code checks, verify cross-wave handoffs (useAppConfigStore realtime teardown & onboarding mirror, useSyncStore queue shape, HydrationDebugger/useDebugStore, PWAUpdateManager), write docs/audit/gen3/wave-01d-stores-hooks-components.md (checklist, 10-lens scorecard, 7-field AUD-W1D-NNN cards, W1 rollup), update 00_FINDINGS_INDEX.md, mark 3D DONE & promote W2 in v3.0_blueprint.md, overwrite CURRENT_HANDOVER.md (<10 KB) for W2, run Zero-Leak scan, open docs-only PR, watch CI checks, squash-merge, verify deploy.yml on main, and clean local branch.
```
