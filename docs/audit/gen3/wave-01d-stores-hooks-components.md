# Gen 3 Audit Report — Wave `W1D` (`Step 3D`): Zustand Stores, Shared Hooks, Shared UI Components, Utils, Services & Archive Dead-Code

- **Date:** `2027-01-02` (IST)
- **Mode:** Read-Only, Docs-Only, Lean Single-Chat (`0` code/DB edits, `0` version bumps, `0` parallel subagents)
- **Baseline Code Version:** `v1.0.393.24` (`android/app/build.gradle`: `versionCode 58`, `versionName "1.56"`)
- **Pre-Captured Metrics Reused:** `docs/audit/gen3/00_FINDINGS_INDEX.md` Section 2 (`dist/` `v1.0.393.9` snapshot, live Supabase `sjcfagpjstbfxuiwhlps` snapshot) — `dist/` & live DB NOT re-queried.
- **Findings Summary:** **`0` `P0`** • **`3` `P1`** • **`5` `P2`** • **`2` `P3`** (`10` total; closes **Wave `W1`** across `W1A–W1D` with **`44` total findings**: `0` `P0`, `13` `P1`, `21` `P2`, `10` `P3`).

---

## 1. File Coverage Checklist (`W1D` Scope)

| File / Group | Count / Lines | Mode | Status / Notes |
| :--- | :---: | :---: | :--- |
| `src/stores/useAppConfigStore.ts` | `639`L | Full-read (3 slices) | Realtime teardown OK (`activeRealtimeChannel`); Tier-1 write mirrors (`liveTalk`/`onboarding`), stale in-memory mirror on sign-out, version-tie bug |
| `src/stores/useSettingsStore.ts` | `215`L | Full-read | Cold-boot `syncSystemThemeChrome` gap, unhandled `transition.ready.then()`, raw `navigator.vibrate`, unguarded `migrate` `localStorage` |
| `src/stores/useExamContextStore.ts` | `133`L | Full-read | Clean persisted exam context (`25` callers); reset on sign-out (`AuthContext.tsx:434`); `Keep` |
| `src/stores/useNotificationStore.ts` | `68`L | Full-read | Capped at `5` toasts (`106` callers); `Math.random` toast IDs |
| `src/stores/useRecoveryStore.ts` | `53`L | Full-read | Capped at `20` telemetry logs (`6` callers); unconditional `console.log` (`L34, L44`) |
| `src/stores/useDebugStore.ts` | `33`L | Full-read | Properly capped at `100` events (`.slice(-100)`); `Math.random` ID collision risk |
| `src/stores/useLayoutStore.ts` | `19`L | Full-read | Clean minimal chrome-visibility flags (`12` callers); `Keep` |
| `src/stores/usePresenceStore.ts` | `13`L | Full-read | Clean minimal `Set<string>` (`3` callers); permanent channel issue tracked in `AUD-W1B-002` |
| `src/features/quiz/stores/useSyncStore.ts` *(cross-ref)* | `147`L | Full-read | Coalescing works for mock/quiz/bookmark events; NO max queue cap, NO retry metadata (`AUD-W1C-003`), `payload: any`, `crypto.randomUUID()` fallback absent |
| `src/hooks/useAppBootstrap.ts` | `410`L | Full-read (3 slices) | Incomplete URL token redaction (`L207–L212`), unguarded `sessionStorage.setItem` (`L263`), stale `"guest"` log (`L364`) |
| `src/hooks/useAppVisibilityReawakening.ts` | `121`L | Full-read | Uncleaned `3s` `setTimeout`, async `capListener` unmount race, dup SW `reg.update()` poll overlapping `PWAUpdateManager` |
| `src/hooks/useFeatureFlag.ts` | `100`L | Full-read | Offline-safe schedule-boundary evaluator (`Keep`); only `1` admin preview caller (no student rollout yet) |
| `src/hooks/useHardwareBackButton.ts` | `425`L | Targeted (`L1–L100` + grep) | Clean `isSafeInternalPath` open-redirect guard (`16` callers, `DEC-0002`); `Keep` |
| `src/hooks/usePWAInstall.ts` | `74`L | Full-read | Clean `beforeinstallprompt` flow; `1` of `2` callers is archived `LandingPage.tsx` |
| `src/hooks/usePDFGenerator.ts` / `useJSONDownloader.ts` | `48`L / `43`L | Full-read | Caller-owned `URL.createObjectURL(blob)` with no revocation helper; stale `"simulated delay"` JSDoc |
| `src/hooks/useIntentPrefetch.ts` | `60`L | Full-read | Save-Data & `2g`/`slow-2g` aware route warm-up (`Keep`) |
| `src/hooks/useLocalStorageState.ts` | `33`L | Full-read | `0` live importers (`1` comment hit in `useSettingsStore.ts`); `Remove` candidate |
| `src/hooks/useScrollDirection.ts` | `57`L | Full-read | Re-binds `scroll` listener whenever `scrollDirection` changes; `1` live caller + `hooks/index.ts` |
| `src/hooks/useSound.ts` | `48`L | Full-read | `0` live importers; `Remove` candidate |
| `src/hooks/useTimer.ts` | `43`L | Targeted (importer + hygiene grep) | `0` live importers; `Remove` candidate |
| `src/hooks/useNotification.ts` / `index.ts` | `2`L / `1`L | Full-read | Thin re-export shims (`26+` active callers import `hooks/useNotification`) |
| `src/hooks/useMediaQuery.ts`, `useLongPress.ts`, `useNavSpinner.ts` | `26–67`L | Targeted (importer + hygiene grep) | `useMediaQuery`: `1` caller (`DemoCard`); `useLongPress`: `2`; `useNavSpinner`: `6` |
| `src/features/notifications/hooks/usePushNotifications.ts` *(cross-ref)* | `201`L | Full-read | Unsafe `process.env.VITE_VAPID_PUBLIC_KEY` RHS (`L8`), raw table strings bypassing `DB_TABLES`, redundant mount upserts |
| `src/components/common/PWAUpdateManager.tsx` | `57`L | Full-read | Leaked `setInterval` + `visibilitychange` listener, unguarded `r.update()`, unused `needRefresh`, blind mid-exam reload |
| `src/components/common/SystemOpsAndAnnouncementsGate.tsx` | `661`L | Full-read (2 slices) | Strong admin non-lockout, exam-route suppression, safe URL checks (`Keep`); local `isInternalRoute` duplicates `AUD-W1C-004` |
| `src/components/common/InstallPwaModal.tsx` | `74`L | Full-read | Only imported by archived `LandingPage.tsx`; `Remove` with archive |
| `src/components/common/VersionBanner.tsx`, `RecoveryBanner.tsx`, `RemoteConfigPreviewBanner.tsx` | `61–148`L | Targeted (hygiene/a11y grep) | Clean `RemoteConfigPreviewBanner` (`type="button"`, `44px`); check missing `type="button"` on banner buttons during W10/Gen 4 polish |
| `src/components/debug/HydrationDebugger.tsx` | `106`L | Full-read | Always mounted in prod without `DEV`/admin guard, `z-[100000]`, PII copy, raw icon `<button>`s |
| `src/components/Background/Fireballs.tsx` | `215`L | Full-read | No `prefers-reduced-motion`, no DPR clamp, no hidden-tab pause, per-frame `shadowBlur = 15` |
| `src/components/brand/*` (`BrandLogo`, `BrandSpinner`, `brandTokens`, `index.ts`) | `3–215`L | Targeted (grep + reduced-motion) | `BrandSpinner` respects `prefers-reduced-motion`; `index.ts` clean |
| `src/components/ui/NativeDialog.tsx` | `363`L | Targeted (`L1–L100` + grep) | Top Layer `<dialog>`, exit animation probe, reduced-motion, `visualViewport` (`90` callers); `Keep` |
| `src/components/ui/ConfirmDialog.tsx` | `148`L | Full-read | Typed confirmation replacing `window.prompt()`, `44px` targets (`38` callers); `Keep` |
| `src/components/ui/KeyboardAwareBottomBar.tsx` | `68`L | Full-read | `visualViewport` keyboard offset + safe area (`13` callers); `Keep` |
| `src/components/ui/MarkdownRenderer.tsx` | `360`L | Targeted (`L1–L120`, `L250–L360`) | XSS-safe (no `rehypeRaw`/`DOMPurify`), currency `$` guard, Devanagari leading, `mf-touch-pan-both` (`23` callers); `Keep` |
| `src/components/ui/SwipeableTabViewport.tsx` | `562`L | Targeted (`L505–L550` + grep) | `touch-pan-y`, `inert`, `data-h-rail` nesting, reduced-motion (`6` callers); `Keep` |
| `src/components/ui/Notification/Popup.tsx`, `Toast.tsx`, `ToastContainer.tsx` | `62–198`L | Full-read (`Popup`, `ToastContainer`) + `Toast` (`L1–L100`) | Top Layer Popover API (`ToastContainer`), `NativeDialog` (`Popup`), `role="alert"/"status"`; `Keep` |
| `src/components/ui/AnchoredPopover.tsx`, `InfoHintPopover.tsx`, `InfoTooltip.tsx` | `173–296`L | Targeted (Anchor/fallback grep) | CSS Anchor Positioning + `getBoundingClientRect` fallbacks (`DEC-0007`) |
| `src/components/ui/FlashcardSidePanel/FlashcardSidePanel.tsx` | `314`L | Targeted (hygiene grep) | Unguarded `localStorage` reads/writes (`L119, L127`) |
| `src/components/ui/*` (remaining primitives: `Badge`, `Card`, `ProgressBar`, `DedicatedPageHeader`, `DownloadReadyModal`, `ErrorState`, `FlashcardImage`, `LazySyntaxHighlighter`, `MicrophoneDisclosureModal`, `PinchZoomDiagramDialog`, `PresenceAvatar`, `PresenceDot`, `ShimmerBlock`, `SynapticLoader`) | — | Importer count scan | All actively imported (`1–198` callers); `DownloadReadyModal` has `1` caller (`flashcard-maker`) |
| `src/features/ai/components/MindFlowAiIcon.tsx` *(cross-ref)* | `166`L | Full-read | Clean SSOT AI icon (`11` callers, `DEC-0095`, `aria-hidden`); `Keep` |
| `src/utils/*` (`avatar`, `clipboard`, `html`, `platform`, `user`, `withTimeout`, `yieldToMain`, `cn`, `statusColors`) | `13–134`L | Full-read (all key utils) | `clipboard`, `yieldToMain`, `user`, `html`, `platform` clean (`Keep`); `avatar.ts` leaks raw email/name seed to `api.dicebear.com` (`L16`) |
| `src/services/mediaUploadService.ts` | `75`L | Full-read | Unsigned Cloudinary XHR lacks size/MIME validation, timeout, abort handle, safe `JSON.parse` |
| `src/assets/*` (`aalok.jpg`, `default-avatar.svg`) | `75.6 KB` / `500 B` | Importer scan | `aalok.jpg` only used by archived `LandingPage.tsx`; `default-avatar.svg` has `0` importers |
| `src/archive/legacy-landing-page/*` (`LandingPage.tsx`, `README.md`) | `502`L + `11`L | Targeted (`L1–L45` + `README` + importer scan) | `0` live importers; keeps `aalok.jpg` + `InstallPwaModal.tsx` alive |

