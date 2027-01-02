# Gen 3 Audit Report — Wave `W1C` (`Step 3C`): Offline `MindFlowDB` v15, `syncService`, Supabase, Navigation & Config/Types

- **Date:** `2027-01-02` (IST)
- **Mode:** Read-Only, Docs-Only, Lean Single-Chat (`0` code/DB edits, `0` version bumps, `0` parallel subagents)
- **Baseline Code Version:** `v1.0.393.24` (`android/app/build.gradle`: `versionCode 58`, `versionName "1.56"`)
- **Pre-Captured Metrics Reused:** `docs/audit/gen3/00_FINDINGS_INDEX.md` Section 2 (`178.53 MB` / `500 MB` DB, `25` users, `app_ui_config` `v11` `intro.active: "ripple"`, `has_livetalk_in_ui_config: true`, `has_onboarding_in_ui_config: true`, `app_runtime_config` `v2`, `app_feature_flags` `6` rows, `SEED-W1-002`, `SEED-W1-009`) — `dist/` & live DB NOT re-queried.
- **Findings Summary:** **`0` `P0`** • **`4` `P1`** • **`5` `P2`** • **`3` `P3`** (`12` total; `SEED-W1-002` & `SEED-W1-009` promoted; `AUD-W1A-002`, `AUD-W1B-004`, `AUD-W1B-006` handoffs verified)

---

## 1. File Coverage Checklist (`W1C` Scope)

| File / Group | Lines | Mode | Status / Notes |
| :--- | :---: | :---: | :--- |
| `src/lib/db.ts` | `39`L | Full-read | Clean facade over 4 modular store files (`DEC-0053`, `DEC-0018`) |
| `src/lib/db/indexedDbCore.ts` | `110`L | Full-read | All `15` `MindFlowDB` v15 stores declared; `openDB()` leaks connections (no singleton/close/`onblocked`/`onversionchange`) |
| `src/lib/db/quizAndHistoryStores.ts` | `470`L | Full-read (sliced) | CRUD + batch bookmark seed + stale active session prune; each call opens a fresh `IDBDatabase` |
| `src/lib/db/vocabAndChatStores.ts` | `538`L | Full-read (sliced) | Mode clears have schema drift (`is_read` vs `known_ows`/`masteryLevel`) and missing `tx.onerror` rejects on metadata cache clears |
| `src/lib/db/syncMetadataCache.ts` | `162`L | Full-read | `enforceStorageQuota` misses `quiz_metadata_cache`; `clearAllUserData` clears only 2 `sync_metadata` prefixes |
| `src/lib/syncService.ts` | `1,056`L | Targeted (5 slices + grep) | Confirms `SEED-W1-002` (`L344–L356`), unbounded `syncOnLogin` `.select("*")`, ignored errors, poison-pill `processEventQueue` retries, raw table names |
| `src/lib/queryClient.ts` | `46`L | Full-read | Dev-gated query logs; attaches `window.__queryClient` unconditionally in production |
| `src/lib/supabase.ts` | `131`L | Full-read | Hard mutex timeouts (`1500/3500/6000ms`), `Lock broken` recovery retry; underlying GoTrue promise not aborted |
| `src/lib/fetchWithTimeout.ts` | `189`L | Full-read | Good offline short-circuit & email/AI/upload timeouts; listener leak in `AbortSignal.any` fallback, retries any `TypeError`, prod Storage URL log |
| `src/lib/runtimeConfig.ts` | `6`L | Full-read | Clean thin wrapper around `ENV` |
| `src/lib/haptics.ts` | `78`L | Full-read | Clean Android `VIBRATE` OEM workaround + web fallback (`Keep`) |
| `src/lib/nativeScreenSecurity.ts` | `40`L | Full-read | Clean lazy `registerPlugin` per `DEC-0048` (`Keep`) |
| `src/lib/touchScrollGuard.ts` | `80`L | Full-read | Clean SSOT dual-axis scroll guard per `DEC-0094` (`Keep`) |
| `src/lib/navigation/*` (`10` files) | `436`L | Full-read | Unhandled `RouteAccessType` enum members, raw `search`/`hash` telemetry, unvalidated `IntentPolicy`, unused import, unguarded storage, unhandled `startViewTransition` |
| `src/lib/performance/*` (`2` files) | `92`L | Full-read | Clean Constitution Sec 8 SLA tracker |
| `src/lib/recovery/*` (`2` files) | `171`L | Full-read | Circuit breaker + single-flight lock; `performRecovery` doesn't call `refreshSession()`, uncleaned `2000ms` timer |
| `src/lib/security/piiScrubber.ts` | `17`L | Full-read | Good JWT/email/IN-phone/ID regex redactor — not reused by `telemetryService.ts` |
| `src/lib/state/stateOwnershipRegistry.ts` | `149`L | Full-read | Omits `useAppConfigStore`/`useSyncStore`/`useSettingsStore`/`usePresenceStore`; `assertStateConsumer` has 1 caller |
| `src/lib/telemetry/*` (`4` files) | `253`L | Full-read | Unbatched direct Supabase `analytics_events` inserts, shallow key filter, unfiltered `referrer` |
| `src/lib/tools/*` (`4` files) | `639`L | Full-read (`downloadHelper`, `stego`) + grep | `downloadHelper` leaks string-Blob object URLs; 3 novelty tools (`629` raw LOC) only serve `src/features/tools/ascii-art/*` |
| `src/config/*` (`10` non-test files) | `1,114`L | Full-read (except `remoteConfigSchema` sliced) | `storage.ts` `'MindflowDB'` case bug, `app.ts` placeholders, `permissions.ts` `'guest'` role, `features.ts` drift, `environment.ts` hardcoded worker subdomain, `dbTables.ts` dup alias |
| `src/constants/*` (`2` files) | `47`L | Full-read | `config.ts` duplicates `STORAGE_KEYS` & says `'MindFlow Quiz'`; `legal.ts` clean (`v2.1`, DPDP) |
| `src/types/*` (`3` files) | `368`L | Full-read | `quizV4.ts` clean v4 contract; `models.ts` carries unused legacy `User`/`QuizAttempt` interfaces; `mammoth.d.ts` clean |
| Cross-ref checks (`AuthContext.tsx`, `mockCacheAndSync.ts`, `useAppConfigStore.ts`, `vite.config.ts`) | Targeted | Targeted slices + grep | Verified sign-out wipe across all 15 IDB stores, `VITE_APP_VERSION` define (`vite.config.ts:231`), and `IntroEngine` Frame-0 cache hydration |

