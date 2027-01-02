import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Question } from '@/types/models';
import { queryClient } from '@/lib/queryClient';
import { invalidateQuestionBankCaches } from '@/features/admin/questions/services/questionBankCache';
import { QuestionResultCard } from '@/features/admin/question-builder/components/QuestionResultCard';

// Capture jsPDF text writes so we can assert Answer Key formatting without rendering binary PDFs
const pdfTextCalls: string[] = [];
vi.mock('jspdf', () => ({
  jsPDF: class MockJsPDF {
    internal = {
      pageSize: { getWidth: () => 595, getHeight: () => 842 },
      getNumberOfPages: () => 2,
    };
    setFont() {}
    setFontSize() {}
    setTextColor() {}
    setDrawColor() {}
    line() {}
    addPage() {}
    setPage() {}
    splitTextToSize(text: string) {
      return [String(text)];
    }
    getTextDimensions() {
      return { w: 100, h: 12 };
    }
    getTextWidth() {
      return 50;
    }
    textWithLink() {}
    text(content: string | string[]) {
      if (Array.isArray(content)) {
        pdfTextCalls.push(...content.map(String));
      } else {
        pdfTextCalls.push(String(content));
      }
    }
    async save() {}
  },
}));

describe('Phase A — v4 cache invalidation, QuestionBuilder, and PDF fixes', () => {
  beforeEach(() => {
    pdfTextCalls.length = 0;
    vi.restoreAllMocks();
  });

  it('invalidateQuestionBankCaches invalidates bookmarks and dashboard-bookmark-count queries', async () => {
    const spy = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined);
    await invalidateQuestionBankCaches({ questionIds: ['q-1'], action: 'save' });
    const keys = spy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(keys).toContain(JSON.stringify(['bookmarks']));
    expect(keys).toContain(JSON.stringify(['dashboard-bookmark-count']));
  });

  it('QuestionResultCard treats schema_version=4 and explanation_v4 as having an explanation (no false warning)', () => {
    const { rerender } = render(
      <QuestionResultCard
        question={{
          id: 'q-v4',
          v1_id: 'HIS1',
          question: 'When was Plassey fought?',
          subject: 'History',
          difficulty: 'Easy',
          examName: 'BPSC',
          examYear: 2024,
          questionType: 'MCQ',
          tags: [],
          options: ['1757', '1764', '1857', '1947'],
          correct: '1757',
          schema_version: 4,
          explanation: {},
          explanation_v4: {
            hook: { en: 'Plassey **1757** began Company rule.', hi: 'प्लासी **1757**।' },
            blocks: [{ type: 'concept', text: { en: 'Core concept', hi: 'मुख्य अवधारणा' } }],
          },
        }}
        isSelected={false}
        density="detailed"
        onToggleSelect={() => {}}
        onPreview={() => {}}
      />
    );

    expect(screen.queryByText(/No explanation/i)).toBeNull();
    expect(screen.getByText(/Plassey.*1757.*began Company rule/i)).toBeTruthy();

    rerender(
      <QuestionResultCard
        question={{
          id: 'q-empty',
          v1_id: 'HIS2',
          question: 'Missing expl question',
          subject: 'History',
          difficulty: 'Easy',
          examName: 'BPSC',
          examYear: 2024,
          questionType: 'MCQ',
          tags: [],
          options: ['A', 'B', 'C', 'D'],
          correct: 'A',
          explanation: {},
        }}
        isSelected={false}
        density="detailed"
        onToggleSelect={() => {}}
        onPreview={() => {}}
      />
    );

    expect(screen.getByText(/No explanation/i)).toBeTruthy();
  });

  it('pdfGenerator resolves DELETED_BY_BOARD and MULTIPLE_ACCEPTED keys using v4 adapter', async () => {
    const { generatePDF } = await import(
      '@/features/tools/quiz-pdf-ppt-generator/utils/pdfGenerator'
    );

    const qs: Question[] = [
      {
        id: 'del-1',
        question: 'Deleted question?',
        options: ['A1', 'B1', 'C1', 'D1'],
        correct: 'Deleted by Board',
        correct_ids: [],
        official_key_status: 'DELETED_BY_BOARD',
        explanation: {},
      } as unknown as Question,
      {
        id: 'multi-1',
        question: 'Multi accepted question?',
        options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
        correct: 'Multiple Accepted: Alpha | Gamma',
        correct_ids: ['a', 'c'],
        official_key_status: 'MULTIPLE_ACCEPTED',
        explanation: {},
      } as unknown as Question,
    ];

    await generatePDF(
      qs,
      { subject: ['History'], examName: ['BPSC'] } as any,
      () => {}
    );

    expect(pdfTextCalls.some((t) => t.includes('1. [Deleted by Board]'))).toBe(true);
    expect(pdfTextCalls.some((t) => t.includes('2. A / C) Alpha / Gamma'))).toBe(true);
  });
});
