import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface SyncEvent {
  id: string;
  type: 'flashcard_reviewed' | 'bookmark_toggled' | 'quiz_deleted' | 'quiz_renamed' | 'quiz_created' | 'quiz_submitted' | 'mock_test_attempt_submit';
  payload: any;
  timestamp: number;
}

interface SyncState {
  queue: SyncEvent[];
  addEvent: (event: Omit<SyncEvent, 'id' | 'timestamp'>) => void;
  removeEvents: (eventIds: string[]) => void;
  clearQueue: () => void;
  resetStore: () => void;
}

export const useSyncStore = create<SyncState>()(
  persist(
    (set) => ({
      queue: [],

      addEvent: (event) => set((state) => {
        let baseQueue = state.queue;
        if (event.type === 'mock_test_attempt_submit' && event.payload?.id) {
          const attemptId = String(event.payload.id).trim();
          const attemptUserId = String(event.payload?.user_id ?? '').trim();
          if (attemptId) {
            baseQueue = state.queue.filter(
              (existing) =>
                !(
                  existing.type === 'mock_test_attempt_submit' &&
                  String(existing.payload?.id ?? '').trim() === attemptId &&
                  String(existing.payload?.user_id ?? '').trim() === attemptUserId
                )
            );
          }
        } else if (event.type === 'bookmark_toggled' && event.payload?.questionId) {
          const questionId = String(event.payload.questionId).trim();
          if (questionId) {
            baseQueue = state.queue.filter(
              (existing) =>
                !(
                  existing.type === 'bookmark_toggled' &&
                  String(existing.payload?.questionId ?? '').trim() === questionId
                )
            );
          }
        }

        return {
          queue: [
            ...baseQueue,
            {
              ...event,
              id: crypto.randomUUID(),
              timestamp: Date.now()
            }
          ]
        };
      }),

      removeEvents: (eventIds) => set((state) => ({
        queue: state.queue.filter(event => !eventIds.includes(event.id))
      })),

      clearQueue: () => set({ queue: [] }),
      resetStore: () => set({ queue: [] })
    }),
    {
      name: 'mindflow-sync-queue',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
