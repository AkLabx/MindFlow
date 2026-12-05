export interface DBSaveOptions {
    skipRemotePush?: boolean;
}

export type SyncPushEntityType =
    | 'quiz'
    | 'history'
    | 'bookmark'
    | 'synonym_interaction'
    | 'ows_interaction'
    | 'idiom_interaction';

export const DB_NAME = 'MindFlowDB';
export const DB_VERSION = 15;

// DEC-0004: Keep local browser IndexedDB store names ('saved_quizzes', 'quiz_history') unchanged to preserve offline caches; remote Supabase sync uses DB_TABLES.QUIZ.*
export const STORE_NAME = 'saved_quizzes';
export const HISTORY_STORE_NAME = 'quiz_history';
export const BOOKMARKS_STORE_NAME = 'global_bookmarks';
export const SYNONYM_STORE_NAME = 'synonym_interactions';
export const CHAT_CONVERSATIONS_STORE = 'chat_conversations';
export const CHAT_MESSAGES_STORE = 'chat_messages';
export const ACTIVE_SESSION_STORE = 'active_test_session';
export const OWS_STORE_NAME = 'ows_interactions';
export const IDIOM_STORE_NAME = 'idiom_interactions';
export const IDIOM_METADATA_STORE = 'idiom_metadata_cache';
export const QUIZ_METADATA_STORE = 'quiz_metadata_cache';
export const SYNC_METADATA_STORE = 'sync_metadata';
export const OWS_METADATA_STORE = 'ows_metadata_cache';
export const SYNONYM_METADATA_STORE = 'synonym_metadata_cache';
export const CUSTOM_QUIZ_BANKS_STORE = 'custom_quiz_banks';

/**
 * Opens a connection to the IndexedDB database.
 *
 * This helper function handles the logic for opening the database and upgrading the schema
 * if necessary. It ensures every MindFlowDB v15 object store and index exists.
 *
 * @returns {Promise<IDBDatabase>} A promise that resolves to the opened IDBDatabase instance.
 */
export const openDB = (): Promise<IDBDatabase> => {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = (event.target as IDBOpenDBRequest).result;
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(HISTORY_STORE_NAME)) {
                db.createObjectStore(HISTORY_STORE_NAME, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(BOOKMARKS_STORE_NAME)) {
                db.createObjectStore(BOOKMARKS_STORE_NAME, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(SYNONYM_STORE_NAME)) {
                db.createObjectStore(SYNONYM_STORE_NAME, { keyPath: 'wordId' });
            }
            if (!db.objectStoreNames.contains(CHAT_CONVERSATIONS_STORE)) {
                db.createObjectStore(CHAT_CONVERSATIONS_STORE, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(ACTIVE_SESSION_STORE)) {
                db.createObjectStore(ACTIVE_SESSION_STORE, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(CHAT_MESSAGES_STORE)) {
                const messageStore = db.createObjectStore(CHAT_MESSAGES_STORE, { keyPath: 'id' });
                messageStore.createIndex('conversation_id', 'conversation_id', { unique: false });
            }
            if (!db.objectStoreNames.contains(OWS_STORE_NAME)) {
                db.createObjectStore(OWS_STORE_NAME, { keyPath: 'wordId' });
            }
            if (!db.objectStoreNames.contains(IDIOM_STORE_NAME)) {
                db.createObjectStore(IDIOM_STORE_NAME, { keyPath: 'idiomId' });
            }
            if (!db.objectStoreNames.contains(IDIOM_METADATA_STORE)) {
                db.createObjectStore(IDIOM_METADATA_STORE, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(QUIZ_METADATA_STORE)) {
                db.createObjectStore(QUIZ_METADATA_STORE, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(SYNC_METADATA_STORE)) {
                db.createObjectStore(SYNC_METADATA_STORE, { keyPath: 'key' });
            }
            if (!db.objectStoreNames.contains(OWS_METADATA_STORE)) {
                db.createObjectStore(OWS_METADATA_STORE, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(CUSTOM_QUIZ_BANKS_STORE)) {
                db.createObjectStore(CUSTOM_QUIZ_BANKS_STORE, { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains(SYNONYM_METADATA_STORE)) {
                db.createObjectStore(SYNONYM_METADATA_STORE, { keyPath: 'id' });
            }
        };

        request.onsuccess = (event) => {
            resolve((event.target as IDBOpenDBRequest).result);
        };

        request.onerror = (event) => {
            reject((event.target as IDBOpenDBRequest).error);
        };
    });
};

/**
 * Background push helper to sync local entity changes to Supabase if authenticated.
 */
export const pushToSupabase = async (
    type: SyncPushEntityType,
    data: any
): Promise<void> => {
    try {
        const { syncService } = await import('../syncService');
        await syncService.pushEntityChange(type, data);
    } catch (e) {
        console.error('Background push error:', e);
    }
};
