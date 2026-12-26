import { useState, useEffect, useCallback, useRef } from 'react';
import {
    fetchTests,
    createTest,
    updateTest,
    deleteTest,
    cloneTest,
    validateTestForPublish,
} from '../api/adminTestSeriesApi';
import { useNotification } from '@/stores/useNotificationStore';

const sortTestsDeterministically = (items: any[]) =>
    [...items].sort((a, b) => {
        const orderDiff = (Number(a?.display_order) || 0) - (Number(b?.display_order) || 0);
        if (orderDiff !== 0) return orderDiff;
        const aTime = a?.created_at ? new Date(a.created_at).getTime() : 0;
        const bTime = b?.created_at ? new Date(b.created_at).getTime() : 0;
        return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
    });

export const useTests = (seriesId?: string) => {
    const [tests, setTests] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const { showToast } = useNotification();
    const isMountedRef = useRef(true);
    const testsRef = useRef<any[]>([]);

    testsRef.current = tests;

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const loadTests = useCallback(async () => {
        if (isMountedRef.current) {
            setLoading(true);
        }
        try {
            const data = await fetchTests(seriesId);
            if (!isMountedRef.current) return;
            const sorted = sortTestsDeterministically(data || []);
            testsRef.current = sorted;
            setTests(sorted);
        } catch (error) {
            console.error('Error loading tests:', error);
            if (isMountedRef.current) {
                showToast({
                    variant: 'error',
                    title: 'Failed to Load Tests',
                    message: 'Could not load mock tests.',
                });
            }
        } finally {
            if (isMountedRef.current) {
                setLoading(false);
            }
        }
    }, [seriesId, showToast]);

    useEffect(() => {
        loadTests();
    }, [loadTests]);

    const addTest = useCallback(async (payload: any) => {
        try {
            const newTest = await createTest(payload);
            if (isMountedRef.current) {
                setTests((prev) => {
                    const next = sortTestsDeterministically([...prev, newTest]);
                    testsRef.current = next;
                    return next;
                });
            }
            showToast({
                variant: 'success',
                title: 'Test Created',
                message: `"${newTest?.name || 'Mock test'}" created successfully.`,
            });
            return newTest;
        } catch (error: any) {
            console.error('Create error:', error);
            showToast({
                variant: 'error',
                title: 'Create Failed',
                message: error?.message || 'Failed to create test',
            });
            throw error;
        }
    }, [showToast]);

    const editTest = useCallback(async (id: string, payload: any) => {
        try {
            const updated = await updateTest(id, payload);
            if (isMountedRef.current) {
                setTests((prev) => {
                    const next = sortTestsDeterministically(prev.map((t) => (t.id === id ? updated : t)));
                    testsRef.current = next;
                    return next;
                });
            }
            showToast({
                variant: 'success',
                title: 'Test Updated',
                message: `"${updated?.name || 'Mock test'}" updated successfully.`,
            });
            return updated;
        } catch (error: any) {
            console.error('Update error:', error);
            showToast({
                variant: 'error',
                title: 'Update Failed',
                message: error?.message || 'Failed to update test',
            });
            throw error;
        }
    }, [showToast]);

    const removeTest = useCallback(async (id: string) => {
        try {
            await deleteTest(id);
            if (isMountedRef.current) {
                setTests((prev) => {
                    const next = prev.filter((t) => t.id !== id);
                    testsRef.current = next;
                    return next;
                });
            }
            showToast({
                variant: 'success',
                title: 'Test Deleted',
                message: 'Mock test deleted permanently.',
            });
        } catch (error: any) {
            console.error('Delete error:', error);
            showToast({
                variant: 'error',
                title: 'Delete Failed',
                message: error?.message || 'Failed to delete test',
            });
            throw error;
        }
    }, [showToast]);

    const duplicateTest = useCallback(async (sourceTest: any, options?: { silent?: boolean }) => {
        try {
            const existingNames = testsRef.current.map((t) => t?.name ?? '').filter(Boolean);
            const cloned = await cloneTest(sourceTest, existingNames);
            if (isMountedRef.current) {
                setTests((prev) => {
                    const next = sortTestsDeterministically([...prev, cloned]);
                    testsRef.current = next;
                    return next;
                });
            }
            if (!options?.silent) {
                showToast({
                    variant: 'success',
                    title: 'Test Cloned',
                    message: `"${cloned?.name || 'Mock test'}" created as Draft.`,
                });
            }
            return cloned;
        } catch (error: any) {
            console.error('Clone error:', error);
            showToast({
                variant: 'error',
                title: 'Clone Failed',
                message: error?.message || 'Failed to clone test',
            });
            throw error;
        }
    }, [showToast]);

    const toggleTestPublish = useCallback(async (
        id: string,
        nextPublished: boolean,
        options?: { silent?: boolean }
    ) => {
        try {
            if (nextPublished) {
                const existingTest = testsRef.current.find((t) => t.id === id);
                if (existingTest) {
                    const validation = validateTestForPublish(existingTest);
                    if (!validation.canPublish) {
                        throw new Error(validation.reasons[0] || 'Cannot publish incomplete mock test.');
                    }
                }
            }
            const updated = await updateTest(id, { is_published: nextPublished });
            if (isMountedRef.current) {
                setTests((prev) => {
                    const next = sortTestsDeterministically(prev.map((t) => (t.id === id ? updated : t)));
                    testsRef.current = next;
                    return next;
                });
            }
            if (!options?.silent) {
                showToast({
                    variant: 'success',
                    title: nextPublished ? 'Test Published' : 'Test Moved to Draft',
                    message: `"${updated?.name || 'Mock test'}" is now ${nextPublished ? 'published' : 'in draft'}.`,
                });
            }
            return updated;
        } catch (error: any) {
            console.error('Publish toggle error:', error);
            showToast({
                variant: 'error',
                title: 'Update Failed',
                message: error?.message || 'Failed to update publish status',
            });
            throw error;
        }
    }, [showToast]);

    const toggleTestFreeDemo = useCallback(async (
        id: string,
        nextIsFreeDemo: boolean,
        options?: { silent?: boolean }
    ) => {
        try {
            const updated = await updateTest(id, { is_free_demo: nextIsFreeDemo });
            if (isMountedRef.current) {
                setTests((prev) => {
                    const next = sortTestsDeterministically(prev.map((t) => (t.id === id ? updated : t)));
                    testsRef.current = next;
                    return next;
                });
            }
            if (!options?.silent) {
                showToast({
                    variant: 'success',
                    title: nextIsFreeDemo ? 'Marked Free Demo' : 'Paid Lock Enabled',
                    message: `"${updated?.name || 'Mock test'}" is now ${nextIsFreeDemo ? 'unlocked as a free demo' : 'locked behind course purchase'}.`,
                });
            }
            return updated;
        } catch (error: any) {
            console.error('Free demo toggle error:', error);
            showToast({
                variant: 'error',
                title: 'Update Failed',
                message: error?.message || 'Failed to update free demo status',
            });
            throw error;
        }
    }, [showToast]);

    const bulkUpdateTests = useCallback(async (
        targetIds: string[],
        action: 'publish' | 'draft' | 'free_demo' | 'paid_lock'
    ): Promise<{ updated: number; skipped: number; failed: number }> => {
        const uniqueIds = Array.from(new Set(targetIds.map((id) => String(id).trim()).filter(Boolean)));
        if (uniqueIds.length === 0) {
            return { updated: 0, skipped: 0, failed: 0 };
        }

        const updatedMap = new Map<string, any>();
        let skipped = 0;
        let failed = 0;

        const payload =
            action === 'publish'
                ? { is_published: true }
                : action === 'draft'
                  ? { is_published: false }
                  : action === 'free_demo'
                    ? { is_free_demo: true }
                    : { is_free_demo: false };

        for (const id of uniqueIds) {
            const current = testsRef.current.find((t) => t.id === id);
            if (!current) {
                skipped += 1;
                continue;
            }
            if (action === 'publish') {
                const validation = validateTestForPublish(current);
                if (!validation.canPublish) {
                    skipped += 1;
                    continue;
                }
            }
            try {
                const updated = await updateTest(id, payload);
                updatedMap.set(id, updated);
            } catch {
                failed += 1;
            }
        }

        if (updatedMap.size > 0 && isMountedRef.current) {
            setTests((prev) => {
                const next = sortTestsDeterministically(
                    prev.map((t) => (updatedMap.has(t.id) ? updatedMap.get(t.id) : t))
                );
                testsRef.current = next;
                return next;
            });
        }

        const actionLabel =
            action === 'publish'
                ? 'published'
                : action === 'draft'
                  ? 'moved to Draft'
                  : action === 'free_demo'
                    ? 'marked Free Demo'
                    : 'set to Paid Lock';

        showToast({
            variant: failed > 0 ? 'warning' : updatedMap.size > 0 ? 'success' : 'info',
            title: 'Bulk Test Update Complete',
            message: `${updatedMap.size} ${actionLabel}${skipped > 0 ? ` • ${skipped} skipped` : ''}${failed > 0 ? ` • ${failed} failed` : ''}.`,
        });

        return { updated: updatedMap.size, skipped, failed };
    }, [showToast]);

    return {
        tests,
        loading,
        addTest,
        editTest,
        removeTest,
        duplicateTest,
        toggleTestPublish,
        toggleTestFreeDemo,
        bulkUpdateTests,
        refresh: loadTests,
    };
};
