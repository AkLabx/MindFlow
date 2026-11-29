/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';

const {
  mockRpc,
  mockFrom,
  mockStorageFrom,
  mockChannel,
  mockRemoveChannel,
  mockChannelSend,
  mockSaveCachedRooms,
  mockSaveCachedMessages,
  mockDeleteCachedMessage,
} = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockFrom: vi.fn(),
  mockStorageFrom: vi.fn(),
  mockChannel: vi.fn(),
  mockRemoveChannel: vi.fn(),
  mockChannelSend: vi.fn().mockResolvedValue('ok'),
  mockSaveCachedRooms: vi.fn().mockResolvedValue(undefined),
  mockSaveCachedMessages: vi.fn().mockResolvedValue(undefined),
  mockDeleteCachedMessage: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args: any[]) => mockRpc(...args),
    from: (...args: any[]) => mockFrom(...args),
    storage: {
      from: (...args: any[]) => mockStorageFrom(...args),
    },
    channel: (...args: any[]) => mockChannel(...args),
    removeChannel: (...args: any[]) => mockRemoveChannel(...args),
  },
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'student@example.com' },
  }),
}));

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    setQueryData: vi.fn(),
  }),
}));

vi.mock('@/features/community/services/chatCacheService', () => ({
  chatCacheService: {
    getCachedRooms: vi.fn().mockResolvedValue([]),
    saveCachedRooms: (...args: any[]) => mockSaveCachedRooms(...args),
    getCachedMessages: vi.fn().mockResolvedValue([]),
    saveCachedMessages: (...args: any[]) => mockSaveCachedMessages(...args),
    upsertCachedMessage: vi.fn().mockResolvedValue(undefined),
    deleteCachedMessage: (...args: any[]) => mockDeleteCachedMessage(...args),
  },
}));

import {
  fetchUserRooms,
  fetchMessagesPage,
  markMessagesAsRead,
  markRoomMessagesDelivered,
  deleteChatMessageForMe,
  deleteChatMessageForEveryone,
  uploadChatMedia,
  validateChatUploadFile,
  CHAT_MAX_FILE_SIZE_BYTES,
} from '../api/chatApi';
import { getOrCreateChatRoom } from '../api/communityApi';
import { useSocialRealtime } from '../hooks/useSocialRealtime';
import { groupChatMessagesIntoStream } from '../utils/chatStreamGrouping';

function createBuilder(resolver: (table: string, state: any) => any, table: string) {
  const state: any = { table, selects: [], ltArgs: null, limitArg: null };
  const builder: any = {
    select: vi.fn((s: string) => {
      state.selects.push(s);
      return builder;
    }),
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    lt: vi.fn((col: string, val: any) => {
      state.ltArgs = { col, val };
      return builder;
    }),
    order: vi.fn(() => builder),
    limit: vi.fn((n: number) => {
      state.limitArg = n;
      return builder;
    }),
    maybeSingle: vi.fn(() => Promise.resolve(resolver(table, state))),
    single: vi.fn(() => Promise.resolve(resolver(table, state))),
    then: (resolve: any, reject: any) =>
      Promise.resolve(resolver(table, state)).then(resolve, reject),
  };
  return builder;
}

