export type ExpertMockTrackId =
    | 'all'
    | 'rc'
    | 'lit'
    | 'grammar'
    | 'gs'
    | 'science'
    | 'math'
    | 'full_mock'
    | 'other';

export interface ExpertMockTrackMeta {
    id: ExpertMockTrackId;
    label: string;
    subtitle: string;
    order: number;
}

export interface ExpertMockTrackBucket extends ExpertMockTrackMeta {
    count: number;
    unlockedCount: number;
}

export const EXPERT_MOCK_TRACK_CATALOG: Record<ExpertMockTrackId, ExpertMockTrackMeta> = {
    all: {
        id: 'all',
        label: 'All Tracks',
        subtitle: 'All Sections',
        order: 0,
    },
    rc: {
        id: 'rc',
        label: 'Reading',
        subtitle: 'RC Passages',
        order: 1,
    },
    lit: {
        id: 'lit',
        label: 'Literature',
        subtitle: 'English Lit.',
        order: 2,
    },
    grammar: {
        id: 'grammar',
        label: 'Grammar',
        subtitle: 'Error & Vocab',
        order: 3,
    },
    gs: {
        id: 'gs',
        label: 'GS / GK',
        subtitle: 'Hist & Bihar',
        order: 4,
    },
    science: {
        id: 'science',
        label: 'Science',
        subtitle: 'PCB · NCERT',
        order: 5,
    },
    math: {
        id: 'math',
        label: 'Math',
        subtitle: 'NCERT 6–10',
        order: 6,
    },
    full_mock: {
        id: 'full_mock',
        label: 'Full Mock',
        subtitle: '120-Mark Paper',
        order: 7,
    },
    other: {
        id: 'other',
        label: 'Other',
        subtitle: 'More Mocks',
        order: 99,
    },
};

const STRUCTURED_SEPARATOR_PREFIX = '[•\\-—:]\\s*';

const TRACK_MATCHERS: Array<{ id: Exclude<ExpertMockTrackId, 'all' | 'other'>; regex: RegExp }> = [
    {
        id: 'full_mock',
        regex: new RegExp(
            `${STRUCTURED_SEPARATOR_PREFIX}(?:full\\s+(?:120[- ]mark\\s+)?mock|grand\\s+full\\s+mock)\\b|\\bfull\\s+120[- ]mark\\s+mock\\b`,
            'i'
        ),
    },
    {
        id: 'rc',
        regex: new RegExp(
            `${STRUCTURED_SEPARATOR_PREFIX}(?:daily\\s+)?rc(?:\\s+practice|\\s+day\\b|\\b)|\\breading\\s+comprehension\\b`,
            'i'
        ),
    },
    {
        id: 'lit',
        regex: new RegExp(
            `${STRUCTURED_SEPARATOR_PREFIX}(?:eng(?:lish)?\\s+)?lit(?:erature)?(?:\\s+day\\b|\\b)|\\benglish\\s+literature\\b`,
            'i'
        ),
    },
    {
        id: 'grammar',
        regex: new RegExp(
            `${STRUCTURED_SEPARATOR_PREFIX}grammar(?:\\s+day\\b|\\b)|\\bspot\\s+the\\s+error\\b|\\benglish\\s+grammar\\b`,
            'i'
        ),
    },
    {
        id: 'gs',
        regex: new RegExp(
            `${STRUCTURED_SEPARATOR_PREFIX}(?:gs|gk\\s*\\/\\s*gs|general\\s+studies)(?:\\s+day\\b|\\b)|\\bgeneral\\s+studies\\b`,
            'i'
        ),
    },
    {
        id: 'science',
        regex: new RegExp(
            `${STRUCTURED_SEPARATOR_PREFIX}(?:gen(?:eral)?\\s+)?science(?:\\s+day\\b|\\b)|\\bgeneral\\s+science\\b`,
            'i'
        ),
    },
    {
        id: 'math',
        regex: new RegExp(
            `${STRUCTURED_SEPARATOR_PREFIX}math(?:ematics)?(?:\\s+day\\b|\\b)|\\bncert\\s+math\\b`,
            'i'
        ),
    },
];

