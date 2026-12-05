/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import {
    SERIES_COVER_CLOUDINARY_FOLDER,
    createExamCategory,
    updateExamCategory,
} from '@/features/admin/test-series/api/adminTestSeriesApi';
import { CategoryDrawer } from '@/features/admin/test-series/components/CategoryDrawer';
import { CategoryCard } from '@/features/admin/test-series/components/CategoryCard';
import { clearPreparedMockTestsCache } from '../api/mockTestsApi';
import { ExamCategoriesPage } from '../pages/ExamCategoriesPage';
import { TestSeriesPage } from '../pages/TestSeriesPage';

const {
    fromMock,
    rpcMock,
    uploadMediaMock,
    getCacheEntryMock,
    setCacheEntryMock,
    insertPayloads,
    updatePayloads,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn().mockResolvedValue({ data: [], error: null }),
    uploadMediaMock: vi.fn(),
    getCacheEntryMock: vi.fn().mockResolvedValue(null),
    setCacheEntryMock: vi.fn().mockResolvedValue(undefined),
    insertPayloads: [] as any[],
    updatePayloads: [] as any[],
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: fromMock,
        rpc: rpcMock,
    },
}));

vi.mock('@/services/mediaUploadService', () => ({
    uploadMediaToCloudinary: uploadMediaMock,
}));

