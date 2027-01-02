# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at close of every version/sub-wave per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Code Version:** `v1.0.393.30` (`package.json` / `package-lock.json`: `1.0.393.30`, `cloudflare-live-proxy`: `1.0.393.23` deployed live `edge: SIN`, `android/app/build.gradle`: `versionCode 58`, `versionName "1.56"`).
- **Latest Audit Wave (`W2` — Docs-Only, `0` code/DB edits):** Completed **`docs/audit/gen3/wave-02-auth-identity-dpdp-legal.md`** (**`1` `P0`**, `4` `P1`, `6` `P2`, `3` `P3` — **`14` findings**).
  - **ACTIVE `P0` ESCALATION (`AUD-W2-001`):** `public.resolve_login_identifier(text)` (`SECURITY DEFINER`, `anon`-executable) returns **full unmasked real `email` (`resolved_email`)** + `has_password`/`has_google` for any public `@username`, enabling bulk unauthenticated PII harvesting (defeats `mask_email_address()` & DPDP Act 2023). **Not patched mid-audit** — recommended immediate **`v1.0.393.25` Urgent Hotfix Side-Track** (`login-with-username` Edge Fn + strip `resolved_email` from RPC) before/alongside `W3`.
  - Other `W2` catches: `AUD-W2-002` (`push-notifications` no auth + ignores `target_audience` + missing `pg_temp`), `AUD-W2-003` (stale/drifted legal, unnamed Grievance Officer, Sec 9/16 gaps, dead `reason`, truthy `"false"` consent), `AUD-W2-004` (`AuthContext` watcher leak, `forceEvict` push leak, wipe/`controller`-only SW purge), `AUD-W2-005` (`useNotificationPreferences` `PGRST116` null crash + silent errors), `AUD-W2-006` (6 tables over-granted + `restore_account` guard), `AUD-W2-007` (`avatars` bucket MIME/owner/orphan leak), `AUD-W2-008` (DiceBear email/name seeds), `AUD-W2-009` (mobile `DELETE` trap + dup/missing export + orphaned Storage), `AUD-W2-011` (dead `SubscriptionPage` `FLOW24X`).
  - **Gen 3 Cumulative (`W1A–W1D` + `W2`):** **`58` findings** (`1` `P0`, `17` `P1`, `27` `P2`, `13` `P3`).
- **Latest Code Releases:** **`v1.0.393.30` (`DEC-0123`)** — cleared legacy `question_hi`/`options_hi` to `NULL` on all `1,012` active `English` rows (backup verified, `updated_at` bumped for client delta sync), added validated `questions_english_no_hi_stem_check`, and wired guards across `enrich-questions` (`v24`), `UniversalContentImporter`, `QuestionInspectorDrawer`, `AdminEditQuestionModal`, `LiveQuizRoom`, and `pdfGenerator`. Prior: `v1.0.393.29` (`DEC-0122` Phase 7 legacy explanation compaction prep), `v1.0.393.28` (`DEC-0121` bilingual `timeline.when`, Hindi v4 chrome & `DEC-0093` forwarding).
- **Pre-Captured Baseline (do NOT re-query):** `dist/` (`v1.0.393.9`) = `259` JS chunks, `0` cycles, `251` SW entries. Supabase (`sjcfagpjstbfxuiwhlps`): `178.53/500 MB`, `25` users, `app_ui_config` `v11` (`"ripple"`), `app_runtime_config` `v2`, `14` cron jobs, `95` `auth`+`2` `anon` `SECDEF` WARNs, HIBP off (`0` ERRORs).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Token-Safe Audit Rules (MANDATORY)

