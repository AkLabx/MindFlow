# MindFlow Live Session Handover Baton (`CURRENT_HANDOVER.md`)

> **1-Chat = 1-Version Rule (`AGENTS.md` / `.agents/skills/version-ritual/SKILL.md`):** This file is the **single live entry baton**. Keep it under `10 KB`. Historical archives live in `docs/versions/` and `docs/APP_JOURNEY_LOG.md` (**on-demand only**, never read at session start).

---

## 1. Current Verified Baseline
- **Last Shipped Version:** `v1.0.386` (**Gen 2 Step 6 — COMPLETE**, `06 December 2026, 04:17 PM IST`)
- **Latest Release Dossier:** [`docs/versions/v1.0.386.md`](../versions/v1.0.386.md)
- **Active Roadmap:** [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md) (**Step 7 / `v1.0.387` NEXT** — Gen 2 `v1.0.381` $\rightarrow$ `v1.0.390`)
- **Latest Verification Evidence:**
  - `npx.cmd tsc --noEmit` $\rightarrow$ **`0` errors**
  - `npm.cmd run test` (`vitest --run --pool=forks --maxWorkers=1`) $\rightarrow$ **`72/72` files, `496/496` tests passed** (`798.98s`), including [`src/features/mock-tests/__tests__/v10386_offlineEntitlementsSync.test.tsx`](../../src/features/mock-tests/__tests__/v10386_offlineEntitlementsSync.test.tsx)
  - `npx.cmd vite build` + SW closure audit $\rightarrow$ **`5,574` modules**, **`207` precache entries (`5129.98 KiB`)**, `brokenClosureCount: 0`, `vendorMarkdownLeaks: []`
  - `npx.cmd playwright test --workers=1` $\rightarrow$ **`3/3` passed** (`1.8m` — `e2e/mock-tests-smoke.spec.ts` `48.7s`, `e2e/paid-courses-cbt-ux.spec.ts` `v1.0.383` `36.4s` & `v1.0.386` `12.7s`)
  - Remote DB & `supabase_mcp.get_advisors` (`security` + `performance`) $\rightarrow$ **`20261126220000_v1_0_384_bundles_shifts_mind_id` confirmed live**, **`0` ERRORs** (`0` SQL changes in `v1.0.386`)
  - Live Chrome DevTools MCP (`http://localhost:3000/`) $\rightarrow$ Verified Desktop (`1280x800`) and Mobile Touch (`390x844` Light/Dark) with `0` console errors, `0px` horizontal overflow, and `0` sub-`44x44px` controls

---

## 2. Workstation & Multi-Slot Rules
| Slot | Directory | Branch Rule | Dev Server Port |
| :--- | :--- | :--- | :---: |
| **Slot 1 (Host)** | `d:\MindFlow-main` | `main` owner (`git checkout -b feat/vX.Y.Z-<slug>`) | **`3000`** (`npm.cmd run dev`) |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | Branch from `origin/main` (NEVER `main`) | **`3001`** (`npm.cmd run dev -- --port 3001`) |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | Branch from `origin/main` (NEVER `main`) | **`3002`** (`npm.cmd run dev -- --port 3002`) |

- **Windows Tooling:** Use `npm.cmd` / `npx.cmd` in PowerShell 5.1, use `;` instead of `&&`, leave `.gitignore`-d `powershell.bat` untouched, and never stage unrelated user working-tree files if present (`git add <explicit files>`, never `git add .`).
- **PR Auth Bridge:** Always run `& "C:\Program Files\GitHub CLI\gh.exe" auth setup-git` before `git push` / `gh pr create` / `gh pr merge --squash --delete-branch`.

---

