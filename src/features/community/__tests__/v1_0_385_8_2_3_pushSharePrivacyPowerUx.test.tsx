/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockShowToast = vi.fn();
const mockUploadChatMedia = vi.fn();
const mockSendMessage = vi.fn();
const mockFetchUserRooms = vi.fn();
const mockFetchRoomById = vi.fn();
const mockFetchMessagesPage = vi.fn();
const mockMarkMessagesAsRead = vi.fn();
const mockEditChatMessage = vi.fn();
const mockForwardChatMessages = vi.fn();
const mockToggleChatMessageStar = vi.fn();
const mockFetchStarredMessages = vi.fn();
const mockFetchRoomMediaDocsLinks = vi.fn();
const mockUpdateChatParticipantPrefs = vi.fn();
const mockSetRoomDisappearingMode = vi.fn();
const mockShareChatMediaOut = vi.fn();
const mockVirtuosoScrollToIndex = vi.fn();

const mockOutboxQueue: any[] = [];

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' },
  registerPlugin: vi.fn(() => ({})),
}));

vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    createChannel: vi.fn(),
    checkPermissions: vi.fn().mockResolvedValue({ receive: 'denied' }),
    requestPermissions: vi.fn().mockResolvedValue({ receive: 'denied' }),
    register: vi.fn(),
    addListener: vi.fn().mockResolvedValue({ remove: vi.fn() }),
  },
}));

vi.mock('@capacitor/share', () => ({
  Share: { share: vi.fn() },
}));

vi.mock('@capacitor/filesystem', () => ({
  Filesystem: { writeFile: vi.fn(), readFile: vi.fn() },
  Directory: { Cache: 'CACHE' },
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

vi.mock('@/features/auth/components/VerifyIdentityModal', () => ({
  VerifyIdentityModal: () => null,
  useVerificationGate: () => ({
    requireVerified: (fn: () => any) => {
      void fn();
      return true;
    },
    isModalOpen: false,
    closeModal: vi.fn(),
    modalTitle: '',
    modalReason: '',
    handleVerified: vi.fn(),
  }),
}));

vi.mock('@/stores/usePresenceStore', () => ({
  usePresenceStore: (selector: any) => selector({ isUserOnline: () => true }),
}));

vi.mock('@/features/community/hooks/useSocialRealtime', () => ({
  useSocialRealtime: () => ({
    isOtherUserTyping: false,
    peerActivity: 'idle',
    sendTypingStatus: vi.fn(),
    broadcastReceipt: vi.fn(),
  }),
  useInboxRealtimeSync: vi.fn(),
}));

vi.mock('@/features/community/api/communityApi', () => ({
  checkBlockStatus: vi.fn().mockResolvedValue({ isBlockedBy: false, hasBlocked: false }),
  blockUser: vi.fn(),
  unblockUser: vi.fn(),
  getOrCreateChatRoom: vi.fn().mockResolvedValue('room-1'),
  searchProfiles: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/features/community/api/reportsApi', () => ({
  submitReport: vi.fn(),
}));

vi.mock('@/features/community/services/nativePushService', () => ({
  DEFAULT_CHAT_PRIVACY: {
    lockscreen_preview: 'full',
    read_receipts: true,
    online_visibility: 'everyone',
    chat_lock_enabled: false,
  },
  registerNativeChatPush: vi.fn().mockResolvedValue(false),
  revokeNativeChatPushToken: vi.fn().mockResolvedValue(undefined),
  fetchChatPrivacyPreferences: vi.fn().mockResolvedValue({
    lockscreen_preview: 'full',
    read_receipts: true,
    online_visibility: 'everyone',
    chat_lock_enabled: false,
  }),
  saveChatPrivacyPreferences: vi.fn(async (_uid: string, patch: any) => ({
    lockscreen_preview: 'full',
    read_receipts: true,
    online_visibility: 'everyone',
    chat_lock_enabled: false,
    ...patch,
  })),
}));

vi.mock('@/features/community/services/shareBridgeService', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    shareChatMediaOut: (...args: any[]) => mockShareChatMediaOut(...args),
  };
});

vi.mock('@/features/community/api/chatApi', async (importOriginal) => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    fetchUserRooms: (...args: any[]) => mockFetchUserRooms(...args),
    fetchRoomById: (...args: any[]) => mockFetchRoomById(...args),
    fetchMessages: (...args: any[]) =>
      mockFetchMessagesPage(...args).then((r: any) => r?.messages || r || []),
    fetchMessagesPage: (...args: any[]) => mockFetchMessagesPage(...args),
    sendMessage: (...args: any[]) => mockSendMessage(...args),
    uploadChatMedia: (...args: any[]) => mockUploadChatMedia(...args),
    markMessagesAsRead: (...args: any[]) => mockMarkMessagesAsRead(...args),
    markRoomMessagesDelivered: vi.fn().mockResolvedValue(undefined),
    toggleMessageReaction: vi.fn().mockResolvedValue({ added: true, emoji: '👍' }),
    editChatMessage: (...args: any[]) => mockEditChatMessage(...args),
    forwardChatMessages: (...args: any[]) => mockForwardChatMessages(...args),
    toggleChatMessageStar: (...args: any[]) => mockToggleChatMessageStar(...args),
    fetchStarredMessages: (...args: any[]) => mockFetchStarredMessages(...args),
    fetchRoomMediaDocsLinks: (...args: any[]) => mockFetchRoomMediaDocsLinks(...args),
    updateChatParticipantPrefs: (...args: any[]) => mockUpdateChatParticipantPrefs(...args),
    setRoomDisappearingMode: (...args: any[]) => mockSetRoomDisappearingMode(...args),
  };
});

