export type CurrentAffairsViewMode = 'month' | 'topic';

export type CurrentAffairsTestScope = 'month' | 'topic' | 'both' | 'none';

export type CurrentAffairsTopicId =
    | 'all'
    | 'schemes'
    | 'governance'
    | 'infra'
    | 'economy'
    | 'budget'
    | 'survey'
    | 'districts'
    | 'appointments'
    | 'awards'
    | 'sports'
    | 'env_culture'
    | 'nat_polity'
    | 'intl_defence'
    | 'econ_sci_env'
    | 'awards_sports_nat'
    | 'other';

export interface CurrentAffairsTopicMeta {
    id: CurrentAffairsTopicId;
    label: string;
    subtitle: string;
    order: number;
}

export interface CurrentAffairsTopicBucket extends CurrentAffairsTopicMeta {
    count: number;
    questionCount: number;
}

export interface CurrentAffairsMonthBucket {
    id: string; // 'all' | 'specials' | period slug e.g. 'mar_2026'
    shortTop: string; // e.g. 'All' | '2026' | '2025' | 'Special'
    label: string; // e.g. 'All' | 'Mar' | 'Jun–Aug' | 'Specials'
    fullLabel: string; // e.g. 'All Months & Specials' | 'Mar 2026'
    sortOrder: number;
    count: number;
    questionCount: number;
}

export const CA_TOPIC_CATALOG: Record<CurrentAffairsTopicId, CurrentAffairsTopicMeta> = {
    all: {
        id: 'all',
        label: 'All Topics',
        subtitle: 'Complete CA',
        order: 0,
    },
    schemes: {
        id: 'schemes',
        label: 'Schemes',
        subtitle: 'Welfare & Edu',
        order: 1,
    },
    governance: {
        id: 'governance',
        label: 'Governance',
        subtitle: 'Polity & Law',
        order: 2,
    },
    infra: {
        id: 'infra',
        label: 'Infra',
        subtitle: 'Energy & Roads',
        order: 3,
    },
    economy: {
        id: 'economy',
        label: 'Economy',
        subtitle: 'Industry & Agri',
        order: 4,
    },
    budget: {
        id: 'budget',
        label: 'Budget',
        subtitle: 'Bihar 2026–27',
        order: 5,
    },
    survey: {
        id: 'survey',
        label: 'Eco Survey',
        subtitle: 'Bihar 2025–26',
        order: 6,
    },
    districts: {
        id: 'districts',
        label: 'Districts',
        subtitle: '38 Districts',
        order: 7,
    },
    appointments: {
        id: 'appointments',
        label: 'Appts',
        subtitle: 'Persons in News',
        order: 8,
    },
    awards: {
        id: 'awards',
        label: 'Awards',
        subtitle: 'Honours & GI',
        order: 9,
    },
    sports: {
        id: 'sports',
        label: 'Sports',
        subtitle: 'Games & Medals',
        order: 10,
    },
    env_culture: {
        id: 'env_culture',
        label: 'Env & Art',
        subtitle: 'Tourism & Eco',
        order: 11,
    },
    nat_polity: {
        id: 'nat_polity',
        label: 'National',
        subtitle: 'Schemes & Acts',
        order: 12,
    },
    intl_defence: {
        id: 'intl_defence',
        label: 'Intl & Def',
        subtitle: 'Global & Military',
        order: 13,
    },
    econ_sci_env: {
        id: 'econ_sci_env',
        label: 'Sci & Eco',
        subtitle: 'Tech & Banking',
        order: 14,
    },
    awards_sports_nat: {
        id: 'awards_sports_nat',
        label: 'Nat Awards',
        subtitle: 'Sports & People',
        order: 15,
    },
    other: {
        id: 'other',
        label: 'More CA',
        subtitle: 'Other Topics',
        order: 99,
    },
};

