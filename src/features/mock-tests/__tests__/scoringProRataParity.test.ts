import { describe, expect, it } from 'vitest';
import type { Question } from '@/types/models';
import {
    computePreparedMockScore,
    computePreparedMockSubjectBreakdown,
    isQuestionAnswerCorrect,
    resolveOfficialKeyStatus,
} from '../api/scoringAndAnalytics';

const makeQuestion = (overrides: Partial<Question> & { id: string }): Question => ({
    sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2025 },
    classification: { subject: 'History', topic: 'Modern History' },
    tags: [],
    properties: { difficulty: 'Medium', questionType: 'MCQ' },
    question: `Question ${overrides.id}`,
    options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
    correct: 'Beta',
    correct_ids: ['b'],
    official_key_status: 'STANDARD',
    explanation: {},
    ...overrides,
});

describe('Phase 2: Pro-Rata Scaling & Dual ID/Text Scoring Parity', () => {
    it('resolves official_key_status cleanly from explicit column or legacy text', () => {
        expect(resolveOfficialKeyStatus(makeQuestion({ id: 'q1', official_key_status: 'DELETED_BY_BOARD' }))).toBe('DELETED_BY_BOARD');
        expect(resolveOfficialKeyStatus(makeQuestion({ id: 'q2', official_key_status: undefined, correct: 'Deleted by UPPSC Official Key' }))).toBe('DELETED_BY_BOARD');
        expect(resolveOfficialKeyStatus(makeQuestion({ id: 'q3', official_key_status: undefined, correct: 'Multiple Accepted (BPSC Official Key): Alpha | Beta' }))).toBe('MULTIPLE_ACCEPTED');
        expect(resolveOfficialKeyStatus(makeQuestion({ id: 'q4', official_key_status: undefined, correct: 'Beta' }))).toBe('STANDARD');
    });

    it('matches literal single-char options before IDs (protects 50 live DB questions)', () => {
        const singleCharQ = makeQuestion({
            id: 'sc1',
            options: ['B', 'A', 'C', 'D'],
            correct: 'A',
            correct_ids: ['b'],
        });
        expect(isQuestionAnswerCorrect(singleCharQ, 'A')).toBe(true);
        expect(isQuestionAnswerCorrect(singleCharQ, 'B')).toBe(false);
        expect(isQuestionAnswerCorrect(singleCharQ, 'a')).toBe(true);
        expect(isQuestionAnswerCorrect(singleCharQ, 'b')).toBe(false);
    });

    it('handles MULTIPLE_ACCEPTED with IDs, text, and pipe-delimited legacy fallback', () => {
        const multiQ = makeQuestion({
            id: 'm1',
            options: ['Budihal', 'Sangana Kallu', 'Koldihwa', 'Brahmagiri'],
            correct: 'Multiple Accepted (UPPSC Official Key): Budihal | Sangana Kallu',
            correct_ids: ['a', 'b'],
            official_key_status: 'MULTIPLE_ACCEPTED',
        });
        expect(isQuestionAnswerCorrect(multiQ, 'a')).toBe(true);
        expect(isQuestionAnswerCorrect(multiQ, 'b')).toBe(true);
        expect(isQuestionAnswerCorrect(multiQ, 'Sangana Kallu')).toBe(true);
        expect(isQuestionAnswerCorrect(multiQ, 'c')).toBe(false);
        expect(isQuestionAnswerCorrect(multiQ, 'Koldihwa')).toBe(false);

        const legacyMultiQ = makeQuestion({
            id: 'm2',
            options: ['Budihal', 'Sangana Kallu', 'Koldihwa', 'Brahmagiri'],
            correct: 'Multiple Accepted (UPPSC Official Key): Budihal | Sangana Kallu',
            correct_ids: null,
            official_key_status: 'MULTIPLE_ACCEPTED',
        });
        expect(isQuestionAnswerCorrect(legacyMultiQ, 'Budihal')).toBe(true);
        expect(isQuestionAnswerCorrect(legacyMultiQ, 'Sangana Kallu')).toBe(true);
        expect(isQuestionAnswerCorrect(legacyMultiQ, 'Brahmagiri')).toBe(false);
    });

    it('scales UPSC Prelims (100 Q, 200 marks, 2 deleted -> N=98) accurately via Pro-Rata', () => {
        const qs: Question[] = Array.from({ length: 100 }, (_, idx) =>
            makeQuestion({
                id: `u-${idx}`,
                official_key_status: idx < 2 ? 'DELETED_BY_BOARD' : 'STANDARD',
                correct_ids: idx < 2 ? [] : ['b'],
            })
        );
        const answers: Record<string, string> = {
            'u-0': 'Beta', // deleted — must be excluded!
            'u-2': 'b',    // valid ID correct
            'u-3': 'Beta', // valid text correct
            'u-4': 'a',    // valid ID wrong
        };
        const res = computePreparedMockScore({
            questions: qs,
            answers,
            totalMarks: 200,
            negativeMarks: 2 / 3,
            passingMarks: 0,
        });
        expect(res.validQuestions).toBe(98);
        expect(res.deletedCount).toBe(2);
        expect(res.effectiveMarksPerQuestion).toBeCloseTo(200 / 98, 4);
        expect(res.effectiveNegativeMarks).toBeCloseTo((2 / 3) * (100 / 98), 4);
        expect(res.correctCount).toBe(2);
        expect(res.wrongCount).toBe(1);
        expect(res.unansweredCount).toBe(95);
        expect(res.score).toBe(Number((2 * (200 / 98) - (2 / 3) * (100 / 98)).toFixed(2)));
        expect(res.accuracy).toBe(66.67);
    });

    it('matches the live re-scored 71st BPSC Prelims attempt (150 Q, 150 marks, 5 deleted, 44 right, 16 wrong)', () => {
        const qs: Question[] = Array.from({ length: 150 }, (_, idx) =>
            makeQuestion({
                id: `b-${idx}`,
                official_key_status: idx < 5 ? 'DELETED_BY_BOARD' : 'STANDARD',
                correct_ids: idx < 5 ? [] : ['b'],
            })
        );
        const answers: Record<string, string> = {};
        answers['b-0'] = 'Alpha';
        answers['b-1'] = 'Beta';
        for (let i = 5; i < 49; i += 1) answers[`b-${i}`] = 'b';
        for (let i = 49; i < 65; i += 1) answers[`b-${i}`] = 'a';

        const res = computePreparedMockScore({
            questions: qs,
            answers,
            totalMarks: 150,
            negativeMarks: 0.33,
            passingMarks: 91,
        });
        expect(res.validQuestions).toBe(145);
        expect(res.deletedCount).toBe(5);
        expect(res.correctCount).toBe(44);
        expect(res.wrongCount).toBe(16);
        expect(res.score).toBe(40.06);
        expect(res.accuracy).toBe(73.33);
    });

    it('handles UPPSC (150 Q, 200 marks, 3 deleted), zero-negative, and N=0 all-deleted safely', () => {
        const uppscQs = Array.from({ length: 150 }, (_, i) =>
            makeQuestion({
                id: `up-${i}`,
                official_key_status: i < 3 ? 'DELETED_BY_BOARD' : 'STANDARD',
            })
        );
        const uppscRes = computePreparedMockScore({
            questions: uppscQs,
            answers: { 'up-3': 'b', 'up-4': 'a' },
            totalMarks: 200,
            negativeMarks: 4 / 9,
            passingMarks: 0,
        });
        expect(uppscRes.effectiveMarksPerQuestion).toBeCloseTo(200 / 147, 4);
        expect(uppscRes.effectiveNegativeMarks).toBeCloseTo((4 / 9) * (150 / 147), 4);

        const allDeletedQs = [
            makeQuestion({ id: 'd1', official_key_status: 'DELETED_BY_BOARD', correct_ids: [] }),
            makeQuestion({ id: 'd2', official_key_status: 'DELETED_BY_BOARD', correct_ids: [] }),
        ];
        const allDelRes = computePreparedMockScore({
            questions: allDeletedQs,
            answers: { d1: 'b' },
            totalMarks: 4,
            negativeMarks: 1,
            passingMarks: 0,
        });
        expect(allDelRes.validQuestions).toBe(0);
        expect(allDelRes.deletedCount).toBe(2);
        expect(allDelRes.score).toBe(0);
        expect(allDelRes.accuracy).toBe(0);
        expect(allDelRes.effectiveMarksPerQuestion).toBe(0);
        expect(allDelRes.effectiveNegativeMarks).toBe(0);
    });

    it('scales qualifying_plus_merit sections independently and excludes deleted Qs from subject breakdown', () => {
        const qs = [
            makeQuestion({ id: 'q1', subject: 'Hindi', classification: { subject: 'Hindi', topic: 'Grammar' }, official_key_status: 'DELETED_BY_BOARD', correct_ids: [] }),
            makeQuestion({ id: 'q2', subject: 'Hindi', classification: { subject: 'Hindi', topic: 'Grammar' }, correct_ids: ['b'] }),
            makeQuestion({ id: 'm1', subject: 'History', classification: { subject: 'History', topic: 'Ancient' }, official_key_status: 'DELETED_BY_BOARD', correct_ids: [] }),
            makeQuestion({ id: 'm2', subject: 'History', classification: { subject: 'History', topic: 'Ancient' }, correct_ids: ['a', 'b'], official_key_status: 'MULTIPLE_ACCEPTED' }),
        ];
        const res = computePreparedMockScore({
            questions: qs,
            answers: { q1: 'a', q2: 'b', m1: 'c', m2: 'a' },
            totalMarks: 4,
            negativeMarks: 0,
            passingMarks: 0,
            test: {
                scoring_mode: 'qualifying_plus_merit',
                merit_total_marks: 2,
                total_marks: 4,
                sections: [
                    { id: 'qual', title: 'Part I', shortTitle: 'Part I', role: 'qualifying', questionIds: ['q1', 'q2'], marksPerQuestion: 1, negativeMarks: 0, qualifyingMinMarks: 1 },
                    { id: 'merit', title: 'Part II', shortTitle: 'Part II', role: 'merit', questionIds: ['m1', 'm2'], marksPerQuestion: 1, negativeMarks: 0 },
                ],
            },
        });
        expect(res.isQualified).toBe(true);
        expect(res.score).toBe(2);
        expect(res.deletedCount).toBe(2);
        expect(res.validQuestions).toBe(2);
        expect(res.sectionResults?.[0].deletedCount).toBe(1);
        expect(res.sectionResults?.[0].effectiveMarksPerQuestion).toBe(2);
        expect(res.sectionResults?.[1].deletedCount).toBe(1);
        expect(res.sectionResults?.[1].score).toBe(2);

        const breakdown = computePreparedMockSubjectBreakdown(qs, { q1: 'a', q2: 'b', m1: 'c', m2: 'a' }, 1, 0);
        const hist = breakdown.find((b) => b.subject === 'History');
        expect(hist?.correctCount).toBe(1);
        expect(hist?.wrongCount).toBe(0);
        expect(hist?.unansweredCount).toBe(0);
    });
});
