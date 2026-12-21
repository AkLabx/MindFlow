# MindFlow Live Handover Baton (CURRENT_HANDOVER.md)

> **Cold-Start Instruction:** Always read `CURRENT_HANDOVER.md` -> [`docs/DECISIONS_MASTER.md`](../DECISIONS_MASTER.md) -> [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md). Never load `docs/versions/*` or `docs/APP_JOURNEY_LOG.md` during cold start.

---

## 1. Current Verified State
- **Latest Version:** `v1.0.386.9.6` (`21 December 2026`, `feat/v1.0.386.9.6-en-explanation-and-swipe-fix` -> `main`)
- **CI/CD Policy:** `.github/workflows/deploy.yml` auto-runs on PR & `main` push; `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only (trigger on demand via `gh workflow run android-build.yml --ref main` when requested).
- **Android Manifest:** `versionCode 44`, `versionName "1.44"` (`android/app/build.gradle`)
- **Baseline Health (Verified Post-Final-Edit):**
  - Typecheck (`tsc --noEmit`): `0` errors
  - Test Suite: `v10386_3_learningTimerSwipeMetadataBackFix.test.tsx` (`6/6`), `questionStandardsAndExplanation.test.tsx` (`14/14`), `v10386_9_5_questionMapAndAdminEditor.test.tsx` (`5/5`), `v10386_5_sotaElevation.test.tsx` (`8/8`) passed
  - Build (`vite build`): `5580` modules transformed, `222` PWA precache entries (`5831.82 KiB`)
  - Live Browser (Chrome DevTools MCP on `150`-Q BPSC TRE Learning Mode): Verified unanswered `Q60` `Next` enabled and bidirectional `TouchEvent` swipe (`60 → 61 → 62 → 61 → 60`, `translate3d(±468px, 0px, 0px)` resetting to `0px`, `0` console errors).
  - Supabase (`sjcfagpjstbfxuiwhlps`): Read-only query confirmed verbatim `MAT180` bilingual explanation format; `14,346` active questions, `0` issues from `public.audit_question_format_issues()`.
- **Previous Dossier:** [`docs/versions/v1.0.386.9.6.md`](../versions/v1.0.386.9.6.md)

---

## 2. Workstation Slot & Dev Port Rules
| Slot | Workspace Directory | Branch Rule | Dev Port | Preview URL |
| :--- | :--- | :--- | :---: | :--- |
| **Slot 1 (Host)** | Repo root (`main` host) | Sole owner of `main`; pull `origin/main` first; branch `feat/vX.Y.Z-<slug>` | `3000` | `http://localhost:3000/` |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3001` | `http://localhost:3001/` |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3002` | `http://localhost:3002/` |

- Always check `pwd` and branch on startup. Verify Vite startup output before reporting URLs.

---