---

## 2. 10-Lens Scorecard (`W1C`)

| Lens | Score | Key Basis |
| :--- | :---: | :--- |
| **`L1` UI/UX & Aspirant Value** | **B** | Zero-latency `MindFlowDB` v15 offline hydration (`DEC-0004`) and `touchScrollGuard`/`haptics` are strong; broken `deleteQuizHistory`, silent `syncOnLogin` errors, and `SupportPage` placeholder email fallback hurt trust. |
| **`L2` Performance, Offline & Errors** | **C+** | `openDB()` leaks connections per call; `syncOnLogin` pulls 5 unbounded tables with `select("*")` and swallows errors; `processEventQueue` loops forever on poison-pill 4xx events; `fetchWithTimeout` retries any `TypeError`; `downloadHelper` leaks object URLs. |
| **`L3` Legal, Protocol & Compliance** | **B-** | `legal.ts` pins DPDP terms `v2.1` cleanly; shared-device sign-out leaves `lifetime_progress_analytics_v1_*` and admin analytics in `sync_metadata`; `page_viewed` emits raw `search`/`hash` and `telemetryService` skips `piiScrubber.ts`. |
| **`L4` Security & Hack Resistance** | **C+** | `RouteAccessType.EMAIL_VERIFIED`/`PREMIUM`/`EXPERIMENTAL` silently allow access in `NavigationManager`; `IntentPolicy` lacks `sanitizeInternalRoute`; `SEED-W1-009` broad DB grants + `liveTalk` still read/written in Tier 1 `app_ui_config`. |
| **`L5` Free-Tier, Modularity & Scale** | **C** | Unbatched `telemetryService` inserts directly into `public.analytics_events` (`178.53 MB` / `500 MB` DB with `25` users); unbounded `syncOnLogin` pulls and infinite poison-pill queue retries waste egress & mobile data. |
| **`L6` Exam Authenticity & Content** | **B+** | `quizV4.ts` relational-SSOT contract, `DB_TABLES`/`DB_RPCS` discipline, `nativeScreenSecurity`, and `touchScrollGuard` (`DEC-0094`) solidly support BPSC/TCS/Eduquity exam integrity. |
| **`L7` Accessibility & Low-End RAM** | **B** | `haptics.ts` respects `isHapticEnabled` and `viewTransition.ts` respects `prefers-reduced-motion`; unclosed IDB connections, leaked object URLs, and unbatched telemetry add background RAM/radio churn on budget Android devices. |
| **`L8` Maintainability & Data Integrity** | **C** | `SEED-W1-002` unclosed JSDoc swallowed `deleteQuizHistory`; `MindflowDB` case bug in `storage.ts`; duplicate `STORAGE_KEYS` & `APP_NAME`; `'guest'` role literal (`DEC-0006` conflict); `629` LOC novelty tools in `src/lib/tools/`; raw table strings bypassing `dbTables.ts`. |
| **`L9` Solo-Founder Zero-Ops** | **B-** | `RecoveryManager` circuit breaker and `remoteConfigSchema` validation help self-healing; however legacy Tier 1/Tier 2 config mirroring (`liveTalk`, `onboarding`, `upi_id` comment) and `features.ts` drift create maintenance confusion. |
| **`L10` Web ↔ PWA ↔ APK Compat** | **B** | `supabase.ts`, `fetchWithTimeout.ts`, `haptics.ts`, and `nativeScreenSecurity.ts` handle Android WebView wake/lock quirks well; missing `onblocked`/`onversionchange` on `openDB()`, tight `3.5s` auth timeout on rural 3G, and `AbortSignal.any` listener leak need hardening. |

---

## 3. All `15` `MindFlowDB` v15 Stores — Shared-Device Sign-Out Wipe Matrix

