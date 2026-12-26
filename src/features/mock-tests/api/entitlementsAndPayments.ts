import { supabase } from '@/lib/supabase';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { db } from '@/lib/db';
import {
    CoursePaymentRequestResult,
    MOCK_ENTITLEMENTS_IDB_PREFIX,
    MOCK_ENTITLEMENTS_STORAGE_PREFIX,
    MOCK_RECEIPTS_IDB_PREFIX,
    MOCK_RECEIPTS_STORAGE_PREFIX,
    MOCK_SWR_STALE_TIMES_MS,
    MockTestAccessResolution,
    UserCourseEntitlementItem,
    UserPaymentReceiptItem,
    emitMockCacheInvalidatedEvent,
    getCachedUserCourseEntitlementsMeta,
    getCachedUserPurchaseReceiptsMeta,
    invalidateCoursePurchaseCaches,
    isMockCacheFresh,
    isMockSeriesPaid,
    lastEntitlementReconcileAt,
    memoryEntitlementsCache,
    memoryReceiptsCache,
    normalizeCourseType,
    normalizeIncludedSeriesIds,
    readCachedBundleItemsMapSnapshot,
    safeReadLocalStorage,
    safeWriteLocalStorage,
    sanitizeTargetRoute,
} from './mockCacheAndSync';
import { fetchBundleItemsBySeriesMapSafe } from './catalogAndBundles';

const inFlightEntitlementsRequests = new Map<string, Promise<UserCourseEntitlementItem[]>>();
const inFlightReceiptsRequests = new Map<string, Promise<UserPaymentReceiptItem[]>>();
const inFlightEntitlementReconcile = new Map<
    string,
    Promise<{
        changed: boolean;
        entitlements: UserCourseEntitlementItem[];
        receipts: UserPaymentReceiptItem[];
    }>
>();

export const resolveEffectiveSeriesEntitlement = (
    seriesId: string,
    entitlements?: UserCourseEntitlementItem[] | null,
    nowMs: number = Date.now()
): UserCourseEntitlementItem | null => {
    const cleanSeriesId = String(seriesId ?? '').trim();
    const activeMatches: Array<{ ent: UserCourseEntitlementItem; isDirect: boolean; validMs: number }> = [];

    for (const ent of entitlements || []) {
        if (!ent || ent.status !== 'active') continue;
        const validMs = Date.parse(String(ent.valid_until ?? ''));
        if (!Number.isFinite(validMs) || validMs <= nowMs) continue;

        const entSeriesId = String(ent.series_id ?? '').trim();
        const isDirect = cleanSeriesId !== '' && entSeriesId === cleanSeriesId;
        const includedIds = Array.isArray(ent.included_series_ids) ? ent.included_series_ids : [];
        const isBundleChild =
            ent.course_type === 'bundle' &&
            cleanSeriesId !== '' &&
            includedIds.includes(cleanSeriesId);
        const isLegacyWildcardBundle =
            ent.course_type === 'bundle' &&
            entSeriesId === '' &&
            includedIds.length === 0;

        if (isDirect || isBundleChild || isLegacyWildcardBundle) {
            activeMatches.push({ ent, isDirect, validMs });
        }
    }

    if (activeMatches.length === 0) return null;
    activeMatches.sort((a, b) => {
        if (a.isDirect !== b.isDirect) return a.isDirect ? -1 : 1;
        return b.validMs - a.validMs;
    });
    return activeMatches[0].ent;
};