export const CA_TOPIC_CHIP_CLASSES: Record<CurrentAffairsTopicId, string> = {
    all: 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-600/70',
    schemes: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60',
    governance: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/60',
    infra: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60',
    economy: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60',
    budget: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60',
    survey: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/60',
    districts: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 border border-cyan-200/80 dark:border-cyan-800/60',
    appointments: 'bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-700 dark:text-fuchsia-300 border border-fuchsia-200/80 dark:border-fuchsia-800/60',
    awards: 'bg-orange-50 dark:bg-orange-950/60 text-orange-800 dark:text-orange-300 border border-orange-200/80 dark:border-orange-800/60',
    sports: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60',
    env_culture: 'bg-lime-50 dark:bg-lime-950/60 text-lime-800 dark:text-lime-300 border border-lime-200/80 dark:border-lime-800/60',
    nat_polity: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60',
    intl_defence: 'bg-red-50 dark:bg-red-950/60 text-red-700 dark:text-red-300 border border-red-200/80 dark:border-red-800/60',
    econ_sci_env: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60',
    awards_sports_nat: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60',
    other: 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-600/70',
};

export const CA_MONTH_CHIP_CLASS =
    'bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60';
export const CA_SPECIAL_CHIP_CLASS =
    'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60';

const VALID_CA_TOPIC_IDS = new Set<Exclude<CurrentAffairsTopicId, 'all' | 'other'>>([
    'schemes',
    'governance',
    'infra',
    'economy',
    'budget',
    'survey',
    'districts',
    'appointments',
    'awards',
    'sports',
    'env_culture',
    'nat_polity',
    'intl_defence',
    'econ_sci_env',
    'awards_sports_nat',
]);

const MONTH_ALIASES: Array<{ key: string; short: string; index: number; regex: RegExp }> = [
    { key: 'jan', short: 'Jan', index: 1, regex: /\bjan(?:uary)?\b/i },
    { key: 'feb', short: 'Feb', index: 2, regex: /\bfeb(?:ruary)?\b/i },
    { key: 'mar', short: 'Mar', index: 3, regex: /\bmar(?:ch)?\b/i },
    { key: 'apr', short: 'Apr', index: 4, regex: /\bapr(?:il)?\b/i },
    { key: 'may', short: 'May', index: 5, regex: /\bmay\b/i },
    { key: 'jun', short: 'Jun', index: 6, regex: /\bjun(?:e)?\b/i },
    { key: 'jul', short: 'Jul', index: 7, regex: /\bjul(?:y)?\b/i },
    { key: 'aug', short: 'Aug', index: 8, regex: /\baug(?:ust)?\b/i },
    { key: 'sep', short: 'Sep', index: 9, regex: /\bsep(?:t(?:ember)?)?\b/i },
    { key: 'oct', short: 'Oct', index: 10, regex: /\boct(?:ober)?\b/i },
    { key: 'nov', short: 'Nov', index: 11, regex: /\bnov(?:ember)?\b/i },
    { key: 'dec', short: 'Dec', index: 12, regex: /\bdec(?:ember)?\b/i },
];

const MONTH_NAME_MAP: Record<string, { key: string; short: string; index: number }> = {
    jan: { key: 'jan', short: 'Jan', index: 1 },
    january: { key: 'jan', short: 'Jan', index: 1 },
    feb: { key: 'feb', short: 'Feb', index: 2 },
    february: { key: 'feb', short: 'Feb', index: 2 },
    mar: { key: 'mar', short: 'Mar', index: 3 },
    march: { key: 'mar', short: 'Mar', index: 3 },
    apr: { key: 'apr', short: 'Apr', index: 4 },
    april: { key: 'apr', short: 'Apr', index: 4 },
    may: { key: 'may', short: 'May', index: 5 },
    jun: { key: 'jun', short: 'Jun', index: 6 },
    june: { key: 'jun', short: 'Jun', index: 6 },
    jul: { key: 'jul', short: 'Jul', index: 7 },
    july: { key: 'jul', short: 'Jul', index: 7 },
    aug: { key: 'aug', short: 'Aug', index: 8 },
    august: { key: 'aug', short: 'Aug', index: 8 },
    sep: { key: 'sep', short: 'Sep', index: 9 },
    sept: { key: 'sep', short: 'Sep', index: 9 },
    september: { key: 'sep', short: 'Sep', index: 9 },
    oct: { key: 'oct', short: 'Oct', index: 10 },
    october: { key: 'oct', short: 'Oct', index: 10 },
    nov: { key: 'nov', short: 'Nov', index: 11 },
    november: { key: 'nov', short: 'Nov', index: 11 },
    dec: { key: 'dec', short: 'Dec', index: 12 },
    december: { key: 'dec', short: 'Dec', index: 12 },
};

