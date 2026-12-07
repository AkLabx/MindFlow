import { Question, SavedQuiz, QuizHistoryRecord } from '../../features/quiz/types';
import { QuizRuntimeState } from '../../features/quiz/types/store';
import {
    ACTIVE_SESSION_STORE,
    BOOKMARKS_STORE_NAME,
    CUSTOM_QUIZ_BANKS_STORE,
    DBSaveOptions,
    HISTORY_STORE_NAME,
    QUIZ_METADATA_STORE,
    STORE_NAME,
    SyncPushEntityType,
    openDB,
} from './indexedDbCore';

export interface DbPushDelegate {
    _pushToSupabase: (type: SyncPushEntityType, data: any) => Promise<void>;
}

/**
 * Creates IndexedDB store methods for custom quiz banks, active sessions,
 * saved quizzes, quiz history, global bookmarks, and quiz metadata cache.
 */
export const createQuizAndHistoryStoreMethods = (getDb: () => DbPushDelegate) => ({
    // --- Custom Quiz Banks ---
    saveCustomBank: async (bank: any): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(CUSTOM_QUIZ_BANKS_STORE, 'readwrite');
            const store = transaction.objectStore(CUSTOM_QUIZ_BANKS_STORE);
            const request = store.put(bank);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    getCustomBanks: async (): Promise<any[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(CUSTOM_QUIZ_BANKS_STORE, 'readonly');
            const store = transaction.objectStore(CUSTOM_QUIZ_BANKS_STORE);
            const request = store.getAll();
            request.onsuccess = () => {
                const banks = (request.result as any[]).sort((a, b) => b.createdAt - a.createdAt);
                resolve(banks);
            };
            request.onerror = () => reject(request.error);
        });
    },

    getCustomBank: async (id: string): Promise<any> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(CUSTOM_QUIZ_BANKS_STORE, 'readonly');
            const store = transaction.objectStore(CUSTOM_QUIZ_BANKS_STORE);
            const request = store.get(id);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },

    deleteCustomBank: async (id: string): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(CUSTOM_QUIZ_BANKS_STORE, 'readwrite');
            const store = transaction.objectStore(CUSTOM_QUIZ_BANKS_STORE);
            const request = store.delete(id);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    clearCustomBanks: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(CUSTOM_QUIZ_BANKS_STORE, 'readwrite');
            const store = transaction.objectStore(CUSTOM_QUIZ_BANKS_STORE);
            const request = store.clear();
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Prunes stale in-flight active session snapshots older than maxAgeDays
     * while preserving permanent saved_quizzes, quiz_history, bookmarks, and mistake records.
     */
    pruneStaleActiveSessions: async (maxAgeDays = 7): Promise<number> => {
        const dbInstance = await openDB();
        const cutoffMs = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(ACTIVE_SESSION_STORE, 'readwrite');
            const store = transaction.objectStore(ACTIVE_SESSION_STORE);
            const request = store.openCursor();
            let pruned = 0;

            request.onsuccess = (event) => {
                const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
                if (cursor) {
                    const val = cursor.value;
                    const updatedMs = val?.updatedAt ? Date.parse(val.updatedAt) : NaN;
                    if (Number.isFinite(updatedMs) && updatedMs < cutoffMs) {
                        cursor.delete();
                        pruned += 1;
                    }
                    cursor.continue();
                }
            };

            transaction.oncomplete = () => resolve(pruned);
            transaction.onerror = () => reject(transaction.error);
        });
    },

    /**
     * Enterprise: Saves active test session state for offline resilience
     */
    saveActiveSession: async (sessionId: string, state: any): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(ACTIVE_SESSION_STORE, 'readwrite');
            const store = transaction.objectStore(ACTIVE_SESSION_STORE);
            const request = store.put({ id: sessionId, sessionId, state, updatedAt: new Date().toISOString() });

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Enterprise: Retrieves active test session
     */
    getActiveSession: async (sessionId: string): Promise<any> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(ACTIVE_SESSION_STORE, 'readonly');
            const store = transaction.objectStore(ACTIVE_SESSION_STORE);
            const request = store.get(sessionId);

            request.onsuccess = () => resolve(request.result?.state || null);
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Enterprise: Clears active session upon successful submit
     */
    clearActiveSession: async (sessionId: string): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(ACTIVE_SESSION_STORE, 'readwrite');
            const store = transaction.objectStore(ACTIVE_SESSION_STORE);
            const request = store.delete(sessionId);

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    clearActiveSessions: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(ACTIVE_SESSION_STORE, 'readwrite');
            const store = transaction.objectStore(ACTIVE_SESSION_STORE);
            const request = store.clear();
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Deletes a saved quiz (and any cached active session) locally in IndexedDB first,
     * then syncs soft-deletion to Supabase or queues an offline deletion event for reconnect.
     */
    deleteQuiz: async (id: string, options?: DBSaveOptions): Promise<void> => {
        const dbInstance = await openDB();
        await new Promise<void>((resolve, reject) => {
            const transaction = dbInstance.transaction([STORE_NAME, ACTIVE_SESSION_STORE], 'readwrite');
            transaction.objectStore(STORE_NAME).delete(id);
            transaction.objectStore(ACTIVE_SESSION_STORE).delete(id);
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });

        if (options?.skipRemotePush) return;

        try {
            const { syncService } = await import('../syncService');
            await syncService.deleteSavedQuizWithOfflineFallback(id);
        } catch (e) {
            console.error('Background quiz delete error:', e);
        }
    },

    /**
     * Saves a new quiz.
     *
     * @param {SavedQuiz} quiz - The quiz object to save.
     * @returns {Promise<void>} A promise that resolves when the save is complete.
     */
    saveQuiz: async (quiz: SavedQuiz, _options?: DBSaveOptions): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);

            const request = store.put(quiz);

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Retrieves a specific quiz by its ID.
     *
     * @param {string} id - The unique identifier of the quiz to retrieve.
     * @returns {Promise<SavedQuiz | undefined>} A promise that resolves to the quiz object if found, or undefined.
     */
    getQuiz: async (id: string): Promise<SavedQuiz | undefined> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(STORE_NAME, 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.get(id);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },

    getAllSavedQuizzes: async (): Promise<SavedQuiz[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(STORE_NAME, 'readonly');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Updates the progress state of an existing quiz.
     *
     * @param {string} id - The unique identifier of the quiz to update.
     * @param {QuizRuntimeState} state - The new state object to save.
     * @returns {Promise<void>} A promise that resolves when the update is complete.
     */
    updateQuizProgress: async (id: string, state: QuizRuntimeState): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);

            const getRequest = store.get(id);

            getRequest.onsuccess = () => {
                const existing = getRequest.result as SavedQuiz | undefined;
                const updated: SavedQuiz = existing
                    ? { ...existing, state }
                    : {
                          id,
                          name: (state as any)?.quizName || 'Practice Quiz',
                          createdAt: Date.now(),
                          filters: state.filters as any,
                          mode: state.mode || 'learning',
                          questions: state.activeQuestions || [],
                          state,
                      };

                const putRequest = store.put(updated);
                putRequest.onsuccess = () => {
                    resolve();
                };
                putRequest.onerror = () => reject(putRequest.error);
            };

            getRequest.onerror = () => reject(getRequest.error);
        });
    },

    /**
     * Updates the name of an existing quiz.
     *
     * @param {string} id - The unique identifier of the quiz to rename.
     * @param {string} name - The new name for the quiz.
     * @returns {Promise<void>} A promise that resolves when the name is updated.
     */
    updateQuizName: async (id: string, name: string, options?: DBSaveOptions): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);

            const getRequest = store.get(id);

            getRequest.onsuccess = () => {
                const existing = getRequest.result as SavedQuiz | undefined;
                if (existing) {
                    const updated: SavedQuiz = { ...existing, name };
                    const putRequest = store.put(updated);
                    putRequest.onsuccess = () => {
                        if (!options?.skipRemotePush) {
                            getDb()._pushToSupabase('quiz', updated);
                        }
                        resolve();
                    };
                    putRequest.onerror = () => reject(putRequest.error);
                } else {
                    if (!options?.skipRemotePush) {
                        getDb()._pushToSupabase('quiz', { id, name });
                    }
                    resolve();
                }
            };

            getRequest.onerror = () => reject(getRequest.error);
        });
    },

    clearSavedQuizzes: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(STORE_NAME, 'readwrite');
            const store = transaction.objectStore(STORE_NAME);
            const request = store.clear();
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Saves a quiz history record to the database.
     *
     * @param {QuizHistoryRecord} record - The history record to save.
     * @returns {Promise<void>}
     */
    saveQuizHistory: async (record: QuizHistoryRecord, options?: DBSaveOptions): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(HISTORY_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(HISTORY_STORE_NAME);
            const request = store.put(record);

            request.onsuccess = () => {
                if (!options?.skipRemotePush) {
                    getDb()._pushToSupabase('history', record);
                }
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    },

    clearHistory: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(HISTORY_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(HISTORY_STORE_NAME);
            const request = store.clear();
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    getQuizHistory: async (): Promise<any[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(HISTORY_STORE_NAME, 'readonly');
            const store = transaction.objectStore(HISTORY_STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Saves a global bookmark (entire question object).
     *
     * @param {Question} question - The question object to bookmark.
     * @returns {Promise<void>}
     */
    saveBookmark: async (question: Question, options?: DBSaveOptions): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(BOOKMARKS_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(BOOKMARKS_STORE_NAME);
            const request = store.put(question);

            request.onsuccess = () => {
                if (!options?.skipRemotePush) {
                    getDb()._pushToSupabase('bookmark', question);
                }
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Removes a question from global bookmarks by its ID.
     *
     * @param {string} id - The ID of the question to remove.
     * @returns {Promise<void>}
     */
    removeBookmark: async (id: string): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(BOOKMARKS_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(BOOKMARKS_STORE_NAME);
            const request = store.delete(id);

            request.onsuccess = () => {
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    },

    clearBookmarks: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(BOOKMARKS_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(BOOKMARKS_STORE_NAME);
            const request = store.clear();

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Single-transaction batched bookmark seed (Perf #19) — avoids O(N) sequential IDB commits.
     */
    saveBookmarksBatch: async (questions: Question[]): Promise<void> => {
        if (!questions || questions.length === 0) return;
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(BOOKMARKS_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(BOOKMARKS_STORE_NAME);
            for (const q of questions) {
                if (q && q.id) {
                    store.put(q);
                }
            }
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    },

    getAllBookmarks: async (): Promise<Question[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(BOOKMARKS_STORE_NAME, 'readonly');
            const store = transaction.objectStore(BOOKMARKS_STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Wipes the entire Quiz Metadata cache (used for fresh installs or after 30 days inactivity).
     */
    clearQuizMetadataCache: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(QUIZ_METADATA_STORE, 'readwrite');
            const store = transaction.objectStore(QUIZ_METADATA_STORE);
            const request = store.clear();

            request.onsuccess = () => resolve();
            request.onerror = (event) => reject((event.target as IDBRequest).error);
        });
    },

    /**
     * Deletes explicitly given Quiz Metadata from cache (Soft Deletes Sync).
     */
    deleteQuizMetadataCache: async (ids: string[]): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(QUIZ_METADATA_STORE, 'readwrite');
            const store = transaction.objectStore(QUIZ_METADATA_STORE);

            ids.forEach((id) => {
                store.delete(id);
            });

            transaction.oncomplete = () => resolve();
            transaction.onerror = (event) => reject((event.target as IDBRequest).error);
        });
    },

    /**
     * Saves Quiz Metadata to cache.
     */
    saveQuizMetadataCache: async (metadata: any[]): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(QUIZ_METADATA_STORE, 'readwrite');
            const store = transaction.objectStore(QUIZ_METADATA_STORE);

            metadata.forEach((item) => {
                store.put(item);
            });

            transaction.oncomplete = () => resolve();
            transaction.onerror = (event) => reject((event.target as IDBRequest).error);
        });
    },

    /**
     * Retrieves Quiz Metadata from cache.
     */
    getQuizMetadataCache: async (): Promise<any[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(QUIZ_METADATA_STORE, 'readonly');
            const store = transaction.objectStore(QUIZ_METADATA_STORE);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = (event) => reject((event.target as IDBRequest).error);
        });
    },
});