| # | Object Store (`indexedDbCore.ts`) | Contains User/Admin Data? | Cleared by `clearAllUserData()` / `AuthContext`? | Verdict |
| :---: | :--- | :---: | :---: | :--- |
| 1 | `saved_quizzes` | Yes | Yes (`clearSavedQuizzes`) | OK |
| 2 | `quiz_history` | Yes | Yes (`clearHistory`) | OK |
| 3 | `global_bookmarks` | Yes | Yes (`clearBookmarks`) | OK |
| 4 | `synonym_interactions` | Yes | Yes (`clearSynonymInteractions`) | OK |
| 5 | `chat_conversations` | Yes | Yes (`clearChatData`) | OK |
| 6 | `chat_messages` | Yes | Yes (`clearChatData`) | OK |
| 7 | `active_test_session` | Yes | Yes (`clearActiveSessions`) | OK |
| 8 | `ows_interactions` | Yes | Yes (`clearOWSInteractions`) | OK |
| 9 | `idiom_interactions` | Yes | Yes (`clearIdiomInteractions`) | OK |
| 10 | `custom_quiz_banks` | Yes | Yes (`clearCustomBanks`) | OK |
| 11 | `sync_metadata` | **Mixed (User + Admin + Public)** | **Partial** (`fsrs_mastery_twin_v1_`, `user_mastery_cache_v1_`, + `MOCK_*` via `clearPreparedMockTestsCache`) | **GAP (`AUD-W1C-002`)** — misses `lifetime_progress_analytics_v1_*`, `admin_mock_test_analytics_v1:*`, admin CMS catalog keys |
| 12 | `idiom_metadata_cache` | No (public vocab) | No (quota-evicted >80%) | OK |
| 13 | `quiz_metadata_cache` | No (public taxonomy) | No (NOT in `enforceStorageQuota`) | Minor (`AUD-W1C-002`) |
| 14 | `ows_metadata_cache` | No (public vocab) | No (quota-evicted >80%) | OK |
| 15 | `synonym_metadata_cache` | No (public vocab) | No (quota-evicted >80%) | OK |

---

## 4. Verified Seed & Cross-Wave Handoff Table

| Ref ID | Promoted / Verified Card | Verdict |
| :--- | :---: | :--- |
| `SEED-W1-002` | `AUD-W1C-001` | **CONFIRMED (`P1`)** — Unclosed JSDoc at `src/lib/syncService.ts:344–356` swallows `deleteQuizHistory` body (`0` current callers). |
| `SEED-W1-009` | `AUD-W1C-005` | **CONFIRMED (`P2`)** — Reused `00_FINDINGS_INDEX.md` Sec 2 grants & `v11` drift; confirmed live `src/` code still writes/reads `liveTalk` on Tier 1 `app_ui_config`. |
| `AUD-W1A-002` (handoff) | `AUD-W1C-002` | **CONFIRMED (`P1`)** — `sync_metadata` retains user lifetime progress & admin analytics across sign-out/account-switch; SW `controller`-only purge remains tracked under `AUD-W1A-002`. |
| `AUD-W1B-004` (handoff) | `AUD-W1C-004` | **CONFIRMED (`P1`)** — No `sanitizeInternalRoute` helper exists; `INTERNAL_ROUTE_RE` already lives in `src/config/remoteConfigSchema.ts:305` — canonical home should be `src/lib/navigation/utils/sanitizeInternalRoute.ts`. |
| `AUD-W1B-006` (handoff) | `AUD-W1C-011` | **VERIFIED (`P3`)** — `useAppConfigStore` synchronously reads `localStorage` (`mindflow_app_ui_config`) at module load before `IntroEngine` Frame-0 read (warm boot OK); cold/fresh installs still fall back to legacy `DEFAULT_CONFIG.intro.active: 'blue'`. |

---

## 5. Standardized 7-Field Finding Cards (`AUD-W1C-001..012`)

#### [AUD-W1C-001] Unclosed JSDoc Swallows `deleteQuizHistory` Body (`SEED-W1-002`)
- **1. Exact Location:** `src/lib/syncService.ts` (`L344–L356`, orphaned comment `L371–L373`, inconsistent return `L290–L295`).
- **2. What Is Broken / Risky / Missing / Clutter:** An unclosed `/**` JSDoc comment on `L344` swallows the commented header and entire `deleteQuizHistory` body (`supabase.from(DB_TABLES.QUIZ.SESSION_RESULTS).delete().eq('user_id', userId)`) until the `*/` closing tag on `L356`. `L371–L373` also leaves an orphaned `Removes a bookmark from Supabase.` JSDoc above `pushSynonymInteraction`, and `pushSavedQuiz` returns `false` on error (`L295`) vs `undefined` on success (`L299`). Currently `0` active callers reference `deleteQuizHistory`.
- **3. Technical Root Cause:** Incomplete manual edit left `/**` without a closing `*/` and commented out only the closing brace `// }`, silently turning executable TypeScript code into a block comment so `tsc` never flagged it.
- **4. Original Rationale & Invariant Cross-Ref:** Promoted from `SEED-W1-002` (`00_FINDINGS_INDEX.md` Section 3).
- **5. Pros & Cons (Keep vs Change):** Keep = dead broken code waiting to confuse future "Reset History" wiring. Change = either restore `deleteQuizHistory(userId: string)` cleanly (if needed for DPDP/reset flows) or remove the dead comment block, delete orphaned JSDoc at `L371–L373`, and standardize `pushSavedQuiz` boolean return. Zero runtime regression risk.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Restore or delete explicitly and add a unit test if kept, so DPDP / account-reset features never silently fail to delete cloud quiz history.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P1` • **Lens:** `L8`, `L1`, `L2` • **User Impact:** `Medium (latent data-wipe trap)` • **Effort:** `S (1 file)` • **Action:** `Fix`

#### [AUD-W1C-002] Incomplete Shared-Device Sign-Out Wipe in `MindFlowDB.sync_metadata`
- **1. Exact Location:** `src/lib/db/syncMetadataCache.ts` (`L168–L181`), `src/features/quiz/hooks/usePerformanceAnalytics.ts` (`L106, L1027`), `src/features/admin/test-series/api/cmsCacheAndConstants.ts` (`L30, L328`), `src/features/admin/test-series/api/adminMockAnalyticsApi.ts` (`L824`).
- **2. What Is Broken / Risky / Missing / Clutter:** `clearAllUserData()` wipes 10 user stores cleanly, plus only 2 prefixes in `sync_metadata` (`fsrs_mastery_twin_v1_`, `user_mastery_cache_v1_`), while `AuthContext` also calls `clearPreparedMockTestsCache()` for `MOCK_*` keys. However, three user/admin caches persisted in `sync_metadata` are **never** cleared on sign-out or account-switch: (a) `lifetime_progress_analytics_v1_${userId}`, (b) `admin_mock_test_analytics_v1:${testId}`, and (c) admin CMS catalog IDB caches. Additionally, `enforceStorageQuota()` (`L148–L152`) evicts the 3 vocab metadata caches at >80% quota but forgets `quiz_metadata_cache`.
- **3. Technical Root Cause:** New feature SWR caches wrote directly into the shared `sync_metadata` store using ad-hoc prefixes without registering them in `clearAllUserData()`.
- **4. Original Rationale & Invariant Cross-Ref:** Cross-wave check from `AUD-W1A-002` and `DEC-0004` / `DEC-0018` (preserve store names, isolate accounts on shared phones).
- **5. Pros & Cons (Keep vs Change):** Keep = next user on a shared family phone / cyber-cafe browser retains prior user's lifetime progress & admin-only analytics in IndexedDB (privacy/DPDP leak). Change = centralize all user/admin `sync_metadata` prefixes in a registry array (e.g., `USER_SCOPED_CACHE_PREFIXES`) consumed by `clearAllUserData()`, while preserving public refillable metadata caches (`quiz_metadata_sync`, vocab metadata). Add `quiz_metadata_cache` to >80% quota fallback eviction.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Critical for Indian aspirants sharing Android phones with siblings/coaching centers — zero extra network cost while preventing cross-account/admin cache leaks.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P1` • **Lens:** `L4`, `L3`, `L10` • **User Impact:** `High` • **Effort:** `S (2–3 files)` • **Action:** `Fix`

