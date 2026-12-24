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

export const EXPERT_MOCK_TRACK_CHIP_CLASSES: Record<ExpertMockTrackId, string> = {
    all: 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-600/70',
    rc: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/60',
    lit: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60',
    grammar: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60',
    gs: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/60',
    science: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60',
    math: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60',
    full_mock: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/60',
    other: 'bg-slate-100 dark:bg-slate-700/80 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-600/70',
};

const VALID_EXPERT_TRACK_KEYS = new Set<Exclude<ExpertMockTrackId, 'all' | 'other'>>([
    'rc',
    'lit',
    'grammar',
    'gs',
    'science',
    'math',
    'full_mock',
]);

/**
 * Classifies a prepared expert mock test into a sectional track bucket,
 * preferring the explicit DB column `track_key` before falling back to
 * structured `name`/`description` regex matching.
 */
export function detectExpertMockTrack(
    test: { track_key?: string | null; name?: string | null; description?: string | null } | null | undefined
): Exclude<ExpertMockTrackId, 'all' | 'other'> | null {
    if (!test || typeof test !== 'object') return null;

    if (typeof test.track_key === 'string') {
        const normalizedKey = test.track_key.trim().toLowerCase() as Exclude<ExpertMockTrackId, 'all' | 'other'>;
        if (VALID_EXPERT_TRACK_KEYS.has(normalizedKey)) {
            return normalizedKey;
        }
    }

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
        track_key?: string | null;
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

export type ExpertMockViewMode = 'day' | 'subject';

export interface ExpertMockDaySlot<T = any> {
    slotKey: string; // e.g. "1".."60"
    isWeekendOff: false;
    dayNumber: number;
    weekNumber: number;
    isoDate: string; // YYYY-MM-DD in Asia/Kolkata
    shortDateLabel: string; // e.g. "22 Dec"
    fullDateLabel: string; // e.g. "22 Dec 2026"
    weekdayLabel: string; // e.g. "Tue"
    isToday: boolean;
    isPast: boolean;
    isFuture: boolean;
    tests: T[];
    totalCount: number;
    unlockedCount: number;
}

export interface ExpertMockOffDaySlot {
    slotKey: string; // YYYY-MM-DD in Asia/Kolkata
    isWeekendOff: true;
    dayNumber: null;
    offDayKind: 'saturday' | 'sunday';
    weekNumber: number;
    isoDate: string; // YYYY-MM-DD in Asia/Kolkata
    shortDateLabel: string; // e.g. "26 Dec"
    fullDateLabel: string; // e.g. "26 Dec 2026"
    weekdayLabel: string; // e.g. "Sat" | "Sun"
    isToday: boolean;
    isPast: boolean;
    isFuture: boolean;
    coveredStudyDays: number[]; // Study day numbers in this week (e.g. [1,2,3,4] or [5,6,7,8,9])
    nextStudyDayNumber: number | null; // First weekday study day after this weekend
    nextStudyDateLabel: string | null; // e.g. "28 Dec"
}

export type ExpertMockTimelineSlot<T = any> = ExpertMockDaySlot<T> | ExpertMockOffDaySlot;

export interface ExpertMockDaySchedule<T = any> {
    showDayView: boolean;
    anchorIsoDate: string;
    totalDays: number;
    skipWeekends: boolean;
    todayDayNumber: number; // clamped 1..totalDays (next upcoming study day if today is weekend)
    todayOffDayIsoDate: string | null; // non-null when today falls on Sat/Sun inside the window
    defaultSlotKey: string; // todayOffDayIsoDate when today is weekend, else String(todayDayNumber)
    isTodayInWindow: boolean;
    days: Array<ExpertMockDaySlot<T>>; // Strictly study days 1..totalDays
    offDays: ExpertMockOffDaySlot[]; // All Saturday & Sunday off days inside the window
    timelineSlots: Array<ExpertMockTimelineSlot<T>>; // Chronological study + Sat/Sun off days
    dayByIsoDate: Map<string, number>;
    slotByTest: WeakMap<object, ExpertMockDaySlot<T>>;
    scheduledTestCount: number;
}

const DEFAULT_SCHEDULE_DAYS = 60;
const DAY_ONE_IST_FALLBACK = '2026-12-22';

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

const IST_SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
});

const IST_FULL_DATE_FORMATTER = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
});

const IST_WEEKDAY_FORMATTER = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
});

const MONTH_NAME_TO_INDEX: Record<string, string> = {
    jan: '01',
    feb: '02',
    mar: '03',
    apr: '04',
    may: '05',
    jun: '06',
    jul: '07',
    aug: '08',
    sep: '09',
    oct: '10',
    nov: '11',
    dec: '12',
};

const NAME_DATE_REGEX = /\((\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?:\s+(\d{4}))?\)/i;

