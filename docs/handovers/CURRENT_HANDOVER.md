# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2.4`** *(Gen 2 Step `5L-C`, branch `feat/v1.0.385.8.2.4-chat-realtime-voice-push-share`)*
  - `package.json`: `1.0.385.8.2.4` | `android/app/build.gradle`: `versionCode 26`, `versionName "1.26"`
- **Verification Proof (post-final-edit):**
  - `npx.cmd tsc --noEmit`: **0 errors** | `npx.cmd vite build`: **5,529 modules, 220 PWA entries (`7568.01 KiB`), `manifest.webmanifest` (`192x192`+`512x512` split PNG + 8 `share_target` MIMEs), `media-src 'self' https: blob: data:;` verified**
  - `npx.cmd vitest run src/features/community src/features/auth/services/__tests__/v1_0_385_8_2_verificationGatesAndApkPolish.test.tsx --pool=forks --maxWorkers=1`: **8/8 files, 52/52 tests passed** (`0` failed, `0` skipped — incl. `v1_0_385_8_2_4_realtimeVoicePushShareFixes.test.tsx` `7/7`)
  - `npx.cmd cap sync android` + `.\gradlew.bat :app:assembleDebug` + `apkanalyzer.bat`: **10 Capacitor plugins synced, `app-debug.apk` (`15,985,029` bytes) built cleanly (`BUILD SUCCESSFUL`), `versionCode="26"`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `CAMERA`, `@drawable/ic_stat_notification`, and all 12 `SEND`/`SEND_MULTIPLE` filters verified inside compiled APK**
  - Chrome DevTools MCP (`http://127.0.0.1:3000/MindFlow/`): `0` console errors, `0` CSP violations on HTTPS audio, active `sw.js`, `0px` horizontal overflow (`375x812` mobile)
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):**
  - Migrations live (`0` pending SQL): up through `20261130120000_fix_chat_push_trigger_and_realtime.sql` (`chat_participants` realtime, `push_enabled = true` RPC defaults, `pg_net` header forwarding, `get_advisors` `0` errors). Edge Fns live: `register-username-account`, `send-chat-push` (`v2`, `verify_jwt: false`, `401` on invalid/missing JWT verified live).

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` / `npm.cmd` in PowerShell (`;`, not `&&`), `--pool=forks --maxWorkers=1` for Vitest, `--workers=1` for Playwright. For local Gradle builds on low-RAM hosts, pass `"-Dkotlin.compiler.execution.strategy=in-process" --max-workers=1`.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **strictly `< 10 KB`** (`< 10,240 bytes`).

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0049`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `3–24` `[a-z0-9_.]` `UNIQUE (lower(username))`, enumeration-safe `resolve_login_identifier()`, read-only `ProfilePage` + Dark-Mode `SettingsPage`, owner/admin `profiles` `SELECT` RLS, trigger-synced `public_profiles`, `<GoogleUsernameClaimDialog />`, `useVerificationGate`, 1-tap `Link Google Account`, `[-#:]` regex hygiene (`DEC-0042`–`0045`).
- Keep chat overlays in `<NativeDialog>`, `3-panel` `MediaLightbox` + `3-dot` Share, `batch_id` albums, `ChatDeleteDialog`, `ChatEmojiPicker` tap-away, Option A composer, window-scoped Hold-to-Record + RMS waveform meter, `IntersectionObserver` lazy `VoiceNotePlayer` (`muted=false`, awaited `.play()`, `Blob` fallback), `hidden="until-found"`/`beforematch` long messages, private `chat_media` + `canonicalizeChatMediaUrl` + SW `/__mf_chat_media__/` cache, lazy `getSharedInboxPlugin()`, non-`QueryClient` `ShareToChatSheet`, `MAX_FORWARD_ROOMS = 5`, reciprocal `read_receipts`, offline `chat_outbox` + delta sync, SHA-256 `ChatLockOverlay`, `useInboxRealtimeSync(userId, roomIds)` + UUIDv4 Broadcast dedupe + `signAndPatchMessageMedia()`, `media-src 'self' https: blob: data:;`, `RECORD_AUDIO` + `MODIFY_AUDIO_SETTINGS` + `*/*` Android share filters, `192`/`512` split PNG PWA icons, and FCM/VAPID `send-chat-push` (`supabaseAdmin.auth.getUser(token)`) (`DEC-0046`–`0049`).

