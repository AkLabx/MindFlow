import { SYNC_METADATA_STORE, openDB } from './indexedDbCore';

export interface DbMaintenanceTarget {
    pruneStaleActiveSessions: (maxAgeDays?: number) => Promise<number>;
    clearIdiomMetadataCache: () => Promise<void>;
    clearOwsMetadataCache: () => Promise<void>;
    clearSynonymMetadataCache: () => Promise<void>;
    clearBookmarks: () => Promise<void>;
    clearSynonymInteractions: () => Promise<void>;
    clearOWSInteractions: () => Promise<void>;
    clearIdiomInteractions: () => Promise<void>;
    clearActiveSessions: () => Promise<void>;
    clearHistory: () => Promise<void>;
    clearSavedQuizzes: () => Promise<void>;
    clearCustomBanks: () => Promise<void>;
    clearChatData: () => Promise<void>;
    deleteCacheEntriesByPrefix?: (prefixes: string[]) => Promise<void>;
}

/**
 * Creates `sync_metadata` cache/timestamp methods for `MindFlowDB`.
 */
export const createSyncMetadataMethods = () => ({
    getSyncTimestamp: async (key: string): Promise<string | null> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNC_METADATA_STORE, 'readonly');
            const store = transaction.objectStore(SYNC_METADATA_STORE);
            const request = store.get(key);

            request.onsuccess = () => resolve(request.result ? request.result.timestamp : null);
            request.onerror = (event) => reject((event.target as IDBRequest).error);
        });
    },

    setSyncTimestamp: async (key: string, timestamp: string): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNC_METADATA_STORE, 'readwrite');
            const store = transaction.objectStore(SYNC_METADATA_STORE);
            const request = store.put({ key, timestamp });

            request.onsuccess = () => resolve();
            request.onerror = (event) => reject((event.target as IDBRequest).error);
        });
    },

    getCacheEntry: async <T = unknown>(key: string): Promise<{ key: string; data: T; updatedAt: number } | null> => {
        if (typeof indexedDB === 'undefined') return null;
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNC_METADATA_STORE, 'readonly');
            const store = transaction.objectStore(SYNC_METADATA_STORE);
            const request = store.get(key);

            request.onsuccess = () => resolve((request.result as { key: string; data: T; updatedAt: number }) ?? null);
            request.onerror = (event) => reject((event.target as IDBRequest).error);
        });
    },

    setCacheEntry: async <T = unknown>(key: string, data: T): Promise<void> => {
        if (typeof indexedDB === 'undefined') return;
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNC_METADATA_STORE, 'readwrite');
            const store = transaction.objectStore(SYNC_METADATA_STORE);
            const request = store.put({ key, data, updatedAt: Date.now() });

            request.onsuccess = () => resolve();
            request.onerror = (event) => reject((event.target as IDBRequest).error);
        });
    },

    /**
     * Deletes cached entries from `sync_metadata` whose key matches any supplied prefix.
     */
    deleteCacheEntriesByPrefix: async (prefixes: string[]): Promise<void> => {
        if (typeof indexedDB === 'undefined') return;
        const cleanPrefixes = prefixes.map((p) => String(p ?? '').trim()).filter(Boolean);
        if (cleanPrefixes.length === 0) return;

        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNC_METADATA_STORE, 'readwrite');
            const store = transaction.objectStore(SYNC_METADATA_STORE);
            const request = store.openKeyCursor();

            request.onsuccess = (event) => {
                const cursor = (event.target as IDBRequest<IDBCursor | null>).result;
                if (!cursor) return;
                const key = String(cursor.key ?? '');
                if (cleanPrefixes.some((prefix) => key.startsWith(prefix))) {
                    store.delete(cursor.primaryKey);
                }
                cursor.continue();
            };

            transaction.oncomplete = () => resolve();
            transaction.onerror = (event) => reject((event.target as IDBRequest).error);
        });
    },
});

/**
 * Creates cross-store maintenance routines (`enforceStorageQuota`, `clearAllUserData`)
 * delegating through `getDb()` so method spies remain intact without circular dependencies.
 */
export const createStorageMaintenanceMethods = (getDb: () => DbMaintenanceTarget) => ({
    /**
     * Proactive Storage Quota Eviction Engine (Constitution Section 7.3).
     * If origin storage utilization exceeds 80%, evicts ephemeral audio/PDF caches first,
     * followed by stale active session snapshots and refillable vocab metadata caches.
     */
    enforceStorageQuota: async (): Promise<{ checked: boolean; evicted: boolean; ratio?: number }> => {
        if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
            return { checked: false, evicted: false };
        }
        try {
            const estimate = await navigator.storage.estimate();
            const usage = estimate.usage || 0;
            const quota = estimate.quota || 0;
            if (!quota || quota <= 0) {
                return { checked: true, evicted: false, ratio: 0 };
            }

            const ratio = usage / quota;
            if (ratio <= 0.8) {
                return { checked: true, evicted: false, ratio };
            }

            let evicted = false;

            if (typeof caches !== 'undefined') {
                const cacheNames = await caches.keys();
                for (const name of cacheNames) {
                    if (/voice|audio|pdf|export|media|temp/i.test(name) && !/workbox-precache/i.test(name)) {
                        const deleted = await caches.delete(name);
                        if (deleted) evicted = true;
                    }
                }
            }

            const target = getDb();
            const prunedCount = await target.pruneStaleActiveSessions(7);
            if (prunedCount > 0) evicted = true;

            const postEstimate = await navigator.storage.estimate();
            const postRatio = postEstimate.quota ? (postEstimate.usage || 0) / postEstimate.quota : 0;
            if (postRatio > 0.8) {
                await Promise.all([
                    target.clearIdiomMetadataCache(),
                    target.clearOwsMetadataCache(),
                    target.clearSynonymMetadataCache(),
                ]);
                evicted = true;
            }

            return { checked: true, evicted, ratio };
        } catch (err) {
            console.warn('[StorageQuota] Failed to enforce storage quota:', err);
            return { checked: false, evicted: false };
        }
    },

    /**
     * Clears all user-related data (Quizzes, Custom Banks, History, Bookmarks, Vocab, Chat) from IndexedDB.
     */
    clearAllUserData: async (): Promise<void> => {
        const target = getDb();
        await Promise.all([
            target.clearBookmarks(),
            target.clearSynonymInteractions(),
            target.clearOWSInteractions(),
            target.clearIdiomInteractions(),
            target.clearActiveSessions(),
            target.clearHistory(),
            target.clearSavedQuizzes(),
            target.clearCustomBanks(),
            target.clearChatData(),
            target.deleteCacheEntriesByPrefix?.(['fsrs_mastery_twin_v1_', 'user_mastery_cache_v1_']) ?? Promise.resolve(),
        ]);
    },
});
