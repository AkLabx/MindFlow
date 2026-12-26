// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({
    supabase: {
        auth: {
            getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
            getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
        from: vi.fn(() => ({
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            order: vi.fn().mockResolvedValue({ data: [], error: null }),
        })),
        rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    },
}));

import {
    db,
    saveChatConversation,
    getChatConversations,
    deleteChatConversation,
    saveChatMessage,
    getChatMessages,
    deleteChatMessagesAfter,
} from '@/lib/db';
import * as mockTestsApi from '../api/mockTestsApi';
import * as adminTestSeriesApi from '@/features/admin/test-series/api/adminTestSeriesApi';

describe('Gen 2 Step 5O — Decomposed Barrel Contracts & MindFlowDB v15 Preservation', () => {
    it('preserves all MindFlowDB v15 object store methods and standalone AI chat exports on @/lib/db', () => {
        const expectedDbMethods = [
            '_pushToSupabase',
            'saveCustomBank',
            'getCustomBanks',
            'getCustomBank',
            'deleteCustomBank',
            'clearCustomBanks',
            'pruneStaleActiveSessions',
            'saveActiveSession',
            'getActiveSession',
            'clearActiveSession',
            'clearActiveSessions',
            'deleteQuiz',
            'saveQuiz',
            'getQuiz',
            'getAllSavedQuizzes',
            'updateQuizProgress',
            'updateQuizName',
            'clearSavedQuizzes',
            'saveQuizHistory',
            'clearHistory',
            'getQuizHistory',
            'saveBookmark',
            'removeBookmark',
            'clearBookmarks',
            'getAllBookmarks',
            'clearQuizMetadataCache',
            'deleteQuizMetadataCache',
            'saveQuizMetadataCache',
            'getQuizMetadataCache',
            'clearChatData',
            'saveSynonymInteraction',
            'getAllSynonymInteractions',
            'clearSynonymInteractionsMode',
            'clearSynonymInteractions',
            'saveOWSInteraction',
            'getAllOWSInteractions',
            'clearOWSInteractionsMode',
            'clearIdiomInteractionsMode',
            'clearOWSInteractions',
            'saveIdiomInteraction',
            'getAllIdiomInteractions',
            'clearIdiomInteractions',
            'saveIdiomMetadataCache',
            'clearIdiomMetadataCache',
            'clearOwsMetadataCache',
            'clearSynonymMetadataCache',
            'getIdiomMetadataCache',
            'saveOwsMetadataCache',
            'getOwsMetadataCache',
            'saveSynonymMetadataCache',
            'getSynonymMetadataCache',
            'getSyncTimestamp',
            'setSyncTimestamp',
            'getCacheEntry',
            'setCacheEntry',
            'deleteCacheEntriesByPrefix',
            'enforceStorageQuota',
            'clearAllUserData',
        ] as const;

        for (const method of expectedDbMethods) {
            expect(typeof (db as Record<string, unknown>)[method]).toBe('function');
        }

        expect(typeof saveChatConversation).toBe('function');
        expect(typeof getChatConversations).toBe('function');
        expect(typeof deleteChatConversation).toBe('function');
        expect(typeof saveChatMessage).toBe('function');
        expect(typeof getChatMessages).toBe('function');
        expect(typeof deleteChatMessagesAfter).toBe('function');
    });

    it('preserves all public runtime exports on mockTestsApi barrel', () => {
        const expectedExports = [
            'MOCK_SWR_STALE_TIMES_MS',
            'MOCK_CACHE_INVALIDATED_EVENT',
            'MOCK_CACHE_VERSION_KEY',
            'QUESTION_REPORT_REASONS',
            'normalizeMockSeriesType',
            'normalizeMockTestType',
            'normalizeCourseType',
            'isMockSeriesPaid',
            'fetchActiveExamCategories',
            'fetchPublishedTestSeries',
            'fetchPublishedTests',
            'fetchPreparedMockTestsByExam',
            'fetchAllPublishedMockSeriesCatalog',
            'fetchLiveMockTests',
            'resolveMockTestAccess',
            'fetchUserCourseEntitlements',
            'fetchUserPurchaseReceipts',
            'submitCoursePaymentRequest',
            'fetchTestLeaderboard',
            'fetchUserTestAttempts',
            'computeSeriesProgressStats',
            'fetchUserSeriesAttempts',
            'computePreparedMockScore',
            'computePreparedMockSubjectBreakdown',
            'buildContinueLearningItems',
            'fetchContinueLearningItems',
            'normalizePreparedMockQuestion',
            'fetchPreparedMockTestQuestions',
            'resolveQuestionPaletteStatus',
            'startOrResumePreparedMockAttempt',
            'savePreparedMockAttemptProgress',
            'submitPreparedMockAttempt',
            'fetchPreparedMockAttemptById',
            'fetchMockTestQuestionStats',
            'fetchQuestionSolutionFeedback',
            'upsertQuestionSolutionFeedback',
            'submitQuestionReport',
            'invalidateMockTestsCatalogCaches',
            'invalidatePreparedMockQuestionCaches',
            'clearPreparedMockTestsCache',
        ] as const;

        for (const name of expectedExports) {
            expect((mockTestsApi as Record<string, unknown>)[name]).toBeDefined();
        }
    });

    it('preserves all public runtime exports on adminTestSeriesApi barrel', () => {
        const expectedExports = [
            'SERIES_SELECT_QUERY',
            'TEST_SELECT_QUERY',
            'ADMIN_CMS_STALE_TIME_MS',
            'SERIES_COVER_CLOUDINARY_FOLDER',
            'SERIES_COVER_MAX_BYTES',
            'SERIES_COVER_ALLOWED_MIME_TYPES',
            'stripHtmlToSnippet',
            'getCachedAdminCategoriesSnapshot',
            'getCachedAdminSeriesSnapshot',
            'getCachedAdminTestsSnapshot',
            'invalidateMockTestAnalyticsCache',
            'invalidateAdminCmsCatalogCaches',
            'fetchExamCategories',
            'createExamCategory',
            'updateExamCategory',
            'deleteExamCategory',
            'fetchTestSeries',
            'validateSeriesCoverFile',
            'optimizeSeriesCoverUrl',
            'sanitizeSeriesThumbnailUrl',
            'createTestSeries',
            'updateTestSeries',
            'deleteTestSeries',
            'fetchTests',
            'fetchTestById',
            'createTest',
            'updateTest',
            'deleteTest',
            'buildClonedTestName',
            'validateTestForPublish',
            'cloneTest',
            'validateQuestionIds',
            'computeMockTestAnalytics',
            'getCachedMockTestAnalyticsSnapshot',
            'readMockTestAnalyticsIndexedDBCache',
            'fetchMockTestAnalytics',
        ] as const;

        for (const name of expectedExports) {
            expect((adminTestSeriesApi as Record<string, unknown>)[name]).toBeDefined();
        }
    });
});
