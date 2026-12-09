# MindFlow Live Handover (`CURRENT_HANDOVER.md`)

> **READ THIS FIRST (`GEMINI.md` Step 1).** This file is the live single-source baton for the next autonomous session (`DEC-0044`: strictly `< 10 KB`). Do NOT load archived dossiers in `docs/versions/` unless specifically investigating an incident.

---

## 1. Current Verified Baseline
- **Active Released Version:** **`v1.0.386.8.1`** (`package.json` = `"1.0.386.8.1"`, `package-lock.json` = `"1.0.386.8.1"`, branch `feat/v1.0.386.8.1-bpsctre-part-ordering`).
- **Timestamp:** `09 December 2026, 07:45 PM IST`
- **Active Roadmap Position:**
  - `Step 6H` (`v1.0.386.8`) = `[x] DONE` (`PR #1179`)
  - `Step 6I` (`v1.0.386.8.1` — **BPSC TRE Part-Wise Fixed-Order Exam Blueprints, Qualifying + Merit Scoring & `A–E` Support**: `paper_part`/`paper_question_no`/`paper_label` + `sections` JSONB + `scoring_mode` + `merit_total_marks`, `resolveActiveTestPaperSlice()` in-memory track slicing, `Part-I` `30%` / `9/30` Qualifying gate + `120`-mark Merit & `is_qualified DESC` leaderboard ranking, sticky `>=44px` Part tabs + `A–E` option badges + stripped Hindi/track prefixes, Admin `BPSC TRE` preset + `Paper Order` sort + `SelectedQuestionsPanel` Part Organizer & `#Position` jumper, Custom Quiz `Official Paper Order (Q.1 → Q.N)` toggle, & live `df6fa93d-392d-496e-a646-fd9a203a1ba2` `150`-Q repair) = **`[x] DONE`**
  - **NEXT Target (`Step 7` / `v1.0.387`):** Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification (`AdminTestSeriesDashboard` / `AdminFinancialsPage`, `user_course_entitlements` / `payments` / `questions` RLS stress tests, idempotent UPI / Razorpay verification retry UX) + check queued `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` & Edge Function deployments (`chat-ai` / `ask-ai-tutor`).
- **Verification Status on `v1.0.386.8.1`:**
  - Live SQL (`sjcfagpjstbfxuiwhlps`): `20261209150000_v1_0_386_8_1_bpsctre_sections_and_order.sql` live; `mock_tests` `df6fa93d-392d-496e-a646-fd9a203a1ba2` (`scoring_mode = 'qualifying_plus_merit'`, `merit_total_marks = 120`, `3` sections = `30 + 40 + 80`) & `150/150` `BPSC TRE 3.0 Class 11-12 (Jul 2024)` `questions` rows verified; Supabase Advisors `0` ERRORs / zero new security lints.
  - `tsc --noEmit`: `0` errors
  - `vite build`: `0` errors (`5,601` modules, `219` PWA entries / `5843.51 KiB`)
  - Vitest (`--run --pool=forks --maxWorkers=1`): `81/81` files, `557/557` tests passed (incl. `v10386_8_1_bpscTrePartOrdering.test.tsx` `5/5`, `v10384BundlesOnboardingSwipe.test.tsx` `5/5`, `questionBuilder.test.tsx` `8/8`)
  - Live Chrome DevTools MCP (`http://localhost:3000/`): `#/mcqs/test-series/test/df6fa93d-392d-496e-a646-fd9a203a1ba2`, `#/exam/df6fa93d-392d-496e-a646-fd9a203a1ba2` (Onboarding + `BpscDefaultExamShell` + `LearningSession`), and `#/quiz/config` (`Official Paper Order` switch) verified across Desktop (`1280x800`) & Mobile (`390x844`) Dark/Light (`0` console errors, `0px` overflow).

---

