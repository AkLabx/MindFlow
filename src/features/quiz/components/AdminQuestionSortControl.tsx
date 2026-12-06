import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpDown,
  ArrowUpNarrowWide,
  Loader2,
  RotateCcw,
  Shield,
  X,
} from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { useAuth } from '@/features/auth';
import { triggerHaptic } from '@/lib/haptics';
import type { Question } from '@/types/models';
import {
  ADMIN_SORT_FIELD_OPTIONS,
  DEFAULT_ADMIN_SORT_CONFIG,
  findUnhydratedQuestionIds,
  getAdminSortBadgeLabel,
  sortQuestionsLocally,
  type AdminQuestionSortConfig,
  type AdminQuestionSortDirection,
  type AdminQuestionSortField,
} from '../utils/questionSortUtils';

export interface AdminQuestionSortControlProps {
  questions: Question[];
  originalQuestions?: Question[];
  sortConfig: AdminQuestionSortConfig;
  onSortChange: (nextConfig: AdminQuestionSortConfig, sortedQuestions: Question[]) => void;
  onHydratePlaceholders?: (ids: string[]) => Promise<Question[]>;
  variant?: 'default' | 'indigo' | 'tcs' | 'dark';
  className?: string;
}

const TRIGGER_VARIANT_CLASSES: Record<
  NonNullable<AdminQuestionSortControlProps['variant']>,
  string
> = {
  default:
    'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200',
  indigo:
    'hover:bg-indigo-700 dark:hover:bg-indigo-800 text-white border border-white/20 bg-white/10',
  tcs: 'bg-white/10 hover:bg-white/20 border border-white/20 text-white',
  dark: 'bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200',
};

