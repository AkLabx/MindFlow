import * as CapacitorCore from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { create } from 'zustand';
import { stripImageExif } from '../utils/mediaCompression';

const { Capacitor } = CapacitorCore;

interface SharedInboxNativeItem {
  name: string;
  mimeType: string;
  size: number;
  cachePath: string;
}

interface SharedInboxNativeBatch {
  text: string;
  items: SharedInboxNativeItem[];
  receivedAt: number;
}

interface SharedInboxPluginContract {
  getPendingShare: () => Promise<{ batch: SharedInboxNativeBatch | null }>;
  clearPendingShare: () => Promise<void>;
  addListener: (
    eventName: 'shareReceived',
    handler: (batch: SharedInboxNativeBatch) => void
  ) => Promise<{ remove: () => Promise<void> }>;
}

let cachedSharedInbox: SharedInboxPluginContract | null | undefined;
function getSharedInboxPlugin(): SharedInboxPluginContract | null {
  if (cachedSharedInbox !== undefined) return cachedSharedInbox;
  if (
    Object.keys(CapacitorCore).includes('registerPlugin') &&
    typeof CapacitorCore.registerPlugin === 'function'
  ) {
    cachedSharedInbox = CapacitorCore.registerPlugin<SharedInboxPluginContract>('SharedInbox');
  } else {
    cachedSharedInbox = null;
  }
  return cachedSharedInbox;
}
const MF_SHARE_TARGET_CACHE = 'mf-share-target-v1';

export interface IncomingSharePayload {
  text: string;
  files: File[];
  receivedAt: number;
  targetRoomId?: string;
}

interface PendingShareStoreState {
  pendingShare: IncomingSharePayload | null;
  setPendingShare: (payload: IncomingSharePayload | null) => void;
  clearPendingShare: () => void;
}

export const usePendingShareStore = create<PendingShareStoreState>((set) => ({
  pendingShare: null,
  setPendingShare: (pendingShare) => set({ pendingShare }),
  clearPendingShare: () => set({ pendingShare: null }),
}));

function base64ToBlob(base64: string, mimeType: string): Blob {
  const pure = base64.includes(',') ? base64.split(',')[1] : base64;
  const byteChars = atob(pure);
  const byteArrays: Uint8Array[] = [];
  for (let offset = 0; offset < byteChars.length; offset += 8192) {
    const slice = byteChars.slice(offset, offset + 8192);
    const bytes = new Uint8Array(slice.length);
    for (let i = 0; i < slice.length; i += 1) {
      bytes[i] = slice.charCodeAt(i);
    }
    byteArrays.push(bytes);
  }
  return new Blob(byteArrays as BlobPart[], { type: mimeType || 'application/octet-stream' });
}

async function blobToBase64(blob: Blob): Promise<string> {
  if (typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return btoa(binary);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      resolve(result.includes(',') ? result.split(',')[1] : result);
    };
    reader.onerror = () => reject(new Error('Failed reading media bytes'));
    reader.readAsDataURL(blob);
  });
}

async function convertNativeBatchToPayload(
  batch: SharedInboxNativeBatch | null
): Promise<IncomingSharePayload | null> {
  if (!batch) return null;
  const files: File[] = [];

  for (const item of batch.items || []) {
    try {
      const readRes = await Filesystem.readFile({
        path: item.cachePath,
        directory: Directory.Cache,
      });
      const blob =
        readRes.data instanceof Blob
          ? readRes.data
          : base64ToBlob(String(readRes.data || ''), item.mimeType);
      const rawFile = new File([blob], item.name || 'shared_media', {
        type: item.mimeType || 'application/octet-stream',
      });
      const cleanBlob = rawFile.type.startsWith('image/')
        ? await stripImageExif(rawFile).catch(() => rawFile)
        : rawFile;
      const cleanFile =
        cleanBlob instanceof File
          ? cleanBlob
          : new File([cleanBlob], item.name || 'shared_media', {
              type: cleanBlob.type || rawFile.type,
            });
      files.push(cleanFile);
    } catch (err) {
      console.warn('[ShareBridge] Failed reading native staged file:', err);
    }
  }

  if (files.length === 0 && !batch.text?.trim()) return null;
  return {
    text: batch.text || '',
    files,
    receivedAt: batch.receivedAt || Date.now(),
  };
}

