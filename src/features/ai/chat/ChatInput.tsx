import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
    Send,
    Loader2,
    Mic,
    Image as ImageIcon,
    X,
    StopCircle,
    ChevronUp,
    AudioWaveform,
    Paperclip,
    FileText,
    Trash2,
} from 'lucide-react';
import { motion } from 'framer-motion';
import {
    processFile,
    processImageFile,
    ProcessedDocument,
    MAX_ATTACHMENTS_PER_MESSAGE,
    MAX_TOTAL_ATTACHMENT_BYTES,
    MAX_AUDIO_SIZE,
    MAX_AUDIO_DURATION_SEC,
    estimateBase64Bytes,
    formatFileSize,
    getDocumentBadgeLabel,
    normalizeAudioMimeType,
    pickSupportedChatAudioMimeType,
} from './utils/fileProcessing';
import { MODEL_CONFIGS } from './useQuota';
import { cn } from '../../../utils/cn';
import { useNotification } from '../../../stores/useNotificationStore';
import { NativeDialog } from '../../../components/ui/NativeDialog';
import type { AIChatAudioAttachment } from '../../../lib/db';

interface ChatInputProps {
    activeModel?: string;
    setActiveModel?: (modelId: any) => void;
    value: string;
    onChange: (val: string) => void;
    onSubmit: (
        image?: string,
        audio?: AIChatAudioAttachment,
        documents?: ProcessedDocument[]
    ) => void;
    isLoading: boolean;
    disabled?: boolean;
    onStopGenerating?: () => void;
    onStartLiveTalk?: () => void;
}

const formatDuration = (sec: number): string => {
    const mins = Math.floor(sec / 60).toString().padStart(2, '0');
    const rem = Math.floor(sec % 60).toString().padStart(2, '0');
    return `${mins}:${rem}`;
};

