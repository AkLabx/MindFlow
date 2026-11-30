import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  Send,
  Mic,
  Paperclip,
  Camera,
  Smile,
  Trash2,
  Lock,
  Pause,
  Play,
  ChevronLeft,
  Pencil,
  X,
} from 'lucide-react';
import { AttachmentBottomSheet } from './AttachmentBottomSheet';
import { QuotedMessagePreview } from './QuotedMessagePreview';
import { MultiPhotoComposerSheet, StagedPhotoItem } from './MultiPhotoComposerSheet';
import { ChatEmojiPicker } from './ChatEmojiPicker';
import { KeyboardAwareBottomBar } from '../../../../components/ui/KeyboardAwareBottomBar';
import { isNativeApp } from '../../../../utils/platform';
import { compressImageToWebP, stripImageExif } from '../../utils/mediaCompression';
import { useNotification } from '../../../../hooks/useNotification';
import { triggerHaptic } from '../../../../lib/haptics';
import { yieldToMain } from '../../../../utils/yieldToMain';
import * as chatApi from '../../api/chatApi';
import { chatCacheService, ChatRoomDraft } from '../../services/chatCacheService';

const hasChatApiExport = (name: string): boolean => Object.keys(chatApi).includes(name);
const hasCacheExport = (name: string): boolean =>
  Boolean(chatCacheService && name in chatCacheService);

const safeNormalizeMime = (raw?: string | null): string =>
  hasChatApiExport('normalizeBaseMimeType') && typeof chatApi.normalizeBaseMimeType === 'function'
    ? chatApi.normalizeBaseMimeType(raw)
    : (raw || '').split(';')[0].trim().toLowerCase();

const safeExtensionForMime = (mime?: string | null, fallback = 'webm'): string => {
  if (hasChatApiExport('getExtensionForMime') && typeof chatApi.getExtensionForMime === 'function') {
    return chatApi.getExtensionForMime(mime, fallback);
  }
  const base = safeNormalizeMime(mime);
  if (base === 'audio/mp4' || base === 'audio/aac') return 'm4a';
  if (base === 'audio/ogg') return 'ogg';
  if (base === 'audio/wav') return 'wav';
  if (base === 'audio/mpeg') return 'mp3';
  return fallback;
};

const MAX_BATCH_PHOTOS = 10;
const WAVEFORM_BAR_COUNT = 18;
const MIN_HOLD_DURATION_MS = 250;
const SLIDE_CANCEL_THRESHOLD_PX = -72;
const SLIDE_LOCK_THRESHOLD_PX = -65;

const PREFERRED_AUDIO_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
  'audio/aac',
  'audio/wav',
];

export function pickSupportedAudioMimeType(): string {
  if (
    typeof MediaRecorder === 'undefined' ||
    typeof MediaRecorder.isTypeSupported !== 'function'
  ) {
    return '';
  }
  for (const mime of PREFERRED_AUDIO_MIMES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore probe error
    }
  }
  return '';
}

export interface BatchMediaUploadItem {
  file: File | Blob;
  name?: string;
  size?: number;
  caption?: string;
  blurPreview?: string | null;
}

interface ChatInputBarProps {
  roomId?: string;
  onSend: (text: string) => void;
  onSendVoice?: (
    audioBlob: Blob,
    durationSecs: number,
    fileExt?: string,
    waveformPeaks?: number[]
  ) => void;
  onUploadMedia: (
    file: File | Blob,
    type: 'image' | 'file',
    metadata?: { name?: string; size?: number; caption?: string; blurPreview?: string | null }
  ) => Promise<void> | void;
  onUploadMediaBatch?: (
    items: BatchMediaUploadItem[],
    onProgress?: (completed: number, total: number) => void
  ) => Promise<boolean | void>;
  onTyping: (isTyping: boolean, activity?: 'typing' | 'recording') => void;
  isUploading: boolean;
  replyingTo: {
    id: string;
    sender_id?: string;
    sender_name?: string;
    text_content: string;
    media_type?: string | null;
    media_url?: string | null;
  } | null;
  onDismissReply: () => void;
  onRestoreDraftReply?: (reply: ChatRoomDraft['replyingTo']) => void;
  isBlocked?: boolean;
  isBlocker?: boolean;
  onUnblock?: () => void;
  editingMessage?: { id: string; text_content: string } | null;
  onSaveEdit?: (messageId: string, newText: string) => Promise<void> | void;
  onCancelEdit?: () => void;
  externalSharedFiles?: File[] | null;
  externalSharedText?: string | null;
  onConsumeExternalShare?: () => void;
}