#### [AUD-W1C-003] `syncOnLogin` Unbounded Pulls, Ignored Errors & `processEventQueue` Poison-Pill Loops
- **1. Exact Location:** `src/lib/syncService.ts` (`L840–L852`, `L962–L975`, `L1136–L1146`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) In `syncOnLogin`, 5 of 6 Supabase queries (`SESSION_RESULTS`, `user_bookmarks`, `user_synonym_interactions`, `user_ows_interactions`, `user_idiom_interactions`) issue unbounded `.select("*")` (or all bookmark IDs) with no `.limit()` or delta `updated_at` cursor; (b) `error` is never destructured/checked on any of the 6 responses, so `localStorage.setItem(lastSyncKey, ...)` (`L1138`) marks sync succeeded even when queries failed, and `finally` (`L1144`) sets `lastSyncedUserIdForFullSync = userId` even after thrown exceptions; (c) in `processEventQueue` (`L840–L852`), rejected events are only logged via `console.error` — zero `retryCount`, backoff, or dead-letter quarantine for permanent 4xx/RLS/deleted-FK errors, causing infinite retry storms on every reconnect/login.
- **3. Technical Root Cause:** Initial sync assumed small user histories and transient errors only; neither delta sync cursors nor poison-pill classification were added as offline queues grew.
- **4. Original Rationale & Invariant Cross-Ref:** Supports offline-first cross-device hydration (`DEC-0004`). `QUIZ.SESSIONS` already caps at `.limit(10)`.
- **5. Pros & Cons (Keep vs Change):** Keep = heavy users incur growing Supabase egress + stalled sync on permanent 4xx events + silent partial data loss after flaky rural connectivity. Change = inspect `{ data, error }` before advancing `lastSyncKey`/`lastSyncedUserIdForFullSync`; add delta `updated_at`/`date` cursors + bounded pages for history/vocab/bookmarks; track `attempts`/`lastError` per queued `SyncEvent` with exponential backoff and drop/quarantine permanent `4xx` (`22P02`, `23503`, `42501`) after max retries with a user-visible warning.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Directly protects metered Jio/Airtel data, eliminates silent dropped syncs on spotty trains/rural towers, and keeps Supabase free-tier egress flat as users accumulate hundreds of attempts.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P1` • **Lens:** `L2`, `L5`, `L8` • **User Impact:** `High` • **Effort:** `M (2–4 files)` • **Action:** `Fix`

#### [AUD-W1C-004] `NavigationManager` Unhandled Access Modes, Telemetry Query/Hash Leak & Missing `sanitizeInternalRoute`
- **1. Exact Location:** `src/lib/navigation/types.ts` (`L4–L8`), `src/lib/navigation/NavigationManager.tsx` (`L33–L117`, `L137–L141`), `src/lib/navigation/policies/IntentPolicy.ts` (`L33–L61`), `src/lib/navigation/utils/analytics.ts` (`L28–L32`), `src/config/remoteConfigSchema.ts` (`L305`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) `RouteAccessType.EMAIL_VERIFIED`, `PREMIUM`, and `EXPERIMENTAL` exist in `types.ts` but are never evaluated in `NavigationManager.tsx` — passing any of them silently renders `{children}` without even requiring authentication; (b) `NavigationManager` + `NavigationAnalytics` send raw `location.search` and `location.hash` to `page_viewed` telemetry (risking query/token leakage); (c) zero `sanitizeInternalRoute` utility exists anywhere in `src/` — `IntentPolicy.peekIntent()` returns unvalidated `pathname+search+hash` and accesses `sessionStorage` without `try/catch`; (d) `INTERNAL_ROUTE_RE` (`/^\/(?!\/)[^\s\\]*$/`) already exists privately inside `remoteConfigSchema.ts:305`.
- **3. Technical Root Cause:** Enum placeholders preceded implementation, telemetry passed full `location` objects instead of normalized paths, and route validation was authored locally inside `remoteConfigSchema.ts` rather than shared in `src/lib/navigation/`.
- **4. Original Rationale & Invariant Cross-Ref:** Resolves `AUD-W1B-004` canonical-home handoff. Honors `DEC-0009` zero-PII telemetry and `DEC-0006` no-guest auth.
- **5. Pros & Cons (Keep vs Change):** Keep = fail-open hazard if any future route uses those enum members, open-redirect exposure on intent/postMessage/push routes, and PII/token risk in `analytics_events`. Change = create `src/lib/navigation/utils/sanitizeInternalRoute.ts` (re-exporting from `src/lib/navigation/index.ts`) using `INTERNAL_ROUTE_RE`, reuse it across `remoteConfigSchema.ts`, `IntentPolicy`, `MainLayout.tsx`, and mirror in `sw-custom.js`; either implement or remove dead `RouteAccessType` members (fail closed to login!); strip `search`/`hash` before `page_viewed`; wrap `IntentPolicy` storage in `try/catch`.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** One tiny SSOT helper closes open-redirect/fail-open holes across Web, PWA push, and Android APK with zero bundle overhead.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P1` • **Lens:** `L4`, `L3` • **User Impact:** `High` • **Effort:** `S (4–5 files)` • **Action:** `Fix`

