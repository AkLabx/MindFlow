import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export interface SyncEvent {
  id: string;
  type:
    | 'flashcard_reviewed'
    | 'bookmark_toggled'
    | 'quiz_deleted'
    | 'quiz_renamed'
    | 'quiz_created'
    | 'quiz_retake_created'
    | 'quiz_submitted'
    | 'quiz_progress_saved'
    | 'mock_test_attempt_submit'
    | 'mock_test_attempt_progress'
    | 'mastery_interactions_recorded';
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
                  (existing.type === 'mock_test_attempt_submit' ||
                    existing.type === 'mock_test_attempt_progress') &&
                  String(existing.payload?.id ?? '').trim() === attemptId &&
                  String(existing.payload?.user_id ?? '').trim() === attemptUserId
                )
            );
          }
        } else if (event.type === 'mock_test_attempt_progress' && event.payload?.id) {
          const attemptId = String(event.payload.id).trim();
          const attemptUserId = String(event.payload?.user_id ?? '').trim();
          if (attemptId) {
            const hasSubmitQueued = state.queue.some(
              (existing) =>
                existing.type === 'mock_test_attempt_submit' &&
                String(existing.payload?.id ?? '').trim() === attemptId &&
                String(existing.payload?.user_id ?? '').trim() === attemptUserId
            );
            if (hasSubmitQueued) {
              return { queue: state.queue };
            }
            baseQueue = state.queue.filter(
              (existing) =>
                !(
                  existing.type === 'mock_test_attempt_progress' &&
                  String(existing.payload?.id ?? '').trim() === attemptId &&
                  String(existing.payload?.user_id ?? '').trim() === attemptUserId
                )
            );
          }
        } else if (event.type === 'quiz_progress_saved' && event.payload?.quizId) {
          const quizId = String(event.payload.quizId).trim();
          if (quizId) {
            const hasTerminalQueued = state.queue.some(
              (existing) =>
                (existing.type === 'quiz_submitted' &&
                  String(existing.payload?.p_quiz_id ?? '').trim() === quizId) ||
                (existing.type === 'quiz_deleted' &&
                  String(existing.payload?.quizId ?? '').trim() === quizId)
            );
            if (hasTerminalQueued) {
              return { queue: state.queue };
            }
            baseQueue = state.queue.filter(
              (existing) =>
                !(
                  existing.type === 'quiz_progress_saved' &&
                  String(existing.payload?.quizId ?? '').trim() === quizId
                )
            );
          }
        } else if (
          (event.type === 'quiz_submitted' && event.payload?.p_quiz_id) ||
          (event.type === 'quiz_deleted' && event.payload?.quizId)
        ) {
          const quizId = String(
            event.type === 'quiz_submitted' ? event.payload.p_quiz_id : event.payload.quizId
          ).trim();
          if (quizId) {
            baseQueue = state.queue.filter(
              (existing) =>
                !(
                  existing.type === 'quiz_progress_saved' &&
                  String(existing.payload?.quizId ?? '').trim() === quizId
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
