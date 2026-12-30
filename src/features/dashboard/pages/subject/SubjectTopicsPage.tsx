import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ROUTES } from "@/config/routes";
import { subjectService } from "../../services/subjectService";
import { SubjectHeader } from "../../components/subject/SubjectHeader";
import { ExamScopeBar } from "../../components/subject/ExamScopeBar";
import { TopicCardContainer } from "../../components/subject/TopicCardContainer";
import { SubjectSkeleton } from "../../components/subject/SubjectSkeleton";
import { EmptyState } from "../../components/subject/EmptyState";
import { QuizStartBottomSheet } from "../../components/subject/QuizStartBottomSheet";
import { useNotificationStore } from "@/stores/useNotificationStore";
import { quizCreationService } from "@/features/quiz/services/quizCreationService";
import { useQuestionMetadata } from "@/features/quiz/hooks/useQuestionMetadata";
import { useQuestionTaxonomy, buildTaxonomySortMaps } from "@/features/quiz/services/questionTaxonomyService";
import {
  buildSubjectTaxonomy,
  filterSubTopicQuestions,
  sortTaxonomyHierarchy,
} from "@/features/quiz/selectors/taxonomyCountEngine";
import { normalizeDifficulty } from "@/features/quiz/utils/questionNormalizer";
import { Question } from "@/features/quiz/types";
import { useExamContextStore } from "@/stores/useExamContextStore";
import { CANONICAL_EXAMS, resolveCanonicalExamNames } from "../../constants/examRegistry";