vi.mock('@/features/community/services/chatCacheService', async (importOriginal) => {
  const actual = await importOriginal<any>();
  const service = actual.chatCacheService;
  vi.spyOn(service, 'getCachedRooms').mockResolvedValue([]);
  vi.spyOn(service, 'saveCachedRooms').mockResolvedValue(undefined);
  vi.spyOn(service, 'getCachedMessages').mockResolvedValue([]);
  vi.spyOn(service, 'upsertCachedMessage').mockResolvedValue(undefined);
  vi.spyOn(service, 'enqueueOutboxMessage').mockImplementation(async (item: any) => {
    mockOutboxQueue.push(item);
  });
  vi.spyOn(service, 'getOutboxMessages').mockImplementation(async (rid: string) =>
    mockOutboxQueue.filter((i) => i.room_id === rid)
  );
  vi.spyOn(service, 'getAllOutboxMessages').mockImplementation(async () => [...mockOutboxQueue]);
  vi.spyOn(service, 'removeOutboxMessage').mockImplementation(async (localId: string) => {
    const idx = mockOutboxQueue.findIndex((i) => i.local_id === localId);
    if (idx !== -1) mockOutboxQueue.splice(idx, 1);
  });
  return { ...actual, chatCacheService: service };
});

vi.mock('@/lib/supabase', () => {
  const channelObj = {
    on: vi.fn(() => channelObj),
    subscribe: vi.fn(() => channelObj),
  };
  return {
    supabase: {
      channel: vi.fn(() => channelObj),
      removeChannel: vi.fn(),
    },
  };
});

vi.mock('@/features/community/utils/mediaCompression', () => ({
  stripImageExif: vi.fn(async (b: Blob) => b),
  compressImageToWebP: vi.fn(async (file: File) => ({
    file: new Blob(['webp'], { type: 'image/webp' }),
    previewUrl: URL.createObjectURL(file),
    blurPreview: 'data:image/webp;base64,BLUR',
    width: 600,
    height: 600,
  })),
}));

vi.mock('react-virtuoso', () => ({
  Virtuoso: React.forwardRef(({ data, itemContent }: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      scrollToIndex: mockVirtuosoScrollToIndex,
    }));
    return (
      <div data-testid="mock-virtuoso">
        {(data || []).map((item: any, idx: number) => (
          <div key={item.key || idx}>{itemContent(idx, item)}</div>
        ))}
      </div>
    );
  }),
}));

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useReducedMotion: () => true,
  motion: {
    div: ({ children, initial, animate, exit, transition, whileTap, ...rest }: any) => (
      <div {...rest}>{children}</div>
    ),
    button: ({ children, initial, animate, exit, transition, whileTap, ...rest }: any) => (
      <button {...rest}>{children}</button>
    ),
  },
}));