describe('v1.0.385.8.2.2 Chat APIs, RLS RPCs, Storage Guard & Stream Grouping', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    const channelObj: any = {
      on: vi.fn(() => channelObj),
      subscribe: vi.fn(() => channelObj),
      send: mockChannelSend,
    };
    mockChannel.mockReturnValue(channelObj);

    mockStorageFrom.mockReturnValue({
      upload: vi.fn().mockResolvedValue({ error: null }),
      getPublicUrl: vi.fn((path: string) => ({
        data: { publicUrl: `https://cdn.example.com/storage/v1/object/public/chat_media/${path}` },
      })),
      remove: vi.fn().mockResolvedValue({ error: null }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('markMessagesAsRead & markRoomMessagesDelivered call SECURITY DEFINER RPCs instead of peer-blocked updates', async () => {
    mockRpc.mockResolvedValue({ data: 3, error: null });

    await markMessagesAsRead('room-42', ['m1', 'm2']);
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.MARK_CHAT_ROOM_READ, {
      p_room_id: 'room-42',
    });

    await markRoomMessagesDelivered('room-42');
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.MARK_CHAT_MESSAGES_DELIVERED, {
      p_room_id: 'room-42',
    });
  });

  it('fetchUserRooms uses delta get_chat_inbox_summary RPC and maps public_profiles & unread counts', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          room_id: 'room-1',
          room_type: 'direct',
          room_created_at: '2026-11-29T08:00:00Z',
          room_updated_at: '2026-11-29T10:00:00Z',
          participant_ids: ['user-1', 'peer-1'],
          last_message_id: 'm10',
          last_message_text: 'Revision PDF',
          last_message_media_type: 'image',
          last_message_file_name: null,
          last_message_sender_id: 'peer-1',
          last_message_created_at: '2026-11-29T10:00:00Z',
          last_message_deleted_at: null,
          last_message_delivered_at: '2026-11-29T10:00:01Z',
          last_message_read_at: null,
          unread_count: 6,
        },
      ],
      error: null,
    });

    mockFrom.mockImplementation((table: string) =>
      createBuilder((t) => {
        if (t === DB_TABLES.USER.PUBLIC_PROFILES) {
          return {
            data: [
              { id: 'user-1', username: 'student_1', full_name: 'Student One', avatar_url: null },
              { id: 'peer-1', username: 'ananya_ssc', full_name: 'Ananya', avatar_url: null },
            ],
            error: null,
          };
        }
        return { data: [], error: null };
      }, table)
    );

    const rooms = await fetchUserRooms('user-1');
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.GET_CHAT_INBOX_SUMMARY);
    expect(rooms).toHaveLength(1);
    expect(rooms[0].unread_count).toBe(6);
    expect(rooms[0].last_message).toBe('📷 Revision PDF');
    expect(rooms[0].last_message_status).toBe('delivered');
    expect(rooms[0].participants?.find((p) => p.user_id === 'peer-1')?.username).toBe('ananya_ssc');
    expect(mockSaveCachedRooms).toHaveBeenCalledTimes(1);
  });

  it('fetchMessagesPage supports cursor pagination, excludes Delete-for-Me hidden rows, and loads quote media_url', async () => {
    const requestedLt: any[] = [];
    mockFrom.mockImplementation((table: string) =>
      createBuilder((t, st) => {
        if (st.ltArgs) requestedLt.push(st.ltArgs);
        if (t === DB_TABLES.CHAT.MESSAGES && st.selects[0]?.includes('reactions')) {
          return {
            data: [
              {
                id: 'm3',
                room_id: 'room-1',
                sender_id: 'peer-1',
                text_content: 'Look at this',
                reply_to_id: 'm1',
                created_at: '2026-11-29T10:03:00Z',
              },
              {
                id: 'm2-hidden',
                room_id: 'room-1',
                sender_id: 'user-1',
                text_content: 'Hidden for me',
                created_at: '2026-11-29T10:02:00Z',
              },
              {
                id: 'm1',
                room_id: 'room-1',
                sender_id: 'peer-1',
                text_content: 'Extra overflow row',
                created_at: '2026-11-29T10:01:00Z',
              },
            ],
            error: null,
          };
        }
        if (t === DB_TABLES.CHAT.HIDDEN) {
          return { data: [{ message_id: 'm2-hidden' }], error: null };
        }
        if (t === DB_TABLES.CHAT.MESSAGES) {
          return {
            data: [
              {
                id: 'm1',
                sender_id: 'peer-1',
                text_content: 'Original note',
                media_type: 'image',
                media_url: 'https://cdn.example.com/orig.webp',
              },
            ],
            error: null,
          };
        }
        return { data: [], error: null };
      }, table)
    );

    const page = await fetchMessagesPage('room-1', {
      limit: 2,
      beforeCreatedAt: '2026-11-29T10:05:00Z',
    });

    expect(requestedLt).toEqual([{ col: 'created_at', val: '2026-11-29T10:05:00Z' }]);
    expect(page.hasMore).toBe(true);
    expect(page.messages.map((m) => m.id)).toEqual(['m3']);
    expect(page.messages[0].reply_to?.media_url).toBe('https://cdn.example.com/orig.webp');
  });

  it('deleteChatMessageForMe & deleteChatMessageForEveryone call respective RPCs and remove storage files', async () => {
    mockRpc.mockResolvedValueOnce({ data: true, error: null });
    await deleteChatMessageForMe('msg-10');
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.DELETE_CHAT_MESSAGE_FOR_ME, {
      p_message_id: 'msg-10',
    });
    expect(mockDeleteCachedMessage).toHaveBeenCalledWith('msg-10');

    const storageRemove = vi.fn().mockResolvedValue({ error: null });
    mockStorageFrom.mockReturnValue({ remove: storageRemove });
    mockRpc.mockResolvedValueOnce({ data: 'user-1/photo-123.webp', error: null });

    await deleteChatMessageForEveryone('msg-11');
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.DELETE_CHAT_MESSAGE_FOR_EVERYONE, {
      p_message_id: 'msg-11',
    });
    expect(storageRemove).toHaveBeenCalledWith(['user-1/photo-123.webp']);
  });

  it('uploadChatMedia enforces 25 MB limit, allowed MIME types, and maps audio/mp4 & codecs cleanly', async () => {
    const oversized = new Blob(['x'], { type: 'image/webp' });
    Object.defineProperty(oversized, 'size', { value: CHAT_MAX_FILE_SIZE_BYTES + 1 });
    await expect(uploadChatMedia(oversized, 'user-1', 'webp')).rejects.toThrow(/25 MB/i);

    const exeCheck = validateChatUploadFile(
      new File(['bin'], 'payload.exe', { type: 'application/x-msdownload' })
    );
    expect(exeCheck.ok).toBe(false);

    const storageUpload = vi.fn().mockResolvedValue({ error: null });
    mockStorageFrom.mockReturnValue({
      upload: storageUpload,
      getPublicUrl: vi.fn((path: string) => ({
        data: { publicUrl: `https://cdn.example.com/${path}` },
      })),
    });

    const m4aVoice = new Blob(['aac-data'], { type: 'audio/mp4' });
    const url = await uploadChatMedia(m4aVoice, 'user-1');
    expect(url).toMatch(/\.m4a$/);
    expect(storageUpload).toHaveBeenCalledWith(
      expect.stringMatching(/^user-1\/.*\.m4a$/),
      m4aVoice,
      expect.objectContaining({ contentType: 'audio/mp4' })
    );

    const opusVoice = new Blob(['opus-data'], { type: 'audio/webm;codecs=opus' });
    const opusUrl = await uploadChatMedia(opusVoice, 'user-1');
    expect(opusUrl).toMatch(/\.webm$/);
    expect(storageUpload).toHaveBeenLastCalledWith(
      expect.stringMatching(/^user-1\/.*\.webm$/),
      opusVoice,
      expect.objectContaining({ contentType: 'audio/webm' })
    );
  });

  it('getOrCreateChatRoom uses create_or_get_direct_chat_room RPC and propagates blocked errors', async () => {
    mockRpc.mockResolvedValueOnce({ data: 'room-direct-99', error: null });
    const roomId = await getOrCreateChatRoom('user-1', 'peer-2');
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.CREATE_OR_GET_DIRECT_CHAT_ROOM, {
      p_peer_id: 'peer-2',
    });
    expect(roomId).toBe('room-direct-99');

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'Cannot start conversation with a blocked user' },
    });
    await expect(getOrCreateChatRoom('user-1', 'blocked-peer')).rejects.toThrow(/blocked/i);
  });

  it('useSocialRealtime throttles typing(true) broadcasts to once per 2.5s while sending typing(false) immediately', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T10:00:00Z'));

    const { result } = renderHook(() => useSocialRealtime('room-1'));

    await act(async () => {
      await result.current.sendTypingStatus(true);
      await result.current.sendTypingStatus(true);
      await result.current.sendTypingStatus(true);
    });
    expect(mockChannelSend).toHaveBeenCalledTimes(1);

    await act(async () => {
      vi.advanceTimersByTime(2600);
      await result.current.sendTypingStatus(true);
    });
    expect(mockChannelSend).toHaveBeenCalledTimes(2);

    await act(async () => {
      await result.current.sendTypingStatus(false);
    });
    expect(mockChannelSend).toHaveBeenCalledTimes(3);
  });

  it('groupChatMessagesIntoStream groups batch_id and <=15s bursts cleanly while preserving unread boundaries', () => {
    const entries = groupChatMessagesIntoStream(
      [
        {
          id: 'a1',
          room_id: 'r1',
          sender_id: 'u1',
          text_content: 'Cap 1',
          media_type: 'image',
          media_url: 'https://cdn.example.com/1.webp',
          batch_id: 'batch-1',
          created_at: '2026-11-29T10:00:00Z',
        },
        {
          id: 'a2',
          room_id: 'r1',
          sender_id: 'u1',
          text_content: '',
          media_type: 'image',
          media_url: 'https://cdn.example.com/2.webp',
          batch_id: 'batch-1',
          created_at: '2026-11-29T10:00:25Z',
        },
        {
          id: 'b1',
          room_id: 'r1',
          sender_id: 'peer-1',
          text_content: '',
          media_type: 'image',
          media_url: 'https://cdn.example.com/3.webp',
          created_at: '2026-11-29T10:01:00Z',
        },
        {
          id: 'b2',
          room_id: 'r1',
          sender_id: 'peer-1',
          text_content: '',
          media_type: 'image',
          media_url: 'https://cdn.example.com/4.webp',
          created_at: '2026-11-29T10:01:08Z',
        },
      ],
      'b1',
      2
    );

    expect(entries).toHaveLength(2);
    expect(entries[0].kind).toBe('album');
    expect(entries[0].messageIds).toEqual(['a1', 'a2']);
    expect(entries[1].kind).toBe('album');
    expect(entries[1].messageIds).toEqual(['b1', 'b2']);
    expect(entries[1].showUnreadDivider).toBe(true);
    expect(entries[1].unreadCountBanner).toBe(2);
  });
});