- **Recommended Model / Effort for Docs Audits:** **Flash** or **Low/Medium** reasoning effort (never XHigh on routine file audits).
- **Zero Parallel High-Cost Subagents:** Run `W3` directly in **one lean chat** (NO `research`/`self` fan-out!).
- **Targeted Reads Only:** Read `CURRENT_HANDOVER.md` + `docs/DECISIONS_INDEX.md` + `docs/audit/gen3/00_FINDINGS_INDEX.md` (Sections 2–4 only) + Step `5` of `v3.0_blueprint.md`. Use `Select-String` / grep + `40–150`-line slices. NEVER read `docs/DECISIONS_MASTER.md` (`278+ KB`) end-to-end.
- **Docs-Only Audit Wave Rule:** `0` edits to `src/**`, `supabase/**`, `android/**`, `package.json`, `package-lock.json`, `android/app/build.gradle`. Skip `docs/versions/*`, `APP_JOURNEY_LOG.md`, and browser sweeps. Watch `gh pr checks <PR_NUM> --watch` before squash-merge (`--delete-branch`), verify `deploy.yml` on `main`, and clean local branch.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`). Never overlap Vitest and `vite build`.
- **Supabase MCP Server Name:** Use `supabase_mcp` (`execute_sql`) for targeted read-only DB checks (`supabase` server alias returns permission error).
- **Hard Invariants:** `<HashRouter>` & OAuth hash safety (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95`, zero `alert`/`confirm`/`prompt` (`DEC-0098`), native `indexedDB` `MindFlowDB` v15 (`DEC-0053`, `DEC-0018`), Zero-Leak privacy (no secrets, personal emails, or OS paths in committed docs).

---

## 3. Execution Brief — `W3` (`Step 5` — Read-Only, Docs-Only, Lean Single-Chat)

*(Optional Urgent Hotfix Side-Track First: **`v1.0.393.25` — Fix `AUD-W2-001` (`P0`)** moving `@username` password login to a `login-with-username` Edge Function & stripping `resolved_email` from `resolve_login_identifier`. If user selects `W3` directly, proceed below.)*

**Target:** **Audit Wave 3 — Prepared Mock Discovery, Paid Courses, Bundles, UPI Checkout, Entitlements & Catalog Cache**
- **Exact Scope (targeted reads + grep scans):**
  1. **Discovery, Catalog & Paid Course UI (`src/features/mock-tests/` Part A):** `ExamCategoriesPage`, `ExamPreparedMockTestsPage`, `TestSeriesPage`, `TestsListPage`, `TestDetailPage`, `PurchasedCoursesPage`, `CourseCheckoutDialog`, `PreparedMockTestsShortcutCard`, `ContinueLearningSection`, `SeriesViewSettingsSheet`, `ExpertMockDayRail`, `ExpertMockTrackRail`, `WeekendRevisionCard`.
  2. **API & Cache Layer:** `catalogAndBundles.ts`, `mockCacheAndSync.ts` (`2,561`L monolith — modularization plan!), `mockTestsApi.ts` barrel/DAG, entitlement SWR caches & sign-out clearance (`DEC-0063`, `DEC-0100`, `DEC-0109`/`0113`).
  3. **Backend / Live DB (Read-Only via `supabase_mcp`):** `mock_categories`, `mock_series`, `mock_series_bundle_items`, `mock_tests` (schedule/entitlement RLS + broad `TRUNCATE/REFERENCES/TRIGGER` grants per `SEED-W1-009`), `payments`, `user_course_entitlements`, `submit_course_payment_request`, UPI secret isolation (`DEC-0109`/`0113`), Consumer Protection / Play Store digital-goods compliance (`L3`), and solo-founder manual UPI UTR verification toil (`L9`).
- **Cross-Wave Handoffs to Verify:**
  - `AUD-W2-011`: Redirect/link from dead `SubscriptionPage` (`/profile/subscription`) to `PurchasedCoursesPage` (`/purchased`).
  - `AUD-W2-003` / `DEC-0044`: Verified real-email gate inside `CourseCheckoutDialog` + refund/SLA/pricing transparency (`L3`).
  - `AUD-W1C-002` / `AUD-W2-004`: Mock catalog/attempt `localStorage` & `MindFlowDB` cache clearance on sign-out.
  - `AUD-W1C-005` / `AUD-W1D-004`: Confirm zero live `upi_id` / Tier-1 `app_ui_config` payment config leakage (`DEC-0109`/`0113`).