#### [AUD-W1C-005] Tier 1–3 Config DB Grants & `app_ui_config` `v11` Legacy Mirror Drift (`SEED-W1-009`)
- **1. Exact Location:** `public.app_ui_config`, `public.app_runtime_config`, `public.app_feature_flags`, `public.app_config_revisions` (pre-captured facts in `00_FINDINGS_INDEX.md` Section 2); `src/features/admin/app-config/components/LiveTalkConfigPanel.tsx` (`L125, L529`); `src/features/ai/live/LiveConnection.ts` (`L236`); `src/stores/useAppConfigStore.ts` (`L552, L564`); `src/config/remoteConfigSchema.ts` (`L70, L577, L613, L619`).
- **2. What Is Broken / Risky / Missing / Clutter:** Per pre-captured `SEED-W1-009` DB facts (not re-queried): `authenticated` holds `TRUNCATE`/`REFERENCES`/`TRIGGER` (outside RLS) on all 4 config tables, and `anon` holds `REFERENCES`/`TRIGGER` on `app_ui_config`. `app_ui_config` `v11` still contains `liveTalk` & `onboarding` mirrors. In live code, `LiveTalkConfigPanel.tsx` and `LiveConnection.ts` still read/write `config.dashboard.liveTalk` (Tier 1 **anon-readable** `app_ui_config`) instead of Tier 2 `runtimeConfig.live_talk`, and `remoteConfigSchema.ts:70` still carries a `@deprecated` `upi_id` comment referencing `v1.0.393.9` cleanup (current release `v1.0.393.24`).
- **3. Technical Root Cause:** Migration rollout kept dual-tier mirrors for pre-`v1.0.393.1` APKs and default Postgres `GRANT` privileges were never tightened beyond RLS.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0109` / `DEC-0113` prohibit placing internal proxy URLs / `upi_id` in anon-readable `app_ui_config`.
- **5. Pros & Cons (Keep vs Change):** Keep = internal Live proxy URLs remain publicly readable by unauthenticated callers, and non-RLS DDL/truncate grants stay wider than least-privilege. Change = revoke `TRUNCATE`/`REFERENCES`/`TRIGGER` from `anon`/`authenticated` on config tables in a Gen 4 migration, finish migrating `LiveTalkConfigPanel`/`LiveConnection` to Tier 2 `runtimeConfig.live_talk`, and retire legacy mirrors once old APK floor (`minAndroidVersionCode`) passes `v1.0.393.1`.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Keeps admin/proxy config least-privileged without breaking active `v1.0.393.x` clients.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L4`, `L3`, `L8` • **User Impact:** `Medium` • **Effort:** `M (DB grant migration + 3–4 files)` • **Action:** `Fix`