export const resolveMockTestAccess = (params: {
    test: any;
    series?: any;
    entitlements?: UserCourseEntitlementItem[] | null;
    orderedSeriesTests?: any[] | null;
    nowMs?: number;
}): MockTestAccessResolution => {
    const nowMs = params.nowMs ?? Date.now();
    const test = params.test;
    const seriesObj =
        params.series ??
        test?.[DB_TABLES.MOCK.SERIES] ??
        test?.mock_series ??
        test?.test_series ??
        null;

    const rawPrice = seriesObj?.price_inr ?? test?.series_price_inr ?? 0;
    const priceInr = Number.isFinite(Number(rawPrice)) ? Math.max(0, Math.round(Number(rawPrice))) : 0;
    const rawMrp = seriesObj?.mrp_inr ?? null;
    const mrpInr =
        rawMrp !== null && rawMrp !== undefined && Number.isFinite(Number(rawMrp))
            ? Math.max(priceInr, Math.round(Number(rawMrp)))
            : null;
    const rawValidity = seriesObj?.validity_days ?? 365;
    const validityDays = Number.isFinite(Number(rawValidity))
        ? Math.min(3650, Math.max(1, Math.round(Number(rawValidity))))
        : 365;
    const rawDemoCount = seriesObj?.free_demo_count ?? 1;
    const freeDemoCount = Number.isFinite(Number(rawDemoCount))
        ? Math.min(50, Math.max(0, Math.round(Number(rawDemoCount))))
        : 1;

    const isPaidSeries = seriesObj
        ? isMockSeriesPaid(seriesObj)
        : test?.series_is_premium !== undefined || test?.series_price_inr !== undefined
          ? Boolean(test?.series_is_premium) || Number(test?.series_price_inr ?? 0) > 0
          : test?.is_free !== undefined
            ? !Boolean(test?.is_free)
            : true;

    const targetSeriesId = String(seriesObj?.id ?? test?.series_id ?? '').trim();

    const activeEntitlement = resolveEffectiveSeriesEntitlement(
        targetSeriesId,
        params.entitlements,
        nowMs
    );

    let isDemoByOrder = false;
    if (Array.isArray(params.orderedSeriesTests) && freeDemoCount > 0 && test?.id) {
        const sorted = [...params.orderedSeriesTests]
            .filter((item) => item && item.is_published !== false)
            .sort((a, b) => {
                const orderDiff = Number(a.display_order ?? 0) - Number(b.display_order ?? 0);
                if (orderDiff !== 0) return orderDiff;
                const aTime = a.created_at ? Date.parse(String(a.created_at)) : 0;
                const bTime = b.created_at ? Date.parse(String(b.created_at)) : 0;
                return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
            });
        const idx = sorted.findIndex((item) => String(item.id) === String(test.id));
        isDemoByOrder = idx >= 0 && idx < freeDemoCount;
    }

    const isFreeDemo = Boolean(test?.is_free_demo) || isDemoByOrder;

    if (!isPaidSeries) {
        return {
            unlocked: true,
            reason: 'free_series',
            isPaidSeries: false,
            isFreeDemo: false,
            hasActiveEntitlement: Boolean(activeEntitlement),
            priceInr: 0,
            mrpInr: null,
            validityDays,
            validUntil: activeEntitlement?.valid_until ?? null,
            freeDemoCount,
        };
    }

    if (activeEntitlement) {
        return {
            unlocked: true,
            reason: 'entitled',
            isPaidSeries: true,
            isFreeDemo,
            hasActiveEntitlement: true,
            priceInr,
            mrpInr,
            validityDays,
            validUntil: activeEntitlement.valid_until,
            freeDemoCount,
        };
    }

    if (isFreeDemo) {
        return {
            unlocked: true,
            reason: 'free_demo',
            isPaidSeries: true,
            isFreeDemo: true,
            hasActiveEntitlement: false,
            priceInr,
            mrpInr,
            validityDays,
            validUntil: null,
            freeDemoCount,
        };
    }

    return {
        unlocked: false,
        reason: 'locked_paid',
        isPaidSeries: true,
        isFreeDemo: false,
        hasActiveEntitlement: false,
        priceInr,
        mrpInr,
        validityDays,
        validUntil: null,
        freeDemoCount,
    };
};

