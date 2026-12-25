import { pushToSupabase } from './db/indexedDbCore';
import { createQuizAndHistoryStoreMethods } from './db/quizAndHistoryStores';
import { createVocabAndChatStoreMethods } from './db/vocabAndChatStores';
import { createSyncMetadataMethods, createStorageMaintenanceMethods } from './db/syncMetadataCache';

export type { DBSaveOptions } from './db/indexedDbCore';
export type {
    SynonymInteraction,
    IdiomInteraction,
    OWSInteraction,
    AIChatAudioAttachment,
    AIChatConversation,
    AIChatDocument,
    AIChatMessage,
} from './db/vocabAndChatStores';
export {
    saveChatConversation,
    getChatConversations,
    deleteChatConversation,
    saveChatMessage,
    getChatMessages,
    deleteChatMessagesAfter,
} from './db/vocabAndChatStores';

const quizAndHistoryStores = createQuizAndHistoryStoreMethods(() => db);
const vocabAndChatStores = createVocabAndChatStoreMethods(() => db);
const syncMetadataMethods = createSyncMetadataMethods();
const storageMaintenanceMethods = createStorageMaintenanceMethods(() => db);

/**
 * Database abstraction layer for local storage using native IndexedDB (`MindFlowDB` v15).
 *
 * Provides methods to CRUD quiz, vocab, bookmark, sync metadata, and AI chat data locally
 * in the user's browser, preserving offline-first persistence (`DEC-0004`, `DEC-0018`).
 */
export const db = {
    _pushToSupabase: pushToSupabase,
    ...quizAndHistoryStores,
    ...vocabAndChatStores,
    ...syncMetadataMethods,
    ...storageMaintenanceMethods,
};
