import { supabase } from '../supabase';
import {
    CHAT_CONVERSATIONS_STORE,
    CHAT_MESSAGES_STORE,
    DBSaveOptions,
    IDIOM_METADATA_STORE,
    IDIOM_STORE_NAME,
    OWS_METADATA_STORE,
    OWS_STORE_NAME,
    SYNONYM_METADATA_STORE,
    SYNONYM_STORE_NAME,
    SyncPushEntityType,
    openDB,
} from './indexedDbCore';

export interface SynonymInteraction {
    wordId: string;
    wordString: string;
    masteryLevel: 'new' | 'familiar' | 'mastered';
    dailyChallengeScore?: number;
    gamificationScore?: number;
    viewedExplanation?: boolean;
    viewedWordFamily?: boolean;
    lastInteractedAt: string;
}

export interface IdiomInteraction {
    status?: 'mastered' | 'tricky' | 'review' | 'clueless';
    next_review_at?: string;
    swipe_velocity?: number;
    idiomId: string;
    known_ows: boolean;
    lastInteractedAt: string;
}

export interface OWSInteraction {
    wordId: string;
    known_ows: boolean;
    lastInteractedAt: string;
}

export interface AIChatConversation {
    id: string; // UUID
    title: string;
    created_at: string; // ISO string
    updated_at: string;
}

export interface AIChatDocument {
    name: string;
    mimeType: string;
    data: string;
    isText: boolean;
    sizeBytes?: number;
}

export interface AIChatAudioAttachment {
    data: string;
    mimeType: string;
    durationSec?: number;
    sizeBytes?: number;
}

export interface AIChatMessage {
    id: string; // UUID
    conversation_id: string;
    role: 'user' | 'assistant' | 'system';
    content: string;
    image?: string;
    audio?: AIChatAudioAttachment;
    documents?: AIChatDocument[];
    created_at: string;
}

export interface VocabPushDelegate {
    _pushToSupabase: (type: SyncPushEntityType, data: any) => Promise<void>;
}

/**
 * Creates IndexedDB store methods for vocab (Synonym/OWS/Idiom) interactions,
 * vocab metadata caches, and clearing AI chat stores.
 */
