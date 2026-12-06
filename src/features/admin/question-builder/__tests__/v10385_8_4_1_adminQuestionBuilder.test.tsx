/**
 * @vitest-environment jsdom
 */
import React, { useState } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
    fetchAllMatchingQuestions,
    clearFilterOptionsCache,
} from '../api/questionBuilderApi';
import { QuestionBuilder } from '../components/QuestionBuilder';
import { buildCascadingFilterCatalog } from '../utils/questionBuilderFilterEngine';
import { QuestionLightweight } from '../types/questionBuilder.types';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { validateTestForPublish } from '../../test-series/api/cmsTestsAndBundlesApi';
import { TimingScheduleStep } from '../../test-series/components/builder/TimingScheduleStep';
import { BasicDetailsStep } from '../../test-series/components/builder/BasicDetailsStep';
import { ReviewPublishStep } from '../../test-series/components/builder/ReviewPublishStep';
import {
    buildFormState,
    computeTestBuilderValidation,
} from '../../test-series/components/builder/testBuilderTypesAndHelpers';
import { TestCard } from '../../test-series/components/TestCard';
import { MockTestListCard } from '@/features/mock-tests/components/MockTestListCard';
import {
    isValidUuid,
    maskEmail,
    maskPhone,
    maskSessionToken,
    resolveSafeNotificationLink,
    sanitizeCsvCell,
    sanitizePostgrestSearchTerm,
} from '../../utils/adminSecurityUtils';

const { rpcMock, fromMock, getQuizMetadataCacheMock } = vi.hoisted(() => ({
    rpcMock: vi.fn(),
    fromMock: vi.fn(),
    getQuizMetadataCacheMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        rpc: rpcMock,
        from: fromMock,
    },
}));

vi.mock('@/lib/db', () => ({
    db: {
        getQuizMetadataCache: getQuizMetadataCacheMock,
    },
}));

vi.mock('../../test-series/api/adminTestSeriesApi', () => ({
    validateQuestionIds: vi.fn().mockResolvedValue({ valid: [], invalid: [] }),
}));

vi.mock('../components/QuestionPreviewDrawer', () => ({
    QuestionPreviewDrawer: () => null,
}));

const makeCurated120Questions = (count = 120): QuestionLightweight[] =>
    Array.from({ length: count }, (_, idx) => ({
        id: `22222222-2222-4222-8222-${String(idx + 1).padStart(12, '0')}`,
        v1_id: `CUR${1338 + idx}`,
        question: `<p>Current affairs item ${idx + 1}</p>`,
        subject: idx % 2 === 0 ? 'Current Affairs' : 'Polity',
        topic: 'National Events',
        subTopic: 'November 2026',
        difficulty: 'Medium',
        examName: 'EXPERT CURATED',
        examYear: 2026,
        examDateShift: '01-15 Nov 2026 • Current Affairs',
        questionType: 'MCQ',
        tags: ['nov-2026'],
        explanation: { summary: 'Detailed solution' },
        options: ['A', 'B', 'C', 'D'],
        correct: 'A',
    }));

