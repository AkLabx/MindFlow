import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { CANONICAL_EXAMS, matchesCanonicalExam } from '@/features/dashboard/constants/examRegistry';
import { telemetry } from '@/lib/telemetry';

const EXAM_CONTEXT_STORAGE_KEY = 'mindflow_exam_context_v1';

export interface ExamContextState {
  /** Active single exam focus (e.g., 'ssc_cgl') */
  activeExamId: string;
  /** List of user-pinned target exams for quick switching (multi-exam preparation) */
  pinnedExamIds: string[];

  setActiveExam: (examId: string, source?: 'strip' | 'modal' | 'banner' | 'hub' | 'config' | 'onboarding') => void;
  /** Restores exam context from remote profile metadata only when local storage has no explicit choice yet. */
  hydrateFromRemoteTargetExam: (rawTargetExam: string | null | undefined) => boolean;
  pinExam: (examId: string) => void;
  unpinExam: (examId: string) => void;
  togglePinExam: (examId: string) => void;
  setPinnedExams: (examIds: string[]) => void;
  resetExamContext: () => void;
}

export const useExamContextStore = create<ExamContextState>()(
  persist(
    (set, get) => ({
      activeExamId: 'ssc_cgl',
      pinnedExamIds: ['ssc_cgl', 'bpsc'], // Default to the top 2 exams in MindFlow

      setActiveExam: (examId: string, source = 'strip') => {
        const { pinnedExamIds } = get();
        // Automatically pin if it was not already pinned
        const nextPinned = pinnedExamIds.includes(examId)
          ? pinnedExamIds
          : [...pinnedExamIds, examId];

        set({
          activeExamId: examId,
          pinnedExamIds: nextPinned,
        });

        telemetry.emit('exam_selected', {
          examId,
          source: source === 'onboarding' ? 'config' : source,
        });
      },

      hydrateFromRemoteTargetExam: (rawTargetExam: string | null | undefined) => {
        const trimmed = String(rawTargetExam ?? '').trim();
        if (!trimmed) return false;
        try {
          if (typeof window !== 'undefined' && window.localStorage.getItem(EXAM_CONTEXT_STORAGE_KEY)) {
            return false;
          }
        } catch {
          // Proceed in memory if localStorage is unavailable
        }
        const normalized = trimmed.toLowerCase();
        const matched = CANONICAL_EXAMS.find(
          (exam) =>
            exam.id.toLowerCase() === normalized ||
            exam.displayName.toLowerCase() === normalized ||
            exam.shortCode.toLowerCase() === normalized ||
            matchesCanonicalExam(exam, trimmed)
        );
        if (!matched) return false;
        const { pinnedExamIds } = get();
        const nextPinned = pinnedExamIds.includes(matched.id)
          ? pinnedExamIds
          : [...pinnedExamIds, matched.id];
        set({
          activeExamId: matched.id,
          pinnedExamIds: nextPinned,
        });
        return true;
      },

      pinExam: (examId: string) => {
        const { pinnedExamIds } = get();
        if (!pinnedExamIds.includes(examId)) {
          set({ pinnedExamIds: [...pinnedExamIds, examId] });
        }
      },

      unpinExam: (examId: string) => {
        const { pinnedExamIds, activeExamId } = get();
        // Prevent unpinning all exams - keep at least one
        if (pinnedExamIds.length <= 1) return;

        const nextPinned = pinnedExamIds.filter((id) => id !== examId);
        set({
          pinnedExamIds: nextPinned,
          activeExamId: activeExamId === examId ? nextPinned[0] : activeExamId,
        });
      },

      togglePinExam: (examId: string) => {
        const { pinnedExamIds } = get();
        if (pinnedExamIds.includes(examId)) {
          get().unpinExam(examId);
        } else {
          get().pinExam(examId);
        }
      },

      setPinnedExams: (examIds: string[]) => {
        if (!examIds || examIds.length === 0) return;
        const validIds = examIds.filter((id) =>
          CANONICAL_EXAMS.some((e) => e.id === id)
        );
        if (validIds.length === 0) return;

        set({
          pinnedExamIds: validIds,
          activeExamId: validIds.includes(get().activeExamId)
            ? get().activeExamId
            : validIds[0],
        });
      },

      resetExamContext: () => {
        set({
          activeExamId: 'ssc_cgl',
          pinnedExamIds: ['ssc_cgl', 'bpsc'],
        });
      },
    }),
    {
      name: EXAM_CONTEXT_STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
    }
  )
);