export const AdminQuestionSortControl: React.FC<AdminQuestionSortControlProps> = ({
  questions,
  originalQuestions,
  sortConfig,
  onSortChange,
  onHydratePlaceholders,
  variant = 'default',
  className = '',
}) => {
  const { isAdmin } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [draftField, setDraftField] = useState<AdminQuestionSortField>(sortConfig.field);
  const [draftDirection, setDraftDirection] = useState<AdminQuestionSortDirection>(
    sortConfig.direction
  );
  const [isHydrating, setIsHydrating] = useState(false);

  // Capture initial order if caller doesn't pass explicit originalQuestions
  const capturedOriginalRef = useRef<Question[]>([]);
  const capturedSignatureRef = useRef<string>('');

  useEffect(() => {
    if (originalQuestions && originalQuestions.length > 0) {
      capturedOriginalRef.current = originalQuestions;
      return;
    }
    const sig = questions
      .map((q) => q.id)
      .sort()
      .join(',');
    if (sig && sig !== capturedSignatureRef.current) {
      capturedSignatureRef.current = sig;
      capturedOriginalRef.current = [...questions];
    } else if (capturedOriginalRef.current.length === questions.length) {
      // Keep original order but refresh any newly hydrated question objects
      const byId = new Map(questions.map((q) => [q.id, q]));
      capturedOriginalRef.current = capturedOriginalRef.current.map(
        (orig) => byId.get(orig.id) ?? orig
      );
    }
  }, [originalQuestions, questions]);

  // Strict Admin-only visibility gate
  if (!isAdmin) return null;

  const activeBadge = getAdminSortBadgeLabel(sortConfig);

  const handleOpen = () => {
    triggerHaptic('light');
    setDraftField(sortConfig.field);
    setDraftDirection(sortConfig.direction);
    setIsOpen(true);
  };

  const applySortConfig = async (nextConfig: AdminQuestionSortConfig) => {
    triggerHaptic('light');
    let baseList =
      originalQuestions && originalQuestions.length > 0
        ? [...originalQuestions]
        : capturedOriginalRef.current.length > 0
          ? [...capturedOriginalRef.current]
          : [...questions];

    if (nextConfig.field !== 'original' && onHydratePlaceholders) {
      const missingIds = findUnhydratedQuestionIds(baseList);
      if (missingIds.length > 0) {
        setIsHydrating(true);
        try {
          const hydrated = await onHydratePlaceholders(missingIds);
          if (hydrated.length > 0) {
            const hydratedMap = new Map(hydrated.map((q) => [q.id, q]));
            baseList = baseList.map((q) => hydratedMap.get(q.id) ?? q);
            capturedOriginalRef.current = baseList;
          }
        } catch (err) {
          console.warn('[AdminQuestionSortControl] Placeholder hydration failed:', err);
        } finally {
          setIsHydrating(false);
        }
      }
    }

    const sorted = sortQuestionsLocally(baseList, nextConfig);
    onSortChange(nextConfig, sorted);
    setIsOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        aria-label={
          activeBadge
            ? `Admin local question sort (${activeBadge})`
            : 'Admin local question sort'
        }
        title="Admin: Sort questions locally"
        data-testid="admin-sort-trigger"
        className={`min-h-[44px] min-w-[44px] px-2.5 py-2 rounded-xl font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 ${TRIGGER_VARIANT_CLASSES[variant]} ${className}`}
      >
        <ArrowUpDown className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">{activeBadge || 'Sort'}</span>
        {activeBadge && (
          <span
            aria-hidden="true"
            className="sm:hidden w-2 h-2 rounded-full bg-amber-400 shrink-0"
          />
        )}
      </button>

      <NativeDialog
        isOpen={isOpen}
        onClose={() => {
          if (!isHydrating) setIsOpen(false);
        }}
        variant="center"
        ariaLabelledBy="admin-sort-dialog-title"
        dataTestId="admin-sort-dialog"
        className="max-w-md"
        panelClassName="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
              <Shield className="w-3 h-3" aria-hidden="true" />
              <span>Admin Local Only</span>
            </span>
            <h2
              id="admin-sort-dialog-title"
              className="text-base sm:text-lg font-black text-slate-900 dark:text-white mt-1"
            >
              Sort Question Order
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Reorders questions locally for your current session without changing the database.
            </p>
          </div>
          <button
            type="button"
            disabled={isHydrating}
            onClick={() => setIsOpen(false)}
            aria-label="Close sort dialog"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Direction Switcher */}
        <div role="radiogroup" aria-label="Sort direction" className="grid grid-cols-2 gap-2">
          <button
            type="button"
            role="radio"
            aria-checked={draftDirection === 'asc'}
            disabled={draftField === 'original' || isHydrating}
            data-testid="admin-sort-dir-asc"
            onClick={() => {
              triggerHaptic('light');
              setDraftDirection('asc');
            }}
            className={`min-h-[44px] px-3 py-2 rounded-xl border-2 text-xs font-black inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-45 ${
              draftDirection === 'asc'
                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-900 dark:text-indigo-100'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <ArrowUpNarrowWide className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Ascending</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={draftDirection === 'desc'}
            disabled={draftField === 'original' || isHydrating}
            data-testid="admin-sort-dir-desc"
            onClick={() => {
              triggerHaptic('light');
              setDraftDirection('desc');
            }}
            className={`min-h-[44px] px-3 py-2 rounded-xl border-2 text-xs font-black inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-45 ${
              draftDirection === 'desc'
                ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-900 dark:text-indigo-100'
                : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            <ArrowDownWideNarrow className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Descending</span>
          </button>
        </div>

        {/* Field Selector */}
        <div
          role="radiogroup"
          aria-label="Sort field"
          className="grid grid-cols-2 sm:grid-cols-3 gap-2"
        >
          {ADMIN_SORT_FIELD_OPTIONS.map((opt) => {
            const selected = draftField === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={isHydrating}
                data-testid={`admin-sort-field-${opt.id}`}
                onClick={() => {
                  triggerHaptic('light');
                  setDraftField(opt.id);
                }}
                className={`min-h-[44px] px-3 py-2 rounded-xl border-2 text-xs font-bold text-center transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-50 ${
                  selected
                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            disabled={isHydrating}
            data-testid="admin-sort-reset-btn"
            onClick={() => void applySortConfig(DEFAULT_ADMIN_SORT_CONFIG)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            disabled={isHydrating}
            data-testid="admin-sort-apply-btn"
            onClick={() =>
              void applySortConfig({
                field: draftField,
                direction: draftDirection,
              })
            }
            className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm disabled:opacity-60"
          >
            {isHydrating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Preparing...</span>
              </>
            ) : (
              <span>Apply Local Sort</span>
            )}
          </button>
        </div>
      </NativeDialog>
    </>
  );
};
