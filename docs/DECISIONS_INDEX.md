# MindFlow Compact Decisions Index (`DECISIONS_INDEX.md`)

> **Cold-Start Hot Context** — auto-distilled from `docs/DECISIONS_MASTER.md` (275 KB, **ON-DEMAND ONLY**).
> **Token Rule:** NEVER read `DECISIONS_MASTER.md` in full. Grep it by ID (`Select-String docs/DECISIONS_MASTER.md -Pattern DEC-0092`) when you need full rationale or `93` retired `OLD-001..OLD-093` entries.

## Top Hard Bans (Quick Check)
- No raw `navigate(-1)` (`DEC-0002`); no Guest Mode (`DEC-0006`); no `window.alert/confirm/prompt` (`DEC-0098`); no `react-hot-toast` (`DEC-0054`).
- `src/lib/db.ts` is native `indexedDB` `MindFlowDB` v15 (not Dexie, `DEC-0053`); never rename local IDB stores (`DEC-0018`).
- No pre-Markdown `DOMPurify`/`rehypeRaw` (`DEC-0083`); no `touch-pan-x` w/o `pan-y` (`DEC-0094`); no `<lg` inner scroll in `PassageReaderPanel` (`DEC-0081`).
- No `anon`/client writes on `payments` or `current_user` in `SECURITY DEFINER` (`DEC-0100`); no keys in `get_exam_questions_for_attempt` (`DEC-0092`); no `upi_id` in `app_ui_config` (`DEC-0109/0113`).
- No `forceCodeForRefreshToken: true` (`DEC-0050`); pin `play-services-auth:18.1.0` (`DEC-0054`); no blanket `**/Admin*.js` in `globIgnores` (`DEC-0102`); no `thinkingLevel`+`functionDeclarations` on `gemini-4-live` (`DEC-0088`).

## Active Invariants (118 Rows — `DEC-0001..DEC-0118`)