const sanitizeEntitlementRow = (row: any): UserCourseEntitlementItem | null => {
    if (!row || !row.id) return null;
    const embeddedSeries = row[DB_TABLES.MOCK.SERIES] ?? row.mock_series ?? null;
    const resolvedSeriesName =
        String(embeddedSeries?.name ?? row.series_name ?? '').trim() || null;
    const statusRaw = String(row.status ?? 'active');
    const status: UserCourseEntitlementItem['status'] =
        statusRaw === 'pending' || statusRaw === 'expired' || statusRaw === 'revoked'
            ? statusRaw
            : 'active';
    const includedFromEmbedded = normalizeIncludedSeriesIds(embeddedSeries);
    const includedFromRow = normalizeIncludedSeriesIds(row);
    const includedSeriesIds =
        includedFromRow.length > 0 ? includedFromRow : includedFromEmbedded;
    return {
        id: String(row.id),
        user_id: String(row.user_id ?? ''),
        student_id_snapshot: String(row.student_id_snapshot ?? ''),
        series_id: String(row.series_id ?? ''),
        series_name: resolvedSeriesName,
        course_type: normalizeCourseType(row.course_type),
        target_route: sanitizeTargetRoute(row.target_route ?? embeddedSeries?.target_route),
        included_series_ids: includedSeriesIds,
        payment_id: row.payment_id ? String(row.payment_id) : null,
        status,
        starts_at: String(row.starts_at ?? row.created_at ?? ''),
        valid_until: String(row.valid_until ?? ''),
        created_at: String(row.created_at ?? ''),
        updated_at: String(row.updated_at ?? row.created_at ?? ''),
    };
};

const sanitizeReceiptRow = (row: any): UserPaymentReceiptItem | null => {
    if (!row || !row.id) return null;
    const embeddedSeries = row[DB_TABLES.MOCK.SERIES] ?? row.mock_series ?? null;
    const seriesName =
        String(embeddedSeries?.name ?? '').trim() ||
        String(row.plan_purchased ?? '').trim() ||
        'MindFlow Course';
    const orderCode =
        String(row.order_code ?? '').trim() ||
        String(row.razorpay_order_id ?? '').trim() ||
        String(row.razorpay_payment_id ?? '').trim() ||
        `ORD-${String(row.id).slice(0, 8).toUpperCase()}`;
    const methodRaw = String(row.payment_method ?? 'upi_manual');
    const paymentMethod: UserPaymentReceiptItem['payment_method'] =
        methodRaw === 'admin_grant' || methodRaw === 'razorpay' ? methodRaw : 'upi_manual';
    const rawAmount = row.amount != null ? Number(row.amount) : 0;

    return {
        id: String(row.id),
        user_id: String(row.user_id ?? ''),
        order_code: orderCode,
        razorpay_order_id: row.razorpay_order_id ? String(row.razorpay_order_id) : null,
        razorpay_payment_id: row.razorpay_payment_id ? String(row.razorpay_payment_id) : null,
        amount_inr: Number.isFinite(rawAmount) ? Math.max(0, Math.round(rawAmount)) : 0,
        currency: String(row.currency ?? 'INR'),
        status: String(row.status ?? 'pending_verification'),
        plan_purchased: String(row.plan_purchased ?? seriesName),
        series_id: row.series_id ? String(row.series_id) : null,
        series_name: seriesName,
        course_type: normalizeCourseType(row.course_type),
        target_route:
            sanitizeTargetRoute(row.target_route) ??
            sanitizeTargetRoute(embeddedSeries?.target_route) ??
            (row.series_id ? `/mcqs/test-series/series/${String(row.series_id)}` : null),
        validity_days:
            row.validity_days != null && Number.isFinite(Number(row.validity_days))
                ? Number(row.validity_days)
                : null,
        valid_until: row.valid_until ? String(row.valid_until) : null,
        payment_method: paymentMethod,
        upi_reference: row.upi_reference ? String(row.upi_reference) : null,
        student_id_snapshot: row.student_id_snapshot ? String(row.student_id_snapshot) : null,
        admin_note: row.admin_note ? String(row.admin_note) : null,
        created_at: String(row.created_at ?? ''),
    };
};