vi.mock('@/lib/db', () => ({
    db: {
        getCacheEntry: getCacheEntryMock,
        setCacheEntry: setCacheEntryMock,
        deleteCacheEntriesByPrefix: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: { id: 'user-cat-cover-1', email: 'student@example.com' },
        profile: { id: 'user-cat-cover-1', full_name: 'Student', student_id: 'MIND-100099' },
        roles: ['student'],
        isAdmin: false,
        loading: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

interface FixtureData {
    categories: any[];
    series: any[];
    tests: any[];
}

const createChain = (rows: any[], singleRow?: any) => {
    const chain: any = {
        select: vi.fn(() => chain),
        eq: vi.fn((col: string, val: unknown) => {
            if (col === 'id') {
                const match = rows.find((r) => String(r?.id) === String(val)) ?? null;
                return createChain(match ? [match] : [], match);
            }
            if (col === 'category_id') {
                const filtered = rows.filter((r) => String(r?.category_id) === String(val));
                return createChain(filtered, filtered[0] ?? null);
            }
            return chain;
        }),
        in: vi.fn(() => chain),
        order: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        single: vi.fn(async () => ({
            data: singleRow ?? rows[0] ?? null,
            error: (singleRow ?? rows[0]) ? null : { message: 'Not found' },
        })),
        maybeSingle: vi.fn(async () => ({
            data: singleRow ?? rows[0] ?? null,
            error: null,
        })),
        then: (resolve: any, reject: any) =>
            Promise.resolve({ data: rows, error: null }).then(resolve, reject),
    };
    return chain;
};

const setupMockBackend = (fixture: FixtureData) => {
    fromMock.mockImplementation((table: string) => {
        if (table === DB_TABLES.MOCK.CATEGORIES) {
            return {
                select: vi.fn(() => createChain(fixture.categories)),
                insert: vi.fn((rows: any[]) => {
                    insertPayloads.push(rows[0]);
                    const inserted = { id: 'cat-created', ...rows[0] };
                    return {
                        select: vi.fn(() => ({
                            single: vi.fn(async () => ({ data: inserted, error: null })),
                        })),
                    };
                }),
                update: vi.fn((patch: any) => ({
                    eq: vi.fn((_col: string, id: string) => {
                        updatePayloads.push({ id, patch });
                        const updated = { id, ...patch };
                        return {
                            select: vi.fn(() => ({
                                single: vi.fn(async () => ({ data: updated, error: null })),
                            })),
                        };
                    }),
                })),
            };
        }
        if (table === DB_TABLES.MOCK.SERIES) {
            return { select: vi.fn(() => createChain(fixture.series)) };
        }
        if (table === DB_TABLES.MOCK.TESTS) {
            return { select: vi.fn(() => createChain(fixture.tests)) };
        }
        return { select: vi.fn(() => createChain([])) };
    });
};

describe('v1.0.385.8.2.12 Admin Category Cover Upload & Student Option-A Banners', () => {
    beforeEach(() => {
        cleanup();
        localStorage.clear();
        clearPreparedMockTestsCache();
        vi.clearAllMocks();
        insertPayloads.length = 0;
        updatePayloads.length = 0;
    });

    it('sanitizes and optimizes category image_url in createExamCategory and updateExamCategory', async () => {
        setupMockBackend({ categories: [], series: [], tests: [] });

        const rawCloudUrl =
            'https://res.cloudinary.com/demo/image/upload/v1796460000/mindflow/mock-series/ca_2026.jpg';
        const optimizedUrl =
            'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/v1796460000/mindflow/mock-series/ca_2026.jpg';

        await createExamCategory({
            name: 'Current Affairs 2026',
            image_url: rawCloudUrl,
        });
        expect(insertPayloads[0]).toEqual(
            expect.objectContaining({
                name: 'Current Affairs 2026',
                image_url: optimizedUrl,
            })
        );

        await updateExamCategory('cat-ca', { image_url: '   ' });
        expect(updatePayloads[0]).toEqual({
            id: 'cat-ca',
            patch: { image_url: null },
        });

        await expect(
            createExamCategory({
                name: 'Bad Category',
                image_url: 'javascript:alert(1)',
            })
        ).rejects.toThrow(/valid HTTP\(S\)/i);
    });

    it('CategoryDrawer uploads <=2MB Cloudinary cover, supports Remove Cover, and CategoryCard renders cover preview', async () => {
        const rawCloudUrl =
            'https://res.cloudinary.com/demo/image/upload/v1796460000/mindflow/mock-series/ca_cat.jpg';
        const optimizedUrl =
            'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/v1796460000/mindflow/mock-series/ca_cat.jpg';
        uploadMediaMock.mockResolvedValue(rawCloudUrl);

        const onSave = vi.fn().mockResolvedValue(undefined);
        const category = {
            id: 'cat-ca-1',
            name: 'Current Affairs 2026',
            description: 'Issue wise mock tests',
            display_order: 0,
            is_active: true,
            image_url: null,
        };

        render(
            <CategoryDrawer
                isOpen={true}
                onClose={vi.fn()}
                category={category}
                onSave={onSave}
            />
        );

        const badFile = new File([new Uint8Array(2 * 1024 * 1024 + 5)], 'huge.jpg', {
            type: 'image/jpeg',
        });
        const fileInput = screen.getByLabelText(/Upload category cover image/i) as HTMLInputElement;
        await act(async () => {
            fireEvent.change(fileInput, { target: { files: [badFile] } });
        });
        expect(screen.getByRole('alert').textContent).toMatch(/2 MB/i);
        expect(uploadMediaMock).not.toHaveBeenCalled();

        const validFile = new File([new Uint8Array(1024)], 'ca_cat.jpg', { type: 'image/jpeg' });
        await act(async () => {
            fireEvent.change(fileInput, { target: { files: [validFile] } });
        });

        expect(uploadMediaMock).toHaveBeenCalledWith(
            expect.objectContaining({
                file: validFile,
                resourceType: 'image',
                folder: SERIES_COVER_CLOUDINARY_FOLDER,
            })
        );

        const preview = await screen.findByRole('img', { name: 'Current Affairs 2026' });
        expect(preview.getAttribute('src')).toBe(optimizedUrl);

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /Save Category/i }));
        });
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({
                name: 'Current Affairs 2026',
                image_url: optimizedUrl,
            })
        );

        // Remove Cover clears image_url preview
        fireEvent.click(screen.getByRole('button', { name: /Remove Cover/i }));
        expect(screen.queryByRole('img', { name: 'Current Affairs 2026' })).toBeNull();

        // CategoryCard renders cover when image_url is populated
        render(
            <CategoryCard
                category={{ ...category, image_url: optimizedUrl }}
                onEdit={vi.fn()}
                onDelete={vi.fn()}
                seriesCount={1}
                testsCount={1}
            />
        );
        const cardImg = screen.getByRole('img', { name: 'Current Affairs 2026' });
        expect(cardImg.getAttribute('src')).toBe(optimizedUrl);
    });

    it('Option A: ExamCategoriesPage keeps All tab pure Series rails and renders 16:9 Category Banner only on selected Category Tab & TestSeriesPage', async () => {
        const caCover =
            'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/v1/mindflow/mock-series/ca.jpg';
        const seriesCover =
            'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_800/v1/mindflow/mock-series/dec2026.jpg';

        const fixture: FixtureData = {
            categories: [
                {
                    id: 'cat-ca',
                    name: 'Current Affairs 2026',
                    description: 'Issue wise mock tests.',
                    image_url: caCover,
                    is_active: true,
                    display_order: 0,
                },
                {
                    id: 'cat-bpsc',
                    name: 'BPSC PRELIMS',
                    description: 'Official PYQs',
                    image_url: null,
                    is_active: true,
                    display_order: 1,
                },
            ],
            series: [
                {
                    id: 'ser-dec-2026',
                    category_id: 'cat-ca',
                    name: 'Dec 2026 latest issue',
                    slug: 'delimitation-bill-2026',
                    description: '132nd Amendment & Delimitation Bill',
                    thumbnail_url: seriesCover,
                    series_type: 'MOCK',
                    course_type: 'mock_series',
                    is_premium: false,
                    is_published: true,
                    price_inr: 0,
                    mock_categories: {
                        id: 'cat-ca',
                        name: 'Current Affairs 2026',
                        description: 'Issue wise mock tests.',
                        image_url: caCover,
                        is_active: true,
                    },
                },
                {
                    id: 'ser-bpsc',
                    category_id: 'cat-bpsc',
                    name: 'BPSC Prelims PYQs',
                    slug: 'bpsc-pyqs',
                    description: 'Official papers',
                    thumbnail_url: null,
                    series_type: 'PYQ',
                    course_type: 'mock_series',
                    is_premium: false,
                    is_published: true,
                    price_inr: 0,
                    mock_categories: {
                        id: 'cat-bpsc',
                        name: 'BPSC PRELIMS',
                        description: 'Official PYQs',
                        image_url: null,
                        is_active: true,
                    },
                },
            ],
            tests: [],
        };
        setupMockBackend(fixture);

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.ROOT]}>
                <Routes>
                    <Route path={ROUTES.TEST_SERIES.ROOT} element={<ExamCategoriesPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Dec 2026 latest issue')).toBeTruthy();
        });

        // All tab keeps pure Series rails (no Category Banner on All tab)
        expect(screen.queryByTestId('category-cover-banner')).toBeNull();

        // Selecting Current Affairs 2026 tab reveals its 16:9 Category Banner
        fireEvent.click(screen.getByRole('tab', { name: 'Current Affairs 2026' }));
        await waitFor(() => {
            const banner = screen.getByTestId('category-cover-banner');
            const img = banner.querySelector('img');
            expect(img?.getAttribute('src')).toBe(caCover);
        });

        // Switching to a category without image_url hides the banner cleanly
        fireEvent.click(screen.getByRole('tab', { name: 'BPSC PRELIMS' }));
        await waitFor(() => {
            expect(screen.queryByTestId('category-cover-banner')).toBeNull();
        });

        cleanup();

        // See All page (/mcqs/test-series/category/:categoryId) also renders the 16:9 Category Banner
        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.CATEGORY('cat-ca')]}>
                <Routes>
                    <Route
                        path={ROUTES.TEST_SERIES.CATEGORY(':categoryId')}
                        element={<TestSeriesPage />}
                    />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            const banner = screen.getByTestId('category-cover-banner');
            const img = banner.querySelector('img');
            expect(img?.getAttribute('src')).toBe(caCover);
        });
    });
});
