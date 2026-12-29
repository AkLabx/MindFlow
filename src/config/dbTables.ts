/**
 * Centralized Supabase PostgreSQL Table & RPC Registry for MindFlow Assessments.
 *
 * NOTE (`DEC-0004`): Local browser IndexedDB object store names in `src/lib/db.ts`
 * (`'saved_quizzes'`, `'quiz_history'`) remain intentionally separate so existing
 * offline user caches are never wiped. Always use `DB_TABLES` for remote Supabase
 * `.from(...)` queries and PostgREST relational embeds.
 */
export const DB_TABLES = {
  /** Block A — Admin-Prepared Preset Mock Tests (`mock_*`) */
  MOCK: {
    CATEGORIES: 'mock_categories',
    SERIES: 'mock_series',
    BUNDLE_ITEMS: 'mock_series_bundle_items',
    TESTS: 'mock_tests',
    ATTEMPTS: 'mock_test_attempts',
  },
  /** Block B — Custom Student Quizzes (`quiz_*`) */
  QUIZ: {
    SESSIONS: 'quiz_sessions',
    SESSION_QUESTIONS: 'quiz_session_questions',
    SESSION_RESULTS: 'quiz_session_results',
  },
  /** Core Question Bank & Adaptive Mastery */
  BANK: {
    QUESTIONS: 'questions',
    MASTERY: 'user_question_mastery',
    SUBJECT_METADATA_CACHE: 'subject_metadata_cache',
    EXAM_CATALOG: 'exam_catalog',
    EXAM_CYCLES: 'exam_cycles',
    TAXONOMY: 'question_taxonomy',
    SOLUTION_FEEDBACK: 'question_solution_feedback',
    QUESTION_REPORTS: 'question_reports',
  },
  /** Exam Blueprints */
  BLUEPRINT: {
    BLUEPRINTS: 'user_exam_blueprints',
    SEEN_QUESTIONS: 'blueprint_seen_questions',
  },
  /** Answer Key & Ranker Engine */
  RANKER: {
    CONFIGS: 'exam_configs',
    SUBMISSIONS: 'exam_submissions',
    SECTION_RESULTS: 'exam_section_results',
    STATS_SNAPSHOTS: 'exam_stats_snapshots',
    OFFICIAL_KEYS: 'official_answer_keys',
  },
  BILLING: {
    PAYMENTS: 'payments',
    ENTITLEMENTS: 'user_course_entitlements',
  },
  USER: {
    PROFILES: 'profiles',
    PUBLIC_PROFILES: 'public_profiles',
  },
  /** Community & Direct Chat */
  CHAT: {
    ROOMS: 'chat_rooms',
    PARTICIPANTS: 'chat_participants',
    MESSAGES: 'chat_room_messages',
    REACTIONS: 'chat_message_reactions',
    LIKES: 'chat_message_likes',
    HIDDEN: 'chat_message_hidden',
    STARRED: 'chat_starred_messages',
    DEVICE_PUSH_TOKENS: 'device_push_tokens',
  },
  /** AI Features, Quotas & Usage */
  AI: {
    FEATURE_CONFIG: 'ai_feature_config',
    USER_USAGE_DAILY: 'ai_user_usage_daily',
    RESET_EVENTS: 'ai_quota_reset_events',
    REQUEST_LOGS: 'ai_request_logs',
    TASK_CONFIG: 'ai_task_config',
    MODEL_RUNTIME: 'ai_model_runtime',
  },
  /** Remote App Administration & Config (3-Tier Least-Privilege) */
  CONFIG: {
    UI_CONFIG: 'app_ui_config',
    RUNTIME_CONFIG: 'app_runtime_config',
    FEATURE_FLAGS: 'app_feature_flags',
    REVISIONS: 'app_config_revisions',
  },
} as const;