export const getCachedUserCourseEntitlementsSnapshot = (
    userId?: string | null
): UserCourseEntitlementItem[] | null => {
    const trimmed = userId ? String(userId).trim() : '';
    if (!trimmed) return null;

    const mem = memoryEntitlementsCache.get(trimmed);
    if (mem) return mem.entitlements;

    const stored = safeReadLocalStorage<{
        entitlements: UserCourseEntitlementItem[];
        fetchedAt: number;
    }>(`${MOCK_ENTITLEMENTS_STORAGE_PREFIX}${trimmed}`);
    if (stored && Array.isArray(stored.entitlements)) {
        memoryEntitlementsCache.set(trimmed, stored);
        return stored.entitlements;
    }

    return null;
};

export const readUserCourseEntitlementsIndexedDBCache = async (
    userId?: string | null
): Promise<UserCourseEntitlementItem[] | null> => {
    const trimmed = userId ? String(userId).trim() : '';
    if (!trimmed) return null;

    const syncSnapshot = getCachedUserCourseEntitlementsSnapshot(trimmed);
    if (syncSnapshot) return syncSnapshot;

    try {
        const entry = await db.getCacheEntry<{
            entitlements: UserCourseEntitlementItem[];
            fetchedAt: number;
        }>(`${MOCK_ENTITLEMENTS_IDB_PREFIX}${trimmed}`);
        if (entry?.data && Array.isArray(entry.data.entitlements)) {
            memoryEntitlementsCache.set(trimmed, entry.data);
            safeWriteLocalStorage(`${MOCK_ENTITLEMENTS_STORAGE_PREFIX}${trimmed}`, entry.data);
            return entry.data.entitlements;
        }
    } catch {
        // Ignore IDB errors
    }

    return null;
};

