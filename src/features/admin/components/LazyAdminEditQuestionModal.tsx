import React, { Suspense, useEffect } from 'react';
import { Loader2 } from 'lucide-react';
import type { Question } from '../../quiz/types';

const LazyModalImpl = React.lazy(() =>
  import('./AdminEditQuestionModal').then((mod) => ({
    default: mod.AdminEditQuestionModal,
  }))
);

export interface LazyAdminEditQuestionModalProps {
  isAdmin: boolean;
  isOpen: boolean;
  onClose: () => void;
  question: Question | null | undefined;
  onQuestionUpdated?: (updatedQuestion: Question) => void;
  onOpenChange?: (isOpen: boolean) => void;
}

/**
 * Zero-bloat, zero-DOM lazy boundary for inline Admin/Super-Admin question editing.
 * Non-admins and closed states strictly short-circuit to `null`, ensuring neither DOM
 * nodes nor the heavy editor chunk (Markdown/KaTeX/Admin APIs) load for students.
 */
export const LazyAdminEditQuestionModal: React.FC<LazyAdminEditQuestionModalProps> = ({
  isAdmin,
  isOpen,
  onClose,
  question,
  onQuestionUpdated,
  onOpenChange,
}) => {
  const effectiveOpen = Boolean(isAdmin && isOpen && question);

  useEffect(() => {
    onOpenChange?.(effectiveOpen);
    return () => {
      if (effectiveOpen) {
        onOpenChange?.(false);
      }
    };
  }, [effectiveOpen, onOpenChange]);

  if (!effectiveOpen || !question) {
    return null;
  }

  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-live="polite"
          data-testid="admin-edit-modal-loading"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/40 backdrop-blur-xs p-4"
        >
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-5 py-4 shadow-2xl flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              Loading Question Editor...
            </span>
          </div>
        </div>
      }
    >
      <LazyModalImpl
        isOpen={effectiveOpen}
        onClose={onClose}
        question={question}
        onQuestionUpdated={onQuestionUpdated}
      />
    </Suspense>
  );
};