export const SubjectTopicsPage: React.FC = () => {
  const { subjectName } = useParams<{ subjectName: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeExamId = useExamContextStore((s) => s.activeExamId);
  const setActiveExam = useExamContextStore((s) => s.setActiveExam);

  const isAllExams = searchParams.get("scope") === "all";
  const scopedExam = useMemo(
    () => (isAllExams ? null : CANONICAL_EXAMS.find((e) => e.id === activeExamId) ?? null),
    [isAllExams, activeExamId],
  );
  const scopedExamNames = useMemo(
    () => (scopedExam ? resolveCanonicalExamNames(scopedExam) : []),
    [scopedExam],
  );

  const [selectedSubTopic, setSelectedSubTopic] = useState<{
    topic: string;
    subTopic: string;
  } | null>(null);
  const [isCreatingQuiz, setIsCreatingQuiz] = useState(false);
  const [jitState, setJitState] = useState<{
    key: string;
    questions: Question[];
    settled: boolean;
    failed: boolean;
  }>({ key: "", questions: [], settled: false, failed: false });
  const [jitRetryToken, setJitRetryToken] = useState(0);

  const { metadata: cachedMetadata, isWarm } = useQuestionMetadata();
  const { tree: taxonomyTree } = useQuestionTaxonomy();
  const sortMaps = useMemo(() => buildTaxonomySortMaps(taxonomyTree), [taxonomyTree]);

  const decodedSubject = subjectName ? decodeURIComponent(subjectName) : "";
  const scopeKey = scopedExam?.id ?? "all";

  // When metadata is warm, derive directly from SSOT selector (0ms, exact parity with Dashboard)
  const warmTaxonomy = useMemo(() => {
    if (!isWarm || !decodedSubject || cachedMetadata.length === 0) return null;
    return buildSubjectTaxonomy(cachedMetadata, decodedSubject, scopedExam, sortMaps);
  }, [isWarm, decodedSubject, cachedMetadata, scopedExam, sortMaps]);

  const {
    data: remoteTaxonomy,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["subject-taxonomy", decodedSubject, scopeKey, isWarm],
    queryFn: () => subjectService.fetchSubjectTaxonomy(decodedSubject, scopedExam),
    enabled: Boolean(decodedSubject) && !warmTaxonomy,
    staleTime: 1000 * 60 * 30,
    gcTime: 1000 * 60 * 60 * 24,
  });

  const taxonomy = useMemo(() => {
    if (warmTaxonomy) return warmTaxonomy;
    if (!remoteTaxonomy) return null;
    return {
      ...remoteTaxonomy,
      hierarchy: sortTaxonomyHierarchy(decodedSubject, remoteTaxonomy.hierarchy, sortMaps),
    };
  }, [warmTaxonomy, remoteTaxonomy, decodedSubject, sortMaps]);

  const filteredQuestionsForSubTopic = useMemo(() => {
    if (!isWarm || !cachedMetadata.length || !selectedSubTopic) return [];
    return filterSubTopicQuestions(
      cachedMetadata,
      decodedSubject,
      selectedSubTopic.topic,
      selectedSubTopic.subTopic,
      scopedExam,
    );
  }, [isWarm, cachedMetadata, decodedSubject, selectedSubTopic, scopedExam]);

  const jitKey = selectedSubTopic
    ? `${decodedSubject}::${selectedSubTopic.topic}::${selectedSubTopic.subTopic}::${scopeKey}::${jitRetryToken}`
    : "";

  const needsJit =
    Boolean(selectedSubTopic) && filteredQuestionsForSubTopic.length === 0;
  const isJitCurrentSettled = jitState.key === jitKey && jitState.settled;
  const isJitLoading = needsJit && !isJitCurrentSettled;
  const jitFailed = needsJit && jitState.key === jitKey && jitState.failed;

  // Eager JIT fetch for cold-cache fast-tappers (isolated in sync_metadata — never poisons global cache)
  useEffect(() => {
    if (!needsJit || !selectedSubTopic || !jitKey) return;

    let isCancelled = false;
    subjectService
      .fetchSubtopicMetadata(
        decodedSubject,
        selectedSubTopic.topic,
        selectedSubTopic.subTopic,
        scopedExam,
        { forceRefresh: jitRetryToken > 0 },
      )
      .then((qs) => {
        if (!isCancelled) {
          setJitState({
            key: jitKey,
            questions: qs,
            settled: true,
            failed: false,
          });
        }
      })
      .catch((err) => {
        console.error("[SubjectTopicsPage] JIT subtopic fetch failed:", err);
        if (!isCancelled) {
          setJitState({
            key: jitKey,
            questions: [],
            settled: true,
            failed: true,
          });
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [needsJit, jitKey, decodedSubject, selectedSubTopic, scopedExam, jitRetryToken]);

  const handleRetryJit = useCallback(() => {
    setJitRetryToken((prev) => prev + 1);
  }, []);

  const effectiveQuestions =
    filteredQuestionsForSubTopic.length > 0
      ? filteredQuestionsForSubTopic
      : jitState.key === jitKey
        ? jitState.questions
        : [];

  const handleSelectAllExams = () => {
    const next = new URLSearchParams(searchParams);
    next.set("scope", "all");
    setSearchParams(next, { replace: true });
  };

  const handleSelectExam = (examId: string) => {
    setActiveExam(examId, "banner");
    const next = new URLSearchParams(searchParams);
    next.delete("scope");
    setSearchParams(next, { replace: true });
  };

  if (!decodedSubject) {
    return (
      <div className="min-h-[100dvh] w-full px-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] overflow-x-clip bg-gradient-to-b from-[#EEF2FF] via-[#F5F7FF] to-[#F8FAFC] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
        <EmptyState message="Invalid subject selected." />
      </div>
    );
  }

  const navigateToQuiz = (topic: string, subTopic?: string) => {
    const backRoute = isAllExams
      ? `${ROUTES.SUBJECT_TOPICS.view(decodedSubject)}?scope=all`
      : ROUTES.SUBJECT_TOPICS.view(decodedSubject);

    navigate(ROUTES.QUIZ.CONFIG, {
      state: {
        returnTo: backRoute,
        from: backRoute,
        initialFilters: {
          subject: [decodedSubject],
          topic: [topic],
          subTopic: subTopic ? [subTopic] : [],
          difficulty: [],
          questionType: [],
          examName: scopedExamNames,
          examYear: [],
          examDateShift: [],
          tags: [],
        },
        initialMode: "learning",
        autoStart: false,
        fixedSubjectContext: true,
        fixedExamContext: Boolean(scopedExam),
        canonicalExamId: scopedExam?.id,
      },
    });
  };

  const handleTopicClick = (topic: string) => {
    navigateToQuiz(topic);
  };

  const handleSubTopicClick = (
    topic: string,
    subTopic: string,
    e: React.MouseEvent,
  ) => {
    e.stopPropagation();
    setSelectedSubTopic({ topic, subTopic });
  };

  const handleCreateQuiz = async (
    mode: "learning" | "mock",
    difficulty: string,
    startImmediately: boolean,
  ) => {
    if (!selectedSubTopic) return;

    try {
      setIsCreatingQuiz(true);

      let targetQuestions = effectiveQuestions;

      // JIT fallback if user tapped before eager fetch resolved
      if (targetQuestions.length === 0) {
        targetQuestions = await subjectService.fetchSubtopicMetadata(
          decodedSubject,
          selectedSubTopic.topic,
          selectedSubTopic.subTopic,
          scopedExam,
        );
      }

      if (targetQuestions.length === 0) {
        useNotificationStore.getState().showToast({
          variant: "error",
          message:
            "Slow connection — could not load questions. Please check internet and retry.",
        });
        return;
      }

      const filteredQuestions =
        difficulty === "All"
          ? targetQuestions
          : targetQuestions.filter(
              (q) => normalizeDifficulty(q.properties?.difficulty) === normalizeDifficulty(difficulty),
            );

      if (filteredQuestions.length === 0) {
        useNotificationStore.getState().showToast({
          variant: "error",
          message: `No ${difficulty} questions found for this topic.`,
        });
        return;
      }

      const scopeSuffix = scopedExam ? ` (${scopedExam.shortCode})` : " (All Exams)";
      const diffSuffix = difficulty !== "All" ? ` • ${difficulty}` : "";
      const finalName = `${selectedSubTopic.subTopic}${diffSuffix}${scopeSuffix}`;

      const filters = {
        subject: [decodedSubject],
        topic: [selectedSubTopic.topic],
        subTopic: [selectedSubTopic.subTopic],
        difficulty: difficulty === "All" ? [] : [difficulty],
        questionType: [],
        examName: scopedExamNames,
        examYear: [],
        examDateShift: [],
        tags: [],
      };

      const result = await quizCreationService.createQuiz(
        filteredQuestions,
        filters,
        mode,
        finalName,
      );

      if (result.error) {
        useNotificationStore.getState().showToast({
          variant: "error",
          message: result.error,
        });
        return;
      }

      setSelectedSubTopic(null);

      if (result.clampedFrom) {
        useNotificationStore.getState().showToast({
          variant: "info",
          message: `Included the first 300 of ${result.clampedFrom} available questions.`,
        });
      }

      if (startImmediately) {
        if (result.reused) {
          useNotificationStore.getState().showToast({
            variant: "success",
            message: "Resuming existing quiz session",
          });
        }
        navigate(
          mode === "learning"
            ? ROUTES.QUIZ.SESSION.learning(result.quizId)
            : ROUTES.QUIZ.SESSION.mock(result.quizId),
        );
      } else {
        useNotificationStore.getState().showToast({
          variant: "success",
          duration: 7000,
          message: (
            <span>
              {result.reused
                ? "Resumed existing quiz session."
                : "Quiz saved to Library."}{" "}
              <a
                href="#/quiz/library?tab=created"
                className="underline font-semibold hover:text-indigo-700 dark:hover:text-indigo-300"
              >
                View in Library
              </a>
            </span>
          ),
        });
      }
    } catch (err) {
      console.error("[SubjectTopicsPage] Failed to create quiz:", err);
      useNotificationStore.getState().showToast({
        variant: "error",
        message: "Slow connection — could not create quiz. Please try again.",
      });
    } finally {
      setIsCreatingQuiz(false);
    }
  };

  const renderContent = () => {
    if (!warmTaxonomy && isLoading) return <SubjectSkeleton />;
    if (!warmTaxonomy && (error || !taxonomy)) {
      return (
        <EmptyState
          message="Slow connection — could not load topics. Check your internet and try again."
          actionLabel="Retry"
          onAction={() => {
            void refetch();
          }}
        />
      );
    }
    if (!taxonomy || Object.keys(taxonomy.hierarchy).length === 0) {
      return (
        <EmptyState
          message={
            scopedExam
              ? `No ${scopedExam.displayName} topics found for ${decodedSubject} yet.`
              : `No topics found for ${decodedSubject} yet.`
          }
          actionLabel={scopedExam ? "View All Exams" : "Browse Subjects"}
          onAction={() => {
            if (scopedExam) {
              handleSelectAllExams();
            } else {
              navigate(ROUTES.DASHBOARD_SUBJECTS);
            }
          }}
        />
      );
    }

    return (
      <div className="flex flex-col gap-4">
        {Object.entries(taxonomy.hierarchy).map(([topic, subTopicsList]) => (
          <TopicCardContainer
            key={topic}
            subject={decodedSubject}
            topic={topic}
            subTopics={subTopicsList}
            counts={taxonomy.counts[topic]}
            examNames={scopedExamNames}
            onClick={() => handleTopicClick(topic)}
            onSubTopicClick={(subTopic, e) =>
              handleSubTopicClick(topic, subTopic, e)
            }
          />
        ))}
      </div>
    );
  };

  const expectedSubtopicCount =
    (selectedSubTopic &&
      taxonomy?.counts?.[selectedSubTopic.topic]?.[selectedSubTopic.subTopic]) ||
    0;

  return (
    <div className="min-h-[100dvh] w-full overflow-x-clip select-none bg-gradient-to-b from-[#EEF2FF] via-[#F5F7FF] to-[#F8FAFC] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 sm:pt-5 space-y-4 sm:space-y-5 relative z-10">
        <SubjectHeader
          subjectName={decodedSubject}
          onBack={() =>
            navigate(
              isAllExams
                ? `${ROUTES.SUBJECT.view(decodedSubject)}?scope=all`
                : ROUTES.SUBJECT.view(decodedSubject),
            )
          }
        />

        <ExamScopeBar
          scopedExam={scopedExam}
          isAllExams={isAllExams}
          onSelectAllExams={handleSelectAllExams}
          onSelectExam={handleSelectExam}
          compact
        />

        <QuizStartBottomSheet
          isOpen={Boolean(selectedSubTopic)}
          onClose={() => setSelectedSubTopic(null)}
          subject={decodedSubject}
          topic={selectedSubTopic?.topic || ""}
          subTopic={selectedSubTopic?.subTopic || ""}
          activeExam={scopedExam}
          activeExamNames={scopedExamNames}
          questions={effectiveQuestions}
          expectedCount={expectedSubtopicCount}
          isLoadingQuestions={isJitLoading}
          isCreating={isCreatingQuiz}
          jitFailed={jitFailed}
          onRetryLoad={handleRetryJit}
          onStartQuiz={(mode, difficulty) =>
            handleCreateQuiz(mode, difficulty, true)
          }
          onSaveForLater={(mode, difficulty) =>
            handleCreateQuiz(mode, difficulty, false)
          }
        />

        <div className="mt-4">{renderContent()}</div>
      </div>
    </div>
  );
};