---

## 2. 10-Lens Scorecard (`W1D`)

| Lens | Score | Key Basis |
| :--- | :---: | :--- |
| **`L1` UI/UX & Aspirant Value** | **A-** | `NativeDialog`, `ConfirmDialog`, `KeyboardAwareBottomBar`, `SwipeableTabViewport`, `ToastContainer`, `MarkdownRenderer`, `SystemOpsAndAnnouncementsGate`, and `MindFlowAiIcon` are polished native-grade primitives; blind mid-exam SW reload (`PWAUpdateManager`) and prod `HydrationDebugger` are the main gaps. |
| **`L2` Performance, Offline & Errors** | **C+** | `useSyncStore` has no queue cap or retry metadata (`AUD-W1C-003`); `PWAUpdateManager` leaks timer/listener and overlaps `useAppVisibilityReawakening` SW polling; `mediaUploadService` lacks timeout/abort/`JSON.parse` guard; `useAppVisibilityReawakening` leaks `3s` timer and `capListener`; `useSettingsStore` skips `.catch()` on View Transition. |
| **`L3` Legal, Protocol & Compliance** | **B** | `avatar.ts:16` sends raw `user.email`/`full_name` seed to third-party `api.dicebear.com` CDN (DPDP handoff to `W2`); `HydrationDebugger` exposes/copies `user.id` and avatar URLs in prod; `useAppBootstrap` redacts `access_token` only in web console logs. |
| **`L4` Security & Hack Resistance** | **C+** | `useAppBootstrap.ts:207–212` logs raw PKCE `?code=`/`token_hash=`/`refresh_token=` URLs; `mediaUploadService` relies solely on unsigned Cloudinary preset without client size/MIME checks; `HydrationDebugger` has zero prod/admin gate; `useAppConfigStore` still mirrors Tier-2 writes into Tier-1 `app_ui_config`. |
| **`L5` Free-Tier, Modularity & Scale** | **B-** | Unbounded `useSyncStore` `localStorage` queue, unsigned Cloudinary uploads without client size caps, duplicate SW `reg.update()` polling, and `checkSubscription` re-upserts waste storage/writes; `useIntentPrefetch` Save-Data gate and `yieldToMain` are strengths. |
| **`L6` Exam Authenticity & Content** | **A-** | `MarkdownRenderer` (`DEC-0083`, Devanagari matra leading, currency `$` guard, `mf-touch-pan-both` `DEC-0094`) and `SystemOpsAndAnnouncementsGate` exam-route suppression protect live tests; `PWAUpdateManager` must defer reloads during active `/exam/*` & `/quiz/session/*` attempts. |
| **`L7` Accessibility & Low-End RAM** | **B** | `NativeDialog`/`ConfirmDialog`/`Popup`/`ToastContainer` meet Top Layer + `44px` + ARIA standards; `Fireballs` ignores `prefers-reduced-motion` and DPR/hidden-tab pauses (`shadowBlur=15`/frame); `HydrationDebugger` icon buttons lack `type="button"`, `aria-label`, and `44px` targets. |
| **`L8` Maintainability & Data Integrity** | **B-** | `src/archive/legacy-landing-page/` (`502`L + `75.6 KB` `aalok.jpg` + `InstallPwaModal`), `default-avatar.svg`, `useSound`, `useTimer`, and `useLocalStorageState` are dead; `usePushNotifications` uses raw table names and `process.env`; `useAppConfigStore` leaves mirrored in-memory fields stale on sign-out. |
| **`L9` Solo-Founder Zero-Ops** | **B** | `SystemOpsAndAnnouncementsGate` admin bypass + `useFeatureFlag` boundary scheduling help safe operations; however unsigned Cloudinary preset governance, Tier-1 config dual-writes, and duplicate SW pollers add operational drift. |
| **`L10` Web ↔ PWA ↔ APK Compat** | **B-** | `useHardwareBackButton`, `clipboard.ts`, `KeyboardAwareBottomBar`, and `NativeDialog` handle Android WebView well; `useAppBootstrap.ts:263` unguarded `sessionStorage`, `usePushNotifications` `process.env` crash risk, `crypto.randomUUID()` fallback gap, and cold-boot dark `StatusBar` desync need hardening. |

