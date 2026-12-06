import type { ChatMessage } from '../../api/chatApi';
import { formatMessageTime } from '../../utils/chatTheme';
import type { MediaLightboxItem } from './MediaLightbox';

export const INITIAL_PAGE_SIZE = 50;
export const PHOTO_UPLOAD_CONCURRENCY = 2;
export const FALLBACK_DELETE_WINDOW_MS = 60 * 60 * 60 * 1000;

export function generateUuidFallback(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function buildRoomLightboxItems(
  messages: ChatMessage[] | undefined,
  currentUserId: string | undefined,
  otherParticipantName: string | undefined
): MediaLightboxItem[] {
  if (!messages) return [];
  return messages
    .filter((m) => !m.deleted_at && m.media_type === 'image' && Boolean(m.media_url))
    .map((m) => ({
      id: m.id,
      url: m.media_url!,
      senderName: m.sender_id === currentUserId ? 'You' : otherParticipantName || 'User',
      timestamp: formatMessageTime(m.created_at),
      caption: m.text_content || null,
      fileName: m.file_name || null,
    }));
}

export function computeCanDeleteForEveryone(
  deleteTarget: { isMine: boolean; createdAt?: string } | null,
  windowMs: number
): boolean {
  return Boolean(
    deleteTarget &&
      deleteTarget.isMine &&
      deleteTarget.createdAt &&
      Date.now() - new Date(deleteTarget.createdAt).getTime() <= windowMs
  );
}