export const fetchUserCourseEntitlements = async (
    userId: string,
    options?: { forceRefresh?: boolean }
): Promise<UserCourseEntitlementItem[]> => {
    const trimmed = String(userId ?? '').trim();
    if (!trimmed) return [];

    if (!options?.forceRefresh) {
        const meta = getCachedUserCourseEntitlementsMeta(trimmed);
        if (meta && isMockCacheFresh(meta.fetchedAt, MOCK_SWR_STALE_TIMES_MS.ENTITLEMENTS)) {
            return meta.entitlements;
        }
        try {
            const idbEntry = await db.getCacheEntry<{
                entitlements: UserCourseEntitlementItem[];
                fetchedAt: number;
            }>(`${MOCK_ENTITLEMENTS_IDB_PREFIX}${trimmed}`);
            if (
                idbEntry?.data &&
                Array.isArray(idbEntry.data.entitlements) &&
                isMockCacheFresh(idbEntry.data.fetchedAt, MOCK_SWR_STALE_TIMES_MS.ENTITLEMENTS)
            ) {
                memoryEntitlementsCache.set(trimmed, idbEntry.data);
                safeWriteLocalStorage(`${MOCK_ENTITLEMENTS_STORAGE_PREFIX}${trimmed}`, idbEntry.data);
                return idbEntry.data.entitlements;
            }
        } catch {
            // Ignore IndexedDB unavailability
        }
    }

    if (
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        typeof (supabase as any)?.from !== 'function'
    ) {
        return (
            getCachedUserCourseEntitlementsSnapshot(trimmed) ??
            (await readUserCourseEntitlementsIndexedDBCache(trimmed)) ??
            []
        );
    }

    const reqKey = `${trimmed}:${options?.forceRefresh ? 'force' : 'swr'}`;
    const existingInFlight = inFlightEntitlementsRequests.get(reqKey);
    if (existingInFlight) {
        return existingInFlight;
    }

    let trackedPromise!: Promise<UserCourseEntitlementItem[]>;
    const requestPromise = (async () => {
        try {
            const previousCached =
                getCachedUserCourseEntitlementsSnapshot(trimmed) ??
                (await readUserCourseEntitlementsIndexedDBCache(trimmed)) ??
                [];

            const { data, error } = await supabase
                .from(DB_TABLES.BILLING.ENTITLEMENTS)
                .select(`*, ${DB_TABLES.MOCK.SERIES}(id, name, target_route, course_type)`)
                .eq('user_id', trimmed)
                .order('valid_until', { ascending: false });

            if (error) throw error;

            const rawEntitlements = (data || [])
                .map(sanitizeEntitlementRow)
                .filter((item): item is UserCourseEntitlementItem => item !== null);

            const bundleSeriesIds = Array.from(
                new Set(
                    rawEntitlements
                        .filter((ent) => ent.course_type === 'bundle' && Boolean(ent.series_id))
                        .map((ent) => ent.series_id)
                )
            );
            const bundleItemsMap =
                bundleSeriesIds.length > 0
                    ? await fetchBundleItemsBySeriesMapSafe(bundleSeriesIds)
                    : {};
            const cachedBundleMap =
                bundleSeriesIds.length > 0 ? readCachedBundleItemsMapSnapshot() : {};

            const entitlements = rawEntitlements.map((ent) => {
                if (ent.course_type !== 'bundle' || !ent.series_id) return ent;
                const mappedChildren = bundleItemsMap[ent.series_id];
                if (Array.isArray(mappedChildren) && mappedChildren.length > 0) {
                    return {
                        ...ent,
                        included_series_ids: mappedChildren,
                    };
                }
                if (Array.isArray(ent.included_series_ids) && ent.included_series_ids.length > 0) {
                    return ent;
                }
                const prevMatch = previousCached.find(
                    (prev) =>
                        prev.series_id === ent.series_id &&
                        Array.isArray(prev.included_series_ids) &&
                        prev.included_series_ids.length > 0
                );
                const catalogFallback = cachedBundleMap[ent.series_id];
                const fallbackChildren =
                    prevMatch?.included_series_ids ??
                    (Array.isArray(catalogFallback) && catalogFallback.length > 0
                        ? catalogFallback
                        : []);
                return fallbackChildren.length > 0
                    ? { ...ent, included_series_ids: fallbackChildren }
                    : ent;
            });

            const payload = { entitlements, fetchedAt: Date.now() };
            memoryEntitlementsCache.set(trimmed, payload);
            safeWriteLocalStorage(`${MOCK_ENTITLEMENTS_STORAGE_PREFIX}${trimmed}`, payload);
            db.setCacheEntry(`${MOCK_ENTITLEMENTS_IDB_PREFIX}${trimmed}`, payload).catch(() => {});

            return entitlements;
        } catch (err) {
            const fallback =
                getCachedUserCourseEntitlementsSnapshot(trimmed) ??
                (await readUserCourseEntitlementsIndexedDBCache(trimmed));
            if (fallback !== null) {
                return fallback;
            }
            throw err;
        }
    })();

    trackedPromise = requestPromise.finally(() => {
        if (inFlightEntitlementsRequests.get(reqKey) === trackedPromise) {
            inFlightEntitlementsRequests.delete(reqKey);
        }
    });

    inFlightEntitlementsRequests.set(reqKey, trackedPromise);
    return trackedPromise;
};

export const getCachedUserPurchaseReceiptsSnapshot = (
    userId?: string | null
): UserPaymentReceiptItem[] | null => {
    const trimmed = userId ? String(userId).trim() : '';
    if (!trimmed) return null;

    const mem = memoryReceiptsCache.get(trimmed);
    if (mem) return mem.receipts;

    const stored = safeReadLocalStorage<{
        receipts: UserPaymentReceiptItem[];
        fetchedAt: number;
    }>(`${MOCK_RECEIPTS_STORAGE_PREFIX}${trimmed}`);
    if (stored && Array.isArray(stored.receipts)) {
        memoryReceiptsCache.set(trimmed, stored);
        return stored.receipts;
    }

    return null;
};

export const readUserPurchaseReceiptsIndexedDBCache = async (
    userId?: string | null
): Promise<UserPaymentReceiptItem[] | null> => {
    const trimmed = userId ? String(userId).trim() : '';
    if (!trimmed) return null;

    const syncSnapshot = getCachedUserPurchaseReceiptsSnapshot(trimmed);
    if (syncSnapshot) return syncSnapshot;

    try {
        const entry = await db.getCacheEntry<{
            receipts: UserPaymentReceiptItem[];
            fetchedAt: number;
        }>(`${MOCK_RECEIPTS_IDB_PREFIX}${trimmed}`);
        if (entry?.data && Array.isArray(entry.data.receipts)) {
            memoryReceiptsCache.set(trimmed, entry.data);
            safeWriteLocalStorage(`${MOCK_RECEIPTS_STORAGE_PREFIX}${trimmed}`, entry.data);
            return entry.data.receipts;
        }
    } catch {
        // Ignore IDB errors
    }

    return null;
};