- **Deliverables:**
  1. Create `docs/audit/gen3/wave-03-mock-catalog-paid-upi.md` (checklist, 10-lens scorecard, 7-field `AUD-W3-NNN` cards, UPI/Consumer Protection/Play Billing matrix).
  2. Append `AUD-W3-*` rows & mark `W3` `[x] DONE` / `W4` `[ ] NEXT` in `docs/audit/gen3/00_FINDINGS_INDEX.md`.
  3. Mark `5` `[x] DONE` & promote `W4` (`Step 6`) to High-Def in `docs/blueprint/v3.0_blueprint.md`.
  4. Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) for `W4`.
  5. Zero-Leak scan -> docs-only PR (`docs(audit): complete Gen 3 Wave W3 - mock catalog, paid courses & UPI`) -> `gh pr checks` -> squash-merge (`--delete-branch`) -> verify `deploy.yml` on `main` -> clean local branch.
- **Next After `W3`:** `W4` (`Step 6` — Live CBT Exam Runners, Server Scoring, Results & Solutions).

---

## 4. Mandatory Closeout Checklist (`W3`)

- [ ] Confirm `0` `src/` / `android/` / DB edits and NO `package.json` / `build.gradle` bumps.
- [ ] Write `docs/audit/gen3/wave-03-mock-catalog-paid-upi.md` with checklist, 10-lens scorecard, 7-field `AUD-W3-NNN` cards, and UPI/Play Billing matrix.
- [ ] Update `docs/audit/gen3/00_FINDINGS_INDEX.md` (append `AUD-W3-*`, mark `W3` DONE, `W4` NEXT).
- [ ] Update `docs/blueprint/v3.0_blueprint.md` (mark `5` `[x] DONE`, promote `W4` to High-Def).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`) pointing to `W4`.
- [ ] Zero-Leak scan -> PR -> CI green -> squash-merge -> `deploy.yml` green -> cleanup local branch.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat (`W3`)

```text
Run MindFlow Gen 3 Audit Wave W3 (Step 5 — Read-Only, Docs-Only, Lean Single-Chat: Prepared Mock Discovery, Paid Courses, Bundles, UPI Checkout, Entitlements & Catalog Cache). Use LOW/MEDIUM reasoning and ZERO parallel subagents. Follow lean cold start: CURRENT_HANDOVER.md -> docs/DECISIONS_INDEX.md (NEVER read full 278+ KB DECISIONS_MASTER.md) -> docs/audit/gen3/00_FINDINGS_INDEX.md Sections 2-4 (reuse pre-captured metrics; run only targeted read-only SQL checks via supabase_mcp for mock_categories, mock_series, mock_series_bundle_items, mock_tests, payments, user_course_entitlements, and submit_course_payment_request RLS/grants/RPCs) -> Step 5 of v3.0_blueprint.md. Make 0 code/DB edits and skip version bumps. Use targeted grep + line-range reads across src/features/mock-tests/ Part A (discovery, catalog, rails, TestDetailPage, PurchasedCoursesPage, CourseCheckoutDialog, catalogAndBundles.ts, mockCacheAndSync.ts 2,561L monolith plan), verify cross-wave handoffs (SubscriptionPage redirect, verified-email gate & refund/SLA disclosures, mock cache sign-out wipe, zero upi_id Tier-1 leak), write docs/audit/gen3/wave-03-mock-catalog-paid-upi.md (checklist, 10-lens scorecard, 7-field AUD-W3-NNN cards, UPI/Consumer Protection/Play Billing matrix), update 00_FINDINGS_INDEX.md, mark 5 DONE & promote W4 in v3.0_blueprint.md, overwrite CURRENT_HANDOVER.md (<10 KB) for W4, run Zero-Leak scan, open docs-only PR, watch CI checks, squash-merge, verify deploy.yml on main, and clean local branch.
```
