/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  CANONICAL_SUBJECTS,
  CANONICAL_SUBJECT_PREFIXES,
  FALLBACK_TAXONOMY_TREE,
  getSubTopicsForTopic,
  getTopicsForSubject,
  isValidTaxonomyTuple,
  resolveCanonicalSubject,
} from '../services/questionTaxonomyService';
import { resolveCanonicalExamName } from '../services/examCatalogService';
import {
  EXPLANATION_CANONICAL_KEYS,
  parseExplanationPayload,
  splitBilingualMarkdown,
  validateExplanation5Keys,
} from '../utils/explanationParser';
import { QuizExplanation } from '../components/QuizExplanation';
import { MistakeQuestionCard } from '../../mistakes/components/MistakeQuestionCard';
import { evaluateQuestionImportRow } from '../../admin/components/UniversalContentImporter';
import { auditMcqQuality, summarizeDatasetOptionBalance } from '../utils/mcqQualityValidator';
import type { UserQuestionMasteryRecord } from '../../mistakes/types';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
  },
}));

vi.mock('../services/masteryService', () => ({
  masteryService: {
    updateStickyNote: vi.fn().mockResolvedValue(true),
    markAsMastered: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock('../components/AdminQuestionImage', () => ({
  AdminQuestionImage: () => null,
}));

vi.mock('../components/AiExplanationButton', () => ({
  AiExplanationButton: () => <button type="button">Mock AI Tutor</button>,
}));

const V3_SAMPLE_EXPLANATION = {
  summary:
    'Correct Answer: Raj Kumar Shukla\n\nसही उत्तर: राज कुमार शुक्ल\n\nHe urged Gandhi at the 1916 Lucknow session.\n\nउन्होंने 1916 के लखनऊ अधिवेशन में गांधीजी से आग्रह किया।',
  analysis_correct:
    '✅ **Why this is correct**\n\n- Invited Gandhi to inspect Tinkathia abuses in Champaran.\n\n✅ **यह सही क्यों है**\n\n- चंपारण में तिनकठिया प्रणाली के विरोध के लिए गांधीजी को आमंत्रित किया।',
  analysis_incorrect:
    '❌ **Why other options are incorrect**\n\n- **Rajendra Prasad:** Joined later in Patna.\n\n❌ **अन्य विकल्प गलत क्यों हैं**\n\n- **राजेंद्र प्रसाद:** बाद में पटना में शामिल हुए।',
  conclusion:
    '📝 **Concluding Note**\n\nRemember **1916 Lucknow -> Raj Kumar Shukla -> 1917 Champaran**.\n\n📝 **निष्कर्ष**\n\nयाद रखें: **1916 लखनऊ -> राज कुमार शुक्ल -> 1917 चंपारण**।',
  fact:
    '💡 **Interesting Fact / रोचक तथ्य**\n\n🤯 **Surprising Fact & 📜 Anecdote:** Tinkathia meant $3/20$ of a bigha.\n\nतिनकठिया का अर्थ प्रति बीघा $3/20$ भाग था।\n\n---\n\n🎯 **Repeated PYQ Insight:** Repeated across 67th and 69th BPSC Prelims.\n\n67वीं और 69वीं BPSC प्रारंभिक परीक्षा में बार-बार पूछा गया।',
};

describe('Question Taxonomy SSOT (15 Subjects & 378 Tuples)', () => {
  it('exposes all 15 canonical subjects and exact DB v1 prefixes without legacy catch-alls', () => {
    expect(CANONICAL_SUBJECTS).toHaveLength(15);
    expect(CANONICAL_SUBJECTS).toContain('Mathematics');
    expect(CANONICAL_SUBJECTS).toContain('Reasoning');
    expect(CANONICAL_SUBJECTS).toContain('English');
    expect(CANONICAL_SUBJECTS).toContain('Hindi');
    expect(CANONICAL_SUBJECTS).not.toContain('General');
    expect(CANONICAL_SUBJECTS).not.toContain('General Science');
    expect(CANONICAL_SUBJECTS).not.toContain('Bihar Special');

    expect(CANONICAL_SUBJECT_PREFIXES.Chemistry).toBe('CHE');
    expect(CANONICAL_SUBJECT_PREFIXES.Computer).toBe('COM');
    expect(CANONICAL_SUBJECT_PREFIXES['Current Affairs']).toBe('CUR');
    expect(CANONICAL_SUBJECT_PREFIXES['Static GK']).toBe('SGK');
    expect(CANONICAL_SUBJECT_PREFIXES.Mathematics).toBe('MAT');
    expect(CANONICAL_SUBJECT_PREFIXES.Reasoning).toBe('LR');
    expect(CANONICAL_SUBJECT_PREFIXES.English).toBe('ENG');
    expect(CANONICAL_SUBJECT_PREFIXES.Hindi).toBe('HIN');
  });

  it('contains all 378 fallback tuples including Bihar-Special, English, and Hindi topics', () => {
    expect(FALLBACK_TAXONOMY_TREE).toHaveLength(378);
    expect(getTopicsForSubject('History')).toContain('Bihar History');
    expect(getTopicsForSubject('Geography')).toContain('Bihar Geography');
    expect(getTopicsForSubject('Polity')).toContain('Bihar Polity & Governance');
    expect(getTopicsForSubject('Economics')).toContain('Bihar Economy');
    expect(getTopicsForSubject('Static GK')).toContain('Bihar Static GK');
    expect(getTopicsForSubject('Ecology & Environment')).toContain('Bihar Ecology & Conservation');
    expect(getTopicsForSubject('Current Affairs')).toContain('Bihar Current Affairs');

    expect(
      getSubTopicsForTopic('History', 'Bihar History')
    ).toContain('Modern History of Bihar & Freedom Movement');
    expect(
      isValidTaxonomyTuple('Mathematics', 'Arithmetic', 'Simple & Compound Interest')
    ).toBe(true);
    expect(isValidTaxonomyTuple('English', 'English Literature', 'Authors, Poets & Texts')).toBe(true);
    expect(isValidTaxonomyTuple('Hindi', 'शब्द-रचना, संधि एवं समास', 'संधि एवं संधि-विच्छेद')).toBe(true);
    expect(isValidTaxonomyTuple('History', 'Physics', 'Mechanics')).toBe(false);
  });

  it('resolves legacy subject aliases and exam catalog aliases', () => {
    expect(resolveCanonicalSubject('General Science')).toBe('Biology');
    expect(resolveCanonicalSubject('Math')).toBe('Mathematics');
    expect(resolveCanonicalSubject('Logical Reasoning')).toBe('Reasoning');
    expect(resolveCanonicalSubject('General English')).toBe('English');
    expect(resolveCanonicalSubject('Hindi Language')).toBe('Hindi');
    expect(resolveCanonicalSubject('Unlisted Domain')).toBe('');

    expect(resolveCanonicalExamName('BPSC CSE PRE')).toBe('BPSC CCE PRE');
    expect(resolveCanonicalExamName('BPSC TRE1')).toBe('BPSC TRE 1.0');
    expect(resolveCanonicalExamName('SSC CGL TIER 1')).toBe('SSC CGL PRE');
    expect(resolveCanonicalExamName('UPPSC PRELIMS')).toBe('UP PSC PRELIMS');
  });
});

describe('Explanation v3.0 Parser, Language Filter & Unified Renderers', () => {
  beforeEach(() => {
    cleanup();
  });

  it('validates canonical 5 keys, migrates legacy key_takeaway on read, and rejects key_takeaway in v3 checks', () => {
    expect(EXPLANATION_CANONICAL_KEYS).toEqual([
      'summary',
      'analysis_correct',
      'analysis_incorrect',
      'conclusion',
      'fact',
    ]);

    const migratedRead = parseExplanationPayload(
      JSON.stringify({
        summary: 'S',
        analysis_correct: 'AC',
        analysis_incorrect: 'AI',
        key_takeaway: 'Legacy Takeaway',
        fact: 'F',
      })
    );
    expect(migratedRead.conclusion).toBe('Legacy Takeaway');

    const v3Bad = validateExplanation5Keys({
      ...V3_SAMPLE_EXPLANATION,
      key_takeaway: 'Old field',
    });
    expect(v3Bad.valid).toBe(false);
    expect(v3Bad.legacyKeys).toContain('key_takeaway');

    const v3Good = validateExplanation5Keys(V3_SAMPLE_EXPLANATION);
    expect(v3Good.valid).toBe(true);
    expect(v3Good.missingKeys).toHaveLength(0);
  });

  it('splits bilingual Markdown cleanly by languageMode while keeping GFM table structure', () => {
    const tableBlock =
      '| List-I | List-II |\n| :--- | :--- |\n| A. Act | 1. 1918 |\n\nयह सारणी सही मिलान दर्शाती है।';
    const enOnly = splitBilingualMarkdown(tableBlock, 'english');
    expect(enOnly).toContain('| List-I | List-II |');
    expect(enOnly).not.toContain('यह सारणी');

    const hiOnly = splitBilingualMarkdown(V3_SAMPLE_EXPLANATION.summary, 'hindi');
    expect(hiOnly).toContain('सही उत्तर: राज कुमार शुक्ल');
    expect(hiOnly).not.toContain('Correct Answer: Raj Kumar Shukla');
  });

  it('strips Hindi-dominant lines containing emojis, LaTeX, currency, and acronyms cleanly in English-only mode (MAT180 regression)', () => {
    const mat180Fact = [
      '💡 **Interesting Fact / रोचक तथ्य**',
      '',
      '- 🤯 **Surprising Fact & 📜 Anecdote:** Equalizing the *number of items* using LCM instead of pricing 1 item avoids repeating decimals altogether—crucial when denominators are $3, 6, 7,$ or $11$!',
      "- 🏛 **Lesser-known Info:** This exact 'buy $a$ for ₹$b$, sell $c$ for ₹$d$' problem has a universal closed formula: $\\text{Profit/Loss}\\% = \\frac{ad - bc}{bc} \\times 100$.",
      '- 🔍 **Misconception Clarified:** Profit percentage is always calculated on **Cost Price (₹ 5)** unless explicitly stated otherwise.',
      '- 🎯 **Repeated PYQ Insight:** Lemon/orange/toffee rate-conversion profit-loss items are among the top 5 most repeated questions in CTET, BPSC TRE, and SSC GD/CHSL.',
      '- 🌍 **Interesting Connection:** Retail business distinguishes *markup* (profit/CP $= 20\\%$) from *gross margin* (profit/SP $= 16.67\\%$).',
      '',
      '---',
      '',
      '- 🤯 **रोचक तथ्य एवं प्रसंग:** एक वस्तु का मूल्य निकालने के बजाय LCM से *वस्तुओं की संख्या* बराबर करने से आवर्ती दशमलव की परेशानी समाप्त हो जाती है—विशेषकर जब हर $3, 6, 7$ या $11$ हो।',
      "- 🏛 **कम ज्ञात जानकारी:** '$a$ वस्तुएँ ₹$b$ में खरीदकर $c$ वस्तुएँ ₹$d$ में बेचना' का सार्वत्रिक सूत्र $\\frac{ad - bc}{bc} \\times 100$ है (धनात्मक $=$ लाभ, ऋणात्मक $=$ हानि)।",
      '- 🔍 **भ्रांति का निवारण:** लाभ प्रतिशत हमेशा **क्रय मूल्य (₹ 5)** पर निकाला जाता है; विक्रय मूल्य (₹ 6) पर गणना करने से लाभ नहीं बल्कि *मार्जिन* ($16.67\\%$) मिलता है।',
      '- 🎯 **प्रमुख परीक्षा बिंदु:** नींबू/संतरे/टॉफी की दर वाले लाभ-हानि प्रश्न BPSC TRE, CTET और SSC परीक्षाओं के सर्वाधिक दोहराए जाने वाले प्रश्नों में से हैं।',
      '- 🌍 **महत्वपूर्ण जुड़ाव:** लेखाशास्त्र और व्यवसाय में *मार्कअप* (लाभ/CP $= 20\\%$) तथा *सकल मार्जिन* (लाभ/SP $= 16.67\\%$) को अलग-अलग मापदंडों के रूप में उपयोग किया जाता है।',
    ].join('\n');

    const enFact = splitBilingualMarkdown(mat180Fact, 'english');
    expect(enFact).not.toMatch(/[\u0900-\u097F]/);
    expect(enFact).not.toContain('---');
    expect(enFact).not.toContain('BPSC TRE, CTET');
    expect(enFact).not.toContain('** **');
    expect(enFact).not.toContain('LCM **');
    expect(enFact).toContain('**Interesting Fact**');
    expect(enFact).toContain('Equalizing the *number of items* using LCM');
    expect(enFact).toContain('Repeated PYQ Insight:');
    expect(enFact).toContain('Interesting Connection:');

    // Genuine English lines with parenthetical Hindi glosses or slash headings remain intact
    const mixedGloss =
      '- **Option D (उपर्युक्त में से एक से अधिक):** Incorrect, as the profit is 20%.\n- **Meaning / अर्थ:** The literal sense.';
    const enMixed = splitBilingualMarkdown(mixedGloss, 'english');
    expect(enMixed).not.toMatch(/[\u0900-\u097F]/);
    expect(enMixed).toContain('**Option D:** Incorrect, as the profit is 20%.');
    expect(enMixed).toContain('**Meaning:** The literal sense.');

    // Summary, analysis_correct, analysis_incorrect, conclusion Hindi lines with formulas/acronyms are fully dropped
    const mat180Summary =
      'Correct Answer: C) 20% — Profit is $\\frac{1}{5} \\times 100 = 20\\%$.\n\nसही उत्तर: C) 20% — ल० स० प० विधि से 10 नींबुओं का क्रय मूल्य ₹ 5 और विक्रय मूल्य ₹ 6 आता है।';
    expect(splitBilingualMarkdown(mat180Summary, 'english')).toBe(
      'Correct Answer: C) 20% — Profit is $\\frac{1}{5} \\times 100 = 20\\%$.'
    );

    const mat180Incorrect =
      '- **Option A (15%):** Incorrect; SP would be ₹ 5.75.\n\n- **विकल्प A (15%):** गलत; ₹ 5 पर $15\\%$ लाभ से विक्रय मूल्य ₹ 5.75 होगा, ₹ 6 नहीं।';
    expect(splitBilingualMarkdown(mat180Incorrect, 'english')).toBe(
      '- **Option A (15%):** Incorrect; SP would be ₹ 5.75.'
    );

    // Hindi mode preserves Hindi content cleanly
    const hiFact = splitBilingualMarkdown(mat180Fact, 'hindi');
    expect(hiFact).toContain('रोचक तथ्य एवं प्रसंग');
    expect(hiFact).toContain('महत्वपूर्ण जुड़ाव');
    expect(hiFact).not.toContain('Equalizing the *number of items*');
  });

  it('renders all 5 canonical sections in QuizExplanation across bilingual, english, and hindi modes', () => {
    const { rerender } = render(
      <QuizExplanation explanation={V3_SAMPLE_EXPLANATION} languageMode="bilingual" />
    );

    expect(screen.getByText(/Correct Answer: Raj Kumar Shukla/i)).toBeTruthy();
    expect(screen.getByText(/सही उत्तर: राज कुमार शुक्ल/i)).toBeTruthy();
    expect(screen.getByText(/Key Takeaway/i)).toBeTruthy();
    expect(screen.getByText(/Did you know\?/i)).toBeTruthy();
    expect(screen.getByText(/Repeated across 67th and 69th BPSC Prelims/i)).toBeTruthy();

    rerender(<QuizExplanation explanation={V3_SAMPLE_EXPLANATION} languageMode="english" />);
    expect(screen.queryByText(/सही उत्तर: राज कुमार शुक्ल/i)).toBeNull();
    expect(screen.getByText(/Invited Gandhi to inspect Tinkathia/i)).toBeTruthy();

    rerender(<QuizExplanation explanation={V3_SAMPLE_EXPLANATION} languageMode="hindi" />);
    expect(screen.getByText(/चंपारण में तिनकठिया प्रणाली के विरोध के लिए/i)).toBeTruthy();
  });

  it('renders unified 5-key QuizExplanation inside MistakeQuestionCard instead of plain text truncation', () => {
    const mistakeRecord: UserQuestionMasteryRecord = {
      id: 'm1',
      user_id: 'u1',
      question_id: 'q-champaran',
      subject: 'History',
      topic: 'Bihar History',
      sub_topic: 'Modern History of Bihar & Freedom Movement',
      difficulty: 'Medium',
      times_attempted: 3,
      times_correct: 1,
      times_incorrect: 2,
      times_skipped: 0,
      consecutive_correct: 0,
      consecutive_incorrect: 2,
      last_status: 'incorrect',
      vulnerability_index: 65,
      mastery_tier: 'REPEATED_ERROR',
      first_attempted_at: '2026-11-26T09:00:00Z',
      last_attempted_at: '2026-11-26T10:00:00Z',
      next_review_due_at: '2026-11-27T10:00:00Z',
      question: {
        id: 'q-champaran',
        v1_id: 'HIS9999',
        subject: 'History',
        topic: 'Bihar History',
        subTopic: 'Modern History of Bihar & Freedom Movement',
        examName: 'BPSC CCE PRE',
        examYear: 2023,
        sourceInfo: {
          examName: 'BPSC CCE PRE',
          examYear: 2023,
        },
        classification: {
          subject: 'History',
          topic: 'Bihar History',
          subTopic: 'Modern History of Bihar & Freedom Movement',
        },
        properties: {
          difficulty: 'Medium',
          questionType: 'MCQ',
        },
        question: 'Who invited Mahatma Gandhi to Champaran in 1917?',
        question_hi: '1917 में महात्मा गांधी को चंपारण आने का निमंत्रण किसने दिया था?',
        options: ['Rajendra Prasad', 'Raj Kumar Shukla', 'Brajkishore Prasad', 'Mazharul Haque'],
        options_hi: ['राजेंद्र प्रसाद', 'राज कुमार शुक्ल', 'ब्रजकिशोर प्रसाद', 'मजहरुल हक'],
        correct: 'Raj Kumar Shukla',
        tags: ['Champaran'],
        explanation: V3_SAMPLE_EXPLANATION,
      },
    };

    render(<MistakeQuestionCard record={mistakeRecord} displayIndex={1} />);
    fireEvent.click(screen.getByRole('button', { name: /Official Explanation & Key Concepts/i }));

    expect(screen.getByText(/Invited Gandhi to inspect Tinkathia/i)).toBeTruthy();
    expect(screen.getByText(/1916 Lucknow -> Raj Kumar Shukla/i)).toBeTruthy();
    expect(screen.getByText(/Repeated across 67th and 69th BPSC Prelims/i)).toBeTruthy();
  });
});

describe('UniversalContentImporter Smart Dual-Path Taxonomy & Validation', () => {
  it('classifies complete pre-enriched Track B payloads as ENRICHED with canonical exam alias mapping', () => {
    const res = evaluateQuestionImportRow(
      {
        sourceInfo: { examName: 'BPSC CSE PRE', examYear: 2023 },
        classification: {
          subject: 'History',
          topic: 'Bihar History',
          subTopic: 'Modern History of Bihar & Freedom Movement',
        },
        question: 'Who invited Gandhi to Champaran?',
        question_hi: 'गांधीजी को चंपारण किसने आमंत्रित किया?',
        options: ['Rajendra Prasad', 'Raj Kumar Shukla', 'A', 'B'],
        options_hi: ['राजेंद्र प्रसाद', 'राज कुमार शुक्ल', 'अ', 'ब'],
        correct: 'Raj Kumar Shukla',
        explanation: V3_SAMPLE_EXPLANATION,
      },
      'PYQ'
    );

    expect(res.errors).toEqual([]);
    expect(res.track).toBe('TRACK_B_ENRICHED');
    expect(res.payload?.status).toBe('ENRICHED');
    expect(res.payload?.examName).toBe('BPSC CCE PRE');
    expect(res.payload?.enrichment_progress).toEqual({
      classification: true,
      translation: true,
      explanation: true,
    });
  });

  it('stages valid raw/partial rows safely into Track A PENDING_REVIEW', () => {
    const res = evaluateQuestionImportRow(
      {
        examName: 'SSC CGL TIER 1',
        examYear: 2025,
        subject: 'Polity',
        topic: 'Constitutional Framework',
        subTopic: 'Preamble',
        question: 'How many times has the Preamble been amended?',
        options: ['Once', 'Twice', 'Thrice', 'Never'],
        correct: 'Once',
      },
      'PYQ'
    );

    expect(res.errors).toEqual([]);
    expect(res.track).toBe('TRACK_A_PENDING');
    expect(res.payload?.status).toBe('PENDING_REVIEW');
    expect(res.payload?.examName).toBe('SSC CGL PRE');
    expect(res.payload?.enrichment_progress).toEqual({
      classification: true,
      translation: false,
      explanation: false,
    });
  });

  it('rejects non-canonical taxonomy tuples, legacy key_takeaway, and flattened GFM table translations', () => {
    const res = evaluateQuestionImportRow(
      {
        examName: 'SSC CGL PRE',
        examYear: 2025,
        subject: 'History',
        topic: 'Nonexistent Topic',
        subTopic: 'Fake SubTopic',
        question: 'Match:\n\n| List I | List II |\n| :--- | :--- |\n| A | 1 |',
        question_hi: 'बिना टेबल के अनुवाद',
        options: ['A-1', 'A-2'],
        options_hi: ['A-1', 'A-2'],
        correct: 'A-1',
        explanation: {
          ...V3_SAMPLE_EXPLANATION,
          key_takeaway: 'Forbidden key',
        },
      },
      'PYQ'
    );

    expect(res.errors.length).toBeGreaterThanOrEqual(3);
    expect(res.errors.some((e) => e.includes('Invalid taxonomy tuple'))).toBe(true);
    expect(res.errors.some((e) => e.includes('GFM matching table pipes'))).toBe(true);
    expect(res.errors.some((e) => e.includes('key_takeaway'))).toBe(true);
  });
});

describe('Psychometric Option Quality & Anti-Flaw Validator (Haladyna + NBME)', () => {
  it('flags longest-correct option bias, clang echo, grammatical cue, asymmetric absolutes, and unbolded negatives as advisory warnings', () => {
    const audit = auditMcqQuality({
      question: 'Which constitutional provision is not applicable during a parliamentary transition and requires an _____',
      question_hi: 'कौन सा प्रावधान लागू नहीं होता है?',
      options: [
        'Executive ordinance power enacted specifically to safeguard parliamentary accountability during transitions',
        'Judicial review',
        'Strictly always frozen',
        'Never valid decree',
      ],
      correct:
        'Executive ordinance power enacted specifically to safeguard parliamentary accountability during transitions',
      subject: 'Polity',
    });

    expect(audit.errors).toEqual([]);
    expect(audit.metrics.strictlyLongestCorrect).toBe(true);
    expect(audit.warnings.some((w) => w.includes('Longest-option bias'))).toBe(true);
    expect(audit.warnings.some((w) => w.includes('Asymmetric absolute-term cue'))).toBe(true);
    expect(audit.warnings.some((w) => w.includes('Grammatical "an" cue'))).toBe(true);
    expect(audit.warnings.some((w) => w.includes('Clang association risk'))).toBe(true);
    expect(audit.warnings.some((w) => w.includes('Negative stem cue'))).toBe(true);
  });

  it('rejects duplicate options as hard errors and flags unordered/overlapping numeric ranges', () => {
    const dupRes = evaluateQuestionImportRow(
      {
        examName: 'UPPSC PRELIMS',
        examYear: 2026,
        subject: 'Geography',
        topic: 'Indian Geography',
        subTopic: 'River Systems of India',
        question: 'Which river joins the Ganga from the south?',
        options: ['Son River', 'Son River', 'Kosi River', 'Gandak River'],
        correct: 'Son River',
      },
      'PYQ'
    );
    expect(dupRes.payload?.examName).toBe('UP PSC PRELIMS');
    expect(dupRes.errors.some((e) => e.includes('unique'))).toBe(true);

    const rangeAudit = auditMcqQuality({
      question: 'What percentage range of GDP was targeted?',
      options: ['10-20%', '15-30%', '30-40%', '40-50%'],
      correct: '10-20%',
      subject: 'Economics',
    });
    expect(rangeAudit.warnings.some((w) => w.includes('Overlapping numeric ranges'))).toBe(true);

    const unorderedNum = auditMcqQuality({
      question: 'In which year did the event occur?',
      options: ['1947', '1919', '1935', '1950'],
      correct: '1935',
      subject: 'History',
    });
    expect(unorderedNum.warnings.some((w) => w.includes('not sorted ascending or descending'))).toBe(true);
  });

  it('summarizes batch-level longest-correct skew and passes clean balanced items without warnings', () => {
    const cleanAudit = auditMcqQuality({
      question: 'Which Amendment inserted Fundamental Duties into the Constitution?',
      question_hi: 'किस संशोधन ने संविधान में मौलिक कर्तव्यों को शामिल किया?',
      options: ['24th Amendment', '42nd Amendment', '44th Amendment', '52nd Amendment'],
      correct: '42nd Amendment',
      subject: 'Polity',
    });
    expect(cleanAudit.errors).toEqual([]);
    expect(cleanAudit.warnings).toEqual([]);

    const skewedAudits = Array.from({ length: 10 }, () =>
      auditMcqQuality({
        question: 'Which policy explains the outcome best?',
        options: [
          'Coordinated fiscal consolidation alongside targeted public infrastructure investment',
          'Short freeze',
          'Plain tax hike',
          'Import ban',
        ],
        correct:
          'Coordinated fiscal consolidation alongside targeted public infrastructure investment',
        subject: 'Economics',
      })
    );
    const summary = summarizeDatasetOptionBalance(skewedAudits);
    expect(summary.strictlyLongestCorrectCount).toBe(10);
    expect(summary.batchWarnings.some((w) => w.includes('Batch option-length skew'))).toBe(true);
    expect(summary.batchWarnings.some((w) => w.includes('Batch slot skew'))).toBe(true);
  });
});
