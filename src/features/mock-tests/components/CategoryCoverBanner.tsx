import React from 'react';
import { BrandedThumbnail } from './BrandedThumbnail';

export interface CategoryCoverBannerProps {
    category: {
        id?: string;
        name?: string | null;
        description?: string | null;
        image_url?: string | null;
    } | null | undefined;
    seriesCount?: number;
}

export const CategoryCoverBanner: React.FC<CategoryCoverBannerProps> = ({
    category,
    seriesCount,
}) => {
    const rawImageUrl = typeof category?.image_url === 'string' ? category.image_url.trim() : '';
    if (!category || !rawImageUrl) return null;

    const categoryName = String(category.name || 'Exam Category').trim() || 'Exam Category';
    const description = typeof category.description === 'string' ? category.description.trim() : '';

    return (
        <section
            aria-label={`${categoryName} banner`}
            data-testid="category-cover-banner"
            className="w-full rounded-2xl bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700/70 shadow-xs overflow-hidden flex flex-col md:flex-row md:items-center min-w-0"
        >
            <div className="w-full md:w-[340px] lg:w-[400px] aspect-video shrink-0 overflow-hidden bg-slate-900">
                <BrandedThumbnail
                    title={categoryName}
                    type="category"
                    imageUrl={rawImageUrl}
                    className="w-full h-full"
                />
            </div>

            <div className="p-4 sm:p-5 flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60">
                        Exam Category
                    </span>
                    {typeof seriesCount === 'number' && seriesCount >= 0 && (
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700/80 text-slate-600 dark:text-slate-300">
                            {seriesCount} Series
                        </span>
                    )}
                </div>

                <h2 className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-snug">
                    {categoryName}
                </h2>

                {description && (
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                        {description}
                    </p>
                )}
            </div>
        </section>
    );
};