export const fetchUserPurchaseReceipts = async (
    userId: string,
    options?: { forceRefresh?: boolean }
): Promise<UserPaymentReceiptItem[]> => {
    const trimmed = String(userId ?? '').trim();
    if (!trimmed) return [];

    if (!options?.forceRefresh) {
        const meta = getCachedUserPurchaseReceiptsMeta(trimmed);
        if (meta && isMockCacheFresh(meta.fetchedAt, MOCK_SWR_STALE_TIMES_MS.RECEIPTS)) {
            return meta.receipts;
        }
        try {
            const idbEntry = await db.getCacheEntry<{
                receipts: UserPaymentReceiptItem[];
                fetchedAt: number;
            }>(`${MOCK_RECEIPTS_IDB_PREFIX}${trimmed}`);
            if (
                idbEntry?.data &&
                Array.isArray(idbEntry.data.receipts) &&
                isMockCacheFresh(idbEntry.data.fetchedAt, MOCK_SWR_STALE_TIMES_MS.RECEIPTS)
            ) {
                memoryReceiptsCache.set(trimmed, idbEntry.data);
                safeWriteLocalStorage(`${MOCK_RECEIPTS_STORAGE_PREFIX}${trimmed}`, idbEntry.data);
                return idbEntry.data.receipts;
            }
        } catch {
            // Ignore IndexedDB unavailability
        }
    }

    if (
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        typeof (supabase as any)?.from !== 'function'
    ) {
        return (
            getCachedUserPurchaseReceiptsSnapshot(trimmed) ??
            (await readUserPurchaseReceiptsIndexedDBCache(trimmed)) ??
            []
        );
    }

    const reqKey = `${trimmed}:${options?.forceRefresh ? 'force' : 'swr'}`;
    const existingInFlight = inFlightReceiptsRequests.get(reqKey);
    if (existingInFlight) {
        return existingInFlight;
    }

    let trackedPromise!: Promise<UserPaymentReceiptItem[]>;
    const requestPromise = (async () => {
        try {
            const { data, error } = await supabase
                .from(DB_TABLES.BILLING.PAYMENTS)
                .select(
                    `id, user_id, created_at, order_code, razorpay_order_id, razorpay_payment_id, amount, currency, status, plan_purchased, series_id, course_type, target_route, validity_days, valid_until, payment_method, upi_reference, student_id_snapshot, admin_note, ${DB_TABLES.MOCK.SERIES}(id, name, slug, target_route)`
                )
                .eq('user_id', trimmed)
                .order('created_at', { ascending: false });

            if (error) throw error;

            const receipts = (data || [])
                .map(sanitizeReceiptRow)
                .filter((item): item is UserPaymentReceiptItem => item !== null)
                .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

            const payload = { receipts, fetchedAt: Date.now() };
            memoryReceiptsCache.set(trimmed, payload);
            safeWriteLocalStorage(`${MOCK_RECEIPTS_STORAGE_PREFIX}${trimmed}`, payload);
            db.setCacheEntry(`${MOCK_RECEIPTS_IDB_PREFIX}${trimmed}`, payload).catch(() => {});

            return receipts;
        } catch (err) {
            const fallback =
                getCachedUserPurchaseReceiptsSnapshot(trimmed) ??
                (await readUserPurchaseReceiptsIndexedDBCache(trimmed));
            if (fallback !== null) {
                return fallback;
            }
            throw err;
        }
    })();

    trackedPromise = requestPromise.finally(() => {
        if (inFlightReceiptsRequests.get(reqKey) === trackedPromise) {
            inFlightReceiptsRequests.delete(reqKey);
        }
    });

    inFlightReceiptsRequests.set(reqKey, trackedPromise);
    return trackedPromise;
};

