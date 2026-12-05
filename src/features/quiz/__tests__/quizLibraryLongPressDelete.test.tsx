/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SavedQuizCard } from '../components/SavedQuizCard';
import { AttemptedQuizCard } from '../components/AttemptedQuizCard';
import type { SavedQuiz } from '../types';

const { mockShowToast, mockTriggerHaptic, capturedMotionProps } = vi.hoisted(() => ({
  mockShowToast: vi.fn(),
  mockTriggerHaptic: vi.fn().mockResolvedValue(undefined),
  capturedMotionProps: [] as Array<Record<string, unknown>>,
}));

vi.mock('@/stores/useNotificationStore', () => ({
  useNotification: () => ({ showToast: mockShowToast }),
  useNotificationStore: Object.assign(
    (selector?: (s: { showToast: typeof mockShowToast }) => unknown) => {
      const state = { showToast: mockShowToast };
      return typeof selector === 'function' ? selector(state) : state;
    },
    { getState: () => ({ showToast: mockShowToast }) }
  ),
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: (...args: unknown[]) => mockTriggerHaptic(...args),
}));

vi.mock('framer-motion', () => {
  const motionCache = new Map<string, React.FC<any>>();
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    motion: new Proxy(
      {},
      {
        get: (_target, prop: string) => {
          if (!motionCache.has(prop)) {
            motionCache.set(prop, ({
              children,
              initial,
              animate,
              exit,
              transition,
              layout,
              whileTap,
              whileHover,
              drag,
              dragConstraints,
              dragElastic,
              onDragEnd,
              ...rest
            }: Record<string, unknown> & { children?: React.ReactNode }) => {
              capturedMotionProps.push({
                tag: prop,
                drag,
                dragConstraints,
                dragElastic,
                onDragEnd,
                testId: rest['data-testid'],
              });
              return React.createElement(prop, rest, children);
            });
          }
          return motionCache.get(prop)!;
        },
      }
    ),
  };
});

const makeQuiz = (overrides: Partial<SavedQuiz> = {}): SavedQuiz =>
  ({
    id: 'quiz-101',
    name: 'Polity Practice Set',
    createdAt: Date.now(),
    mode: 'learning',
    filters: { subject: 'Polity' } as any,
    questions: [
      { id: 'q1', question: 'Q1', options: ['A', 'B', 'C', 'D'], correct: 'A' } as any,
      { id: 'q2', question: 'Q2', options: ['A', 'B', 'C', 'D'], correct: 'B' } as any,
    ],
    state: {
      status: 'quiz',
      mode: 'learning',
      currentQuestionIndex: 1,
      score: 1,
      answers: { q1: 'A' },
      timeTaken: {},
      remainingTimes: {},
      quizTimeRemaining: 0,
      bookmarks: [],
      markedForReview: [],
      hiddenOptions: {},
      activeQuestions: [],
      isPaused: false,
      isToolbarExpanded: true,
    } as any,
    ...overrides,
  }) as SavedQuiz;