const getTestQuestionCount = (test: any): number => {
    if (typeof test?.question_count === 'number' && Number.isFinite(test.question_count)) {
        return test.question_count;
    }
    if (Array.isArray(test?.question_ids)) {
        return test.question_ids.length;
    }
    return 0;
};

/**
 * Classifies whether a mock_test row belongs to Month-Wise, Topic-Wise, or Both
 * views in a Current Affairs dual-view series.
 * Prefers explicit DB `track_key` (`ca_month`, `ca_both_*`, `ca_topic_*`) with
 * safe title fallback for cold/stale cached bundles.
 */
export function detectCurrentAffairsTestScope(
    test: { track_key?: string | null; name?: string | null } | null | undefined
): CurrentAffairsTestScope {
    if (!test || typeof test !== 'object') return 'none';

    const tk = typeof test.track_key === 'string' ? test.track_key.trim().toLowerCase() : '';
    if (tk) {
        if (tk === 'ca_month' || tk.startsWith('ca_month_')) return 'month';
        if (tk.startsWith('ca_both_')) return 'both';
        if (tk.startsWith('ca_topic_')) return 'topic';
        return 'none';
    }

    // Fallback when stale cached payload lacks track_key
    const name = typeof test.name === 'string' ? test.name.trim() : '';
    if (!name) return 'none';
    if (/^topic\s*\d+\./i.test(name)) return 'topic';
    if (/\b(?:district-wise|bihar\s+budget|economic\s+survey)\b/i.test(name)) return 'both';
    if (
        /\b(?:current\s+affairs|ca)\b/i.test(name) &&
        MONTH_ALIASES.some((m) => m.regex.test(name))
    ) {
        return 'month';
    }
    return 'none';
}

/**
 * Resolves a Topic-Wise or Shared-Special CA test to its canonical Topic bucket ID.
 */
export function detectCurrentAffairsTopicId(
    test: { track_key?: string | null; name?: string | null } | null | undefined
): Exclude<CurrentAffairsTopicId, 'all'> {
    if (!test || typeof test !== 'object') return 'other';

    const tk = typeof test.track_key === 'string' ? test.track_key.trim().toLowerCase() : '';
    if (tk.startsWith('ca_topic_')) {
        const suffix = tk.slice('ca_topic_'.length) as Exclude<CurrentAffairsTopicId, 'all' | 'other'>;
        if (VALID_CA_TOPIC_IDS.has(suffix)) return suffix;
    }
    if (tk.startsWith('ca_both_')) {
        const suffix = tk.slice('ca_both_'.length) as Exclude<CurrentAffairsTopicId, 'all' | 'other'>;
        if (VALID_CA_TOPIC_IDS.has(suffix)) return suffix;
    }

    const name = typeof test.name === 'string' ? test.name.toLowerCase() : '';
    if (/\bdistrict-wise\b|\b38\s+districts\b/.test(name)) return 'districts';
    if (/\bbudget\b/.test(name)) return 'budget';
    if (/\beconomic\s+survey\b/.test(name)) return 'survey';
    if (/\binternational\b|\bdefence\b/.test(name)) return 'intl_defence';
    if (/\bnational\s+affairs\b/.test(name)) return 'nat_polity';
    if (/\bnational\s+awards\b/.test(name)) return 'awards_sports_nat';
    if (/\beconomy,\s*science\b/.test(name)) return 'econ_sci_env';
    if (/\bschemes?\b|\bwelfare\b/.test(name)) return 'schemes';
    if (/\bgovernance\b|\bpolity\b/.test(name)) return 'governance';
    if (/\binfrastructure\b|\bconnectivity\b/.test(name)) return 'infra';
    if (/\beconomy\b|\bindustry\b|\bagriculture\b/.test(name)) return 'economy';
    if (/\bappointments?\b|\bpersonalities\b/.test(name)) return 'appointments';
    if (/\bawards?\b|\bgi\s+tags?\b/.test(name)) return 'awards';
    if (/\bsports?\b|\bathletics\b/.test(name)) return 'sports';
    if (/\benvironment\b|\bculture\b|\btourism\b/.test(name)) return 'env_culture';
    return 'other';
}