---

## 3. Verified Cross-Wave Handoff Table

| Ref ID | Verified Target | Verdict |
| :--- | :--- | :--- |
| `AUD-W1C-005` | `src/stores/useAppConfigStore.ts` | **PARTIAL (`P2` -> `AUD-W1D-004`)** — Realtime teardown is properly implemented (module singleton + `AuthContext.tsx:443–463` cleanup). However `updateOnboardingConfig`/`updateLiveTalkConfig` still write Tier-1 mirrors (`DEC-0109`), and `clearRuntimeConfigOnSignOut()` leaves mirrored `state.config.dashboard.liveTalk` & `state.config.branding.onboarding` stale in memory. |
| `AUD-W1C-003` | `src/features/quiz/stores/useSyncStore.ts` | **CONFIRMED (`P1` -> `AUD-W1D-002`)** — Queue persists in `localStorage` (`'mindflow-sync-queue'`) with **zero max cap** and **zero retry metadata** (`attempts`/`lastError`/`nextRetryAt`/`deadLetter`). Coalescing for mock/quiz/bookmark events works; `AuthContext.tsx:427` resets queue on sign-out. |
| `AUD-W1B-011` | `src/components/debug/HydrationDebugger.tsx` & `useDebugStore.ts` | **CONFIRMED (`P2` -> `AUD-W1D-006`)** — `useDebugStore` IS capped at `100` events (NOT unbounded RAM), but `HydrationDebugger` mounts unconditionally in prod with no `DEV`/admin gate, exposes/copies `user.id` + avatar URLs, and ships raw non-44px icon `<button>`s. |
| `AUD-W1A-002` | `src/components/common/PWAUpdateManager.tsx` | **CONFIRMED (`P1` -> `AUD-W1D-003`)** — Leaked `setInterval` + `visibilitychange` listener, unguarded `r.update()`, unused `needRefresh`, blind `updateServiceWorker(true)` mid-exam reload, and duplicate SW update poll overlapping `useAppVisibilityReawakening`. |
| `AUD-W1A-011` | `src/features/notifications/hooks/usePushNotifications.ts` | **CONFIRMED (`P2` -> `AUD-W1D-007`)** — `import.meta.env.VITE_VAPID_PUBLIC_KEY \|\| process.env.VITE_VAPID_PUBLIC_KEY` risks `ReferenceError` in pure Vite builds when env var is missing; raw table strings bypass `DB_TABLES`. |
| `W2` DPDP handoff | `src/utils/avatar.ts:16, 62` | **NEW (`P3` -> `AUD-W1D-010`)** — Sends raw `user.email` / `full_name` seed to third-party `api.dicebear.com`; verify during `W2` DPDP audit. |

