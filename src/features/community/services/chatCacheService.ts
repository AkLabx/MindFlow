import { ChatRoom, ChatMessage } from '../api/chatApi';

const DB_NAME = 'MindFlowCommunityChatDB';
const DB_VERSION = 1;
const ROOMS_STORE = 'rooms';
const MESSAGES_STORE = 'messages';
const SYNC_META_STORE = 'sync_meta';
const MAX_CACHED_MESSAGES_PER_ROOM = 200;
const DRAFT_STORAGE_PREFIX = 'mindflow_chat_draft_';

export interface ChatRoomDraft {
  text: string;
  replyingTo?: {
    id: string;
    sender_id?: string;
    sender_name?: string;
    text_content: string;
    media_type?: string | null;
    media_url?: string | null;
  } | null;
  updatedAt: number;
}

class ChatCacheService {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDB(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    if (typeof window === 'undefined' || !window.indexedDB) {
      return Promise.reject(new Error('IndexedDB is not available in this environment'));
    }

    this.dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        if (!db.objectStoreNames.contains(ROOMS_STORE)) {
          db.createObjectStore(ROOMS_STORE, { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains(MESSAGES_STORE)) {
          const msgStore = db.createObjectStore(MESSAGES_STORE, { keyPath: 'id' });
          msgStore.createIndex('room_id', 'room_id', { unique: false });
          msgStore.createIndex('created_at', 'created_at', { unique: false });
        }

        if (!db.objectStoreNames.contains(SYNC_META_STORE)) {
          db.createObjectStore(SYNC_META_STORE, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        this.dbPromise = null;
        reject(request.error);
      };
    });

    return this.dbPromise;
  }

  // --- Rooms Cache ---

  async getCachedRooms(): Promise<ChatRoom[]> {
    try {
      const db = await this.getDB();
      return new Promise((resolve) => {
        const tx = db.transaction(ROOMS_STORE, 'readonly');
        const store = tx.objectStore(ROOMS_STORE);
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  }

  async saveCachedRooms(rooms: ChatRoom[]): Promise<void> {
    try {
      if (!rooms || rooms.length === 0) return;
      const db = await this.getDB();
      const tx = db.transaction(ROOMS_STORE, 'readwrite');
      const store = tx.objectStore(ROOMS_STORE);
      for (const room of rooms) {
        store.put(room);
      }
    } catch (e) {
      console.warn('[ChatCache] Failed to save rooms cache:', e);
    }
  }

  // --- Messages Cache ---

  async getCachedMessages(roomId: string): Promise<ChatMessage[]> {
    try {
      const db = await this.getDB();
      return new Promise((resolve) => {
        const tx = db.transaction(MESSAGES_STORE, 'readonly');
        const store = tx.objectStore(MESSAGES_STORE);
        const index = store.index('room_id');
        const req = index.getAll(IDBKeyRange.only(roomId));

        req.onsuccess = () => {
          const msgs: ChatMessage[] = req.result || [];
          // Sort chronologically (oldest at top, newest at bottom)
          msgs.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
          resolve(msgs);
        };
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  }

  async saveCachedMessages(roomId: string, messages: ChatMessage[]): Promise<void> {
    try {
      if (!messages || messages.length === 0) return;
      const db = await this.getDB();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(MESSAGES_STORE, 'readwrite');
        const store = tx.objectStore(MESSAGES_STORE);
        for (const msg of messages) {
          store.put({ ...msg, room_id: roomId });
        }

        const index = store.index('room_id');
        const req = index.getAll(IDBKeyRange.only(roomId));
        req.onsuccess = () => {
          const allRoomMsgs: ChatMessage[] = req.result || [];
          if (allRoomMsgs.length > MAX_CACHED_MESSAGES_PER_ROOM) {
            allRoomMsgs.sort(
              (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            );
            const excessCount = allRoomMsgs.length - MAX_CACHED_MESSAGES_PER_ROOM;
            for (let i = 0; i < excessCount; i += 1) {
              store.delete(allRoomMsgs[i].id);
            }
          }
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) {
      console.warn('[ChatCache] Failed to save messages cache:', e);
    }
  }

  async upsertCachedMessage(message: ChatMessage): Promise<void> {
    try {
      const db = await this.getDB();
      await new Promise<void>((resolve) => {
        const tx = db.transaction(MESSAGES_STORE, 'readwrite');
        const store = tx.objectStore(MESSAGES_STORE);
        store.put(message);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (e) {
      console.warn('[ChatCache] Failed to upsert message:', e);
    }
  }

  // --- Draft Persistence (Per Room) ---

  getChatDraft(roomId: string): ChatRoomDraft | null {
    if (!roomId || typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const raw = window.localStorage.getItem(`${DRAFT_STORAGE_PREFIX}${roomId}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as ChatRoomDraft;
      if (!parsed || (typeof parsed.text !== 'string' && !parsed.replyingTo)) return null;
      if (!parsed.text?.trim() && !parsed.replyingTo) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  saveChatDraft(roomId: string, draft: Omit<ChatRoomDraft, 'updatedAt'>): void {
    if (!roomId || typeof window === 'undefined' || !window.localStorage) return;
    try {
      const hasContent = Boolean(draft.text?.trim() || draft.replyingTo);
      if (!hasContent) {
        window.localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${roomId}`);
        return;
      }
      const payload: ChatRoomDraft = {
        text: draft.text || '',
        replyingTo: draft.replyingTo || null,
        updatedAt: Date.now(),
      };
      window.localStorage.setItem(`${DRAFT_STORAGE_PREFIX}${roomId}`, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }

  clearChatDraft(roomId: string): void {
    if (!roomId || typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.removeItem(`${DRAFT_STORAGE_PREFIX}${roomId}`);
    } catch {
      // Ignore
    }
  }

  async deleteCachedMessage(messageId: string): Promise<void> {
    try {
      const db = await this.getDB();
      const tx = db.transaction(MESSAGES_STORE, 'readwrite');
      const store = tx.objectStore(MESSAGES_STORE);
      store.delete(messageId);
    } catch (e) {
      console.warn('[ChatCache] Failed to delete cached message:', e);
    }
  }

  async updateMessageStatus(messageId: string, status: ChatMessage['status']): Promise<void> {
    try {
      const db = await this.getDB();
      const tx = db.transaction(MESSAGES_STORE, 'readwrite');
      const store = tx.objectStore(MESSAGES_STORE);
      const getReq = store.get(messageId);
      getReq.onsuccess = () => {
        const msg = getReq.result;
        if (msg) {
          msg.status = status;
          store.put(msg);
        }
      };
    } catch (e) {
      console.warn('[ChatCache] Failed to update message status:', e);
    }
  }
}

export const chatCacheService = new ChatCacheService();