## 2. Workstation & Safety Guardrails
- **Multi-Slot Architecture:** Slot 1 (`main` host) runs on port `3000`; Worker 1 on `3001`; Worker 2 on `3002`. Never checkout `main` inside worker worktrees.
- **Pre-Existing Untouched User Working-Tree Paths:** `docs/prompts/mock_series_cover_template.md`, `src/features/dashboard/components/SubjectStrip.tsx`, `SubjectHeader.tsx`, `sscDashboardConfig.ts`, `SubjectsPage.tsx`, `questionStandardsAndExplanation.test.tsx`, `questionTaxonomyService.ts`, `.agents/skills/question-image-ritual/`, and `docs/guides/` may exist locally uncommitted — **NEVER run `git add .`**; always stage explicit file paths!
- **Windows Shell:** PowerShell 5.1 only — use `;` (never `&&`), `npm.cmd`/`npx.cmd`, and `git grep -n` / `Select-String` instead of `rg`.
- **Supabase Project:** `GK LLM` (`sjcfagpjstbfxuiwhlps`). `20261209150000_v1_0_386_8_1_bpsctre_sections_and_order.sql` is live; verify `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` before Step 7.
- **Note on Urdu/Bengali Track Questions:** Future Part-I `U-9..30` / `B-9..30` uploads will require an additive expansion of `questions_valid_subject_check` and `public.question_taxonomy` for `'Urdu'` and `'Bengali'`.
- **`npm version` Semver Quirk:** Edit `"version"` directly inside `package.json` & `package-lock.json`.

---

## 3. Critical Active Invariants (DO NOT BREAK)
- **`DEC-0072` (Latest `v1.0.386.8.1`):**
  - Keep `test.question_ids` full-pool caching intact in `examQuestionsAndAttempts.ts`, and slice optional Part-I language tracks strictly in memory via `resolveActiveTestPaperSlice()`.
  - Keep `resolveEffectiveMeritTotalMarks()` as the `%` & Merit denominator (`120`) on `qualifying_plus_merit` papers while still keeping Solutions open on disqualification, and preserve `is_qualified DESC` leaderboard ordering.
  - Keep `data-h-rail="true"` & `min-h-[44px]` on CBT/Learning Part tabs, `stripLanguageTrackStemPrefix()` on track stems, optional `languageTrack` omission when `null` in `MockOnboardingOverlay`, and `paper_order` (`paper_question_no ASC, created_at ASC, id ASC`) in `questionBuilderApi` & `sortQuestionsByOfficialPaperOrder()`.
- **`DEC-0071` (`v1.0.386.8`):** Keep `mock_series.default_attempt_mode = 'both'`, zero-carry-over mode-scoped keys (`__mock`/`__instant`, `testId::attemptMode`), shared `CbtPauseExitDialog`, and pure-Mock leaderboards/peer stats.
- **`DEC-0068`–`DEC-0070`:** Preserve 3D **Mindy** mouth isolation, `HarmonicStringVisualizer`, Cloudflare Live Proxy routing, and `_shared/securityGuard.ts`.

---

## 4. Next Session Execution Brief (`Step 7` / `v1.0.387`)
1. Merge/sync `v1.0.386.8.1` PR to `main` if still open.
2. Verify whether `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql` and hardened `chat-ai`/`ask-ai-tutor` Edge Functions are live on `sjcfagpjstbfxuiwhlps`.
3. Execute **Step 7 (`v1.0.387`)**: Admin enrollment & pricing diagnostic tools (`LOOKUP_STUDENT_FOR_ENROLLMENT` by `MIND-*`, extend/revoke diagnostics, bulk course/demo controls), Supabase RLS & locked-question penetration stress tests (`user_course_entitlements`, `payments`, `questions`, `mock_test_attempts`), and idempotent mobile UPI / Razorpay verification retry UX in `CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, and `entitlementsAndPayments.ts`.

---

## 5. Copy-Paste Starter Prompt for Next Chat
```text
Read docs/handovers/CURRENT_HANDOVER.md, docs/DECISIONS_MASTER.md, and docs/blueprint/v2.0_blueprint.md.
Baseline is verified v1.0.386.8.1 (Step 6I done: BPSC TRE part-wise fixed-order exam blueprint & sections schema, Qualifying >= 30% / 9/30 Part-I + 120-mark Merit scoring & qualified-first leaderboard, sticky >=44px Part tabs, A-E option badges, stripped Hindi prefixes, Admin Paper Order sort + TRE Preset + Part Organizer, Custom Quiz Official Paper Order switch, and live 150-Q TRE 3.0 Class 11-12 repair; 81/81 Vitest 557/557 passed, 0 tsc/build/browser console errors).
Let's plan Step 7 (v1.0.387) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification — confirm we're synced on main and highlight any Circuit Breakers before editing.
```