/**
 * Classifies a prepared expert mock test into a sectional track bucket purely from
 * structured test metadata (`name`, `description`). Returns `null` for generic mocks
 * that do not carry a sectional track identifier so unrelated series stay uncluttered.
 */
export function detectExpertMockTrack(
    test: { name?: string | null; description?: string | null } | null | undefined
): Exclude<ExpertMockTrackId, 'all' | 'other'> | null {
    if (!test || typeof test !== 'object') return null;

    const name = typeof test.name === 'string' ? test.name.trim() : '';
    const desc = typeof test.description === 'string' ? test.description.trim() : '';

    if (name) {
        for (const matcher of TRACK_MATCHERS) {
            if (matcher.regex.test(name)) {
                return matcher.id;
            }
        }
    }

    if (desc) {
        for (const matcher of TRACK_MATCHERS) {
            if (matcher.regex.test(desc)) {
                return matcher.id;
            }
        }
    }

    return null;
}

/**
 * Builds ordered square-box track filter buckets from a list of Expert Mock tests.
 * The horizontal track rail is enabled ONLY when at least 2 distinct sectional tracks
 * are present, preventing visual noise on single-subject or general mock series.
 */
export function buildExpertMockTrackBuckets(
    tests: Array<{
        name?: string | null;
        description?: string | null;
        is_upcoming_locked?: boolean;
        release_date?: string | null;
    }>,
    options?: { bypassScheduleLock?: boolean; nowMs?: number }
): {
    showRail: boolean;
    buckets: ExpertMockTrackBucket[];
    trackByTest: WeakMap<object, ExpertMockTrackId>;
} {
    const nowMs = options?.nowMs ?? Date.now();
    const bypass = Boolean(options?.bypassScheduleLock);
    const counts = new Map<Exclude<ExpertMockTrackId, 'all'>, { count: number; unlockedCount: number }>();
    const trackByTest = new WeakMap<object, ExpertMockTrackId>();
    const matchedDistinct = new Set<Exclude<ExpertMockTrackId, 'all' | 'other'>>();

    let totalUnlocked = 0;

    for (const test of tests) {
        if (!test || typeof test !== 'object') continue;
        const detected = detectExpertMockTrack(test);
        const bucketId: Exclude<ExpertMockTrackId, 'all'> = detected ?? 'other';
        if (detected) matchedDistinct.add(detected);
        trackByTest.set(test, bucketId);

        const releaseMs = test.release_date ? Date.parse(String(test.release_date)) : NaN;
        const isLocked = !bypass && (Boolean(test.is_upcoming_locked) || (Number.isFinite(releaseMs) && releaseMs > nowMs));
        if (!isLocked) totalUnlocked += 1;

        const prev = counts.get(bucketId) ?? { count: 0, unlockedCount: 0 };
        prev.count += 1;
        if (!isLocked) prev.unlockedCount += 1;
        counts.set(bucketId, prev);
    }

    if (matchedDistinct.size < 2) {
        return { showRail: false, buckets: [], trackByTest };
    }

    const orderedTracks = Array.from(counts.entries())
        .sort(([a], [b]) => EXPERT_MOCK_TRACK_CATALOG[a].order - EXPERT_MOCK_TRACK_CATALOG[b].order)
        .map(([id, stat]) => ({
            ...EXPERT_MOCK_TRACK_CATALOG[id],
            count: stat.count,
            unlockedCount: stat.unlockedCount,
        }));

    const allBucket: ExpertMockTrackBucket = {
        ...EXPERT_MOCK_TRACK_CATALOG.all,
        count: tests.length,
        unlockedCount: totalUnlocked,
    };

    return {
        showRail: true,
        buckets: [allBucket, ...orderedTracks],
        trackByTest,
    };
}
