import React from "react";
import { TopicCard } from "./TopicCard";
import { useTopicProgress } from "@/features/quiz/hooks/useQuizProgress";

interface TopicCardContainerProps {
  subject: string;
  topic: string;
  subTopics: string[];
  counts?: Record<string, number>;
  examNames?: readonly string[];
  onClick: () => void;
  onSubTopicClick?: (subTopic: string, e: React.MouseEvent) => void;
}

/**
 * Container component that fetches progress data for a specific topic's subtopics
 * scoped to the active exam filter.
 */
export const TopicCardContainer: React.FC<TopicCardContainerProps> = ({
  subject,
  topic,
  subTopics,
  counts,
  examNames,
  onClick,
  onSubTopicClick,
}) => {
  const { statuses } = useTopicProgress(subject, topic, subTopics, examNames);

  return (
    <TopicCard
      topic={topic}
      subTopics={subTopics}
      counts={counts}
      statuses={statuses}
      onClick={onClick}
      onSubTopicClick={onSubTopicClick}
    />
  );
};