export async function consumePendingExternalShare(): Promise<IncomingSharePayload | null> {
  // 1. Native Android SharedInbox check
  const sharedInbox = getSharedInboxPlugin();
  if (Capacitor.isNativePlatform() && sharedInbox) {
    try {
      const { batch } = await sharedInbox.getPendingShare();
      if (batch) {
        const payload = await convertNativeBatchToPayload(batch);
        await sharedInbox.clearPendingShare().catch(() => {});
        if (payload) {
          usePendingShareStore.getState().setPendingShare(payload);
          return payload;
        }
      }
    } catch (err) {
      console.warn('[ShareBridge] Native SharedInbox read warning:', err);
    }
  }

  // 2. Installed PWA Service Worker Cache Storage check
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MF_SHARE_TARGET_CACHE);
      const manifestRes = await cache.match('/__mf_share_manifest__');
      if (manifestRes) {
        const manifest = (await manifestRes.json()) as {
          text?: string;
          items?: { cacheKey: string; name: string; mimeType: string }[];
          receivedAt?: number;
        };
        const files: File[] = [];
        for (const item of manifest.items || []) {
          const fileRes = await cache.match(item.cacheKey);
          if (fileRes) {
            const blob = await fileRes.blob();
            const rawFile = new File([blob], item.name || 'shared_item', {
              type: item.mimeType || blob.type || 'application/octet-stream',
            });
            const cleanBlob = rawFile.type.startsWith('image/')
              ? await stripImageExif(rawFile).catch(() => rawFile)
              : rawFile;
            files.push(
              cleanBlob instanceof File
                ? cleanBlob
                : new File([cleanBlob], item.name || 'shared_item', {
                    type: cleanBlob.type || rawFile.type,
                  })
            );
            await cache.delete(item.cacheKey);
          }
        }
        await cache.delete('/__mf_share_manifest__');

        if (files.length > 0 || (manifest.text && manifest.text.trim())) {
          const payload: IncomingSharePayload = {
            text: manifest.text || '',
            files,
            receivedAt: manifest.receivedAt || Date.now(),
          };
          usePendingShareStore.getState().setPendingShare(payload);
          return payload;
        }
      }
    } catch {
      // Ignore unavailable cache environments (e.g. jsdom)
    }
  }

  return null;
}

export function attachNativeShareListener(): () => void {
  const sharedInbox = getSharedInboxPlugin();
  if (!Capacitor.isNativePlatform() || !sharedInbox) return () => {};
  let removeHandle: { remove: () => Promise<void> } | null = null;

  sharedInbox
    .addListener('shareReceived', async (batch) => {
      const payload = await convertNativeBatchToPayload(batch);
      await sharedInbox.clearPendingShare().catch(() => {});
      if (payload) {
        usePendingShareStore.getState().setPendingShare(payload);
        if (typeof window !== 'undefined' && !window.location.hash.includes('/messages')) {
          window.location.hash = '#/messages';
        }
      }
    })
    .then((h) => {
      removeHandle = h;
    })
    .catch(() => {});

  return () => {
    removeHandle?.remove().catch(() => {});
  };
}

/**
 * Shares an outgoing chat photo/doc/voice/text cleanly to Android Share Sheet / WhatsApp / Other Apps.
 * Downloads signed bytes first so private chat_media URLs share the actual binary file cleanly.
 */
export async function shareChatMediaOut(options: {
  url?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  title?: string;
  text?: string;
}): Promise<'shared' | 'copied' | 'cancelled'> {
  const { url, fileName, mimeType, title = 'Shared from MindFlow', text } = options;

  if (url) {
    const cleanFileName =
      (fileName || url.split('?')[0].split('/').pop() || 'mindflow-media.webp')
        .replace(/[^a-zA-Z0-9._-]/g, '_') || 'mindflow-media.webp';

    try {
      const response = await fetch(url);
      if (response.ok) {
        const blob = await response.blob();
        const effectiveMime = mimeType || blob.type || 'application/octet-stream';

        if (Capacitor.isNativePlatform()) {
          const base64 = await blobToBase64(blob);
          const written = await Filesystem.writeFile({
            path: cleanFileName,
            data: base64,
            directory: Directory.Cache,
          });
          await Share.share({
            title,
            text: text || undefined,
            url: written.uri,
            dialogTitle: 'Share via',
          });
          return 'shared';
        }

        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          const file = new File([blob], cleanFileName, { type: effectiveMime });
          if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
            await navigator.share({
              title,
              text: text || undefined,
              files: [file],
            });
            return 'shared';
          }
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || String(err?.message || '').toLowerCase().includes('cancel')) {
        return 'cancelled';
      }
      // Fall through to text/URL share fallback
    }
  }

  if (Capacitor.isNativePlatform()) {
    try {
      await Share.share({
        title,
        text: text || undefined,
        url: url || undefined,
        dialogTitle: 'Share via',
      });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  } else if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text: text || undefined, url: url || undefined });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }

  const fallbackText = [text, url].filter(Boolean).join('\n');
  if (fallbackText && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(fallbackText).catch(() => {});
    return 'copied';
  }

  return 'cancelled';
}