describe('QuizLibrary Cards: Long-Press Delete, Zero drag="x" Conflict & Touch Delete Button (v1.0.385.8.2.9)', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    capturedMotionProps.length = 0;

    // Simulate mobile touch device ((pointer: coarse) === true)
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('pointer: coarse'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    window.matchMedia = originalMatchMedia;
  });

  it('SavedQuizCard removes horizontal drag="x", triggers medium haptic + onDelete on 480ms long-press without toggling expand, and renders 44px delete button on touch devices', () => {
    const onDelete = vi.fn();
    const quiz = makeQuiz({ id: 'saved-1' });

    render(
      <MemoryRouter>
        <SavedQuizCard
          quiz={quiz}
          index={0}
          onResume={vi.fn()}
          onDelete={onDelete}
          onEditName={vi.fn()}
        />
      </MemoryRouter>
    );

    const card = screen.getByTestId('saved-quiz-card-saved-1');
    expect(card.className).toContain('select-none');
    expect(card.className).toContain('touch-pan-y');

    // Verify zero drag="x" props passed to Framer Motion (keeps SwipeableTabViewport swipes conflict-free)
    const cardMotion = capturedMotionProps.find((entry) => entry.testId === 'saved-quiz-card-saved-1');
    expect(cardMotion).toBeDefined();
    expect(cardMotion?.drag).toBeUndefined();
    expect(cardMotion?.onDragEnd).toBeUndefined();

    // Visible >=44x44px Trash2 button even when pointer: coarse is true
    const deleteBtn = screen.getByTestId('saved-quiz-delete-btn-saved-1');
    expect(deleteBtn.getAttribute('type')).toBe('button');
    expect(deleteBtn.className).toContain('min-w-[44px]');
    expect(deleteBtn.className).toContain('min-h-[44px]');

    // Long press (~480ms) triggers medium haptic + onDelete
    fireEvent.pointerDown(card, { pointerType: 'touch', clientX: 120, clientY: 200 });
    act(() => {
      vi.advanceTimersByTime(480);
    });

    expect(mockTriggerHaptic).toHaveBeenCalledWith('medium');
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete.mock.calls[0][0]).toBe('saved-1');

    // Lifting finger & synthetic click right after long-press must NOT expand the details drawer
    fireEvent.pointerUp(card, { pointerType: 'touch', clientX: 120, clientY: 200 });
    fireEvent.click(card);
    expect(screen.queryByText(/Progress/i)).toBeNull();

    // Clicking the visible Trash2 button also triggers onDelete directly
    fireEvent.click(deleteBtn);
    expect(onDelete).toHaveBeenCalledTimes(2);
  });

  it('cancels long-press delete when pointer moves >10px (horizontal tab swipe or vertical scroll) and disables long-press during isEditing', () => {
    const onDelete = vi.fn();
    const quiz = makeQuiz({ id: 'saved-2' });

    render(
      <MemoryRouter>
        <SavedQuizCard
          quiz={quiz}
          index={0}
          onResume={vi.fn()}
          onDelete={onDelete}
          onEditName={vi.fn()}
        />
      </MemoryRouter>
    );

    const card = screen.getByTestId('saved-quiz-card-saved-2');

    // Horizontal swipe > 10px cancels long-press cleanly
    fireEvent.pointerDown(card, { pointerType: 'touch', clientX: 100, clientY: 180 });
    fireEvent.pointerMove(card, { pointerType: 'touch', clientX: 118, clientY: 181 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(onDelete).not.toHaveBeenCalled();

    // Vertical scroll > 10px cancels long-press cleanly
    fireEvent.pointerDown(card, { pointerType: 'touch', clientX: 100, clientY: 180 });
    fireEvent.pointerMove(card, { pointerType: 'touch', clientX: 102, clientY: 196 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(onDelete).not.toHaveBeenCalled();

    // Long-press on an interactive child button must NOT trigger card delete
    const shareBtn = screen.getByLabelText('Share Quiz Link');
    fireEvent.pointerDown(shareBtn, { pointerType: 'touch', clientX: 200, clientY: 240 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(onDelete).not.toHaveBeenCalled();

    // Entering edit mode removes select-none and disables long-press delete
    fireEvent.click(screen.getByLabelText('Edit item'));
    expect(card.className).not.toContain('select-none');
    fireEvent.pointerDown(card, { pointerType: 'touch', clientX: 120, clientY: 200 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('AttemptedQuizCard removes drag="x", triggers long-press delete, cancels on >10px swipe, and keeps Trash2 visible on touch', () => {
    const onDelete = vi.fn();
    const quiz = makeQuiz({
      id: 'attempted-1',
      state: {
        status: 'result',
        mode: 'mock',
        currentQuestionIndex: 2,
        score: 2,
        answers: { q1: 'A', q2: 'B' },
        timeTaken: {},
        remainingTimes: {},
        quizTimeRemaining: 0,
        bookmarks: [],
        markedForReview: [],
        hiddenOptions: {},
        activeQuestions: [],
        isPaused: false,
        isToolbarExpanded: true,
      } as any,
    });

    render(
      <MemoryRouter>
        <AttemptedQuizCard
          quiz={quiz}
          index={0}
          onViewResults={vi.fn()}
          onDelete={onDelete}
          onEditName={vi.fn()}
        />
      </MemoryRouter>
    );

    const card = screen.getByTestId('attempted-quiz-card-attempted-1');
    expect(card.className).toContain('select-none');
    expect(card.className).toContain('touch-pan-y');

    const cardMotion = capturedMotionProps.find((entry) => entry.testId === 'attempted-quiz-card-attempted-1');
    expect(cardMotion).toBeDefined();
    expect(cardMotion?.drag).toBeUndefined();
    expect(cardMotion?.onDragEnd).toBeUndefined();

    const deleteBtn = screen.getByTestId('attempted-quiz-delete-btn-attempted-1');
    expect(deleteBtn.getAttribute('type')).toBe('button');
    expect(deleteBtn.className).toContain('min-w-[44px]');
    expect(deleteBtn.className).toContain('min-h-[44px]');

    // Horizontal swipe cancels long-press
    fireEvent.pointerDown(card, { pointerType: 'touch', clientX: 150, clientY: 160 });
    fireEvent.pointerMove(card, { pointerType: 'touch', clientX: 170, clientY: 162 });
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(onDelete).not.toHaveBeenCalled();

    // Steady 480ms hold triggers haptic + onDelete
    fireEvent.pointerDown(card, { pointerType: 'touch', clientX: 150, clientY: 160 });
    act(() => {
      vi.advanceTimersByTime(480);
    });
    expect(mockTriggerHaptic).toHaveBeenCalledWith('medium');
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete.mock.calls[0][0]).toBe('attempted-1');

    // Direct tap on visible Trash2 button works on touch too
    fireEvent.click(deleteBtn);
    expect(onDelete).toHaveBeenCalledTimes(2);
  });
});