#### [AUD-W1C-006] `MindFlowDB` Connection Leaks, Missing Upgrade Handlers & Vocab Mode Drift
- **1. Exact Location:** `src/lib/db/indexedDbCore.ts` (`L41–L103`), `src/lib/db/vocabAndChatStores.ts` (`L130–L280`, `L365–L393`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) `openDB()` opens a brand-new `IDBDatabase` connection on every single read/write across 4 store modules with zero connection reuse, zero `.close()`, and no `onblocked` / `onversionchange` handlers (can stall future v16 upgrades across open tabs and waste memory); (b) `clearSynonymInteractionsMode('basic')` writes `item.is_read = false` (property does not exist on `SynonymInteraction`), while `clearOWSInteractionsMode`/`clearIdiomInteractionsMode` write `known_ows = false` locally vs `is_read: false` remotely, and all 3 resolve on `request.onsuccess` rather than `transaction.oncomplete`; (c) `clearIdiomMetadataCache`, `clearOwsMetadataCache`, `clearSynonymMetadataCache` omit `tx.onerror` rejection (silent hang on abort).
- **3. Technical Root Cause:** Incremental CRUD helper additions copied raw `indexedDB.open()` boilerplate and mutated vocab shapes directly inside IDB cursors.
- **4. Original Rationale & Invariant Cross-Ref:** Native IndexedDB `MindFlowDB` v15 (`DEC-0053`, `DEC-0018` — never rename stores).
- **5. Pros & Cons (Keep vs Change):** Keep = slow IDB open latency on every call, hung upgrades on multi-tab PWA updates, and silent schema drift on vocab resets. Change = cache a single lazy `dbPromise` in `indexedDbCore.ts`, attach `onversionchange` (`db.close()`, clear cached promise) + `onblocked` handler, unify vocab `basic` reset field names, and always resolve on `transaction.oncomplete` with `transaction.onerror`/`onabort` rejection.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Faster 0ms local reads/writes and safer multi-tab/APK updates on low-RAM Android devices.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L2`, `L10`, `L8` • **User Impact:** `Medium` • **Effort:** `M (2 files + IDB unit test)` • **Action:** `Fix`

#### [AUD-W1C-007] Auth/Fetch/Recovery Resilience & Prod Global Leak (`supabase.ts`, `fetchWithTimeout.ts`, `RecoveryManager.ts`, `queryClient.ts`)
- **1. Exact Location:** `src/lib/supabase.ts` (`L21–L22, L62–L84`), `src/lib/fetchWithTimeout.ts` (`L91, L136–L147, L168, L186–L210`), `src/lib/recovery/RecoveryManager.ts` (`L56, L95–L99`), `src/lib/queryClient.ts` (`L48–L51`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) `withAuthTimeout` rejects callers after `1.5s`/`3.5s`/`6s` without cancelling the underlying GoTrue promise (tight on rural 3G/4G wake-ups; poisoned mutex can still hang internally); (b) `fetchWithTimeout` manual `AbortSignal.any` fallback never removes `abort` event listeners on completion, fires `triggerAppRecovery` + 2 retries on *any* `TypeError` (incl. CORS/bad headers, not just offline/network drops), and emits unconditional prod `console.log` with full Storage upload URLs (`L168`); (c) `RecoveryManager.performRecovery()` calls only `getSession()` (may return stale session without forcing `refreshSession()` when appropriate) and leaves a `2000ms` `setTimeout` uncleaned; (d) `queryClient.ts` attaches `window.__queryClient` unconditionally in production.
- **3. Technical Root Cause:** Incremental WebView lock-deadlock patches layered timeouts and retry heuristics without unifying cancellation/DEV guards.
- **4. Original Rationale & Invariant Cross-Ref:** Hardened auth-timeout & lock recovery stack (protecting Android WebView wake-ups).
- **5. Pros & Cons (Keep vs Change):** Keep = noisy prod console logs, minor listener leaks on older WebViews, spurious recovery storms on non-network `TypeError`s, and exposed `window.__queryClient` hook. Change = clean up `abort` listeners in `finally`, narrow `isNetworkError` checks, gate verbose Storage logs & `window.__queryClient` behind `import.meta.env.DEV`, relax authenticated `getSession` timeout slightly if 3G telemetry confirms premature timeouts, and guard `RecoveryManager` timeout handle.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Cuts false recovery loops on spotty rural connections and keeps production runtime clean.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L2`, `L5`, `L10` • **User Impact:** `Medium` • **Effort:** `S (4 files)` • **Action:** `Fix`

#### [AUD-W1C-008] Unbatched `telemetryService` Inserts & Shallow PII Filter
- **1. Exact Location:** `src/lib/telemetry/telemetryService.ts` (`L64, L131–L169, L192–L210`), `src/lib/security/piiScrubber.ts` (`L12–L19`).
- **2. What Is Broken / Risky / Missing / Clutter:** Every single `telemetry.emit()` fires an individual `supabase.from('analytics_events').insert(...)` request with zero batching, zero sampling, and zero offline cap. Given Supabase free-tier DB is already `178.53 MB` / `500 MB` (`35.7%` full) with just `25` users (`00_FINDINGS_INDEX.md` Sec 2), unbounded event rows scale DB size and mobile radio wake-ups linearly. `sanitizePayload()` only strips 7 exact key names and forwards raw `referrer` (`L64`), `error`/`reason` strings (`session_recovery`), and `search`/`hash` (`page_viewed`) without passing string values through `sanitizeOutboundAiPrompt()` (`piiScrubber.ts`).
- **3. Technical Root Cause:** Initial telemetry was built fire-and-forget per event without an aggregator or shared string scrubber.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0009` zero-PII diagnostic telemetry.
- **5. Pros & Cons (Keep vs Change):** Keep = steady free-tier DB growth + extra mobile requests + accidental PII in error/referrer strings. Change = batch events (e.g., flush every 30s / 10 events / `pagehide` with `keepalive`), drop `referrer` query strings via `origin` only, and run string values through `piiScrubber.ts` helper before remote dispatch.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Saves Supabase free-tier storage + student mobile battery/data immediately while making `DEC-0009` enforceable.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L5`, `L3`, `L2` • **User Impact:** `Medium` • **Effort:** `S–M (2 files)` • **Action:** `Simplify`

