/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, renderHook, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import fs from 'node:fs';
import path from 'node:path';

// --- Shared Mocks ---
const mockShowToast = vi.fn();
const mockRpc = vi.fn();
const mockChannelSend = vi.fn().mockResolvedValue('ok');
const mockRemoveChannel = vi.fn();
const mockChannels: Record<string, { handlers: Record<string, Function[]>; instance: any }> = {};

let mockIsNative = false;
const mockCheckPermissions = vi.fn();
const mockRequestPermissions = vi.fn();
const mockCreateChannel = vi.fn().mockResolvedValue(undefined);
const mockRegisterPush = vi.fn().mockResolvedValue(undefined);
const mockPushListeners: Record<string, Function> = {};

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => mockIsNative,
    getPlatform: () => (mockIsNative ? 'android' : 'web'),
  },
  registerPlugin: vi.fn(() => ({})),
}));

vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    createChannel: (...args: any[]) => mockCreateChannel(...args),
    checkPermissions: (...args: any[]) => mockCheckPermissions(...args),
    requestPermissions: (...args: any[]) => mockRequestPermissions(...args),
    register: (...args: any[]) => mockRegisterPush(...args),
    addListener: vi.fn(async (eventName: string, cb: Function) => {
      mockPushListeners[eventName] = cb;
      return { remove: vi.fn() };
    }),
  },
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock('@/stores/useNotificationStore', () => {
  const useNotificationStore = (selector?: any) => {
    const state = { showToast: mockShowToast };
    return typeof selector === 'function' ? selector(state) : state;
  };
  (useNotificationStore as any).getState = () => ({ showToast: mockShowToast });
  return {
    useNotificationStore,
    useNotification: () => ({ showToast: mockShowToast }),
  };
});

vi.mock('@/hooks/useNotification', () => ({
  useNotification: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-1', email: 'student@mindflow.edu', user_metadata: {} },
    profile: { id: 'user-1', full_name: 'Student One', email: 'student@mindflow.edu' },
  }),
}));

vi.mock('@/stores/usePresenceStore', () => ({
  usePresenceStore: (selector: any) => selector({ isUserOnline: () => true }),
}));