const computeEntitlementsFingerprint = (list: UserCourseEntitlementItem[]): string =>
    list
        .map(
            (e) =>
                `${e.id}|${e.series_id}|${e.status}|${e.valid_until}|${(e.included_series_ids || []).join(',')}`
        )
        .sort()
        .join(';');

const computeReceiptsFingerprint = (list: UserPaymentReceiptItem[]): string =>
    list
        .map((r) => `${r.id}|${r.status}|${r.valid_until ?? ''}|${r.order_code}`)
        .sort()
        .join(';');

export const reconcileCourseEntitlementsOnReconnect = async (
    userId: string,
    options?: {
        reason?: 'online' | 'visibility' | 'manual';
        forceRefresh?: boolean;
        minIntervalMs?: number;
    }
): Promise<{
    changed: boolean;
    entitlements: UserCourseEntitlementItem[];
    receipts: UserPaymentReceiptItem[];
}> => {
    const trimmed = String(userId ?? '').trim();
    if (!trimmed) {
        return { changed: false, entitlements: [], receipts: [] };
    }

    if (
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        typeof (supabase as any)?.from !== 'function'
    ) {
        const [cachedEnt, cachedRec] = await Promise.all([
            readUserCourseEntitlementsIndexedDBCache(trimmed),
            readUserPurchaseReceiptsIndexedDBCache(trimmed),
        ]);
        return {
            changed: false,
            entitlements: cachedEnt ?? [],
            receipts: cachedRec ?? [],
        };
    }

    const existingReconcile = inFlightEntitlementReconcile.get(trimmed);
    if (existingReconcile) {
        return existingReconcile;
    }

    let trackedPromise!: Promise<{
        changed: boolean;
        entitlements: UserCourseEntitlementItem[];
        receipts: UserPaymentReceiptItem[];
    }>;
    const reconcilePromise = (async () => {
        const reason = options?.reason ?? 'online';
            const minIntervalMs =
                options?.minIntervalMs ?? (reason === 'visibility' ? 15_000 : 5_000);
            const nowMs = Date.now();
            const lastAt = lastEntitlementReconcileAt.get(trimmed) ?? 0;

            let entMeta = getCachedUserCourseEntitlementsMeta(trimmed);
            let recMeta = getCachedUserPurchaseReceiptsMeta(trimmed);

            if (!entMeta) {
                const idbEnt = await readUserCourseEntitlementsIndexedDBCache(trimmed);
                if (idbEnt !== null) {
                    entMeta = getCachedUserCourseEntitlementsMeta(trimmed);
                }
            }
            if (!recMeta) {
                const idbRec = await readUserPurchaseReceiptsIndexedDBCache(trimmed);
                if (idbRec !== null) {
                    recMeta = getCachedUserPurchaseReceiptsMeta(trimmed);
                }
            }

            const prevEnt = entMeta?.entitlements ?? [];
            const prevRec = recMeta?.receipts ?? [];

            if (!options?.forceRefresh && lastAt > 0 && nowMs - lastAt < minIntervalMs) {
                return { changed: false, entitlements: prevEnt, receipts: prevRec };
            }

            const hasPendingReceipts = prevRec.some((r) => {
                const st = String(r.status ?? '').toLowerCase();
                return st === 'pending_verification' || st === 'pending';
            });
            const hasNewlyExpiredEntitlement = prevEnt.some((e) => {
                if (e.status !== 'active') return false;
                const endMs = Date.parse(String(e.valid_until ?? ''));
                return Number.isFinite(endMs) && endMs <= nowMs;
            });
            const entStale =
                !entMeta ||
                !isMockCacheFresh(entMeta.fetchedAt, MOCK_SWR_STALE_TIMES_MS.ENTITLEMENTS, nowMs);
            const recStale =
                !recMeta ||
                !isMockCacheFresh(recMeta.fetchedAt, MOCK_SWR_STALE_TIMES_MS.RECEIPTS, nowMs);

            const needsRefresh =
                Boolean(options?.forceRefresh) ||
                reason === 'online' ||
                entStale ||
                recStale ||
                hasPendingReceipts ||
                hasNewlyExpiredEntitlement;

            if (!needsRefresh) {
                return { changed: false, entitlements: prevEnt, receipts: prevRec };
            }

            const prevEntFp = computeEntitlementsFingerprint(prevEnt);
            const prevRecFp = computeReceiptsFingerprint(prevRec);

            const [entRes, recRes] = await Promise.allSettled([
                fetchUserCourseEntitlements(trimmed, { forceRefresh: true }),
                fetchUserPurchaseReceipts(trimmed, { forceRefresh: true }),
            ]);

            if (entRes.status === 'fulfilled' || recRes.status === 'fulfilled') {
                lastEntitlementReconcileAt.set(trimmed, Date.now());
            }

            const nextEnt = entRes.status === 'fulfilled' ? entRes.value : prevEnt;
            const nextRec = recRes.status === 'fulfilled' ? recRes.value : prevRec;

            const changed =
                computeEntitlementsFingerprint(nextEnt) !== prevEntFp ||
                computeReceiptsFingerprint(nextRec) !== prevRecFp;

            if (changed) {
                emitMockCacheInvalidatedEvent({ scope: 'entitlements', userId: trimmed });
            }

            return {
                changed,
                entitlements: nextEnt,
                receipts: nextRec,
            };
    })();

    trackedPromise = reconcilePromise.finally(() => {
        if (inFlightEntitlementReconcile.get(trimmed) === trackedPromise) {
            inFlightEntitlementReconcile.delete(trimmed);
        }
    });

    inFlightEntitlementReconcile.set(trimmed, trackedPromise);
    return trackedPromise;
};