## 3. Critical Active Invariants (Quick Reference)
- `DEC-0005`: Never remove `<HashRouter>` (`src/App.tsx`) or OAuth hash token interception (`useAppBootstrap.ts`). Zero Guest Mode (`DEC-0006`).
- `DEC-0007` / `DEC-0008`: Native Android APK feel (`>=44x44px` `type="button"` controls, `<KeyboardAwareBottomBar>`, `0px` horizontal overflow), HTML `<dialog>` / `popover="auto"` Top-Layer UI, `<16ms` INP.
- `DEC-0075` / `DEC-0076`: `{ includeScheduled }` defaults strictly to `false` outside Admin callers; keep 2-tab series header (`PYQ Papers | Expert Mocks`), slim `PassageReaderPanel` header, and clean `Cancel | Pause & Exit` pause dialogs.
- `DEC-0077` / `DEC-0078`: Haladyna/NBME checks stay non-blocking advisory warnings for PYQs; preserve `15` canonical subjects (`378` tuples) and `questions_taxonomy_fkey` + `questions_taxonomy_completeness_check` + `user_question_mastery` sync triggers.
- `DEC-0079`: Never eagerly import `AdminEditQuestionModal` inside student components — always use `LazyAdminEditQuestionModal` and pause timers/shortcuts/swipes while open.
- `DEC-0080`: Always validate Custom Quiz timers via `customQuizTimer.ts` & `validate_custom_quiz_timer_state()`; route same-user Custom Quiz retakes through `DB_RPCS.RETAKE_QUIZ_SESSION` (`SECURITY INVOKER`) with **0 rows** duplicated in `quiz_session_questions`; hydrate bridge questions via `source_quiz_id ?? id` across guards, Dashboard, history, and `syncOnLogin`.
- `DEC-0081`: Never reintroduce mobile `< lg` `max-h-[*dvh]`, `overflow-y-auto`, `overscroll-contain`, or `[scrollbar-gutter:stable]` inside `PassageReaderPanel.tsx`; keep Desktop `lg:` sticky `split-aside` scrolling and mobile-only bottom `Hide Passage ^` with sticky-header clearance + focus restoration.
- `DEC-0082`: Keep `CrewAvatar3D` lazy-loaded behind `CrewAvatarStage` (`src/features/ai/components/mindy/`), strictly isolate mouth morphs to `agentState === 'speaking'`, lock `AITalkPage` to `h-full max-h-[100dvh] overflow-hidden` with `flex-1 min-h-0` + `absolute inset-0` canvas isolation and `w-fit max-w-full mx-auto` emote rail, preserve exact-FK flush `namaste_bow` palms (`|L.x - R.x| < 0.02`), lock Mindy to female voices (`FEMALE_VOICES = ['Aoede', 'Kore']` + `sanitizeMindyVoice`), and preserve `MINDY_VOICE_PERSONA_RULES`.
- `DEC-0083`: Never run `DOMPurify.sanitize()` **before** `<ReactMarkdown>` or enable `rehypeRaw` on untrusted/DB question content; route all Markdown/KaTeX previews through `MarkdownRenderer.tsx`, keep `TextExporter.tsx` `.html` downloads on `renderSafeExportHtml()`, guard `formatOptionText()`, and run `SELECT * FROM public.audit_question_format_issues();` (`0` rows required) after bulk question uploads.
- `DEC-0084`: Keep `EMPTY_SECTIONS` + ref-gated auto-expand effects across `QuizNavigationPanel.tsx`, `LearningSession.tsx`, and `QuestionMapDrawer.tsx` (preserving `hasAutoSelectedPartRef` and the `subject` branch); keep `shrink-0` on Header/Tablist/Footer, `min-h-0` on scroll body, `max-h-[inherit]` on panel, responsive `bottom-sheet` (`<640px`) / `center` (`>=640px`) `NativeDialog`, `Back`/`Next` stepper alongside `Save Changes`, and bidirectional Visual↔JSON sync inside `AdminEditQuestionModal.tsx`.
- `DEC-0085`: Keep `isHindiDominantLine()` + `stripMathAndUrls()` + `isBilingualSlashLine()` + `tidyMarkdownDividers()` in `explanationParser.ts` (never revert to `< 3` non-Devanagari checks); keep `canSwipeNext = currentIndex < questions.length - 1` in `LearningSession.tsx` (last-Q swipe-submit blocked) plus `cancelPendingOffsetRaf()` and `e.target === track && e.propertyName === 'transform'` filtering in `useActiveQuestionSwipe.ts`.
- Zero-Shortcut Rule: No dummy stubs/mocks/placeholders. Never commit secrets, personal emails, tokens, or local OS paths.

---

## 4. Next Execution Brief: Blueprint Step 7 (`v1.0.387`)
- **Milestone:** **Step 7 (`v1.0.387`) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification**
- **Target Scope:**
  1. **Admin Course/Pricing & Enrollment Diagnostic Tools (`src/features/admin/test-series/`, `src/features/admin/financials/`):** Upgrade Admin CMS and Financials views with bulk course/demo controls, Admin `MIND-*` Student-ID enrollment diagnostic lookup (`LOOKUP_STUDENT_FOR_ENROLLMENT`), revoke/extend entitlement diagnostics, and `invalidateAdminCmsCatalogCaches()` propagation.
  2. **Hardened RLS & Locked Question Verification (`supabase/migrations/*`, `PreparedMockExamPage.tsx`, `examQuestionsAndAttempts.ts`):** Verify database RLS/RPC policies (`user_course_entitlements`, `payments`, `questions`, `mock_test_attempts`) so expired or revoked entitlements cleanly reject unauthorized question fetches and attempt starts at both Postgres RLS and client layers.
  3. **Idempotent Payment Retry & Receipt Recovery (`CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, `entitlementsAndPayments.ts`):** Harden interrupted mobile UPI / Razorpay verification retry UX so flaky reconnects reconcile cleanly without double-charging or duplicating `My Purchase` receipt records.
- **Circuit Breakers to Check Before Editing:** Check `CB#1` (`>10` files), `CB#3` (if any Postgres RLS/RPC migration is needed), and `CB#5` (entitlement/payment boundary changes).

---

## 5. Starter Prompt for Next Chat
```text
Execute Gen 2 Blueprint Step 7 (v1.0.387): Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification.

First follow GEMINI.md cold-start order cleanly (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> v2.0_blueprint.md), confirm workspace slot & clean origin/main sync, inspect Admin Financials/CMS enrollment diagnostics, CourseCheckoutDialog / PurchasedCoursesPage / entitlementsAndPayments.ts idempotent retry recovery, and live Supabase RLS/RPC boundaries (user_course_entitlements, payments, questions, mock_test_attempts) on sjcfagpjstbfxuiwhlps. Present a concise System-2 cognitive pre-flight & file count (checking Circuit Breakers #1/#3/#5 before editing), implement end-to-end on feat/v1.0.387-enrollment-payment-rls-audit, verify with tsc + full vitest + vite build + Supabase Advisors + Chrome DevTools MCP (Desktop & Mobile), and complete the full 7-step closeout & post-merge ritual.
```