const mockMessagesInsertSingle = vi.fn();
const mockCreateSignedUrls = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args: any[]) => mockRpc(...args),
    channel: (name: string) => {
      if (!mockChannels[name]) {
        const entry: { handlers: Record<string, Function[]>; instance: any } = {
          handlers: {},
          instance: null,
        };
        entry.instance = {
          on: vi.fn((type: string, filterOrOpts: any, cb: Function) => {
            const eventKey =
              type === 'broadcast'
                ? `broadcast:${filterOrOpts?.event || '*'}`
                : `${type}:${filterOrOpts?.table || '*'}`;
            if (!entry.handlers[eventKey]) entry.handlers[eventKey] = [];
            entry.handlers[eventKey].push(cb);
            return entry.instance;
          }),
          subscribe: vi.fn(() => entry.instance),
          send: mockChannelSend,
        };
        mockChannels[name] = entry;
      }
      return mockChannels[name].instance;
    },
    removeChannel: (...args: any[]) => mockRemoveChannel(...args),
    storage: {
      from: () => ({
        createSignedUrls: (...args: any[]) => mockCreateSignedUrls(...args),
        upload: vi.fn().mockResolvedValue({ error: null }),
        getPublicUrl: (p: string) => ({
          data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/chat_media/${p}` },
        }),
      }),
    },
    from: (table: string) => {
      if (table === 'chat_room_messages') {
        return {
          insert: () => ({
            select: () => ({
              single: mockMessagesInsertSingle,
            }),
          }),
        };
      }
      if (table === 'public_profiles') {
        return {
          select: () => ({
            in: async () => ({
              data: [
                { id: 'peer-2', username: 'peer2', full_name: 'Peer Two', avatar_url: null, last_seen: null },
              ],
              error: null,
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          in: async () => ({ data: [], error: null }),
        }),
        upsert: vi.fn().mockResolvedValue({ error: null }),
      };
    },
  },
}));

import { useSocialRealtime, useInboxRealtimeSync } from '../hooks/useSocialRealtime';
import { VoiceNotePlayer } from '../components/chat/VoiceNotePlayer';
import { ChatRooms } from '../pages/ChatRooms';
import * as chatApi from '../api/chatApi';
import { registerNativeChatPush } from '../services/nativePushService';
import { syncExistingWebPushIfGranted } from '@/features/notifications/hooks/usePushNotifications';
import { DB_RPCS } from '@/config/dbTables';

describe('v1.0.385.8.2.4 — Chat Realtime, Voice Audio, Push & Share Target Fixes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsNative = false;
    Object.keys(mockChannels).forEach((k) => delete mockChannels[k]);
    Object.keys(mockPushListeners).forEach((k) => delete mockPushListeners[k]);
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('useInboxRealtimeSync updates inbox cache in 0ms on Broadcast/Postgres and tracks typing & recording per room', async () => {
    const qc = new QueryClient();
    qc.setQueryData<chatApi.ChatRoom[]>(['chat-rooms', 'user-1'], [
      {
        id: 'room-a',
        type: 'direct',
        created_at: '2026-11-30T00:00:00Z',
        updated_at: '2026-11-30T00:00:00Z',
        last_message: 'Older text',
        last_message_created_at: '2026-11-30T00:00:00Z',
        last_message_sender_id: 'user-1',
        unread_count: 0,
      },
      {
        id: 'room-b',
        type: 'direct',
        created_at: '2026-11-30T01:00:00Z',
        updated_at: '2026-11-30T01:00:00Z',
        last_message: 'Newest prior',
        last_message_created_at: '2026-11-30T01:00:00Z',
        last_message_sender_id: 'peer-3',
        unread_count: 0,
      },
    ]);

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useInboxRealtimeSync('user-1', ['room-a', 'room-b']), {
      wrapper,
    });

    // Subscribes to room_events for typing/recording and inbox_updates for DB changes
    expect(mockChannels['inbox_updates:user-1']).toBeDefined();
    expect(mockChannels['room_events:room-a']).toBeDefined();
    expect(mockChannels['room_events:room-b']).toBeDefined();

    // Simulate peer typing in room-a
    act(() => {
      mockChannels['room_events:room-a'].handlers['broadcast:typing']?.forEach((fn) =>
        fn({ payload: { room_id: 'room-a', user_id: 'peer-2', isTyping: true, mode: 'recording' } })
      );
    });
    expect(result.current.typingByRoom['room-a']).toBe('recording');

    // Simulate instant incoming Broadcast new_message in room-a
    act(() => {
      mockChannels['room_events:room-a'].handlers['broadcast:new_message']?.forEach((fn) =>
        fn({
          payload: {
            id: 'msg-live-1',
            room_id: 'room-a',
            sender_id: 'peer-2',
            text_content: 'Instant ping from peer!',
            created_at: '2026-11-30T02:00:00Z',
          },
        })
      );
    });

    // Typing clears immediately and inbox row moves to top with unread_count incremented at 0ms
    expect(result.current.typingByRoom['room-a']).toBeUndefined();
    const updatedRooms = qc.getQueryData<chatApi.ChatRoom[]>(['chat-rooms', 'user-1'])!;
    expect(updatedRooms[0].id).toBe('room-a');
    expect(updatedRooms[0].last_message).toBe('Instant ping from peer!');
    expect(updatedRooms[0].unread_count).toBe(1);
  });

  it('useSocialRealtime emits instant Broadcast new_message and forwards incoming peer messages without waiting for WAL', async () => {
    const onBroadcastMessage = vi.fn();
    const qc = new QueryClient();
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(
      () => useSocialRealtime('room-fast-1', { onBroadcastMessage }),
      { wrapper }
    );

    await act(async () => {
      await result.current.sendMessageBroadcast({
        id: '11111111-1111-4111-8111-111111111111',
        room_id: 'room-fast-1',
        sender_id: 'user-1',
        text_content: 'Hi fast',
        created_at: '2026-11-30T02:05:00Z',
      });
    });

    expect(mockChannelSend).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'broadcast',
        event: 'new_message',
      })
    );

    act(() => {
      mockChannels['room_events:room-fast-1'].handlers['broadcast:new_message']?.forEach((fn) =>
        fn({
          payload: {
            id: '22222222-2222-4222-8222-222222222222',
            room_id: 'room-fast-1',
            sender_id: 'peer-2',
            text_content: 'Peer instant reply',
            created_at: '2026-11-30T02:05:01Z',
          },
        })
      );
    });

    expect(onBroadcastMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '22222222-2222-4222-8222-222222222222',
        text_content: 'Peer instant reply',
      })
    );
  });

  it('chatApi.sendMessage preserves client UUIDv4 id and fetchUserRooms executes inbox summary & extended RPCs', async () => {
    const clientUuid = '33333333-3333-4333-8333-333333333333';
    mockMessagesInsertSingle.mockResolvedValueOnce({
      data: {
        id: clientUuid,
        room_id: 'room-1',
        sender_id: 'user-1',
        text_content: 'UUID match',
        media_url: null,
        created_at: '2026-11-30T02:10:00Z',
      },
      error: null,
    });

    const sent = await chatApi.sendMessage({
      id: clientUuid,
      room_id: 'room-1',
      sender_id: 'user-1',
      text_content: 'UUID match',
    });
    expect(sent.id).toBe(clientUuid);

    mockRpc
      .mockResolvedValueOnce({
        data: [
          {
            room_id: 'room-1',
            room_type: 'direct',
            room_created_at: '2026-11-30T00:00:00Z',
            room_updated_at: '2026-11-30T00:00:00Z',
            participant_ids: ['user-1', 'peer-2'],
            last_message_id: clientUuid,
            last_message_text: 'UUID match',
            last_message_sender_id: 'user-1',
            last_message_created_at: '2026-11-30T02:10:00Z',
            unread_count: 0,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [{ room_id: 'room-1', unread_count_effective: 0 }],
        error: null,
      });

    const rooms = await chatApi.fetchUserRooms('user-1');
    expect(rooms).toHaveLength(1);
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.GET_CHAT_INBOX_SUMMARY);
    expect(mockRpc).toHaveBeenCalledWith(DB_RPCS.GET_CHAT_INBOX_EXTENDED);
  });

  it('VoiceNotePlayer enforces unmuted full volume, awaits play(), and recovers via Blob fallback on streaming error', async () => {
    const audioInstances: any[] = [];
    const OriginalAudio = globalThis.Audio;
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const origFetch = globalThis.fetch;

    let callCount = 0;
    function MockAudio(this: any, src: string) {
      const inst: any = {
        src,
        preload: 'none',
        muted: true,
        volume: 0,
        playbackRate: 1,
        currentTime: 0,
        duration: 4,
        pause: vi.fn(),
        load: vi.fn(),
        play: vi.fn(() => {
          callCount += 1;
          if (callCount === 1) {
            return Promise.reject(new Error('CSP or WebView range stream blocked'));
          }
          return Promise.resolve();
        }),
      };
      audioInstances.push(inst);
      return inst;
    }
    globalThis.Audio = vi.fn().mockImplementation(MockAudio) as any;

    URL.createObjectURL = vi.fn(() => 'blob:http://localhost/recovered-voice-1');
    URL.revokeObjectURL = vi.fn();
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }),
    } as any);

    try {
      render(
        <VoiceNotePlayer
          audioUrl="https://sjcfagpjstbfxuiwhlps.supabase.co/storage/v1/object/sign/chat_media/u1/v1.webm?token=abc"
          duration={4}
          isMine={true}
        />
      );

      const playBtn = screen.getByRole('button', { name: /play voice message/i });
      await act(async () => {
        fireEvent.click(playBtn);
      });

      await waitFor(() => {
        expect(audioInstances[0].muted).toBe(false);
        expect(audioInstances[0].volume).toBe(1);
        expect(audioInstances[0].src).toBe('blob:http://localhost/recovered-voice-1');
        expect(screen.getByRole('button', { name: /pause voice message/i })).toBeTruthy();
      });
    } finally {
      globalThis.Audio = OriginalAudio;
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
      globalThis.fetch = origFetch;
    }
  });

  it('registerNativeChatPush handles prompt-with-rationale and re-syncs cached FCM token when user changes', async () => {
    mockIsNative = true;
    mockCheckPermissions.mockResolvedValue({ receive: 'prompt-with-rationale' });
    mockRequestPermissions.mockResolvedValue({ receive: 'granted' });
    mockRpc.mockResolvedValue({ data: 'token-row-id', error: null });

    const okFirst = await registerNativeChatPush('user-a');
    expect(okFirst).toBe(true);
    expect(mockRequestPermissions).toHaveBeenCalledTimes(1);
    expect(mockRegisterPush).toHaveBeenCalledTimes(1);

    // Emit native registration token for user-a
    await act(async () => {
      await mockPushListeners['registration']?.({ value: 'fcm-token-long-enough-123456' });
    });

    expect(mockRpc).toHaveBeenCalledWith(
      DB_RPCS.REGISTER_DEVICE_PUSH_TOKEN,
      expect.objectContaining({ p_token: 'fcm-token-long-enough-123456' })
    );

    // Switch active account -> cached token should immediately re-sync for user-b!
    mockRpc.mockClear();
    mockCheckPermissions.mockResolvedValue({ receive: 'granted' });
    await registerNativeChatPush('user-b');
    expect(mockRpc).toHaveBeenCalledWith(
      DB_RPCS.REGISTER_DEVICE_PUSH_TOKEN,
      expect.objectContaining({ p_token: 'fcm-token-long-enough-123456' })
    );
  });

  it('static build/manifest contracts: index.html CSP allows https media, vite manifest has PNG icons, AndroidManifest has audio permissions & Share intent filters', () => {
    const root = path.resolve(__dirname, '../../../..');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf-8');
    expect(html).toContain("media-src 'self' https: blob: data:;");

    const manifestXml = fs.readFileSync(
      path.join(root, 'android/app/src/main/AndroidManifest.xml'),
      'utf-8'
    );
    expect(manifestXml).toContain('android.permission.RECORD_AUDIO');
    expect(manifestXml).toContain('android.permission.MODIFY_AUDIO_SETTINGS');
    expect(manifestXml).toContain('android.permission.CAMERA');
    expect(manifestXml).toContain('@drawable/ic_stat_notification');
    expect(manifestXml).toContain('android:mimeType="image/*"');
    expect(manifestXml).toContain('android:mimeType="video/*"');
    expect(manifestXml).toContain('android:mimeType="audio/*"');
    expect(manifestXml).toContain('android:mimeType="application/*"');
    expect(manifestXml).toContain('android:mimeType="*/*"');

    const viteCfg = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain("src: 'mindflow-logo-192x192.png'");
    expect(viteCfg).toContain("src: 'mindflow-logo-512x512.png'");
    expect(viteCfg).toContain("purpose: 'maskable'");
    expect(viteCfg).toContain("'*/*'");

    expect(fs.existsSync(path.join(root, 'public/mindflow-logo-192x192.png'))).toBe(true);
    expect(
      fs.existsSync(path.join(root, 'android/app/src/main/res/drawable/ic_stat_notification.xml'))
    ).toBe(true);

    const swCustom = fs.readFileSync(path.join(root, 'public/sw-custom.js'), 'utf-8');
    expect(swCustom).toContain("url: rawRoute, route: rawRoute");

    const capConfig = fs.readFileSync(path.join(root, 'capacitor.config.ts'), 'utf-8');
    expect(capConfig).toContain('presentationOptions');

    // Also silence unused import check on syncExistingWebPushIfGranted
    expect(typeof syncExistingWebPushIfGranted).toBe('function');
  });

  it('ChatRooms renders real-time typing indicator & live inbox snippet update from useInboxRealtimeSync end-to-end', async () => {
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    mockRpc
      .mockResolvedValueOnce({
        data: [
          {
            room_id: 'room-ui-1',
            room_type: 'direct',
            room_created_at: '2026-11-30T00:00:00Z',
            room_updated_at: '2026-11-30T00:00:00Z',
            participant_ids: ['user-1', 'peer-2'],
            last_message_id: 'm-old',
            last_message_text: 'Initial message',
            last_message_sender_id: 'peer-2',
            last_message_created_at: '2026-11-30T00:00:00Z',
            unread_count: 0,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [{ room_id: 'room-ui-1', unread_count_effective: 0 }],
        error: null,
      });

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/messages']}>
          <Routes>
            <Route path="/messages" element={<ChatRooms />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Initial message')).toBeTruthy();
    });

    await waitFor(() => {
      expect(mockChannels['room_events:room-ui-1']).toBeDefined();
    });

    // Peer starts typing in another chat window -> ChatRooms row shows animated "typing..."
    act(() => {
      mockChannels['room_events:room-ui-1'].handlers['broadcast:typing']?.forEach((fn) =>
        fn({ payload: { room_id: 'room-ui-1', user_id: 'peer-2', isTyping: true, mode: 'typing' } })
      );
    });

    expect(screen.getByTestId('chat-room-typing-room-ui-1').textContent).toContain('typing...');

    // Peer sends message -> typing clears, new snippet & badge appear instantaneously
    act(() => {
      mockChannels['room_events:room-ui-1'].handlers['broadcast:new_message']?.forEach((fn) =>
        fn({
          payload: {
            id: 'm-live-ui-2',
            room_id: 'room-ui-1',
            sender_id: 'peer-2',
            text_content: 'Did you get this live?',
            created_at: '2026-11-30T02:15:00Z',
          },
        })
      );
    });

    expect(screen.queryByTestId('chat-room-typing-room-ui-1')).toBeNull();
    expect(screen.getByText('Did you get this live?')).toBeTruthy();
    expect(screen.getByTestId('chat-room-unread-room-ui-1').textContent).toContain('1');
  });
});
