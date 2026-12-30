import { useState, useEffect, useCallback, useMemo } from "react";
import {
  quizProgressService,
  QuizProgressStatus,
  QuizProgressResult,
} from "../services/quizProgressService";

/**
 * Hook to get the aggregate status for a list of subtopics.
 * Useful for list views to show a progress badge (Start, Resume, Completed).
 */
export const useTopicProgress = (
  subject: string,
  topic: string,
  subTopics: string[],
  examNames?: readonly string[],
) => {
  const [statuses, setStatuses] = useState<Record<string, QuizProgressStatus>>(
    {},
  );
  const [isLoading, setIsLoading] = useState(true);

  const subTopicsKey = useMemo(() => subTopics.join(","), [subTopics]);
  const examNamesKey = useMemo(
    () => (examNames && examNames.length > 0 ? [...examNames].sort().join("|") : ""),
    [examNames],
  );

  const loadStatuses = useCallback(async () => {
    if (!subject || !topic || subTopics.length === 0) {
      setStatuses({});
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const result = await quizProgressService.getTopicAggregateStatuses(
        subject,
        topic,
        subTopics,
        examNames,
      );
      setStatuses(result);
    } catch (error) {
      console.error("Failed to load topic progress:", error);
    } finally {
      setIsLoading(false);
    }
  }, [subject, topic, subTopicsKey, examNamesKey]);

  useEffect(() => {
    loadStatuses();
  }, [loadStatuses]);

  return { statuses, isLoading, refresh: loadStatuses };
};

/**
 * Hook to get the specific mode statuses for a single subtopic,
 * optionally scoped to the active difficulty and canonical exam names.
 */
export const useSubTopicModeProgress = (
  subject: string,
  topic: string,
  subTopic: string,
  difficulty?: string,
  examNames?: readonly string[],
) => {
  const [learningStatus, setLearningStatus] = useState<QuizProgressResult>({
    status: "NOT_STARTED",
  });
  const [mockStatus, setMockStatus] = useState<QuizProgressResult>({
    status: "NOT_STARTED",
  });
  const [isLoading, setIsLoading] = useState(true);

  const examNamesKey = useMemo(
    () => (examNames && examNames.length > 0 ? [...examNames].sort().join("|") : ""),
    [examNames],
  );

  const loadStatuses = useCallback(async () => {
    if (!subject || !topic || !subTopic) {
      setLearningStatus({ status: "NOT_STARTED" });
      setMockStatus({ status: "NOT_STARTED" });
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const opts = { difficulty, examNames };
      const [learning, mock] = await Promise.all([
        quizProgressService.getModeStatus(subject, topic, subTopic, "learning", opts),
        quizProgressService.getModeStatus(subject, topic, subTopic, "mock", opts),
      ]);

      setLearningStatus(learning);
      setMockStatus(mock);
    } catch (error) {
      console.error("Failed to load subtopic mode progress:", error);
    } finally {
      setIsLoading(false);
    }
  }, [subject, topic, subTopic, difficulty, examNamesKey]);

  useEffect(() => {
    loadStatuses();
  }, [loadStatuses]);

  return {
    learningStatus,
    mockStatus,
    isLoading,
    refresh: loadStatuses,
  };
};
