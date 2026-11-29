/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DB_TABLES } from '@/config/dbTables';

const { fromCalls, mockFrom, mockRpc, mockGetUser } = vi.hoisted(() => ({
  fromCalls: [] as Array<{ table: string; select?: string }>,
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
  mockGetUser: vi.fn().mockResolvedValue({ data: { user: { id: 'viewer-1' } }, error: null }),
}));

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: (...args: any[]) => mockGetUser(...args),
    },
    from: (...args: any[]) => mockFrom(...args),
    rpc: (...args: any[]) => mockRpc(...args),
  },
}));

vi.mock('../services/chatCacheService', () => ({
  chatCacheService: {
    saveCachedRooms: vi.fn().mockResolvedValue(undefined),
    getCachedRooms: vi.fn().mockResolvedValue([]),
  },
}));

import {
  createComment,
  fetchComments,
  fetchPosts,
  fetchProfileUsername,
  fetchReel,
  fetchReelComments,
  fetchReels,
  fetchUserProfile,
} from './communityApi';
import { fetchRoomById, fetchUserRooms } from './chatApi';

function createTableBuilder(table: string, resolver: (selectStr?: string) => any) {
  const entry: { table: string; select?: string } = { table };
  fromCalls.push(entry);

  const builder: any = {
    select: vi.fn((sel?: string) => {
      entry.select = sel;
      return builder;
    }),
    insert: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    lt: vi.fn(() => builder),
    match: vi.fn(() => builder),
    order: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    range: vi.fn(() => builder),
    maybeSingle: vi.fn(() => Promise.resolve(resolver(entry.select))),
    single: vi.fn(() => Promise.resolve(resolver(entry.select))),
    then: (resolve: any, reject: any) =>
      Promise.resolve(resolver(entry.select)).then(resolve, reject),
  };
  return builder;
}