const toIstIsoDate = (ms: number): string => {
    const parts = IST_DATE_FORMATTER.formatToParts(new Date(ms));
    const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
};

const addDaysToIsoDate = (isoDate: string, deltaDays: number): string => {
    const baseMs = Date.parse(`${isoDate}T00:00:00+05:30`);
    if (!Number.isFinite(baseMs)) return isoDate;
    return toIstIsoDate(baseMs + deltaDays * 86_400_000);
};

const diffDaysIso = (startIso: string, endIso: string): number => {
    const a = Date.parse(`${startIso}T00:00:00+05:30`);
    const b = Date.parse(`${endIso}T00:00:00+05:30`);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    return Math.round((b - a) / 86_400_000);
};

/**
 * Timezone-immune day of week for an IST `YYYY-MM-DD` date (`0` = Sun, `6` = Sat).
 * Uses `T12:00:00+05:30` (= `06:30 UTC` on the identical calendar date).
 */
export function getIsoDayOfWeekIst(isoDate: string): number {
    const ms = Date.parse(`${isoDate}T12:00:00+05:30`);
    if (!Number.isFinite(ms)) return 1;
    return new Date(ms).getUTCDay();
}

export function isIsoWeekendIst(isoDate: string): boolean {
    const dow = getIsoDayOfWeekIst(isoDate);
    return dow === 0 || dow === 6;
}

/**
 * Replaces a trailing `(DD Mon [YYYY])` date suffix in a test title with the
 * weekend-shifted study date label while preserving the rest of the title intact.
 */
export function applyShiftedScheduleDateToTitle(
    name: string,
    effectiveShortDateLabel: string
): string {
    if (!name || !effectiveShortDateLabel) return name;
    if (!NAME_DATE_REGEX.test(name)) return name;
    return name.replace(NAME_DATE_REGEX, `(${effectiveShortDateLabel})`);
}

/**
 * Returns a display-only shallow copy of `test` aligned with its consecutive weekday
 * schedule slot when shifted past Saturday/Sunday off days. Original test objects and
 * IDs remain untouched.
 */
export function getDisplayTestForScheduleSlot<
    T extends {
        name?: string | null;
        release_date?: string | null;
        is_upcoming_locked?: boolean;
    },
>(
    test: T,
    slot: ExpertMockDaySlot<T> | undefined,
    nowMs: number = Date.now(),
    bypassScheduleLock = false
): T {
    if (!slot) return test;
    const originalIso = extractTestScheduleIsoDate(test);
    if (!originalIso || originalIso === slot.isoDate) {
        return test;
    }

    const originalName = typeof test.name === 'string' ? test.name : '';
    const nextName = applyShiftedScheduleDateToTitle(originalName, slot.shortDateLabel);

    const originalReleaseMs = test.release_date ? Date.parse(String(test.release_date)) : NaN;
    const shiftedReleaseIso = `${slot.isoDate}T00:00:00+05:30`;
    const shiftedReleaseMs = Date.parse(shiftedReleaseIso);
    const shouldShiftRelease =
        Number.isFinite(shiftedReleaseMs) &&
        (!Number.isFinite(originalReleaseMs) || shiftedReleaseMs > originalReleaseMs);

    if (!shouldShiftRelease && nextName === originalName) {
        return test;
    }

    const nextReleaseDate = shouldShiftRelease ? shiftedReleaseIso : test.release_date;
    const nextLocked =
        shouldShiftRelease && !bypassScheduleLock
            ? shiftedReleaseMs > nowMs
            : test.is_upcoming_locked;

    return {
        ...test,
        name: nextName,
        release_date: nextReleaseDate,
        is_upcoming_locked: nextLocked,
    };
}

/**
 * Extracts a test's canonical `YYYY-MM-DD` schedule date in `Asia/Kolkata`,
 * preferring `release_date` and falling back to `(DD Mon [YYYY])` inside `name`.
 */
export function extractTestScheduleIsoDate(
    test: { release_date?: string | null; name?: string | null } | null | undefined,
    fallbackYear = 2026
): string | null {
    if (!test || typeof test !== 'object') return null;

    if (test.release_date) {
        const parsedMs = Date.parse(String(test.release_date));
        if (Number.isFinite(parsedMs)) {
            return toIstIsoDate(parsedMs);
        }
    }

    const name = typeof test.name === 'string' ? test.name : '';
    const match = NAME_DATE_REGEX.exec(name);
    if (match) {
        const dd = String(match[1]).padStart(2, '0');
        const monKey = match[2].toLowerCase().slice(0, 3);
        const mm = MONTH_NAME_TO_INDEX[monKey];
        if (mm) {
            const yyyy = match[3] ? Number(match[3]) : monKey === 'jan' || monKey === 'feb' ? fallbackYear + 1 : fallbackYear;
            return `${yyyy}-${mm}-${dd}`;
        }
    }

    return null;
}