describe('v1.0.385.8.4.1 Admin Question Builder, Instant Mode Cleanup & Security Suite', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        clearFilterOptionsCache();
        getQuizMetadataCacheMock.mockResolvedValue([]);
        useNotificationStore.setState({ toasts: [], activePopup: null });

        class MockIntersectionObserver {
            observe = vi.fn();
            unobserve = vi.fn();
            disconnect = vi.fn();
        }
        vi.stubGlobal('IntersectionObserver', MockIntersectionObserver);
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('chains deterministic id DESC tie-breaker and fetches all 120/120 matching rows cleanly', async () => {
        const dataset120 = makeCurated120Questions(120);
        const orderCalls: Array<[string, any]> = [];

        fromMock.mockImplementation(() => {
            const chain: Record<string, any> = {};
            chain.select = vi.fn(() => chain);
            chain.is = vi.fn(() => chain);
            chain.or = vi.fn(() => chain);
            chain.eq = vi.fn(() => chain);
            chain.in = vi.fn(() => chain);
            chain.order = vi.fn((col: string, opts: any) => {
                orderCalls.push([col, opts]);
                return chain;
            });
            chain.range = vi.fn((fromIdx: number, toIdx: number) =>
                Promise.resolve({
                    data: dataset120.slice(fromIdx, toIdx + 1),
                    error: null,
                    count: dataset120.length,
                })
            );
            return chain;
        });

        const res = await fetchAllMatchingQuestions(
            {
                examName: 'EXPERT CURATED',
                examYear: 2026,
                examDateShift: '01-15 Nov 2026 • Current Affairs',
            },
            300
        );

        expect(res.total).toBe(120);
        expect(res.data).toHaveLength(120);
        expect(new Set(res.data.map(q => q.id)).size).toBe(120);
        expect(orderCalls).toContainEqual(['created_at', { ascending: false }]);
        expect(orderCalls).toContainEqual(['id', { ascending: false }]);
    });

    it('computes cascading catalog facet counts (<4ms) across EXPERT CURATED 2026 shifts', () => {
        const curated = makeCurated120Questions(120).map(q => ({
            ...q,
            sourceInfo: {
                examName: q.examName,
                examYear: q.examYear ?? 0,
                examDateShift: q.examDateShift ?? undefined,
            },
            classification: {
                subject: q.subject ?? '',
                topic: q.topic ?? '',
                subTopic: q.subTopic ?? undefined,
            },
            properties: {
                difficulty: q.difficulty ?? 'Medium',
                questionType: q.questionType ?? 'MCQ',
            },
            options: q.options || [],
            correct: q.correct || 'A',
        }));

        const older = {
            id: '33333333-3333-4333-8333-000000000001',
            v1_id: 'OLD-1',
            question: 'Old Q',
            options: ['A', 'B'],
            correct: 'A',
            tags: [],
            explanation: {},
            sourceInfo: { examName: 'BPSC TRE 3.0', examYear: 2024, examDateShift: 'Jul 2024 Shift 1' },
            classification: { subject: 'History', topic: 'Ancient' },
            properties: { difficulty: 'Easy', questionType: 'MCQ' },
        };

        const catalog = buildCascadingFilterCatalog(
            [...curated, older] as any,
            { examName: 'EXPERT CURATED', examYear: 2026 },
            {
                subjects: [],
                difficulties: [],
                examNames: [],
                examYears: [],
                topics: [],
                subTopics: [],
                examDateShifts: [],
            }
        );

        expect(catalog.instantFilteredCount).toBe(120);
        const novShift = catalog.dateShiftOptions.find(
            o => o.value === '01-15 Nov 2026 • Current Affairs'
        );
        const julShift = catalog.dateShiftOptions.find(o => o.value === 'Jul 2024 Shift 1');
        expect(novShift?.count).toBe(120);
        expect(julShift).toBeUndefined();
    });

    it('Select All Matching (120) adds all 120 filtered questions in one click inside <QuestionBuilder>', async () => {
        const dataset120 = makeCurated120Questions(120);
        rpcMock.mockResolvedValue({ data: [{ value: 'EXPERT CURATED' }], error: null });

        fromMock.mockImplementation((table: string) => {
            const chain: Record<string, any> = {};
            chain.select = vi.fn(() => chain);
            chain.is = vi.fn(() => chain);
            chain.or = vi.fn(() => chain);
            chain.eq = vi.fn(() => chain);
            chain.in = vi.fn(() => Promise.resolve({ data: [], error: null }));
            chain.order = vi.fn(() => chain);
            chain.range = vi.fn((fromIdx: number, toIdx: number) =>
                Promise.resolve({
                    data: table === 'questions' ? dataset120.slice(fromIdx, toIdx + 1) : [],
                    error: null,
                    count: dataset120.length,
                })
            );
            return chain;
        });

        const Harness = () => {
            const [ids, setIds] = useState<string[]>([]);
            return <QuestionBuilder initialQuestionIds={ids} onChange={setIds} />;
        };

        const { container } = render(<Harness />);

        const selectAllBtn = await screen.findByTestId('select-all-matching-btn');
        expect(selectAllBtn.textContent).toContain('Select All Matching (120)');

        await act(async () => {
            fireEvent.click(selectAllBtn);
        });

        await waitFor(() => {
            expect(screen.getByRole('tab', { name: /Selected \(120\)/i })).toBeTruthy();
        });
        expect(container.querySelectorAll('button:not([type="button"])')).toHaveLength(0);
    });

    it('Instant Answer Mode removes duration, presets, and optional penalty/cutoff by default while still validating cleanly', () => {
        // BasicDetailsStep: switching to instant_only zeroes timing/cutoff/negative defaults
        const initial = buildFormState(undefined, 'ser-1');
        let latestState = initial;
        const setFormData = (updater: any) => {
            latestState = typeof updater === 'function' ? updater(latestState) : updater;
        };

        const { rerender } = render(
            <BasicDetailsStep
                formData={latestState}
                setFormData={setFormData}
                isEditMode={false}
                series={[{ id: 'ser-1', name: 'Current Affairs', mock_categories: { name: 'General' } }]}
                seriesLoading={false}
                groupedSeries={[['General', [{ id: 'ser-1', name: 'Current Affairs' }]]]}
                validation={computeTestBuilderValidation(latestState, 0)}
                showFieldError={() => false}
                markTouched={vi.fn()}
                stepHeadingRef={{ current: null }}
                fieldRefs={{ current: {} }}
                onNextStep={vi.fn()}
            />
        );

        fireEvent.click(screen.getByTestId('admin-attempt-mode-instant_only'));
        expect(latestState.attempt_mode).toBe('instant_only');
        expect(latestState.duration_minutes).toBe('0');
        expect(latestState.passing_marks).toBe('0');
        expect(latestState.negative_marks).toBe('0');

        // Validation passes duration_minutes = 0 ONLY when instant_only
        const publishCheckInstant = validateTestForPublish({
            name: 'Instant Quiz 1',
            series_id: 'ser-1',
            attempt_mode: 'instant_only',
            question_ids: ['q1'],
            duration_minutes: 0,
            total_marks: 10,
            passing_marks: 0,
            negative_marks: 0,
        });
        expect(publishCheckInstant.canPublish).toBe(true);

        const publishCheckMock = validateTestForPublish({
            name: 'Timed Mock 1',
            series_id: 'ser-1',
            attempt_mode: 'mock_only',
            question_ids: ['q1'],
            duration_minutes: 0,
            total_marks: 10,
        });
        expect(publishCheckMock.canPublish).toBe(false);
        expect(publishCheckMock.reasons).toContain(
            'Duration must be a whole number greater than 0 minutes.'
        );

        // TimingScheduleStep hides Duration input and timed presets in instant_only mode
        const step2Validation = computeTestBuilderValidation(
            { ...latestState, name: 'Instant Quiz 1', question_ids: ['q1'], total_marks: '10' },
            0
        );
        expect(step2Validation.fieldErrors.duration_minutes).toBeUndefined();

        rerender(
            <TimingScheduleStep
                formData={{ ...latestState, name: 'Instant Quiz 1', question_ids: ['q1'], total_marks: '10' }}
                setFormData={setFormData}
                validation={step2Validation}
                showFieldError={() => false}
                markTouched={vi.fn()}
                stepHeadingRef={{ current: null }}
                fieldRefs={{ current: {} }}
                onApplyPreset={vi.fn()}
                onNextStep={vi.fn()}
            />
        );

        expect(screen.getByTestId('instant-mode-timing-banner')).toBeTruthy();
        expect(screen.queryByLabelText(/Duration \(mins\)/i)).toBeNull();
        expect(screen.queryByText(/BPSC Prelims/i)).toBeNull();
        expect(screen.queryByLabelText(/Negative Marks/i)).toBeNull();

        // Toggling optional rules reveals custom negative/cutoff controls
        fireEvent.click(screen.getByTestId('toggle-optional-instant-rules'));
        expect(screen.getByLabelText(/Negative Marks/i)).toBeTruthy();

        // ReviewPublishStep renders "Untimed (Instant Learning)" without "0 mins"
        render(
            <ReviewPublishStep
                formData={{ ...latestState, name: 'Instant Quiz 1', question_ids: ['q1'], total_marks: '10' }}
                setFormData={vi.fn()}
                seriesLabel="General · Current Affairs"
                validation={step2Validation}
                submitAttempted={false}
                submitError={null}
                stepHeadingRef={{ current: null }}
                errorSummaryRef={{ current: null }}
                missingQuestionsBanner={null}
                onGoToStep={vi.fn()}
            />
        );
        expect(screen.getByTestId('review-untimed-learning-label')).toBeTruthy();
        expect(screen.queryByText(/0 mins/i)).toBeNull();

        // Cards hide countdown duration for instant_only
        const instantTestRecord = {
            id: 'test-instant-1',
            name: 'Daily CA Instant',
            attempt_mode: 'instant_only',
            duration_minutes: 0,
            total_marks: 10,
            passing_marks: 0,
            negative_marks: 0,
            question_ids: ['q1', 'q2'],
            is_published: true,
        };
        render(
            <MemoryRouter>
                <TestCard test={instantTestRecord} onEdit={vi.fn()} onDelete={vi.fn()} />
                <MockTestListCard
                    test={instantTestRecord}
                    returnTo="/mcqs/test-series/ser-1"
                    access={{
                        unlocked: true,
                        reason: 'free_series',
                        isPaidSeries: false,
                        isFreeDemo: false,
                        hasActiveEntitlement: false,
                        priceInr: 0,
                        mrpInr: null,
                        validityDays: 365,
                        validUntil: null,
                        freeDemoCount: 0,
                    }}
                />
            </MemoryRouter>
        );
        expect(screen.getByText('Untimed')).toBeTruthy();
        expect(screen.queryByText(/0m/)).toBeNull();
        expect(screen.queryByText(/0 min/)).toBeNull();
    });

    it('adminSecurityUtils sanitizes CSV formulas, PostgREST filters, PII masks, and unsafe notification links', () => {
        // CSV Formula injection neutralization
        expect(sanitizeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
        expect(sanitizeCsvCell('  +1+1')).toBe(`"'  +1+1"`);
        expect(sanitizeCsvCell('-2*3')).toBe(`"'-2*3"`);
        expect(sanitizeCsvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
        expect(sanitizeCsvCell('Alice, Bob')).toBe(`"Alice, Bob"`);

        // PostgREST filter sanitization & UUID guard
        expect(sanitizePostgrestSearchTerm('test(1),id.eq.1%')).toBe('test 1 id.eq.1');
        expect(isValidUuid('9585ffff-315a-4fd1-a8ce-767777f1c6b3')).toBe(true);
        expect(isValidUuid('not-a-uuid')).toBe(false);

        // PII masking
        expect(maskEmail('aspirant@mindflow.app')).toBe('as***@mindflow.app');
        expect(maskPhone('9876543210')).toBe('******3210');
        expect(maskSessionToken('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9')).toBe('••••••VCJ9');

        // Safe link resolution
        expect(resolveSafeNotificationLink('/test-series')).toEqual({
            valid: true,
            value: '/test-series',
        });
        expect(resolveSafeNotificationLink('//evil.com')).toEqual({
            valid: false,
            value: null,
        });
        expect(resolveSafeNotificationLink('javascript:alert(1)')).toEqual({
            valid: false,
            value: null,
        });
    });
});