#### [AUD-W1C-009] Duplicate & Drifted Config Files (`MindflowDB` Case Bug, Placeholders, `'guest'` Role, Static Flags)
- **1. Exact Location:** `src/config/storage.ts` (`L6–L15`), `src/constants/config.ts` (`L7–L43`), `src/config/app.ts` (`L6–L10`), `src/config/branding.ts` (`L6–L15`), `src/config/permissions.ts` (`L16, L28`), `src/config/features.ts` (`L6–L16`), `src/config/environment.ts` (`L9–L13`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) `src/config/storage.ts:13` declares `DB_NAME: 'MindflowDB'` (wrong case — real IndexedDB name is `'MindFlowDB'`, case-sensitive!); (b) `storage.ts` duplicates `constants/config.ts` `STORAGE_KEYS` (`THEME`, `QUIZ_SESSION`, `SETTINGS`); (c) `config/app.ts` has placeholder `CONTACT_EMAIL: 'support@mindflow.com'` (actively used as fallback in `SupportPage.tsx:88` and `SupportLegalConfigPanel.tsx:246`!) and placeholder `GITHUB_REPO: 'https://github.com/mindflow/app'`; (d) `branding.ts` says `'MindFlow'` vs `constants/config.ts` `'MindFlow Quiz'`; (e) `permissions.ts` retains `'guest'` / `PERMISSIONS.ROLES.GUEST` despite `DEC-0006` prohibiting Guest Mode; (f) `config/features.ts` holds static compile-time flags disconnected from live `public.app_feature_flags` (`6` DB rows); (g) `config/environment.ts:12` hardcodes a personal-subdomain Cloudflare Workers URL as fallback (recommend org-neutral domain or explicit CI env). *(Public `DEFAULT_SUPABASE_ANON_KEY` is allowed per `AGENTS.md`.)*
- **3. Technical Root Cause:** Early `src/constants/config.ts` scaffold and later `src/config/*` registry were never consolidated during feature slicing.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0006` (no Guest Mode), `DEC-0053` (`MindFlowDB` v15), `DEC-0109` (Tier 2 remote flags).
- **5. Pros & Cons (Keep vs Change):** Keep = subtle case-bug trap if anyone imports `STORAGE_KEYS.INDEXED_DB.DB_NAME`, wrong fallback support email/repo, and conflicting brand/role/flag SSOTs. Change = fix `'MindFlowDB'` casing (or import from `indexedDbCore.ts`), merge `storage.ts` & `constants/config.ts` into one SSOT, replace placeholder email/repo links, audit/remove unused `'guest'` role, and mark/retire static `features.ts` in favor of `useFeatureFlag`.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Ensures students see a real support email if Tier 2 config is offline and removes dead-config traps for solo-founder maintenance.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L8`, `L3`, `L1` • **User Impact:** `Low–Medium` • **Effort:** `S (4–6 files)` • **Action:** `Simplify`

#### [AUD-W1C-010] Core Lib Clutter (`src/lib/tools/*` Novelty Helpers) & `downloadHelper.ts` Blob Leak
- **1. Exact Location:** `src/lib/tools/invisibleInk.ts` (`233` raw L), `src/lib/tools/numberArt.ts` (`290` raw L), `src/lib/tools/stego.ts` (`106` raw L; `L30, L63`), `src/lib/tools/downloadHelper.ts` (`L15, L41, L68–L84`).
- **2. What Is Broken / Risky / Missing / Clutter:** `629` raw LOC of novelty/steganography/ASCII-art algorithms sit inside core `src/lib/tools/`, yet grep confirms their sole callers are `src/features/tools/ascii-art/*` (candidates for `W7` Keep/Simplify/Remove triage). `stego.ts` lies about its return type (`Promise` cast `as any`). `downloadHelper.ts` only calls `URL.revokeObjectURL(url)` when `data instanceof Blob` (`L82`), leaking object URLs created for every string download (`L71–L73`), uses deprecated `btoa(unescape(encodeURIComponent(data)))` on native (`L41`), and ignores `fallbackToClipboard` (`L15`).
- **3. Technical Root Cause:** Hobby tools were placed in shared `src/lib/` during early prototyping rather than co-located inside their feature slice.
- **4. Original Rationale & Invariant Cross-Ref:** Feature-Sliced Architecture (`src/features/*`). Cross-feeds `W7` anti-clutter audit.
- **5. Pros & Cons (Keep vs Change):** Keep = core `src/lib/` carries unrelated novelty code and leaks Blob URLs on string exports. Change = fix `URL.revokeObjectURL` unconditionally + `TextEncoder` base64 + remove unused option in `downloadHelper.ts`; move `invisibleInk`/`numberArt`/`stego` into `src/features/tools/ascii-art/lib/` (or drop in `W7`).
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Keeps MindFlow laser-focused on competitive exams and eliminates export memory leaks on Android WebView.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P3` • **Lens:** `L8`, `L5`, `L2` • **User Impact:** `Low` • **Effort:** `S (4 files)` • **Action:** `Simplify` / `Move`

#### [AUD-W1C-011] `IntroEngine` Cold-Install Fallback Drift (`AUD-W1B-006`) & Minor Nav/Registry/Types Hygiene
- **1. Exact Location:** `src/stores/useAppConfigStore.ts` (`L55, L158–L160`), `src/config/remoteConfigSchema.ts` (`L252`), `src/lib/state/stateOwnershipRegistry.ts`, `src/lib/navigation/policies/PlatformPolicy.ts` (`L1`), `AuthPolicy.ts` (`L14`), `OnboardingPolicy.ts` (`L11–L23`), `src/lib/navigation/viewTransition.ts` (`L38`), `src/types/models.ts` (`L258–L289`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) **Cross-wave `AUD-W1B-006` verdict:** `useAppConfigStore` *does* synchronously hydrate `localStorage.getItem('mindflow_app_ui_config')` before `IntroEngine` Frame-0 read (warm boots immediately see `intro.active: "ripple"`), **however** fresh installs / cleared storage still default to `DEFAULT_CONFIG.intro.active: 'blue'` (legacy module lacking reduced-motion lifecycle); (b) `stateOwnershipRegistry.ts` omits `useAppConfigStore`, `useSyncStore`, `useSettingsStore`, `usePresenceStore` and `assertStateConsumer()` has only `1` caller; (c) `PlatformPolicy.ts:1` has unused `isNativeApp` import, `AuthPolicy.ts:14` stale email-check comment, `OnboardingPolicy.ts` unguarded `localStorage`, `viewTransition.ts:38` ignores aborted `startViewTransition` promise rejections; (d) `types/models.ts` retains legacy `User`/`QuizAttempt` interfaces with `Record<string, any>`.
- **3. Technical Root Cause:** Incremental upgrades outpaced defaults, comments, and static registries.
- **4. Original Rationale & Invariant Cross-Ref:** `AUD-W1B-006` handoff, `DEC-0111` (lazy intro modules), `DEC-0007` (View Transitions).
- **5. Pros & Cons (Keep vs Change):** Keep = cold-install users briefly see legacy `'blue'` intro instead of reduced-motion-safe active intro, plus minor unhandled transition rejections and doc drift. Change = switch `DEFAULT_CONFIG.intro.active` to an `introMotion.tsx`-compliant module (e.g. `'ripple'` matching live `v11`), `.catch(() => {})` on `transition.finished`, wrap `OnboardingPolicy` storage in `try/catch`, trim dead imports/comments/types, and refresh `stateOwnershipRegistry.ts`.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** First-time install experience becomes smooth and reduced-motion-safe without any network delay.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P3` • **Lens:** `L7`, `L8`, `L2` • **User Impact:** `Low` • **Effort:** `S (5–6 files)` • **Action:** `Simplify`

