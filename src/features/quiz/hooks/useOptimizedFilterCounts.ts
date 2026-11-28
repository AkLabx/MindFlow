import { useMemo } from 'react';
import { Question, InitialFilters, filterKeys } from '../types';
import { QuestionIndex } from './useQuestionIndex';

/**
 * Custom hook to calculate the count of available questions for each filter option using Set operations.
 *
 * Performance optimizations:
 * - Precomputes per-category union Sets once per render instead of once per target key.
 * - Supports lazy tag counting (`includeTags = false`) so the 3,000+ unique tags loop is skipped
 *   unless the Tags search sheet is open, keeping filter toggles & Clear All under <4ms.
 */
export function useOptimizedFilterCounts({
  allQuestions: _allQuestions,
  selectedFilters,
  index,
  includeTags = true,
}: {
  allQuestions: Question[];
  selectedFilters: InitialFilters;
  index: QuestionIndex;
  includeTags?: boolean;
}) {
  return useMemo(() => {
    const allCounts: { [key: string]: { [key: string]: number } } = {};

    // Precompute union ID sets for each active filter category ONCE
    const activeCategoryIds = new Map<string, Set<string>>();
    for (const key of filterKeys) {
      const selected = selectedFilters[key as keyof InitialFilters];
      if (!selected || selected.length === 0) continue;

      if (selected.length === 1) {
        const singleSet = index[key]?.[selected[0]];
        activeCategoryIds.set(key, singleSet ?? new Set<string>());
      } else {
        const unionSet = new Set<string>();
        for (let i = 0; i < selected.length; i++) {
          const ids = index[key]?.[selected[i]];
          if (ids) {
            ids.forEach((id) => unionSet.add(id));
          }
        }
        activeCategoryIds.set(key, unionSet);
      }
    }

    for (const keyToCount of filterKeys) {
      if (keyToCount === 'tags' && !includeTags) {
        allCounts[keyToCount] = {};
        continue;
      }

      // Find which questions are valid based on ALL OTHER active filters.
      // When a parent dimension already has selections, exclude its own dependent
      // child dimensions so users can still multi-select sibling parents (e.g. adding
      // a 2nd Subject after picking a Topic, or adding a 2nd Exam after picking a Shift).
      const excludedChildren = new Set<string>();
      if (keyToCount === 'subject' && activeCategoryIds.has('subject')) {
        excludedChildren.add('topic');
        excludedChildren.add('subTopic');
      } else if (keyToCount === 'topic' && activeCategoryIds.has('topic')) {
        excludedChildren.add('subTopic');
      } else if (keyToCount === 'examName' && activeCategoryIds.has('examName')) {
        excludedChildren.add('examYear');
        excludedChildren.add('examDateShift');
      } else if (keyToCount === 'examYear' && activeCategoryIds.has('examYear')) {
        excludedChildren.add('examDateShift');
      }

      let validIds: Set<string> | null = null;

      for (const [otherKey, categoryIds] of activeCategoryIds) {
        if (otherKey === keyToCount || excludedChildren.has(otherKey)) continue;

        if (validIds === null) {
          validIds = categoryIds;
        } else {
          const intersected = new Set<string>();
          const [smaller, larger] =
            validIds.size <= categoryIds.size
              ? [validIds, categoryIds]
              : [categoryIds, validIds];
          smaller.forEach((id) => {
            if (larger.has(id)) {
              intersected.add(id);
            }
          });
          validIds = intersected;
        }

        if (validIds.size === 0) break;
      }

      const counts: { [key: string]: number } = {};
      const keyIndex = index[keyToCount];

      if (keyIndex) {
        for (const optionValue in keyIndex) {
          const questionIds = keyIndex[optionValue];
          let count = 0;
          if (validIds === null) {
            count = questionIds.size;
          } else if (validIds.size > 0) {
            const [smaller, larger] =
              questionIds.size <= validIds.size
                ? [questionIds, validIds]
                : [validIds, questionIds];
            smaller.forEach((id) => {
              if (larger.has(id)) {
                count++;
              }
            });
          }
          if (count > 0) {
            counts[optionValue] = count;
          }
        }
      }

      allCounts[keyToCount] = counts;
    }

    return allCounts;
  }, [selectedFilters, index, includeTags]);
}