---

## 4. Verified Dead-Code, Archive & Low-Consumer Inventory

| Path | Size / Lines | Non-Test Importers | Action | Notes |
| :--- | :---: | :---: | :---: | :--- |
| `src/archive/legacy-landing-page/LandingPage.tsx` | `455`L (`26.7 KB`) | `0` | `Remove` | Archived legacy `/` marketing page; keeps `aalok.jpg` + `InstallPwaModal.tsx` alive |
| `src/assets/aalok.jpg` | `75.6 KB` | `1` (`archive/LandingPage.tsx`) | `Remove` | Orphaned once `archive/` is deleted |
| `src/components/common/InstallPwaModal.tsx` | `74`L | `1` (`archive/LandingPage.tsx`) | `Remove` | Orphaned once `archive/` is deleted |
| `src/assets/default-avatar.svg` | `500 B` | `0` | `Remove` | Only referenced as a blocklist string in `src/utils/avatar.ts:6` |
| `src/hooks/useSound.ts` | `48`L | `0` | `Remove` | Zero callers |
| `src/hooks/useTimer.ts` | `43`L | `0` | `Remove` | Zero callers |
| `src/hooks/useLocalStorageState.ts` | `33`L | `0` | `Remove` | Only mentioned in a comment in `useSettingsStore.ts` |
| `src/hooks/useFeatureFlag.ts` | `100`L | `1` (`FeatureFlagsConfigPanel`) | `Keep` | Admin preview wired; awaiting student flag adoption |
| `src/hooks/useMediaQuery.ts` | `26`L | `1` (`DemoCard`) | `Keep` | Lightweight hook (`Simplify` later with CSS/container queries if `DemoCard` retires) |
| `src/hooks/useScrollDirection.ts` | `57`L | `1` (`CentralizedTabbedPage`) + `hooks/index.ts` | `Simplify` | Fix listener rebind via ref; inline or keep single barrel clean |
| `src/hooks/useNotification.ts` | `2`L | `26+` (active shim) | `Keep` | Standardize imports to `@/stores/useNotificationStore` in Gen 4 before removing |
| `src/components/ui/DownloadReadyModal.tsx` | `131`L | `1` (`flashcard-maker/Editor`) | `Keep` | Scoped tool consumer; check in `W7` |

*Pure-dead removable total: `~653` LOC + `76.1 KB` binary assets (`LandingPage.tsx`, `InstallPwaModal.tsx`, `aalok.jpg`, `default-avatar.svg`, `useSound.ts`, `useTimer.ts`, `useLocalStorageState.ts`).*

---

## 5. Standardized 7-Field Finding Cards (`AUD-W1D-001..010`)

#### [AUD-W1D-001] `useAppBootstrap.ts` Incomplete URL Token Redaction & Unguarded `sessionStorage`
- **1. Exact Location:** `src/hooks/useAppBootstrap.ts` (`L207–L212`, `L263`, `L364`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) `isSensitiveHash` (`L208`) checks only `window.location.hash.includes('access_token=')`, so PKCE (`?code=`), `token_hash=`, `refresh_token=`, and `error_description=` redirects log raw `window.location.href`, `hash`, and `search` to console/logcat (`L209–L212`); (b) `sessionStorage.setItem('mindflow_booted', 'true')` (`L263`) is unguarded outside `try/catch` (unlike neighboring `sessionStorage` calls), risking a thrown `SecurityError`/`QuotaExceededError` right before session hydration in restricted WebViews; (c) `L364` carries a stale `"offline/guest logic"` log message (`DEC-0006` bans guest mode).
- **3. Technical Root Cause:** Web bootstrap logging was added for legacy implicit-hash OAuth only, before PKCE/token-hash email verification flows were added (whereas `handleNativeDeepLinkUrl` at `L57–L61` properly redacts all 4 token params).
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0005` (preserve OAuth hash interception in `useAppBootstrap.ts`), `DEC-0006` (no guest login), Zero-Secrets invariant.
- **5. Pros & Cons (Keep vs Change):** Keep = auth tokens/codes can leak into Android logcat/browser consoles and restricted WebViews can abort OAuth sign-in at `L263`. Change = reuse the `L57–L61` redactor (plus gate verbose logs behind `import.meta.env.DEV`), wrap `L263` in `try/catch`, and remove `"guest"` wording. Zero change to token interception order.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Protects aspirants' account-recovery and email-verification links from leaking on shared/rooted Android devices and prevents WebView login crashes.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P1` • **Lens:** `L4`, `L3`, `L10` • **User Impact:** `High` • **Effort:** `S (1 file)` • **Action:** `Fix`

