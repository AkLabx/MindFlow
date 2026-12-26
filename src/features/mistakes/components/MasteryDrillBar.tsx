import React, { useMemo, useState } from 'react';
import { Flame, HelpCircle, Zap, ArrowRight, WifiOff } from 'lucide-react';
import { UserQuestionMasteryRecord } from '../types';
import {
  isStrictCanonicalPracticeSubject,
  masteryService,
  rankMasteryRecordsForDrill,
} from '../../quiz/services/masteryService';
import { CreateQuizModeSheet } from '../../quiz/components/ui/CreateQuizModeSheet';
import type { Question } from '../../quiz/types';
import type { CustomQuizTimerConfig } from '../../quiz/utils/customQuizTimer';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '../../../config/routes';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '../../../utils/cn';

const DRILL_SIZES = [10, 15, 25] as const;
export type MasteryDrillSize = (typeof DRILL_SIZES)[number];

type DrillKind = 'critical' | 'guesses' | 'sweep';

interface PendingDrillLaunch {
  kind: DrillKind;
  title: string;
  questions: Question[];
  totalMatching: number;
}

interface MasteryDrillBarProps {
  questions: UserQuestionMasteryRecord[];
  activeSubject?: string;
  activeExamLabel?: string;
  activeExamDbNames?: string[];
  isOffline?: boolean;
}

const hasPlayableOptions = (q: Question | undefined): q is Question =>
  Boolean(q && Array.isArray(q.options) && q.options.length > 0);

const formatCountBadge = (available: number, rawTotal: number, targetSize: number): string => {
  if (available <= 0) {
    return rawTotal > 0 ? `${rawTotal} uncached` : '0 Qs';
  }
  if (available < targetSize) return `${available} of ${targetSize} Qs`;
  return `${targetSize} Qs`;
};

