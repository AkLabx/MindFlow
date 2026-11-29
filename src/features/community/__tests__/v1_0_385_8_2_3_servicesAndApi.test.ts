/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockCreateChannel = vi.fn().mockResolvedValue(undefined);
const mockCheckPermissions = vi.fn().mockResolvedValue({ receive: 'granted' });
const mockRequestPermissions = vi.fn().mockResolvedValue({ receive: 'granted' });
const mockRegister = vi.fn().mockResolvedValue(undefined);
const mockPushListeners: Record<string, (payload: any) => void> = {};

const mockShareFn = vi.fn().mockResolvedValue(undefined);
const mockWriteFile = vi.fn().mockResolvedValue({ uri: 'file:///cache/mindflow-media.webp' });
const mockGetPendingShare = vi.fn();
const mockClearPendingShare = vi.fn().mockResolvedValue(undefined);

const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockCreateSignedUrls = vi.fn();
const mockFunctionsInvoke = vi.fn().mockResolvedValue({ data: { sent: 1 }, error: null });

let mockIsNative = false;

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockIsNative,
    getPlatform: () => (mockIsNative ? 'android' : 'web'),
  },
  registerPlugin: vi.fn(() => ({
    getPendingShare: (...args: any[]) => mockGetPendingShare(...args),
    clearPendingShare: (...args: any[]) => mockClearPendingShare(...args),
    addListener: vi.fn().mockResolvedValue({ remove: vi.fn().mockResolvedValue(undefined) }),
  })),
}));

vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    createChannel: (...args: any[]) => mockCreateChannel(...args),
    checkPermissions: (...args: any[]) => mockCheckPermissions(...args),
    requestPermissions: (...args: any[]) => mockRequestPermissions(...args),
    register: (...args: any[]) => mockRegister(...args),
    addListener: vi.fn((event: string, cb: (payload: any) => void) => {
      mockPushListeners[event] = cb;
      return Promise.resolve({ remove: vi.fn() });
    }),
  },
}));

vi.mock('@capacitor/share', () => ({
  Share: {
    share: (...args: any[]) => mockShareFn(...args),
  },
}));

vi.mock('@capacitor/filesystem', () => ({
  Filesystem: {
    writeFile: (...args: any[]) => mockWriteFile(...args),
    readFile: vi.fn().mockResolvedValue({ data: btoa('fake-bytes') }),
  },
  Directory: { Cache: 'CACHE' },
}));

vi.mock('@/features/community/utils/mediaCompression', () => ({
  stripImageExif: vi.fn(async (blob: Blob) => blob),
  compressImageToWebP: vi.fn(async (file: File) => ({
    file,
    previewUrl: 'blob:mock-preview',
    blurPreview: 'data:image/webp;base64,AAAA',
    width: 100,
    height: 100,
  })),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args: any[]) => mockRpc(...args),
    from: (...args: any[]) => mockFrom(...args),
    functions: {
      invoke: (...args: any[]) => mockFunctionsInvoke(...args),
    },
    storage: {
      from: vi.fn(() => ({
        createSignedUrls: (...args: any[]) => mockCreateSignedUrls(...args),
      })),
    },
  },
}));

import * as chatApi from '@/features/community/api/chatApi';
import {
  registerNativeChatPush,
  revokeNativeChatPushToken,
  fetchChatPrivacyPreferences,
  saveChatPrivacyPreferences,
} from '@/features/community/services/nativePushService';
import {
  shareChatMediaOut,
  consumePendingExternalShare,
  usePendingShareStore,
} from '@/features/community/services/shareBridgeService';
import { chatCacheService } from '@/features/community/services/chatCacheService';
import { DB_RPCS } from '@/config/dbTables';

