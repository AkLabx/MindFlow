# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version/wave chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.393.10` (`package.json` / `package-lock.json`: `1.0.393.10`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"` — unchanged).
- **Latest Code Release:** `v1.0.393.10` — **Side-Track Feature: Zero-Cost OpenRouter (`openrouter/free` / `:free`) Secondary Fallback** (`DEC-0116`): Pure Web-standard shared adapter (`openrouter.ts`, 0 `Deno.*` globals, server-side OpenAI→Gemini SSE adapter for zero APK breakage, PII redaction), wired behind Gemini primary across 6 text/JSON/chat Edge Functions (`ask-ai-tutor`, `chat-ai`, `enrich-questions`, `enrich-taxonomy`, `enrich-synonyms`, `extract-questions`; TTS/Live Talk/grounding/binary stay on Gemini), `/GEMINI|GOOGLE/i` key-leak guards + non-`ARRAY` `jsonMode` fix, additive migration (`20261229183000_v1_0_393_10_openrouter_free_fallback.sql` — UTC-midnight RPD recovery vs `[60, 120]`s RPM cooldown, 8-task `model_chain`), `DB_TABLES.AI`, and Admin `AiModelRuntimePanel` + `Model Chain` editor. *(Live `OPENROUTER_API_KEY` secret, migration apply & 6 Edge Fn deploys pending manual user activation per dossier; Audit Wave `W1` brief below untouched).*
- **Verification Baseline:** `0` `tsc` errors, `4/4` targeted Vitest suites (`55/55` passed: `openrouterProvider` `27/27`, `openrouterAdminUi` `6/6`, `useAIChat` `14/14`, `v10386_2` `8/8`), `vite build` (`0` errors, `0` ESM cycles, `251` SW precache entries), `7/7` `esbuild.transform` + Node 22 `stripTypeScriptTypes` OK, and clean zero-leak scan. *(Live auth `/admin/enrichment` visual QA deferred — remote sandbox has no interactive sign-in).*
- **Supabase & Edge Live (`sjcfagpjstbfxuiwhlps`):** `app_ui_config` `version: 9` (`intro.active: "particle"`, prod maintenance OFF), `app_runtime_config` `version: 2`, `DEC-0109` 3-tier schema + Realtime + `branding` `1 MB` MIME bucket, `chat-ai` `v36`, Cloudflare `mindflow-live-proxy` `1.0.392.2`, `0` Security Advisor ERRORs. *(Reminder: rotate disabled `enrich-ques-api_v1` secret key in Supabase Dashboard when ready).*
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout:** Local mode on repository root (`port 3000`: `npm.cmd run dev`). Never create persistent `worker-*` worktrees.
- **Pure Docs-Only Audit Wave Rule (`W1`–`W10`):** When `0` `src/` / runtime files change, **do NOT bump `package.json`, `package-lock.json`, or `android/app/build.gradle`**, skip `docs/versions/*` & `APP_JOURNEY_LOG.md` release bumps, and skip post-edit browser visual regression sweeps.
- **Windows Shell & Sequential Verification:** PowerShell 5.1 (`;` instead of `&&`). **NEVER overlap Vitest and `vite build`**:
  - For future code changes: `npx.cmd tsc --noEmit` → targeted/`--changed main` Vitest (`--pool=forks --maxWorkers=2`) → `npx.cmd vite build` (`0` ESM cycles) → Browser QA (`390x844` + `1280x800` Light/Dark).
  - For docs-only PRs: watch `gh pr checks <PR_NUM> --watch` before squash-merge; watch `deploy.yml` on `main` to `success`.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, `0px` overflow, zero `window.alert`/`confirm`/`prompt` (`DEC-0098`), `0` ESM cycles, `DEC-0105`–`DEC-0113`, and Zero-Leak privacy.

---

## 3. Execution Brief

### 3A. Immediate Next Milestone (`Gen 3 Step 3 / Audit Wave W1` — Read-Only, Docs-Only PR)
**Target:** **Audit Wave 1 — App Shell, Boot, Offline `MindFlowDB`/Sync, Navigation, Build/PWA & Android Native Core** (`docs/blueprint/v3.0_blueprint.md`):
- **Execution Mode:** Strictly **READ-ONLY** on `src/**`, `supabase/**`, `cloudflare-live-proxy/**`, `live-proxy-server/**`, `android/**`, and live Supabase data (`0` code/DB edits; **skip `package.json`/`build.gradle` bumps**).
- **100% Inspection Scope:**
  1. **Entry, Build, CSP, Workbox & CI:** `index.html`, `vite.config.ts`, `vite.vendorChunks.ts`, `public/sw-custom.js`, `capacitor.config.ts`, `.github/workflows/deploy.yml`, `.github/workflows/android-build.yml`.
  2. **Android Native Project (`android/`):** `android/build.gradle`, `android/app/build.gradle`, `AndroidManifest.xml`, and custom Java plugins (`MindFlowGoogleAuthPlugin`, `MindFlowSecurityPlugin`, `SharedInboxPlugin`, `MainActivity.java`).
  3. **Bootstrap, Routing, Providers & Global Shell:** `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/routes/AppRoutes.tsx`, `src/providers/*`, `src/layouts/*` (`AppLayout`, `MainLayout.tsx`, `SidePanel.tsx`), and `src/features/intro/*` (`IntroEngine`, `IntroRegistry`, 10 intro modules).
  4. **15 Shared `src/` Dirs:** `src/lib/*` (`db.ts`, `db/*`, `syncService.ts`, `supabase.ts`, `fetchWithTimeout.ts`, `runtimeConfig.ts`, `haptics.ts`, `touchScrollGuard.ts`, `navigation/*`, `state/*`, `telemetry/*`, `performance/*`), `src/config/*`, `src/constants/*`, `src/types/*`, `src/stores/*`, `src/hooks/*`, `src/components/*`, `src/utils/*`, `src/services/*`, `src/assets/*`, and dead-code check on `src/archive/*`.