export const MasteryDrillBar: React.FC<MasteryDrillBarProps> = ({
  questions,
  activeSubject,
  activeExamLabel,
  activeExamDbNames,
  isOffline = false,
}) => {
  const [drillSize, setDrillSize] = useState<MasteryDrillSize>(15);
  const [pendingDrill, setPendingDrill] = useState<PendingDrillLaunch | null>(null);
  const [draftQuizName, setDraftQuizName] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  const showToast = useNotificationStore((s) => s.showToast);
  const navigate = useNavigate();

  const canonicalSubjectLabel = useMemo(() => {
    if (!activeSubject || activeSubject === 'all') return '';
    return isStrictCanonicalPracticeSubject(activeSubject);
  }, [activeSubject]);

  // Rank once per pool update so every launcher prioritizes unresolved mistakes + lowest FSRS retrievability
  const drillPools = useMemo(() => {
    const ranked = rankMasteryRecordsForDrill(questions);
    const critAndRepeated = ranked.filter(
      (q) => q.mastery_tier === 'CRITICAL_ERROR' || q.mastery_tier === 'REPEATED_ERROR'
    );
    const freshSlips = ranked.filter((q) => q.mastery_tier === 'FRESH_SLIP');
    const criticalRecords = critAndRepeated.length > 0 ? critAndRepeated : freshSlips;
    const usingSlipFallback = critAndRepeated.length === 0 && freshSlips.length > 0;

    const guessRecords = ranked.filter((q) => q.mastery_tier === 'UNVERIFIED_GUESS');
    const sweepRecords = ranked.filter((q) => q.mastery_tier !== 'MASTERED');

    const toPlayable = (list: UserQuestionMasteryRecord[]) => {
      const seen = new Set<string>();
      const out: Question[] = [];
      for (const rec of list) {
        const q = rec.question;
        if (!hasPlayableOptions(q) || seen.has(q.id)) continue;
        seen.add(q.id);
        out.push(q);
      }
      return out;
    };

    return {
      critical: {
        rawCount: criticalRecords.length,
        playable: toPlayable(criticalRecords),
        usingSlipFallback,
      },
      guesses: {
        rawCount: guessRecords.length,
        playable: toPlayable(guessRecords),
      },
      sweep: {
        rawCount: sweepRecords.length,
        playable: toPlayable(sweepRecords),
      },
    };
  }, [questions]);

  const uncachedCount = useMemo(() => {
    return questions.filter((r) => !hasPlayableOptions(r.question)).length;
  }, [questions]);

  const handleOpenDrillSheet = (drillType: DrillKind) => {
    triggerHaptic('light');
    const poolMeta = drillPools[drillType];
    if (poolMeta.rawCount === 0) {
      showToast({
        variant: 'info',
        message: 'No questions available in this mistake tier right now. Great job!',
      });
      return;
    }

    if (poolMeta.playable.length === 0) {
      showToast({
        variant: 'error',
        message: isOffline
          ? 'Questions are not cached offline yet. Connect to load and launch this drill.'
          : 'Question payloads could not be loaded. Tap Refresh and try again.',
      });
      return;
    }

    // Pure mistake rule: cap to selected drillSize without mixing unrelated questions silently
    const selectedQuestions = poolMeta.playable.slice(0, drillSize);
    const scopeSuffix = canonicalSubjectLabel
      ? ` — ${canonicalSubjectLabel}`
      : activeExamLabel
        ? ` — ${activeExamLabel}`
        : '';

    const title =
      drillType === 'critical'
        ? drillPools.critical.usingSlipFallback
          ? `Fix Fresh Slips${scopeSuffix} (${selectedQuestions.length} Qs)`
          : `Kill Critical Traps${scopeSuffix} (${selectedQuestions.length} Qs)`
        : drillType === 'guesses'
          ? `Verify Lucky Guesses${scopeSuffix} (${selectedQuestions.length} Qs)`
          : `Adaptive Error Sweep${scopeSuffix} (${selectedQuestions.length} Qs)`;

    setDraftQuizName(title);
    setPendingDrill({
      kind: drillType,
      title,
      questions: selectedQuestions,
      totalMatching: poolMeta.playable.length,
    });
  };

  const handleLaunchDrill = async (
    selectedMode: 'learning' | 'mock',
    customQuizName: string,
    _preservePaperOrder?: boolean,
    timerConfig?: CustomQuizTimerConfig
  ) => {
    if (!pendingDrill || isStarting) return;
    setIsStarting(true);

    try {
      const finalTitle = customQuizName.trim() || pendingDrill.title;
      const { quizId, error } = await masteryService.startMasteryRevisionDrill(
        pendingDrill.questions,
        finalTitle,
        {
          mode: selectedMode,
          timerConfig,
          examNames: activeExamDbNames,
        }
      );

      if (error || !quizId) {
        showToast({
          variant: 'error',
          message: error || 'Failed to start revision drill.',
        });
        return;
      }

      setPendingDrill(null);
      showToast({
        variant: 'success',
        message: `Starting ${finalTitle}...`,
      });

      navigate(
        selectedMode === 'mock'
          ? ROUTES.QUIZ.SESSION.mock(quizId)
          : ROUTES.QUIZ.SESSION.learning(quizId)
      );
    } catch (err: any) {
      console.error('[MasteryDrillBar] Launch error:', err);
      showToast({
        variant: 'error',
        message: err?.message || 'Error launching drill.',
      });
    } finally {
      setIsStarting(false);
    }
  };

  const criticalCount = drillPools.critical.playable.length;
  const guessCount = drillPools.guesses.playable.length;
  const sweepCount = drillPools.sweep.playable.length;

  return (
    <>
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-4 sm:p-6 mb-6 shadow-md border border-indigo-900/40 relative overflow-hidden">
        {/* Background glow decoration */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-3.5 mb-4">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-300">
              Rapid Revision Launchers
            </span>
            <h3 className="text-base sm:text-lg font-bold text-white flex flex-wrap items-center gap-2 mt-0.5">
              <span>Instant Retention Drills</span>
              {canonicalSubjectLabel && (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-500/30 text-indigo-100 border border-indigo-400/30">
                  {canonicalSubjectLabel}
                </span>
              )}
              {activeExamLabel && !canonicalSubjectLabel && (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-white/10 text-slate-100 border border-white/15">
                  {activeExamLabel}
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Pure mistake micro-drills ranked by lowest FSRS memory retrievability. Pick length, then choose Learning or Timed mode.
            </p>
          </div>

          {/* 10 / 15 / 25 Q Segmented Selector */}
          <div
            role="group"
            aria-label="Adaptive drill length"
            className="inline-flex items-center p-1 rounded-2xl bg-white/10 border border-white/15 self-start md:self-auto shrink-0"
          >
            {DRILL_SIZES.map((size) => {
              const isSelected = drillSize === size;
              return (
                <button
                  key={size}
                  type="button"
                  data-testid={`mastery-drill-size-${size}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    triggerHaptic('selection');
                    setDrillSize(size);
                  }}
                  className={cn(
                    'min-h-[44px] min-w-[52px] px-3 rounded-xl text-xs font-extrabold transition-all active:scale-95 touch-manipulation cursor-pointer tabular-nums',
                    isSelected
                      ? 'bg-indigo-500 text-white shadow-sm'
                      : 'text-slate-200 hover:bg-white/10'
                  )}
                >
                  {size} Q
                </button>
              );
            })}
          </div>
        </div>

        {/* 3 Drill Launch Buttons */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* 1. Kill Critical Traps */}
          <button
            type="button"
            data-testid="mastery-drill-btn-critical"
            onClick={() => handleOpenDrillSheet('critical')}
            disabled={isStarting || criticalCount === 0}
            className="min-h-[64px] flex items-center justify-between gap-2 p-3.5 rounded-2xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/35 transition-all text-left group active:scale-95 touch-manipulation cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-rose-500/30 text-rose-200 flex items-center justify-center shrink-0">
                <Flame className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-rose-100 truncate">
                  {drillPools.critical.usingSlipFallback ? 'Fix Fresh Slips' : 'Kill Critical Traps'}
                </div>
                <div className="text-[11px] font-semibold text-rose-200/90 tabular-nums">
                  {formatCountBadge(criticalCount, drillPools.critical.rawCount, drillSize)}
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-rose-200 group-hover:translate-x-0.5 transition-transform shrink-0" aria-hidden="true" />
          </button>

          {/* 2. Verify Lucky Guesses */}
          <button
            type="button"
            data-testid="mastery-drill-btn-guesses"
            onClick={() => handleOpenDrillSheet('guesses')}
            disabled={isStarting || guessCount === 0}
            className="min-h-[64px] flex items-center justify-between gap-2 p-3.5 rounded-2xl bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/35 transition-all text-left group active:scale-95 touch-manipulation cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-500/35 text-indigo-200 flex items-center justify-center shrink-0">
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-indigo-100 truncate">Verify Lucky Guesses</div>
                <div className="text-[11px] font-semibold text-indigo-200/90 tabular-nums">
                  {formatCountBadge(guessCount, drillPools.guesses.rawCount, drillSize)}
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-indigo-200 group-hover:translate-x-0.5 transition-transform shrink-0" aria-hidden="true" />
          </button>

          {/* 3. Quick Adaptive Error Sweep */}
          <button
            type="button"
            data-testid="mastery-drill-btn-sweep"
            onClick={() => handleOpenDrillSheet('sweep')}
            disabled={isStarting || sweepCount === 0}
            className="min-h-[64px] flex items-center justify-between gap-2 p-3.5 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/35 transition-all text-left group active:scale-95 touch-manipulation cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-amber-500/30 text-amber-200 flex items-center justify-center shrink-0">
                <Zap className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-amber-100 truncate">Adaptive Error Sweep</div>
                <div className="text-[11px] font-semibold text-amber-200/90 tabular-nums">
                  {formatCountBadge(sweepCount, drillPools.sweep.rawCount, drillSize)}
                </div>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-amber-200 group-hover:translate-x-0.5 transition-transform shrink-0" aria-hidden="true" />
          </button>
        </div>

        {uncachedCount > 0 && (
          <p
            data-testid="mastery-uncached-notice"
            className="relative z-10 mt-3 text-[11px] font-medium text-amber-200/95 flex items-center gap-1.5"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {isOffline
                ? `Offline mode: ${uncachedCount} tracked ${uncachedCount === 1 ? 'question is' : 'questions are'} not cached locally yet and excluded from launches until synced.`
                : `${uncachedCount} tracked ${uncachedCount === 1 ? 'question needs' : 'questions need'} full options synced — tap Refresh to load for drills.`}
            </span>
          </p>
        )}
      </div>

      <CreateQuizModeSheet
        isOpen={Boolean(pendingDrill)}
        onClose={() => {
          if (!isStarting) setPendingDrill(null);
        }}
        initialMode="learning"
        questionCount={pendingDrill?.questions.length ?? 0}
        totalMatchingCount={pendingDrill?.totalMatching ?? 0}
        quizName={draftQuizName}
        onQuizNameChange={setDraftQuizName}
        isStarting={isStarting}
        onLaunch={handleLaunchDrill}
      />
    </>
  );
};
