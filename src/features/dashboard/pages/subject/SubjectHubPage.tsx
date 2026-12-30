import React, { useEffect, useMemo } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { SlidersHorizontal, ListTree } from "lucide-react";
import { ROUTES } from "@/config/routes";
import { queryClient } from "@/lib/queryClient";
import { subjectService } from "../../services/subjectService";
import { SubjectHeader } from "../../components/subject/SubjectHeader";
import { ExamScopeBar } from "../../components/subject/ExamScopeBar";
import { ActionCard } from "../../components/subject/ActionCard";
import { EmptyState } from "../../components/subject/EmptyState";
import { useExamContextStore } from "@/stores/useExamContextStore";
import { CANONICAL_EXAMS, resolveCanonicalExamNames } from "../../constants/examRegistry";
import { useQuestionMetadata } from "@/features/quiz/hooks/useQuestionMetadata";

export const SubjectHubPage: React.FC = () => {
  const { subjectName } = useParams<{ subjectName: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeExamId = useExamContextStore((s) => s.activeExamId);
  const setActiveExam = useExamContextStore((s) => s.setActiveExam);
  const { isWarm } = useQuestionMetadata();

  const isAllExams = searchParams.get("scope") === "all";
  const scopedExam = useMemo(
    () => (isAllExams ? null : CANONICAL_EXAMS.find((e) => e.id === activeExamId) ?? null),
    [isAllExams, activeExamId],
  );

  const decodedSubject = subjectName ? decodeURIComponent(subjectName) : "";
  const scopeKey = scopedExam?.id ?? "all";

  // Eager prefetch using exact same cache key as SubjectTopicsPage
  useEffect(() => {
    if (decodedSubject) {
      queryClient.prefetchQuery({
        queryKey: ["subject-taxonomy", decodedSubject, scopeKey, isWarm],
        queryFn: () => subjectService.fetchSubjectTaxonomy(decodedSubject, scopedExam),
        staleTime: 1000 * 60 * 30,
      });
    }
  }, [decodedSubject, scopeKey, isWarm, scopedExam]);

  const handleSelectAllExams = () => {
    const next = new URLSearchParams(searchParams);
    next.set("scope", "all");
    setSearchParams(next, { replace: true });
  };

  const handleSelectExam = (examId: string) => {
    setActiveExam(examId, "hub");
    const next = new URLSearchParams(searchParams);
    next.delete("scope");
    setSearchParams(next, { replace: true });
  };

  if (!subjectName) {
    return (
      <div className="min-h-[100dvh] w-full px-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] overflow-x-clip select-none bg-gradient-to-b from-[#EEF2FF] via-[#F5F7FF] to-[#F8FAFC] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
        <EmptyState message="Invalid subject selected." />
      </div>
    );
  }

  const handleCustomQuiz = () => {
    const examNames = scopedExam ? resolveCanonicalExamNames(scopedExam) : [];
    const backRoute = isAllExams
      ? `${ROUTES.SUBJECT.view(decodedSubject)}?scope=all`
      : ROUTES.SUBJECT.view(decodedSubject);

    navigate(ROUTES.QUIZ.CONFIG, {
      state: {
        returnTo: backRoute,
        from: backRoute,
        initialFilters: {
          subject: [decodedSubject],
          topic: [],
          subTopic: [],
          difficulty: [],
          questionType: [],
          examName: examNames,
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

  const handleTopicWise = () => {
    const base = ROUTES.SUBJECT_TOPICS.view(decodedSubject);
    navigate(isAllExams ? `${base}?scope=all` : base);
  };

  return (
    <div className="min-h-[100dvh] w-full overflow-x-clip select-none bg-gradient-to-b from-[#EEF2FF] via-[#F5F7FF] to-[#F8FAFC] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 sm:pt-5 space-y-5 relative z-10">
        <SubjectHeader
          subjectName={decodedSubject}
          onBack={() =>
            navigate(
              isAllExams
                ? `${ROUTES.DASHBOARD_SUBJECTS}?scope=all`
                : ROUTES.DASHBOARD_SUBJECTS,
            )
          }
        />

        <ExamScopeBar
          scopedExam={scopedExam}
          isAllExams={isAllExams}
          onSelectAllExams={handleSelectAllExams}
          onSelectExam={handleSelectExam}
        />

        <div className="mt-4 sm:mt-6 flex flex-col gap-3.5 sm:gap-4">
          <ActionCard
            title="Create Custom Quiz"
            description="Filter by topic, difficulty, or year"
            icon={<SlidersHorizontal className="w-6 h-6" />}
            onClick={handleCustomQuiz}
          />
          <ActionCard
            title="Topic-wise Practice"
            description="Browse all topics and subtopics"
            icon={<ListTree className="w-6 h-6" />}
            onClick={handleTopicWise}
          />
        </div>
      </div>
    </div>
  );
};