- **Mandatory 10-Lens Matrix (`L1`–`L10`):** Evaluate simplicity/aspirant value (`L1`), perf/offline/cleanup (`L2`), India DPDP/legal/Play policy/CSP (`L3`), frontend-backend security (`L4`), ₹0 free-tier sustainability & modularity (`L5`), exam fidelity (`L6`), WCAG 2.1 AA / low-end RAM (`L7`), dead code & recovery (`L8`), solo-founder zero-ops (`L9`), and Web/PWA/APK backward compatibility (`L10`).
- **Invariants to Cross-Check:** `DEC-0002`–`DEC-0009`, `DEC-0048`–`DEC-0050`, `DEC-0053`–`DEC-0055`, `DEC-0058`, `DEC-0089`, `DEC-0098`–`DEC-0099`, `DEC-0102`, `DEC-0104`, `DEC-0109`–`DEC-0113`.
- **Deliverables:**
  1. Create `docs/audit/gen3/wave-01-core-shell-pwa-android.md` (100% file checklist, 10-lens scorecard, 7-field `AUD-W1-NNN` cards, live bundle/SW precache & Realtime connection cost numbers).
  2. Initialize `docs/audit/gen3/00_FINDINGS_INDEX.md` with `W1` finding rows.
  3. Mark `W1` `[x] DONE` with PR `#` in `docs/blueprint/v3.0_blueprint.md` and promote `W2` to High-Def spec.
  4. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) with `W2`'s starter prompt.
  5. Open docs-only PR (`docs(audit): complete Gen 3 Wave W1 - core shell, offline sync, PWA & Android`), verify PR CI checks pass, squash-merge (`--delete-branch`), verify `deploy.yml` on `main`, and clean local branch.
- **Emergency `P0` Escape Hatch:** Do NOT silently patch runtime bugs mid-audit; document completely, alert the user, and offer a `v1.0.393.6` Urgent Hotfix Side-Track if an actively exploitable `P0` is discovered.

---

## 4. Mandatory Closeout Checklist (Docs-Only Audit Wave `W1`)

- [ ] Confirm `0` `src/` / DB / runtime file edits (skip `package.json` / `build.gradle` version bumps).
- [ ] Create `docs/audit/gen3/wave-01-core-shell-pwa-android.md` (100% coverage checklist, 10-lens scorecard, 7-field `AUD-W1-*` cards).
- [ ] Initialize `docs/audit/gen3/00_FINDINGS_INDEX.md` with `W1` rows.
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `W1` `[x] DONE` with PR `#`, promote `W2` to High-Def).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`) pointing to `W2`.
- [ ] Run Zero-Leak scan, commit scoped docs files, open PR, watch CI checks, squash-merge (`--delete-branch`), verify `deploy.yml` on `main`, and clean local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow Gen 3 Audit Wave W1 (Step 3 — Read-Only, Docs-Only Full-Platform Audit: App Shell, Boot, Offline MindFlowDB/Sync, Navigation, Build/PWA & Android Native Core) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> v3.0_blueprint.md). Make 0 runtime/src/DB edits and skip package.json/build.gradle version bumps. Inspect 100% of Section 3A scope (index.html, Vite/Workbox/CI configs, android/ Gradle/Manifest/Java plugins, src/App.tsx, routes, providers, MainLayout/SidePanel, features/intro, all 15 shared src/ dirs, and src/archive dead-code check) across all 10 lenses (L1-L10) and cross-check DEC-0002..DEC-0113. Produce docs/audit/gen3/wave-01-core-shell-pwa-android.md with 100% file checklist, 10-lens scorecard, and 7-field AUD-W1-NNN cards, initialize docs/audit/gen3/00_FINDINGS_INDEX.md, update v3.0_blueprint.md (marking W1 DONE and promoting W2 to High-Def), overwrite CURRENT_HANDOVER.md (<10 KB), run Zero-Leak scan, open docs-only PR, watch CI checks, squash-merge, verify deploy.yml on main, and clean local branch.
```
