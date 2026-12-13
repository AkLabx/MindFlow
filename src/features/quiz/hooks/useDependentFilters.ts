import { useEffect, useMemo, Dispatch, SetStateAction } from 'react';
import { InitialFilters } from '../types';
import {
  FALLBACK_TAXONOMY_TREE,
  QuestionTaxonomyEntry,
  buildTaxonomySortMaps,
  sortTopicsByTaxonomyOrder,
  sortSubTopicsByTaxonomyOrder,
} from '../services/questionTaxonomyService';

/**
 * Custom hook to manage dependent classification filters (Subject -> Topic -> Sub-Topic)
 * with permutation-safe, non-destructive pruning and canonical `question_taxonomy.sort_order` ordering.
 *
 * - Adding a parent (e.g. a second Subject) retains all valid child selections.
 * - Removing a parent prunes ONLY orphaned child selections that no longer belong to any active parent.
 * - When no parent is selected, all topics / sub-topics remain selectable so users can filter in any order.
 */
export function useDependentFilters({
  selectedFilters,
  setSelectedFilters,
  classificationMap,
  taxonomyTree = FALLBACK_TAXONOMY_TREE,
}: {
  selectedFilters: InitialFilters;
  setSelectedFilters: Dispatch<SetStateAction<InitialFilters>>;
  classificationMap: Map<string, Map<string, Set<string>>>;
  taxonomyTree?: readonly QuestionTaxonomyEntry[];
}) {
  const taxonomySortMaps = useMemo(
    () => buildTaxonomySortMaps(taxonomyTree),
    [taxonomyTree]
  );

  const availableTopicsSet = useMemo(() => {
    const topics = new Set<string>();
    if (selectedFilters.subject.length > 0) {
      selectedFilters.subject.forEach((subject) => {
        classificationMap.get(subject)?.forEach((_, topic) => {
          if (topic) topics.add(topic);
        });
      });
    } else {
      classificationMap.forEach((topicMap) => {
        topicMap.forEach((_, topic) => {
          if (topic) topics.add(topic);
        });
      });
    }
    return topics;
  }, [selectedFilters.subject, classificationMap]);

  const availableTopics = useMemo(
    () =>
      sortTopicsByTaxonomyOrder(
        Array.from(availableTopicsSet),
        selectedFilters.subject,
        taxonomySortMaps
      ),
    [availableTopicsSet, selectedFilters.subject, taxonomySortMaps]
  );

  const availableSubTopicsSet = useMemo(() => {
    const subTopics = new Set<string>();
    const hasSubjects = selectedFilters.subject.length > 0;
    const hasTopics = selectedFilters.topic.length > 0;

    const visitTopicMap = (topicMap: Map<string, Set<string>> | undefined) => {
      if (!topicMap) return;
      if (hasTopics) {
        selectedFilters.topic.forEach((topic) => {
          topicMap.get(topic)?.forEach((sub) => {
            if (sub) subTopics.add(sub);
          });
        });
      } else {
        topicMap.forEach((subs) => {
          subs.forEach((sub) => {
            if (sub) subTopics.add(sub);
          });
        });
      }
    };

    if (hasSubjects) {
      selectedFilters.subject.forEach((subject) => {
        visitTopicMap(classificationMap.get(subject));
      });
    } else {
      classificationMap.forEach((topicMap) => {
        visitTopicMap(topicMap);
      });
    }

    return subTopics;
  }, [selectedFilters.subject, selectedFilters.topic, classificationMap]);

  const availableSubTopics = useMemo(
    () =>
      sortSubTopicsByTaxonomyOrder(
        Array.from(availableSubTopicsSet),
        selectedFilters.subject,
        selectedFilters.topic,
        taxonomySortMaps
      ),
    [availableSubTopicsSet, selectedFilters.subject, selectedFilters.topic, taxonomySortMaps]
  );

  // Non-destructive pruning: remove ONLY orphaned topics/subTopics when a parent constraint is active
  useEffect(() => {
    if (classificationMap.size === 0) return;

    const shouldPruneTopics =
      selectedFilters.subject.length > 0 && selectedFilters.topic.length > 0;
    const nextTopics = shouldPruneTopics
      ? selectedFilters.topic.filter((t) => availableTopicsSet.has(t))
      : selectedFilters.topic;

    const shouldPruneSubTopics =
      (selectedFilters.subject.length > 0 || nextTopics.length > 0) &&
      selectedFilters.subTopic.length > 0;

    let validSubsForNext = availableSubTopicsSet;
    if (shouldPruneSubTopics && nextTopics.length !== selectedFilters.topic.length) {
      validSubsForNext = new Set<string>();
      const visit = (topicMap: Map<string, Set<string>> | undefined) => {
        if (!topicMap) return;
        if (nextTopics.length > 0) {
          nextTopics.forEach((t) => {
            topicMap.get(t)?.forEach((sub) => {
              if (sub) validSubsForNext.add(sub);
            });
          });
        } else {
          topicMap.forEach((subs) => {
            subs.forEach((sub) => {
              if (sub) validSubsForNext.add(sub);
            });
          });
        }
      };
      if (selectedFilters.subject.length > 0) {
        selectedFilters.subject.forEach((s) => visit(classificationMap.get(s)));
      } else {
        classificationMap.forEach((tm) => visit(tm));
      }
    }

    const nextSubTopics = shouldPruneSubTopics
      ? selectedFilters.subTopic.filter((st) => validSubsForNext.has(st))
      : selectedFilters.subTopic;

    const topicsChanged = nextTopics.length !== selectedFilters.topic.length;
    const subTopicsChanged = nextSubTopics.length !== selectedFilters.subTopic.length;

    if (topicsChanged || subTopicsChanged) {
      setSelectedFilters((prev) => ({
        ...prev,
        ...(topicsChanged ? { topic: nextTopics } : {}),
        ...(subTopicsChanged ? { subTopic: nextSubTopics } : {}),
      }));
    }
  }, [
    classificationMap,
    selectedFilters.subject,
    selectedFilters.topic,
    selectedFilters.subTopic,
    availableTopicsSet,
    availableSubTopicsSet,
    setSelectedFilters,
  ]);

  return {
    availableTopics,
    availableSubTopics,
  };
}