/**
 * Builds a sequential 60-study-day horizontal schedule anchored at Day 1 (`2026-12-22` IST
 * by default for BPSC TRE 4.0 dual-track schedules).
 *
 * When `skipWeekends` is enabled (default `true`), every Saturday and Sunday becomes an
 * inline Revision & Backlog Clearance off-day slot, and planned study days (`Day 1..Day 60`)
 * shift forward consecutively across Monday–Friday slots without skipping any test day.
 */
export function buildExpertMockDaySchedule<
    T extends {
        track_key?: string | null;
        schedule_day?: number | null;
        name?: string | null;
        description?: string | null;
        release_date?: string | null;
        is_upcoming_locked?: boolean;
    },
>(
    tests: T[],
    options?: {
        anchorIsoDate?: string;
        totalDays?: number;
        nowMs?: number;
        bypassScheduleLock?: boolean;
        skipWeekends?: boolean;
    }
): ExpertMockDaySchedule<T> {
    const totalDays = options?.totalDays ?? DEFAULT_SCHEDULE_DAYS;
    const anchorIsoDate = options?.anchorIsoDate ?? DAY_ONE_IST_FALLBACK;
    const nowMs = options?.nowMs ?? Date.now();
    const bypass = Boolean(options?.bypassScheduleLock);
    const skipWeekends = options?.skipWeekends ?? true;
    const todayIso = toIstIsoDate(nowMs);

    const hasTrackVariety = buildExpertMockTrackBuckets(tests, {
        bypassScheduleLock: bypass,
        nowMs,
    }).showRail;

    const bucketsByDay = new Map<number, T[]>();
    let scheduledTestCount = 0;

    for (const test of tests) {
        let dayNumber = 0;
        const explicitDay = Number(test.schedule_day);
        if (Number.isInteger(explicitDay) && explicitDay >= 1 && explicitDay <= totalDays) {
            dayNumber = explicitDay;
        } else {
            const iso = extractTestScheduleIsoDate(test);
            if (!iso) continue;
            dayNumber = diffDaysIso(anchorIsoDate, iso) + 1;
        }
        if (dayNumber < 1 || dayNumber > totalDays) continue;

        scheduledTestCount += 1;
        const list = bucketsByDay.get(dayNumber) ?? [];
        list.push(test);
        bucketsByDay.set(dayNumber, list);
    }

    const showDayView = hasTrackVariety && scheduledTestCount > 0;
    if (!showDayView) {
        return {
            showDayView: false,
            anchorIsoDate,
            totalDays,
            skipWeekends,
            todayDayNumber: 1,
            todayOffDayIsoDate: null,
            defaultSlotKey: '1',
            isTodayInWindow: false,
            days: [],
            offDays: [],
            timelineSlots: [],
            dayByIsoDate: new Map(),
            slotByTest: new WeakMap(),
            scheduledTestCount: 0,
        };
    }

    const dayByIsoDate = new Map<string, number>();
    const slotByTest = new WeakMap<object, ExpertMockDaySlot<T>>();
    const days: Array<ExpertMockDaySlot<T>> = [];
    const offDays: ExpertMockOffDaySlot[] = [];
    const timelineSlots: Array<ExpertMockTimelineSlot<T>> = [];

    let studyDayCount = 0;
    let weekNumber = 1;
    let currentWeekStudyDays: number[] = [];
    let pendingWeekendSlots: ExpertMockOffDaySlot[] = [];
    let cursorOffset = 0;
    let todayOffDayIsoDate: string | null = null;
    let matchedTodayStudyDay: number | null = null;
    let firstStudyDayAfterToday: number | null = null;
    const maxCalendarGuard = totalDays * 3 + 14;

    while (studyDayCount < totalDays && cursorOffset < maxCalendarGuard) {
        const isoDate = addDaysToIsoDate(anchorIsoDate, cursorOffset);
        cursorOffset += 1;

        const dayMiddayMs = Date.parse(`${isoDate}T12:00:00+05:30`);
        const dow = getIsoDayOfWeekIst(isoDate);
        const isWeekend = skipWeekends && (dow === 6 || dow === 0);

        if (isWeekend) {
            const offDaySlot: ExpertMockOffDaySlot = {
                slotKey: isoDate,
                isWeekendOff: true,
                dayNumber: null,
                offDayKind: dow === 6 ? 'saturday' : 'sunday',
                weekNumber,
                isoDate,
                shortDateLabel: IST_SHORT_DATE_FORMATTER.format(new Date(dayMiddayMs)),
                fullDateLabel: IST_FULL_DATE_FORMATTER.format(new Date(dayMiddayMs)),
                weekdayLabel: IST_WEEKDAY_FORMATTER.format(new Date(dayMiddayMs)),
                isToday: isoDate === todayIso,
                isPast: isoDate < todayIso,
                isFuture: isoDate > todayIso,
                coveredStudyDays: [...currentWeekStudyDays],
                nextStudyDayNumber: studyDayCount + 1 <= totalDays ? studyDayCount + 1 : null,
                nextStudyDateLabel: null,
            };

            if (isoDate === todayIso) {
                todayOffDayIsoDate = isoDate;
            }

            offDays.push(offDaySlot);
            timelineSlots.push(offDaySlot);
            pendingWeekendSlots.push(offDaySlot);

            if (dow === 0) {
                // Start fresh study week after Sunday
                if (currentWeekStudyDays.length > 0) {
                    weekNumber += 1;
                    currentWeekStudyDays = [];
                }
            }
            continue;
        }

        studyDayCount += 1;
        currentWeekStudyDays.push(studyDayCount);
        const shortDateLabel = IST_SHORT_DATE_FORMATTER.format(new Date(dayMiddayMs));

        if (pendingWeekendSlots.length > 0) {
            for (const wSlot of pendingWeekendSlots) {
                wSlot.nextStudyDayNumber = studyDayCount;
                wSlot.nextStudyDateLabel = shortDateLabel;
            }
            pendingWeekendSlots = [];
        }

        if (isoDate === todayIso) {
            matchedTodayStudyDay = studyDayCount;
        } else if (isoDate > todayIso && firstStudyDayAfterToday === null) {
            firstStudyDayAfterToday = studyDayCount;
        }

        const rawTests = bucketsByDay.get(studyDayCount) ?? [];
        // Keep a consistent sectional reading order inside each unified day view
        const orderedTests = [...rawTests].sort((a, b) => {
            const ta = detectExpertMockTrack(a);
            const tb = detectExpertMockTrack(b);
            const oa = ta ? EXPERT_MOCK_TRACK_CATALOG[ta].order : 99;
            const ob = tb ? EXPERT_MOCK_TRACK_CATALOG[tb].order : 99;
            return oa - ob;
        });

        const shiftedReleaseMs = Date.parse(`${isoDate}T00:00:00+05:30`);
        let unlockedCount = 0;
        for (const t of orderedTests) {
            const originalIso = extractTestScheduleIsoDate(t);
            const releaseMs =
                originalIso && originalIso !== isoDate && Number.isFinite(shiftedReleaseMs)
                    ? Math.max(
                          shiftedReleaseMs,
                          t.release_date ? Date.parse(String(t.release_date)) : shiftedReleaseMs
                      )
                    : t.release_date
                      ? Date.parse(String(t.release_date))
                      : NaN;
            const isLocked =
                !bypass &&
                (originalIso && originalIso !== isoDate && Number.isFinite(releaseMs)
                    ? releaseMs > nowMs
                    : Boolean(t.is_upcoming_locked) ||
                      (Number.isFinite(releaseMs) && releaseMs > nowMs));
            if (!isLocked) unlockedCount += 1;
        }

        const daySlot: ExpertMockDaySlot<T> = {
            slotKey: String(studyDayCount),
            isWeekendOff: false,
            dayNumber: studyDayCount,
            weekNumber,
            isoDate,
            shortDateLabel,
            fullDateLabel: IST_FULL_DATE_FORMATTER.format(new Date(dayMiddayMs)),
            weekdayLabel: IST_WEEKDAY_FORMATTER.format(new Date(dayMiddayMs)),
            isToday: isoDate === todayIso,
            isPast: isoDate < todayIso,
            isFuture: isoDate > todayIso,
            tests: orderedTests,
            totalCount: orderedTests.length,
            unlockedCount,
        };

        for (const t of orderedTests) {
            if (t && typeof t === 'object') {
                slotByTest.set(t, daySlot);
            }
        }

        dayByIsoDate.set(isoDate, studyDayCount);
        days.push(daySlot);
        timelineSlots.push(daySlot);
    }

    const lastIsoDate =
        timelineSlots.length > 0 ? timelineSlots[timelineSlots.length - 1].isoDate : anchorIsoDate;
    const isTodayInWindow = todayIso >= anchorIsoDate && todayIso <= lastIsoDate;
    const todayDayNumber =
        matchedTodayStudyDay ??
        firstStudyDayAfterToday ??
        (todayIso < anchorIsoDate ? 1 : totalDays);
    const defaultSlotKey = todayOffDayIsoDate ?? String(todayDayNumber);

    return {
        showDayView: true,
        anchorIsoDate,
        totalDays,
        skipWeekends,
        todayDayNumber,
        todayOffDayIsoDate,
        defaultSlotKey,
        isTodayInWindow,
        days,
        offDays,
        timelineSlots,
        dayByIsoDate,
        slotByTest,
        scheduledTestCount,
    };
}