## 3. Immediate Next Step Execution Brief: Step 7 (`v1.0.387`)
- **Goal:** **Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification**
- **Exact Scope:**
  1. **Admin Course/Pricing & Enrollment Diagnostics (`src/features/admin/test-series/`, `src/features/admin/financials/`):** Add bulk course/demo controls, Admin `MIND-*` Student-ID enrollment diagnostic lookup (`LOOKUP_STUDENT_FOR_ENROLLMENT`), revoke/extend diagnostics, and `invalidateAdminCmsCatalogCaches()` propagation.
  2. **Hardened RLS & Locked Question Verification (`PreparedMockExamPage.tsx`, `examQuestionsAndAttempts.ts`, Postgres RLS/RPCs):** Verify and stress-test database RLS/RPC policies (`user_course_entitlements`, `payments`, `questions`, `mock_test_attempts`) so expired or revoked entitlements cleanly reject unauthorized question fetches and attempt starts at both DB and UI layers.
  3. **Idempotent Payment Retry & Receipt Recovery (`CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, `entitlementsAndPayments.ts`):** Harden interrupted mobile UPI / Razorpay verification retry UX so flaky reconnects reconcile cleanly without double-charging or duplicating `My Purchase` receipt cards.
- **Hard Guardrails (`DEC-0001`–`DEC-0063`):**
  - Keep `<HashRouter>`, OAuth hash interception (`useAppBootstrap.ts`), and `NavigationManager` auth policies untouched.
  - Keep `MindFlowDB` v15 store names (`DEC-0018`) and `mock_active_attempt_*` pause-resume snapshots (`DEC-0026`/`DEC-0027`, `DEC-0063`) untouched across purges/revocations.
  - Never retain/prefetch paid test question payloads after `!access.unlocked` (`purgeLockedTestQuestionPayload`), never expose server secrets in client bundles, and always keep in-flight Map/singleton `.finally()` cleanup external (`DEC-0063`).
  - Preserve `is_admin()` RBAC (`DEC-0025`, `DEC-0028`), deterministic `.order('id', { ascending: false })` pagination (`DEC-0061`), `>=44x44px` `type="button"` `active:scale-95` controls, and `<NativeDialog>` / `<ConfirmDialog>` Top-Layer primitives.
- **Circuit Breakers to Check First:** `CB#1` (`>10` files), `CB#3` (if any Postgres RLS/RPC migration is needed), `CB#5` (if modifying Admin RBAC or payment/entitlement security boundaries).

---

## 4. Mandatory 7-Step Phase 4 Closeout Checklist (`v1.0.387`)
1. Write `docs/versions/v1.0.387.md` with exact observed outputs + completed Constitution Compliance Checklist.
2. Append `DEC-0064` (Table 1) and `OLD-049` (Table 2) to `docs/DECISIONS_MASTER.md` with relative markdown links.
3. Prepend `## [v1.0.387] - DD MMMM YYYY, HH:MM AM/PM IST` (live IST time) below the top `---` divider in `docs/APP_JOURNEY_LOG.md`.
4. Update `docs/blueprint/v2.0_blueprint.md` (mark Step 7 `[x] DONE` with PR `#`, promote Step 8 `v1.0.388` to High-Def, update Active Step to `Step 8`).
5. Overwrite this file (`docs/handovers/CURRENT_HANDOVER.md`, verify `< 10 KB`) with verified `v1.0.387` baseline + Step 8 brief + starter prompt.
6. Run zero-leak regex scan on staged `git diff --cached` (stage explicit files only; zero secrets/tokens/PII/OS paths).
7. Bump `v1.0.387`, pass `tsc` + full `npm.cmd run test` + `vite build`/SW audit + `playwright test --workers=1` + `supabase_mcp.get_advisors` + Chrome DevTools MCP (`1280x800` & `390x844`), open/squash-merge PR via `gh`, and sync Slot 1 `main`.

---

## 5. Copy-Paste Starter Prompt for Step 7 (`v1.0.387`)
```text
Read GEMINI.md cold-start files in exact order (CURRENT_HANDOVER.md, DECISIONS_MASTER.md, v2.0_blueprint.md Step 7). We are starting v1.0.387 (Gen 2 Step 7): Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification. Perform your System-2 Cognitive Pre-Flight, inspect the target Admin CMS/Financials, checkout/entitlement recovery, and Supabase RLS/RPC files + live security/performance advisors, verify all baseline invariants (DEC-0001 to DEC-0063), and ask upfront confirmation for any Circuit Breakers before editing code or applying SQL.
```