export const createVocabAndChatStoreMethods = (getDb: () => VocabPushDelegate) => ({
    clearChatData: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const tx = dbInstance.transaction([CHAT_CONVERSATIONS_STORE, CHAT_MESSAGES_STORE], 'readwrite');
            tx.objectStore(CHAT_CONVERSATIONS_STORE).clear();
            tx.objectStore(CHAT_MESSAGES_STORE).clear();
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
        });
    },

    /**
     * Saves a synonym interaction.
     */
    saveSynonymInteraction: async (interaction: SynonymInteraction, options?: DBSaveOptions): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNONYM_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(SYNONYM_STORE_NAME);
            const request = store.put(interaction);

            request.onsuccess = () => {
                if (!options?.skipRemotePush) {
                    getDb()._pushToSupabase('synonym_interaction', interaction);
                }
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Retrieves all synonym interactions.
     */
    getAllSynonymInteractions: async (): Promise<SynonymInteraction[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNONYM_STORE_NAME, 'readonly');
            const store = transaction.objectStore(SYNONYM_STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },

    clearSynonymInteractionsMode: async (mode: 'basic' | 'review'): Promise<void> => {
        const dbInstance = await openDB();

        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user) {
                if (mode === 'basic') {
                    await supabase.from('user_synonym_interactions')
                        .update({ is_read: false })
                        .eq('user_id', session.user.id);
                } else {
                    await supabase.from('user_synonym_interactions')
                        .update({ status: null, next_review_at: null, swipe_velocity: null })
                        .eq('user_id', session.user.id);
                }
            }
        } catch (e) {
            console.error('Failed to clear Supabase Synonym interactions', e);
        }

        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNONYM_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(SYNONYM_STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => {
                const items = request.result;
                items.forEach((item: any) => {
                    if (mode === 'basic') {
                        item.is_read = false;
                    } else {
                        delete item.status;
                        delete item.next_review_at;
                        delete item.swipe_velocity;
                    }
                    store.put(item);
                });
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Clears all synonym interactions.
     */
    clearSynonymInteractions: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNONYM_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(SYNONYM_STORE_NAME);
            const request = store.clear();

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Saves an OWS interaction.
     */
    saveOWSInteraction: async (interaction: OWSInteraction, options?: DBSaveOptions): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(OWS_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(OWS_STORE_NAME);
            const request = store.put(interaction);

            request.onsuccess = () => {
                if (!options?.skipRemotePush) {
                    getDb()._pushToSupabase('ows_interaction', interaction);
                }
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Retrieves all OWS interactions.
     */
    getAllOWSInteractions: async (): Promise<OWSInteraction[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(OWS_STORE_NAME, 'readonly');
            const store = transaction.objectStore(OWS_STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },

    clearOWSInteractionsMode: async (mode: 'basic' | 'review'): Promise<void> => {
        const dbInstance = await openDB();

        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user) {
                if (mode === 'basic') {
                    await supabase.from('user_ows_interactions')
                        .update({ is_read: false })
                        .eq('user_id', session.user.id);
                } else {
                    await supabase.from('user_ows_interactions')
                        .update({ status: null, next_review_at: null, swipe_velocity: null })
                        .eq('user_id', session.user.id);
                }
            }
        } catch (e) {
            console.error('Failed to clear Supabase OWS interactions', e);
        }

        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(OWS_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(OWS_STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => {
                const items = request.result;
                items.forEach((item: any) => {
                    if (mode === 'basic') {
                        item.known_ows = false;
                    } else {
                        delete item.status;
                        delete item.next_review_at;
                        delete item.swipe_velocity;
                    }
                    store.put(item);
                });
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    },

    clearIdiomInteractionsMode: async (mode: 'basic' | 'review'): Promise<void> => {
        const dbInstance = await openDB();

        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (session?.user) {
                if (mode === 'basic') {
                    await supabase.from('user_idiom_interactions')
                        .update({ is_read: false })
                        .eq('user_id', session.user.id);
                } else {
                    await supabase.from('user_idiom_interactions')
                        .update({ status: null, next_review_at: null, swipe_velocity: null })
                        .eq('user_id', session.user.id);
                }
            }
        } catch (e) {
            console.error('Failed to clear Supabase Idiom interactions', e);
        }

        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(IDIOM_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(IDIOM_STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => {
                const items = request.result;
                items.forEach((item: any) => {
                    if (mode === 'basic') {
                        item.known_ows = false;
                    } else {
                        delete item.status;
                        delete item.next_review_at;
                        delete item.swipe_velocity;
                    }
                    store.put(item);
                });
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Clears all OWS interactions.
     */
    clearOWSInteractions: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(OWS_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(OWS_STORE_NAME);
            const request = store.clear();

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Saves an Idiom interaction.
     */
    saveIdiomInteraction: async (interaction: IdiomInteraction, options?: DBSaveOptions): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(IDIOM_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(IDIOM_STORE_NAME);
            const request = store.put(interaction);

            request.onsuccess = () => {
                if (!options?.skipRemotePush) {
                    getDb()._pushToSupabase('idiom_interaction', interaction);
                }
                resolve();
            };
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Retrieves all Idiom interactions.
     */
    getAllIdiomInteractions: async (): Promise<IdiomInteraction[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(IDIOM_STORE_NAME, 'readonly');
            const store = transaction.objectStore(IDIOM_STORE_NAME);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Clears all Idiom interactions.
     */
    clearIdiomInteractions: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(IDIOM_STORE_NAME, 'readwrite');
            const store = transaction.objectStore(IDIOM_STORE_NAME);
            const request = store.clear();

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Saves Idiom Metadata to cache.
     */
    saveIdiomMetadataCache: async (metadata: any[]): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(IDIOM_METADATA_STORE, 'readwrite');
            const store = transaction.objectStore(IDIOM_METADATA_STORE);

            store.clear();

            metadata.forEach((item) => {
                store.put(item);
            });

            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    },

    clearIdiomMetadataCache: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve) => {
            const tx = dbInstance.transaction(IDIOM_METADATA_STORE, 'readwrite');
            tx.objectStore(IDIOM_METADATA_STORE).clear();
            tx.oncomplete = () => resolve();
        });
    },

    clearOwsMetadataCache: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve) => {
            const tx = dbInstance.transaction(OWS_METADATA_STORE, 'readwrite');
            tx.objectStore(OWS_METADATA_STORE).clear();
            tx.oncomplete = () => resolve();
        });
    },

    clearSynonymMetadataCache: async (): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve) => {
            const tx = dbInstance.transaction(SYNONYM_METADATA_STORE, 'readwrite');
            tx.objectStore(SYNONYM_METADATA_STORE).clear();
            tx.oncomplete = () => resolve();
        });
    },

    /**
     * Retrieves Idiom Metadata from cache.
     */
    getIdiomMetadataCache: async (): Promise<any[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(IDIOM_METADATA_STORE, 'readonly');
            const store = transaction.objectStore(IDIOM_METADATA_STORE);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Saves OWS Metadata to cache.
     */
    saveOwsMetadataCache: async (metadata: any[]): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(OWS_METADATA_STORE, 'readwrite');
            const store = transaction.objectStore(OWS_METADATA_STORE);

            store.clear();

            metadata.forEach((item) => {
                store.put(item);
            });

            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    },

    /**
     * Retrieves OWS Metadata from cache.
     */
    getOwsMetadataCache: async (): Promise<any[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(OWS_METADATA_STORE, 'readonly');
            const store = transaction.objectStore(OWS_METADATA_STORE);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },

    /**
     * Saves Synonym Metadata to cache.
     */
    saveSynonymMetadataCache: async (metadata: any[]): Promise<void> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNONYM_METADATA_STORE, 'readwrite');
            const store = transaction.objectStore(SYNONYM_METADATA_STORE);

            store.clear();

            metadata.forEach((item) => {
                store.put(item);
            });

            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    },

    /**
     * Retrieves Synonym Metadata from cache.
     */
    getSynonymMetadataCache: async (): Promise<any[]> => {
        const dbInstance = await openDB();
        return new Promise((resolve, reject) => {
            const transaction = dbInstance.transaction(SYNONYM_METADATA_STORE, 'readonly');
            const store = transaction.objectStore(SYNONYM_METADATA_STORE);
            const request = store.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    },
});