#### [AUD-W1D-002] `useSyncStore` Unbounded `localStorage` Queue & Missing Retry Metadata (`AUD-W1C-003` Handoff)
- **1. Exact Location:** `src/features/quiz/stores/useSyncStore.ts` (`L4–L19`, `L35–L133`, `L143–L146`).
- **2. What Is Broken / Risky / Missing / Clutter:** Confirms `AUD-W1C-003` root cause: (a) `SyncEvent` has **zero retry metadata** (`attempts`, `lastError`, `nextRetryAt`, `deadLetter`), preventing poison-pill 4xx backoff/quarantine; (b) `queue` persists to synchronous `localStorage` (`'mindflow-sync-queue'`, ~5 MB quota) with **no max queue cap** — while mock/quiz/bookmark events coalesce cleanly, `flashcard_reviewed`, `mastery_interactions_recorded`, `quiz_created`, `quiz_retake_created`, and `quiz_renamed` append indefinitely; (c) `crypto.randomUUID()` (`L129`) lacks fallback for older Android WebView / non-secure contexts; (d) `payload: any` is untyped. *(Verified positive: `AuthContext.tsx:427` resets the store and `L469–L470` removes the key on sign-out.)*
- **3. Technical Root Cause:** Queue schema started as a minimal offline FIFO buffer without failure classification, quota ceiling, or discriminated payload union.
- **4. Original Rationale & Invariant Cross-Ref:** Supports `DEC-0004` (offline-first mutation durability) and resolves the `AUD-W1C-003` cross-wave handoff.
- **5. Pros & Cons (Keep vs Change):** Keep = long offline study sessions risk `QuotaExceededError` silently dropping subsequent quiz/mock submissions, and permanent 4xx errors loop forever. Change = add bounded queue policy (prioritize/never silently drop terminal mock/quiz submits while coalescing or capping low-priority events, migrating large queues to IndexedDB if needed), add `attempts`/`lastError`/`nextRetryAt`, type event payloads as a discriminated union, and add a safe UUID fallback.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Protects aspirants on long train commutes or poor rural networks from losing mock submissions while stopping retry storms from draining battery/data/Supabase quotas.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P1` • **Lens:** `L2`, `L10`, `L5`, `L8` • **User Impact:** `High` • **Effort:** `M (2–3 files)` • **Action:** `Fix`

#### [AUD-W1D-003] `PWAUpdateManager` Leaked Timer/Listener & Unsafe Mid-Exam Force-Reload (`AUD-W1A-002` Handoff)
- **1. Exact Location:** `src/components/common/PWAUpdateManager.tsx` (`L10–L54`), overlapping `src/hooks/useAppVisibilityReawakening.ts` (`L36–L47`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) Inside `onRegisteredSW`, `setInterval(..., 1h)` (`L17–L21`) and `document.addEventListener('visibilitychange', ...)` (`L24–L28`) are never stored or cleaned up on unmount; (b) `r.update()` calls have no `.catch()` (unhandled rejections offline); (c) `needRefresh` (`L10`) is unused; (d) clicking `"Update Now"` (`L40`) calls `updateServiceWorker(true)` blindly with no guard against active `/exam/*` or `/quiz/session/*` CBT routes and no coordination with evicted-chunk recovery (`AUD-W1A-002`, `AUD-W1B-003`); (e) duplicates the 5-minute `reg.update()` `visibilitychange` poller in `useAppVisibilityReawakening.ts:36–47`.
- **3. Technical Root Cause:** Quick `vite-plugin-pwa` integration registered side effects inside `onRegisteredSW` rather than a managed `useEffect` hook with one canonical update scheduler.
- **4. Original Rationale & Invariant Cross-Ref:** Cross-wave handoff from `AUD-W1A-002` & `AUD-W1B-003` (GH Pages prompt/evicted lazy-chunk 404 risk).
- **5. Pros & Cons (Keep vs Change):** Keep = duplicate polling under remounts/StrictMode, unhandled offline promise rejections, and a student tapping `"Update Now"` mid-mock risks losing in-memory exam state or hitting stale chunk errors. Change = move interval/listener into a single cleaned-up `useEffect` (remove duplicate poller in `useAppVisibilityReawakening`), catch `r.update()` errors, defer reload prompt/force-reload while on `/exam/*` or `/quiz/session/*` (mirroring `SystemOpsAndAnnouncementsGate`), and coordinate with `vite:preloadError`.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Ensures zero accidental mid-exam reloads on live timed mocks while keeping GH Pages PWA updates clean and battery-friendly.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P1` • **Lens:** `L2`, `L10`, `L1`, `L7` • **User Impact:** `High` • **Effort:** `S (2 files)` • **Action:** `Fix`

#### [AUD-W1D-004] `useAppConfigStore` Tier-1 Write Mirrors, Incomplete Sign-Out Clear & Version-Tie Bug (`AUD-W1C-005` Handoff)
- **1. Exact Location:** `src/stores/useAppConfigStore.ts` (`L87–L96`, `L249–L262`, `L282–L290`, `L293–L369`, `L548–L571`).
- **2. What Is Broken / Risky / Missing / Clutter:** **Verified OK:** `subscribeRealtime` uses a module-level `activeRealtimeChannel` singleton, removes prior channels before re-subscribing, returns a cleanup closure, and `AuthContext.tsx:443–463` invokes it on auth/sign-out changes (minor concurrent double-call race). **Real gaps:** (a) `updateOnboardingConfig` (`L548–L558`) and `updateLiveTalkConfig` (`L560–L571`) still best-effort mirror writes into Tier-1 `app_ui_config` (`DEC-0109` drift); (b) `initializeRuntimeConfig` (`L249–L262`) mirrors `live_talk`/`onboarding` into in-memory `state.config`, while **`clearRuntimeConfigOnSignOut()` (`L282–L290`) does not reset those mirrored fields on `state.config`**; (c) `isRemoteNewer` (`L95`) returns `true` whenever `remote.updated_at !== local.updated_at` on tied versions (clock/rollback ambiguity); (d) catch blocks in `updateConfig`/`updateRuntimeConfig` fire unawaited `initialize()` without handling errors.
- **3. Technical Root Cause:** Transitional backward-compatibility mirrors kept for pre-`v1.0.393.1` APKs were never sunset once Tier-2 `app_runtime_config` shipped.
- **4. Original Rationale & Invariant Cross-Ref:** Cross-wave check for `AUD-W1C-005` and `DEC-0109` (3-tier least-privilege config split).
- **5. Pros & Cons (Keep vs Change):** Keep = pre-`v1.0.393.1` APKs continue reading old fields, at the cost of Tier-1 leakage, stale post-signout in-memory config, and extra DB write amplification. Change = clear mirrored Tier-1 fields in `clearRuntimeConfigOnSignOut()`, compare parsed timestamps (`Date.parse(remote) > Date.parse(local)`) in `isRemoteNewer()`, and set a sunset date to drop Tier-1 `liveTalk`/`onboarding` writes once minimum APK `versionCode >= 58` is enforced.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Keeps admin config updates deterministic and completes least-privilege Tier-1/Tier-2 separation once legacy APK versions phase out.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L4`, `L3`, `L8` • **User Impact:** `Medium` • **Effort:** `S (1 file)` • **Action:** `Fix`

#### [AUD-W1D-005] `mediaUploadService` Missing Size/MIME/Timeout/Abort Guards & Unguarded `JSON.parse`
- **1. Exact Location:** `src/services/mediaUploadService.ts` (`L20–L75`).
- **2. What Is Broken / Risky / Missing / Clutter:** Direct unsigned Cloudinary `XMLHttpRequest` (`6` callers across Reels/Admin) has: (a) **no client-side max file size or MIME allowlist check**; (b) **no `xhr.timeout`** (hangs indefinitely on stalled mobile towers); (c) **no `AbortSignal` / cancel callback** (orphaned uploads after navigation/unmount); (d) **unguarded `JSON.parse(xhr.responseText)`** on 2xx responses (`L55`), throwing uncaught inside `onload` rather than rejecting the Promise; (e) unsigned `VITE_CLOUDINARY_UPLOAD_PRESET` relies solely on dashboard limits against abuse/quota exhaustion (and `android-build.yml` omits `VITE_CLOUDINARY_*`, `AUD-W1A-003`).
- **3. Technical Root Cause:** Minimal XHR wrapper built for upload progress bar without defensive mobile-network or quota-protection guards.
- **4. Original Rationale & Invariant Cross-Ref:** Cross-refs `AUD-W1A-003` (missing APK env vars) and Cloudinary free-tier limits (`L5`).
- **5. Pros & Cons (Keep vs Change):** Keep = giant accidental video/image uploads waste free-tier Cloudinary quota/student mobile data and hang forever on 2G/3G drops. Change = enforce MIME + size caps per `resourceType`, add `xhr.timeout` + optional `AbortSignal`, wrap `JSON.parse` in `try/catch` rejecting cleanly, and verify signed/restricted presets in `W8`/`W9B`.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Saves both student prepaid data and MindFlow's Cloudinary free tier while ensuring uploads fail cleanly instead of spinning forever on weak networks.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L4`, `L2`, `L5`, `L9` • **User Impact:** `Medium` • **Effort:** `S (1 file)` • **Action:** `Fix`

#### [AUD-W1D-006] `HydrationDebugger` Production Exposure & A11y Violations (`AUD-W1B-011` Handoff)
- **1. Exact Location:** `src/components/debug/HydrationDebugger.tsx` (`L8–L106`), `src/stores/useDebugStore.ts` (`L18–L31`), `src/layouts/MainLayout.tsx` (`L635`).
- **2. What Is Broken / Risky / Missing / Clutter:** **`useDebugStore` RAM check OK** — properly capped at `100` events (`.slice(-100)`). **Real issues:** (a) `HydrationDebugger` renders unconditionally in production with no `import.meta.env.DEV` or admin-role guard at `z-[100000]`; (b) displays and copies raw `user.id`, `avatar_url`, and the 100-event timeline (without `piiScrubber.ts`); (c) 3 icon `<button>` controls (`L44–L46`) lack `type="button"`, `aria-label`, and `>=44x44px` touch targets; (d) `useDebugStore.ts:24` uses `Math.random().toString(36).substring(7)` (short collision-prone IDs).
- **3. Technical Root Cause:** Temporary avatar hydration diagnostic left mounted in `MainLayout` after debugging completed.
- **4. Original Rationale & Invariant Cross-Ref:** Resolves `AUD-W1B-011` cross-wave handoff; Constitution Section 0.3 (`44px` + a11y).
- **5. Pros & Cons (Keep vs Change):** Keep = unnecessary production bundle weight, z-index overlay, and PII diagnostic exposure. Change = lazy-mount strictly under `import.meta.env.DEV` (or remove completely if no longer needed), add `type="button"` / `aria-label` / `44px` if kept for dev, and use a monotonic counter for event IDs.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Removes debug clutter from student APKs and shrinks the eager `MainLayout` entry chunk (`AUD-W1B-001`).
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L4`, `L8`, `L1`, `L7` • **User Impact:** `Low–Medium` • **Effort:** `S (2–3 files)` • **Action:** `Remove` / `Fix`

#### [AUD-W1D-007] `usePushNotifications` Unsafe `process.env` Fallback & Raw Table Strings (`AUD-W1A-011` Handoff)
- **1. Exact Location:** `src/features/notifications/hooks/usePushNotifications.ts` (`L8`, `L39–L57`, `L103–L118`, `L179–L184`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) Line `8` reads `import.meta.env.VITE_VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY` — in pure Vite browser runtime without a Node `process` shim, missing `VITE_VAPID_PUBLIC_KEY` evaluates the RHS and throws `ReferenceError` at module import time; (b) lines `39`, `51`, `180` reference raw `'push_subscriptions'` and `'notification_preferences'` table strings bypassing `DB_TABLES` (`DEC-0018`); (c) `checkSubscription` (`L103–L118`) re-upserts the subscription on every `user` change / mount with no session dedup.
- **3. Technical Root Cause:** Legacy CRA/Node env fallback and pre-`DB_TABLES` Supabase queries persisted after migration to Vite + `dbTables.ts`.
- **4. Original Rationale & Invariant Cross-Ref:** Resolves `AUD-W1A-011` VAPID SSOT handoff and `DEC-0018` (`DB_TABLES` SSOT).
- **5. Pros & Cons (Keep vs Change):** Keep = builds missing `VITE_VAPID_PUBLIC_KEY` can crash importing modules instead of degrading gracefully, and redundant upserts add unnecessary free-tier DB writes. Change = move `VAPID_PUBLIC_KEY` into `src/config/environment.ts` (`import.meta.env` only, `null`-safe), register tables in `DB_TABLES`, and dedup `checkSubscription` upsert per session/endpoint.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Prevents hard crashes when push isn't configured (e.g., previews/forks) and cuts unnecessary Supabase write noise.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L2`, `L8`, `L10`, `L5` • **User Impact:** `Medium` • **Effort:** `S (2 files)` • **Action:** `Fix`

#### [AUD-W1D-008] `useSettingsStore` Chrome Desync, `useAppVisibilityReawakening` & `Fireballs` Leaks
- **1. Exact Location:** `src/stores/useSettingsStore.ts` (`L104–L119`, `L125–L131`, `L163–L183`), `src/hooks/useAppVisibilityReawakening.ts` (`L53–L58`, `L99–L116`), `src/components/Background/Fireballs.tsx` (`L48–L215`); companion minor notes: `usePDFGenerator.ts`/`useJSONDownloader.ts`, `FlashcardSidePanel.tsx:119,127`.
- **2. What Is Broken / Risky / Missing / Clutter:** (a) `useSettingsStore`: `onRehydrateStorage` never calls `syncSystemThemeChrome(state.isDarkMode)` (stale light Android `StatusBar` / `<meta theme-color>` on cold boot in dark mode); `transition.ready.then(...)` (`L104`) lacks `.catch()` (unhandled rejection if View Transition is aborted); `toggleHaptics` (`L128`) bypasses `src/lib/haptics.ts`; `migrate` (`L178–L181`) reads `localStorage` without `try/catch`. (b) `useAppVisibilityReawakening`: uncleaned `setTimeout(..., 3000)` (`L53`) and async `capListener` leak if unmounted before `.then()` resolves (`L99–L108`). (c) `Fireballs.tsx` (eagerly imported by `AppLayout.tsx:5`): ignores `prefers-reduced-motion`, omits DPR clamping, never pauses when tab is hidden, and runs `ctx.shadowBlur = 15` every frame on 10 radial gradients. (d) Minor: `usePDFGenerator`/`useJSONDownloader` omit blob-URL revocation helper (stale `"simulated delay"` JSDoc on `useJSONDownloader:16`), and `FlashcardSidePanel.tsx:119,127` uses unguarded `localStorage`.
- **3. Technical Root Cause:** Independent lifecycle/WebView hardenings landed in newer modules (`haptics.ts`, `NativeDialog`, `BrandSpinner`) without backporting to older stores/hooks/effects.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0008` (native Android feel/chrome), `DEC-0007` (graceful View Transition fallbacks), Constitution low-end RAM/battery budget.
- **5. Pros & Cons (Keep vs Change):** Keep = flashing status bars, console unhandled rejections, background listener leaks, and unnecessary GPU drain when animations are toggled on. Change = call `syncSystemThemeChrome` on rehydrate, add `.catch()` + `try/catch`, route haptics via `haptics.ts`, track `isActive` + clear `3s` timer in `useAppVisibilityReawakening`, and add reduced-motion + hidden-tab pause (+ remove `shadowBlur`) in `Fireballs.tsx` (or retire `Fireballs` in `W10` after `AUD-W1B-001` review).
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Preserves battery, avoids GPU jank on budget Android phones (₹7k–₹12k), and eliminates cold-boot dark-mode chrome flashes.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L2`, `L7`, `L10`, `L1` • **User Impact:** `Medium` • **Effort:** `S–M (3–5 files)` • **Action:** `Fix`

#### [AUD-W1D-009] Dead Archive & Orphaned Hooks / Assets Inventory (`~653` LOC + `76.1 KB`)
- **1. Exact Location:** `src/archive/legacy-landing-page/LandingPage.tsx` (`455`L), `src/assets/aalok.jpg` (`75.6 KB`), `src/components/common/InstallPwaModal.tsx` (`74`L), `src/assets/default-avatar.svg` (`500 B`), `src/hooks/useSound.ts` (`48`L), `src/hooks/useTimer.ts` (`43`L), `src/hooks/useLocalStorageState.ts` (`33`L); see Section 4 table for `1`-caller items.
- **2. What Is Broken / Risky / Missing / Clutter:** `7` files are completely dead or only kept alive by `src/archive/legacy-landing-page/`. Even though `archive/` is excluded from runtime imports, keeping it in `src/` inflates TypeScript/grep/audit surface and keeps `InstallPwaModal.tsx` + `aalok.jpg` looking alive.
- **3. Technical Root Cause:** Legacy pre-"Single Door" landing page and superseded hooks (`useSound`, `useTimer`, `useLocalStorageState`) were retained for hypothetical future reuse (`README.md`) without removing orphaned dependents.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0006` (root `/` is dedicated auth portal — marketing site moved out of app scope).
- **5. Pros & Cons (Keep vs Change):** Keep = zero runtime impact today (tree-shaken), but ongoing grep/TSC/security noise and stale `76.1 KB` binary in repo history. Change = approve removal of these `7` pure-dead items in Gen 4 (`git log` preserves history if a marketing site is built later); keep `useNotification.ts` shim until callers migrate in a dedicated sweep.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Leaner, easier-to-maintain codebase with fewer false positives for a solo founder (zero student-facing risk).
- **7. Severity, Impact & Recommended Action:** **Severity:** `P3` • **Lens:** `L8`, `L5`, `L1` • **User Impact:** `None` • **Effort:** `S (7 deletions, user-approved)` • **Action:** `Remove`

#### [AUD-W1D-010] Shared Primitives Strengths (`Keep`) & Minor Privacy/A11y/Console Drift
- **1. Exact Location:** `src/utils/avatar.ts` (`L16, L62`), `src/stores/useRecoveryStore.ts` (`L34, L44`), `src/stores/useNotificationStore.ts` (`L45`), `src/hooks/useScrollDirection.ts` (`L53`), `src/components/common/SystemOpsAndAnnouncementsGate.tsx` (`L217`); `Keep` set listed below.
- **2. What Is Broken / Risky / Missing / Clutter:** Minor issues: (a) `avatar.ts:16` encodes raw `user.email` or `full_name` as the query-string `seed` sent to external `api.dicebear.com` (minor DPDP data-leakage nit — **handoff to `W2`**; use hashed/opaque `user.id` or inline SVG initials instead); (b) `useRecoveryStore` logs unconditionally to prod console (`L34, L44`); (c) `useNotificationStore` uses `Math.random` toast IDs; (d) `useScrollDirection.ts:53` re-binds the scroll listener on every direction flip (use a ref); (e) `SystemOpsAndAnnouncementsGate.tsx:217` defines a local `isInternalRoute` duplicating `useHardwareBackButton.ts`'s `isSafeInternalPath` — consolidate under `AUD-W1C-004`'s canonical `sanitizeInternalRoute`.
- **3. Technical Root Cause:** Incremental organic polish left tiny duplication and non-dev console logs alongside otherwise mature shared primitives.
- **4. Original Rationale & Invariant Cross-Ref:** Strong **`Keep`** primitives verified in W1D: `NativeDialog` (`90` callers), `ConfirmDialog` (`38`), `KeyboardAwareBottomBar` (`13`), `MarkdownRenderer` (`23`, `DEC-0083`/`DEC-0094`), `SwipeableTabViewport` (`6`), `ToastContainer`, `SystemOpsAndAnnouncementsGate`, `useHardwareBackButton` (`16`, `DEC-0002`), `MindFlowAiIcon` (`11`, `DEC-0095`), `clipboard.ts` (`29`), `yieldToMain.ts` (`7`), `useIntentPrefetch.ts`, `user.ts`, `html.ts`, `platform.ts`, `useExamContextStore` (`25`), `useLayoutStore` (`12`), `AnchoredPopover`/`InfoHintPopover`/`InfoTooltip` (`DEC-0007`).
- **5. Pros & Cons (Keep vs Change):** Low urgency — bundle small cleanup items into adjacent Gen 4 PRs, especially replacing raw email seeds in `avatar.ts` during the `W2` DPDP hardening wave.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Keeps MindFlow's genuinely strong native-feel core intact while removing tiny privacy/console rough edges with near-zero effort.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P3` • **Lens:** `L7`, `L8`, `L3`, `L1` • **User Impact:** `Low` • **Effort:** `S` • **Action:** `Keep` / `Simplify`

---

## 6. Wave `W1` Completion Rollup (`W1A`–`W1D` — Platform Core & Shared Foundations)

| Sub-Wave | Scope | `P0` | `P1` | `P2` | `P3` | Total |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **`W1A`** | Build, CSP, Workbox PWA, CI/CD & Android Native Core | `0` | `2` | `6` | `3` | `11` |
| **`W1B`** | Bootstrap Entry, CSS, Routing, Providers, Shell & Intro Engine | `0` | `4` | `5` | `2` | `11` |
| **`W1C`** | Offline `MindFlowDB` v15, `syncService`, Supabase, Nav & Config | `0` | `4` | `5` | `3` | `12` |
| **`W1D`** | Stores, Hooks, Shared UI Components, Utils, Services & Archive | `0` | `3` | `5` | `2` | `10` |
| **`W1` Total** | **All Platform Core & Shared Infrastructure** | **`0`** | **`13`** | **`21`** | **`10`** | **`44`** |

**Top 5 `W1` Priorities Entering Gen 4 (`v1.0.394+`):**
1. **Security & Auth Surface:** Harden prod CSP (`AUD-W1A-001`), close unhandled `RouteAccessType` fail-open & add canonical `sanitizeInternalRoute` (`AUD-W1C-004`, `AUD-W1B-004`), redact PKCE/`token_hash` logs + guard `sessionStorage` (`AUD-W1D-001`), restrict Tier 1–3 config DB grants & finish Tier-1 mirror sunset (`AUD-W1C-005`, `AUD-W1D-004`).
2. **Offline / Sync Reliability:** Restore or delete `deleteQuizHistory` (`AUD-W1C-001`), fix `syncOnLogin` errors/bounds + add `useSyncStore` cap & retry metadata (`AUD-W1C-003`, `AUD-W1D-002`), complete 15-store shared-device sign-out wipe (`AUD-W1C-002`), singleton `openDB()` (`AUD-W1C-006`).
3. **PWA / APK Resilience:** Coordinate `PWAUpdateManager` + `vite:preloadError` + mid-exam defer (`AUD-W1A-002`, `AUD-W1B-003`, `AUD-W1D-003`), add `VITE_CLOUDINARY_*` to `android-build.yml` (`AUD-W1A-003`), harden `mediaUploadService` (`AUD-W1D-005`), remove `process.env` in `usePushNotifications` (`AUD-W1D-007`).
4. **Bundle, Free-Tier & Scale:** Trim eager `774.93 KiB` entry chunk (`AUD-W1B-001`), replace always-on `global_presence` channel (`AUD-W1B-002`), batch `telemetryService` with `piiScrubber.ts` (`AUD-W1C-008`).
5. **Quick Clutter / Dead-Code Cuts (Pending User Approval in `W10`):** Delete `7` pure-dead `W1D` files (`~653` LOC + `76.1 KB`), `public/images/Temp`, `rehype-raw`, `HydrationDebugger` from prod, and duplicate `isInternalRoute` helpers.

**Wave `W1` is now `100% DONE` — Ready for Wave `W2` (`Step 4`: Auth, Identity, Onboarding, Profile, Settings, Notifications & India DPDP / Legal Compliance).**
