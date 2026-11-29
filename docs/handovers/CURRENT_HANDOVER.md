# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2`** *(Gen 2 Bridge Step `5J`, `PR #1150` merged on `main`)*
  - `package.json`: `1.0.385.8.2` | `android/app/build.gradle`: `versionCode 22`, `versionName "1.22"`
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - `npx.cmd vitest --run --pool=forks --maxWorkers=1`: **54/54 files, 392/392 tests passed** (`AuthPage.test.tsx` `29/29`, `v1_0_385_8_2_verificationGatesAndApkPolish.test.tsx` `5/5`)
  - `npx.cmd vite build`: **5,514 modules, 217 PWA entries (`7370.57 KiB`), 0 CSS minifier warnings** (`.[-:#]{-:#}` eliminated)
  - `npx.cmd playwright test --workers=1`: `e2e/paid-courses-cbt-ux.spec.ts` **passed (`36.7s`)** *(note: `mock-tests-smoke.spec.ts` timed out on local Windows Vite dev-server `domcontentloaded`; zero changes to mock-test runner/listing)*
  - `supabase_mcp.get_advisors` (`sjcfagpjstbfxuiwhlps`): **0 security `ERROR`s, 0 `auth_rls_initplan` warnings, 0 `unindexed_foreign_keys` warnings**
  - Chrome DevTools MCP (`1280x637` & Mobile): **`0px` horizontal overflow, `html/body overscroll-behavior: none`, `SidePanel` active route (`aria-current="page"`), `0` sub-44px visible controls, `0` console errors**
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):**
  - All migrations live & verified: `20261126220000` (`mock_series_bundle_items` live, `0` legacy `MF-` rows, `14` `MIND-` rows), `20261129000000`, `20261129100000`, `v1_0_385_8_1_modular_auth_search_chat_rls_part1`, `v1_0_385_8_1_chat_rls_initplan_fix`, and `public.profiles_full_name_trgm_idx` dropped (`null`).
  - Edge Function live: `register-username-account` (`ACTIVE`, `verify_jwt: false`, bounce-free `<uuid>@noemail.mindflow.internal` signup).
  - **Pending SQL / DDL items:** **None** (`0` pending).

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` (`npx.cmd vite --port 3000`) | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` in PowerShell (`;`, not `&&`), and run full Vitest with `--pool=forks --maxWorkers=1` and Playwright with `--workers=1`.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **under `< 10 KB`** so cold-start hot context stays `< 20 KB`.

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0045`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `3–24` `[a-z0-9_.]` `UNIQUE (lower(username))`, enumeration-safe `resolve_login_identifier()`, read-only `ProfilePage` + Dark-Mode `SettingsPage`, owner/admin `profiles` `SELECT` RLS, trigger-synced `public_profiles`, `<GoogleUsernameClaimDialog />`, `checkUsernameAvailability()` 1-shot retry, `>=44px` outside-`<label>` legal links (`DEC-0042`, `DEC-0043`).
- Keep `isSyntheticPlaceholderEmail()`, `getVisibleAccountEmail()`, `sync_user_profile` `NEW.email` sync, modular `identityVerificationService` + `VerifyIdentityModal`, compact `SidePanel`, `Capacitor.isNativePlatform()` `fixed top-0` header (`DEC-0044`).
- Keep Community/Chat writes gated via `useVerificationGate` + `<VerifyIdentityModal />` (reads instant), 1-tap `Link Google Account` (`SettingsPage`), `<UnverifiedAccountBanner />`, scrubbed exports (`DeleteAccountPage`/`PublicDeletionRequest`), `overscroll-behavior: none`, active-tab scroll-to-top, `SidePanel` active-route/badge, and `[-#:]` regex hygiene (`DEC-0045`).

---

## 4. Next Target Brief: `v1.0.385.8.2.1` (Urgent Chatroom & Media UX Bridge; `v1.0.385.8.3` Saved for Later)
- **Active Target (`v1.0.385.8.2.1` — Step `5K`):**
  1. **Direct Inbox (`#/messages`) on `ProfilePage` & `SidePanel`:** Add a `Messages` `StyleAListRow` (with unread count pill) + optional header quick-icon in `ProfilePage.tsx` navigating to `ROUTES.MESSAGES` (`state: { returnTo: ROUTES.PROFILE.ROOT }`), plus `Messages` shortcut in `SidePanel.tsx`; honor `returnTo` in `ChatRooms.tsx` back button & `resolveHardwareBackTarget('/messages')` (`useHardwareBackButton.ts`).
  2. **Multi-Photo Selection & Pre-Send Caption Composer (`ChatInputBar.tsx`, `AttachmentBottomSheet.tsx`):** Enable `multiple` (up to 10 photos) on Gallery picker + separate `capture="environment"` Camera input, build a pre-send multi-photo preview/caption sheet with WebP compression, upload progress, and `URL.revokeObjectURL` cleanup.
  3. **WhatsApp-Grade `MediaLightbox` + Hardware-Back Overlay Lock (`MediaLightbox.tsx`, `ActiveChatRoom.tsx`, `useHardwareBackButton.ts`):** Pass room image gallery + active index to `MediaLightbox`; support left/right swipe & arrows across room media, pinch/double-tap/button zoom & drag-pan, swipe-down to close at `1x`, caption display, and wrap `MediaLightbox` + `AttachmentBottomSheet` + `NewChatModal` + `FloatingReactionPill` in `<NativeDialog>` / `role="dialog"` so Android HW back closes **only** the opened media/sheet without kicking out to `/messages`.
  4. **Chatroom Audit Fixes & WhatsApp Parity:** Replace unmounted `react-hot-toast` in `ChatMessageItem.tsx` with `useNotificationStore`; remove `totalDuration` from `VoiceNotePlayer.tsx` `useEffect` deps; fix `ChatInputBar` `(!hasText || isUploading)` submit guard; compute real `unread_count` + `last_message_status` + `@username` search in `chatApi.ts`/`ChatRooms.tsx`; skip auto-scroll on incoming messages when scrolled up (badge `↓` FAB instead); group consecutive same-sender bubbles; safely linkify URLs; add `safe-area-inset-top/bottom` & `>=44x44px` controls across `ChatRooms`, `ChatTopBar`, `ChatInputBar`.
- **Saved for Later (`v1.0.385.8.3` — Step `5L`, after `v1.0.385.8.2.1`):**
  - Legacy header/dark-mode/`navigate(-1)` migration (`SupportPage`, `PostPage`, `ReelCommentsPage`, `MyReportsPage`), post-OAuth `Link Google Account` confirmation toast, and `e2e/mock-tests-smoke.spec.ts` Windows hydration stability, followed by `v1.0.386` (Gen 2 Step 6).

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak secret/path scan, commit, push, open & merge PR via `gh`, sync `main`, and output the next fresh-chat starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.2.1`)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Note: Keep v1.0.385.8.3 saved in blueprint/handover for later; execute Bridge Release v1.0.385.8.2.1 (WhatsApp-Parity Chatroom & Media UX) on branch feat/v1.0.385.8.2.1-chatroom-media-ux-inbox (0 new deps, 0 SQL/Edge Fn edits; pause & confirm per CB#1/CB#5 before >10 files or navigation/back edits):

(1) Direct Inbox Entry on Profile & SidePanel: add a Messages row (with live unread count badge) on ProfilePage (and SidePanel shortcut) navigating directly to #/messages with state.returnTo, and update ChatRooms back arrow + resolveHardwareBackTarget('/messages') so Back returns to /profile when opened from Profile;
(2) Multi-Photo Upload & Pre-Send Caption Composer: add multiple image selection (Gallery up to 10 photos) + separate Camera capture in ChatInputBar & AttachmentBottomSheet, build a pre-send multi-photo preview/caption sheet with WebP compression, progress, and ObjectURL cleanup;
(3) WhatsApp-Grade MediaLightbox (Swipe + Zoom/Pan + HW Back Fix): pass room image gallery + active index from ActiveChatRoom to MediaLightbox; support left/right swipe & arrows across chat media, pinch-to-zoom / double-tap zoom / drag pan / +- controls, swipe-down to close at 1x, image caption display, and wrap MediaLightbox (plus AttachmentBottomSheet, NewChatModal, FloatingReactionPill) in NativeDialog / dismissTopmostOverlay so Android HW Back ONLY closes the overlay/media and keeps user inside ActiveChatRoom;
(4) Chatroom & Inbox Audit Bug Fixes + WhatsApp Parity Polish: replace unmounted react-hot-toast in ChatMessageItem with useNotificationStore, fix VoiceNotePlayer useEffect totalDuration recreation loop, fix ChatInputBar (!hasText || isUploading) submit guard, add unread_count + real last_message_status + @username search in chatApi/ChatRooms, prevent incoming-message force-scroll when scrolled up (badge Scroll-to-Bottom FAB instead), group consecutive same-sender bubbles, linkify URLs safely, and add env(safe-area-inset-top/bottom) + >=44x44px touch targets across ChatRooms, ChatTopBar, and ChatInputBar;
(5) Comprehensive Vitest Coverage: add tests for MediaLightbox swipe/zoom/HW-back dismissal, multi-photo selection & preview upload, ProfilePage Messages shortcut & returnTo back routing, VoiceNotePlayer stability, and ChatRooms unread/@username search.

Run System-2 Pre-Flight; verify with tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright (--workers=1), supabase_mcp.get_advisors, and Desktop/Mobile Chrome DevTools MCP, then complete all 7 Phase 4 closeout steps (keeping CURRENT_HANDOVER.md < 10 KB per DEC-0044), merge PR & sync main, and output the v1.0.385.8.3 starter prompt.
```