export const ChatInputBar: React.FC<ChatInputBarProps> = ({
  roomId,
  onSend,
  onSendVoice,
  onUploadMedia,
  onUploadMediaBatch,
  onTyping,
  isUploading,
  replyingTo,
  onDismissReply,
  onRestoreDraftReply,
  isBlocked,
  isBlocker,
  onUnblock,
  editingMessage = null,
  onSaveEdit,
  onCancelEdit,
  externalSharedFiles = null,
  externalSharedText = null,
  onConsumeExternalShare,
}) => {
  const { showToast } = useNotification();
  const [text, setText] = useState('');
  const [isAttachmentOpen, setIsAttachmentOpen] = useState(false);
  const [isEmojiOpen, setIsEmojiOpen] = useState(false);

  // Hold-to-Record / Lock Voice Recording States
  const [isRecording, setIsRecording] = useState(false);
  const [isRecordLocked, setIsRecordLocked] = useState(false);
  const [isRecordPaused, setIsRecordPaused] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [slideOffset, setSlideOffset] = useState({ x: 0, y: 0 });
  const [isDragOver, setIsDragOver] = useState(false);
  const [waveformLevels, setWaveformLevels] = useState<number[]>(() =>
    Array.from({ length: WAVEFORM_BAR_COUNT }, () => 25)
  );
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);

  // Multi-photo staging composer state
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhotoItem[]>([]);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [isPhotoComposerOpen, setIsPhotoComposerOpen] = useState(false);
  const [isSendingBatch, setIsSendingBatch] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ completed: number; total: number } | null>(
    null
  );

  const composerRootRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const negotiatedMimeRef = useRef<string>('');
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const waveformLevelsRef = useRef<number[]>(Array.from({ length: WAVEFORM_BAR_COUNT }, () => 25));

  const segmentStartMsRef = useRef<number>(0);
  const accumulatedMsRef = useRef<number>(0);
  const isRecordingRef = useRef(false);
  const isRecordLockedRef = useRef(false);
  const isStartingRecordingRef = useRef(false);
  const isHoldingPointerRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const pointerUpDuringStartRef = useRef(false);
  const pointerCancelledDuringStartRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const stopAndSendRef = useRef<() => void>(() => {});
  const cancelRecordingRef = useRef<() => void>(() => {});
  const windowPointerListenersRef = useRef<{
    move: (e: PointerEvent) => void;
    up: (e: PointerEvent) => void;
    cancel: (e: PointerEvent) => void;
  } | null>(null);
  const stagedObjectUrlsRef = useRef<Set<string>>(new Set());
  const hydratedDraftRoomRef = useRef<string | null>(null);
  const activeEditingIdRef = useRef<string | null>(null);

  isRecordingRef.current = isRecording;
  isRecordLockedRef.current = isRecordLocked;

  const hasText = text.trim().length > 0;

  // Sync incoming 15-min Edit Message target into composer
  useEffect(() => {
    if (editingMessage && editingMessage.id !== activeEditingIdRef.current) {
      activeEditingIdRef.current = editingMessage.id;
      setText(editingMessage.text_content);
      setIsEmojiOpen(false);
      requestAnimationFrame(() => textareaRef.current?.focus());
    } else if (!editingMessage && activeEditingIdRef.current !== null) {
      activeEditingIdRef.current = null;
      setText('');
    }
  }, [editingMessage]);

  // Hydrate per-room draft on room enter (never overwrite an active edit payload)
  useEffect(() => {
    if (!roomId || hydratedDraftRoomRef.current === roomId) return;
    hydratedDraftRoomRef.current = roomId;
    if (editingMessage || activeEditingIdRef.current) return;
    const draft =
      hasCacheExport('getChatDraft') && typeof chatCacheService.getChatDraft === 'function'
        ? chatCacheService.getChatDraft(roomId)
        : null;
    if (draft) {
      if (draft.text) {
        setText(draft.text);
      }
      if (draft.replyingTo && onRestoreDraftReply) {
        onRestoreDraftReply(draft.replyingTo);
      }
    } else {
      setText('');
    }
  }, [roomId, onRestoreDraftReply, editingMessage]);

  // Persist draft per room (skip overwriting draft while actively editing an existing bubble)
  useEffect(() => {
    if (!roomId || hydratedDraftRoomRef.current !== roomId || editingMessage) return;
    if (hasCacheExport('saveChatDraft') && typeof chatCacheService.saveChatDraft === 'function') {
      chatCacheService.saveChatDraft(roomId, { text, replyingTo });
    }
  }, [roomId, text, replyingTo, editingMessage]);

  // Close Emoji Picker on outside pointerdown or Escape key
  useEffect(() => {
    if (!isEmojiOpen) return;

    const handleOutsidePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (composerRootRef.current && target && !composerRootRef.current.contains(target)) {
        setIsEmojiOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsEmojiOpen(false);
      }
    };

    document.addEventListener('pointerdown', handleOutsidePointerDown);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointerDown);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isEmojiOpen]);

  const revokeUrlSafely = useCallback((url?: string | null) => {
    if (!url) return;
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revoke failures in synthetic environments
    }
    stagedObjectUrlsRef.current.delete(url);
  }, []);

  const clearAllStagedPhotos = useCallback(() => {
    stagedObjectUrlsRef.current.forEach((url) => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    });
    stagedObjectUrlsRef.current.clear();
    setStagedPhotos([]);
    setActivePhotoIndex(0);
    setIsPhotoComposerOpen(false);
    setUploadProgress(null);
  }, []);

  const cleanupRecordingResources = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        audioContextRef.current.close?.();
      } catch {
        // Ignore
      }
      audioContextRef.current = null;
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      } catch {
        // Ignore
      }
      mediaStreamRef.current = null;
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPreviewAudioUrl((prev) => {
      if (prev) revokeUrlSafely(prev);
      return null;
    });
    setIsPreviewPlaying(false);
    setSlideOffset({ x: 0, y: 0 });
  }, [revokeUrlSafely]);

  const handleSelectEmoji = (emoji: string) => {
    setText((prev) => prev + emoji);
    onTyping(true);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  // Auto-resize textarea
  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setText(val);
    onTyping(val.length > 0);

    if (textareaRef.current) {
      textareaRef.current.style.height = '42px';
      const scrollHeight = textareaRef.current.scrollHeight;
      textareaRef.current.style.height = `${Math.min(scrollHeight, 120)}px`;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const isMobile = isNativeApp() || (typeof window !== 'undefined' && window.innerWidth <= 768);
    if (!isMobile && e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!hasText || isUploading) return;
    const cleanText = text.trim();

    if (editingMessage && onSaveEdit) {
      await onSaveEdit(editingMessage.id, cleanText);
      activeEditingIdRef.current = null;
      setText('');
      setIsEmojiOpen(false);
      onTyping(false);
      onCancelEdit?.();
      if (textareaRef.current) {
        textareaRef.current.style.height = '42px';
      }
      return;
    }

    onSend(cleanText);
    setText('');
    setIsEmojiOpen(false);
    onTyping(false);
    if (
      roomId &&
      hasCacheExport('clearChatDraft') &&
      typeof chatCacheService.clearChatDraft === 'function'
    ) {
      chatCacheService.clearChatDraft(roomId);
    }
    if (textareaRef.current) {
      textareaRef.current.style.height = '42px';
    }
  };

  const stagePhotoFiles = useCallback(
    async (pickedFiles: File[]) => {
      if (pickedFiles.length === 0) return;

      const validSizedFiles: File[] = [];
      for (const file of pickedFiles) {
        if (file.size > 25 * 1024 * 1024) {
          showToast({
            title: 'File Too Large',
            message: `"${file.name}" exceeds the 25 MB limit.`,
            variant: 'error',
          });
          continue;
        }
        if (file.type && !file.type.startsWith('image/')) {
          showToast({
            title: 'Unsupported Image',
            message: `"${file.name}" is not a supported image format.`,
            variant: 'error',
          });
          continue;
        }
        validSizedFiles.push(file);
      }

      if (validSizedFiles.length === 0) return;

      const remainingSlots = Math.max(0, MAX_BATCH_PHOTOS - stagedPhotos.length);
      if (remainingSlots <= 0) {
        showToast({
          title: 'Photo Limit Reached',
          message: `You can attach up to ${MAX_BATCH_PHOTOS} photos at once.`,
          variant: 'info',
        });
        return;
      }

      const filesToProcess = validSizedFiles.slice(0, remainingSlots);
      if (validSizedFiles.length > remainingSlots) {
        showToast({
          title: 'Photo Limit',
          message: `Selected the first ${remainingSlots} photos (max ${MAX_BATCH_PHOTOS} per send).`,
          variant: 'info',
        });
      }

      const compressedItems: StagedPhotoItem[] = [];
      for (const file of filesToProcess) {
        try {
          const compressed = await compressImageToWebP(file);
          stagedObjectUrlsRef.current.add(compressed.previewUrl);
          compressedItems.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            originalFile: file,
            uploadBlob: compressed.file,
            previewUrl: compressed.previewUrl,
            blurPreview: compressed.blurPreview ?? null,
            fileName: file.name,
            size: compressed.file.size,
            caption: '',
          });
        } catch {
          const strippedBlob = await stripImageExif(file).catch(() => file);
          const fallbackUrl = URL.createObjectURL(strippedBlob);
          stagedObjectUrlsRef.current.add(fallbackUrl);
          compressedItems.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            originalFile: file,
            uploadBlob: strippedBlob,
            previewUrl: fallbackUrl,
            blurPreview: null,
            fileName: file.name,
            size: strippedBlob.size,
            caption: '',
          });
        }
        await yieldToMain();
      }

      if (compressedItems.length === 0) return;

      setStagedPhotos((prev) => {
        const next = [...prev, ...compressedItems];
        if (prev.length === 0) {
          setActivePhotoIndex(0);
        } else {
          setActivePhotoIndex(prev.length);
        }
        return next;
      });
      setIsPhotoComposerOpen(true);
    },
    [showToast, stagedPhotos.length]
  );

  // Consume external shared files / text pushed via Android Share Intent or PWA Share Target
  useEffect(() => {
    const hasSharedFiles = Boolean(externalSharedFiles && externalSharedFiles.length > 0);
    const hasSharedText = Boolean(externalSharedText && externalSharedText.trim().length > 0);
    if (!hasSharedFiles && !hasSharedText) return;

    if (hasSharedText && externalSharedText) {
      setText((prev) => (prev.trim() ? `${prev.trim()}\n${externalSharedText}` : externalSharedText));
    }

    if (hasSharedFiles && externalSharedFiles) {
      const images: File[] = [];
      const docs: File[] = [];
      for (const f of externalSharedFiles) {
        if (f.type.startsWith('image/')) {
          images.push(f);
        } else {
          docs.push(f);
        }
      }
      if (images.length > 0) {
        void stagePhotoFiles(images);
      }
      for (const doc of docs) {
        void onUploadMedia(doc, 'file', { name: doc.name, size: doc.size });
      }
    }

    onConsumeExternalShare?.();
  }, [externalSharedFiles, externalSharedText, onConsumeExternalShare, onUploadMedia, stagePhotoFiles]);

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const pickedFiles = Array.from(e.target.files || []);
    e.target.value = '';
    await stagePhotoFiles(pickedFiles);
  };

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
      const clipboardItems = e.clipboardData?.items;
      if (!clipboardItems || clipboardItems.length === 0) return;
      const pastedImages: File[] = [];
      for (const item of Array.from(clipboardItems)) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) pastedImages.push(file);
        }
      }
      if (pastedImages.length > 0) {
        e.preventDefault();
        void stagePhotoFiles(pastedImages);
      }
    },
    [stagePhotoFiles]
  );

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      if (!isDragOver) setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragOver(false);
      const droppedFiles = Array.from(e.dataTransfer?.files || []);
      if (droppedFiles.length === 0) return;

      const images = droppedFiles.filter((f) => f.type.startsWith('image/'));
      const nonImages = droppedFiles.filter((f) => !f.type.startsWith('image/'));
      if (images.length > 0) {
        void stagePhotoFiles(images);
      }
      for (const doc of nonImages) {
        void onUploadMedia(doc, 'file', { name: doc.name, size: doc.size });
      }
    },
    [onUploadMedia, stagePhotoFiles]
  );

  const handleRemoveStagedPhoto = useCallback(
    (id: string) => {
      setStagedPhotos((prev) => {
        const target = prev.find((p) => p.id === id);
        if (target) revokeUrlSafely(target.previewUrl);
        const remaining = prev.filter((p) => p.id !== id);
        if (remaining.length === 0) {
          setIsPhotoComposerOpen(false);
          setActivePhotoIndex(0);
        } else {
          setActivePhotoIndex((idx) => Math.min(idx, remaining.length - 1));
        }
        return remaining;
      });
    },
    [revokeUrlSafely]
  );

  const handleUpdateStagedCaption = useCallback((id: string, caption: string) => {
    setStagedPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, caption } : p)));
  }, []);

  const handleSendStagedPhotos = async () => {
    if (stagedPhotos.length === 0 || isSendingBatch || isUploading) return;
    setIsSendingBatch(true);
    setUploadProgress({ completed: 0, total: stagedPhotos.length });

    try {
      const batchPayload: BatchMediaUploadItem[] = stagedPhotos.map((item) => ({
        file: item.uploadBlob,
        name: item.fileName,
        size: item.size,
        caption: item.caption.trim(),
        blurPreview: item.blurPreview ?? null,
      }));

      if (onUploadMediaBatch) {
        const result = await onUploadMediaBatch(batchPayload, (completed, total) => {
          setUploadProgress({ completed, total });
        });
        if (result !== false) {
          clearAllStagedPhotos();
        }
      } else {
        for (let i = 0; i < batchPayload.length; i += 1) {
          const item = batchPayload[i];
          await onUploadMedia(item.file, 'image', {
            name: item.name,
            size: item.size,
            caption: item.caption,
            blurPreview: item.blurPreview ?? null,
          });
          setUploadProgress({ completed: i + 1, total: batchPayload.length });
        }
        clearAllStagedPhotos();
      }
    } finally {
      setIsSendingBatch(false);
    }
  };

  const handleDocSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validation =
      hasChatApiExport('validateChatUploadFile') &&
      typeof chatApi.validateChatUploadFile === 'function'
        ? chatApi.validateChatUploadFile(file)
        : { ok: file.size <= 25 * 1024 * 1024, error: 'File exceeds the 25 MB upload limit.' };
    if (!validation.ok) {
      showToast({
        title: 'Unsupported Attachment',
        message: validation.error || 'Unsupported file.',
        variant: 'error',
      });
      return;
    }

    onUploadMedia(file, 'file', { name: file.name, size: file.size });
  };

  // --- Live AnalyserNode Rolling Speech Waveform Meter ---
  const startWaveformMeter = (stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      audioContextRef.current = ctx;

      const timeDomainData = new Uint8Array(analyser.fftSize);
      const peakHistory = Array.from({ length: WAVEFORM_BAR_COUNT }, () => 22);
      let lastUpdate = 0;

      const tick = (now: number) => {
        if (!isRecordingRef.current) return;
        if (now - lastUpdate >= 90) {
          lastUpdate = now;
          if (typeof analyser.getByteTimeDomainData === 'function') {
            analyser.getByteTimeDomainData(timeDomainData);
            let sumSquares = 0;
            for (let i = 0; i < timeDomainData.length; i += 1) {
              const centered = (timeDomainData[i] - 128) / 128;
              sumSquares += centered * centered;
            }
            const rms = Math.sqrt(sumSquares / Math.max(1, timeDomainData.length));
            const scaledPct = Math.max(18, Math.min(100, Math.round(18 + rms * 340)));
            peakHistory.shift();
            peakHistory.push(scaledPct);
          }
          const snapshot = [...peakHistory];
          waveformLevelsRef.current = snapshot;
          setWaveformLevels(snapshot);
        }
        analyserRafRef.current = requestAnimationFrame(tick);
      };
      analyserRafRef.current = requestAnimationFrame(tick);
    } catch {
      // Headless / WebView fallback keeps subtle bars
    }
  };

  const getElapsedRecordingMs = () => {
    const runningMs =
      segmentStartMsRef.current > 0 ? Math.max(0, Date.now() - segmentStartMsRef.current) : 0;
    return accumulatedMsRef.current + runningMs;
  };

  // --- WhatsApp-Grade Hold-to-Record / Lock Voice Workflow ---
  const startRecording = async (initialMode: 'holding' | 'locked' = 'holding') => {
    if (isRecordingRef.current || isStartingRecordingRef.current || isUploading) return;
    isStartingRecordingRef.current = true;
    pointerUpDuringStartRef.current = false;
    pointerCancelledDuringStartRef.current = false;

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast({
          title: 'Not Supported',
          message: 'Audio recording is not supported on this browser.',
          variant: 'error',
        });
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      if (pointerCancelledDuringStartRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      if (pointerUpDuringStartRef.current && initialMode === 'holding') {
        stream.getTracks().forEach((t) => t.stop());
        showToast({
          title: 'Hold to Record',
          message: 'Hold the mic button while speaking, then release to send.',
          variant: 'info',
        });
        return;
      }

      mediaStreamRef.current = stream;
      const preferredMime = pickSupportedAudioMimeType();
      negotiatedMimeRef.current = preferredMime;

      const mediaRecorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];
      accumulatedMsRef.current = 0;
      segmentStartMsRef.current = Date.now();

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.start(200);
      isRecordingRef.current = true;
      setIsRecording(true);
      setIsRecordLocked(initialMode === 'locked');
      setIsRecordPaused(false);
      setRecordSeconds(0);
      waveformLevelsRef.current = Array.from({ length: WAVEFORM_BAR_COUNT }, () => 25);
      setSlideOffset({ x: 0, y: 0 });
      setIsEmojiOpen(false);
      triggerHaptic('light');
      onTyping(true, 'recording');
      startWaveformMeter(stream);

      timerRef.current = setInterval(() => {
        const secs = Math.floor(getElapsedRecordingMs() / 1000);
        setRecordSeconds(secs);
      }, 250);
    } catch (err) {
      console.error('Microphone permission denied or recording failed:', err);
      showToast({
        title: 'Microphone Error',
        message: 'Could not access microphone. Please check permissions.',
        variant: 'error',
      });
    } finally {
      isStartingRecordingRef.current = false;
    }
  };

  const stopAndSendRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || !isRecordingRef.current) return;

    const totalMs = getElapsedRecordingMs();
    const isShortAccidentalTap = !isRecordLockedRef.current && totalMs < MIN_HOLD_DURATION_MS;
    const durationSecs = Math.max(1, Math.round(totalMs / 1000));
    const recorderMime = safeNormalizeMime(
      recorder.mimeType || negotiatedMimeRef.current || 'audio/webm'
    );
    const finalMime = recorderMime || 'audio/webm';
    const fileExt = safeExtensionForMime(finalMime, 'webm');

    isRecordingRef.current = false;
    setIsRecording(false);
    setIsRecordLocked(false);
    setIsRecordPaused(false);
    setRecordSeconds(0);
    segmentStartMsRef.current = 0;
    accumulatedMsRef.current = 0;

    recorder.onstop = () => {
      const chunks = [...audioChunksRef.current];
      audioChunksRef.current = [];
      mediaRecorderRef.current = null;
      cleanupRecordingResources();

      if (isShortAccidentalTap && chunks.length === 0) {
        onTyping(false, 'recording');
        showToast({
          title: 'Hold to Record',
          message: 'Hold the mic button while speaking, then release to send.',
          variant: 'info',
        });
        return;
      }

      const audioBlob = new Blob(chunks, { type: finalMime });
      if (audioBlob.size <= 0) {
        onTyping(false, 'recording');
        showToast({
          title: 'Voice Note Empty',
          message: 'No audio captured. Please check microphone access and hold while speaking.',
          variant: 'error',
        });
        return;
      }
      const quantizedPeaks = waveformLevelsRef.current.map((lvl) =>
        Math.max(1, Math.min(15, Math.round((lvl / 100) * 15)))
      );
      onTyping(false, 'recording');
      if (onSendVoice) {
        onSendVoice(audioBlob, durationSecs, fileExt, quantizedPeaks);
      }
    };

    try {
      recorder.requestData?.();
    } catch {
      // Ignore if unsupported in test mocks
    }
    try {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        recorder.onstop?.(new Event('stop'));
      }
    } catch {
      cleanupRecordingResources();
    }
  }, [cleanupRecordingResources, onSendVoice, showToast]);

  const cancelRecording = useCallback(() => {
    if (isStartingRecordingRef.current) {
      pointerCancelledDuringStartRef.current = true;
    }
    const recorder = mediaRecorderRef.current;
    isRecordingRef.current = false;
    setIsRecording(false);
    setIsRecordLocked(false);
    setIsRecordPaused(false);
    setRecordSeconds(0);
    segmentStartMsRef.current = 0;
    accumulatedMsRef.current = 0;
    audioChunksRef.current = [];
    onTyping(false, 'recording');

    if (recorder) {
      recorder.onstop = () => {
        mediaRecorderRef.current = null;
        cleanupRecordingResources();
      };
      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          cleanupRecordingResources();
        }
      } catch {
        cleanupRecordingResources();
      }
    } else {
      cleanupRecordingResources();
    }
    triggerHaptic('warning');
  }, [cleanupRecordingResources]);

  const togglePauseLockedRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || !isRecordLocked) return;

    if (!isRecordPaused) {
      accumulatedMsRef.current +=
        segmentStartMsRef.current > 0 ? Date.now() - segmentStartMsRef.current : 0;
      segmentStartMsRef.current = 0;
      try {
        recorder.requestData?.();
        if (typeof recorder.pause === 'function' && recorder.state === 'recording') {
          recorder.pause();
        }
      } catch {
        // Ignore if unsupported
      }
      if (audioChunksRef.current.length > 0) {
        const mime = safeNormalizeMime(
          recorder.mimeType || negotiatedMimeRef.current || 'audio/webm'
        );
        const previewBlob = new Blob(audioChunksRef.current, { type: mime || 'audio/webm' });
        const url = URL.createObjectURL(previewBlob);
        stagedObjectUrlsRef.current.add(url);
        setPreviewAudioUrl(url);
      }
      setIsRecordPaused(true);
    } else {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      setIsPreviewPlaying(false);
      setPreviewAudioUrl((prev) => {
        if (prev) revokeUrlSafely(prev);
        return null;
      });
      segmentStartMsRef.current = Date.now();
      try {
        if (typeof recorder.resume === 'function' && recorder.state === 'paused') {
          recorder.resume();
        }
      } catch {
        // Ignore
      }
      setIsRecordPaused(false);
    }
  };

  const togglePreviewPlayback = () => {
    if (!previewAudioUrl) return;
    if (isPreviewPlaying && previewAudioRef.current) {
      previewAudioRef.current.pause();
      setIsPreviewPlaying(false);
      return;
    }
    const audio = previewAudioRef.current || new Audio(previewAudioUrl);
    audio.muted = false;
    audio.volume = 1;
    previewAudioRef.current = audio;
    audio.onended = () => setIsPreviewPlaying(false);
    audio.play().catch(() => setIsPreviewPlaying(false));
    setIsPreviewPlaying(true);
  };

  stopAndSendRef.current = stopAndSendRecording;
  cancelRecordingRef.current = cancelRecording;

  const detachWindowPointerListeners = useCallback(() => {
    const active = windowPointerListenersRef.current;
    if (!active || typeof window === 'undefined') return;
    window.removeEventListener('pointermove', active.move);
    window.removeEventListener('pointerup', active.up);
    window.removeEventListener('pointercancel', active.cancel);
    windowPointerListenersRef.current = null;
  }, []);

  // Pointer gesture handlers using window listeners so morphing chat-mic-btn -> voice-send-btn never drops release/slide
  const handleMicPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (isUploading || hasText) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    detachWindowPointerListeners();
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    activePointerIdRef.current = e.pointerId ?? null;
    isHoldingPointerRef.current = true;

    const matchesPointer = (ev: PointerEvent) =>
      activePointerIdRef.current === null ||
      ev.pointerId === undefined ||
      ev.pointerId === activePointerIdRef.current;

    const onWindowPointerMove = (ev: PointerEvent) => {
      if (!isHoldingPointerRef.current || !pointerStartRef.current || isRecordLockedRef.current) {
        return;
      }
      if (!matchesPointer(ev)) return;

      const dx = ev.clientX - pointerStartRef.current.x;
      const dy = ev.clientY - pointerStartRef.current.y;

      if (dx < SLIDE_CANCEL_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy)) {
        isHoldingPointerRef.current = false;
        pointerStartRef.current = null;
        activePointerIdRef.current = null;
        detachWindowPointerListeners();
        cancelRecordingRef.current();
        return;
      }

      if (dy < SLIDE_LOCK_THRESHOLD_PX && Math.abs(dy) > Math.abs(dx)) {
        isHoldingPointerRef.current = false;
        pointerStartRef.current = null;
        activePointerIdRef.current = null;
        detachWindowPointerListeners();
        isRecordLockedRef.current = true;
        setIsRecordLocked(true);
        setSlideOffset({ x: 0, y: 0 });
        triggerHaptic('medium');
        return;
      }

      setSlideOffset({
        x: dx < 0 ? Math.max(SLIDE_CANCEL_THRESHOLD_PX, dx) : 0,
        y: dy < 0 ? Math.max(SLIDE_LOCK_THRESHOLD_PX, dy) : 0,
      });
    };

    const onWindowPointerUp = (ev: PointerEvent) => {
      if (!isHoldingPointerRef.current || !matchesPointer(ev)) return;
      isHoldingPointerRef.current = false;
      pointerStartRef.current = null;
      activePointerIdRef.current = null;
      detachWindowPointerListeners();

      if (isStartingRecordingRef.current) {
        pointerUpDuringStartRef.current = true;
        return;
      }
      if (isRecordingRef.current && !isRecordLockedRef.current) {
        stopAndSendRef.current();
      }
    };

    const onWindowPointerCancel = (ev: PointerEvent) => {
      if (!isHoldingPointerRef.current || !matchesPointer(ev)) return;
      isHoldingPointerRef.current = false;
      pointerStartRef.current = null;
      activePointerIdRef.current = null;
      detachWindowPointerListeners();

      if (isStartingRecordingRef.current) {
        pointerCancelledDuringStartRef.current = true;
        return;
      }
      if (isRecordingRef.current && !isRecordLockedRef.current) {
        cancelRecordingRef.current();
      }
    };

    if (typeof window !== 'undefined') {
      windowPointerListenersRef.current = {
        move: onWindowPointerMove,
        up: onWindowPointerUp,
        cancel: onWindowPointerCancel,
      };
      window.addEventListener('pointermove', onWindowPointerMove);
      window.addEventListener('pointerup', onWindowPointerUp);
      window.addEventListener('pointercancel', onWindowPointerCancel);
    }

    startRecording('holding');
  };

  useEffect(() => {
    return () => {
      detachWindowPointerListeners();
      cleanupRecordingResources();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      stagedObjectUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore
        }
      });
      stagedObjectUrlsRef.current.clear();
    };
  }, [cleanupRecordingResources, detachWindowPointerListeners]);

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  if (isBlocked) {
    return (
      <KeyboardAwareBottomBar
        hasGlobalFooter={false}
        position="relative"
        className="!p-3 bg-slate-50 dark:bg-slate-950"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 text-center text-[13px] text-slate-500 dark:text-slate-400 font-medium shadow-xs">
          You cannot reply to this conversation.
        </div>
      </KeyboardAwareBottomBar>
    );
  }

  if (isBlocker) {
    return (
      <KeyboardAwareBottomBar
        hasGlobalFooter={false}
        position="relative"
        className="!p-3 bg-slate-50 dark:bg-slate-950 flex items-center gap-2"
      >
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-3 text-center flex-1 text-[13px] text-slate-500 dark:text-slate-400 font-medium shadow-xs">
          You have blocked this contact.
        </div>
        <button
          type="button"
          onClick={onUnblock}
          className="min-h-[44px] px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-xl shadow-xs active:scale-95 transition-all cursor-pointer"
        >
          Unblock
        </button>
      </KeyboardAwareBottomBar>
    );
  }

  return (
    <KeyboardAwareBottomBar
      hasGlobalFooter={false}
      position="relative"
      className="!px-2.5 !pt-1 !pb-[max(0.625rem,env(safe-area-inset-bottom,0px))] bg-transparent shadow-none border-none z-20"
    >
      {/* Hidden File Pickers (Gallery multiple <=10 vs Camera environment capture) */}
      <input
        type="file"
        ref={galleryInputRef}
        accept="image/*"
        multiple
        data-testid="chat-gallery-input"
        className="hidden"
        onChange={handleImageSelect}
      />
      <input
        type="file"
        ref={cameraInputRef}
        accept="image/*"
        capture="environment"
        data-testid="chat-camera-input"
        className="hidden"
        onChange={handleImageSelect}
      />
      <input
        type="file"
        ref={docInputRef}
        accept=".pdf,.doc,.docx,.txt,audio/*"
        data-testid="chat-doc-input"
        className="hidden"
        onChange={handleDocSelect}
      />

      {/* Attachment Sheet */}
      <AttachmentBottomSheet
        isOpen={isAttachmentOpen}
        onClose={() => setIsAttachmentOpen(false)}
        onPickImage={() => galleryInputRef.current?.click()}
        onPickCamera={() => cameraInputRef.current?.click()}
        onPickDocument={() => docInputRef.current?.click()}
        onComingSoon={(feature) =>
          showToast({
            title: 'Coming Soon',
            message: `${feature} is coming soon in MindFlow!`,
            variant: 'info',
          })
        }
      />

      {/* Pre-Send Multi-Photo Preview & Caption Composer */}
      <MultiPhotoComposerSheet
        isOpen={isPhotoComposerOpen}
        items={stagedPhotos}
        activeIndex={activePhotoIndex}
        onChangeActiveIndex={setActivePhotoIndex}
        onUpdateCaption={handleUpdateStagedCaption}
        onRemoveItem={handleRemoveStagedPhoto}
        onAddMore={() => galleryInputRef.current?.click()}
        onClose={clearAllStagedPhotos}
        onSend={handleSendStagedPhotos}
        isSending={isSendingBatch || isUploading}
        uploadProgress={uploadProgress}
        maxPhotos={MAX_BATCH_PHOTOS}
      />

      {/* Quoted Message Preview pinned above input */}
      {replyingTo && (
        <QuotedMessagePreview
          message={replyingTo}
          onDismiss={onDismissReply}
          variant="inputBar"
        />
      )}

      {/* Editing Existing Message Banner */}
      {editingMessage && (
        <div
          data-testid="chat-editing-banner"
          className="mb-1.5 px-3 py-2 rounded-2xl bg-indigo-50/95 dark:bg-indigo-950/60 border border-indigo-200/80 dark:border-indigo-800/80 flex items-center justify-between gap-2 shadow-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Pencil size={15} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 leading-tight">
                Editing message
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {editingMessage.text_content}
              </div>
            </div>
          </div>
          <button
            type="button"
            data-testid="chat-cancel-edit-btn"
            onClick={() => {
              activeEditingIdRef.current = null;
              setText('');
              onCancelEdit?.();
            }}
            aria-label="Cancel message edit"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-500 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>
      )}

      {/* Composer + Categorized Emoji Drawer + Drag-Drop Wrapper */}
      <div
        ref={composerRootRef}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative w-full rounded-[28px] transition-all ${
          isDragOver ? 'ring-2 ring-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20' : ''
        }`}
      >
        {isEmojiOpen && !isRecording && (
          <ChatEmojiPicker
            onSelectEmoji={handleSelectEmoji}
            onClose={() => setIsEmojiOpen(false)}
          />
        )}

        {/* Slide-Up Lock Pill Hint while Holding Mic */}
        {isRecording && !isRecordLocked && (
          <div
            data-testid="voice-lock-hint"
            style={{ transform: `translateY(${Math.min(0, slideOffset.y * 0.5)}px)` }}
            className="absolute right-1 -top-14 flex flex-col items-center gap-0.5 px-2.5 py-2 rounded-full bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-lg pointer-events-none"
          >
            <Lock size={14} className="text-indigo-600 dark:text-indigo-400" />
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
              Lock
            </span>
          </div>
        )}

        {/* Main MindFlow Dual-Capsule Layout (Option A items-end alignment) */}
        <div className="flex items-end gap-2 w-full">
          {/* Left Input Capsule */}
          <div className="flex-1 min-w-0 bg-white dark:bg-slate-900 rounded-[26px] px-2 py-0.5 flex items-end gap-0.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)] border border-slate-200/90 dark:border-slate-800 focus-within:border-indigo-500/80 dark:focus-within:border-indigo-400/80 transition-all">
            {isRecording ? (
              /* Recording Mode inside Capsule */
              <div
                data-testid="voice-recording-bar"
                className="flex items-center justify-between gap-2 w-full min-h-[44px] px-2 py-1 select-none"
              >
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`w-2.5 h-2.5 rounded-full bg-rose-500 ${
                      isRecordPaused ? '' : 'animate-ping'
                    }`}
                  />
                  <span
                    data-testid="voice-recording-timer"
                    className="text-sm font-bold text-rose-500 font-mono tabular-nums"
                  >
                    {formatTimer(recordSeconds)}
                  </span>
                </div>

                {/* Live AnalyserNode Waveform Bars */}
                <div
                  data-testid="voice-recording-waveform"
                  className="flex-1 flex items-center justify-center gap-[2px] h-7 overflow-hidden px-1"
                  aria-hidden="true"
                >
                  {waveformLevels.map((lvl, idx) => (
                    <span
                      key={idx}
                      style={{ height: `${lvl}%` }}
                      className="w-[2.5px] rounded-full bg-indigo-500/80 dark:bg-indigo-400/80 transition-[height] duration-75"
                    />
                  ))}
                </div>

                {isRecordLocked ? (
                  <div className="flex items-center gap-1 shrink-0">
                    {isRecordPaused && previewAudioUrl && (
                      <button
                        type="button"
                        onClick={togglePreviewPlayback}
                        data-testid="voice-preview-toggle-btn"
                        aria-label={isPreviewPlaying ? 'Pause preview' : 'Play preview'}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 active:scale-95 transition-transform cursor-pointer"
                      >
                        {isPreviewPlaying ? <Pause size={16} /> : <Play size={16} />}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={togglePauseLockedRecording}
                      data-testid="voice-pause-resume-btn"
                      aria-label={isRecordPaused ? 'Resume recording' : 'Pause recording'}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
                    >
                      {isRecordPaused ? <Mic size={17} /> : <Pause size={17} />}
                    </button>

                    <button
                      type="button"
                      onClick={cancelRecording}
                      data-testid="voice-cancel-btn"
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-full active:scale-95 transition-all cursor-pointer"
                      aria-label="Discard voice recording"
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                ) : (
                  <div
                    style={{ transform: `translateX(${slideOffset.x * 0.45}px)` }}
                    className="flex items-center gap-1 text-xs font-medium text-slate-400 dark:text-slate-500 shrink-0 pr-1"
                  >
                    <ChevronLeft size={14} className="animate-pulse" />
                    <span>Slide to cancel</span>
                  </div>
                )}
              </div>
            ) : (
              /* Normal Typing Mode inside Capsule (Option A Pin Alignment) */
              <>
                <button
                  type="button"
                  onClick={() => setIsEmojiOpen((prev) => !prev)}
                  data-testid="chat-emoji-toggle-btn"
                  className={`min-w-[44px] min-h-[44px] mb-0.5 flex items-center justify-center rounded-full active:scale-95 transition-all shrink-0 cursor-pointer ${
                    isEmojiOpen
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
                  }`}
                  aria-label="Toggle emoji picker"
                >
                  <Smile size={22} strokeWidth={1.8} />
                </button>

                <textarea
                  ref={textareaRef}
                  value={text}
                  onChange={handleTextChange}
                  onKeyDown={handleKeyDown}
                  onPaste={handlePaste}
                  onFocus={() => setIsEmojiOpen(false)}
                  onBlur={() => onTyping(false)}
                  placeholder="Message..."
                  rows={1}
                  className="flex-1 min-w-0 bg-transparent border-none text-[15px] text-slate-900 dark:text-slate-100 focus:ring-0 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500 min-h-[42px] max-h-[120px] py-[10px] resize-none overflow-y-auto leading-tight"
                />

                {/* Option A: Horizontal [Pin][Camera] when idle -> compact vertical bottom-aligned [Pin] when typing */}
                <div
                  data-testid="chat-composer-trailing-actions"
                  data-layout-mode={hasText ? 'typing-compact' : 'idle-inline'}
                  className={`shrink-0 mb-0.5 flex ${
                    hasText
                      ? 'flex-col items-center justify-end'
                      : 'flex-row items-center gap-0.5'
                  }`}
                >
                  <button
                    type="button"
                    data-testid="chat-pin-btn"
                    data-layout-mode={hasText ? 'typing-compact' : 'idle-inline'}
                    onClick={() => setIsAttachmentOpen(true)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-95 transition-all shrink-0 cursor-pointer"
                    aria-label="Attach file"
                  >
                    <Paperclip size={20} strokeWidth={1.8} className="rotate-45" />
                  </button>

                  {!hasText && (
                    <button
                      type="button"
                      data-testid="chat-camera-btn"
                      onClick={() => cameraInputRef.current?.click()}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-95 transition-all shrink-0 cursor-pointer"
                      aria-label="Camera shortcut"
                    >
                      <Camera size={20} strokeWidth={1.8} />
                    </button>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Right Action Button (48x48px) */}
          {isRecording ? (
            <button
              type="button"
              onClick={stopAndSendRecording}
              data-testid="voice-send-btn"
              className="w-12 h-12 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-500/25 active:scale-90 transition-transform cursor-pointer"
              aria-label="Send voice message"
            >
              <Send size={19} fill="white" className="ml-0.5" />
            </button>
          ) : hasText ? (
            <button
              type="button"
              onClick={() => handleSubmit()}
              disabled={isUploading}
              data-testid="chat-send-btn"
              className="w-12 h-12 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-500/25 active:scale-90 transition-transform disabled:opacity-50 cursor-pointer"
              aria-label="Send message"
            >
              <Send size={19} fill="white" className="ml-0.5" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="chat-mic-btn"
              onPointerDown={handleMicPointerDown}
              onClick={(e) => {
                // Keyboard accessibility activation (Enter/Space)
                if (e.detail === 0 && !isRecordingRef.current) {
                  startRecording('locked');
                }
              }}
              className="w-12 h-12 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-500/25 active:scale-95 transition-transform touch-none select-none cursor-pointer"
              aria-label="Hold to record voice note"
              title="Hold to record, slide left to cancel, slide up to lock"
            >
              <Mic size={21} strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>
    </KeyboardAwareBottomBar>
  );
};

// Aliased export for backwards compatibility
export const WhatsAppInputBar = ChatInputBar;
