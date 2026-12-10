import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useParams, useLocation, useSearchParams } from 'react-router-dom';
import {
    ArrowLeft,
    ArrowRight,
    AlertCircle,
    XCircle,
    Loader2,
    Save,
    AlertTriangle,
    Trash2,
    RefreshCw,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { useNotification } from '@/stores/useNotificationStore';
import { telemetry } from '@/lib/telemetry';
import {
    fetchTestSeries,
    fetchTestById,
    createTest,
    updateTest,
    validateQuestionIds,
    invalidateMockTestAnalyticsCache,
    TestMutationPayload,
} from '../api/adminTestSeriesApi';
import { invalidatePreparedMockQuestionCaches } from '@/features/mock-tests/api/mockTestsApi';
import { ConfirmDialog, StatusBadge } from '../components';
import {
    applySeriesDefaultsToTestForm,
    buildFormState,
    computeTestBuilderValidation,
    fromLocalDateTimeInput,
    parseStepParam,
    STEPS,
    type ExamPreset,
    type FieldKey,
    type StepNumber,
    type TestFormState,
} from '../components/builder/testBuilderTypesAndHelpers';
import { BasicDetailsStep } from '../components/builder/BasicDetailsStep';
import { TimingScheduleStep } from '../components/builder/TimingScheduleStep';
import { QuestionSelectionStep } from '../components/builder/QuestionSelectionStep';
import { ReviewPublishStep } from '../components/builder/ReviewPublishStep';

export const AdminTestBuilderPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { testId } = useParams<{ testId?: string }>();
    const [searchParams, setSearchParams] = useSearchParams();
    const { showToast } = useNotification();

    const isEditMode = Boolean(testId);
    const currentStep = parseStepParam(searchParams.get('step'));
    const routeTestState = (location.state as { test?: any } | null)?.test;

    const [series, setSeries] = useState<any[]>([]);
    const [seriesLoading, setSeriesLoading] = useState(true);
    const [loadedTest, setLoadedTest] = useState<any | null>(() =>
        isEditMode && routeTestState?.id === testId ? routeTestState : null
    );
    const [hydratingTest, setHydratingTest] = useState<boolean>(() =>
        Boolean(isEditMode && (!routeTestState || routeTestState.id !== testId))
    );
    const [notFoundError, setNotFoundError] = useState<string | null>(null);

    const [initialData, setInitialData] = useState<TestFormState>(() =>
        buildFormState(isEditMode && routeTestState?.id === testId ? routeTestState : undefined, '')
    );
    const [formData, setFormData] = useState<TestFormState>(() =>
        buildFormState(isEditMode && routeTestState?.id === testId ? routeTestState : undefined, '')
    );
    const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
    const [stepSubmitted, setStepSubmitted] = useState<Partial<Record<StepNumber, boolean>>>({});
    const [submitAttempted, setSubmitAttempted] = useState(false);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const [savingAction, setSavingAction] = useState<'draft' | 'publish' | null>(null);
    const saving = savingAction !== null;
    const [showLeaveDialog, setShowLeaveDialog] = useState(false);
    const [builderSessionKey, setBuilderSessionKey] = useState(0);
    const [missingQuestionIds, setMissingQuestionIds] = useState<string[]>([]);
    const [checkingMissingQuestions, setCheckingMissingQuestions] = useState(false);
    const [missingCheckError, setMissingCheckError] = useState<string | null>(null);

    const isMountedRef = useRef(true);
    const validationSeqRef = useRef(0);
    const hasMountedStepRef = useRef(false);
    const stepHeadingRef = useRef<HTMLHeadingElement | null>(null);
    const errorSummaryRef = useRef<HTMLDivElement | null>(null);
    const pendingFocusFieldRef = useRef<FieldKey | null>(null);
    const fieldRefs = useRef<Partial<Record<FieldKey, HTMLInputElement | HTMLSelectElement | null>>>({});

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    // Load test series catalog
    useEffect(() => {
        let cancelled = false;
        const loadSeries = async () => {
            setSeriesLoading(true);
            try {
                const data = await fetchTestSeries();
                if (!cancelled && isMountedRef.current) {
                    setSeries(data || []);
                }
            } catch (error) {
                console.error('Error loading test series:', error);
                if (!cancelled && isMountedRef.current) {
                    showToast({
                        title: 'Failed to Load Series',
                        message: 'Could not load test series options.',
                        variant: 'error',
                    });
                }
            } finally {
                if (!cancelled && isMountedRef.current) {
                    setSeriesLoading(false);
                }
            }
        };
        loadSeries();
        return () => {
            cancelled = true;
        };
    }, [showToast]);

    // Hydrate test in Edit mode (supports deep-link reload via fetchTestById)
    useEffect(() => {
        let cancelled = false;

        if (!isEditMode || !testId) {
            const freshState = buildFormState(undefined, '');
            setLoadedTest(null);
            setNotFoundError(null);
            setHydratingTest(false);
            setInitialData(freshState);
            setFormData(freshState);
            setTouched({});
            setStepSubmitted({});
            setSubmitAttempted(false);
            setSubmitError(null);
            setBuilderSessionKey(k => k + 1);
            return;
        }

        if (routeTestState && routeTestState.id === testId) {
            const hydrated = buildFormState(routeTestState, '');
            setLoadedTest(routeTestState);
            setNotFoundError(null);
            setHydratingTest(false);
            setInitialData(hydrated);
            setFormData(hydrated);
            setTouched({});
            setStepSubmitted({});
            setSubmitAttempted(false);
            setSubmitError(null);
            setBuilderSessionKey(k => k + 1);
            return;
        }

        const hydrateFromApi = async () => {
            setHydratingTest(true);
            setNotFoundError(null);
            try {
                const fetched = await fetchTestById(testId);
                if (cancelled || !isMountedRef.current) return;
                if (!fetched) {
                    setNotFoundError('This mock test does not exist or may have been deleted.');
                    return;
                }
                const hydrated = buildFormState(fetched, '');
                setLoadedTest(fetched);
                setInitialData(hydrated);
                setFormData(hydrated);
                setTouched({});
                setStepSubmitted({});
                setSubmitAttempted(false);
                setSubmitError(null);
                setBuilderSessionKey(k => k + 1);
            } catch (error: any) {
                if (cancelled || !isMountedRef.current) return;
                setNotFoundError(error?.message || 'Unable to load this mock test.');
            } finally {
                if (!cancelled && isMountedRef.current) {
                    setHydratingTest(false);
                }
            }
        };

        hydrateFromApi();
        return () => {
            cancelled = true;
        };
    }, [isEditMode, testId, routeTestState]);

    // Backfill default series_id in Create mode without marking form dirty
    useEffect(() => {
        if (!isEditMode && series.length > 0 && formData.series_id === '' && !touched.series_id) {
            const firstSeries = series[0];
            const defaultId = firstSeries.id;
            setFormData(prev =>
                prev.series_id === ''
                    ? applySeriesDefaultsToTestForm(prev, firstSeries, { series_id: defaultId })
                    : prev
            );
            setInitialData(prev =>
                prev.series_id === ''
                    ? applySeriesDefaultsToTestForm(prev, firstSeries, { series_id: defaultId })
                    : prev
            );
        }
    }, [isEditMode, series, formData.series_id, touched.series_id]);

    // MWG focus management on step change (after initial mount)
    useEffect(() => {
        if (!hasMountedStepRef.current) {
            hasMountedStepRef.current = true;
            return;
        }
        if (pendingFocusFieldRef.current) {
            const targetKey = pendingFocusFieldRef.current;
            pendingFocusFieldRef.current = null;
            requestAnimationFrame(() => {
                fieldRefs.current[targetKey]?.focus();
            });
            return;
        }
        stepHeadingRef.current?.focus();
    }, [currentStep]);

    const setStep = useCallback(
        (step: StepNumber) => {
            setSearchParams(
                prev => {
                    const next = new URLSearchParams(prev);
                    next.set('step', String(step));
                    return next;
                },
                { replace: true }
            );
        },
        [setSearchParams]
    );

    const isDirty = useMemo(
        () => JSON.stringify(formData) !== JSON.stringify(initialData),
        [formData, initialData]
    );

    const groupedSeries = useMemo(() => {
        const groups = new Map<string, any[]>();
        for (const s of series || []) {
            const catName = (s?.mock_categories ?? s?.exam_categories)?.name || 'Uncategorized';
            const list = groups.get(catName) ?? [];
            list.push(s);
            groups.set(catName, list);
        }
        return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
    }, [series]);

    const selectedSeriesObj = useMemo(
        () => series.find(s => s.id === formData.series_id) ?? (loadedTest?.mock_series ?? loadedTest?.test_series) ?? null,
        [series, formData.series_id, loadedTest]
    );

    const markTouched = useCallback((key: FieldKey) => {
        setTouched(prev => (prev[key] ? prev : { ...prev, [key]: true }));
    }, []);

    const questionIdsKey = useMemo(
        () => formData.question_ids.map(id => String(id ?? '').trim()).join(','),
        [formData.question_ids]
    );

    const verifyMissingQuestions = useCallback(async (idsToVerify: string[]) => {
        const cleanIds = idsToVerify.map(id => String(id ?? '').trim()).filter(Boolean);
        const seq = ++validationSeqRef.current;

        if (cleanIds.length === 0) {
            if (isMountedRef.current && seq === validationSeqRef.current) {
                setMissingQuestionIds([]);
                setMissingCheckError(null);
                setCheckingMissingQuestions(false);
            }
            return;
        }

        setCheckingMissingQuestions(true);
        setMissingCheckError(null);
        try {
            const { invalid } = await validateQuestionIds(cleanIds, { throwOnError: true });
            if (!isMountedRef.current || seq !== validationSeqRef.current) return;
            setMissingQuestionIds(invalid);
        } catch (err: any) {
            if (!isMountedRef.current || seq !== validationSeqRef.current) return;
            setMissingQuestionIds([]);
            setMissingCheckError(err?.message || 'Unable to verify question bank availability.');
        } finally {
            if (isMountedRef.current && seq === validationSeqRef.current) {
                setCheckingMissingQuestions(false);
            }
        }
    }, []);

    useEffect(() => {
        if (hydratingTest || notFoundError) return;
        verifyMissingQuestions(formData.question_ids);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hydratingTest, notFoundError, questionIdsKey, verifyMissingQuestions]);

    const handlePruneMissingQuestions = useCallback(() => {
        if (missingQuestionIds.length === 0) return;
        const missingSet = new Set(missingQuestionIds.map(id => id.trim()));
        const prunedCount =
            formData.question_ids.filter(rawId => missingSet.has(String(rawId ?? '').trim())).length ||
            missingQuestionIds.length;

        setFormData(prev => ({
            ...prev,
            question_ids: prev.question_ids.filter(rawId => !missingSet.has(String(rawId ?? '').trim())),
        }));

        setMissingQuestionIds([]);
        setMissingCheckError(null);
        setBuilderSessionKey(k => k + 1);

        try {
            telemetry.emit('recovery_action_clicked', {
                view: 'admin_test_builder',
                actionChosen: 'prune_missing_questions',
            });
        } catch {
            // Safe ignore
        }

        showToast({
            title: 'Missing Questions Pruned',
            message: `Removed ${prunedCount} missing or soft-deleted question(s). Save Draft or Publish to persist.`,
            variant: 'success',
        });
    }, [missingQuestionIds, formData.question_ids, showToast]);

    const handleQuestionIdsChange = useCallback((newIds: string[]) => {
        queueMicrotask(() => {
            if (!isMountedRef.current) return;
            setFormData(prev => ({ ...prev, question_ids: newIds }));
        });
    }, []);

    const applyPreset = useCallback(
        (preset: ExamPreset) => {
            setFormData(prev => ({
                ...prev,
                duration_minutes: preset.duration_minutes,
                total_marks: preset.total_marks,
                passing_marks: preset.passing_marks,
                negative_marks: preset.negative_marks,
                scoring_mode: preset.scoring_mode ?? 'standard',
                merit_total_marks: preset.merit_total_marks ?? '',
            }));
            showToast({
                title: 'Preset Applied',
                message: `${preset.label} (${preset.summary})`,
                variant: 'success',
            });
        },
        [showToast]
    );

    const [pendingSessionDraft, setPendingSessionDraft] = useState<TestFormState | null>(null);
    const draftStorageKey = `mindflow_test_builder_draft_${testId ?? 'new'}`;

    useEffect(() => {
        if (hydratingTest || notFoundError) return;
        try {
            const raw = sessionStorage.getItem(draftStorageKey);
            if (!raw) return;
            const parsed = JSON.parse(raw) as { savedAt?: number; formData?: TestFormState };
            if (
                parsed?.formData &&
                typeof parsed.savedAt === 'number' &&
                Date.now() - parsed.savedAt < 24 * 60 * 60 * 1000 &&
                JSON.stringify(parsed.formData) !== JSON.stringify(initialData)
            ) {
                setPendingSessionDraft({
                    ...buildFormState(undefined, ''),
                    ...parsed.formData,
                });
            }
        } catch {
            // Safe ignore storage errors
        }
    }, [hydratingTest, notFoundError, draftStorageKey, initialData]);

    useEffect(() => {
        if (hydratingTest || notFoundError || !isDirty) return;
        const timer = window.setTimeout(() => {
            try {
                sessionStorage.setItem(
                    draftStorageKey,
                    JSON.stringify({ savedAt: Date.now(), formData })
                );
            } catch {
                // Safe ignore quota/private mode errors
            }
        }, 400);
        return () => window.clearTimeout(timer);
    }, [hydratingTest, notFoundError, isDirty, draftStorageKey, formData]);

    const validation = useMemo(
        () => computeTestBuilderValidation(formData, missingQuestionIds.length),
        [formData, missingQuestionIds.length]
    );

    const showFieldError = (key: FieldKey, step: StepNumber) =>
        Boolean(validation.fieldErrors[key]) &&
        (Boolean(touched[key]) || Boolean(stepSubmitted[step]) || submitAttempted);

    const navigateToBackList = useCallback(() => {
        navigate(`${ROUTES.ADMIN.TEST_SERIES}?tab=tests`);
    }, [navigate]);

    const handleRequestLeave = useCallback(() => {
        if (isDirty) {
            setShowLeaveDialog(true);
        } else {
            navigateToBackList();
        }
    }, [isDirty, navigateToBackList]);

    const confirmLeave = useCallback(() => {
        try {
            sessionStorage.removeItem(draftStorageKey);
        } catch {
            // Safe ignore
        }
        setShowLeaveDialog(false);
        navigateToBackList();
    }, [navigateToBackList, draftStorageKey]);

    const focusFieldOnStep = useCallback(
        (key: FieldKey, targetStep: StepNumber) => {
            if (currentStep === targetStep) {
                fieldRefs.current[key]?.focus();
            } else {
                pendingFocusFieldRef.current = key;
                setStep(targetStep);
            }
        },
        [currentStep, setStep]
    );

    const validateStep = useCallback(
        (step: StepNumber): boolean => {
            if (step === 1 && validation.step1Invalid.length > 0) {
                setStepSubmitted(prev => ({ ...prev, 1: true }));
                const firstInvalid = validation.step1Invalid[0];
                focusFieldOnStep(firstInvalid, 1);
                showToast({
                    title: 'Basic Details Required',
                    message: 'Please fix the highlighted fields in Step 1 before continuing.',
                    variant: 'error',
                });
                return false;
            }
            if (step === 2 && validation.step2Invalid.length > 0) {
                setStepSubmitted(prev => ({ ...prev, 2: true }));
                const firstInvalid = validation.step2Invalid[0];
                focusFieldOnStep(firstInvalid, 2);
                showToast({
                    title: 'Invalid Timing or Marks',
                    message: 'Please fix the highlighted fields in Step 2 before continuing.',
                    variant: 'error',
                });
                return false;
            }
            return true;
        },
        [validation.step1Invalid, validation.step2Invalid, focusFieldOnStep, showToast]
    );

    const handleStepSelect = useCallback(
        (targetStep: StepNumber) => {
            if (targetStep === currentStep) return;

            if (targetStep < currentStep) {
                setStep(targetStep);
                return;
            }

            // Moving forward: validate Step 1 basics if currently on Step 1 or missing basics
            if (validation.fieldErrors.name || validation.fieldErrors.series_id || (currentStep === 1 && validation.step1Invalid.length > 0)) {
                validateStep(1);
                return;
            }

            if (currentStep === 2 && validation.step2Invalid.length > 0) {
                validateStep(2);
                return;
            }

            setStep(targetStep);
        },
        [currentStep, setStep, validation.fieldErrors.name, validation.fieldErrors.series_id, validation.step1Invalid.length, validation.step2Invalid.length, validateStep]
    );

    const handleNextStep = useCallback(() => {
        if (!validateStep(currentStep)) return;
        if (currentStep < 4) {
            setStep((currentStep + 1) as StepNumber);
        }
    }, [currentStep, validateStep, setStep]);

    const handlePrevStep = useCallback(() => {
        if (currentStep > 1) {
            setStep((currentStep - 1) as StepNumber);
        }
    }, [currentStep, setStep]);

    const performSave = useCallback(
        async (publishFlag: boolean) => {
            setSubmitAttempted(true);
            setSubmitError(null);

            if (validation.step1Invalid.length > 0) {
                setStepSubmitted(prev => ({ ...prev, 1: true }));
                focusFieldOnStep(validation.step1Invalid[0], 1);
                showToast({
                    title: 'Validation Error',
                    message: 'Please fix the highlighted fields before saving.',
                    variant: 'error',
                });
                return;
            }

            if (validation.step2Invalid.length > 0) {
                setStepSubmitted(prev => ({ ...prev, 2: true }));
                focusFieldOnStep(validation.step2Invalid[0], 2);
                showToast({
                    title: 'Validation Error',
                    message: 'Please fix the highlighted fields before saving.',
                    variant: 'error',
                });
                return;
            }

            if (publishFlag && !validation.canPublish) {
                if (currentStep !== 4) {
                    setStep(4);
                }
                requestAnimationFrame(() => errorSummaryRef.current?.focus());
                showToast({
                    title: 'Publish Blocked',
                    message: 'Resolve publish readiness issues or save as a Draft.',
                    variant: 'error',
                });
                return;
            }

            const isInstantOnly = formData.attempt_mode === 'instant_only';
            const supportsLearningMode = formData.attempt_mode !== 'mock_only';
            const learningTimerMode =
                supportsLearningMode && formData.learning_timer_mode === 'per_question'
                    ? 'per_question'
                    : 'untimed';
            const payload: TestMutationPayload = {
                series_id: formData.series_id,
                name: formData.name.trim(),
                description: formData.description.trim(),
                test_type: formData.test_type,
                attempt_mode: formData.attempt_mode,
                learning_timer_mode: learningTimerMode,
                learning_question_time_seconds:
                    learningTimerMode === 'per_question'
                        ? validation.parsed.learningQuestionTimeSeconds
                        : null,
                shift_slot: formData.shift_slot || null,
                shift_timing: formData.shift_timing.trim() || null,
                duration_minutes: isInstantOnly ? 0 : Math.round(validation.parsed.durationMinutes),
                total_marks: validation.parsed.totalMarks,
                passing_marks: validation.parsed.passingMarks,
                negative_marks: validation.parsed.negativeMarks,
                scoring_mode: formData.scoring_mode,
                merit_total_marks: validation.parsed.meritTotalMarks,
                sections: formData.sections,
                display_order: Math.round(validation.parsed.displayOrder),
                question_ids: formData.question_ids,
                is_published: publishFlag,
                is_free_demo: formData.is_free_demo,
                is_live: formData.is_live,
                live_start_at: formData.is_live ? fromLocalDateTimeInput(formData.live_start_at) : null,
                live_end_at: formData.is_live ? fromLocalDateTimeInput(formData.live_end_at) : null,
                release_date: fromLocalDateTimeInput(formData.release_date),
                expiry_date: fromLocalDateTimeInput(formData.expiry_date),
            };

            setSavingAction(publishFlag ? 'publish' : 'draft');
            try {
                const saved =
                    isEditMode && testId
                        ? await updateTest(testId, payload)
                        : await createTest(payload);

                const savedId = saved?.id ?? testId;
                if (savedId) {
                    invalidateMockTestAnalyticsCache(savedId);
                }
                invalidatePreparedMockQuestionCaches();

                showToast({
                    title: publishFlag ? 'Test Published' : 'Draft Saved',
                    message: `"${saved?.name || payload.name}" saved successfully.`,
                    variant: 'success',
                });
                try {
                    sessionStorage.removeItem(draftStorageKey);
                } catch {
                    // Safe ignore
                }
                navigate(`${ROUTES.ADMIN.TEST_SERIES}?tab=tests`);
            } catch (error: any) {
                const errMsg = error?.message || 'Failed to save mock test. Please try again.';
                setSubmitError(errMsg);
                showToast({
                    title: 'Save Failed',
                    message: errMsg,
                    variant: 'error',
                });
                if (currentStep === 4) {
                    requestAnimationFrame(() => errorSummaryRef.current?.focus());
                }
            } finally {
                if (isMountedRef.current) {
                    setSavingAction(null);
                }
            }
        },
        [
            validation,
            formData,
            isEditMode,
            testId,
            currentStep,
            focusFieldOnStep,
            setStep,
            showToast,
            navigate,
        ]
    );

    if (hydratingTest) {
        return (
            <div className="space-y-6 pb-12">
                <div className="h-11 w-48 bg-slate-200 dark:bg-slate-800 rounded-xl animate-pulse" />
                <div className="h-24 bg-slate-200 dark:bg-slate-800 rounded-2xl animate-pulse" />
                <div className="h-96 bg-slate-200 dark:bg-slate-800 rounded-2xl animate-pulse" />
            </div>
        );
    }

    if (notFoundError) {
        return (
            <div className="max-w-xl mx-auto py-16 px-4 text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
                    <XCircle className="w-7 h-7" />
                </div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Mock Test Not Found</h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">{notFoundError}</p>
                <button
                    type="button"
                    onClick={navigateToBackList}
                    className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-all active:scale-95"
                >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Back to Mock Tests</span>
                </button>
            </div>
        );
    }

    const activeStepMeta = STEPS.find(s => s.number === currentStep) ?? STEPS[0];
    const selectedCategoryName = (selectedSeriesObj?.mock_categories ?? selectedSeriesObj?.exam_categories)?.name;
    const seriesLabel = selectedCategoryName
        ? `${selectedCategoryName} · ${selectedSeriesObj.name}`
        : selectedSeriesObj?.name || 'Not selected';

    const renderMissingQuestionsBanner = () => {
        if (missingCheckError) {
            return (
                <div
                    role="status"
                    className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200"
                >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                            <p className="font-bold">Could not verify question bank status</p>
                            <p className="mt-0.5 text-amber-800 dark:text-amber-300">{missingCheckError}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        disabled={checkingMissingQuestions}
                        onClick={() => {
                            try {
                                telemetry.emit('recovery_action_clicked', {
                                    view: 'admin_test_builder',
                                    actionChosen: 'retry_question_validation',
                                });
                            } catch {
                                // Safe ignore
                            }
                            verifyMissingQuestions(formData.question_ids);
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-bold text-amber-800 dark:text-amber-200 hover:bg-amber-100/60 dark:hover:bg-amber-900/40 inline-flex items-center gap-1.5 shrink-0 transition-all active:scale-95 disabled:opacity-50"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${checkingMissingQuestions ? 'animate-spin' : ''}`} aria-hidden="true" />
                        <span>Retry Check</span>
                    </button>
                </div>
            );
        }

        if (missingQuestionIds.length === 0) return null;

        const previewSample = missingQuestionIds
            .slice(0, 3)
            .map(id => (id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id))
            .join(', ');

        return (
            <div
                role="alert"
                className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-rose-900 dark:text-rose-200"
            >
                <div className="flex items-start gap-3 min-w-0">
                    <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1 min-w-0">
                        <p className="text-sm font-bold text-rose-950 dark:text-rose-100">
                            {missingQuestionIds.length} missing or soft-deleted question
                            {missingQuestionIds.length === 1 ? '' : 's'} detected
                        </p>
                        <p className="text-rose-800 dark:text-rose-300 leading-relaxed">
                            These question IDs are archived or missing from the Question Bank ({previewSample}
                            {missingQuestionIds.length > 3 ? ` +${missingQuestionIds.length - 3} more` : ''}). Prune them so students never hit skipped items.
                        </p>
                    </div>
                </div>

                <button
                    type="button"
                    onClick={handlePruneMissingQuestions}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-sm shadow-rose-600/20 inline-flex items-center justify-center gap-2 shrink-0 transition-all active:scale-95"
                >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>Prune Missing Questions</span>
                </button>
            </div>
        );
    };

    return (
        <div className="flex flex-col min-h-[calc(100dvh-5rem)] pb-6">
            {/* Top Header */}
            <header className="space-y-4 pb-6 border-b border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                        type="button"
                        onClick={handleRequestLeave}
                        className="min-h-[44px] inline-flex items-center gap-2 px-3 py-2 -ml-2 rounded-xl text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all active:scale-95"
                    >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Back to Mock Tests</span>
                    </button>

                    <div className="flex items-center gap-2">
                        {isDirty && (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
                                Unsaved changes
                            </span>
                        )}
                        <StatusBadge status={formData.is_published ? 'published' : 'draft'} />
                    </div>
                </div>

                <div>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white font-display">
                        {isEditMode ? 'Edit Mock Test' : 'Create Customized Mock Test'}
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                        {formData.name.trim()
                            ? `Configuring "${formData.name.trim()}"`
                            : 'Configure exam metadata, marking rules, schedule window, and curated questions.'}
                    </p>
                </div>

                {pendingSessionDraft && (
                    <div
                        role="status"
                        data-testid="session-draft-recovery-banner"
                        className="p-3.5 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                        <div className="min-w-0">
                            <p className="font-bold text-indigo-950 dark:text-indigo-100">
                                Unsaved changes found from your earlier session
                            </p>
                            <p className="text-indigo-700 dark:text-indigo-300 mt-0.5">
                                {pendingSessionDraft.question_ids?.length || 0} question(s) selected ·{' '}
                                {pendingSessionDraft.name?.trim() || 'Untitled Draft'}
                            </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={() => {
                                    setFormData(pendingSessionDraft);
                                    setBuilderSessionKey(k => k + 1);
                                    setPendingSessionDraft(null);
                                }}
                                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold transition-all active:scale-95"
                            >
                                Restore Draft
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setPendingSessionDraft(null);
                                    try {
                                        sessionStorage.removeItem(draftStorageKey);
                                    } catch {
                                        // Safe ignore
                                    }
                                }}
                                className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200 font-semibold transition-all active:scale-95"
                            >
                                Discard
                            </button>
                        </div>
                    </div>
                )}

                {/* Accessible 4-Step Stepper */}
                <nav aria-label="Mock test creation steps">
                    <ol className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                        {STEPS.map(step => {
                            const isActive = step.number === currentStep;
                            const isCompleted = step.number < currentStep;
                            const hasStepErrors =
                                (step.number === 1 && stepSubmitted[1] && validation.step1Invalid.length > 0) ||
                                (step.number === 2 && stepSubmitted[2] && validation.step2Invalid.length > 0);

                            return (
                                <li key={step.number}>
                                    <button
                                        type="button"
                                        onClick={() => handleStepSelect(step.number)}
                                        aria-current={isActive ? 'step' : undefined}
                                        className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all active:scale-95 ${
                                            isActive
                                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/20'
                                                : hasStepErrors
                                                ? 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 border-red-300 dark:border-red-800'
                                                : isCompleted
                                                ? 'bg-emerald-50/70 dark:bg-emerald-900/15 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60 hover:border-emerald-400'
                                                : 'bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-700'
                                        }`}
                                    >
                                        <span className="flex items-center gap-2 min-w-0">
                                            <span
                                                className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                                                    isActive
                                                        ? 'bg-white/20 text-white'
                                                        : isCompleted
                                                        ? 'bg-emerald-500 text-white'
                                                        : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                                                }`}
                                            >
                                                {step.number}
                                            </span>
                                            <span className="text-xs sm:text-sm font-semibold truncate">
                                                {step.number === 2 && formData.attempt_mode === 'instant_only'
                                                    ? 'Scoring & Schedule'
                                                    : step.label}
                                            </span>
                                        </span>
                                        {step.number === 3 && (
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                                                    isActive
                                                        ? 'bg-white/20 text-white'
                                                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                                                }`}
                                            >
                                                {formData.question_ids.length}
                                            </span>
                                        )}
                                    </button>
                                </li>
                            );
                        })}
                    </ol>
                </nav>
            </header>

            {/* Active Step Workspace */}
            <main className="flex-1 py-6">
                {currentStep === 1 && (
                    <BasicDetailsStep
                        formData={formData}
                        setFormData={setFormData}
                        isEditMode={isEditMode}
                        series={series}
                        seriesLoading={seriesLoading}
                        groupedSeries={groupedSeries}
                        validation={validation}
                        showFieldError={showFieldError}
                        markTouched={markTouched}
                        stepHeadingRef={stepHeadingRef}
                        fieldRefs={fieldRefs}
                        onNextStep={handleNextStep}
                    />
                )}

                {currentStep === 2 && (
                    <TimingScheduleStep
                        formData={formData}
                        setFormData={setFormData}
                        validation={validation}
                        showFieldError={showFieldError}
                        markTouched={markTouched}
                        stepHeadingRef={stepHeadingRef}
                        fieldRefs={fieldRefs}
                        onApplyPreset={applyPreset}
                        onNextStep={handleNextStep}
                    />
                )}

                {currentStep === 3 && (
                    <QuestionSelectionStep
                        testId={testId}
                        builderSessionKey={builderSessionKey}
                        formData={formData}
                        checkingMissingQuestions={checkingMissingQuestions}
                        stepHeadingRef={stepHeadingRef}
                        missingQuestionsBanner={renderMissingQuestionsBanner()}
                        onQuestionIdsChange={handleQuestionIdsChange}
                        onSectionsChange={(nextSections) =>
                            setFormData(prev => ({ ...prev, sections: nextSections }))
                        }
                        onSyncTotalMarksToCount={(count) =>
                            setFormData(prev => ({
                                ...prev,
                                total_marks: String(count),
                            }))
                        }
                    />
                )}

                {currentStep === 4 && (
                    <ReviewPublishStep
                        formData={formData}
                        setFormData={setFormData}
                        seriesLabel={seriesLabel}
                        validation={validation}
                        submitAttempted={submitAttempted}
                        submitError={submitError}
                        stepHeadingRef={stepHeadingRef}
                        errorSummaryRef={errorSummaryRef}
                        missingQuestionsBanner={renderMissingQuestionsBanner()}
                        onGoToStep={setStep}
                    />
                )}
            </main>

            {/* Sticky Bottom Action Bar */}
            <footer
                className={`${
                    currentStep === 3 ? 'relative mt-4 z-10 rounded-xl' : 'sticky bottom-0 z-20 -mx-4 md:-mx-6 px-4 md:px-6'
                } px-4 pt-3 pb-[calc(1rem_+_env(safe-area-inset-bottom))] bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3`}
            >
                <div>
                    {currentStep === 1 ? (
                        <button
                            type="button"
                            onClick={handleRequestLeave}
                            className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all active:scale-95 touch-manipulation scroll-mb-28"
                        >
                            Cancel
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={handlePrevStep}
                            className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2 transition-all active:scale-95 touch-manipulation scroll-mb-28"
                        >
                            <ArrowLeft className="w-4 h-4" />
                            <span>Previous</span>
                        </button>
                    )}
                </div>

                <div className="flex items-center gap-2.5 ml-auto">
                    {(currentStep < 4 || formData.is_published) && (
                        <button
                            type="button"
                            disabled={saving}
                            onClick={() => performSave(false)}
                            className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 inline-flex items-center gap-2 transition-all active:scale-95 touch-manipulation scroll-mb-28"
                        >
                            {savingAction === 'draft' ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Save className="w-4 h-4" />
                            )}
                            <span>Save Draft</span>
                        </button>
                    )}

                    {currentStep < 4 ? (
                        <button
                            type="button"
                            onClick={handleNextStep}
                            className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-600/20 inline-flex items-center gap-2 transition-all active:scale-95 touch-manipulation scroll-mb-28"
                        >
                            <span>
                                Next:{' '}
                                {currentStep === 1 && formData.attempt_mode === 'instant_only'
                                    ? 'Scoring & Schedule'
                                    : activeStepMeta.nextLabel}
                            </span>
                            <ArrowRight className="w-4 h-4" />
                        </button>
                    ) : (
                        <button
                            type="button"
                            disabled={saving}
                            onClick={() => performSave(formData.is_published)}
                            className="min-h-[44px] px-6 py-2 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-600/20 disabled:opacity-60 inline-flex items-center gap-2 transition-all active:scale-95 touch-manipulation scroll-mb-28"
                        >
                            {(savingAction === 'publish' || (savingAction === 'draft' && !formData.is_published)) && (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            )}
                            <span>{formData.is_published ? 'Publish Test' : 'Save Draft'}</span>
                        </button>
                    )}
                </div>
            </footer>

            {/* Unsaved Changes Guard */}
            <ConfirmDialog
                isOpen={showLeaveDialog}
                onClose={() => setShowLeaveDialog(false)}
                onConfirm={confirmLeave}
                title="Unsaved Changes"
                message="You have unsaved changes. Are you sure you want to leave and discard them?"
                confirmText="Discard & Leave"
            />
        </div>
    );
};
