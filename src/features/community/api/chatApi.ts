import { supabase } from '../../../lib/supabase';
import { DB_RPCS, DB_TABLES } from '../../../config/dbTables';
import { chatCacheService } from '../services/chatCacheService';

export const CHAT_MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB (matches chat_media.file_size_limit)
export const DELETE_FOR_EVERYONE_WINDOW_MS = 60 * 60 * 60 * 1000; // 60h server limit
export const EDIT_MESSAGE_WINDOW_MS = 15 * 60 * 1000; // 15m edit window
export const MAX_FORWARD_ROOMS = 5;
const SIGNED_URL_CACHE_MS = 45 * 60 * 1000;

const signedUrlCache = new Map<string, { signedUrl: string; expiresAtMs: number }>();

export function extractChatMediaStoragePath(urlOrPath?: string | null): string | null {
  if (!urlOrPath || typeof urlOrPath !== 'string') return null;
  const trimmed = urlOrPath.trim();
  if (!trimmed || trimmed.startsWith('blob:') || trimmed.startsWith('data:')) return null;
  const marker = 'chat_media/';
  const idx = trimmed.indexOf(marker);
  if (idx !== -1) {
    const after = trimmed.slice(idx + marker.length).split('?')[0].split('#')[0];
    return after || null;
  }
  if (!/^https?:/i.test(trimmed) && trimmed.includes('/')) {
    return trimmed.split('?')[0];
  }
  return null;
}

export function canonicalizeChatMediaUrl(urlOrPath?: string | null): string | null | undefined {
  if (!urlOrPath) return urlOrPath;
  const storagePath = extractChatMediaStoragePath(urlOrPath);
  if (!storagePath) return urlOrPath;
  if (urlOrPath.includes('?token=')) {
    const prefix = urlOrPath.split('chat_media/')[0];
    return `${prefix}chat_media/${storagePath}`;
  }
  return urlOrPath;
}

export async function resolveChatMediaUrls(
  urls: (string | null | undefined)[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const pathToOrig = new Map<string, string[]>();
  const now = Date.now();

  for (const raw of urls) {
    if (!raw || typeof raw !== 'string') continue;
    const storagePath = extractChatMediaStoragePath(raw);
    if (!storagePath) {
      result.set(raw, raw);
      continue;
    }

    const cached = signedUrlCache.get(storagePath);
    if (cached && cached.expiresAtMs > now) {
      result.set(raw, cached.signedUrl);
      continue;
    }

    const list = pathToOrig.get(storagePath) || [];
    list.push(raw);
    pathToOrig.set(storagePath, list);
  }

  const uncachedPaths = Array.from(pathToOrig.keys());
  if (uncachedPaths.length === 0) return result;

  try {
    const bucket = supabase.storage.from('chat_media') as any;
    if (typeof bucket?.createSignedUrls === 'function') {
      const { data: signedList, error } = await bucket.createSignedUrls(uncachedPaths, 3600);
      if (!error && Array.isArray(signedList)) {
        for (const entry of signedList) {
          if (entry?.path && entry?.signedUrl) {
            signedUrlCache.set(entry.path, {
              signedUrl: entry.signedUrl,
              expiresAtMs: now + SIGNED_URL_CACHE_MS,
            });
            for (const orig of pathToOrig.get(entry.path) || []) {
              result.set(orig, entry.signedUrl);
            }
          }
        }
      }
    }
  } catch {
    // Gracefully retain original URLs in offline/test environments
  }

  return result;
}

export const CHAT_ALLOWED_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

export function normalizeBaseMimeType(mime?: string | null): string {
  if (!mime || typeof mime !== 'string') return '';
  return mime.split(';')[0].trim().toLowerCase();
}

export function getExtensionForMime(mime?: string | null, fallbackExt?: string): string {
  const base = normalizeBaseMimeType(mime);
  switch (base) {
    case 'image/webp':
      return 'webp';
    case 'image/jpeg':
    case 'image/jpg':
      return 'jpg';
    case 'image/png':
      return 'png';
    case 'audio/webm':
      return 'webm';
    case 'audio/mp4':
    case 'audio/m4a':
      return 'm4a';
    case 'audio/mpeg':
      return 'mp3';
    case 'audio/ogg':
      return 'ogg';
    case 'audio/wav':
      return 'wav';
    case 'application/pdf':
      return 'pdf';
    case 'application/msword':
      return 'doc';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return 'docx';
    case 'text/plain':
      return 'txt';
    default:
      return (fallbackExt || 'bin').replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
  }
}

export function validateChatUploadFile(
  file: File | Blob,
  resolvedMime?: string | null
): { ok: boolean; mimeType?: string; error?: string } {
  const size = typeof file?.size === 'number' ? file.size : 0;
  if (size > CHAT_MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: 'File exceeds the 25 MB upload limit. Please choose a smaller file.',
    };
  }

  const baseMime = normalizeBaseMimeType(resolvedMime || file.type);
  const normalizedMime =
    baseMime === 'image/jpg'
      ? 'image/jpeg'
      : baseMime === 'audio/m4a'
      ? 'audio/mp4'
      : baseMime;

  if (!normalizedMime || !CHAT_ALLOWED_MIME_TYPES.has(normalizedMime)) {
    return {
      ok: false,
      error: 'Unsupported file format. Allowed: Images, Audio, PDF, Word docs, or TXT.',
    };
  }

  return { ok: true, mimeType: normalizedMime };
}