---

## 4. Next Target Brief: `v1.0.385.8.3` (Step `5M` — Legacy Header/Dark-Mode Audit, Post-OAuth Link Toast & Playwright Stability)
- **Full Spec in [`v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md) (`Step 5M`):** `0` new deps, `0` SQL/Edge Fn edits:
  1. **Legacy Header, Dark-Mode & `navigate(-1)` Migration (`SupportPage.tsx`, `PostPage.tsx`, `ReelCommentsPage.tsx`, `MyReportsPage.tsx` / `PerformanceAnalytics.tsx`, `MainLayout.tsx`):** Migrate remaining legacy sub-pages to `<DedicatedPageHeader />` + `isHeaderHiddenRoute` suppression where appropriate, dark-mode contrast (`dark:bg-slate-950`), `>=44x44px` `type="button"` `active:scale-95` controls, and deterministic back targets (`resolveHardwareBackTarget` + `returnTo`, zero `navigate(-1)`).
  2. **Post-OAuth `Link Google Account` Confirmation Toast (`SettingsPage.tsx`, `AuthContext.tsx`):** Surface clear confirmation feedback when returning from `supabase.auth.linkIdentity({ provider: 'google' })` OAuth redirect and sync `Google Connected` + `Password Enabled` badges immediately.
  3. **Playwright Dev-Server Hydration Stability (`e2e/mock-tests-smoke.spec.ts`, `playwright.config.ts`):** Harden cold-start `domcontentloaded` / splash readiness so `playwright test --workers=1` passes reliably on initial cold runs.
- **Circuit Breakers:** Check `CB#1` if `>10` files, `CB#5` for `MainLayout` / `AuthContext` OAuth linking (`useAppBootstrap.ts` OAuth hash parser must stay intact).
- **Queued After `v1.0.385.8.3`:** `v1.0.386` (`Step 6` Offline Mock Caching, Entitlement Hydration & Sync Resilience).

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak scan, commit, push, open & merge PR via `gh`, sync `main`, and output the `v1.0.386` starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.3`)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Plan & execute Gen 2 Bridge Release v1.0.385.8.3 (Step 5M — Legacy Header/Dark-Mode Audit, Post-OAuth Link Toast & Playwright Stability) on branch feat/v1.0.385.8.3-legacy-headers-link-toast-e2e ahead of Step 6 (v1.0.386):
(1) Audit remaining secondary screens (SupportPage, PostPage, ReelCommentsPage, MyReportsPage / PerformanceAnalytics, and MainLayout isHeaderHiddenRoute) — migrate to <DedicatedPageHeader />, dark mode, >=44x44px type="button" active:scale-95 controls, and deterministic returnTo/hierarchical back (zero raw navigate(-1));
(2) Add post-OAuth Link Google Account confirmation toast handling when returning from supabase.auth.linkIdentity({ provider: 'google' }) so Google Connected & Password Enabled badges update cleanly;
(3) Harden cold-start Playwright hydration stability (e2e/mock-tests-smoke.spec.ts / playwright.config.ts) + add comprehensive Vitest unit/component coverage for all v1.0.385.8.3 changes.

Check Circuit Breakers (CB#1 if >10 files, CB#5 for auth/navigation hooks) BEFORE editing; preserve 0 new dependencies; run System-2 Pre-Flight; verify with tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright test --workers=1, supabase_mcp.get_advisors, and Desktop/Mobile Chrome DevTools MCP; complete all 7 Phase 4 closeout steps (<10 KB CURRENT_HANDOVER.md), merge PR & sync main, and output the v1.0.386 starter prompt.
```