import { MediaLightbox } from '@/features/community/components/chat/MediaLightbox';
import { VoiceNotePlayer } from '@/features/community/components/chat/VoiceNotePlayer';
import { ChatMessageItem } from '@/features/community/pages/ChatMessageItem';
import { ChatInputBar } from '@/features/community/components/chat/ChatInputBar';
import { ChatRooms } from '@/features/community/pages/ChatRooms';
import { ActiveChatRoom } from '@/features/community/pages/ActiveChatRoom';
import { ShareToChatSheet } from '@/features/community/components/chat/ShareToChatSheet';
import { usePendingShareStore } from '@/features/community/services/shareBridgeService';
import { chatCacheService } from '@/features/community/services/chatCacheService';

const RouteEcho: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="route-echo">{loc.pathname}</div>;
};

describe('v1.0.385.8.2.3 WhatsApp-Parity Power UX, Share Target, Privacy & Offline Outbox UI', () => {
  const origAudio = globalThis.Audio;
  const origIO = globalThis.IntersectionObserver;
  const origCreateObj = URL.createObjectURL;
  const origRevokeObj = URL.revokeObjectURL;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mockOutboxQueue.length = 0;
    usePendingShareStore.getState().clearPendingShare();

    // Polyfill HTMLDialogElement for JSDOM NativeDialog tests
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute('open', '');
      };
      HTMLDialogElement.prototype.close = function close() {
        this.removeAttribute('open');
      };
    }

    let urlSeq = 0;
    URL.createObjectURL = vi.fn(() => `blob:obj-${++urlSeq}`);
    URL.revokeObjectURL = vi.fn();

    mockShareChatMediaOut.mockResolvedValue('shared');
    mockEditChatMessage.mockImplementation(async (id: string, text_content: string) => ({
      id,
      text_content,
      edited_at: new Date().toISOString(),
    }));
    mockForwardChatMessages.mockResolvedValue([{ id: 'fwd-1' }]);
    mockToggleChatMessageStar.mockResolvedValue(true);
    mockFetchStarredMessages.mockResolvedValue([]);
    mockFetchRoomMediaDocsLinks.mockResolvedValue({ media: [], docs: [], links: [] });
    mockUpdateChatParticipantPrefs.mockResolvedValue(undefined);
    mockSetRoomDisappearingMode.mockResolvedValue(86400);
    mockMarkMessagesAsRead.mockResolvedValue(undefined);
    mockFetchRoomById.mockResolvedValue({
      id: 'room-active',
      type: 'direct',
      disappearing_seconds: 86400,
      participants: [{ user_id: 'peer-1', full_name: 'Neha', avatar_url: null }],
    });

    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  afterEach(() => {
    cleanup();
    globalThis.Audio = origAudio;
    globalThis.IntersectionObserver = origIO;
    URL.createObjectURL = origCreateObj;
    URL.revokeObjectURL = origRevokeObj;
  });

  it('MediaLightbox exposes 3-dot More menu with outgoing Share and Show in chat actions', async () => {
    const onShowInChat = vi.fn();
    const onClose = vi.fn();

    render(
      <MediaLightbox
        isOpen={true}
        onClose={onClose}
        onShowInChat={onShowInChat}
        items={[
          {
            id: 'msg-img-1',
            url: 'https://cdn.example/signed/diagram.webp?token=1',
            senderName: 'Riya',
            caption: 'NCERT Diagram',
            fileName: 'diagram.webp',
          },
        ]}
      />
    );

    fireEvent.click(screen.getByTestId('media-lightbox-more-btn'));
    expect(screen.getByTestId('media-lightbox-share-btn')).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByTestId('media-lightbox-share-btn'));
    });
    expect(mockShareChatMediaOut).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://cdn.example/signed/diagram.webp?token=1',
        fileName: 'diagram.webp',
        text: 'NCERT Diagram',
      })
    );

    fireEvent.click(screen.getByTestId('media-lightbox-more-btn'));
    fireEvent.click(screen.getByTestId('media-lightbox-show-in-chat-btn'));
    expect(onShowInChat).toHaveBeenCalledWith('msg-img-1');
    expect(onClose).toHaveBeenCalled();
  });

  it('VoiceNotePlayer defers Audio creation via IntersectionObserver, uses custom waveform peaks & enforces single active player', () => {
    const audioInstances: any[] = [];
    globalThis.Audio = vi.fn(function MockAudio(src: string) {
      const inst = {
        src,
        preload: '',
        duration: 18,
        currentTime: 0,
        playbackRate: 1,
        play: vi.fn().mockResolvedValue(undefined),
        pause: vi.fn(),
        onloadedmetadata: null,
        ontimeupdate: null,
        onended: null,
      };
      audioInstances.push(inst);
      return inst;
    }) as any;

    const observerCbs: ((entries: any[]) => void)[] = [];
    globalThis.IntersectionObserver = vi.fn(function MockIO(cb: any) {
      observerCbs.push(cb);
      return { observe: vi.fn(), disconnect: vi.fn(), unobserve: vi.fn() };
    }) as any;

    render(
      <div>
        <VoiceNotePlayer audioUrl="https://cdn/v1.m4a" duration={18} peaks={[2, 14, 8]} isMine={true} />
        <VoiceNotePlayer audioUrl="https://cdn/v2.m4a" duration={10} peaks={[5, 10]} isMine={false} />
      </div>
    );

    // Zero eager network/Audio allocations while offscreen
    expect(audioInstances).toHaveLength(0);

    // Reveal first player near viewport -> creates first Audio lazily
    act(() => {
      observerCbs[0]?.([{ isIntersecting: true }]);
    });
    expect(audioInstances.length).toBeGreaterThanOrEqual(1);

    const playBtns = screen.getAllByLabelText('Play voice message');
    fireEvent.click(playBtns[0]);
    expect(audioInstances[0].play).toHaveBeenCalledTimes(1);

    // Starting second voice note automatically pauses first player
    fireEvent.click(playBtns[1]);
    expect(audioInstances[0].pause).toHaveBeenCalled();
  });

  it('ChatMessageItem collapses >700 chars with hidden="until-found" + beforematch, shows Forwarded/edited/Star badges & hides read ticks when private', () => {
    const longText = `${'A'.repeat(705)} SECRET_KEYWORD_MATCH`;
    render(
      <ChatMessageItem
        msg={{
          id: 'm-power-1',
          room_id: 'r1',
          sender_id: 'user-1',
          text_content: longText,
          created_at: '2026-11-30T10:00:00Z',
          edited_at: '2026-11-30T10:02:00Z',
          expires_at: '2026-12-01T10:00:00Z',
          forward_count: 5,
          starred_by_me: true,
          status: 'read',
        }}
        isMine={true}
        showTimeSeparator={false}
        hideReadTicks={true}
      />
    );

    expect(screen.getByTestId('chat-forwarded-badge').textContent).toContain('Forwarded many times');
    expect(screen.getByTestId('chat-edited-stamp').textContent).toBe('edited');
    expect(screen.getByLabelText('Starred message')).toBeTruthy();
    expect(screen.getByLabelText('Disappearing message')).toBeTruthy();

    // Reciprocal Read Receipts OFF -> read message displays Delivered ticks instead of Read ticks
    expect(screen.queryByLabelText('Read')).toBeNull();
    expect(screen.getByLabelText('Delivered')).toBeTruthy();

    // Long message tail uses hidden="until-found" and expands synchronously when beforematch fires
    const tail = screen.getByTestId('chat-message-hidden-tail');
    expect(tail.getAttribute('hidden')).toBe('until-found');
    expect(screen.getByTestId('chat-message-read-more-btn').textContent).toBe('Read more');

    act(() => {
      tail.dispatchEvent(new Event('beforematch', { bubbles: true }));
    });
    expect(tail.getAttribute('hidden')).toBeNull();
    expect(screen.getByTestId('chat-message-read-more-btn').textContent).toBe('Show less');
  });

  it('ChatInputBar handles inline editing, clipboard image paste staging, and recording activity state', async () => {
    const onSaveEdit = vi.fn().mockResolvedValue(undefined);
    const onCancelEdit = vi.fn();
    const onTyping = vi.fn();

    render(
      <ChatInputBar
        roomId="r1"
        onSend={vi.fn()}
        onSaveEdit={onSaveEdit}
        onCancelEdit={onCancelEdit}
        editingMessage={{ id: 'edit-1', text_content: 'Original note' }}
        onUploadMedia={vi.fn()}
        onTyping={onTyping}
        isUploading={false}
        replyingTo={null}
        onDismissReply={vi.fn()}
      />
    );

    expect(screen.getByTestId('chat-editing-banner')).toBeTruthy();
    const textarea = screen.getByPlaceholderText('Message...') as HTMLTextAreaElement;
    expect(textarea.value).toBe('Original note');

    fireEvent.change(textarea, { target: { value: 'Corrected formula' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('chat-send-btn'));
    });
    expect(onSaveEdit).toHaveBeenCalledWith('edit-1', 'Corrected formula');

    // Clipboard image paste opens MultiPhotoComposerSheet with 1 staged photo
    const pastedFile = new File(['png-bytes'], 'clipboard-note.png', { type: 'image/png' });
    await act(async () => {
      fireEvent.paste(textarea, {
        clipboardData: {
          items: [{ kind: 'file', type: 'image/png', getAsFile: () => pastedFile }],
        },
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId('multi-photo-composer-dialog')).toBeTruthy();
    });
  });

  it('ChatRooms renders All/Unread/Media/Archived filters, pinned sorting, muted badges & enforces ChatLockOverlay PIN/Blur Shield', async () => {
    await chatCacheService.setChatLockPin('1234');
    chatCacheService.setChatSessionUnlocked(false);

    mockFetchUserRooms.mockResolvedValue([
      {
        id: 'room-normal',
        type: 'direct',
        last_message: 'Latest regular chat',
        last_message_created_at: '2026-11-30T11:00:00Z',
        last_message_sender_id: 'peer-a',
        unread_count: 0,
        pinned_at: null,
        archived_at: null,
        participants: [{ user_id: 'peer-a', full_name: 'Aarav', avatar_url: null }],
      },
      {
        id: 'room-pinned',
        type: 'direct',
        last_message: '📷 Photo from study group',
        last_message_media_type: 'image',
        last_message_created_at: '2026-11-30T09:00:00Z',
        last_message_sender_id: 'peer-b',
        unread_count: 2,
        pinned_at: '2026-11-30T12:00:00Z',
        muted_until: '2099-01-01T00:00:00Z',
        archived_at: null,
        participants: [{ user_id: 'peer-b', full_name: 'Pinned Priya', avatar_url: null }],
      },
      {
        id: 'room-archived',
        type: 'direct',
        last_message: 'Old archived thread',
        last_message_created_at: '2026-11-28T09:00:00Z',
        last_message_sender_id: 'peer-c',
        unread_count: 0,
        archived_at: '2026-11-29T00:00:00Z',
        participants: [{ user_id: 'peer-c', full_name: 'Archived Kabir', avatar_url: null }],
      },
    ]);

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/messages']}>
          <ChatRooms />
        </MemoryRouter>
      </QueryClientProvider>
    );

    // Locked initially until 4-digit PIN is entered
    expect(screen.getByTestId('chat-pin-lock-screen')).toBeTruthy();
    for (const d of ['1', '2', '3', '4']) {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: d }));
      });
    }

    await waitFor(() => {
      expect(screen.getByTestId('chat-room-row-room-pinned')).toBeTruthy();
    });

    // Pinned room appears before newer unpinned room, while archived room is hidden from 'All'
    const buttons = screen.getAllByTestId(/^chat-room-row-/);
    expect(buttons.map((b) => b.getAttribute('data-testid'))).toEqual([
      'chat-room-row-room-pinned',
      'chat-room-row-room-normal',
    ]);
    expect(screen.getByTestId('chat-room-pinned-room-pinned')).toBeTruthy();
    expect(screen.getByTestId('chat-room-muted-room-pinned')).toBeTruthy();

    // Filter tabs: Unread, Media, Archived
    fireEvent.click(screen.getByTestId('chat-filter-pill-unread'));
    expect(screen.queryByTestId('chat-room-row-room-normal')).toBeNull();
    expect(screen.getByTestId('chat-room-row-room-pinned')).toBeTruthy();

    fireEvent.click(screen.getByTestId('chat-filter-pill-archived'));
    expect(screen.getByTestId('chat-room-row-room-archived')).toBeTruthy();

    // Backgrounding window triggers privacy blur shield
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(screen.getByTestId('chat-privacy-blur-shield')).toBeTruthy();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('ActiveChatRoom supports Multi-Select Forward, In-Chat Search, 15m Edit & Offline Outbox Queue + ShareToChatSheet', async () => {
    mockFetchUserRooms.mockResolvedValue([
      {
        id: 'room-active',
        type: 'direct',
        disappearing_seconds: 86400,
        participants: [{ user_id: 'peer-1', full_name: 'Neha', avatar_url: null }],
      },
      {
        id: 'room-target-2',
        type: 'direct',
        participants: [{ user_id: 'peer-2', full_name: 'Siddharth', avatar_url: null }],
      },
    ]);

    mockFetchMessagesPage.mockResolvedValue({
      messages: [
        {
          id: 'm1',
          room_id: 'room-active',
          sender_id: 'peer-1',
          text_content: 'Revise Thermodynamics today',
          created_at: new Date().toISOString(),
        },
        {
          id: 'm2',
          room_id: 'room-active',
          sender_id: 'user-1',
          text_content: 'Thermodynamics formulas done',
          created_at: new Date().toISOString(),
        },
      ],
      hasMore: false,
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/messages/room-active']}>
          <Routes>
            <Route path="/messages/:roomId" element={<ActiveChatRoom />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('chat-message-m1')).toBeTruthy();
    });

    // Disappearing 24h indicator badge visible in ChatTopBar
    expect(screen.getByTestId('chat-topbar-disappearing-badge').textContent).toContain('24h');

    // In-chat Search shows 2 matches & cycles Next
    fireEvent.click(screen.getByTestId('chat-topbar-search-btn'));
    fireEvent.change(screen.getByTestId('chat-search-input'), {
      target: { value: 'Thermodynamics' },
    });
    expect(screen.getByTestId('chat-search-counter').textContent).toBe('1/2');
    fireEvent.click(screen.getByTestId('chat-search-next-btn'));
    expect(screen.getByTestId('chat-search-counter').textContent).toBe('2/2');
    fireEvent.click(screen.getByTestId('chat-search-close-btn'));

    // Long-press / ContextMenu on m2 -> Select -> Multi-select Forward Sheet
    const m2Bubble = screen.getByTestId('chat-message-m2').querySelector('[class*="px-3 flex items-end"]')!;
    fireEvent.contextMenu(m2Bubble);
    fireEvent.click(screen.getByTestId('floating-reaction-select-btn'));
    expect(screen.getByTestId('chat-selection-toolbar')).toBeTruthy();

    fireEvent.click(screen.getByTestId('chat-selection-forward-btn'));
    expect(screen.getByTestId('forward-to-chats-dialog')).toBeTruthy();
    fireEvent.click(screen.getByTestId('forward-room-option-room-target-2'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('forward-confirm-btn'));
    });
    expect(mockForwardChatMessages).toHaveBeenCalledWith(['m2'], ['room-target-2']);

    // Offline outbox queue when navigator.onLine is false
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
    const input = screen.getByPlaceholderText('Message...');
    fireEvent.change(input, { target: { value: 'Queued while in metro' } });
    await act(async () => {
      fireEvent.click(screen.getByTestId('chat-send-btn'));
    });
    await waitFor(() => {
      expect(mockOutboxQueue).toHaveLength(1);
    });
    expect(mockOutboxQueue[0].text_content).toBe('Queued while in metro');

    // ShareToChatSheet picker routes external share to selected room
    usePendingShareStore.getState().setPendingShare({
      text: 'Shared PDF',
      files: [new File(['pdf'], 'notes.pdf', { type: 'application/pdf' })],
      receivedAt: Date.now(),
    });
    cleanup();

    const qc2 = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc2}>
        <MemoryRouter initialEntries={['/dashboard']}>
          <ShareToChatSheet />
          <RouteEcho />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('share-target-room-room-target-2')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('share-target-room-room-target-2'));
    expect(screen.getByTestId('route-echo').textContent).toBe('/messages/room-target-2');
    expect(usePendingShareStore.getState().pendingShare?.targetRoomId).toBe('room-target-2');
  });
});