describe('v1.0.385.8.2.3 Services & APIs (Private Storage Signing, Push, Share Bridge, Security & Cache)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mockIsNative = false;
    usePendingShareStore.getState().clearPendingShare();
    Object.keys(mockPushListeners).forEach((k) => delete mockPushListeners[k]);
  });

  it('canonicalizeChatMediaUrl strips signed query tokens & resolveChatMediaUrls batch-signs and caches paths', async () => {
    const signedUrl =
      'https://proj.supabase.co/storage/v1/object/sign/chat_media/user-1/pic-uniq-1.webp?token=abc123.xyz';
    expect(chatApi.canonicalizeChatMediaUrl(signedUrl)).toBe(
      'https://proj.supabase.co/storage/v1/object/sign/chat_media/user-1/pic-uniq-1.webp'
    );

    mockCreateSignedUrls.mockResolvedValueOnce({
      data: [
        {
          path: 'user-1/pic-uniq-1.webp',
          signedUrl: 'https://cdn.example/signed/pic-uniq-1.webp?token=fresh',
        },
      ],
      error: null,
    });

    const first = await chatApi.resolveChatMediaUrls(['chat_media/user-1/pic-uniq-1.webp']);
    expect(first.get('chat_media/user-1/pic-uniq-1.webp')).toBe(
      'https://cdn.example/signed/pic-uniq-1.webp?token=fresh'
    );
    expect(mockCreateSignedUrls).toHaveBeenCalledTimes(1);

    // Second call uses in-memory 45-min cache without calling createSignedUrls again
    const second = await chatApi.resolveChatMediaUrls([
      'https://proj.supabase.co/storage/v1/object/public/chat_media/user-1/pic-uniq-1.webp',
    ]);
    expect(
      second.get(
        'https://proj.supabase.co/storage/v1/object/public/chat_media/user-1/pic-uniq-1.webp'
      )
    ).toBe('https://cdn.example/signed/pic-uniq-1.webp?token=fresh');
    expect(mockCreateSignedUrls).toHaveBeenCalledTimes(1);
  });

  it('chatApi RPC wrappers enforce MAX_FORWARD_ROOMS <= 5, 15m edit, starring, room prefs & disappearing timers', async () => {
    await expect(
      chatApi.forwardChatMessages(['m1'], ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'])
    ).rejects.toThrow(/5/);

    mockRpc.mockResolvedValue({ data: { id: 'm1', text_content: 'Edited text' }, error: null });
    await chatApi.editChatMessage('m1', 'Edited text');
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.EDIT_CHAT_MESSAGE, {
      p_message_id: 'm1',
      p_new_text: 'Edited text',
    });

    mockRpc.mockResolvedValueOnce({ data: [{ id: 'fwd-1' }], error: null });
    await chatApi.forwardChatMessages(['m1'], ['r1', 'r2']);
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.FORWARD_CHAT_MESSAGES, {
      p_source_message_ids: ['m1'],
      p_target_room_ids: ['r1', 'r2'],
    });

    mockRpc.mockResolvedValueOnce({ data: true, error: null });
    expect(await chatApi.toggleChatMessageStar('m1')).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.TOGGLE_CHAT_MESSAGE_STAR, {
      p_message_id: 'm1',
    });

    mockRpc.mockResolvedValueOnce({ error: null });
    await chatApi.updateChatParticipantPrefs('r1', { pinned: true, archived: false });
    expect(mockRpc).toHaveBeenCalledWith(
      DB_RPCS.UPDATE_CHAT_PARTICIPANT_PREFS,
      expect.objectContaining({
        p_room_id: 'r1',
        p_pinned: true,
        p_archived: false,
      })
    );

    mockRpc.mockResolvedValueOnce({ data: 86400, error: null });
    expect(await chatApi.setRoomDisappearingMode('r1', 86400)).toBe(86400);
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.SET_ROOM_DISAPPEARING_MODE, {
      p_room_id: 'r1',
      p_seconds: 86400,
    });
  });

  it('fetchRoomMediaDocsLinks extracts signed images, docs, and only safe http(s) URLs', async () => {
    const queryChain: any = {
      select: vi.fn(() => queryChain),
      eq: vi.fn(() => queryChain),
      is: vi.fn(() => queryChain),
      order: vi.fn(() => queryChain),
      limit: vi.fn().mockResolvedValue({
        data: [
          {
            id: 'img-1',
            media_type: 'image',
            media_url: 'https://cdn.example/chat_media/user-1/cached-test.webp',
            text_content: '',
            created_at: '2026-11-30T00:00:00Z',
          },
          {
            id: 'doc-1',
            media_type: 'file',
            media_url: 'https://cdn.example/chat_media/user-1/notes.pdf',
            file_name: 'notes.pdf',
            text_content: 'Physics notes',
            created_at: '2026-11-30T00:01:00Z',
          },
          {
            id: 'link-1',
            media_type: null,
            media_url: null,
            text_content: 'Check https://mindflow.app/study and javascript:alert(1)',
            created_at: '2026-11-30T00:02:00Z',
          },
        ],
        error: null,
      }),
    };
    mockFrom.mockReturnValueOnce(queryChain);
    mockCreateSignedUrls.mockResolvedValueOnce({
      data: [
        { path: 'user-1/cached-test.webp', signedUrl: 'https://signed/cached-test.webp' },
        { path: 'user-1/notes.pdf', signedUrl: 'https://signed/notes.pdf' },
      ],
      error: null,
    });

    const vault = await chatApi.fetchRoomMediaDocsLinks('room-1');
    expect(vault.media).toHaveLength(1);
    expect(vault.media[0].media_url).toBe('https://signed/cached-test.webp');
    expect(vault.docs).toHaveLength(1);
    expect(vault.docs[0].media_url).toBe('https://signed/notes.pdf');
    expect(vault.links).toHaveLength(1);
    expect(vault.links[0].url).toBe('https://mindflow.app/study');
  });

  it('nativePushService registers FCM token on native Android, saves privacy prefs, and revokes on signOut', async () => {
    mockIsNative = true;
    mockRpc.mockResolvedValue({ error: null });

    const ok = await registerNativeChatPush('user-1');
    expect(ok).toBe(true);
    expect(mockCreateChannel).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'mindflow_chat_messages' })
    );
    expect(mockRegister).toHaveBeenCalled();

    // Simulate OS issuing FCM token
    await mockPushListeners.registration({ value: 'fcm-device-token-abc' });
    expect(mockRpc).toHaveBeenCalledWith(
      DB_RPCS.REGISTER_DEVICE_PUSH_TOKEN,
      expect.objectContaining({ p_platform: 'android', p_token: 'fcm-device-token-abc' })
    );
    expect(localStorage.getItem('mindflow_active_native_push_token')).toBe(
      'fcm-device-token-abc'
    );

    // Revoke token on signOut
    await revokeNativeChatPushToken();
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.REVOKE_DEVICE_PUSH_TOKEN, {
      p_token: 'fcm-device-token-abc',
    });
    expect(localStorage.getItem('mindflow_active_native_push_token')).toBeNull();

    // Privacy preferences load + save
    const fromChain: any = {
      select: vi.fn(() => fromChain),
      eq: vi.fn(() => fromChain),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { chat_privacy: { lockscreen_preview: 'sender_only', read_receipts: false } },
      }),
      upsert: vi.fn().mockResolvedValue({ error: null }),
    };
    mockFrom.mockReturnValue(fromChain);

    const loaded = await fetchChatPrivacyPreferences('user-1');
    expect(loaded.lockscreen_preview).toBe('sender_only');
    expect(loaded.read_receipts).toBe(false);

    const saved = await saveChatPrivacyPreferences('user-1', { online_visibility: 'nobody' });
    expect(saved.online_visibility).toBe('nobody');
    expect(fromChain.upsert).toHaveBeenCalled();
  });

  it('shareBridgeService handles native Capacitor Share, Web Share files, clipboard fallback & incoming PWA cache share', async () => {
    const mockFetch = vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response(new Blob(['img-bytes'], { type: 'image/webp' }), { status: 200 })
    );

    // 1. Native Android Share via Cache Directory
    mockIsNative = true;
    const nativeOutcome = await shareChatMediaOut({
      url: 'https://cdn.example/signed/photo.webp?token=1',
      fileName: 'diagram.webp',
      mimeType: 'image/webp',
    });
    expect(nativeOutcome).toBe('shared');
    expect(mockWriteFile).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'diagram.webp', directory: 'CACHE' })
    );
    expect(mockShareFn).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'file:///cache/mindflow-media.webp' })
    );

    // 2. Web Share with File object
    mockIsNative = false;
    const navShare = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: navShare, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    const webOutcome = await shareChatMediaOut({
      url: 'https://cdn.example/signed/photo.webp?token=2',
      fileName: 'diagram.webp',
    });
    expect(webOutcome).toBe('shared');
    expect(navShare).toHaveBeenCalledWith(
      expect.objectContaining({ files: expect.arrayContaining([expect.any(File)]) })
    );

    // 3. Incoming PWA share_target from Service Worker CacheStorage
    const storeMap = new Map<string, Response>([
      [
        '/__mf_share_manifest__',
        new Response(
          JSON.stringify({
            text: 'Shared from WhatsApp',
            receivedAt: 123456,
            items: [{ cacheKey: '/__mf_share_file__/0', name: 'wa-photo.jpg', mimeType: 'image/jpeg' }],
          })
        ),
      ],
      [
        '/__mf_share_file__/0',
        new Response(new Blob(['jpeg-data'], { type: 'image/jpeg' }), {
          headers: { 'content-type': 'image/jpeg' },
        }),
      ],
    ]);
    const deleteSpy = vi.fn(async (key: string) => storeMap.delete(key));
    Object.defineProperty(globalThis, 'caches', {
      value: {
        open: vi.fn().mockResolvedValue({
          match: vi.fn(async (k: string) => storeMap.get(k)),
          delete: deleteSpy,
        }),
      },
      configurable: true,
    });

    const consumed = await consumePendingExternalShare();
    expect(consumed?.text).toBe('Shared from WhatsApp');
    expect(consumed?.files).toHaveLength(1);
    expect(consumed?.files[0].name).toBe('wa-photo.jpg');
    expect(usePendingShareStore.getState().pendingShare?.files).toHaveLength(1);
    expect(deleteSpy).toHaveBeenCalledWith('/__mf_share_manifest__');

    mockFetch.mockRestore();
  });

  it('chatCacheService hashes chat PIN (never plaintext), verifies PIN, and debounces/flushes drafts', async () => {
    await chatCacheService.setChatLockPin('2580');
    expect(localStorage.getItem('mindflow_chat_lock_hash')).not.toBe('2580');
    expect(chatCacheService.isChatLockEnabled()).toBe(true);
    expect(await chatCacheService.verifyChatLockPin('9999')).toBe(false);
    expect(await chatCacheService.verifyChatLockPin('2580')).toBe(true);

    chatCacheService.disableChatLock();
    expect(chatCacheService.isChatLockEnabled()).toBe(false);

    chatCacheService.saveChatDraftDebounced('room-debounced', { text: 'Hello debounced' }, 100);
    expect(chatCacheService.getChatDraft('room-debounced')).toBeNull();
    chatCacheService.flushChatDraft('room-debounced');
    expect(chatCacheService.getChatDraft('room-debounced')?.text).toBe('Hello debounced');
  });
});