// --- AI Chat ---

export const saveChatConversation = async (conversation: AIChatConversation): Promise<void> => {
    const dbInstance = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = dbInstance.transaction([CHAT_CONVERSATIONS_STORE], 'readwrite');
        const store = transaction.objectStore(CHAT_CONVERSATIONS_STORE);
        const request = store.put(conversation);

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
};

export const getChatConversations = async (): Promise<AIChatConversation[]> => {
    const dbInstance = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = dbInstance.transaction([CHAT_CONVERSATIONS_STORE], 'readonly');
        const store = transaction.objectStore(CHAT_CONVERSATIONS_STORE);
        const request = store.getAll();

        request.onsuccess = () => {
            const conversations = (request.result as AIChatConversation[]).sort((a, b) =>
                new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
            );
            resolve(conversations);
        };
        request.onerror = () => reject(request.error);
    });
};

export const deleteChatConversation = async (id: string): Promise<void> => {
    const dbInstance = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = dbInstance.transaction([CHAT_CONVERSATIONS_STORE, CHAT_MESSAGES_STORE], 'readwrite');

        const convStore = transaction.objectStore(CHAT_CONVERSATIONS_STORE);
        convStore.delete(id);

        const msgStore = transaction.objectStore(CHAT_MESSAGES_STORE);
        const index = msgStore.index('conversation_id');
        const request = index.openCursor(IDBKeyRange.only(id));

        request.onsuccess = (event) => {
            const cursor = (event.target as IDBRequest).result;
            if (cursor) {
                cursor.delete();
                cursor.continue();
            }
        };

        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
    });
};

export const saveChatMessage = async (message: AIChatMessage): Promise<void> => {
    const dbInstance = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = dbInstance.transaction([CHAT_MESSAGES_STORE], 'readwrite');
        const store = transaction.objectStore(CHAT_MESSAGES_STORE);
        const request = store.put(message);

        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
    });
};

export const getChatMessages = async (conversationId: string): Promise<AIChatMessage[]> => {
    const dbInstance = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = dbInstance.transaction([CHAT_MESSAGES_STORE], 'readonly');
        const store = transaction.objectStore(CHAT_MESSAGES_STORE);
        const index = store.index('conversation_id');
        const request = index.getAll(conversationId);

        request.onsuccess = () => {
            const messages = (request.result as AIChatMessage[]).sort((a, b) =>
                new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            );
            resolve(messages);
        };
        request.onerror = () => reject(request.error);
    });
};

export const deleteChatMessagesAfter = async (conversationId: string, timestamp: string): Promise<void> => {
    const dbInstance = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = dbInstance.transaction([CHAT_MESSAGES_STORE], 'readwrite');
        const store = transaction.objectStore(CHAT_MESSAGES_STORE);
        const index = store.index('conversation_id');
        const request = index.openCursor(IDBKeyRange.only(conversationId));

        request.onsuccess = (event) => {
            const cursor = (event.target as IDBRequest).result;
            if (cursor) {
                const message = cursor.value as AIChatMessage;
                if (new Date(message.created_at).getTime() >= new Date(timestamp).getTime()) {
                    cursor.delete();
                }
                cursor.continue();
            }
        };

        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
    });
};
