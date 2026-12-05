import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import { InfoHintPopover } from '@/components/ui/InfoHintPopover';
import { BrandedThumbnail } from '@/features/mock-tests/components/BrandedThumbnail';
import { uploadMediaToCloudinary } from '@/services/mediaUploadService';
import {
    SERIES_COVER_CLOUDINARY_FOLDER,
    optimizeSeriesCoverUrl,
    validateSeriesCoverFile,
} from '../api/adminTestSeriesApi';

interface UseCoverImageUploadOptions {
    resetKey: string;
    onUploaded: (optimizedUrl: string) => void;
    onCleared: () => void;
}

export const useCoverImageUpload = ({
    resetKey,
    onUploaded,
    onCleared,
}: UseCoverImageUploadOptions) => {
    const [coverUploadError, setCoverUploadError] = useState<string | null>(null);
    const [uploadingCover, setUploadingCover] = useState(false);
    const [coverUploadProgress, setCoverUploadProgress] = useState(0);

    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const isMountedRef = useRef(true);
    const uploadRequestIdRef = useRef(0);
    const onUploadedRef = useRef(onUploaded);
    const onClearedRef = useRef(onCleared);

    onUploadedRef.current = onUploaded;
    onClearedRef.current = onCleared;

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
            uploadRequestIdRef.current += 1;
        };
    }, []);

    useEffect(() => {
        uploadRequestIdRef.current += 1;
        setCoverUploadError(null);
        setUploadingCover(false);
        setCoverUploadProgress(0);
    }, [resetKey]);

    const handleCoverFileSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;

        setCoverUploadError(null);
        const validationError = validateSeriesCoverFile(file);
        if (validationError) {
            setCoverUploadError(validationError);
            return;
        }

        const requestId = ++uploadRequestIdRef.current;
        setUploadingCover(true);
        setCoverUploadProgress(0);

        try {
            const rawUrl = await uploadMediaToCloudinary({
                file,
                resourceType: 'image',
                folder: SERIES_COVER_CLOUDINARY_FOLDER,
                onProgress: (pct) => {
                    if (isMountedRef.current && uploadRequestIdRef.current === requestId) {
                        setCoverUploadProgress(pct);
                    }
                },
            });

            if (!isMountedRef.current || uploadRequestIdRef.current !== requestId) return;

            const optimizedUrl = optimizeSeriesCoverUrl(rawUrl) || rawUrl;
            onUploadedRef.current(optimizedUrl);
        } catch (err: any) {
            if (!isMountedRef.current || uploadRequestIdRef.current !== requestId) return;
            setCoverUploadError(err?.message || 'Cover upload failed. Please try again.');
        } finally {
            if (isMountedRef.current && uploadRequestIdRef.current === requestId) {
                setUploadingCover(false);
            }
        }
    }, []);

    const handleRemoveCover = useCallback(() => {
        uploadRequestIdRef.current += 1;
        setUploadingCover(false);
        setCoverUploadProgress(0);
        setCoverUploadError(null);
        onClearedRef.current();
    }, []);

    return {
        fileInputRef,
        uploadingCover,
        coverUploadProgress,
        coverUploadError,
        handleCoverFileSelect,
        handleRemoveCover,
    };
};

interface CoverImageFieldProps {
    title: string;
    fallbackTitle: string;
    thumbnailType: 'category' | 'series';
    imageUrl: string;
    label: string;
    infoTitle: string;
    infoPurpose: string;
    infoStudentVisibility: string;
    infoExample: string;
    fileInputAriaLabel: string;
    fileInputRef: React.RefObject<HTMLInputElement | null>;
    uploadingCover: boolean;
    coverUploadProgress: number;
    coverUploadError: string | null;
    onFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onRemove: () => void;
}

export const CoverImageField: React.FC<CoverImageFieldProps> = ({
    title,
    fallbackTitle,
    thumbnailType,
    imageUrl,
    label,
    infoTitle,
    infoPurpose,
    infoStudentVisibility,
    infoExample,
    fileInputAriaLabel,
    fileInputRef,
    uploadingCover,
    coverUploadProgress,
    coverUploadError,
    onFileSelect,
    onRemove,
}) => {
    const normalizedUrl = imageUrl.trim();

    return (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                    <ImageIcon className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden="true" />
                    <label className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
                        {label}
                    </label>
                    <InfoHintPopover
                        title={infoTitle}
                        purpose={infoPurpose}
                        studentVisibility={infoStudentVisibility}
                        example={infoExample}
                        align="start"
                    />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                    16:9 • 1280×720
                </span>
            </div>

            <BrandedThumbnail
                title={title || fallbackTitle}
                type={thumbnailType}
                imageUrl={normalizedUrl || null}
                className="w-full aspect-video rounded-xl border border-slate-200 dark:border-slate-700 shadow-xs"
            />

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                <strong className="text-slate-700 dark:text-slate-300">Admin Image Guide:</strong> Recommended{' '}
                <span className="font-semibold">16:9 (1280×720 px)</span> • Formats:{' '}
                <code>.webp</code>, <code>.jpg</code>, <code>.png</code> • Max{' '}
                <span className="font-semibold">2 MB</span>. Auto-optimized via Cloudinary (<code>f_auto,q_auto,w_800</code>).
            </p>

            <input
                ref={fileInputRef}
                type="file"
                accept=".webp,.jpg,.jpeg,.png,image/webp,image/jpeg,image/png"
                aria-label={fileInputAriaLabel}
                onChange={onFileSelect}
                className="hidden"
            />

            <div className="flex flex-wrap items-center gap-2">
                <button
                    type="button"
                    disabled={uploadingCover}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-700 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 disabled:opacity-60 transition-all active:scale-95 touch-manipulation cursor-pointer"
                >
                    {uploadingCover ? (
                        <>
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            <span>Uploading ({coverUploadProgress}%)</span>
                        </>
                    ) : (
                        <>
                            <Upload className="w-4 h-4" aria-hidden="true" />
                            <span>{normalizedUrl ? 'Replace Cover' : 'Upload Cover Image'}</span>
                        </>
                    )}
                </button>

                {normalizedUrl && !uploadingCover && (
                    <button
                        type="button"
                        onClick={onRemove}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/70 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all active:scale-95 touch-manipulation cursor-pointer"
                    >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                        <span>Remove Cover</span>
                    </button>
                )}
            </div>

            {coverUploadError && (
                <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {coverUploadError}
                </p>
            )}
        </div>
    );
};