const fetchChatParticipantProfileMap = async (userIds: string[]) => {
  const uniqueIds = [...new Set(userIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Map<string, any>();

  const { data: profiles } = await supabase
    .from(DB_TABLES.USER.PUBLIC_PROFILES)
    .select('id, username, full_name, avatar_url, last_seen')
    .in('id', uniqueIds);

  return new Map((profiles || []).map((p: any) => [p.id, p]));
};

export type ChatRoom = {
  id: string;
  type: 'direct' | 'group';
  created_at: string;
  updated_at: string;
  participants?: {
    user_id: string;
    username?: string | null;
    full_name: string | null;
    avatar_url: string | null;
    last_seen?: string | null;
  }[];
  last_message?: string | null;
  last_message_media_type?: string | null;
  last_message_created_at?: string | null;
  last_message_sender_id?: string | null;
  last_message_status?: 'sent' | 'delivered' | 'read' | null;
  unread_count?: number;
  pinned_at?: string | null;
  muted_until?: string | null;
  archived_at?: string | null;
  marked_unread?: boolean;
  disappearing_seconds?: number | null;
  caller_read_receipts?: boolean;
  peer_read_receipts?: boolean;
  peer_online_visible?: boolean;
};

export const getTotalUnreadCount = (rooms?: ChatRoom[] | null): number => {
  if (!Array.isArray(rooms)) return 0;
  return rooms.reduce((sum, room) => sum + Math.max(0, Number(room?.unread_count ?? 0)), 0);
};

export type ChatMessage = {
  id: string;
  room_id: string;
  sender_id: string;
  text_content: string;
  media_url?: string | null;
  raw_media_url?: string | null;
  media_type?: string | null;
  batch_id?: string | null;
  voice_duration?: number | null;
  file_name?: string | null;
  file_size?: number | null;
  reply_to_id?: string | null;
  reply_to?: {
    id: string;
    sender_id: string;
    sender_name?: string;
    text_content: string;
    media_type?: string | null;
    media_url?: string | null;
  } | null;
  created_at: string;
  updated_at?: string;
  edited_at?: string | null;
  expires_at?: string | null;
  forward_count?: number;
  waveform_peaks?: number[] | null;
  blur_preview?: string | null;
  starred_by_me?: boolean;
  delivered_at?: string | null;
  read_at?: string | null;
  deleted_at?: string | null;
  likes?: { user_id: string }[];
  reactions?: { emoji: string; user_id: string }[];
  status?: 'sending' | 'sent' | 'delivered' | 'read' | 'error';
};

export function buildRoomSnippet(latestMsg?: {
  deleted_at?: string | null;
  media_type?: string | null;
  text_content?: string | null;
  file_name?: string | null;
} | null): string | null {
  if (!latestMsg) return null;
  if (latestMsg.deleted_at) {
    return '🚫 Message was deleted';
  }
  if (latestMsg.media_type === 'image') {
    const caption = typeof latestMsg.text_content === 'string' ? latestMsg.text_content.trim() : '';
    return caption ? `📷 ${caption}` : '📷 Photo';
  }
  if (latestMsg.media_type === 'voice') {
    return '🎤 Voice note';
  }
  if (latestMsg.media_type === 'file') {
    return `📄 ${latestMsg.file_name || 'Document'}`;
  }
  return latestMsg.text_content || '';
}

function resolveReceiptStatus(latestMsg?: {
  read_at?: string | null;
  delivered_at?: string | null;
} | null): ChatRoom['last_message_status'] {
  if (!latestMsg) return null;
  if (latestMsg.read_at) return 'read';
  if (latestMsg.delivered_at) return 'delivered';
  return 'sent';
}

export const fetchUserRooms = async (userId: string): Promise<ChatRoom[]> => {
  try {
    // 1. Primary path: Parallel O(rooms) RPCs (replaces sequential roundtrips & unbounded scans)
    if (typeof (supabase as any).rpc === 'function') {
      const [summaryRes, extRes] = await Promise.all([
        supabase.rpc(DB_RPCS.GET_CHAT_INBOX_SUMMARY),
        Promise.resolve(supabase.rpc(DB_RPCS.GET_CHAT_INBOX_EXTENDED)).catch(() => null),
      ]);
      const rpcRows = summaryRes?.data;
      const rpcErr = summaryRes?.error;
      const isValidSummaryShape =
        !rpcErr &&
        Array.isArray(rpcRows) &&
        (rpcRows.length === 0 || rpcRows.every((row: any) => typeof row?.room_id === 'string'));

      if (isValidSummaryShape) {
        if (rpcRows.length === 0) {
          chatCacheService.saveCachedRooms([]).catch(() => {});
          return [];
        }

        const participantIds = new Set<string>();
        rpcRows.forEach((row: any) => {
          (row.participant_ids || []).forEach((pid: string) => {
            if (pid) participantIds.add(pid);
          });
        });

        const profileMap = await fetchChatParticipantProfileMap(Array.from(participantIds));
        const extMap = new Map<string, any>();
        if (!extRes?.error && Array.isArray(extRes?.data)) {
          for (const ext of extRes.data) {
            if (ext?.room_id) extMap.set(ext.room_id, ext);
          }
        }

        const assembledRooms: ChatRoom[] = rpcRows.map((row: any) => {
          const ext = extMap.get(row.room_id);
          const hasLatest = Boolean(row.last_message_id || row.last_message_created_at);
          const snippet = hasLatest
            ? buildRoomSnippet({
                deleted_at: row.last_message_deleted_at,
                media_type: row.last_message_media_type,
                text_content: row.last_message_text,
                file_name: row.last_message_file_name,
              })
            : null;
          const status = hasLatest
            ? resolveReceiptStatus({
                read_at: row.last_message_read_at,
                delivered_at: row.last_message_delivered_at,
              })
            : null;

          return {
            id: row.room_id,
            type: row.room_type === 'group' ? 'group' : 'direct',
            created_at: row.room_created_at,
            updated_at: row.room_updated_at,
            last_message: snippet,
            last_message_created_at: row.last_message_created_at || row.room_created_at,
            last_message_sender_id: row.last_message_sender_id || null,
            last_message_status: status,
            unread_count: Math.max(
              0,
              Number(ext?.unread_count_effective ?? row.unread_count ?? 0)
            ),
            pinned_at: ext?.pinned_at || null,
            muted_until: ext?.muted_until || null,
            archived_at: ext?.archived_at || null,
            marked_unread: Boolean(ext?.marked_unread),
            disappearing_seconds: ext?.disappearing_seconds ?? null,
            caller_read_receipts:
              typeof ext?.caller_read_receipts === 'boolean' ? ext.caller_read_receipts : true,
            peer_read_receipts:
              typeof ext?.peer_read_receipts === 'boolean' ? ext.peer_read_receipts : true,
            peer_online_visible:
              typeof ext?.peer_online_visible === 'boolean' ? ext.peer_online_visible : true,
            participants: (row.participant_ids || []).map((pid: string) => {
              const prof = profileMap.get(pid);
              if (pid !== userId && ext && ext.peer_online_visible === false && prof) {
                return { user_id: pid, ...prof, last_seen: null };
              }
              return {
                user_id: pid,
                ...prof,
              };
            }),
          };
        });

        assembledRooms.sort((a, b) => {
          const pinA = a.pinned_at ? new Date(a.pinned_at).getTime() : 0;
          const pinB = b.pinned_at ? new Date(b.pinned_at).getTime() : 0;
          if (pinA !== pinB) return pinB - pinA;
          const timeA = new Date(a.last_message_created_at || a.created_at).getTime();
          const timeB = new Date(b.last_message_created_at || b.created_at).getTime();
          return timeB - timeA;
        });

        chatCacheService.saveCachedRooms(assembledRooms).catch(() => {});
        return assembledRooms;
      }
    }

    // 2. Bounded Fallback Path (for unmigrated local mocks / tests)
    const { data: myParticipants, error: pError } = await supabase
      .from(DB_TABLES.CHAT.PARTICIPANTS)
      .select('room_id')
      .eq('user_id', userId);

    if (pError) throw pError;
    if (!myParticipants || myParticipants.length === 0) return [];

    const roomIds = myParticipants.map((p: any) => p.room_id);

    const { data: rooms, error: rError } = await supabase
      .from(DB_TABLES.CHAT.ROOMS)
      .select(`
        id, type, created_at, updated_at,
        chat_participants!inner(
          user_id
        )
      `)
      .in('id', roomIds);

    if (rError) throw rError;

    const participantUserIds = new Set<string>();
    rooms.forEach((r: any) =>
      r.chat_participants.forEach((p: any) => participantUserIds.add(p.user_id))
    );

    const profileMap = await fetchChatParticipantProfileMap(Array.from(participantUserIds));

    const { data: latestMessages } = await supabase
      .from(DB_TABLES.CHAT.MESSAGES)
      .select('room_id, text_content, media_type, file_name, created_at, sender_id, deleted_at, delivered_at, read_at')
      .in('room_id', roomIds)
      .order('created_at', { ascending: false })
      .limit(Math.max(100, roomIds.length * 25));

    const latestMessageMap = new Map<string, any>();
    const unreadCountMap = new Map<string, number>();
    if (latestMessages) {
      for (const msg of latestMessages) {
        if (!latestMessageMap.has(msg.room_id)) {
          latestMessageMap.set(msg.room_id, msg);
        }
        if (msg.sender_id !== userId && !msg.read_at && !msg.deleted_at) {
          unreadCountMap.set(msg.room_id, (unreadCountMap.get(msg.room_id) ?? 0) + 1);
        }
      }
    }

    const assembledRooms: ChatRoom[] = rooms.map((r: any) => {
      const latestMsg = latestMessageMap.get(r.id);
      return {
        id: r.id,
        type: r.type,
        created_at: r.created_at,
        updated_at: r.updated_at,
        last_message: buildRoomSnippet(latestMsg),
        last_message_created_at: latestMsg?.created_at || r.created_at,
        last_message_sender_id: latestMsg?.sender_id || null,
        last_message_status: resolveReceiptStatus(latestMsg),
        unread_count: unreadCountMap.get(r.id) ?? 0,
        participants: r.chat_participants.map((p: any) => ({
          user_id: p.user_id,
          ...profileMap.get(p.user_id),
        })),
      };
    });

    assembledRooms.sort((a, b) => {
      const timeA = new Date(a.last_message_created_at || a.created_at).getTime();
      const timeB = new Date(b.last_message_created_at || b.created_at).getTime();
      return timeB - timeA;
    });

    chatCacheService.saveCachedRooms(assembledRooms).catch(() => {});
    return assembledRooms;
  } catch (err) {
    console.error('Fetch user rooms error:', err);
    return chatCacheService.getCachedRooms();
  }
};

export const fetchRoomById = async (roomId: string): Promise<ChatRoom | null> => {
  try {
    const { data: room, error: rError } = await supabase
      .from(DB_TABLES.CHAT.ROOMS)
      .select(`
        id, type, created_at, updated_at,
        chat_participants(
          user_id
        )
      `)
      .eq('id', roomId)
      .maybeSingle();

    if (rError || !room) return null;

    const participantUserIds = (room.chat_participants || []).map((p: any) => p.user_id);
    const profileMap = await fetchChatParticipantProfileMap(participantUserIds);

    return {
      id: room.id,
      type: room.type,
      created_at: room.created_at,
      updated_at: room.updated_at,
      participants: (room.chat_participants || []).map((p: any) => ({
        user_id: p.user_id,
        ...profileMap.get(p.user_id),
      })),
    };
  } catch (err) {
    console.error('Fetch room by id error:', err);
    return null;
  }
};

export const fetchSharedRoomMedia = async (
  currentUserId: string,
  peerUserId: string
): Promise<{ roomId: string | null; imageCount: number; images: { id: string; url: string; created_at: string }[] }> => {
  try {
    if (!currentUserId || !peerUserId || currentUserId === peerUserId) {
      return { roomId: null, imageCount: 0, images: [] };
    }
    const { data: myRooms } = await supabase
      .from(DB_TABLES.CHAT.PARTICIPANTS)
      .select('room_id')
      .eq('user_id', currentUserId);
    if (!myRooms || myRooms.length === 0) return { roomId: null, imageCount: 0, images: [] };

    const myRoomIds = myRooms.map((r: any) => r.room_id);
    const { data: shared } = await supabase
      .from(DB_TABLES.CHAT.PARTICIPANTS)
      .select('room_id')
      .eq('user_id', peerUserId)
      .in('room_id', myRoomIds)
      .limit(1);

    const roomId = shared?.[0]?.room_id || null;
    if (!roomId) return { roomId: null, imageCount: 0, images: [] };

    const { data: mediaRows } = await supabase
      .from(DB_TABLES.CHAT.MESSAGES)
      .select('id, media_url, created_at')
      .eq('room_id', roomId)
      .eq('media_type', 'image')
      .is('deleted_at', null)
      .not('media_url', 'is', null)
      .order('created_at', { ascending: false })
      .limit(30);

    const signedMap = await resolveChatMediaUrls((mediaRows || []).map((m: any) => m.media_url));
    const images = (mediaRows || [])
      .filter((m: any) => typeof m.media_url === 'string' && m.media_url.length > 0)
      .map((m: any) => ({
        id: m.id,
        url: signedMap.get(m.media_url) || (m.media_url as string),
        created_at: m.created_at as string,
      }));

    return { roomId, imageCount: images.length, images };
  } catch {
    return { roomId: null, imageCount: 0, images: [] };
  }
};

export const uploadChatMedia = async (
  file: File | Blob,
  userId: string,
  customExt?: string
): Promise<string> => {
  const fileNameExt = file instanceof File && file.name.includes('.') ? file.name.split('.').pop() : '';
  let detectedContentType = normalizeBaseMimeType(file.type);

  if (!detectedContentType) {
    const extHint = (customExt || fileNameExt || '').toLowerCase();
    if (extHint === 'webp') detectedContentType = 'image/webp';
    else if (extHint === 'jpg' || extHint === 'jpeg') detectedContentType = 'image/jpeg';
    else if (extHint === 'png') detectedContentType = 'image/png';
    else if (extHint === 'webm') detectedContentType = 'audio/webm';
    else if (extHint === 'm4a' || extHint === 'mp4') detectedContentType = 'audio/mp4';
    else if (extHint === 'mp3') detectedContentType = 'audio/mpeg';
    else if (extHint === 'ogg') detectedContentType = 'audio/ogg';
    else if (extHint === 'wav') detectedContentType = 'audio/wav';
    else if (extHint === 'pdf') detectedContentType = 'application/pdf';
    else if (extHint === 'doc') detectedContentType = 'application/msword';
    else if (extHint === 'docx') {
      detectedContentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    } else if (extHint === 'txt') detectedContentType = 'text/plain';
  }

  const validation = validateChatUploadFile(file, detectedContentType);
  if (!validation.ok || !validation.mimeType) {
    throw new Error(validation.error || 'Invalid upload file.');
  }

  const fileExt = getExtensionForMime(validation.mimeType, customExt || fileNameExt);
  const uniqueId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
  const filePath = `${userId}/${uniqueId}.${fileExt}`;

  const { error: uploadError } = await supabase.storage
    .from('chat_media')
    .upload(filePath, file, {
      contentType: validation.mimeType,
      upsert: true,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data } = supabase.storage.from('chat_media').getPublicUrl(filePath);
  return data.publicUrl;
};

export interface FetchMessagesPageResult {
  messages: ChatMessage[];
  hasMore: boolean;
}

export const fetchMessagesPage = async (
  roomId: string,
  options?: { limit?: number; beforeCreatedAt?: string; afterCreatedAt?: string }
): Promise<FetchMessagesPageResult> => {
  const pageLimit = Math.max(1, Math.min(100, options?.limit ?? 50));
  const isDeltaSync = Boolean(options?.afterCreatedAt);

  let query = supabase
    .from(DB_TABLES.CHAT.MESSAGES)
    .select('*, reactions:chat_message_reactions(emoji, user_id)')
    .eq('room_id', roomId)
    .order('created_at', { ascending: isDeltaSync })
    .limit(pageLimit + 1);

  if (options?.beforeCreatedAt) {
    query = query.lt('created_at', options.beforeCreatedAt);
  }
  if (options?.afterCreatedAt) {
    query = query.gt('created_at', options.afterCreatedAt);
  }

  const { data, error } = await query;
  if (error) throw error;

  const rawRows = Array.isArray(data) ? data : [];
  const hasMore = rawRows.length > pageLimit;
  const trimmedRows = hasMore ? rawRows.slice(0, pageLimit) : rawRows;

  // Exclude messages deleted-for-me or expired via disappearing mode
  const nowMs = Date.now();
  const rowIds = trimmedRows.map((m: any) => m.id).filter(Boolean);
  const hiddenIdSet = new Set<string>();
  const starredIdSet = new Set<string>();
  if (rowIds.length > 0) {
    try {
      const { data: hiddenRows } = await supabase
        .from(DB_TABLES.CHAT.HIDDEN)
        .select('message_id')
        .in('message_id', rowIds);
      if (Array.isArray(hiddenRows)) {
        for (const row of hiddenRows) {
          if (row?.message_id) hiddenIdSet.add(row.message_id);
        }
      }
    } catch {
      // Gracefully continue if hidden table is mocked out
    }

    try {
      const { data: starredRows } = await supabase
        .from(DB_TABLES.CHAT.STARRED)
        .select('message_id')
        .in('message_id', rowIds);
      if (Array.isArray(starredRows)) {
        for (const row of starredRows) {
          if (row?.message_id) starredIdSet.add(row.message_id);
        }
      }
    } catch {
      // Gracefully continue if starred table is mocked out
    }
  }

  const visibleRows = trimmedRows.filter((m: any) => {
    if (hiddenIdSet.has(m.id)) return false;
    if (m.expires_at && new Date(m.expires_at).getTime() <= nowMs && !m.deleted_at) return false;
    return true;
  });

  // Fetch reply_to references in batch if present (including media_url for quote thumbnails)
  const replyIds = visibleRows.map((m: any) => m.reply_to_id).filter(Boolean);
  let replyMap = new Map<string, any>();
  if (replyIds.length > 0) {
    const { data: replyRows } = await supabase
      .from(DB_TABLES.CHAT.MESSAGES)
      .select('id, sender_id, text_content, media_type, media_url')
      .in('id', replyIds);
    if (replyRows) {
      replyMap = new Map(replyRows.map((r: any) => [r.id, r]));
    }
  }

  const orderedRows = isDeltaSync ? visibleRows : [...visibleRows].reverse();

  // Batch sign private chat_media URLs in a single call
  const mediaUrlsToResolve: (string | null | undefined)[] = [];
  for (const m of orderedRows) {
    if (m.media_url) mediaUrlsToResolve.push(m.media_url);
    const rep = m.reply_to_id ? replyMap.get(m.reply_to_id) : m.reply_to;
    if (rep?.media_url) mediaUrlsToResolve.push(rep.media_url);
  }
  const signedMap = await resolveChatMediaUrls(mediaUrlsToResolve);

  const messages: ChatMessage[] = orderedRows.map((m: any) => {
    let replyObj = null;
    if (m.reply_to_id && replyMap.has(m.reply_to_id)) {
      const rawReply = replyMap.get(m.reply_to_id);
      replyObj = {
        id: rawReply.id,
        sender_id: rawReply.sender_id,
        text_content: rawReply.text_content,
        media_type: rawReply.media_type,
        media_url: rawReply.media_url ? signedMap.get(rawReply.media_url) || rawReply.media_url : null,
      };
    } else if (m.reply_to) {
      replyObj = {
        ...m.reply_to,
        media_url: m.reply_to.media_url
          ? signedMap.get(m.reply_to.media_url) || m.reply_to.media_url
          : m.reply_to.media_url,
      };
    }

    const rawMediaUrl = m.media_url || null;
    const resolvedMediaUrl = rawMediaUrl ? signedMap.get(rawMediaUrl) || rawMediaUrl : null;

    return {
      ...m,
      raw_media_url: rawMediaUrl,
      media_url: resolvedMediaUrl,
      starred_by_me: starredIdSet.has(m.id),
      reply_to: replyObj,
      status: m.read_at ? 'read' : m.delivered_at ? 'delivered' : 'sent',
    };
  });

  if (!options?.beforeCreatedAt && !options?.afterCreatedAt) {
    chatCacheService.saveCachedMessages(roomId, messages).catch(() => {});
  }

  return { messages, hasMore };
};

export const fetchMessages = async (roomId: string, limit = 50): Promise<ChatMessage[]> => {
  try {
    const { messages } = await fetchMessagesPage(roomId, { limit });
    return messages;
  } catch (err) {
    console.warn('Network message fetch failed, falling back to local cache:', err);
    return chatCacheService.getCachedMessages(roomId);
  }
};

export const sendMessage = async (message: Partial<ChatMessage>): Promise<ChatMessage> => {
  const canonicalUrl = canonicalizeChatMediaUrl(message.raw_media_url || message.media_url);
  const insertPayload: any = {
    room_id: message.room_id,
    sender_id: message.sender_id,
    text_content: message.text_content || '',
    media_url: canonicalUrl,
    media_type: message.media_type,
  };

  if (
    typeof message.id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(message.id)
  ) {
    insertPayload.id = message.id;
  }

  if (message.batch_id) {
    insertPayload.batch_id = message.batch_id;
  }
  if (message.reply_to_id) {
    insertPayload.reply_to_id = message.reply_to_id;
  }
  if (message.voice_duration) {
    insertPayload.voice_duration = message.voice_duration;
  }
  if (message.file_name) {
    insertPayload.file_name = message.file_name;
  }
  if (message.file_size) {
    insertPayload.file_size = message.file_size;
  }
  if (Array.isArray(message.waveform_peaks) && message.waveform_peaks.length > 0) {
    insertPayload.waveform_peaks = message.waveform_peaks;
  }
  if (typeof message.blur_preview === 'string' && message.blur_preview.length > 0) {
    insertPayload.blur_preview = message.blur_preview;
  }

  const { data, error } = await supabase
    .from(DB_TABLES.CHAT.MESSAGES)
    .insert([insertPayload])
    .select()
    .single();

  if (error) throw error;

  const inserted = data as ChatMessage;
  const signedMap = inserted.media_url
    ? await resolveChatMediaUrls([inserted.media_url])
    : new Map<string, string>();

  const realMsg: ChatMessage = {
    ...inserted,
    raw_media_url: inserted.media_url || null,
    media_url: inserted.media_url
      ? signedMap.get(inserted.media_url) || inserted.media_url
      : inserted.media_url,
    reply_to: message.reply_to,
    status: 'sent',
  };

  chatCacheService.upsertCachedMessage(realMsg).catch(() => {});

  // Non-blocking fallback dispatch (DB trigger pushes immediately when headers exist; push_dispatched_at dedups 100%)
  try {
    (supabase as any).functions?.invoke?.('send-chat-push', {
      body: { message_id: realMsg.id },
    })?.catch?.(() => {});
  } catch {
    // Ignore when functions API isn't mocked
  }

  return realMsg;
};

/**
 * Marks all unread peer messages in a room as read via SECURITY DEFINER RPC
 * (bypasses sender-only UPDATE RLS without allowing message content edits).
 */
export const markMessagesAsRead = async (roomId: string, _messageIds?: string[]): Promise<void> => {
  if (!roomId) return;
  try {
    const { error } = await supabase.rpc(DB_RPCS.MARK_CHAT_ROOM_READ, {
      p_room_id: roomId,
    });
    if (error) {
      console.warn('mark_chat_room_read RPC warning:', error);
    }
  } catch (e) {
    console.warn('Failed to mark messages as read:', e);
  }
};

export const markRoomMessagesDelivered = async (roomId: string): Promise<void> => {
  if (!roomId) return;
  try {
    const { error } = await supabase.rpc(DB_RPCS.MARK_CHAT_MESSAGES_DELIVERED, {
      p_room_id: roomId,
    });
    if (error) {
      console.warn('mark_chat_messages_delivered RPC warning:', error);
    }
  } catch (e) {
    console.warn('Failed to mark room messages delivered:', e);
  }
};

export const toggleMessageReaction = async (
  messageId: string,
  userId: string,
  emoji: string
): Promise<{ added: boolean; emoji: string }> => {
  const { data: existing } = await supabase
    .from(DB_TABLES.CHAT.REACTIONS)
    .select('id, emoji')
    .eq('message_id', messageId)
    .eq('user_id', userId)
    .maybeSingle();

  if (existing) {
    if (existing.emoji === emoji) {
      await supabase.from(DB_TABLES.CHAT.REACTIONS).delete().eq('id', existing.id);
      return { added: false, emoji };
    }
    await supabase.from(DB_TABLES.CHAT.REACTIONS).update({ emoji }).eq('id', existing.id);
    return { added: true, emoji };
  }

  const { error } = await supabase
    .from(DB_TABLES.CHAT.REACTIONS)
    .insert({ message_id: messageId, user_id: userId, emoji });

  if (error) throw error;
  return { added: true, emoji };
};

export const deleteChatMessageForMe = async (messageId: string): Promise<void> => {
  const { error } = await supabase.rpc(DB_RPCS.DELETE_CHAT_MESSAGE_FOR_ME, {
    p_message_id: messageId,
  });
  if (error) throw error;
  await chatCacheService.deleteCachedMessage(messageId).catch(() => {});
};

export const deleteChatMessageForEveryone = async (messageId: string): Promise<void> => {
  const { data: filePath, error } = await supabase.rpc(
    DB_RPCS.DELETE_CHAT_MESSAGE_FOR_EVERYONE,
    { p_message_id: messageId }
  );
  if (error) throw error;

  if (typeof filePath === 'string' && filePath.trim().length > 0) {
    try {
      await supabase.storage.from('chat_media').remove([filePath.trim()]);
    } catch {
      // Best-effort storage reclamation
    }
  }
};

export const deleteChatMessage = async (messageId: string): Promise<void> => {
  await deleteChatMessageForEveryone(messageId);
};

export const toggleMessageLike = async (
  messageId: string,
  userId: string,
  isLiked: boolean
): Promise<void> => {
  if (isLiked) {
    const { error } = await supabase
      .from(DB_TABLES.CHAT.LIKES)
      .delete()
      .eq('message_id', messageId)
      .eq('user_id', userId);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from(DB_TABLES.CHAT.LIKES)
      .insert({ message_id: messageId, user_id: userId });
    if (error) throw error;
  }
};

export const editChatMessage = async (
  messageId: string,
  newText: string
): Promise<ChatMessage> => {
  const { data, error } = await supabase.rpc(DB_RPCS.EDIT_CHAT_MESSAGE, {
    p_message_id: messageId,
    p_new_text: newText,
  });
  if (error) throw error;
  return data as ChatMessage;
};

export const forwardChatMessages = async (
  sourceMessageIds: string[],
  targetRoomIds: string[]
): Promise<ChatMessage[]> => {
  if (targetRoomIds.length === 0 || targetRoomIds.length > MAX_FORWARD_ROOMS) {
    throw new Error(`You can forward to between 1 and ${MAX_FORWARD_ROOMS} chats at once.`);
  }
  const { data, error } = await supabase.rpc(DB_RPCS.FORWARD_CHAT_MESSAGES, {
    p_source_message_ids: sourceMessageIds,
    p_target_room_ids: targetRoomIds,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as ChatMessage[];
};

export const toggleChatMessageStar = async (messageId: string): Promise<boolean> => {
  const { data, error } = await supabase.rpc(DB_RPCS.TOGGLE_CHAT_MESSAGE_STAR, {
    p_message_id: messageId,
  });
  if (error) throw error;
  return Boolean(data);
};

export const fetchStarredMessages = async (roomId?: string): Promise<ChatMessage[]> => {
  try {
    const { data: starRows, error: starErr } = await supabase
      .from(DB_TABLES.CHAT.STARRED)
      .select('message_id, starred_at')
      .order('starred_at', { ascending: false })
      .limit(100);
    if (starErr || !starRows || starRows.length === 0) return [];

    const ids = starRows.map((s: any) => s.message_id).filter(Boolean);
    let q = supabase
      .from(DB_TABLES.CHAT.MESSAGES)
      .select('*')
      .in('id', ids)
      .is('deleted_at', null);

    if (roomId) {
      q = q.eq('room_id', roomId);
    }

    const { data: msgs, error: msgErr } = await q;
    if (msgErr || !msgs) return [];

    const signedMap = await resolveChatMediaUrls(msgs.map((m: any) => m.media_url));
    return msgs.map((m: any) => ({
      ...m,
      raw_media_url: m.media_url || null,
      media_url: m.media_url ? signedMap.get(m.media_url) || m.media_url : null,
      starred_by_me: true,
    })) as ChatMessage[];
  } catch {
    return [];
  }
};

export const updateChatParticipantPrefs = async (
  roomId: string,
  prefs: {
    pinned?: boolean;
    mutedUntil?: string | null;
    clearMute?: boolean;
    archived?: boolean;
    markedUnread?: boolean;
  }
): Promise<void> => {
  const { error } = await supabase.rpc(DB_RPCS.UPDATE_CHAT_PARTICIPANT_PREFS, {
    p_room_id: roomId,
    p_pinned: prefs.pinned ?? null,
    p_muted_until: prefs.mutedUntil ?? null,
    p_clear_mute: Boolean(prefs.clearMute),
    p_archived: prefs.archived ?? null,
    p_marked_unread: prefs.markedUnread ?? null,
  });
  if (error) throw error;
};

export const setRoomDisappearingMode = async (
  roomId: string,
  seconds: number | null
): Promise<number | null> => {
  const { data, error } = await supabase.rpc(DB_RPCS.SET_ROOM_DISAPPEARING_MODE, {
    p_room_id: roomId,
    p_seconds: seconds,
  });
  if (error) throw error;
  return data ?? null;
};

export const fetchRoomMediaDocsLinks = async (roomId: string): Promise<{
  media: ChatMessage[];
  docs: ChatMessage[];
  links: { messageId: string; url: string; text: string; created_at: string }[];
}> => {
  try {
    const { data, error } = await supabase
      .from(DB_TABLES.CHAT.MESSAGES)
      .select('*')
      .eq('room_id', roomId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !data) return { media: [], docs: [], links: [] };

    const signedMap = await resolveChatMediaUrls(data.map((m: any) => m.media_url));
    const resolved = data.map((m: any) => ({
      ...m,
      raw_media_url: m.media_url || null,
      media_url: m.media_url ? signedMap.get(m.media_url) || m.media_url : null,
    })) as ChatMessage[];

    const media = resolved.filter((m) => m.media_type === 'image' && Boolean(m.media_url));
    const docs = resolved.filter(
      (m) => (m.media_type === 'file' || m.media_type === 'voice') && Boolean(m.media_url)
    );

    const urlRegex = /https?:\/\/[^\s<>"']+/gi;
    const links: { messageId: string; url: string; text: string; created_at: string }[] = [];
    for (const m of resolved) {
      if (!m.text_content) continue;
      const matches = m.text_content.match(urlRegex);
      if (matches) {
        for (const rawUrl of matches) {
          try {
            const parsed = new URL(rawUrl);
            if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
              links.push({
                messageId: m.id,
                url: rawUrl,
                text: m.text_content,
                created_at: m.created_at,
              });
            }
          } catch {
            // Skip invalid URLs
          }
        }
      }
    }

    return { media, docs, links };
  } catch {
    return { media: [], docs: [], links: [] };
  }
};