interface ParsedMonthBucketInfo {
    id: string;
    shortTop: string;
    label: string;
    fullLabel: string;
    sortOrder: number;
    isSpecial: boolean;
}

const MONTH_RANGE_CROSS_YEAR_REGEX =
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(20\d{2})\s*[–—-]\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(20\d{2})\b/i;

const MONTH_RANGE_SAME_YEAR_REGEX =
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*[–—-]\s*(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(20\d{2})\b/i;

const SINGLE_MONTH_YEAR_REGEX =
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(20\d{2})\b/i;

/**
 * Extracts a clean period/month rail bucket for a Month-Wise CA test.
 * Fortnightly splits of the same month (e.g. "01–15 Mar 2026" & "16–31 Mar 2026")
 * naturally share one "Mar 2026" rail box (2 sets), while Special tests
 * (District-Wise, Budget, Economic Survey) group cleanly under "Specials".
 */
export function detectCurrentAffairsMonthBucket(
    test: { track_key?: string | null; name?: string | null } | null | undefined
): ParsedMonthBucketInfo {
    const scope = detectCurrentAffairsTestScope(test);
    if (scope === 'both') {
        return {
            id: 'specials',
            shortTop: 'Special',
            label: 'Specials',
            fullLabel: 'Special Compilations',
            sortOrder: 900000,
            isSpecial: true,
        };
    }

    const name = typeof test?.name === 'string' ? test.name : '';

    // 1. Cross-year month range e.g. "Sep 2025–Jan 2026"
    const crossMatch = MONTH_RANGE_CROSS_YEAR_REGEX.exec(name);
    if (crossMatch) {
        const m1 = MONTH_NAME_MAP[crossMatch[1].toLowerCase()];
        const y1 = Number(crossMatch[2]);
        const m2 = MONTH_NAME_MAP[crossMatch[3].toLowerCase()];
        const y2 = Number(crossMatch[4]);
        if (m1 && m2) {
            return {
                id: `${m1.key}_${y1}_${m2.key}_${y2}`,
                shortTop: `${String(y1).slice(-2)}–${String(y2).slice(-2)}`,
                label: `${m1.short}–${m2.short}`,
                fullLabel: `${m1.short} ${y1}–${m2.short} ${y2}`,
                sortOrder: y1 * 100 + m1.index,
                isSpecial: false,
            };
        }
    }

    // 2. Same-year month range e.g. "Jun–Aug 2025", "Sep–Oct 2026"
    const sameRangeMatch = MONTH_RANGE_SAME_YEAR_REGEX.exec(name);
    if (sameRangeMatch) {
        const m1 = MONTH_NAME_MAP[sameRangeMatch[1].toLowerCase()];
        const m2 = MONTH_NAME_MAP[sameRangeMatch[2].toLowerCase()];
        const y = Number(sameRangeMatch[3]);
        if (m1 && m2) {
            return {
                id: `${m1.key}_${m2.key}_${y}`,
                shortTop: String(y),
                label: `${m1.short}–${m2.short}`,
                fullLabel: `${m1.short}–${m2.short} ${y}`,
                sortOrder: y * 100 + m1.index,
                isSpecial: false,
            };
        }
    }

    // 3. Single month + year e.g. "Feb 2026", "01–15 Mar 2026", "1-15 November 2026"
    const singleMatch = SINGLE_MONTH_YEAR_REGEX.exec(name);
    if (singleMatch) {
        const m = MONTH_NAME_MAP[singleMatch[1].toLowerCase()];
        const y = Number(singleMatch[2]);
        if (m) {
            return {
                id: `${m.key}_${y}`,
                shortTop: String(y),
                label: m.short,
                fullLabel: `${m.short} ${y}`,
                sortOrder: y * 100 + m.index,
                isSpecial: false,
            };
        }
    }

    return {
        id: 'other_period',
        shortTop: 'CA',
        label: 'General',
        fullLabel: 'General Current Affairs',
        sortOrder: 899999,
        isSpecial: false,
    };
}

export interface CurrentAffairsViewData<T = any> {
    showDualView: boolean;
    monthTests: T[];
    topicTests: T[];
    monthBuckets: CurrentAffairsMonthBucket[];
    topicBuckets: CurrentAffairsTopicBucket[];
    monthBucketByTest: WeakMap<object, string>;
    topicIdByTest: WeakMap<object, Exclude<CurrentAffairsTopicId, 'all'>>;
    scopeByTest: WeakMap<object, CurrentAffairsTestScope>;
}

/**
 * Builds series-agnostic Month-Wise + Topic-Wise dual-view metadata for any
 * Current Affairs mock series that has both chronological (`ca_month`) and
 * thematic (`ca_topic_*`) mock tests.
 */
export function buildCurrentAffairsViewData<
    T extends {
        track_key?: string | null;
        name?: string | null;
        display_order?: number | null;
        question_count?: number | null;
        question_ids?: unknown[] | null;
    },
>(tests: T[]): CurrentAffairsViewData<T> {
    const monthTests: T[] = [];
    const topicTests: T[] = [];
    const monthBucketByTest = new WeakMap<object, string>();
    const topicIdByTest = new WeakMap<object, Exclude<CurrentAffairsTopicId, 'all'>>();
    const scopeByTest = new WeakMap<object, CurrentAffairsTestScope>();

    let pureMonthCount = 0;
    let pureTopicCount = 0;

    for (const test of tests) {
        if (!test || typeof test !== 'object') continue;
        const scope = detectCurrentAffairsTestScope(test);
        scopeByTest.set(test, scope);
        if (scope === 'month') {
            pureMonthCount += 1;
            monthTests.push(test);
        } else if (scope === 'topic') {
            pureTopicCount += 1;
            topicTests.push(test);
        } else if (scope === 'both') {
            monthTests.push(test);
            topicTests.push(test);
        }
    }

    const showDualView = pureMonthCount > 0 && pureTopicCount > 0;
    if (!showDualView) {
        return {
            showDualView: false,
            monthTests: [],
            topicTests: [],
            monthBuckets: [],
            topicBuckets: [],
            monthBucketByTest,
            topicIdByTest,
            scopeByTest,
        };
    }

    // Build Month-Wise buckets (chronologically sorted, Specials at end)
    const monthMap = new Map<string, CurrentAffairsMonthBucket>();
    let totalMonthQs = 0;

    for (const test of monthTests) {
        const info = detectCurrentAffairsMonthBucket(test);
        const qCount = getTestQuestionCount(test);
        totalMonthQs += qCount;
        monthBucketByTest.set(test, info.id);

        const prev = monthMap.get(info.id);
        if (prev) {
            prev.count += 1;
            prev.questionCount += qCount;
        } else {
            monthMap.set(info.id, {
                id: info.id,
                shortTop: info.shortTop,
                label: info.label,
                fullLabel: info.fullLabel,
                sortOrder: info.sortOrder,
                count: 1,
                questionCount: qCount,
            });
        }
    }

    const orderedMonthBuckets: CurrentAffairsMonthBucket[] = [
        {
            id: 'all',
            shortTop: 'All',
            label: 'All Sets',
            fullLabel: 'All Months & Specials',
            sortOrder: 0,
            count: monthTests.length,
            questionCount: totalMonthQs,
        },
        ...Array.from(monthMap.values()).sort((a, b) => a.sortOrder - b.sortOrder),
    ];

    // Sort Topic-Wise tests cleanly by canonical topic catalog order so Shared Specials sit
    // naturally alongside Bihar Economy/Budget/Survey/Districts instead of jumping to top
    const orderedTopicTests = [...topicTests].sort((a, b) => {
        const ta = detectCurrentAffairsTopicId(a);
        const tb = detectCurrentAffairsTopicId(b);
        const orderDiff = CA_TOPIC_CATALOG[ta].order - CA_TOPIC_CATALOG[tb].order;
        if (orderDiff !== 0) return orderDiff;
        return Number(a.display_order ?? 0) - Number(b.display_order ?? 0);
    });

    const topicMap = new Map<
        Exclude<CurrentAffairsTopicId, 'all'>,
        { count: number; questionCount: number }
    >();
    let totalTopicQs = 0;

    for (const test of orderedTopicTests) {
        const topicId = detectCurrentAffairsTopicId(test);
        const qCount = getTestQuestionCount(test);
        totalTopicQs += qCount;
        topicIdByTest.set(test, topicId);

        const prev = topicMap.get(topicId) ?? { count: 0, questionCount: 0 };
        prev.count += 1;
        prev.questionCount += qCount;
        topicMap.set(topicId, prev);
    }

    const orderedTopicBuckets: CurrentAffairsTopicBucket[] = [
        {
            ...CA_TOPIC_CATALOG.all,
            count: orderedTopicTests.length,
            questionCount: totalTopicQs,
        },
        ...Array.from(topicMap.entries())
            .sort(([a], [b]) => CA_TOPIC_CATALOG[a].order - CA_TOPIC_CATALOG[b].order)
            .map(([id, stat]) => ({
                ...CA_TOPIC_CATALOG[id],
                count: stat.count,
                questionCount: stat.questionCount,
            })),
    ];

    return {
        showDualView: true,
        monthTests,
        topicTests: orderedTopicTests,
        monthBuckets: orderedMonthBuckets,
        topicBuckets: orderedTopicBuckets,
        monthBucketByTest,
        topicIdByTest,
        scopeByTest,
    };
}

/**
 * Returns the color-coded card badge chip for a CA test card in the active view mode.
 */
export function getCurrentAffairsCardChip(
    test: { track_key?: string | null; name?: string | null },
    viewMode: CurrentAffairsViewMode
): { label: string; className: string } | null {
    if (viewMode === 'topic') {
        const topicId = detectCurrentAffairsTopicId(test);
        return {
            label: CA_TOPIC_CATALOG[topicId].label,
            className: CA_TOPIC_CHIP_CLASSES[topicId],
        };
    }

    const monthInfo = detectCurrentAffairsMonthBucket(test);
    if (monthInfo.isSpecial) {
        const topicId = detectCurrentAffairsTopicId(test);
        return {
            label: `Special • ${CA_TOPIC_CATALOG[topicId].label}`,
            className: CA_SPECIAL_CHIP_CLASS,
        };
    }

    return {
        label: monthInfo.fullLabel,
        className: CA_MONTH_CHIP_CLASS,
    };
}