| ID | Area | Key Rule (grep `DECISIONS_MASTER.md` for full text) |
| :--- | :--- | :--- |
| DEC-0001 | Canonical Exam Registry | Never insert uncataloged examName strings; questions.examYear=Actual Exam Year, exam_cycle=batch, exam_cycles.exam_year=Notification Year. |
| DEC-0002 | Routing & Mobile UX | In-app <ArrowLeft /> returns to hierarchical logical parent; Andro… |
| DEC-0003 | State Architecture | Single authoritative controller per state dimension; active exam/s… |
| DEC-0004 | Offline & Storage | Render UI in 0ms from local IndexedDB; network acts strictly as ba… |
| DEC-0005 | App Launch & Auth | Preserve OAuth token extraction in useAppBootstrap.ts before hash… |
| DEC-0006 | Authentication | Root / serves as unified auth portal; guest login is strictly bann… |
| DEC-0007 | Web Platform (MWG) | Native <dialog>, Popover API (@starting-style), CSS Anchor Positio… |
| DEC-0008 | Mobile UX / Android | Native tactile touch ripples/scaling (active:scale-95), zero web b… |
| DEC-0009 | Telemetry & Observability | Emit diagnostic events without PII (exam_selected, quiz_generated,… |
| DEC-0010 | Development Workflow | Slot 1 = 3000 (main owner), Slot 2 = 3001 (worker-1), Slot 3 = 300… |
| DEC-0011 | Social Messaging UI | Deep Indigo/Violet gradients & Slate glassmorphic cards while stri… |
| DEC-0012 | Touch Gestures & Audio | Axis-lock touch swipe ($ |
| DEC-0013 | Workflow & Governance | Never end a chat without running Phase 4 closeout; never read hist… |
| DEC-0014 | Admin Mock Tests CMS | Never revert Mock Test creation/editing to a side drawer or wrap Q… |
| DEC-0015 | Admin QuestionBuilder | Never scan unpaged .from('questions') for filter metadata, never c… |
| DEC-0016 | Admin Mock Tests CMS & High-Card… | Preserve URL-synced filters with cross-tab category retention, enf… |
| DEC-0017 | Mock Tests RBAC RLS, Schedule Vi… | Never grant cross-user SELECT on user_test_attempts or expose answ… |
| DEC-0018 | Assessment DB Nomenclature & Reg… | Always import remote assessment table/RPC identifiers from DB_TABL… |
| DEC-0019 | Student Prepared Mock Tests & Ca… | Always resolve exam pages via resolveCanonicalExamSlug() / doesTex… |
| DEC-0020 | Student TestDetailPage & Attempt… | Always read Number(test.negative_marks ?? 0), use .maybeSingle() i… |
| DEC-0021 | Live Timed CBT Mock Runner (/exa… | Always hydrate prepared mock questions in 100-UUID chunks (.is('de… |
| DEC-0022 | Prepared Mock Scoring & Solution… | Provide a dual-view switcher on PreparedMockResultPage (View A: Sc… |
| DEC-0023 | Student Resume ("Continue Learni… | Deduplicate Continue Learning to 1 sanitized DTO per testId (in_pr… |
| DEC-0024 | Admin Mock Test Analytics | Never persist user_id, profiles, or raw answers JSONB in admin ana… |
| DEC-0025 | Admin Shell, Command Palette & R… | Always wrap Admin <Outlet /> in a route-keyed <ErrorBoundary> + <S… |
| DEC-0026 | Question Bank & Mock Test Prep S… | Standardize all question queries on DB_TABLES.BANK.QUESTIONS; coor… |
| DEC-0027 | Mock Tests SWR Caching, Cross-Fe… | Enforce MOCK_SWR_STALE_TIMES_MS / ADMIN_CMS_STALE_TIME_MS with { f… |
| DEC-0028 | Gen 1B Security Sign-Off, Androi… | Never reopen cross-user mock_test_attempts SELECT or grant anon EX… |
| DEC-0029 | Student UX Simplification, Custo… | Keep Home (/dashboard) strictly to 4 sections (Greeting with Today… |
| DEC-0030 | Paid-App Shell, Swipeable Rails,… | Keep global header hidden via isHeaderHiddenRoute on /mcqs/test-se… |
| DEC-0031 | Paid Mock Courses, My Purchase R… | Preserve My Purchase label across MainLayout, SidePanel, and Purch… |
| DEC-0032 | /mcqs/test-series Android Horizo… | Keep /mcqs/test-series root focused strictly on Series rails (relo… |
| DEC-0033 | Question Taxonomy SSOT (13 Subje… | Enforce canonical 13-subject (subject, topic, subTopic) triples vi… |
| DEC-0034 | Course Bundles, 1:1 Gesture Swip… | Leaderboard), examOnboardingRegistry + Eduquity Palette Sync, MIND… |
| DEC-0035 | Result Analytics, Solution Maste… | Unattempted \ |
| DEC-0036 | Automated Email Verification Flo… | Never treat document.referrer.includes("android-app://") as standa… |
| DEC-0037 | Free Email + 6-Digit OTP Auth | Always use a single <input type="text" inputMode="numeric" autoCom… |
| DEC-0038 | Email Signup Timeout Resilience… | Keep AUTH_EMAIL_TIMEOUT_MS = 30000 for /auth/v1/(signup\ |
| DEC-0039 | Auth UI/UX Architecture | Create Account and Password \ |
| DEC-0040 | QuizConfig Hierarchy, Permutatio… | Preserve the 5 semantic card colors + matching ActiveFiltersBar ch… |
| DEC-0041 | Admin-Only Blueprints, Studio/No… | Keep Exam Blueprints (God-Mode) strictly Admin-only across McqsQui… |
| DEC-0042 | Unique Username Sign-In, profile… | Enforce lowercase unique 3–24 char [a-z0-9_.] usernames (UNIQUE (l… |
| DEC-0043 | public_profiles Security Split,… | Never widen public.profiles SELECT RLS beyond (SELECT auth.uid())… |
| DEC-0044 | Unified Auth Recovery, Bounce-Fr… | Never display @noemail.mindflow.internal in any UI or dispatch Ema… |
| DEC-0045 | Progressive Community/Chat Verif… | Keep Community/Chat reads instant while gating writes via useVerif… |
| DEC-0046 | WhatsApp-Parity Chatroom, Multi-… | Keep all chatroom overlays wrapped in <NativeDialog> (<dialog open… |
| DEC-0047 | Chatroom Receipts & Storage RLS,… | Never broaden client UPDATE RLS on chat_room_messages to peers or… |
| DEC-0048 | Native Push Alerts, Bi-Direction… | Always canonicalize URLs via canonicalizeChatMediaUrl() before DB… |
| DEC-0049 | Live Chat Inbox/Broadcast Speed,… | Always pass active roomIds to useSafeInboxRealtimeSync and resolve… |
| DEC-0050 | Play Store Google Sign-In Loop R… | Never re-enable forceCodeForRefreshToken: true in capacitor.config… |
| DEC-0051 | Mock Solutions Hub, Dedicated So… | Never write Reattempt Mode answers/timers to localStorage, Indexed… |
| DEC-0052 | Dedicated Solution Page Android… | Keep Dedicated Solution View 100% edge-to-edge without floating ca… |
| DEC-0053 | CI Quality Gates, Mounted downlo… | Keep npm run typecheck and npm run test (vitest --run --pool=forks… |
| DEC-0054 | Android Auth Pinning, Env/Config… | Always pin com.google.android.gms:play-services-auth:18.1.0 (never… |
| DEC-0055 | Data/Storage Barrel DAG & Mock T… | Keep src/features/mock-tests/api/mockTestsApi.ts, src/features/adm… |
| DEC-0056 | Admin Mock Cover Art & Prompt Go… | Always execute mock-cover-ritual + MF-COVER-16x9-V1 for Mock Serie… |
| DEC-0057 | Admin Category Cover Upload & Op… | Keep <CoverImageField /> shared between SeriesDrawer and CategoryD… |
| DEC-0058 | UI Monolith Split & PWA Precache… | Keep auth state/refs/effects/DPDP handlers inside AuthPage.tsx (pu… |
| DEC-0059 | Solution Viewer, CBT Shell, Sync… | Always compute pace smileys via resolvePaceSmileyStatus (returning… |
| DEC-0060 | Unified 4-Interface Test Archite… | Keep 4 clean student exam interfaces: upgraded LearningSession (in… |
| DEC-0061 | Admin Question Builder Filter Pa… | Keep deterministic .order('id', { ascending: false }) tie-breaking… |
| DEC-0062 | Secondary Header, Dark-Mode, Det… | Keep ROUTES.SETTINGS.MY_REPORTS mounted to <MyReportsPage /> and R… |
| DEC-0063 | 3-Tier Entitlement SWR, Locked-P… | Never prefetch or retain paid test question payloads after !access… |
| DEC-0064 | Quiz/Mock UX, Durable Instant Pa… | EN+हिं Toggle (LearningSession/QuizQuestionDisplay/QuizOption), Du… |
| DEC-0065 | Quiz Mobile Toolbar, Unified Aud… | Keep Learning toolbar strictly single-row with cycling <Languages… |
| DEC-0066 | Learning Mode Timer Stability, C… | Keep useLearningTimer onTimeUp/onTick in refs so setInterval depen… |
| DEC-0067 | Test, Series & Solution Elevatio… | Ongoing \ |
| DEC-0068 | SOTA 3D Crew Avatar, FSRS v5 Dig… | Keep CrewAvatar3D lazy-loaded (CrewAvatarStage) with visibility/of… |
| DEC-0069 | Live AI Edge Proxy (Cloudflare P… | Never forward ping, pong, or auth control frames to Gemini BidiGen… |
| DEC-0070 | Unified Cute 3D Mindy Avatar, De… | Never feed userAnalyser or mic volume into CrewAvatar3D mouth vise… |
| DEC-0071 | Flexible Series-Level Test Modes… | Learning)** |
| DEC-0072 | BPSC TRE Part-Wise Fixed-Order E… | Admin builder .order('created_at', desc) scrambled PYQ test sequen… |
| DEC-0073 | Admin-Controlled Learning Mode T… | Previously, every Prepared Mock Test launched in Learning Mode def… |
| DEC-0074 | Scheduled Test Roadmap Lock View… | Never return question_ids, sections, or anon execute access from g… |
| DEC-0075 | Admin Schedule-Lock Bypass for U… | Keep { includeScheduled } defaulting strictly to false across all… |
| DEC-0076 | Daily RC Mock Timings, Compact P… | Pause & Exit Pause Dialog Across Mock & Learning** |
| DEC-0077 | Haladyna/NBME Option Quality Val… | Never turn subjective Haladyna option-length/testwiseness hints in… |
| DEC-0078 | Global 15-Subject Taxonomy Harde… | Preserve questions_taxonomy_completeness_check (NULL tuples allowe… |
| DEC-0079 | Zero-Bloat Admin Inline Question… | Keep LazyAdminEditQuestionModal strictly lazy-loaded (React.lazy)… |
| DEC-0080 | Custom Quiz Timers & Storage-Eff… | Custom 1–360m + Pace Pill) with Dual Client/Postgres Validation (c… |
| DEC-0081 | Mobile Reading Comprehension Pas… | Never reintroduce mobile < lg max-h-[*dvh], overflow-y-auto, overs… |
| DEC-0082 | Mindy 3D Girl Avatar, Hindi/Engl… | Keep CrewAvatar3D lazy-loaded behind CrewAvatarStage with <CrewMas… |
| DEC-0083 | Markdown / KaTeX Rendering Pipel… | Never run DOMPurify before <ReactMarkdown> or enable rehypeRaw on… |
| DEC-0084 | Question Map Accordion Stability… | Never pass unstable default sections = [] arrays into accordion re… |
| DEC-0085 | Bilingual Explanation Filtering… | Never revert isHindiDominantLine() to raw < 3 non-Devanagari lengt… |
| DEC-0086 | BPSC TRE 4.0 Expert Mock Series… | Never move or recreate existing BPSC TRE 4 RC tests with new UUIDs… |
| DEC-0087 | BPSC TRE 4.0 Dual-View (Day-Wise… | Empty PYQ Papers 0 tab confused TRE 4 learners; tracks needed a un… |
| DEC-0088 | Talk to Mindy Overhaul, Unified… | portrait), Decluttered AIHome + Relocated FsrsMemoryCurveCard (/to… |
| DEC-0089 | Test Series Detail UI Declutter,… | Keep TestsListPage above-the-fold clean (Settings/Filter trigger o… |
| DEC-0090 | Exam UX/Perf Polish Batch A, Mut… | Keep CBT Submit dialog counts mutually exclusive summing strictly… |
| DEC-0091 | Exam Core Performance & Structur… | Marked CBT Palettes, Merged 62.4px LearningSession Header + Mobile… |
| DEC-0092 | Exam Security, Server-Side Scori… | Never expose correct, explanation*, ask_ai_explanation, or ai_meta… |
| DEC-0093 | SSOT English-Subject Language Po… | Route all question/passage/option/TTS/Copy language decisions thro… |
| DEC-0094 | Centralized Match-the-Column Tou… | Never apply touch-pan-x (without pan-y) onto <table>, .mf-table-sc… |
| DEC-0095 | Centralized AI Icons (MindFlowAi… | Route all AI icon surfaces through MindFlowAiIcon.tsx; never dump… |
| DEC-0096 | Chat with AI Multimodal PDF, Ima… | Always keep chat-ai backwards-compatible with { role, content } ca… |
| DEC-0097 | Dedicated "Your Progress" Lifeti… | Learning Tabs, Local-Day Streaks, Pure SVG Accuracy Trend, Canonic… |
| DEC-0098 | App-Wide Centralization Sweep (C… | Route every clipboard copy through copyTextToClipboard() / copyTex… |
| DEC-0099 | Result TDZ Circular-Chunk Elimin… | Keep shared Unified/HAST/property-information/hastscript/character… |
| DEC-0100 | Hardened Paid Enrollment Lifecyc… | Never re-grant anon or client write privileges on public.payments… |
| DEC-0101 | Gen 2 Automated Vitest & Playwri… | Keep E2E exam specs mocking DB_RPCS.GET_EXAM_QUESTIONS_FOR_ATTEMPT… |
| DEC-0102 | Bundle Budget, Safe PWA Precache… | Never use blanket **/Admin*.js / **/admin*.js in workbox.globIgnor… |
| DEC-0103 | Hands-Free Live Viva Engine, Cro… | Never trust raw AI verdict: "correct" when student_choice_letter/o… |
| DEC-0104 | Gen 2 Release Sign-Off, Non-Bloc… | Keep primary Inter and secondary Google Fonts stylesheets non-bloc… |
| DEC-0105 | FSRS v5 Daily Plan Deep Wiring,… | Always read DB_TABLES.BANK.MASTERY & DB_RPCS.* in masteryService,… |
| DEC-0106 | Unified Modular AI Quota Engine,… | Keep live_talk billed strictly in exact cumulative seconds on Asia… |
| DEC-0107 | Anti-Humming Live Viva Grading,… | Always withhold [CONFIDENTIAL ANSWER_KEY] in MCQ native-tool paylo… |
| DEC-0108 | Smart Weak-Topic & Mistake Maste… | Keep isStrictCanonicalPracticeSubject() as the single launcher tax… |
| DEC-0109 | Remote App Config 3-Tier Least-P… | Never place upi_id, internal proxy URLs, feature flags, or audit l… |
| DEC-0110 | Remote Config Hub Shell, Scoped… | Keep previewConfig scoped strictly to explicitly previewed section… |
| DEC-0111 | Approved Startup Intro Modules (… | Keep all intro modules lazy-loaded via IntroRegistry.ts (isAvailab… |
| DEC-0112 | System Ops, Feature Flags, Sched… | Never move remote maintenance/update blocking above <AppProvider>… |
| DEC-0113 | Remote Config Side-Track Batch 2… | Never reintroduce direct supabase.from('app_ui_config') UPI reads… |
| DEC-0114 | Solution Language Forwarding, Re… | Keep includeExplanations: false on UnifiedResultHubView Solutions… |
| DEC-0115 | Current Affairs Month-Wise \ | Current Affairs series like IAS-PCS FACTORY CA 2026 (678 Qs across… |
| DEC-0116 | AI Multi-Provider Fallback (open… | Gemini free-tier RPM/RPD bursts stalled AI Tutor, Chat, and questi… |
| DEC-0117 | AI Runtime RPC Reliability (repo… | Never reintroduce a duplicate character varying 7-arg overload alo… |
| DEC-0118 | Test Series Dual-Mode UX (TestsL… | Default dual-mode series pages to 'mock' without destructively alt… |
| DEC-0119 | Live AI Resilience & Voice-End | Keep 'reconnecting' audio alive, compression+18m rollover, end_call |
| DEC-0120 | Quiz Zoom, Selective Rationale & Doubt Chat | em-scaled zoom, 1-pair rationale+peek, 15-subj multi-turn chat |
| DEC-0121 | v4 Bilingual Timeline & Chrome | timeline.when BiText, HI chrome, SSOT card lang, bi warnings |
| DEC-0122 | Phase 7 Legacy Explanation Compaction | Keep explanation col (DROP NOT NULL), v4-aware check, NULL compact, recursive v4 HI policy |
| DEC-0123 | English-Only Stem/Options DB Guard | NULL q_hi/opts_hi on English, CHECK constraint, Edge/Admin/Importer/Live/PDF guards |
