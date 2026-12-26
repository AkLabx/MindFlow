/**
 * Global Route Constants Registry
 *
 * This file serves as the single source of truth for all application routes.
 * Using these constants prevents typos, makes refactoring easier, and provides
 * autocompletion across the application.
 */

export const ROUTES = {
  // Core App & Auth
  HOME: '/',
  LOGIN: '/login',
  SIGNUP: '/signup',
  RESET_PASSWORD: '/reset-password',
  ONBOARDING: '/onboarding',
  DASHBOARD: '/dashboard',
  DASHBOARD_SUBJECTS: '/dashboard/subjects',
  SUBJECT: {
    ROOT: '/quiz/subject/:subjectName',
    view: (subjectName: string) => `/quiz/subject/${encodeURIComponent(subjectName)}`
  },
  SUBJECT_TOPICS: {
    ROOT: '/quiz/subject/:subjectName/topics',
    view: (subjectName: string) => `/quiz/subject/${encodeURIComponent(subjectName)}/topics`
  },
  FALLBACK: '*',

  TODAYS_PLAN: '/todays-plan',
  DAILY_MISSION: '/daily-mission',
  PROGRESS: '/progress',
  MISTAKE_NOTEBOOK: '/mistake-notebook',

  // Main Navigation Tabs
  MCQS: '/mcqs',
  PURCHASED: '/purchased',
  CUSTOM_QUIZ_STUDIO: '/mcqs',
  MCQS_UPLOAD_CUSTOM: '/mcqs/uploadcustomquiz',
  ENGLISH: '/english',
  SCHOOL: '/school',
  COMMUNITY: '/community',
  TOOLS: '/tools',
  AI: '/ai',

  // User Profile & Settings
  PROFILE: {
    ROOT: '/profile',
    SUBSCRIPTION: '/profile/subscription',
    AI_USAGE: '/profile/ai-usage',
    PREFERENCES: '/profile/preferences',
    SUPPORT: '/profile/support',
  },

  SETTINGS: {
    ROOT: '/settings',
    MY_REPORTS: '/settings/my-reports',
    DELETE_ACCOUNT: '/settings/deleteaccount',
  },
  PUBLIC_DELETION_REQUEST: '/request-account-deletion',

  NOTIFICATION: '/notification',
  MESSAGES: '/messages',
  MESSAGES_ROOM: (roomId: string | number) => `/messages/${roomId}`,

  // Quiz Feature
  QUIZ: {
    LIBRARY: '/quiz/library',
    ANALYTICS: '/quiz/analytics',
    BOOKMARKS: '/quiz/bookmarks',
    CONFIG: '/quiz/config',
    MISTAKES: '/mistake-notebook',

    SESSION: {
      learning: (id: string | number) => `/quiz/session/learning/${id}`,
      mock: (id: string | number) => `/quiz/session/mock/${id}`,
      god: (id: string | number) => `/quiz/session/god/${id}`,
    },

    live: (id: string | number) => `/quiz/live/${id}`,
  },

  // Shared matching roots
  RESULT: {
    ROOT: '/result/:quizId',
    SOLUTION_ROOT: '/result/:quizId/solution',
    view: (quizId: string | number) => `/result/${quizId}`,
    solution: (quizId: string | number) => `/result/${quizId}/solution`,
  },

  SHARE: {
    ROOT: '/share/:originalQuizId',
    view: (originalQuizId: string | number) => `/share/${originalQuizId}`,
  },

  // Vocabulary & Flashcards Feature
  FLASHCARDS: {
    SUMMARY: '/flashcards/summary',
  },

  VOCAB: {
    SYNONYMS: {
      ROOT: '/vocab/synonyms',
      CONFIG: '/vocab/synonyms/config',
      LIBRARY: '/vocab/synonyms/library',
      SESSION: {
        root: '/vocab/synonyms/session',
        dynamic: (deckId: string | number) => `/vocab/synonyms/session/${deckId}`,
      },
      RESULT: (deckId: string | number) => `/vocab/synonyms/result/${deckId}`,
      PHASE1: '/vocab/synonyms/phase1',
      LIST: '/vocab/synonyms/list',
      QUIZ: '/vocab/synonyms/quiz',
    },
    IDIOMS: {
      ROOT: '/vocab/idioms',
      CONFIG: '/vocab/idioms/config',
      LIBRARY: '/vocab/idioms/library',
      SESSION: {
        root: '/vocab/idioms/session',
        dynamic: (deckId: string | number) => `/vocab/idioms/session/${deckId}`,
      },
      RESULT: (deckId: string | number) => `/vocab/idioms/result/${deckId}`,
    },
    OWS: {
      ROOT: '/vocab/ows',
      CONFIG: '/vocab/ows/config',
      LIBRARY: '/vocab/ows/library',
      SESSION: {
        root: '/vocab/ows/session',
        dynamic: (deckId: string | number) => `/vocab/ows/session/${deckId}`,
      },
      RESULT: (deckId: string | number) => `/vocab/ows/result/${deckId}`,
    },
  },

  // Test Series / Mock Tests
  TEST_SERIES: {
    ROOT: '/mcqs/test-series',
    BPSC: '/mcqs/test-series/bpsc',
    EXAM: (examSlug: string) =>
      examSlug.startsWith(':')
        ? `/mcqs/test-series/exam/${examSlug}`
        : `/mcqs/test-series/exam/${encodeURIComponent(examSlug)}`,
    COMING_SOON: '/mcqs/test-series/coming-soon',
    CATEGORY: (categoryId: string | number) => `/mcqs/test-series/category/${categoryId}`,
    SERIES: (seriesId: string | number) => `/mcqs/test-series/series/${seriesId}`,
    TEST: (testId: string | number) => `/mcqs/test-series/test/${testId}`,
    RESULT: (testId: string | number, attemptId: string | number) =>
      `/mcqs/test-series/test/${testId}/result/${attemptId}`,
    SOLUTION: (testId: string | number, attemptId: string | number) =>
      `/mcqs/test-series/test/${testId}/result/${attemptId}/solution`,
    EXAM_RUNNER: (testId: string | number) => `/exam/${testId}`,
  },

  // Community / Social
  SOCIAL: {
    REELS: '/community/reels',
    REELS_COMMENTS: (id: string | number) => `/community/reels/${id}/comments`,
    SEARCH: '/community/search',
    USER_PROFILE: (username: string) => `/u/${username}`,
    POST: (id: string | number) => `/community/post/${id}`,
  },

  // Tools
  TOOLS_ROUTES: {
    ANSWER_KEY_CALCULATOR: '/tools/answer-key-calculator',
    FLASHCARD_MAKER: '/tools/flashcard-maker',
    BILINGUAL_PDF_MAKER: '/tools/bilingual-pdf-maker',
    TEXT_EXPORTER: '/tools/text-exporter',
    QUIZ_PDF_PPT_GENERATOR: '/tools/quiz-pdf-ppt-generator',
    ASCII_ART_HUB: '/tools/ascii-art-hub',
    ASCII_ART_NUMBER: '/tools/ascii-art/number',
    ASCII_ART_INVISIBLE_INK: '/tools/ascii-art/invisible-ink',
    ASCII_ART_STEGO: '/tools/ascii-art/stego',
  },

  // AI
  AI_ROUTES: {
    CHAT: '/ai/chat',
    TALK: '/ai/talk',
  },

  // School
  SCHOOL_ROUTES: {
    DOWNLOAD: '/school/download',
  },

  // Admin
  ADMIN: {
    ROOT: '/admin',
    OVERVIEW: '/admin/overview',
    USERS: '/admin/users',
    QUESTIONS: '/admin/questions',
    VOCAB: '/admin/vocab',
    APP_CONFIG: '/admin/app-config',
    REPORTS: '/admin/reports',
    MATERIALS: '/admin/materials',
    UPLOAD: '/admin/upload',
    UPLOAD_GK: '/admin/uploadgk',
    UPLOAD_OWS: '/admin/upload-ows',
    UPLOAD_IDIOMS: '/admin/upload-idioms',
    UPLOAD_SYNONYMS: '/admin/upload-synonyms',
    ENRICHMENT: '/admin/enrichment',
    TEST_SERIES: '/admin/test-series',
    TEST_NEW: '/admin/test-series/tests/new',
    TEST_EDIT: '/admin/test-series/tests/:testId/edit',
    TEST_EDIT_PATH: (testId: string) => `/admin/test-series/tests/${testId}/edit`,
    CONTENT: '/admin/content',
    NOTIFICATIONS: '/admin/notifications',
    FINANCIALS: '/admin/financials',
    ANALYTICS: '/admin/analytics',
  },

  // Static / Legal
  ABOUT: {
    ROOT: '/about',
    DEVELOPER_PROFILE: '/about/developer-profile',
    DEVELOPER_PROFILE_AALOK: '/about/developer-profile/aalok',
    DEVELOPER_PROFILE_DYNAMIC: (id: string | number) => `/about/developer-profile/${id}`,
    TERMS_OF_USE: '/about/terms-of-use',
    PRIVACY_POLICY: '/privacy-policy',
  }
} as const;

/**
 * Resolves the canonical student prepared mock tests route for a given exam ID.
 * BPSC routes to the dedicated `/mcqs/test-series/bpsc` path; other canonical exams
 * route to `/mcqs/test-series/exam/:examSlug`.
 */
export const getPreparedMockTestsRoute = (examId?: string | null): string => {
  const normalized = String(examId ?? '').trim().toLowerCase().replace(/-/g, '_');
  if (!normalized || normalized === 'bpsc') {
    return ROUTES.TEST_SERIES.BPSC;
  }
  return ROUTES.TEST_SERIES.EXAM(normalized);
};