export const ChatInput: React.FC<ChatInputProps> = ({
    activeModel,
    setActiveModel,
    value,
    onChange,
    onSubmit,
    isLoading,
    disabled,
    onStopGenerating,
    onStartLiveTalk,
}) => {
    const { showToast } = useNotification();
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const [isListening, setIsListening] = useState(false);
    const [recordingSeconds, setRecordingSeconds] = useState(0);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [imageSizeBytes, setImageSizeBytes] = useState<number>(0);
    const [attachedDocs, setAttachedDocs] = useState<ProcessedDocument[]>([]);
    const [isProcessingFile, setIsProcessingFile] = useState(false);
    const [isModelSheetOpen, setIsModelSheetOpen] = useState(false);

    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const mediaStreamRef = useRef<MediaStream | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const recordingStartedAtRef = useRef<number>(0);
    const cancelRecordingRef = useRef<boolean>(false);
    const latestValueRef = useRef(value);
    const latestImageRef = useRef(imagePreview);
    const latestDocsRef = useRef(attachedDocs);
    const onSubmitRef = useRef(onSubmit);
    const onChangeRef = useRef(onChange);

    latestValueRef.current = value;
    latestImageRef.current = imagePreview;
    latestDocsRef.current = attachedDocs;
    onSubmitRef.current = onSubmit;
    onChangeRef.current = onChange;

    const clearRecordingTimer = useCallback(() => {
        if (recordingTimerRef.current) {
            clearInterval(recordingTimerRef.current);
            recordingTimerRef.current = null;
        }
    }, []);

    const releaseMediaStream = useCallback(() => {
        if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach((track) => {
                try {
                    track.stop();
                } catch {
                    // Ignore already-stopped track errors
                }
            });
            mediaStreamRef.current = null;
        }
    }, []);

    // Ensure microphone tracks and intervals are always released on unmount
    useEffect(() => {
        return () => {
            cancelRecordingRef.current = true;
            clearRecordingTimer();
            const recorder = mediaRecorderRef.current;
            if (recorder && recorder.state !== 'inactive') {
                try {
                    recorder.stop();
                } catch {
                    // Ignore stop error on unmount
                }
            }
            mediaRecorderRef.current = null;
            releaseMediaStream();
        };
    }, [clearRecordingTimer, releaseMediaStream]);

    const stopRecording = useCallback((shouldCancel: boolean) => {
        cancelRecordingRef.current = shouldCancel;
        clearRecordingTimer();
        setIsListening(false);
        const recorder = mediaRecorderRef.current;
        if (recorder && recorder.state !== 'inactive') {
            try {
                recorder.stop();
            } catch {
                releaseMediaStream();
                mediaRecorderRef.current = null;
            }
        } else {
            releaseMediaStream();
            mediaRecorderRef.current = null;
        }
    }, [clearRecordingTimer, releaseMediaStream]);

    const handleStartRecording = async () => {
        if (isLoading || disabled) return;

        if (
            typeof navigator === 'undefined' ||
            !navigator.mediaDevices ||
            typeof navigator.mediaDevices.getUserMedia !== 'function'
        ) {
            showToast({
                variant: 'error',
                message: 'Voice recording is not supported on this device or browser.',
            });
            return;
        }

        if (typeof MediaRecorder === 'undefined') {
            showToast({
                variant: 'error',
                message: 'Audio recording is unavailable in this browser. Please type your question.',
            });
            return;
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaStreamRef.current = stream;

            const chosenMime = pickSupportedChatAudioMimeType();
            let mediaRecorder: MediaRecorder;
            try {
                mediaRecorder = chosenMime
                    ? new MediaRecorder(stream, { mimeType: chosenMime })
                    : new MediaRecorder(stream);
            } catch {
                // Fallback to browser default codec if explicit MIME throws
                mediaRecorder = new MediaRecorder(stream);
            }

            mediaRecorderRef.current = mediaRecorder;
            audioChunksRef.current = [];
            cancelRecordingRef.current = false;
            recordingStartedAtRef.current = Date.now();
            setRecordingSeconds(0);

            mediaRecorder.ondataavailable = (event: BlobEvent) => {
                if (event.data && event.data.size > 0) {
                    audioChunksRef.current.push(event.data);
                }
            };

            mediaRecorder.onerror = () => {
                clearRecordingTimer();
                setIsListening(false);
                releaseMediaStream();
                mediaRecorderRef.current = null;
                showToast({
                    variant: 'error',
                    message: 'Voice recording failed unexpectedly. Please try again.',
                });
            };

            mediaRecorder.onstop = () => {
                clearRecordingTimer();
                releaseMediaStream();
                mediaRecorderRef.current = null;

                const wasCancelled = cancelRecordingRef.current;
                const durationMs = Math.max(0, Date.now() - recordingStartedAtRef.current);
                const durationSec = Math.max(1, Math.round(durationMs / 1000));
                const rawMime =
                    mediaRecorder.mimeType ||
                    chosenMime ||
                    audioChunksRef.current[0]?.type ||
                    'audio/webm';
                const normalizedMime = normalizeAudioMimeType(rawMime);
                const blob = new Blob(audioChunksRef.current, { type: rawMime });
                audioChunksRef.current = [];
                setRecordingSeconds(0);

                if (wasCancelled) {
                    return;
                }

                if (durationMs < 350 || blob.size === 0) {
                    showToast({
                        variant: 'warning',
                        message: 'Recording was too short. Hold or speak for at least 1 second.',
                    });
                    return;
                }

                if (blob.size > MAX_AUDIO_SIZE) {
                    showToast({
                        variant: 'error',
                        message: `Recording exceeds the ${formatFileSize(MAX_AUDIO_SIZE)} limit. Please record a shorter clip.`,
                    });
                    return;
                }

                const reader = new FileReader();
                reader.onerror = () => {
                    showToast({
                        variant: 'error',
                        message: 'Could not read your voice recording. Please try again.',
                    });
                };
                reader.onloadend = () => {
                    const dataUrl = typeof reader.result === 'string' ? reader.result : '';
                    const commaIdx = dataUrl.indexOf(',');
                    const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1).trim() : '';
                    if (!base64Data) {
                        showToast({
                            variant: 'error',
                            message: 'Recorded audio was empty. Please try again.',
                        });
                        return;
                    }

                    const currentImage = latestImageRef.current || undefined;
                    const currentDocs = latestDocsRef.current.length > 0 ? latestDocsRef.current : undefined;
                    onSubmitRef.current(
                        currentImage,
                        {
                            data: base64Data,
                            mimeType: normalizedMime,
                            durationSec,
                            sizeBytes: blob.size,
                        },
                        currentDocs
                    );
                    if (currentImage) {
                        setImagePreview(null);
                        setImageSizeBytes(0);
                    }
                    if (currentDocs) {
                        setAttachedDocs([]);
                    }
                    if (latestValueRef.current.trim()) {
                        onChangeRef.current('');
                    }
                };
                reader.readAsDataURL(blob);
            };

            // Use 250ms timeslice so short recordings flush chunks reliably on Android WebView
            mediaRecorder.start(250);
            setIsListening(true);

            recordingTimerRef.current = setInterval(() => {
                const elapsed = Math.floor((Date.now() - recordingStartedAtRef.current) / 1000);
                setRecordingSeconds(elapsed);
                if (elapsed >= MAX_AUDIO_DURATION_SEC) {
                    showToast({
                        variant: 'info',
                        message: `Reached the ${formatDuration(MAX_AUDIO_DURATION_SEC)} limit — sending recording.`,
                    });
                    stopRecording(false);
                }
            }, 250);
        } catch (error: any) {
            releaseMediaStream();
            mediaRecorderRef.current = null;
            setIsListening(false);
            clearRecordingTimer();

            const name = error?.name || '';
            const message =
                name === 'NotAllowedError' || name === 'PermissionDeniedError'
                    ? 'Microphone permission denied. Please allow microphone access in your browser/app settings.'
                    : name === 'NotFoundError' || name === 'DevicesNotFoundError'
                        ? 'No microphone detected on this device.'
                        : 'Could not access microphone. Please check your permissions and try again.';
            showToast({ variant: 'error', message });
        }
    };

    const getCurrentBinaryBytes = (docs: ProcessedDocument[], imgBytes: number): number => {
        const docsBytes = docs.reduce((sum, doc) => {
            if (doc.isText) return sum;
            return sum + (doc.sizeBytes || estimateBase64Bytes(doc.data));
        }, 0);
        return docsBytes + imgBytes;
    };

    const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;

        const remainingSlots = MAX_ATTACHMENTS_PER_MESSAGE - attachedDocs.length - (imagePreview ? 1 : 0);
        if (remainingSlots <= 0) {
            showToast({
                variant: 'warning',
                message: `You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`,
            });
            e.target.value = '';
            return;
        }

        setIsProcessingFile(true);
        try {
            const newDocs: ProcessedDocument[] = [];
            let runningBinaryBytes = getCurrentBinaryBytes(attachedDocs, imageSizeBytes);

            for (const file of files.slice(0, remainingSlots)) {
                const processed = await processFile(file);
                if (!processed.isText) {
                    const addedBytes = processed.sizeBytes || estimateBase64Bytes(processed.data);
                    if (runningBinaryBytes + addedBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
                        showToast({
                            variant: 'warning',
                            message: `Combined attachment size exceeds ${formatFileSize(MAX_TOTAL_ATTACHMENT_BYTES)}. Remove a file to attach "${processed.name}".`,
                        });
                        continue;
                    }
                    runningBinaryBytes += addedBytes;
                }
                newDocs.push(processed);
            }

            if (files.length > remainingSlots) {
                showToast({
                    variant: 'info',
                    message: `Only ${remainingSlots} more attachment(s) allowed per message.`,
                });
            }

            if (newDocs.length > 0) {
                setAttachedDocs((prev) => [...prev, ...newDocs]);
            }
        } catch (error: any) {
            showToast({
                variant: 'error',
                message: error?.message || 'Failed to process attached file.',
            });
        } finally {
            setIsProcessingFile(false);
            e.target.value = '';
        }
    };

    const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const currentDocsCount = attachedDocs.length;
        if (!imagePreview && currentDocsCount >= MAX_ATTACHMENTS_PER_MESSAGE) {
            showToast({
                variant: 'warning',
                message: `You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`,
            });
            e.target.value = '';
            return;
        }

        setIsProcessingFile(true);
        try {
            const processed = await processImageFile(file);
            const existingDocsBinary = getCurrentBinaryBytes(attachedDocs, 0);
            if (existingDocsBinary + processed.sizeBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
                showToast({
                    variant: 'warning',
                    message: `Combined attachment size exceeds ${formatFileSize(MAX_TOTAL_ATTACHMENT_BYTES)}. Remove a document first.`,
                });
                return;
            }
            setImagePreview(processed.dataUrl);
            setImageSizeBytes(processed.sizeBytes);
        } catch (error: any) {
            showToast({
                variant: 'error',
                message: error?.message || 'Failed to load image.',
            });
        } finally {
            setIsProcessingFile(false);
            e.target.value = '';
        }
    };

    const hasComposerContent = Boolean(value.trim() || imagePreview || attachedDocs.length > 0);

    const handleSend = () => {
        if (isListening) {
            stopRecording(false);
            return;
        }
        if (!hasComposerContent || isLoading || disabled) return;
        onSubmit(
            imagePreview || undefined,
            undefined,
            attachedDocs.length > 0 ? attachedDocs : undefined
        );
        setImagePreview(null);
        setImageSizeBytes(0);
        setAttachedDocs([]);
    };

    const supportsFieldSizing =
        typeof CSS !== 'undefined' &&
        typeof CSS.supports === 'function' &&
        CSS.supports('field-sizing', 'content');

    useEffect(() => {
        if (supportsFieldSizing) return;
        if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
            const scrollHeight = textareaRef.current.scrollHeight;
            textareaRef.current.style.height = `${Math.min(scrollHeight, 200)}px`;
            textareaRef.current.style.overflowY = scrollHeight > 200 ? 'auto' : 'hidden';
        }
    }, [value, supportsFieldSizing]);

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (e.nativeEvent.isComposing || e.keyCode === 229) {
                return;
            }
            if (hasComposerContent && !isLoading && !disabled) {
                handleSend();
            }
        }
    };

    return (
        <div className="mx-auto w-full max-w-3xl px-2 sm:px-4 pt-1 pb-2">
            {isLoading && onStopGenerating && (
                <div className="flex justify-center mb-3">
                    <button
                        type="button"
                        onClick={onStopGenerating}
                        className="min-h-[44px] flex items-center gap-2 px-4 py-2 bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-300 rounded-full hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors text-sm font-medium border border-red-200 dark:border-red-800/70 shadow-sm active:scale-95"
                    >
                        <StopCircle className="h-4 w-4" aria-hidden="true" />
                        <span>Stop Generating</span>
                    </button>
                </div>
            )}

            {attachedDocs.length > 0 && (
                <div
                    className="flex flex-wrap gap-2 mb-2.5"
                    data-testid="chat-attached-docs"
                >
                    {attachedDocs.map((doc, idx) => {
                        const badge = getDocumentBadgeLabel(doc);
                        const sizeLabel = formatFileSize(doc.sizeBytes);
                        return (
                            <div
                                key={`${doc.name}-${idx}`}
                                className="flex items-center gap-1.5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200 pl-3 pr-1 py-1 rounded-full text-xs sm:text-sm font-medium border border-indigo-200 dark:border-indigo-800/70 shadow-sm max-w-full"
                            >
                                <FileText className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                                <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/80 text-[10px] font-bold tracking-wide shrink-0">
                                    {badge}
                                </span>
                                <span className="max-w-[140px] sm:max-w-[200px] truncate">{doc.name}</span>
                                {sizeLabel && (
                                    <span className="text-[10px] text-indigo-600/80 dark:text-indigo-300/80 shrink-0">
                                        {sizeLabel}
                                    </span>
                                )}
                                <button
                                    type="button"
                                    aria-label={`Remove ${doc.name}`}
                                    onClick={() => setAttachedDocs((prev) => prev.filter((_, i) => i !== idx))}
                                    className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-indigo-200 dark:hover:bg-indigo-800/70 rounded-full transition-colors active:scale-95 shrink-0"
                                >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                            </div>
                        );
                    })}
                </div>
            )}

            {imagePreview && (
                <div className="relative inline-block mb-2.5" data-testid="chat-image-preview">
                    <div className="relative w-24 h-24 rounded-xl overflow-hidden border-2 border-indigo-500 shadow-md">
                        <img src={imagePreview} alt="Attached image preview" className="w-full h-full object-cover" />
                    </div>
                    <button
                        type="button"
                        aria-label="Remove attached image"
                        onClick={() => {
                            setImagePreview(null);
                            setImageSizeBytes(0);
                        }}
                        className="absolute -top-3 -right-3 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full z-10 active:scale-95 group/rm"
                    >
                        <span className="w-7 h-7 flex items-center justify-center bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-full shadow-md group-hover/rm:bg-red-600 group-hover/rm:text-white transition-colors">
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                    </button>
                </div>
            )}

            {isListening && (
                <div
                    role="status"
                    aria-live="polite"
                    data-testid="chat-recording-bar"
                    className="flex items-center justify-between gap-3 mb-2.5 bg-red-50 dark:bg-red-950/50 py-1.5 pl-4 pr-2 rounded-full border border-red-200 dark:border-red-800/70 w-full shadow-sm"
                >
                    <div className="flex items-center gap-2.5 min-w-0">
                        <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse shrink-0" aria-hidden="true" />
                        <span className="text-red-700 dark:text-red-200 font-semibold text-xs sm:text-sm font-mono tabular-nums shrink-0">
                            {formatDuration(recordingSeconds)} / {formatDuration(MAX_AUDIO_DURATION_SEC)}
                        </span>
                        <div className="hidden sm:flex gap-1 items-end h-4 shrink-0" aria-hidden="true">
                            {[0, 0.2, 0.4, 0.1, 0.3].map((delay, i) => (
                                <motion.div
                                    key={i}
                                    animate={{ height: ['35%', '100%', '35%'] }}
                                    transition={{ duration: 0.75, repeat: Infinity, ease: 'easeInOut', delay }}
                                    className="w-1 bg-red-500 dark:bg-red-400 rounded-full"
                                />
                            ))}
                        </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                        <button
                            type="button"
                            onClick={() => stopRecording(true)}
                            aria-label="Cancel voice recording"
                            className="min-h-[44px] px-3 flex items-center gap-1.5 rounded-full text-xs font-semibold text-red-700 dark:text-red-200 hover:bg-red-100 dark:hover:bg-red-900/50 transition-colors active:scale-95"
                        >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                            <span>Cancel</span>
                        </button>
                    </div>
                </div>
            )}

            <div className="relative flex w-full flex-col gap-1 rounded-[24px] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-4 py-2 ring-1 ring-gray-200 dark:ring-slate-700/80 focus-within:ring-2 focus-within:ring-indigo-500/60 shadow-sm transition-shadow">
                <textarea
                    id="ai-chat-composer-input"
                    name="chatMessage"
                    ref={textareaRef}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={
                        isListening
                            ? 'Optional note for your voice clip...'
                            : attachedDocs.length > 0
                                ? 'Ask a question about your attached file...'
                                : 'Ask MindFlow AI...'
                    }
                    aria-label="Ask MindFlow AI"
                    style={
                        supportsFieldSizing
                            ? ({ fieldSizing: 'content', height: 'auto' } as React.CSSProperties)
                            : undefined
                    }
                    className="max-h-[200px] min-h-[44px] w-full resize-none overflow-y-auto border-0 bg-transparent py-2 text-gray-900 dark:text-slate-100 placeholder:text-gray-500 dark:placeholder:text-slate-400 focus:ring-0 outline-none focus:outline-none text-base leading-relaxed transition-[height] duration-100 ease-out no-scrollbar"
                    rows={1}
                    disabled={isLoading || disabled}
                />

                <div className="flex items-center justify-between w-full gap-1">
                    {/* Left: Document & Image Upload */}
                    <div className="flex items-center gap-0.5 text-gray-500 dark:text-slate-400">
                        <label
                            htmlFor="ai-chat-doc-upload"
                            className={cn(
                                'min-w-[44px] min-h-[44px] flex items-center justify-center hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer rounded-full transition-colors active:scale-95',
                                (isLoading || disabled || isProcessingFile || isListening) && 'opacity-50 pointer-events-none'
                            )}
                            title="Attach Document (PDF, DOCX, TXT)"
                            aria-label="Attach document"
                        >
                            <input
                                id="ai-chat-doc-upload"
                                name="chatDocuments"
                                type="file"
                                accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
                                multiple
                                className="hidden"
                                onChange={handleDocumentUpload}
                                disabled={isLoading || disabled || isProcessingFile || isListening}
                            />
                            {isProcessingFile ? (
                                <Loader2 className="h-5 w-5 animate-spin text-indigo-500" aria-hidden="true" />
                            ) : (
                                <Paperclip className="h-5 w-5" aria-hidden="true" />
                            )}
                        </label>

                        <label
                            htmlFor="ai-chat-image-upload"
                            className={cn(
                                'min-w-[44px] min-h-[44px] flex items-center justify-center hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-gray-100 dark:hover:bg-slate-800 cursor-pointer rounded-full transition-colors active:scale-95',
                                (isLoading || disabled || isProcessingFile || isListening) && 'opacity-50 pointer-events-none'
                            )}
                            title="Attach Image (JPG, PNG, WebP)"
                            aria-label="Attach image"
                        >
                            <input
                                id="ai-chat-image-upload"
                                name="chatImage"
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/gif,image/*"
                                className="hidden"
                                onChange={handleImageUpload}
                                disabled={isLoading || disabled || isProcessingFile || isListening}
                            />
                            <ImageIcon className="h-5 w-5" aria-hidden="true" />
                        </label>
                    </div>

                    {/* Right: Model Switcher, Live Talk & Dynamic Action Button */}
                    <div className="flex items-center gap-1 shrink-0">
                        {activeModel && setActiveModel && (
                            <button
                                type="button"
                                onClick={() => setIsModelSheetOpen(true)}
                                disabled={isLoading || disabled}
                                aria-label="Change AI model"
                                className="min-h-[44px] flex items-center gap-1 px-2.5 text-xs font-semibold text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full transition-colors active:scale-95"
                            >
                                <span className="truncate max-w-[74px]">
                                    {MODEL_CONFIGS[activeModel as keyof typeof MODEL_CONFIGS]?.displayName || 'Model'}
                                </span>
                                <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            </button>
                        )}

                        {!hasComposerContent && !isLoading && !isListening && onStartLiveTalk && (
                            <button
                                type="button"
                                onClick={onStartLiveTalk}
                                disabled={disabled}
                                className="min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center rounded-full transition-all duration-200 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 active:scale-95"
                                title="Live Talk"
                                aria-label="Start Live Talk"
                            >
                                <AudioWaveform className="h-5 w-5" aria-hidden="true" />
                            </button>
                        )}

                        <button
                            type="button"
                            onClick={() => {
                                if (isLoading && onStopGenerating) {
                                    onStopGenerating();
                                } else if (isListening) {
                                    stopRecording(false);
                                } else if (hasComposerContent) {
                                    handleSend();
                                } else {
                                    void handleStartRecording();
                                }
                            }}
                            disabled={(disabled || isProcessingFile) && !isLoading}
                            data-testid="chat-primary-action-btn"
                            className={cn(
                                'min-w-[44px] min-h-[44px] shrink-0 flex items-center justify-center rounded-full transition-all duration-200 active:scale-95 disabled:opacity-60',
                                isLoading
                                    ? 'bg-red-500 text-white hover:bg-red-600 shadow-md shadow-red-500/20'
                                    : isListening
                                        ? 'bg-red-600 text-white hover:bg-red-700 shadow-md shadow-red-600/25'
                                        : hasComposerContent
                                            ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md shadow-indigo-600/20'
                                            : 'bg-gray-100 dark:bg-slate-800 text-gray-600 dark:text-slate-300 hover:bg-gray-200 dark:hover:bg-slate-700'
                            )}
                            title={
                                isLoading
                                    ? 'Stop generating'
                                    : isListening
                                        ? 'Stop and send voice note'
                                        : hasComposerContent
                                            ? 'Send message'
                                            : 'Record voice message'
                            }
                            aria-label={
                                isLoading
                                    ? 'Stop generating'
                                    : isListening
                                        ? 'Stop and send voice note'
                                        : hasComposerContent
                                            ? 'Send message'
                                            : 'Record voice message'
                            }
                        >
                            {isLoading ? (
                                <StopCircle className="h-5 w-5" aria-hidden="true" />
                            ) : isListening || hasComposerContent ? (
                                <Send className="h-4 w-4 ml-0.5" aria-hidden="true" />
                            ) : (
                                <Mic className="h-5 w-5" aria-hidden="true" />
                            )}
                        </button>
                    </div>
                </div>
            </div>

            {/* MWG Top-Layer Bottom Sheet Model Switcher */}
            {activeModel && setActiveModel && (
                <NativeDialog
                    isOpen={isModelSheetOpen}
                    onClose={() => setIsModelSheetOpen(false)}
                    variant="bottom-sheet"
                    ariaLabel="Select AI Model"
                    className="bg-white dark:bg-slate-900 text-gray-900 dark:text-slate-100 max-h-[80vh]"
                >
                    <div className="flex flex-col max-h-[80vh]">
                        <div className="p-4 border-b border-gray-100 dark:border-slate-800 flex justify-between items-center shrink-0">
                            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Select AI Model</h3>
                            <button
                                type="button"
                                aria-label="Close model picker"
                                onClick={() => setIsModelSheetOpen(false)}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-gray-500 dark:text-slate-400 hover:text-gray-700 dark:hover:text-white rounded-full hover:bg-gray-100 dark:hover:bg-slate-800 transition-colors active:scale-95"
                            >
                                <X className="h-5 w-5" aria-hidden="true" />
                            </button>
                        </div>
                        <div className="p-4 overflow-y-auto space-y-2 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
                            {Object.values(MODEL_CONFIGS).map((m) => (
                                <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => {
                                        setActiveModel(m.id);
                                        setIsModelSheetOpen(false);
                                    }}
                                    className={cn(
                                        'w-full min-h-[56px] flex items-center justify-between p-4 rounded-xl text-left transition-colors border active:scale-[0.99]',
                                        activeModel === m.id
                                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200'
                                            : 'border-transparent bg-gray-50 dark:bg-slate-800/70 hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-800 dark:text-slate-200'
                                    )}
                                >
                                    <div>
                                        <div className="font-semibold text-sm">{m.displayName}</div>
                                        <div className="text-xs opacity-75 mt-0.5">
                                            Limit: {m.rpd} req/day · {m.rpm} req/min
                                        </div>
                                    </div>
                                    {activeModel === m.id && (
                                        <div className="h-2.5 w-2.5 rounded-full bg-indigo-500 shrink-0" aria-hidden="true" />
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>
                </NativeDialog>
            )}

            <div className="mt-1.5 text-center text-[11px] text-gray-500 dark:text-slate-400">
                AI can make mistakes. Verify important information.
            </div>
        </div>
    );
};
