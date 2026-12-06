import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { useSettingsStore } from '../../../stores/useSettingsStore';

export interface QuizSettingsState {
  isTimerEnabled: boolean;
  toggleTimer: () => void;
  /** Unified mirror of useSettingsStore.isSoundEnabled (SSOT) */
  isSoundEnabled: boolean;
  toggleSound: () => void;
  /** Unified mirror of useSettingsStore.isHapticEnabled (SSOT) */
  isHapticEnabled: boolean;
  toggleHaptics: () => void;
  isExplanationEnabled: boolean;
  toggleExplanation: () => void;
  /** When true, smoothly auto-scrolls to explanation after answering in Learning Mode; when false, displays a 1-tap "See Explanation ↓" pill. */
  autoScrollToExplanation: boolean;
  toggleAutoScrollToExplanation: () => void;
}

export const useQuizSettingsStore = create<QuizSettingsState>()(
  persist(
    (set) => ({
      isTimerEnabled: true,
      toggleTimer: () => set((state) => ({ isTimerEnabled: !state.isTimerEnabled })),

      isSoundEnabled: useSettingsStore.getState().isSoundEnabled,
      toggleSound: () => {
        useSettingsStore.getState().toggleSound();
        set({ isSoundEnabled: useSettingsStore.getState().isSoundEnabled });
      },

      isHapticEnabled: useSettingsStore.getState().isHapticEnabled,
      toggleHaptics: () => {
        useSettingsStore.getState().toggleHaptics();
        set({ isHapticEnabled: useSettingsStore.getState().isHapticEnabled });
      },

      isExplanationEnabled: true,
      toggleExplanation: () => set((state) => ({ isExplanationEnabled: !state.isExplanationEnabled })),

      autoScrollToExplanation: true,
      toggleAutoScrollToExplanation: () =>
        set((state) => ({ autoScrollToExplanation: !state.autoScrollToExplanation })),
    }),
    {
      name: 'quiz-settings',
      storage: createJSONStorage(() => localStorage),
      // Keep audio/haptics strictly sourced from useSettingsStore (SSOT)
      partialize: (state) => ({
        isTimerEnabled: state.isTimerEnabled,
        isExplanationEnabled: state.isExplanationEnabled,
        autoScrollToExplanation: state.autoScrollToExplanation,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          const globalSettings = useSettingsStore.getState();
          state.isSoundEnabled = globalSettings.isSoundEnabled;
          state.isHapticEnabled = globalSettings.isHapticEnabled;
        }
      },
    }
  )
);

// Keep useQuizSettingsStore mirrors synchronized whenever SettingsPage updates useSettingsStore
useSettingsStore.subscribe((next) => {
  const current = useQuizSettingsStore.getState();
  if (
    current.isSoundEnabled !== next.isSoundEnabled ||
    current.isHapticEnabled !== next.isHapticEnabled
  ) {
    useQuizSettingsStore.setState({
      isSoundEnabled: next.isSoundEnabled,
      isHapticEnabled: next.isHapticEnabled,
    });
  }
});