#### [AUD-W1C-012] Strong Platform Core (`Keep`) & Minor `dbTables.ts` / Legacy Table-String Drift
- **1. Exact Location:** `src/config/dbTables.ts` (`L86–L88`), `src/lib/syncService.ts` (`L192, L206, L358, L386, L447`), `src/lib/haptics.ts`, `src/lib/nativeScreenSecurity.ts`, `src/lib/touchScrollGuard.ts`, `src/lib/runtimeConfig.ts`.
- **2. What Is Broken / Risky / Missing / Clutter:** `haptics.ts`, `nativeScreenSecurity.ts` (lazy `registerPlugin`), `touchScrollGuard.ts` (`DEC-0094`), `runtimeConfig.ts`, and `dbTables.ts` are clean **`Keep`** foundations. Minor drift only: `dbTables.ts:86–88` defines duplicate aliases `MOCK_LEADERBOARD` and `GET_TEST_LEADERBOARD` for `'get_test_leaderboard'`; `syncService.ts` hardcodes raw table names (`"user_bookmarks"`, `"user_synonym_interactions"`, `"user_ows_interactions"`, `"user_idiom_interactions"`, `"ai_chat_conversations"`, `"ai_chat_messages"`) instead of extending `DB_TABLES`; `fetchWithTimeout.ts:91` retains legacy `'/rest/v1/saved_quizzes'` string check.
- **3. Technical Root Cause:** Non-assessment tables were added before `DB_TABLES` became canonical.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0018`, `DEC-0048`, `DEC-0094`.
- **5. Pros & Cons (Keep vs Change):** Keep = minor inconsistency; zero user harm. Change = add remaining user/vocab/AI-chat tables to `DB_TABLES` during Gen 4 cleanup, drop duplicate `MOCK_LEADERBOARD` alias, and keep `haptics`/`nativeScreenSecurity`/`touchScrollGuard` untouched.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Preserves well-engineered mobile/Android protections while gradually unifying table references.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P3` • **Lens:** `L8`, `L10` • **User Impact:** `None (code hygiene)` • **Effort:** `S (2–3 files)` • **Action:** `Keep` (minor `Simplify`)

---

## 6. Clean `Keep` List & Handoffs to `W1D` / Later Waves

- **Verified Strong `Keep` Modules:** `src/lib/db.ts` facade, `src/lib/haptics.ts`, `src/lib/nativeScreenSecurity.ts`, `src/lib/touchScrollGuard.ts`, `src/lib/security/piiScrubber.ts`, `src/lib/performance/performanceMetrics.ts`, `src/constants/legal.ts`, `src/types/quizV4.ts`, `src/config/routes.ts` (well-structured SSOT), `src/config/dbTables.ts` (minor alias cleanup only).
- **Handoffs for `W1D` (`Step 3D`):** Check `src/stores/*` (esp. `useSyncStore` persistence/retry shape matching `AUD-W1C-003` and `useAppConfigStore` realtime teardown + `onboarding` mirror), `src/components/debug/HydrationDebugger.tsx`, `src/components/common/SystemOpsAndAnnouncementsGate.tsx`, and `src/archive/*` dead-code inventory.
- **Handoffs for `W2` / `W7` / `W9B`:** Verify `AuthContext` sign-out flow + `mindflow_last_auth_user_id` race (`W2`), `ascii-art` Keep/Simplify/Remove triage (`W7`), and Tier 1–3 config DB `REVOKE TRUNCATE/REFERENCES/TRIGGER` migration (`W9B`).
