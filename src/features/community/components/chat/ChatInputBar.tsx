import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Send, Mic, Paperclip, Camera, Smile, Trash2 } from 'lucide-react';
import { AttachmentBottomSheet } from './AttachmentBottomSheet';
import { QuotedMessagePreview } from './QuotedMessagePreview';
import { MultiPhotoComposerSheet, StagedPhotoItem } from './MultiPhotoComposerSheet';
import { KeyboardAwareBottomBar } from '../../../../components/ui/KeyboardAwareBottomBar';
import { isNativeApp } from '../../../../utils/platform';
import { compressImageToWebP } from '../../utils/mediaCompression';
import { useNotification } from '../../../../hooks/useNotification';

const MAX_BATCH_PHOTOS = 10;

export interface BatchMediaUploadItem {
  file: File | Blob;
  name?: string;
  size?: number;
  caption?: string;
}

interface ChatInputBarProps {
  onSend: (text: string) => void;
  onSendVoice?: (audioBlob: Blob, durationSecs: number) => void;
  onUploadMedia: (
    file: File | Blob,
    type: 'image' | 'file',
    metadata?: { name?: string; size?: number; caption?: string }
  ) => Promise<void> | void;
  onUploadMediaBatch?: (
    items: BatchMediaUploadItem[],
    onProgress?: (completed: number, total: number) => void
  ) => Promise<boolean | void>;
  onTyping: (isTyping: boolean) => void;
  isUploading: boolean;
  replyingTo: {
    id: string;
    sender_name?: string;
    text_content: string;
    media_type?: string | null;
  } | null;
  onDismissReply: () => void;
  isBlocked?: boolean;
  isBlocker?: boolean;
  onUnblock?: () => void;
}