export const isPurchaseRequiredError = (err: unknown): boolean => {
    const msg = String((err as any)?.message ?? err ?? '').toLowerCase();
    return (
        msg.includes('purchase required') ||
        msg.includes('course purchase required') ||
        msg.includes('access revoked')
    );
};

export const submitCoursePaymentRequest = async (params: {
    seriesId: string;
    upiReference: string;
    userId?: string | null;
}): Promise<CoursePaymentRequestResult & { idempotent?: boolean }> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('You appear to be offline. Reconnect to submit your UPI payment reference.');
    }

    const cleanRef = String(params.upiReference ?? '')
        .trim()
        .replace(/\s+/g, '')
        .toUpperCase();
    if (cleanRef.length < 6 || cleanRef.length > 64) {
        throw new Error('Enter a valid UPI Transaction Reference / UTR (6–64 characters).');
    }

    const { data, error } = await (supabase as any).rpc(DB_RPCS.SUBMIT_COURSE_PAYMENT_REQUEST, {
        p_series_id: params.seriesId,
        p_upi_reference: cleanRef,
    });

    if (error) {
        const err = new Error(error.message || 'Unable to submit payment request.') as Error & {
            code?: string;
        };
        if (typeof error.code === 'string') {
            err.code = error.code;
        }
        throw err;
    }

    invalidateCoursePurchaseCaches(params.userId ?? null);
    return data as CoursePaymentRequestResult & { idempotent?: boolean };
};

export const reconcilePendingPaymentReceipt = async (
    userId: string,
    seriesId: string
): Promise<UserPaymentReceiptItem | null> => {
    const cleanUserId = String(userId ?? '').trim();
    const cleanSeriesId = String(seriesId ?? '').trim();
    if (!cleanUserId || !cleanSeriesId) return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const cached = getCachedUserPurchaseReceiptsSnapshot(cleanUserId);
        return (
            cached?.find(
                (r) =>
                    r.series_id === cleanSeriesId &&
                    String(r.status ?? '').toLowerCase() === 'pending_verification'
            ) ?? null
        );
    }
    try {
        const fresh = await fetchUserPurchaseReceipts(cleanUserId, { forceRefresh: true });
        return (
            fresh.find(
                (r) =>
                    r.series_id === cleanSeriesId &&
                    String(r.status ?? '').toLowerCase() === 'pending_verification'
            ) ?? null
        );
    } catch {
        return null;
    }
};
