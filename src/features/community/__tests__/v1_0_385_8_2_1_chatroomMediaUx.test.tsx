/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockShowToast = vi.fn();
const mockCompressImageToWebP = vi.fn();
const mockFetchUserRooms = vi.fn();
const mockGetCachedRooms = vi.fn();
const mockSaveCachedRooms = vi.fn();
const mockGetCachedMessages = vi.fn();
const mockFetchMessages = vi.fn();
const mockFetchRoomById = vi.fn();
const mockMarkMessagesAsRead = vi.fn();
const mockSearchProfiles = vi.fn();
const mockAudioInstances: any[] = [];
let mockRealtimeInsertCallback: ((payload: any) => void) | null = null;
const mockVirtuosoScrollToIndex = vi.fn();

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false },
  registerPlugin: vi.fn(() => ({})),
}));

vi.mock('@codetrix-studio/capacitor-google-auth', () => ({
  GoogleAuth: { initialize: vi.fn(), signIn: vi.fn() },
}));

vi.mock('@capacitor/clipboard', () => ({
  Clipboard: { write: vi.fn().mockResolvedValue(undefined) },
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
    user: {
      id: 'user-1',
      email: 'student@example.com',
      identities: [{ provider: 'email', id: 'id-1' }],
      user_metadata: { full_name: 'Student One', username: 'student_1', email_verified_real: true },
    },
    profile: {
      id: 'user-1',
      full_name: 'Student One',
      username: 'student_1',
      student_id: 'MIND-100001',
      email: 'student@example.com',
      subscription_status: 'free',
    },
    roles: [],
    isAdmin: false,
    refreshProfile: vi.fn().mockResolvedValue(undefined),
    refreshUser: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock('@/features/auth/hooks/useProfileStats', () => ({
  useProfileStats: () => ({
    stats: {
      averageScore: 80,
      quizzesCompleted: 5,
      correctAnswers: 100,
      totalTimeSpentFormatted: '45m',
      weakTopics: [],
    },
    loading: false,
  }),
}));

vi.mock('@/features/quiz/hooks/useQuestionMetadata', () => ({
  useQuestionMetadata: () => ({ metadata: [], loading: false }),
}));

vi.mock('@/features/community/api/chatApi', () => ({
  fetchUserRooms: (...args: any[]) => mockFetchUserRooms(...args),
  fetchRoomById: (...args: any[]) => mockFetchRoomById(...args),
  fetchMessages: (...args: any[]) => mockFetchMessages(...args),
  sendMessage: vi.fn().mockResolvedValue({ id: 'sent-1', created_at: new Date().toISOString() }),
  uploadChatMedia: vi.fn().mockResolvedValue('https://cdn.example.com/photo.webp'),
  markMessagesAsRead: (...args: any[]) => mockMarkMessagesAsRead(...args),
  toggleMessageReaction: vi.fn().mockResolvedValue({ added: true, emoji: '👍' }),
  deleteChatMessage: vi.fn().mockResolvedValue(undefined),
  getTotalUnreadCount: (rooms: any[]) =>
    Array.isArray(rooms)
      ? rooms.reduce((sum, r) => sum + Math.max(0, Number(r?.unread_count ?? 0)), 0)
      : 0,
}));

vi.mock('@/features/community/services/chatCacheService', () => ({
  chatCacheService: {
    getCachedRooms: (...args: any[]) => mockGetCachedRooms(...args),
    saveCachedRooms: (...args: any[]) => mockSaveCachedRooms(...args),
    getCachedMessages: (...args: any[]) => mockGetCachedMessages(...args),
    saveCachedMessages: vi.fn().mockResolvedValue(undefined),
    upsertCachedMessage: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/features/community/api/communityApi', () => ({
  searchProfiles: (...args: any[]) => mockSearchProfiles(...args),
  getOrCreateChatRoom: vi.fn().mockResolvedValue('room-new-1'),
  checkBlockStatus: vi.fn().mockResolvedValue({ isBlockedBy: false, hasBlocked: false }),
  blockUser: vi.fn().mockResolvedValue(undefined),
  unblockUser: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/features/community/api/reportsApi', () => ({
  submitReport: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/features/community/utils/mediaCompression', () => ({
  compressImageToWebP: (...args: any[]) => mockCompressImageToWebP(...args),
}));

vi.mock('@/features/community/hooks/useSocialRealtime', () => ({
  useSocialRealtime: () => ({
    isOtherUserTyping: false,
    sendTypingStatus: vi.fn(),
    broadcastReceipt: vi.fn(),
  }),
}));

vi.mock('@/lib/supabase', () => {
  const channelObj = {
    on: vi.fn((_type: any, _filter: any, cb: any) => {
      mockRealtimeInsertCallback = cb;
      return channelObj;
    }),
    subscribe: vi.fn(() => channelObj),
  };
  return {
    supabase: {
      channel: vi.fn(() => channelObj),
      removeChannel: vi.fn(),
      auth: { updateUser: vi.fn().mockResolvedValue({ error: null }) },
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      })),
    },
  };
});

vi.mock('react-virtuoso', () => ({
  Virtuoso: React.forwardRef(({ data, itemContent, atBottomStateChange }: any, ref: any) => {
    React.useImperativeHandle(ref, () => ({
      scrollToIndex: mockVirtuosoScrollToIndex,
    }));
    React.useEffect(() => {
      atBottomStateChange?.(true);
    }, []);
    return (
      <div data-testid="mock-virtuoso">
        <button
          type="button"
          data-testid="mock-scroll-up-trigger"
          onClick={() => atBottomStateChange?.(false)}
        >
          Simulate Scroll Up
        </button>
        {(data || []).map((item: any, idx: number) => (
          <div key={item.id || idx}>{itemContent(idx, item)}</div>
        ))}
      </div>
    );
  }),
}));

vi.mock('framer-motion', () => ({
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useReducedMotion: () => true,
  motion: {
    div: ({ children, initial, animate, exit, transition, ...rest }: any) => (
      <div {...rest}>{children}</div>
    ),
    button: ({ children, initial, animate, exit, transition, ...rest }: any) => (
      <button {...rest}>{children}</button>
    ),
    img: ({ initial, animate, exit, transition, ...rest }: any) => <img {...rest} />,
  },
}));

import ProfilePage from '@/features/auth/components/ProfilePage';
import { SidePanel } from '@/layouts/SidePanel';
import { ChatRooms } from '@/features/community/pages/ChatRooms';
import { ActiveChatRoom } from '@/features/community/pages/ActiveChatRoom';
import { ChatInputBar } from '@/features/community/components/chat/ChatInputBar';
import { MediaLightbox } from '@/features/community/components/chat/MediaLightbox';
import { AttachmentBottomSheet } from '@/features/community/components/chat/AttachmentBottomSheet';
import { NewChatModal } from '@/features/community/components/chat/NewChatModal';
import { FloatingReactionPill } from '@/features/community/components/chat/FloatingReactionPill';
import { VoiceNotePlayer } from '@/features/community/components/chat/VoiceNotePlayer';
import { ChatMessageItem } from '@/features/community/pages/ChatMessageItem';
import { dismissTopmostOverlay } from '@/hooks/useHardwareBackButton';
import { ROUTES } from '@/config/routes';

const LocationProbe: React.FC = () => {
  const loc = useLocation();
  return (
    <div data-testid="route-probe">
      {loc.pathname}::{JSON.stringify(loc.state || null)}
    </div>
  );
};

describe('v1.0.385.8.2.1 WhatsApp-Parity Chatroom, MediaLightbox & Profile Inbox Bridge', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalAudio = globalThis.Audio;

  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioInstances.length = 0;
    mockRealtimeInsertCallback = null;

    let urlSeq = 0;
    URL.createObjectURL = vi.fn(() => `blob:mock-preview-${++urlSeq}`);
    URL.revokeObjectURL = vi.fn();

    globalThis.Audio = vi.fn(function MockAudio(src: string) {
      const instance = {
        src,
        duration: 42,
        currentTime: 0,
        playbackRate: 1,
        paused: true,
        play: vi.fn().mockResolvedValue(undefined),
        pause: vi.fn(),
        onloadedmetadata: null as null | (() => void),
        ontimeupdate: null as null | (() => void),
        onended: null as null | (() => void),
      };
      mockAudioInstances.push(instance);
      return instance;
    }) as any;

    mockGetCachedRooms.mockResolvedValue([]);
    mockSaveCachedRooms.mockResolvedValue(undefined);
    mockGetCachedMessages.mockResolvedValue([]);
    mockMarkMessagesAsRead.mockResolvedValue(undefined);
    mockSearchProfiles.mockResolvedValue([]);

    mockFetchUserRooms.mockResolvedValue([
      {
        id: 'room-1',
        type: 'direct',
        created_at: '2026-11-29T10:00:00Z',
        updated_at: '2026-11-29T10:05:00Z',
        last_message: '📷 Polity Notes',
        last_message_created_at: '2026-11-29T10:05:00Z',
        last_message_sender_id: 'peer-1',
        last_message_status: 'delivered',
        unread_count: 3,
        participants: [
          { user_id: 'user-1', username: 'student_1', full_name: 'Student One', avatar_url: null },
          { user_id: 'peer-1', username: 'ananya_ssc', full_name: 'Ananya Verma', avatar_url: null },
        ],
      },
      {
        id: 'room-2',
        type: 'direct',
        created_at: '2026-11-29T08:00:00Z',
        updated_at: '2026-11-29T08:05:00Z',
        last_message: 'See you at revision',
        last_message_created_at: '2026-11-29T08:05:00Z',
        last_message_sender_id: 'user-1',
        last_message_status: 'read',
        unread_count: 0,
        participants: [
          { user_id: 'user-1', username: 'student_1', full_name: 'Student One', avatar_url: null },
          { user_id: 'peer-2', username: 'rohit_bpsc', full_name: 'Rohit Kumar', avatar_url: null },
        ],
      },
    ]);

    mockFetchRoomById.mockResolvedValue({
      id: 'room-1',
      type: 'direct',
      created_at: '2026-11-29T10:00:00Z',
      updated_at: '2026-11-29T10:05:00Z',
      participants: [
        { user_id: 'user-1', username: 'student_1', full_name: 'Student One', avatar_url: null },
        { user_id: 'peer-1', username: 'ananya_ssc', full_name: 'Ananya Verma', avatar_url: null },
      ],
    });

    mockFetchMessages.mockResolvedValue([
      {
        id: 'm1',
        room_id: 'room-1',
        sender_id: 'peer-1',
        text_content: 'Check https://mindflow.app/notes for notes.',
        created_at: '2026-11-29T10:00:00Z',
        status: 'read',
      },
      {
        id: 'm2',
        room_id: 'room-1',
        sender_id: 'peer-1',
        text_content: 'First chart',
        media_url: 'https://cdn.example.com/1.webp',
        media_type: 'image',
        created_at: '2026-11-29T10:00:30Z',
        status: 'read',
      },
      {
        id: 'm3',
        room_id: 'room-1',
        sender_id: 'user-1',
        text_content: 'Second chart',
        media_url: 'https://cdn.example.com/2.webp',
        media_type: 'image',
        created_at: '2026-11-29T10:02:00Z',
        status: 'delivered',
      },
    ]);

    mockCompressImageToWebP.mockImplementation(async (file: File) => ({
      file: new Blob(['webp'], { type: 'image/webp' }),
      previewUrl: URL.createObjectURL(file),
      width: 800,
      height: 600,
    }));
  });

  afterEach(() => {
    cleanup();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    globalThis.Audio = originalAudio;
  });

  it('ProfilePage displays Messages row & header button with live unread count and navigates with returnTo=/profile', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[ROUTES.PROFILE.ROOT]}>
          <Routes>
            <Route path={ROUTES.PROFILE.ROOT} element={<ProfilePage onNavigateToSettings={vi.fn()} />} />
            <Route path={ROUTES.MESSAGES} element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('profile-messages-unread-badge').textContent).toBe('3');
      expect(screen.getByTestId('profile-header-messages-badge').textContent).toBe('3');
    });

    fireEvent.click(screen.getByTestId('profile-messages-row'));
    await waitFor(() => {
      expect(screen.getByTestId('route-probe').textContent).toContain('/messages::{"returnTo":"/profile"}');
    });
  });

  it('SidePanel includes Messages shortcut without requiring QueryClientProvider and separates active state from /community', async () => {
    mockGetCachedRooms.mockResolvedValue([{ id: 'r1', unread_count: 4 }]);
    render(
      <MemoryRouter initialEntries={[ROUTES.MESSAGES]}>
        <SidePanel isOpen={true} onClose={vi.fn()} onTabChange={vi.fn()} />
      </MemoryRouter>
    );

    const messagesBtn = screen.getByRole('button', { name: /Messages/i });
    const communityBtn = screen.getByRole('button', { name: /Community & Social/i });
    expect(messagesBtn.getAttribute('aria-current')).toBe('page');
    expect(communityBtn.getAttribute('aria-current')).toBeNull();

    await waitFor(() => {
      expect(screen.getByTestId('sidepanel-messages-badge').textContent).toBe('4');
    });
  });

  it('ChatRooms filters by @username, shows unread badges & real ticks, and honors returnTo back to /profile', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[{ pathname: ROUTES.MESSAGES, state: { returnTo: ROUTES.PROFILE.ROOT } }]}>
          <Routes>
            <Route path={ROUTES.MESSAGES} element={<ChatRooms />} />
            <Route path={ROUTES.PROFILE.ROOT} element={<LocationProbe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('chat-room-row-room-1')).toBeTruthy();
      expect(screen.getByTestId('chat-room-unread-room-1').textContent).toBe('3');
      expect(screen.getByLabelText('Read')).toBeTruthy();
    });

    // Search by @username
    fireEvent.click(screen.getByLabelText('Search conversations'));
    fireEvent.change(screen.getByPlaceholderText(/Search name, @username/i), {
      target: { value: '@rohit_bpsc' },
    });
    expect(screen.queryByTestId('chat-room-row-room-1')).toBeNull();
    expect(screen.getByTestId('chat-room-row-room-2')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Close search'));
    fireEvent.click(screen.getByTestId('chat-inbox-back-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('route-probe').textContent).toContain('/profile::');
    });
  });

  it('MediaLightbox supports gallery swipe/prev-next, zoom/reset, caption, and closes via dismissTopmostOverlay (Android HW Back)', () => {
    const onClose = vi.fn();
    const items = [
      { id: 'i1', url: 'https://cdn.example.com/1.webp', senderName: 'Ananya', timestamp: '10:00 AM', caption: 'Polity Notes' },
      { id: 'i2', url: 'https://cdn.example.com/2.webp', senderName: 'You', timestamp: '10:02 AM', caption: 'History Map' },
    ];

    render(<MediaLightbox isOpen={true} onClose={onClose} items={items} initialIndex={0} />);

    expect(screen.getByTestId('media-lightbox-dialog').hasAttribute('open')).toBe(true);
    expect(screen.getByTestId('media-lightbox-counter').textContent).toBe('1 of 2');
    expect(screen.getByTestId('media-lightbox-caption').textContent).toBe('Polity Notes');

    // Navigate via next button & swipe left
    fireEvent.click(screen.getByTestId('media-lightbox-next'));
    expect(screen.getByTestId('media-lightbox-counter').textContent).toBe('2 of 2');
    expect(screen.getByTestId('media-lightbox-caption').textContent).toBe('History Map');

    const stage = screen.getByTestId('media-lightbox-stage');
    fireEvent.touchStart(stage, { touches: [{ clientX: 250, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 350, clientY: 202 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 350, clientY: 202 }] });
    expect(screen.getByTestId('media-lightbox-counter').textContent).toBe('1 of 2');

    // Zoom in & reset
    fireEvent.click(screen.getByTestId('media-lightbox-zoom-in'));
    expect(Number(screen.getByTestId('media-lightbox-image').getAttribute('data-zoom-scale'))).toBe(1.5);
    fireEvent.click(screen.getByTestId('media-lightbox-zoom-reset'));
    expect(Number(screen.getByTestId('media-lightbox-image').getAttribute('data-zoom-scale'))).toBe(1);

    // Swipe down at 1x closes lightbox
    fireEvent.touchStart(stage, { touches: [{ clientX: 200, clientY: 120 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 202, clientY: 260 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 202, clientY: 260 }] });
    expect(onClose).toHaveBeenCalledTimes(1);

    // Android Hardware Back closes ONLY the NativeDialog lightbox
    const handled = dismissTopmostOverlay(document);
    expect(handled).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('AttachmentBottomSheet, NewChatModal, and FloatingReactionPill all dismiss via dismissTopmostOverlay', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const closeSheet = vi.fn();
    const closeNewChat = vi.fn();
    const closeReaction = vi.fn();

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <AttachmentBottomSheet
            isOpen={true}
            onClose={closeSheet}
            onPickImage={vi.fn()}
            onPickCamera={vi.fn()}
            onPickDocument={vi.fn()}
            onComingSoon={vi.fn()}
          />
          <NewChatModal isOpen={true} onClose={closeNewChat} />
          <FloatingReactionPill
            isOpen={true}
            onClose={closeReaction}
            onReact={vi.fn()}
            onReply={vi.fn()}
            isMine={true}
          />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(dismissTopmostOverlay(document)).toBe(true);
    expect(closeReaction).toHaveBeenCalledTimes(1);
    expect(dismissTopmostOverlay(document)).toBe(true);
    expect(closeNewChat).toHaveBeenCalledTimes(1);
    expect(dismissTopmostOverlay(document)).toBe(true);
    expect(closeSheet).toHaveBeenCalledTimes(1);
  });

  it('ChatInputBar fixes (!hasText || isUploading) guard, supports 10-photo multi-select + caption, and revokes ObjectURLs', async () => {
    const onSend = vi.fn();
    const onUploadMediaBatch = vi.fn().mockResolvedValue(true);

    const { rerender, unmount } = render(
      <ChatInputBar
        onSend={onSend}
        onUploadMedia={vi.fn()}
        onUploadMediaBatch={onUploadMediaBatch}
        onTyping={vi.fn()}
        isUploading={true}
        replyingTo={null}
        onDismissReply={vi.fn()}
      />
    );

    // Guard check: empty text with isUploading=true must NOT submit
    const textarea = screen.getByPlaceholderText('Message...');
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    expect(onSend).not.toHaveBeenCalled();

    rerender(
      <ChatInputBar
        onSend={onSend}
        onUploadMedia={vi.fn()}
        onUploadMediaBatch={onUploadMediaBatch}
        onTyping={vi.fn()}
        isUploading={false}
        replyingTo={null}
        onDismissReply={vi.fn()}
      />
    );

    const galleryInput = screen.getByTestId('chat-gallery-input') as HTMLInputElement;
    const cameraInput = screen.getByTestId('chat-camera-input') as HTMLInputElement;
    expect(galleryInput.multiple).toBe(true);
    expect(cameraInput.getAttribute('capture')).toBe('environment');

    const files = Array.from({ length: 12 }, (_, idx) =>
      new File([`img-${idx}`], `photo-${idx + 1}.jpg`, { type: 'image/jpeg' })
    );
    fireEvent.change(galleryInput, { target: { files } });

    await waitFor(() => {
      expect(screen.getByTestId('multi-photo-composer-dialog').hasAttribute('open')).toBe(true);
      expect(screen.getByTestId('multi-photo-counter').textContent).toBe('1 of 10');
    });

    fireEvent.change(screen.getByTestId('multi-photo-caption-input'), {
      target: { value: 'BPSC Polity Revision' },
    });

    fireEvent.click(screen.getByTestId('multi-photo-send-btn'));
    await waitFor(() => {
      expect(onUploadMediaBatch).toHaveBeenCalledTimes(1);
    });
    const sentItems = onUploadMediaBatch.mock.calls[0][0];
    expect(sentItems).toHaveLength(10);
    expect(sentItems[0].caption).toBe('BPSC Polity Revision');
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(10);

    unmount();
  });

  it('VoiceNotePlayer does not recreate Audio when onloadedmetadata sets totalDuration', () => {
    render(<VoiceNotePlayer audioUrl="https://cdn.example.com/voice.webm" duration={0} isMine={true} />);
    expect(mockAudioInstances).toHaveLength(1);

    mockAudioInstances[0].onloadedmetadata?.();
    expect(mockAudioInstances).toHaveLength(1);
  });

  it('ChatMessageItem uses useNotificationStore on Copy, groups consecutive bubbles, and linkifies URLs safely', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });

    render(
      <ChatMessageItem
        msg={{
          id: 'm-link',
          room_id: 'room-1',
          sender_id: 'peer-1',
          text_content: 'Open https://mindflow.app/test now.',
          created_at: '2026-11-29T10:00:30Z',
          status: 'read',
        }}
        isMine={false}
        showTimeSeparator={false}
        isGroupedWithPrev={true}
        showTail={false}
      />
    );

    const anchor = screen.getByRole('link', { name: 'https://mindflow.app/test' });
    expect(anchor.getAttribute('rel')).toBe('noopener noreferrer');
    const messageEl = screen.getByTestId('chat-message-m-link');
    expect(messageEl.getAttribute('data-grouped')).toBe('true');

    // Long press / context menu opens FloatingReactionPill with Copy button
    fireEvent.contextMenu(messageEl.querySelector('.px-3')!);
    const copyBtn = await screen.findByRole('button', { name: 'Copy' });
    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(mockShowToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'success', title: 'Copied' })
      );
    });
  });

  it('ActiveChatRoom prevents forced scroll when scrolled up and badges the Scroll-to-Bottom FAB', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/messages/room-1']}>
          <Routes>
            <Route path={ROUTES.MESSAGES_ROOM(':roomId')} element={<ActiveChatRoom />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('mock-virtuoso')).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId('mock-scroll-up-trigger'));
    expect(screen.getByTestId('chat-scroll-to-bottom-btn')).toBeTruthy();

    mockVirtuosoScrollToIndex.mockClear();
    mockRealtimeInsertCallback?.({
      eventType: 'INSERT',
      new: {
        id: 'm-rt-1',
        room_id: 'room-1',
        sender_id: 'peer-1',
        text_content: 'New realtime note',
        created_at: '2026-11-29T10:05:00Z',
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId('chat-scroll-unread-badge').textContent).toBe('1');
    });
    expect(mockVirtuosoScrollToIndex).not.toHaveBeenCalled();

    // Opening a photo opens MediaLightbox with full room gallery
    fireEvent.click(screen.getByTestId('chat-image-btn-m2'));
    await waitFor(() => {
      expect(screen.getByTestId('media-lightbox-dialog').hasAttribute('open')).toBe(true);
      expect(screen.getByTestId('media-lightbox-counter').textContent).toBe('1 of 2');
    });
  });
});