export const ChatInputBar: React.FC<ChatInputBarProps> = ({
  onSend,
  onSendVoice,
  onUploadMedia,
  onUploadMediaBatch,
  onTyping,
  isUploading,
  replyingTo,
  onDismissReply,
  isBlocked,
  isBlocker,
  onUnblock,
}) => {
  const { showToast } = useNotification();
  const [text, setText] = useState('');
  const [isAttachmentOpen, setIsAttachmentOpen] = useState(false);
  const [isEmojiOpen, setIsEmojiOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);

  // Multi-photo staging composer state
  const [stagedPhotos, setStagedPhotos] = useState<StagedPhotoItem[]>([]);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [isPhotoComposerOpen, setIsPhotoComposerOpen] = useState(false);
  const [isSendingBatch, setIsSendingBatch] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ completed: number; total: number } | null>(
    null
  );

  const QUICK_EMOJIS = ['😀', '😂', '😍', '🔥', '👍', '🙏', '🎉', '💯', '✨', '📚', '💡', '✍️', '🤔', '🙌', '💪', '🎯'];

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<any>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const stagedObjectUrlsRef = useRef<Set<string>>(new Set());

  const hasText = text.trim().length > 0;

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

  const handleSelectEmoji = (emoji: string) => {
    setText((prev) => prev + emoji);
    onTyping(true);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  // Auto-resize textarea
  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setText(e.target.value);
    onTyping(e.target.value.length > 0);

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

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!hasText || isUploading) return;
    onSend(text.trim());
    setText('');
    setIsEmojiOpen(false);
    onTyping(false);
    if (textareaRef.current) {
      textareaRef.current.style.height = '42px';
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const pickedFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (pickedFiles.length === 0) return;

    const remainingSlots = Math.max(0, MAX_BATCH_PHOTOS - stagedPhotos.length);
    if (remainingSlots <= 0) {
      showToast({
        title: 'Photo Limit Reached',
        message: `You can attach up to ${MAX_BATCH_PHOTOS} photos at once.`,
        variant: 'info',
      });
      return;
    }

    const filesToProcess = pickedFiles.slice(0, remainingSlots);
    if (pickedFiles.length > remainingSlots) {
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
          fileName: file.name,
          size: compressed.file.size,
          caption: '',
        });
      } catch {
        const fallbackUrl = URL.createObjectURL(file);
        stagedObjectUrlsRef.current.add(fallbackUrl);
        compressedItems.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          originalFile: file,
          uploadBlob: file,
          previewUrl: fallbackUrl,
          fileName: file.name,
          size: file.size,
          caption: '',
        });
      }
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
  };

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
    if (!file) return;
    onUploadMedia(file, 'file', { name: file.name, size: file.size });
    e.target.value = '';
  };

  // --- Voice Recording Workflow ---
  const startRecording = async () => {
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast({
          title: 'Not Supported',
          message: 'Audio recording is not supported on this browser.',
          variant: 'error',
        });
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.start(200);
      setIsRecording(true);
      setRecordSeconds(0);

      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(15);
      }

      timerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch (err) {
      console.error('Microphone permission denied or recording failed:', err);
      showToast({
        title: 'Microphone Error',
        message: 'Could not access microphone. Please check permissions.',
        variant: 'error',
      });
    }
  };

  const stopAndSendRecording = () => {
    if (!mediaRecorderRef.current || !isRecording) return;

    clearInterval(timerRef.current);
    const duration = recordSeconds;

    mediaRecorderRef.current.onstop = () => {
      const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
      if (duration > 0 && onSendVoice) {
        onSendVoice(audioBlob, duration);
      }
      mediaRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };

    mediaRecorderRef.current.stop();
    setIsRecording(false);
    setRecordSeconds(0);
  };

  const cancelRecording = () => {
    if (!mediaRecorderRef.current) return;
    clearInterval(timerRef.current);
    mediaRecorderRef.current.onstop = () => {
      mediaRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
    };
    mediaRecorderRef.current.stop();
    setIsRecording(false);
    setRecordSeconds(0);
  };

  useEffect(() => {
    return () => {
      clearInterval(timerRef.current);
      mediaRecorderRef.current?.stream.getTracks().forEach((t) => t.stop());
      stagedObjectUrlsRef.current.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore
        }
      });
      stagedObjectUrlsRef.current.clear();
    };
  }, []);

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
        accept=".pdf,.doc,.docx,.txt"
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

      {/* Quick Emoji Strip */}
      {isEmojiOpen && (
        <div className="mb-2 p-1.5 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-md flex items-center gap-1 overflow-x-auto no-scrollbar">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => handleSelectEmoji(emoji)}
              className="min-w-[44px] min-h-[44px] text-xl flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-90 transition-transform shrink-0 cursor-pointer"
              aria-label={`Insert ${emoji}`}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Main MindFlow Dual-Capsule Layout */}
      <div className="flex items-end gap-2 w-full">
        {/* Left Input Capsule */}
        <div className="flex-1 min-w-0 bg-white dark:bg-slate-900 rounded-[26px] px-2 py-0.5 flex items-center gap-0.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)] border border-slate-200/90 dark:border-slate-800 focus-within:border-indigo-500/80 dark:focus-within:border-indigo-400/80 transition-all">
          {isRecording ? (
            /* Recording Mode inside Capsule */
            <div className="flex items-center justify-between w-full min-h-[44px] px-2 select-none">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping" />
                <span className="text-sm font-semibold text-rose-500 font-mono">
                  {formatTimer(recordSeconds)}
                </span>
              </div>
              <button
                type="button"
                onClick={cancelRecording}
                className="min-h-[44px] flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-rose-500 px-3 rounded-full active:scale-95 transition-all cursor-pointer"
              >
                <Trash2 size={16} /> Cancel
              </button>
            </div>
          ) : (
            /* Normal Typing Mode inside Capsule */
            <>
              <button
                type="button"
                onClick={() => setIsEmojiOpen((prev) => !prev)}
                className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full active:scale-95 transition-all shrink-0 cursor-pointer ${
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
                placeholder="Message..."
                rows={1}
                className="flex-1 bg-transparent border-none text-[15px] text-slate-900 dark:text-slate-100 focus:ring-0 outline-none placeholder:text-slate-400 dark:placeholder:text-slate-500 min-h-[42px] max-h-[120px] py-[10px] resize-none overflow-y-auto leading-tight"
              />

              <button
                type="button"
                onClick={() => setIsAttachmentOpen(true)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-95 transition-all shrink-0 cursor-pointer"
                aria-label="Attach file"
              >
                <Paperclip size={20} strokeWidth={1.8} className="rotate-45" />
              </button>

              {!hasText && (
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-95 transition-all shrink-0 cursor-pointer"
                  aria-label="Camera shortcut"
                >
                  <Camera size={20} strokeWidth={1.8} />
                </button>
              )}
            </>
          )}
        </div>

        {/* Right MindFlow Indigo-Purple Action Button (48px) */}
        {isRecording ? (
          <button
            type="button"
            onClick={stopAndSendRecording}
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
            onClick={startRecording}
            className="w-12 h-12 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-500/25 active:scale-90 transition-transform cursor-pointer"
            aria-label="Record voice note"
          >
            <Mic size={21} strokeWidth={2.2} />
          </button>
        )}
      </div>
    </KeyboardAwareBottomBar>
  );
};

// Aliased export for backwards compatibility
export const WhatsAppInputBar = ChatInputBar;
