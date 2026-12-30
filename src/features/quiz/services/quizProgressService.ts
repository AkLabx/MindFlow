import { db } from "../../../lib/db";
import { InitialFilters, QuizMode } from "../types";
import { normalizeDifficulty, normalizeText } from "../utils/questionNormalizer";

export type QuizProgressStatus = "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED";

export interface QuizProgressResult {
  status: QuizProgressStatus;
  quizId?: string;
  updatedAt?: number;
}

/**
 * Helper to determine if a saved quiz logically matches the requested hierarchy.
 */
function matchesHierarchy(
  quizFilters: InitialFilters,
  subject: string,
  topic: string,
  subTopic: string,
): boolean {
  if (!quizFilters) return false;

  const targetSubject = normalizeText(subject);
  const targetTopic = normalizeText(topic);
  const targetSubTopic = normalizeText(subTopic) || "General";

  const hasSubject = quizFilters.subject?.some((s) => normalizeText(s) === targetSubject);
  const hasTopic = quizFilters.topic?.some((t) => normalizeText(t) === targetTopic);
  const hasSubTopic = quizFilters.subTopic?.some(
    (st) => (normalizeText(st) || "General") === targetSubTopic,
  );

  return !!(hasSubject && hasTopic && hasSubTopic);
}

/**
 * Matches quiz difficulty filter against the drawer's active difficulty selection.
 * Completing an `Easy` quiz will NOT block `Medium`, `Hard`, or `All`.
 */
function matchesDifficultyScope(
  quizFilters: InitialFilters,
  difficulty?: string,
): boolean {
  if (!difficulty) return true;
  const target = normalizeText(difficulty);
  if (!target) return true;

  const savedDiffs = (quizFilters?.difficulty ?? [])
    .map((d) => normalizeText(d))
    .filter(Boolean);

  if (target.toLowerCase() === "all") {
    return savedDiffs.length === 0 || savedDiffs.some((d) => d.toLowerCase() === "all");
  }

  const normalizedTarget = normalizeDifficulty(target);
  return savedDiffs.some((d) => normalizeDifficulty(d) === normalizedTarget);
}

/**
 * Matches quiz exam filter against the currently viewed canonical exam scope.
 * Prevents a `BPSC` quiz completion from showing as `COMPLETED` under `SSC CGL`.
 */
function matchesExamScope(
  quizFilters: InitialFilters,
  examNames?: readonly string[],
): boolean {
  if (!examNames || examNames.length === 0) return true;
  const savedExams = (quizFilters?.examName ?? [])
    .map((e) => normalizeText(e).toLowerCase())
    .filter(Boolean);

  // If the saved quiz had no exam filter ("All Exams"), treat it as matching only when viewed broadly
  if (savedExams.length === 0) return false;

  const scopeSet = new Set(examNames.map((e) => normalizeText(e).toLowerCase()).filter(Boolean));
  return savedExams.some((name) => scopeSet.has(name));
}

export const quizProgressService = {
  /**
   * Gets the specific status for a given hierarchy, mode, and optional difficulty/exam scope.
   * Priority: IN_PROGRESS > COMPLETED > NOT_STARTED.
   */
  getModeStatus: async (
    subject: string,
    topic: string,
    subTopic: string,
    mode: QuizMode,
    options?: { difficulty?: string; examNames?: readonly string[] },
  ): Promise<QuizProgressResult> => {
    try {
      const allQuizzes = await db.getAllSavedQuizzes();

      const matchingQuizzes = allQuizzes.filter(
        (q) =>
          q.mode === mode &&
          matchesHierarchy(q.filters, subject, topic, subTopic) &&
          matchesDifficultyScope(q.filters, options?.difficulty) &&
          matchesExamScope(q.filters, options?.examNames),
      );

      if (matchingQuizzes.length === 0) {
        return { status: "NOT_STARTED" };
      }

      matchingQuizzes.sort((a, b) => b.createdAt - a.createdAt);

      const inProgress = matchingQuizzes.find(
        (q) => q.state && q.state.status !== "result",
      );
      if (inProgress) {
        return {
          status: "IN_PROGRESS",
          quizId: inProgress.id,
          updatedAt: inProgress.createdAt,
        };
      }

      const completed = matchingQuizzes.find(
        (q) => q.state && q.state.status === "result",
      );
      if (completed) {
        return {
          status: "COMPLETED",
          quizId: completed.id,
          updatedAt: completed.createdAt,
        };
      }

      return { status: "NOT_STARTED" };
    } catch (error) {
      console.error("[quizProgressService] Failed to get mode status:", error);
      return { status: "NOT_STARTED" };
    }
  },

  /**
   * Gets the aggregate status across all modes for a given hierarchy.
   * Priority: IN_PROGRESS > COMPLETED > NOT_STARTED
   */
  getAggregateStatus: async (
    subject: string,
    topic: string,
    subTopic: string,
    options?: { examNames?: readonly string[] },
  ): Promise<QuizProgressStatus> => {
    try {
      const allQuizzes = await db.getAllSavedQuizzes();

      const matchingQuizzes = allQuizzes.filter(
        (q) =>
          matchesHierarchy(q.filters, subject, topic, subTopic) &&
          matchesExamScope(q.filters, options?.examNames),
      );

      if (matchingQuizzes.length === 0) {
        return "NOT_STARTED";
      }

      if (matchingQuizzes.some((q) => q.state && q.state.status !== "result")) {
        return "IN_PROGRESS";
      }

      if (matchingQuizzes.some((q) => q.state && q.state.status === "result")) {
        return "COMPLETED";
      }

      return "NOT_STARTED";
    } catch (error) {
      console.error(
        "[quizProgressService] Failed to get aggregate status:",
        error,
      );
      return "NOT_STARTED";
    }
  },

  /**
   * Optimised batch fetch for an entire topic's subtopics.
   * Returns a map of subTopic -> AggregateStatus scoped to optional examNames.
   */
  getTopicAggregateStatuses: async (
    subject: string,
    topic: string,
    subTopics: string[],
    examNames?: readonly string[],
  ): Promise<Record<string, QuizProgressStatus>> => {
    try {
      const allQuizzes = await db.getAllSavedQuizzes();
      const results: Record<string, QuizProgressStatus> = {};

      for (const st of subTopics) {
        results[st] = "NOT_STARTED";
      }

      const targetSubject = normalizeText(subject);
      const targetTopic = normalizeText(topic);

      const relevantQuizzes = allQuizzes.filter(
        (q) =>
          q.filters?.subject?.some((s) => normalizeText(s) === targetSubject) &&
          q.filters?.topic?.some((t) => normalizeText(t) === targetTopic) &&
          matchesExamScope(q.filters, examNames),
      );

      for (const st of subTopics) {
        const targetSubTopic = normalizeText(st) || "General";
        const matches = relevantQuizzes.filter((q) =>
          q.filters?.subTopic?.some(
            (saved) => (normalizeText(saved) || "General") === targetSubTopic,
          ),
        );
        if (matches.length > 0) {
          const hasInProgress = matches.some(
            (q) => q.state && q.state.status !== "result",
          );
          results[st] = hasInProgress ? "IN_PROGRESS" : "COMPLETED";
        }
      }

      return results;
    } catch (error) {
      console.error(
        "[quizProgressService] Failed to batch fetch statuses:",
        error,
      );
      return {};
    }
  },
};
