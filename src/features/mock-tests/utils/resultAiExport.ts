import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { copyTextToClipboard } from '@/utils/clipboard';
import type { Question } from '@/types/models';
import {
    parseExplanationPayload,
    splitBilingualMarkdown,
} from '@/features/quiz/utils/explanationParser';
import {
    flattenExplanationV4ToText,
    hasV4Explanation,
    resolveQuestionOptionKeyV4,
} from '@/features/quiz/utils/quizV4Adapter';
import { parsePassageQuestion } from '@/features/quiz/utils/passageParser';
import {
    computePreparedMockScore,
    computePreparedMockSubjectBreakdown,
    type PreparedMockSubjectBreakdown,
} from '../api/mockTestsApi';
import {
    stripLanguageTrackStemPrefix,
    type ResolvedExamSection,
} from './testBlueprint';

export type AiExportScope = 'all' | 'mistakes_and_skipped';

export interface AiExportBuildParams {
    title: string;
    subtitle?: string;
    attemptMode?: 'mock' | 'instant' | null;
    completedAtIso?: string | null;
    questions: Question[];
    userAnswers: Record<string, string>;
    timeSpentSecondsByQId: Record<string, number>;
    totalTimeSeconds?: number | null;
    totalMarks: number;
    negativeMarks?: number;
    passingMarks?: number;
    serverScore?: number | null;
    serverAccuracy?: number | null;
    serverIsQualified?: boolean | null;
    sections?: ResolvedExamSection[];
    selectedLanguageTrack?: string | null;
    test?: any;
    scope: AiExportScope;
    includeExplanations?: boolean;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

const yieldToMain = (): Promise<void> => {
    const schedulerObj = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (schedulerObj && typeof schedulerObj.yield === 'function') {
        return schedulerObj.yield();
    }
    return new Promise((resolve) => setTimeout(resolve, 0));
};

function cleanPlainText(raw?: string | null): string {
    if (!raw) return '';
    return String(raw)
        .replace(/\r\n/g, '\n')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function formatDurationLabel(seconds: number | null | undefined): string {
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return 'N/A';
    const whole = Math.round(seconds);
    const hrs = Math.floor(whole / 3600);
    const mins = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
    if (mins > 0) return `${mins}m ${secs}s`;
    return `${secs}s`;
}

function formatIsoDateLabel(iso?: string | null): string {
    if (!iso) return 'Recent';
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return 'Recent';
    try {
        return new Intl.DateTimeFormat('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
        }).format(new Date(ms));
    } catch {
        return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
    }
}

function resolveOptionLabel(
    options: string[],
    targetValue?: string | null
): string {
    const trimmed = String(targetValue ?? '').trim();
    if (!trimmed) return 'Unattempted';
    const idx = options.findIndex(
        (opt) => String(opt ?? '').trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (idx >= 0) {
        const letter = OPTION_LETTERS[idx] ?? String(idx + 1);
        return `${letter}) ${cleanPlainText(options[idx])}`;
    }
    return cleanPlainText(trimmed);
}

function extractCleanEnglishExplanation(q: Question): string {
    if (hasV4Explanation(q)) {
        return cleanPlainText(
            flattenExplanationV4ToText(q.explanation_v4, 'en', q.render_meta?.lang_mode ?? 'BI')
        );
    }
    const parsed = parseExplanationPayload(q.explanation);
    const parts: string[] = [];
    const pushPart = (label: string, value?: string) => {
        if (!value) return;
        const english = cleanPlainText(splitBilingualMarkdown(value, 'english'));
        if (english) parts.push(`${label}: ${english}`);
    };
    pushPart('Summary', parsed.summary);
    pushPart('Why Correct', parsed.analysis_correct);
    pushPart('Why Others Incorrect', parsed.analysis_incorrect);
    pushPart('Key Takeaway', parsed.conclusion);
    return parts.join('\n');
}

export function getAiExportScopeCounts(
    questions: Question[],
    userAnswers: Record<string, string>
): { all: number; mistakesAndSkipped: number; correct: number; incorrect: number; skipped: number } {
    let correct = 0;
    let incorrect = 0;
    let skipped = 0;
    for (const q of questions) {
        const key = resolveQuestionOptionKeyV4(q);
        if (key.isDeleted) continue;
        const ans = userAnswers[q.id];
        if (!ans || String(ans).trim() === '') {
            skipped += 1;
        } else if (key.isAnswerCorrect(ans)) {
            correct += 1;
        } else {
            incorrect += 1;
        }
    }
    return {
        all: questions.length,
        mistakesAndSkipped: incorrect + skipped,
        correct,
        incorrect,
        skipped,
    };
}

function buildExportHeaderAndSummaryLines(params: AiExportBuildParams): {
    lines: string[];
    includedEntries: Array<{ question: Question; globalNumber: number; status: 'CORRECT' | 'INCORRECT' | 'SKIPPED' }>;
} {
    const {
        title,
        subtitle,
        attemptMode,
        completedAtIso,
        questions,
        userAnswers,
        timeSpentSecondsByQId,
        totalTimeSeconds,
        totalMarks,
        negativeMarks = 0,
        passingMarks = 0,
        serverScore = null,
        serverAccuracy = null,
        serverIsQualified = null,
        sections,
        selectedLanguageTrack,
        test,
        scope,
    } = params;

    const scoreSummary = computePreparedMockScore({
        questions,
        answers: userAnswers,
        totalMarks,
        negativeMarks,
        passingMarks,
        test,
        selectedLanguageTrack,
    });

    const subjectBreakdown: PreparedMockSubjectBreakdown[] = computePreparedMockSubjectBreakdown(
        questions,
        userAnswers,
        scoreSummary.marksPerQuestion,
        scoreSummary.negativeMarks,
        timeSpentSecondsByQId,
        sections
    );

    const displayScore =
        serverScore !== null && serverScore !== undefined && Number.isFinite(Number(serverScore))
            ? Number(serverScore)
            : scoreSummary.score;
    const displayAccuracy =
        serverAccuracy !== null &&
        serverAccuracy !== undefined &&
        Number.isFinite(Number(serverAccuracy))
            ? Number(serverAccuracy)
            : scoreSummary.accuracy;

    const computedTotalTime =
        totalTimeSeconds != null && Number.isFinite(totalTimeSeconds) && totalTimeSeconds >= 0
            ? totalTimeSeconds
            : Object.values(timeSpentSecondsByQId).reduce(
                  (sum, sec) => sum + (Number.isFinite(Number(sec)) && Number(sec) > 0 ? Number(sec) : 0),
                  0
              );

    const modeLabel =
        attemptMode === 'instant'
            ? 'Learning Mode'
            : attemptMode === 'mock'
              ? 'Timed Mock Exam'
              : subtitle || 'Practice Test';

    const includedEntries: Array<{
        question: Question;
        globalNumber: number;
        status: 'CORRECT' | 'INCORRECT' | 'SKIPPED';
    }> = [];

    questions.forEach((q, idx) => {
        const key = resolveQuestionOptionKeyV4(q);
        if (key.isDeleted) {
            if (scope === 'all') {
                includedEntries.push({ question: q, globalNumber: idx + 1, status: 'SKIPPED' });
            }
            return;
        }
        const ans = userAnswers[q.id];
        const hasAns = Boolean(ans && String(ans).trim() !== '');
        const isCorrect = hasAns && key.isAnswerCorrect(ans);
        const status: 'CORRECT' | 'INCORRECT' | 'SKIPPED' = !hasAns
            ? 'SKIPPED'
            : isCorrect
              ? 'CORRECT'
              : 'INCORRECT';

        if (scope === 'all' || status !== 'CORRECT') {
            includedEntries.push({ question: q, globalNumber: idx + 1, status });
        }
    });

    const lines: string[] = [];
    lines.push('================================================================');
    lines.push('AI MENTOR ANALYSIS PROMPT (Paste/Upload into Gemini, ChatGPT, or Claude)');
    lines.push('================================================================');
    lines.push(
        'You are my personal competitive exam mentor. Please analyze my test performance data below and provide:'
    );
    lines.push('1. Key Weak Subjects & Topics (ranked by score loss and accuracy).');
    lines.push(
        '2. Mistake Pattern Analysis (conceptual gaps vs silly/rushed errors vs negative marking leaks).'
    );
    lines.push('3. Time Management & Question Selection feedback (where I spent too long or skipped easy questions).');
    lines.push('4. Concise explanations for the tricky questions I got wrong or skipped.');
    lines.push('5. A focused, actionable 7-day revision plan to improve my score.');
    lines.push('');

    lines.push('================================================================');
    lines.push('TEST RESULT SUMMARY');
    lines.push('================================================================');
    lines.push(`Test Title: ${title || 'Mock Test'}`);
    lines.push(`Mode: ${modeLabel}`);
    lines.push(`Completed At: ${formatIsoDateLabel(completedAtIso)}`);
    lines.push(`Score: ${displayScore} / ${scoreSummary.totalMarks} Marks`);
    lines.push(`Accuracy: ${displayAccuracy}%`);
    lines.push(
        `Questions: ${scoreSummary.totalQuestions} Total | ${scoreSummary.correctCount} Correct | ${scoreSummary.wrongCount} Incorrect | ${scoreSummary.unansweredCount} Skipped`
    );
    lines.push(
        `Marking Scheme: +${scoreSummary.marksPerQuestion.toFixed(2)} per correct | ${
            scoreSummary.negativeMarks > 0
                ? `-${scoreSummary.negativeMarks.toFixed(2)} negative per wrong`
                : 'No negative marking'
        }`
    );
    if (scoreSummary.negativeDeduction > 0) {
        lines.push(
            `Marks Breakdown: +${scoreSummary.positiveMarks.toFixed(2)} positive, -${scoreSummary.negativeDeduction.toFixed(2)} negative penalty`
        );
    }
    if (scoreSummary.scoringMode === 'qualifying_plus_merit') {
        const isQual =
            typeof serverIsQualified === 'boolean' ? serverIsQualified : scoreSummary.isQualified;
        lines.push(`Part-I Qualifying Status: ${isQual ? 'QUALIFIED' : 'NOT QUALIFIED'}`);
    } else if (passingMarks > 0) {
        lines.push(
            `Cutoff (${passingMarks} marks): ${displayScore >= passingMarks ? 'PASSED' : 'BELOW CUTOFF'}`
        );
    }
    lines.push(`Total Time Taken: ${formatDurationLabel(computedTotalTime)}`);
    if (computedTotalTime > 0 && scoreSummary.attemptedCount > 0) {
        lines.push(
            `Average Pace: ${formatDurationLabel(computedTotalTime / scoreSummary.attemptedCount)} per attempted question`
        );
    }
    lines.push(
        `Export Scope: ${
            scope === 'mistakes_and_skipped'
                ? `Incorrect & Skipped Only (${includedEntries.length} of ${questions.length} questions)`
                : `All Questions (${includedEntries.length} questions)`
        }`
    );
    lines.push('');

    if (subjectBreakdown.length > 0) {
        lines.push('----------------------------------------------------------------');
        lines.push('SUBJECT / SECTION BREAKDOWN');
        lines.push('----------------------------------------------------------------');
        for (const sb of subjectBreakdown) {
            const timePart =
                sb.timeSpentSeconds !== null ? ` | Time: ${formatDurationLabel(sb.timeSpentSeconds)}` : '';
            lines.push(
                `- ${sb.subject}: ${sb.marks}/${sb.maxMarks} marks | ${sb.accuracy}% acc | Correct: ${sb.correctCount}, Wrong: ${sb.wrongCount}, Skipped: ${sb.unansweredCount}${timePart}`
            );
        }
        lines.push('');
    }

    lines.push('================================================================');
    lines.push('QUESTIONS, YOUR ATTEMPTS & CORRECT ANSWERS (ENGLISH)');
    lines.push('================================================================');

    return { lines, includedEntries };
}

function appendQuestionBlock(
    lines: string[],
    entry: { question: Question; globalNumber: number; status: 'CORRECT' | 'INCORRECT' | 'SKIPPED' },
    userAnswers: Record<string, string>,
    timeSpentSecondsByQId: Record<string, number>,
    seenPassages: Map<string, number>,
    includeExplanations: boolean
): void {
    const { question: q, globalNumber, status } = entry;
    const subjectLabel = q.subject || q.classification?.subject || 'General';
    const topicLabel = q.topic || q.classification?.topic || '';
    const metaTag = topicLabel ? `${subjectLabel} > ${topicLabel}` : subjectLabel;
    const qTime = timeSpentSecondsByQId[q.id];
    const timeSuffix =
        qTime !== undefined && Number.isFinite(Number(qTime)) && Number(qTime) > 0
            ? ` | Time: ${Math.round(Number(qTime))}s`
            : '';

    lines.push('');
    lines.push(`Q.${globalNumber} [${metaTag}] — Status: ${status}${timeSuffix}`);

    const rawEnglish = stripLanguageTrackStemPrefix(q.question || '');
    const rawFallback = rawEnglish.trim()
        ? rawEnglish
        : stripLanguageTrackStemPrefix(q.question_hi || '');
    const parsedPassage = parsePassageQuestion(rawFallback);

    if (parsedPassage) {
        const firstPassageQNum = seenPassages.get(parsedPassage.passageKey);
        if (firstPassageQNum === undefined) {
            seenPassages.set(parsedPassage.passageKey, globalNumber);
            if (parsedPassage.directionText) {
                lines.push(`Direction: ${cleanPlainText(parsedPassage.directionText)}`);
            }
            lines.push('Passage:');
            lines.push(cleanPlainText(parsedPassage.passageText));
        } else {
            lines.push(`(Refer to Passage shown in Q.${firstPassageQNum})`);
        }
        lines.push(`Question: ${cleanPlainText(parsedPassage.questionStem)}`);
    } else {
        lines.push(cleanPlainText(rawFallback) || `Question #${globalNumber}`);
    }

    const effectiveOptions =
        Array.isArray(q.options) && q.options.length > 0
            ? q.options
            : Array.isArray(q.options_hi)
              ? q.options_hi
              : [];

    effectiveOptions.forEach((opt, optIdx) => {
        const letter = OPTION_LETTERS[optIdx] ?? String(optIdx + 1);
        const optText =
            cleanPlainText(opt) || cleanPlainText(q.options_hi?.[optIdx] || '') || '(empty)';
        lines.push(`  ${letter}) ${optText}`);
    });

    const userAns = userAnswers[q.id];
    const optionKey = resolveQuestionOptionKeyV4(q);
    const correctExportLabel = optionKey.isDeleted
        ? 'Official Key: Deleted by Board'
        : optionKey.correctOptions.length > 0
          ? optionKey.correctOptions
                .map((opt) => resolveOptionLabel(effectiveOptions, opt))
                .join(' / ')
          : resolveOptionLabel(effectiveOptions, q.correct);
    lines.push(`Your Attempt: ${resolveOptionLabel(effectiveOptions, userAns)}`);
    lines.push(`Correct Answer: ${correctExportLabel}`);

    if (includeExplanations) {
        const expText = extractCleanEnglishExplanation(q);
        if (expText) {
            lines.push('Explanation:');
            lines.push(expText);
        }
    }
}

/**
 * Synchronous pure builder (also ideal for unit tests and fast size estimates).
 */
export function buildAiAnalysisExportText(params: AiExportBuildParams): string {
    const { lines, includedEntries } = buildExportHeaderAndSummaryLines(params);
    const seenPassages = new Map<string, number>();
    const includeExplanations = Boolean(params.includeExplanations);

    for (const entry of includedEntries) {
        appendQuestionBlock(
            lines,
            entry,
            params.userAnswers,
            params.timeSpentSecondsByQId,
            seenPassages,
            includeExplanations
        );
    }

    lines.push('');
    lines.push('--- End of MindFlow Test Export ---');
    return lines.join('\n');
}

/**
 * INP-friendly cooperative async builder yielding every 40 questions so 150–300 question
 * exams never stall touch frames on mobile Android WebView (`DEC-0007`).
 */
export async function buildAiAnalysisExportTextAsync(
    params: AiExportBuildParams
): Promise<string> {
    const { lines, includedEntries } = buildExportHeaderAndSummaryLines(params);
    const seenPassages = new Map<string, number>();
    const includeExplanations = Boolean(params.includeExplanations);

    for (let i = 0; i < includedEntries.length; i += 1) {
        appendQuestionBlock(
            lines,
            includedEntries[i],
            params.userAnswers,
            params.timeSpentSecondsByQId,
            seenPassages,
            includeExplanations
        );
        if ((i + 1) % 40 === 0 && i + 1 < includedEntries.length) {
            await yieldToMain();
        }
    }

    lines.push('');
    lines.push('--- End of MindFlow Test Export ---');
    return lines.join('\n');
}

export function buildSafeAiExportFilename(title: string, scope: AiExportScope): string {
    const slug = String(title || 'mindflow-test')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
    const suffix = scope === 'mistakes_and_skipped' ? 'mistakes' : 'all';
    const dateStamp = new Date().toISOString().slice(0, 10);
    return `mindflow-ai-${slug || 'test'}-${suffix}-${dateStamp}.txt`;
}

export async function copyAiAnalysisText(content: string): Promise<void> {
    const copied = await copyTextToClipboard(content);
    if (!copied) {
        throw new Error('Could not copy AI analysis text to clipboard.');
    }
}

export async function exportAiAnalysisFile(params: {
    content: string;
    filename: string;
    title: string;
}): Promise<{ method: 'native_share' | 'web_download' | 'clipboard_fallback' | 'cancelled' }> {
    const { content, filename, title } = params;

    if (Capacitor.isNativePlatform()) {
        try {
            const writeResult = await Filesystem.writeFile({
                path: filename,
                data: content,
                directory: Directory.Cache,
                encoding: Encoding.UTF8,
            });
            const fileUri =
                writeResult?.uri ||
                (
                    await Filesystem.getUri({
                        path: filename,
                        directory: Directory.Cache,
                    })
                ).uri;

            await Share.share({
                title: `${title} — AI Analysis Export`,
                text: 'Upload or share this file with Gemini, ChatGPT, or Claude for test analysis.',
                files: [fileUri],
                dialogTitle: 'Export Test for AI Analysis',
            });
            return { method: 'native_share' };
        } catch (err: any) {
            const msg = String(err?.message ?? '');
            const name = String(err?.name ?? '');
            if (/cancel|dismiss/i.test(msg) || (name === 'AbortError' && !/failed/i.test(msg))) {
                return { method: 'cancelled' };
            }
            // Fallback to native clipboard if file share fails on an older Android build
            await copyAiAnalysisText(content);
            return { method: 'clipboard_fallback' };
        }
    }

    // Standard browser Blob download
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.rel = 'noopener';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } finally {
        setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
    return { method: 'web_download' };
}
