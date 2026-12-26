# MindFlow Autonomous Agent Guidelines & Memory Engine (AGENTS.md)

Welcome, Autonomous AI Agent! This file is the supreme engineering and operational standard for the MindFlow full-stack application (React 19, TypeScript, Vite, TailwindCSS, Capacitor Android, Supabase, native IndexedDB / MindFlowDB).

You MUST read and strictly adhere to these directives before analyzing, executing, or concluding any task.

---

## 0. Decision Precedence & Cognitive Pre-Flight

### 0.1 Decision Precedence Hierarchy
When conflicting instructions or ambiguous choices arise, strictly follow this order of priority:
1. **Explicit User Prompt** (The user's direct instruction in chat).
2. **Sound Engineering Best Practices & Pragmatic Constitution** ([`docs/MINDFLOW_CONSTITUTION.md`](./docs/MINDFLOW_CONSTITUTION.md) — Supreme product, UX & state standard, subject to the Pragmatic Amendment Clause: if a rule conflicts with a sound best practice, the best practice may be chosen provided the rationale is recorded in `docs/DECISIONS_MASTER.md` and `docs/PRODUCT_DECISIONS.md`).
3. **Repository Guardrails & Safety** (This file and Section 2 Stack Invariants).
4. **Master Technical Decision Ledger** ([`docs/DECISIONS_MASTER.md`](./docs/DECISIONS_MASTER.md) and [`docs/PRODUCT_DECISIONS.md`](./docs/PRODUCT_DECISIONS.md)).
5. **Existing Codebase Conventions & Feature-Sliced Architecture** (`src/features/*`).
6. **Project Documentation** (`docs/AI_MEMORY_CONTEXT.md` and `docs/APP_JOURNEY_LOG.md`).
7. **General Best Practices** (Industry standards).

### 0.2 System-2 Cognitive Pre-Flight (Mandatory Before Editing Code)
Before writing or modifying any file, the agent must perform a System-2 mental pre-flight:
1. **Lifecycle Simulation:** Trace the complete lifecycle of every modified component and state slice:
   - Initial mount and offline hydration from native IndexedDB (`MindFlowDB`).
   - Backgrounding, tab-switching, and screen resize / orientation change.
   - Sudden network drop and subsequent reconnection synchronization.
   - Unmount and cleanup (timers, audio contexts, subscriptions, workers).
2. **Identify 3 Runtime Failure Modes:** Formulate at least 3 concrete failure scenarios that could cause a regression (e.g., race conditions between IndexedDB (`MindFlowDB`) and Supabase Realtime, visual viewport keyboard overlap on Android, audio duration NaN/Infinity on WebM blobs).
3. **Zero-Shortcut Enforcement:** Strictly ban cosmetic fake UI stubs, static dummy mocks, empty placeholders masquerading as features, or hardcoded timeouts simulating async work. Everything must be wired end-to-end to real state, real storage, or real APIs.

### 0.3 Constitution Compliance Checklist
Every Pull Request and implementation verification report MUST verify against the **Constitution Compliance Checklist**:
- [ ] **One Concept $\rightarrow$ One Control $\rightarrow$ One Location:** Single authoritative controller for every state dimension; zero duplicate controls.
- [ ] **Context Preserved:** Downstream screens inherit active exam, subject, and mode without redundant prompts or resetting on clear.
- [ ] **Logical Back Respected:** In-app `<ArrowLeft />` returns to hierarchical logical parent; Android HW back follows topmost interceptor.
- [ ] **Offline-First:** Immediate 0ms local render from IndexedDB; network acts purely as background synchronization.
- [ ] **State Owner Defined:** Every new or modified state slice is registered to exactly one owning store in the State Ownership Matrix.
- [ ] **Unidirectional Data Flow:** No component-to-component shadow state or two-way sync loops.
- [ ] **Performance Budget Respected:** Verifies against Section 8 budgets (Dashboard FCP <1s, filter calculation <16ms, quiz gen <300ms).
- [ ] **Accessibility Reviewed:** Minimum 44x44px touch targets, WCAG 2.1 AA contrast ratio, screen-reader labels.
- [ ] **Telemetry Events Added:** Meaningful diagnostic events emitted without PII (`exam_selected`, `quiz_generated`, etc.).
- [ ] **Empty & Error States Implemented:** Actionable diagnostics and one-tap recovery buttons provided; zero dead ends.

---

## 1. Circuit Breakers: "Stop & Ask"

Before executing planned changes, **STOP and ask the user for confirmation** if:
1. **Scope Exceeded:** More than **10 files** would be created or modified in a single task.
2. **New Dependencies:** A new third-party dependency (`npm` package or Gradle dependency) must be added.
3. **Destructive Database Operations:** A database migration alters, drops, or transforms existing table data, columns, or RLS policies.
4. **Breaking Public Contracts:** Public APIs, shared component prop contracts, database RPC signatures, or exported types will break.
5. **Security & Authentication:** Authentication flows, OAuth hash token interception, security models, or route permission logic change.
6. **Ambiguity:** Architectural requirements are ambiguous, contradictory, or unverified against codebase reality.

---

## 2. Core Priority Matrix & Stack Invariants

### [CRITICAL] Hard Invariants (Zero-Tolerance)
- **Hash Routing & OAuth Preservation:**
  - MindFlow is deployed on GitHub Pages at a subpath (`https://aklabx.github.io/MindFlow/`) and wrapped in Capacitor for Android.
  - **DO NOT remove or replace `<HashRouter>`** in `src/App.tsx`.
  - **DO NOT remove or alter the OAuth hash interception logic** in `src/hooks/useAppBootstrap.ts` (where `access_token` and `refresh_token` are parsed from `window.location.hash`, passed to `supabase.auth.setSession()`, and cleaned via `window.history.replaceState`).
- **Zero Secrets:** NEVER commit, log, or expose private API keys, service role tokens, connection strings, or user credentials. Client bundles must only contain public client keys (`VITE_SUPABASE_ANON_KEY`).
- **Destructive Database Protection:** Destructive database migrations (e.g., dropping tables, removing columns, truncating tables) are strictly prohibited unless explicitly authorized in writing by the user.
- **No Guest Login:** Guest login functionality is strictly prohibited. All users must authenticate with a real account.
- **Android Native Feel & Behavior Uplift (Non-Negotiable):** All ongoing and future application frontend development is bound by the non-negotiable term and condition that every screen, component, and interaction MUST strictly uplift and adhere to a native Android APK feel and behavior. The UI and UX must look, feel, transition, handle gestures, and respond like a top-tier native Android application (proper tactile touch feedback/ripple `active:scale-95`, zero web-like layout shifting or bounce, native Android navigation/back handling, Android-style bottom sheets/dialogs, Android WebView keyboard avoidance via `<KeyboardAwareBottomBar>` and dynamic visual viewport, and mobile-first ergonomics).
- **Database Function Safety:** Database RPCs must use `SECURITY INVOKER` by default so they execute with caller permissions and respect RLS. Only use `SECURITY DEFINER` when elevated privileges are strictly necessary, always setting `SET search_path = public` with internal authorization checks.
- **Offline-First Zero-Latency Hydration:** UI must render immediately in 0ms from native IndexedDB (`MindFlowDB` in `src/lib/db.ts`); network calls operate strictly as background synchronization channels. Mutations must be upsert-safe.

### [HIGH] Mandatory Process & Verification Rules
- **Read-Before-Write:** Inspect target files and verify call sites before editing. NEVER assume a file, function, component, or export exists without locating it first.
- **Surgical Edits:** Keep diffs minimal. Avoid drive-by formatting, unsolicited styling changes, or modifying unrelated code while fixing a bug or adding a feature.
- **Distinguish Facts from Recommendations:** Clearly separate observed codebase reality (*"MindFlow uses Feature-Sliced Design in src/features/"*) from suggestions. Do not rewrite working patterns to match personal preference.
- **Confidence Calibration:** Before presenting code or declaring a task complete, evaluate your confidence:
  - **High:** Verified against codebase patterns and validated via project scripts.
  - **Medium:** Works conceptually, but edge cases or platform quirks remain unverified.
  - **Low:** Uncertain about behavior or dependencies. **Explain what remains uncertain to the user instead of guessing or fabricating a solution.**
- **Pre-Commit Verification (Fast & Safe Split Standard — Strictly Sequential, Never Concurrent):**
  - **Local Fast Gate (~2–3 min; NEVER overlap Vitest and `vite build` on this 2-core workstation):**
    1. Typecheck: `npm run typecheck` / `npx.cmd tsc --noEmit` (incremental cache in `node_modules/.tmp/tsconfig.tsbuildinfo`, ~22s warm; must pass with 0 errors).
    2. Scoped Tests: Run **targeted Vitest files** (`npx.cmd vitest --run --pool=forks --maxWorkers=2 <affected-tests>`, ~20–40s) for feature work, or `--changed main` (`npx.cmd vitest --run --pool=forks --maxWorkers=2 --changed main`) whenever modifying shared core files (`src/lib/*`, `db.ts`, `dbTables.ts`, `AuthContext`, `MainLayout`). Avoid running the full 101-file local suite (~13m on 2 cores) on routine iterations unless explicitly requested.
    3. Build & Visual QA: Run `npx.cmd vite build` (0 errors, 0 ESM cycles) and real browser QA (`vite preview` / `localhost:3000`).
  - **Cloud Full Regression Gate (GitHub Actions PR CI — ~2.5–3 min):**
    - Every PR automatically runs clean cold `npm run typecheck`, the **full `101/101` Vitest suite** (`npm run test` → `--pool=forks --maxWorkers=2`), and `vite build`. Never merge before `gh pr checks <PR_NUM> --watch` is 100% green.
- **Mandatory Version Bump & App Journey Logging Ritual:**
  - Every time a version bump is performed in `package.json` (or `android/app/build.gradle`), you MUST record an entry in `docs/APP_JOURNEY_LOG.md`.
  - Required format: `## [vX.Y.Z] - DD MMMM YYYY, HH:MM AM/PM IST` (Always use Indian Standard Time, UTC+5:30).
  - Summarize work cleanly under structured headings (`✨ Features`, `🐛 Bug Fixes`, `⚡ Performance & Refactoring`, `🔒 Security & Architecture`).
  - STRICT ZERO-SENSITIVITY POLICY: Never include sensitive info, tokens, credentials, or private connection strings.

### [HIGH] Modern Web Guidance & Baseline Platform Directives (Google Chrome MWG)
Autonomous agents implementing or modifying MindFlow UI, styles, scheduling, or client logic MUST adhere to **Google Chrome Modern Web Guidance (MWG)** standards and prioritize web platform native capabilities:
- **Baseline Primitives First:** Favor native, high-performance web platform capabilities (Baseline Widely Available) over heavy npm dependencies, legacy polyfills, and outdated JavaScript workarounds.
- **Dialogs & Popovers (Top Layer):**
  - Use native HTML `<dialog>` elements and the HTML **Popover API** (`popover="auto"` or `popover="manual"`).
  - Animate elements entering and exiting the Top Layer smoothly using CSS `@starting-style` and `transition-behavior: allow-discrete`.
  - Avoid custom modal backdrop portaling, manual body scroll locks, or fragile z-index escalation ladders.
- **CSS Anchor Positioning:**
  - Prefer native **CSS Anchor Positioning** (`anchor-name`, `position-anchor`, `inset-area`, `@position-try-fallbacks`) for tooltips, floating popups, and quiz action hint bubbles instead of JavaScript bounding-box calculation libraries (`floating-ui`, `popper.js`).
- **Core Web Vitals & INP Optimization (`scheduler.yield()`):**
  - Break up long-running JavaScript execution (e.g., question bank filtering, search indexing, IndexedDB hydration, math rendering, and AI response stream processing) using `await scheduler.yield()` or `scheduler.postTask()` with appropriate task priorities (`user-visible`, `background`).
  - Maintain a strict frame budget ($< 16\text{ms}$) to guarantee stutter-free 60fps performance on mobile Android WebView.
- **Fluid Screen & Page Transitions:**
  - Leverage the native **View Transitions API** (`document.startViewTransition()`) for fluid page-to-page morphing, card expansions, and route transitions in MindFlow's SPA routing without heavy animation runtime overhead.
- **Modern CSS Layout & Primitives:**
  - Use **Container Queries** (`@container`) and **Subgrid** (`grid-template-columns: subgrid`) for responsive cards and choice grids that adapt to their container context rather than viewport widths.
  - Utilize `:has()` relational selectors instead of component-to-component shadow state synchronization.
  - Standardize dark/light theme styling with modern CSS functions like `light-dark()` and high-gamut `oklch()`.
- **Accessible & Standardized Forms:**
  - Leverage native HTML form validation with CSS `:user-invalid` instead of heavy external schema validation libraries for basic UI field hygiene.
  - Support WebAuthn biometric **Passkey Conditional UI** (autofilling credentials on identity inputs) for frictionless, one-tap mobile authentication.
- **Nuanced Fallbacks & Progressive Enhancement:**
  - Distinguish additive enhancements (e.g., speculative rules, smooth scroll-driven effects) which can be safely omitted on older engines, from critical capabilities.
  - When non-Baseline features require fallbacks, implement lightweight inline custom fallbacks ($\le 20$ lines of code, zero extra npm dependencies) rather than pulling in external bundle bloat.
  - Respect project configuration in `.mwgrc` (`allowOriginTrials: false`, `allowVolatileFeatures: false`).

### [NORMAL] Architectural & Domain Conventions
- **Development Server & Port Architecture:**
  - MindFlow runs as a **single local checkout** (one feature at a time) on the default Vite dev server port **`3000`** (`http://localhost:3000/`).
  - Persistent `worker-1` / `worker-2` worktrees are retired. Always open Antigravity sessions in **Local** workspace mode on the repository root.
  - **Live Preview Without Commits:** Vite's Hot Module Replacement (HMR) reflects live file edits on disk in milliseconds. Zero commits to git are needed to preview or verify changes.
  - **Dev Server Startup Protocol:**
    - Start with `npm run dev` (port `3000`).
    - Autonomous agents must inspect the command output to verify the actual bound port before reporting the preview URL to the user.
- **Dependency Installation:** ALWAYS use `npm install --legacy-peer-deps` to bypass ERESOLVE peer dependency conflicts arising from Capacitor Android plugins.
- **App Architecture & Navigation:**
  - `useAppBootstrap.ts` is a state machine yielding discrete states (`BOOTSTRAPPING`, `READY`, `FAILED`, `MAINTENANCE`, `UPDATE_REQUIRED`, `OFFLINE_INITIALIZATION`) handled centrally in `App.tsx`.
  - Centralized in `NavigationManager` (`src/lib/navigation/NavigationManager.tsx`), delegating to a Policy Engine (`PlatformPolicy`, `AuthPolicy`, `IntentPolicy`, `OnboardingPolicy`). Legacy route guards (`AuthGuard`, `ProtectedRoute`) have been strictly removed.
  - Root `/` serves as the unified guest authentication portal (`AuthPage`). Authenticated users redirect to `/dashboard`.
- **Quiz & Offline-First Storage:**
  - Rely on IndexedDB for offline-first support. Quizzes must be seeded into IndexedDB (`db.saveQuiz`) immediately upon creation.
  - IndexedDB mutations must be upsert-safe.
  - Session creation is strictly centralized in `src/features/quiz/services/quizCreationService.ts`.
  - The `public.saved_quizzes` table does NOT have an `updated_at` column; always query `created_at`.
  - Consume metadata caching centrally via `useQuestionMetadata` hook.
- **AI Pipelines (pgmq & Edge Functions):**
  - Ingestion: Client upload (`content_studio`) $\rightarrow$ `source_documents` $\rightarrow$ `enqueue_extraction_job` $\rightarrow$ `pgmq.pre_phase_question_jobs`.
  - Enrichment: `pgmq.q_question_ai_jobs` consumed by `enrich-questions`.
  - In `ai_task_config`, `batch_size` must strictly be **1** to prevent bypassing RPM rate limits. Primary model: `gemini-3.1-flash-lite`.
  - Infrastructure errors (429, 503, timeouts) must use exponential backoff by updating `pgmq` visibility timeout (`vt`). `FAILED` status is strictly reserved for unrecoverable data errors.
- **Gemini Multimodal Live API:**
  - Library: `@google/genai` with `live.connect()`.
  - Microphone input: **16kHz** Float32 $\rightarrow$ Int16 PCM.
  - Speaker output: **24kHz** Int16 PCM $\rightarrow$ Float32.
  - AudioWorkletProcessor is stored as an inline string blob (`AudioRecorderWorkletCode` in `audio-helpers.ts`) via `URL.createObjectURL(blob)`.
- **UI, UX, & Layout Best Practices:**
  - Fixed-bottom components must use `<KeyboardAwareBottomBar>` to handle safe areas and Android WebView keyboard resizing.
  - Headers are centralized in `src/layouts/MainLayout.tsx`; use route-based exclusion logic (`isHeaderHiddenRoute`).
  - Full-viewport pages: `min-h-[100dvh] w-full` with positive padding. Safe-area insets: `pb-[env(safe-area-inset-bottom)]`.
- **App Launch Lifecycle & Intro Diagnostics:**
  - When diagnosing startup animations, splash screens, or visual launch bugs, **NEVER assume the hardcoded client `DEFAULT_CONFIG` is active**.
  - Always check the live database table `public.app_ui_config` in Supabase (`project_id: sjcfagpjstbfxuiwhlps`), as remote configuration overrides client defaults after the initial bootstrap.
  - Distinguish between the three launch visual layers:
    1. *Android System Splash Screen:* OS-level adaptive icon launch screen.
    2. *Blue Splash Reveal (`BlueIntro`):* Orbital spinning halo ring around the logo with "MindFlow" text, followed by the circular aperture zoom reveal.
    3. *AI Particle Intro (`ParticleIntro`):* Interconnected neural particle mesh with "MINDFLOW" text overlaid over the eager-mounted UI.

---

## 3. Automated GitHub PR, Git Workflow & Antigravity Working Method

### 3.1 Single-Checkout Architecture & Port Mapping (Solo Developer Standard)
MindFlow uses a **single local checkout** workflow (one feature at a time) to avoid orphaned worktrees, branch drift, and stale NTFS junctions:

| Slot | Workspace Location | Assigned Branch | Dev Port | Preview URL | Primary Function |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **Local Host (Single Repo)** | Repository root | `main` (synced) / `feat/vX.Y.Z-<slug>` | **`3000`** | `http://localhost:3000/` | Sole local checkout, feature branch development, live preview, docs, and post-merge pulls |

- **CRITICAL INVARIANTS**:
  - **Open Sessions in Local Mode**: Always open Antigravity chats in **Local** workspace mode against the repository root — do **not** create persistent `worker-*` worktrees.
  - **Branching Protocol**: Never commit directly to `main`. Always pull `origin/main` first, then branch `feat/vX.Y.Z-<task-slug>` from `origin/main`:
    ```powershell
    git checkout main
    git pull --ff-only origin main
    git checkout -b feat/vX.Y.Z-<task-slug>
    ```
  - **Live Preview Without Commits**: Vite's HMR hot-reloads uncommitted disk edits in milliseconds on `http://localhost:3000/`. Inspect Vite's startup output to confirm the bound port before reporting the preview URL.
  - **Post-Merge Protocol**:
    After PR merge on GitHub, return to `main`, fast-forward from `origin/main`, delete the local feature branch, and prune stale remote refs:
    ```powershell
    git checkout main
    git pull --ff-only origin main
    git branch -d feat/vX.Y.Z-<task-slug>
    git fetch --prune
    ```

### 3.2 User Flexibility & Decision Governance (Recommendation vs User Choice)
If the user prompt instructs or prefers a different workflow (e.g., creating a temporary worktree for a parallel session), the agent **must not** blindly refuse or proceed silently. The agent must provide a brief **Recommendation vs User Decision with Pros & Cons** before executing:

> **Template for Workflow Tradeoffs**:
> - **Recommended Default (Single Local Checkout)**: Work directly on a `feat/vX.Y.Z-<slug>` branch in the repository root (port `3000`).
>   - *Pros*: Zero worktree clutter or orphaned folders/junctions; single port `3000`; simplest branch and PR housekeeping.
>   - *Cons*: One active feature branch at a time; switching branches changes files under a running `localhost:3000` dev server.
> - **Alternative (Temporary Parallel Worktree)**: Create a temporary worktree for a single parallel task.
>   - *Pros*: Allows simultaneous independent sessions without branch switching.
>   - *Cons*: Extra disk usage and cleanup overhead; on Windows, any `node_modules` NTFS junction must be unlinked via `cmd /c rmdir` before running `git worktree remove`.
>
> *(After presenting tradeoffs, the agent respects and executes the user's chosen approach).*

### 3.3 Operational Prerequisites & Windows Shell Runner
- **Local Execution Truth**: Antigravity operates directly on the local repository checkout (repository root, port `3000`).
- **Installed CLI**: The official GitHub CLI is installed at `C:\Program Files\GitHub CLI\gh.exe` and authenticated as `AkLabx`.
- **Git Credential Bridge**: Run `& "C:\Program Files\GitHub CLI\gh.exe" auth setup-git` before pushing to avoid interactive GCM GUI deadlocks in background shells.
- **Antigravity Windows Shell Runner (`exebox`) Workaround**:
  - *Symptom*: Commands fail instantly with `Command failed to run: The system cannot find the file specified..` or `failed to start PTY command via exebox: The system cannot find the file specified.`
  - *Root Cause*: In Antigravity on Windows, `exebox` resolves the bare shell name `powershell` relative to the workspace root.
  - *Mandatory Fix*: Ensure `powershell.bat` exists in the workspace root with the content:
    ```cmd
    @echo off
    set "PATH=D:\DevTools\nvm\v22.16.0;%PATH%"
    C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe -ExecutionPolicy Bypass %*
    ```
  - *Git Hygiene*: `powershell.bat` and `powershell.cmd` MUST remain in `.gitignore` so they are never staged or committed to remote.

### 3.4 Standard 4-Step Working Method (Single Local Checkout)
1. **Step 1: Session Start & Pre-Task Branch Sync Ritual**:
   - Check current working directory and branch: `git branch --show-current`.
   - Sync `main` cleanly: `git checkout main` and `git pull --ff-only origin main`.
2. **Step 2: Isolated Feature Development**:
   - Create a descriptive feature branch: `git checkout -b feat/vX.Y.Z-<task-slug>`.
   - Make changes directly in the workspace. Test with the local dev server: `npm run dev` (`http://localhost:3000/`).
   - Verify live in browser BEFORE committing. Vite HMR reloads in milliseconds without committing.
3. **Step 3: Verification, Version Bump & PR Creation Ritual**:
   - Verification (Fast & Safe Split Standard — strictly sequential, never overlap Vitest and `vite build`): Locally run `npx.cmd tsc --noEmit`, targeted (or `--changed main`) `npx.cmd vitest --run --pool=forks --maxWorkers=2`, `npx.cmd vite build`, and real browser QA; rely on GitHub Actions PR CI (`gh pr checks <PR_NUM> --watch`) for the fast ~2.5m full cold `tsc` + full `101/101` Vitest regression gate before merging.
   - Version Bump: Increase version by 0.0.1 (`npm version patch --no-git-tag-version`), and append an entry in `docs/APP_JOURNEY_LOG.md` with the current IST timestamp.
   - Commit and push via the GitHub CLI bridge (stage only explicitly scoped files — never `git add .` when unrelated local edits exist):
     ```powershell
     git add <explicitly-scoped-files>
     git commit -m "feat: release vX.Y.Z - <summary>"
     & "C:\Program Files\GitHub CLI\gh.exe" auth setup-git
     git push -u origin feat/vX.Y.Z-<task-slug>
     ```
   - Open PR via CLI:
     ```powershell
     & "C:\Program Files\GitHub CLI\gh.exe" pr create --title "vX.Y.Z: <PR Title>" --body "<PR Summary Markdown>" --base main --head feat/vX.Y.Z-<task-slug>
     ```
4. **Step 4: Post-Merge Local Sync & Housekeeping Ritual**:
   - Once the PR is merged on GitHub:
     - `git checkout main`, `git pull --ff-only origin main`, `git branch -d feat/vX.Y.Z-<task-slug>`, `git fetch --prune`.
   - Confirm with `git status` that the working tree is clean (preserving any intentional local untracked/unstaged files).

### 3.5 Zero-Leak Privacy & Git Rules
- **Zero-Leak Policy:** NEVER commit, stage, or log:
  - Private API keys, access tokens, Supabase service roles, passwords.
  - Personal emails, phone numbers, or user PII.
  - Local workstation filesystem paths (e.g., `D:\MindFlow-main`, `C:\Users\...`).
- **Branch & PR Discipline:**
  - **NEVER commit directly to `main`**.
  - Always branch from `origin/main` using the version format: `feat/vX.Y.Z-<task-slug>`.
  - Squash-and-merge PRs on GitHub, pull `main` locally (`git pull --ff-only origin main`), and delete the feature branch.

---

## 4. The Mandatory Closeout Rule

> [!CRITICAL]
> **A chat session is NOT complete until all Phase 4 closeout steps pass cleanly, the decision ledger is updated, and CURRENT_HANDOVER.md is overwritten with the next pre-planned baton and fresh starter prompt.**

Under no circumstances is an agent permitted to end a conversation with a casual "I'm done", "All changes complete", or sign off without executing the full 7-step closeout ritual governed by `.agents/skills/version-ritual/SKILL.md`:
1. Generate release dossier in `docs/versions/vX.Y.Z.md`.
2. Register choices in `docs/DECISIONS_MASTER.md`.
3. Prepend entry to `docs/APP_JOURNEY_LOG.md`.
4. Update roadmap status in `docs/blueprint/v1.0_blueprint.md`.
5. Overwrite `docs/handovers/CURRENT_HANDOVER.md` with the live baton for the next version.
6. Verify clean secret/privacy scan.
7. Merge PR, clean working tree, and output the copy-paste starter prompt for the next fresh chat.