export const DB_RPCS = {
  MOCK_LEADERBOARD: 'get_test_leaderboard',
  GET_TEST_LEADERBOARD: 'get_test_leaderboard',
  GET_MOCK_TEST_LEADERBOARD: 'get_mock_test_leaderboard',
  GET_MOCK_TEST_QUESTION_STATS: 'get_mock_test_question_stats',
  GET_EXAM_QUESTIONS_FOR_ATTEMPT: 'get_exam_questions_for_attempt',
  GET_EXAM_SOLUTIONS_FOR_ATTEMPT: 'get_exam_solutions_for_attempt',
  SUBMIT_MOCK_TEST_ATTEMPT: 'submit_mock_test_attempt',
  APPLY_SERIES_ATTEMPT_MODE_TO_TESTS: 'apply_series_attempt_mode_to_tests',
  GET_SERIES_PUBLISHED_TESTS_SUMMARY: 'get_series_published_tests_summary',
  GET_SERIES_UPCOMING_TESTS_PREVIEW: 'get_series_upcoming_tests_preview',
  SUBMIT_QUESTION_REPORT: 'submit_question_report',
  CREATE_QUIZ_SESSION: 'create_quiz_session',
  SUBMIT_QUIZ_SESSION: 'submit_quiz_session',
  RETAKE_QUIZ_SESSION: 'retake_quiz_session',
  CLONE_SHARED_QUIZ: 'clone_shared_quiz',
  EXPORT_USER_DATA: 'export_user_data',
  BACKFILL_USER_QUESTION_MASTERY: 'backfill_user_question_mastery',
  CLEANUP_ORPHANED_BRIDGE_ROWS: 'cleanup_orphaned_bridge_rows',
  GET_USER_PERFORMANCE_METRICS: 'get_user_performance_metrics',
  RECORD_QUESTION_INTERACTIONS: 'record_question_interactions',
  RESET_USER_ANALYTICS: 'reset_user_analytics',
  SUBMIT_COURSE_PAYMENT_REQUEST: 'submit_course_payment_request',
  LOOKUP_STUDENT_FOR_ENROLLMENT: 'lookup_student_for_enrollment',
  ADMIN_ACTIVATE_COURSE_ENTITLEMENT: 'admin_activate_course_entitlement',
  ADMIN_REJECT_COURSE_PAYMENT_REQUEST: 'admin_reject_course_payment_request',
  ADMIN_REVOKE_COURSE_ENTITLEMENT: 'admin_revoke_course_entitlement',
  ADMIN_EXTEND_COURSE_ENTITLEMENT: 'admin_extend_course_entitlement',
  GET_QUESTION_TAXONOMY_TREE: 'get_question_taxonomy_tree',
  CHECK_USERNAME_AVAILABLE: 'check_username_available',
  RESOLVE_LOGIN_IDENTIFIER: 'resolve_login_identifier',
  MARK_CHAT_ROOM_READ: 'mark_chat_room_read',
  MARK_CHAT_MESSAGES_DELIVERED: 'mark_chat_messages_delivered',
  GET_CHAT_INBOX_SUMMARY: 'get_chat_inbox_summary',
  GET_CHAT_INBOX_EXTENDED: 'get_chat_inbox_extended',
  DELETE_CHAT_MESSAGE_FOR_ME: 'delete_chat_message_for_me',
  DELETE_CHAT_MESSAGE_FOR_EVERYONE: 'delete_chat_message_for_everyone',
  CREATE_OR_GET_DIRECT_CHAT_ROOM: 'create_or_get_direct_chat_room',
  REGISTER_DEVICE_PUSH_TOKEN: 'register_device_push_token',
  REVOKE_DEVICE_PUSH_TOKEN: 'revoke_device_push_token',
  UPSERT_WEB_PUSH_SUBSCRIPTION: 'upsert_web_push_subscription',
  EDIT_CHAT_MESSAGE: 'edit_chat_message',
  FORWARD_CHAT_MESSAGES: 'forward_chat_messages',
  UPDATE_CHAT_PARTICIPANT_PREFS: 'update_chat_participant_prefs',
  SET_ROOM_DISAPPEARING_MODE: 'set_room_disappearing_mode',
  TOGGLE_CHAT_MESSAGE_STAR: 'toggle_chat_message_star',
  GET_MY_AI_QUOTA_OVERVIEW: 'get_my_ai_quota_overview',
  ADMIN_GET_USER_AI_QUOTA: 'admin_get_user_ai_quota',
  ADMIN_RESET_USER_AI_QUOTA: 'admin_reset_user_ai_quota',
  ADMIN_RESET_ALL_AI_QUOTAS: 'admin_reset_all_ai_quotas',
} as const;