describe('community & chat readers public_profiles isolation (v1.0.385.8)', () => {
  beforeEach(() => {
    fromCalls.length = 0;
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'viewer-1' } }, error: null });
    mockRpc.mockResolvedValue({
      data: [{ id: 'reel-1', user_id: 'author-1', video_url: 'https://example.com/r.mp4', created_at: '2026-11-29T00:00:00Z' }],
      error: null,
    });

    mockFrom.mockImplementation((table: string) =>
      createTableBuilder(table, () => {
        if (table === DB_TABLES.USER.PUBLIC_PROFILES) {
          return {
            data: [
              {
                id: 'author-1',
                username: 'aarav_1',
                full_name: 'Aarav Sharma',
                avatar_url: 'https://example.com/a.jpg',
                last_seen: '2026-11-29T00:00:00Z',
              },
            ],
            error: null,
          };
        }
        if (table === 'posts') {
          return {
            data: [{ id: 'post-1', user_id: 'author-1', content: 'Hello', created_at: '2026-11-29T00:00:00Z' }],
            error: null,
          };
        }
        if (table === 'post_comments' || table === 'reel_comments') {
          return {
            data: [{ id: 'c-1', user_id: 'author-1', content: 'Nice!', created_at: '2026-11-29T00:00:00Z' }],
            error: null,
          };
        }
        if (table === 'reels') {
          return {
            data: [{ id: 'reel-1', user_id: 'author-1', video_url: 'https://example.com/r.mp4', created_at: '2026-11-29T00:00:00Z' }],
            error: null,
          };
        }
        if (table === 'chat_participants') {
          return { data: [{ room_id: 'room-1' }], error: null };
        }
        if (table === 'chat_rooms') {
          return {
            data: [
              {
                id: 'room-1',
                type: 'direct',
                created_at: '2026-11-29T00:00:00Z',
                updated_at: '2026-11-29T00:00:00Z',
                chat_participants: [{ user_id: 'viewer-1' }, { user_id: 'author-1' }],
              },
            ],
            error: null,
          };
        }
        if (table === 'user_followers') {
          return { data: [], count: 0, error: null };
        }
        return { data: [], count: 0, error: null };
      })
    );
  });

  it('fetchPosts, fetchComments, and createComment read authors from public_profiles without profiles:user_id joins', async () => {
    const postsRes = await fetchPosts(10);
    expect(postsRes.data).toHaveLength(1);
    expect(postsRes.data[0].profiles?.username).toBe('aarav_1');

    const commentsRes = await fetchComments('post-1', 'viewer-1');
    expect(commentsRes).toHaveLength(1);
    expect(commentsRes[0].profiles?.username).toBe('aarav_1');

    mockFrom.mockImplementationOnce((table: string) =>
      createTableBuilder(table, () => ({
        data: { id: 'c-new', post_id: 'post-1', user_id: 'author-1', content: 'Hi', parent_comment_id: null },
        error: null,
      }))
    );
    const created = await createComment('post-1', 'author-1', 'Hi');
    expect(created.profiles?.username).toBe('aarav_1');

    expect(fromCalls.some((c) => c.table === DB_TABLES.USER.PROFILES)).toBe(false);
    expect(fromCalls.filter((c) => c.table === DB_TABLES.USER.PUBLIC_PROFILES).length).toBeGreaterThanOrEqual(3);
    expect(fromCalls.some((c) => (c.select || '').includes('profiles:user_id'))).toBe(false);
  });

  it('fetchReels, fetchReel, fetchReelComments, fetchUserProfile, and fetchProfileUsername read exclusively from public_profiles', async () => {
    const reelsRes = await fetchReels(10);
    expect(reelsRes.data[0].profiles?.username).toBe('aarav_1');

    mockFrom.mockImplementationOnce((table: string) =>
      createTableBuilder(table, () => ({
        data: { id: 'reel-1', user_id: 'author-1', video_url: 'https://example.com/r.mp4' },
        error: null,
      }))
    );
    const singleReel = await fetchReel('reel-1', 'viewer-1');
    expect(singleReel?.profiles?.username).toBe('aarav_1');

    const reelComments = await fetchReelComments('reel-1', 'viewer-1');
    expect(reelComments[0].profiles?.username).toBe('aarav_1');

    mockFrom.mockImplementationOnce((table: string) =>
      createTableBuilder(table, (sel) => {
        expect(sel).not.toContain('created_at');
        return {
          data: {
            id: 'author-1',
            username: 'aarav_1',
            full_name: 'Aarav Sharma',
            avatar_url: null,
            last_seen: null,
          },
          error: null,
        };
      })
    );
    const userProf = await fetchUserProfile('aarav_1', 'viewer-1');
    expect(userProf?.username).toBe('aarav_1');

    mockFrom.mockImplementationOnce((table: string) =>
      createTableBuilder(table, () => ({
        data: { username: 'aarav_1' },
        error: null,
      }))
    );
    const handle = await fetchProfileUsername('author-1');
    expect(handle).toBe('aarav_1');

    expect(fromCalls.some((c) => c.table === DB_TABLES.USER.PROFILES)).toBe(false);
  });

  it('chatApi fetchUserRooms and fetchRoomById query public_profiles instead of profiles', async () => {
    const rooms = await fetchUserRooms('viewer-1');
    expect(rooms).toHaveLength(1);
    expect(rooms[0].participants?.some((p) => p.username === 'aarav_1')).toBe(true);

    mockFrom.mockImplementationOnce((table: string) =>
      createTableBuilder(table, () => ({
        data: {
          id: 'room-1',
          type: 'direct',
          created_at: '2026-11-29T00:00:00Z',
          updated_at: '2026-11-29T00:00:00Z',
          chat_participants: [{ user_id: 'viewer-1' }, { user_id: 'author-1' }],
        },
        error: null,
      }))
    );
    const room = await fetchRoomById('room-1');
    expect(room?.participants?.some((p) => p.username === 'aarav_1')).toBe(true);

    expect(fromCalls.some((c) => c.table === DB_TABLES.USER.PROFILES)).toBe(false);
    expect(fromCalls.filter((c) => c.table === DB_TABLES.USER.PUBLIC_PROFILES).length).toBeGreaterThanOrEqual(2);
  });

  it('chatApi fetchUserRooms computes unread_count, real last_message_status ticks, and image caption snippet', async () => {
    mockFrom.mockImplementation((table: string) =>
      createTableBuilder(table, () => {
        if (table === DB_TABLES.USER.PUBLIC_PROFILES) {
          return {
            data: [
              {
                id: 'author-1',
                username: 'aarav_1',
                full_name: 'Aarav Sharma',
                avatar_url: null,
                last_seen: null,
              },
            ],
            error: null,
          };
        }
        if (table === 'chat_participants') {
          return { data: [{ room_id: 'room-1' }, { room_id: 'room-2' }], error: null };
        }
        if (table === 'chat_rooms') {
          return {
            data: [
              {
                id: 'room-1',
                type: 'direct',
                created_at: '2026-11-29T00:00:00Z',
                updated_at: '2026-11-29T00:00:00Z',
                chat_participants: [{ user_id: 'viewer-1' }, { user_id: 'author-1' }],
              },
              {
                id: 'room-2',
                type: 'direct',
                created_at: '2026-11-29T00:00:00Z',
                updated_at: '2026-11-29T00:00:00Z',
                chat_participants: [{ user_id: 'viewer-1' }, { user_id: 'author-1' }],
              },
            ],
            error: null,
          };
        }
        if (table === 'chat_room_messages') {
          return {
            data: [
              {
                room_id: 'room-1',
                sender_id: 'author-1',
                text_content: 'Polity Notes',
                media_type: 'image',
                file_name: null,
                created_at: '2026-11-29T10:05:00Z',
                deleted_at: null,
                delivered_at: '2026-11-29T10:05:05Z',
                read_at: null,
              },
              {
                room_id: 'room-1',
                sender_id: 'author-1',
                text_content: 'Hello',
                media_type: null,
                file_name: null,
                created_at: '2026-11-29T10:00:00Z',
                deleted_at: null,
                delivered_at: null,
                read_at: null,
              },
              {
                room_id: 'room-2',
                sender_id: 'viewer-1',
                text_content: 'Seen message',
                media_type: null,
                file_name: null,
                created_at: '2026-11-29T09:00:00Z',
                deleted_at: null,
                delivered_at: '2026-11-29T09:00:02Z',
                read_at: '2026-11-29T09:01:00Z',
              },
            ],
            error: null,
          };
        }
        return { data: [], count: 0, error: null };
      })
    );

    const rooms = await fetchUserRooms('viewer-1');
    const r1 = rooms.find((r) => r.id === 'room-1');
    const r2 = rooms.find((r) => r.id === 'room-2');
    expect(r1?.unread_count).toBe(2);
    expect(r1?.last_message).toBe('📷 Polity Notes');
    expect(r1?.last_message_status).toBe('delivered');
    expect(r2?.unread_count).toBe(0);
    expect(r2?.last_message_status).toBe('read');
  });
});
