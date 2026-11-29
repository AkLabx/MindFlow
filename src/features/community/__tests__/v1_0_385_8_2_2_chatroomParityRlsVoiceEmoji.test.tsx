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
const mockDeleteForMe = vi.fn();
const mockDeleteForEveryone = vi.fn();
const mockToggleReaction = vi.fn();
const mockFetchUserProfile = vi.fn();
const mockFetchUserPosts = vi.fn();
const mockFetchSharedRoomMedia = vi.fn();
const mockVirtuosoScrollToIndex = vi.fn();

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => false },
  registerPlugin: vi.fn(() => ({})),
}));

vi.mock('@codetrix-studio/capacitor-google-auth', () => ({
  GoogleAuth: { initialize: vi.fn(), signIn: vi.fn() },
}));

vi.mock('@capacitor/haptics', () => ({
  Haptics: { impact: vi.fn(), notification: vi.fn(), vibrate: vi.fn(), selectionChanged: vi.fn() },
  ImpactStyle: { Light: 'LIGHT', Medium: 'MEDIUM', Heavy: 'HEAVY' },
  NotificationType: { Success: 'SUCCESS', Warning: 'WARNING', Error: 'ERROR' },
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

vi.mock('@/features/quiz/context/QuizContext', () => ({
  useQuizContext: () => ({ isReviewMode: false }),
}));

vi.mock('@/stores/useSettingsStore', () => ({
  useSettingsStore: () => ({ isDarkMode: false, toggleDarkMode: vi.fn() }),
}));

vi.mock('@/stores/useLayoutStore', () => ({
  useLayoutStore: () => ({ hideGlobalFooter: false, hideGlobalHeader: false }),
}));

vi.mock('@/stores/useDebugStore', () => {
  const useDebugStore: any = () => ({
    isOpen: false,
    events: [],
    toggleOpen: vi.fn(),
    clearEvents: vi.fn(),
  });
  useDebugStore.getState = () => ({ logEvent: vi.fn() });
  return { useDebugStore };
});

vi.mock('@/stores/usePresenceStore', () => ({
  usePresenceStore: (selector: any) =>
    selector({
      isUserOnline: () => true,
    }),
}));

vi.mock('@/features/notifications/components/NotificationBell', () => ({
  NotificationBell: () => <div data-testid="notification-bell" />,
}));

vi.mock('@/layouts/SidePanel', () => ({
  SidePanel: () => null,
}));

vi.mock('@/features/community/api/chatApi', () => ({
  CHAT_MAX_FILE_SIZE_BYTES: 25 * 1024 * 1024,
  DELETE_FOR_EVERYONE_WINDOW_MS: 60 * 60 * 60 * 1000,
  normalizeBaseMimeType: (m?: string | null) => (m ? m.split(';')[0].trim().toLowerCase() : ''),
  getExtensionForMime: (m?: string | null, fb = 'webm') => {
    if (!m) return fb;
    if (m.includes('mp4')) return 'm4a';
    if (m.includes('ogg')) return 'ogg';
    if (m.includes('webm')) return 'webm';
    return fb;
  },
  validateChatUploadFile: (file: File | Blob, mime?: string | null) => {
    if (file.size > 25 * 1024 * 1024) return { ok: false, error: 'File exceeds 25 MB' };
    return { ok: true, mimeType: mime || file.type || 'application/octet-stream' };
  },
  fetchUserRooms: (...args: any[]) => mockFetchUserRooms(...args),
  fetchRoomById: (...args: any[]) => mockFetchRoomById(...args),
  fetchMessages: (...args: any[]) =>
    mockFetchMessagesPage(...args).then((r: any) => r?.messages || r || []),
  fetchMessagesPage: (...args: any[]) => mockFetchMessagesPage(...args),
  fetchSharedRoomMedia: (...args: any[]) => mockFetchSharedRoomMedia(...args),
  sendMessage: (...args: any[]) => mockSendMessage(...args),
  uploadChatMedia: (...args: any[]) => mockUploadChatMedia(...args),
  markMessagesAsRead: (...args: any[]) => mockMarkMessagesAsRead(...args),
  markRoomMessagesDelivered: vi.fn().mockResolvedValue(undefined),
  toggleMessageReaction: (...args: any[]) => mockToggleReaction(...args),
  deleteChatMessageForMe: (...args: any[]) => mockDeleteForMe(...args),
  deleteChatMessageForEveryone: (...args: any[]) => mockDeleteForEveryone(...args),
  deleteChatMessage: (...args: any[]) => mockDeleteForEveryone(...args),
  getTotalUnreadCount: (rooms: any[]) =>
    Array.isArray(rooms)
      ? rooms.reduce((sum, r) => sum + Math.max(0, Number(r?.unread_count ?? 0)), 0)
      : 0,
}));

vi.mock('@/features/community/api/communityApi', () => ({
  fetchUserProfile: (...args: any[]) => mockFetchUserProfile(...args),
  fetchUserPosts: (...args: any[]) => mockFetchUserPosts(...args),
  toggleFollow: vi.fn().mockResolvedValue(undefined),
  getOrCreateChatRoom: vi.fn().mockResolvedValue('room-1'),
  checkBlockStatus: vi.fn().mockResolvedValue({ isBlockedBy: false, hasBlocked: false }),
  blockUser: vi.fn().mockResolvedValue(undefined),
  unblockUser: vi.fn().mockResolvedValue(undefined),
  searchProfiles: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/features/community/api/reportsApi', () => ({
  submitReport: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/features/community/utils/mediaCompression', () => ({
  compressImageToWebP: async (file: File) => ({
    file: new Blob(['webp'], { type: 'image/webp' }),
    previewUrl: URL.createObjectURL(file),
    width: 800,
    height: 600,
  }),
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
    on: vi.fn(() => channelObj),
    subscribe: vi.fn(() => channelObj),
  };
  return {
    supabase: {
      channel: vi.fn(() => channelObj),
      removeChannel: vi.fn(),
      auth: { updateUser: vi.fn().mockResolvedValue({ error: null }) },
    },
  };
});

vi.mock('react-virtuoso', () => ({
  Virtuoso: React.forwardRef(
    ({ data, itemContent, atBottomStateChange, components }: any, ref: any) => {
      React.useImperativeHandle(ref, () => ({
        scrollToIndex: mockVirtuosoScrollToIndex,
      }));
      React.useEffect(() => {
        atBottomStateChange?.(true);
      }, []);
      return (
        <div data-testid="mock-virtuoso">
          {components?.Header ? <components.Header /> : null}
          {(data || []).map((item: any, idx: number) => (
            <div key={item.key || idx}>{itemContent(idx, item)}</div>
          ))}
        </div>
      );
    }
  ),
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

import { MainLayout } from '@/layouts/MainLayout';
import { UserProfile } from '@/features/community/pages/UserProfile';
import { ActiveChatRoom } from '@/features/community/pages/ActiveChatRoom';
import { ChatRooms } from '@/features/community/pages/ChatRooms';
import { MediaLightbox } from '@/features/community/components/chat/MediaLightbox';
import { AttachmentBottomSheet } from '@/features/community/components/chat/AttachmentBottomSheet';
import { VoiceNotePlayer } from '@/features/community/components/chat/VoiceNotePlayer';
import { ChatInputBar } from '@/features/community/components/chat/ChatInputBar';
import { ChatMessageItem } from '@/features/community/pages/ChatMessageItem';
import { chatCacheService } from '@/features/community/services/chatCacheService';
import { ROUTES } from '@/config/routes';

const LocationProbe: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="route-probe">{loc.pathname}</div>;
};

describe('v1.0.385.8.2.2 Chatroom Parity, 3-Slide Lightbox, /u/ Profile, Albums, Delete & Voice Notes UI', () => {
  const origMediaDevices = navigator.mediaDevices;
  const origMediaRecorder = globalThis.MediaRecorder;
  const origCreateObjectURL = URL.createObjectURL;
  const origRevokeObjectURL = URL.revokeObjectURL;
  const origAudio = globalThis.Audio;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();

    let seq = 0;
    URL.createObjectURL = vi.fn(() => `blob:mock-${++seq}`);
    URL.revokeObjectURL = vi.fn();

    globalThis.Audio = vi.fn(function MockAudio(src: string) {
      return {
        src,
        duration: 12,
        currentTime: 0,
        playbackRate: 1,
        play: vi.fn().mockResolvedValue(undefined),
        pause: vi.fn(),
        onloadedmetadata: null,
        ontimeupdate: null,
        onended: null,
      };
    }) as any;

    mockUploadChatMedia.mockResolvedValue('https://cdn.example.com/uploaded.webp');
    mockSendMessage.mockImplementation(async (payload: any) => ({
      id: `sent-${Math.random().toString(36).slice(2, 7)}`,
      ...payload,
      created_at: new Date().toISOString(),
    }));
    mockMarkMessagesAsRead.mockResolvedValue(undefined);
    mockDeleteForMe.mockResolvedValue(undefined);
    mockDeleteForEveryone.mockResolvedValue(undefined);
    mockToggleReaction.mockResolvedValue({ added: true, emoji: '❤️' });

    mockFetchUserRooms.mockResolvedValue([
      {
        id: 'room-1',
        type: 'direct',
        created_at: '2026-11-29T09:00:00Z',
        updated_at: '2026-11-29T10:00:00Z',
        last_message: 'Hello!',
        last_message_created_at: '2026-11-29T10:00:00Z',
        last_message_sender_id: 'peer-1',
        last_message_status: 'delivered',
        unread_count: 6,
        participants: [
          { user_id: 'user-1', username: 'student_1', full_name: 'Student One', avatar_url: null },
          { user_id: 'peer-1', username: 'ananya_ssc', full_name: 'Ananya Verma', avatar_url: null },
        ],
      },
    ]);
    mockFetchRoomById.mockResolvedValue({
      id: 'room-1',
      type: 'direct',
      created_at: '2026-11-29T09:00:00Z',
      updated_at: '2026-11-29T10:00:00Z',
      participants: [
        { user_id: 'user-1', username: 'student_1', full_name: 'Student One', avatar_url: null },
        { user_id: 'peer-1', username: 'ananya_ssc', full_name: 'Ananya Verma', avatar_url: null },
      ],
    });
    mockFetchUserProfile.mockResolvedValue({
      id: 'peer-1',
      username: 'ananya_ssc',
      full_name: 'Ananya Verma',
      avatar_url: null,
      followers_count: 14,
      following_count: 8,
      is_following: false,
    });
    mockFetchUserPosts.mockResolvedValue([
      { id: 'post-1', user_id: 'peer-1', content: 'Polity Short Note', type: 'text', media_url: null },
    ]);
    mockFetchSharedRoomMedia.mockResolvedValue({
      roomId: 'room-1',
      imageCount: 2,
      images: [
        { id: 'img-1', url: 'https://cdn.example.com/s1.webp', created_at: '2026-11-29T09:30:00Z' },
        { id: 'img-2', url: 'https://cdn.example.com/s2.webp', created_at: '2026-11-29T09:31:00Z' },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'mediaDevices', { value: origMediaDevices, configurable: true });
    globalThis.MediaRecorder = origMediaRecorder;
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    globalThis.Audio = origAudio;
  });

  it('MediaLightbox uses a 3-panel carousel track with directional slide metadata (next enters from right, prev from left)', () => {
    const items = [
      { id: 'p1', url: 'https://cdn.example.com/1.webp', senderName: 'Ananya', caption: 'Photo 1' },
      { id: 'p2', url: 'https://cdn.example.com/2.webp', senderName: 'Ananya', caption: 'Photo 2' },
      { id: 'p3', url: 'https://cdn.example.com/3.webp', senderName: 'Ananya', caption: 'Photo 3' },
    ];
    render(<MediaLightbox isOpen={true} onClose={vi.fn()} items={items} initialIndex={1} />);

    expect(screen.getByTestId('media-lightbox-slide-prev')).toBeTruthy();
    expect(screen.getByTestId('media-lightbox-slide-current')).toBeTruthy();
    expect(screen.getByTestId('media-lightbox-slide-next')).toBeTruthy();

    const stage = screen.getByTestId('media-lightbox-stage');
    // Swipe finger left -> advances to 3 of 3 with direction="next"
    fireEvent.touchStart(stage, { touches: [{ clientX: 300, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 180, clientY: 202 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 180, clientY: 202 }] });

    expect(screen.getByTestId('media-lightbox-counter').textContent).toBe('3 of 3');
    expect(screen.getByTestId('media-lightbox-track').getAttribute('data-slide-direction')).toBe('next');

    // Swipe finger right -> goes back to 2 of 3 with direction="prev"
    fireEvent.touchStart(stage, { touches: [{ clientX: 150, clientY: 200 }] });
    fireEvent.touchMove(stage, { touches: [{ clientX: 280, clientY: 202 }] });
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 280, clientY: 202 }] });

    expect(screen.getByTestId('media-lightbox-counter').textContent).toBe('2 of 3');
    expect(screen.getByTestId('media-lightbox-track').getAttribute('data-slide-direction')).toBe('prev');
  });

  it('MainLayout hides global header on /u/:username and UserProfile renders DedicatedPageHeader, dark-mode contrast, returnTo back & shared media', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter
          initialEntries={[{ pathname: '/u/ananya_ssc', state: { returnTo: '/messages/room-1' } }]}
        >
          <MainLayout activeTab="community" onTabChange={vi.fn()} onOpenSettings={vi.fn()}>
            <Routes>
              <Route path="/u/:username" element={<UserProfile />} />
              <Route path="/messages/:roomId" element={<LocationProbe />} />
            </Routes>
          </MainLayout>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('user-profile-page')).toBeTruthy();
    });

    // Global MindFlow header MUST be suppressed on /u/:username
    expect(screen.queryByTestId('main-layout-header')).toBeNull();
    expect(screen.getByTestId('dedicated-page-header')).toBeTruthy();
    expect(screen.getByTestId('user-profile-page').className).toContain('dark:bg-slate-950');

    // Follow button has crisp white text on indigo bg (never dark text on blue)
    const followBtn = screen.getByRole('button', { name: /Follow/i });
    expect(followBtn.className).toContain('bg-indigo-600');
    expect(followBtn.className).toContain('text-white');

    // Shared Chat Media count displays cleanly
    await waitFor(() => {
      expect(screen.getByTestId('user-profile-shared-media')).toBeTruthy();
      expect(screen.getByTestId('user-profile-shared-media').textContent).toContain('2');
    });

    // DedicatedPageHeader back returns deterministically to /messages/room-1 (zero navigate(-1))
    fireEvent.click(screen.getByLabelText('Go back'));
    await waitFor(() => {
      expect(screen.getByTestId('route-probe').textContent).toBe('/messages/room-1');
    });
  });

  it('ActiveChatRoom clears unread count via RPC, renders 6-photo WhatsApp album (+2 overlay), opens Lightbox at tapped index, and supports Delete for Me vs Everyone', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const nowIso = new Date().toISOString();
    const albumMsgs = Array.from({ length: 6 }, (_, i) => ({
      id: `alb-${i + 1}`,
      room_id: 'room-1',
      sender_id: 'user-1',
      text_content: i === 0 ? 'BPSC Notes Batch' : '',
      media_type: 'image',
      media_url: `https://cdn.example.com/alb-${i + 1}.webp`,
      batch_id: 'batch-uuid-1',
      created_at: nowIso,
      status: 'delivered',
    }));
    const peerUnreadMsg = {
      id: 'peer-unread-1',
      room_id: 'room-1',
      sender_id: 'peer-1',
      text_content: 'Did you solve question 42?',
      created_at: nowIso,
      read_at: null,
      status: 'delivered',
    };

    mockFetchMessagesPage.mockResolvedValue({
      messages: [...albumMsgs, peerUnreadMsg],
      hasMore: true,
    });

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
      expect(screen.getByTestId('chat-album-grid-alb-1')).toBeTruthy();
    });

    // Unread RPC invoked & unread banner shown
    expect(mockMarkMessagesAsRead).toHaveBeenCalledWith('room-1', ['peer-unread-1']);
    expect(screen.getByTestId('chat-unread-divider')).toBeTruthy();
    expect(screen.getByTestId('chat-load-older-btn')).toBeTruthy();

    // 6-photo album renders 2x2 with +2 overlay on tile 4
    expect(screen.getByTestId('chat-album-grid-alb-1').getAttribute('data-album-count')).toBe('6');
    expect(screen.getByTestId('chat-album-more-overlay').textContent).toBe('+2');

    // Tapping tile 3 opens MediaLightbox directly at "3 of 6"
    fireEvent.click(screen.getByTestId('chat-image-btn-alb-3'));
    await waitFor(() => {
      expect(screen.getByTestId('media-lightbox-counter').textContent).toBe('3 of 6');
    });
    fireEvent.click(screen.getByLabelText('Close media viewer'));

    // Peer message delete shows ONLY Delete for me + Cancel
    const peerBubble = screen.getByTestId('chat-message-peer-unread-1').querySelector('.select-text')!;
    fireEvent.contextMenu(peerBubble);
    fireEvent.click(await screen.findByTestId('floating-reaction-delete-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('chat-delete-dialog').hasAttribute('open')).toBe(true);
    });
    expect(screen.queryByTestId('chat-delete-for-everyone-btn')).toBeNull();
    expect(screen.getByTestId('chat-delete-for-me-btn')).toBeTruthy();

    fireEvent.click(screen.getByTestId('chat-delete-for-me-btn'));
    await waitFor(() => {
      expect(mockDeleteForMe).toHaveBeenCalledWith('peer-unread-1');
    });

    // Own recent album delete shows BOTH Delete for everyone & Delete for me
    const ownBubble = screen.getByTestId('chat-message-alb-1').querySelector('.select-text')!;
    fireEvent.contextMenu(ownBubble);
    fireEvent.click(await screen.findByTestId('floating-reaction-delete-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('chat-delete-for-everyone-btn')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId('chat-delete-for-everyone-btn'));
    await waitFor(() => {
      expect(mockDeleteForEveryone).toHaveBeenCalledTimes(6);
    });
  });

  it('AttachmentBottomSheet uses valid w-14 h-14 icon tiles and VoiceNotePlayer uses w-5 h-5 badge', () => {
    render(
      <>
        <AttachmentBottomSheet
          isOpen={true}
          onClose={vi.fn()}
          onPickImage={vi.fn()}
          onPickCamera={vi.fn()}
          onPickDocument={vi.fn()}
          onComingSoon={vi.fn()}
        />
        <VoiceNotePlayer audioUrl="https://cdn.example.com/v.webm" duration={12} isMine={true} />
      </>
    );

    const galleryTile = screen.getByTestId('attachment-tile-box-gallery');
    expect(galleryTile.className).toContain('w-14');
    expect(galleryTile.className).toContain('h-14');
    expect(galleryTile.className).not.toContain('w-13');

    const micBadge = screen.getByTestId('voice-note-mic-badge');
    expect(micBadge.className).toContain('w-5');
    expect(micBadge.className).toContain('h-5');
    expect(micBadge.className).not.toContain('w-4.5');
  });

  it('ChatInputBar renders categorized Emoji Picker closing on outside pointerdown/Escape/focus, Option A Pin alignment, and room drafts', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const onSend = vi.fn();

    const { unmount } = render(
      <div>
        <div data-testid="outside-chat-area">Outside message list</div>
        <ChatInputBar
          roomId="room-draft-1"
          onSend={onSend}
          onUploadMedia={vi.fn()}
          onTyping={vi.fn()}
          isUploading={false}
          replyingTo={null}
          onDismissReply={vi.fn()}
        />
      </div>
    );

    // Idle Option A layout: Pin is inline-idle and Camera is visible
    expect(screen.getByTestId('chat-pin-btn').getAttribute('data-layout-mode')).toBe('idle-inline');
    expect(screen.getByTestId('chat-camera-btn')).toBeTruthy();

    // Open categorized Emoji Picker, switch to Study tab, search, insert emoji
    fireEvent.click(screen.getByTestId('chat-emoji-toggle-btn'));
    expect(screen.getByTestId('chat-emoji-picker-drawer')).toBeTruthy();

    fireEvent.click(screen.getByTestId('emoji-tab-study'));
    fireEvent.change(screen.getByTestId('emoji-search-input'), { target: { value: 'brain' } });
    fireEvent.click(screen.getByLabelText('Insert 🧠'));

    const textarea = screen.getByPlaceholderText('Message...') as HTMLTextAreaElement;
    expect(textarea.value).toBe('🧠');

    // Typing switches Option A Pin to compact vertical mode & hides Camera
    expect(screen.getByTestId('chat-pin-btn').getAttribute('data-layout-mode')).toBe('typing-compact');
    expect(screen.queryByTestId('chat-camera-btn')).toBeNull();

    // Tapping outside screen closes Emoji Drawer
    fireEvent.pointerDown(screen.getByTestId('outside-chat-area'));
    expect(screen.queryByTestId('chat-emoji-picker-drawer')).toBeNull();

    // Re-open & press Escape closes Emoji Drawer
    fireEvent.click(screen.getByTestId('chat-emoji-toggle-btn'));
    expect(screen.getByTestId('chat-emoji-picker-drawer')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('chat-emoji-picker-drawer')).toBeNull();

    // Draft saved to localStorage and displayed in ChatRooms inbox
    fireEvent.change(textarea, { target: { value: 'Draft revision note' } });
    expect(chatCacheService.getChatDraft('room-draft-1')?.text).toBe('Draft revision note');
    unmount();

    mockFetchUserRooms.mockResolvedValueOnce([
      {
        id: 'room-draft-1',
        type: 'direct',
        created_at: '2026-11-29T09:00:00Z',
        updated_at: '2026-11-29T10:00:00Z',
        last_message: 'Old message',
        last_message_created_at: '2026-11-29T10:00:00Z',
        last_message_sender_id: 'peer-1',
        unread_count: 0,
        participants: [
          { user_id: 'user-1', full_name: 'Student One', avatar_url: null },
          { user_id: 'peer-2', username: 'rohit', full_name: 'Rohit', avatar_url: null },
        ],
      },
    ]);

    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={[ROUTES.MESSAGES]}>
          <ChatRooms />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('chat-room-draft-room-draft-1').textContent).toContain(
        'Draft: Draft revision note'
      );
    });
  });

  it('ChatInputBar supports direct Hold-to-Record -> Release-to-Send (even <1s hold), Slide-to-Cancel, and Slide-Up Lock', async () => {
    const stopTrack = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrack }],
        }),
      },
      configurable: true,
    });

    class MockMediaRecorder {
      static isTypeSupported = vi.fn((m: string) => m === 'audio/mp4');
      mimeType = 'audio/mp4';
      state: 'inactive' | 'recording' | 'paused' = 'inactive';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      requestData() {
        this.ondataavailable?.({ data: new Blob(['audio-bytes'], { type: 'audio/mp4' }) });
      }
      pause() {
        this.state = 'paused';
      }
      resume() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.onstop?.();
      }
    }
    globalThis.MediaRecorder = MockMediaRecorder as any;

    const onSendVoice = vi.fn();
    render(
      <ChatInputBar
        onSend={vi.fn()}
        onSendVoice={onSendVoice}
        onUploadMedia={vi.fn()}
        onTyping={vi.fn()}
        isUploading={false}
        replyingTo={null}
        onDismissReply={vi.fn()}
      />
    );

    // 1. Hold -> Wait 300ms -> Release sends directly with duration=1 & ext='m4a'
    const micBtn = screen.getByTestId('chat-mic-btn');
    await act(async () => {
      fireEvent.pointerDown(micBtn, { clientX: 300, clientY: 700, pointerId: 1 });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.getByTestId('voice-recording-bar')).toBeTruthy();
      expect(screen.getByTestId('voice-recording-waveform')).toBeTruthy();
    });

    await new Promise((r) => setTimeout(r, 300));
    fireEvent.pointerUp(window, { clientX: 300, clientY: 700, pointerId: 1 });

    await waitFor(() => {
      expect(onSendVoice).toHaveBeenCalledTimes(1);
    });
    expect(onSendVoice.mock.calls[0][1]).toBeGreaterThanOrEqual(1);
    expect(onSendVoice.mock.calls[0][2]).toBe('m4a');

    // 2. Slide Left cancels without sending
    onSendVoice.mockClear();
    const micBtn2 = screen.getByTestId('chat-mic-btn');
    await act(async () => {
      fireEvent.pointerDown(micBtn2, { clientX: 300, clientY: 700, pointerId: 2 });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId('voice-recording-bar')).toBeTruthy();
    });
    fireEvent.pointerMove(window, { clientX: 200, clientY: 700, pointerId: 2 });
    expect(screen.queryByTestId('voice-recording-bar')).toBeNull();
    expect(onSendVoice).not.toHaveBeenCalled();

    // 3. Slide Up locks hands-free with Pause/Resume & Send button
    const micBtn3 = screen.getByTestId('chat-mic-btn');
    await act(async () => {
      fireEvent.pointerDown(micBtn3, { clientX: 300, clientY: 700, pointerId: 3 });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId('voice-recording-bar')).toBeTruthy();
    });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 610, pointerId: 3 });
    fireEvent.pointerUp(window, { clientX: 300, clientY: 610, pointerId: 3 });

    // Still open because it locked!
    expect(screen.getByTestId('voice-pause-resume-btn')).toBeTruthy();
    fireEvent.click(screen.getByTestId('voice-pause-resume-btn'));
    expect(screen.getByTestId('voice-preview-toggle-btn')).toBeTruthy();

    fireEvent.click(screen.getByTestId('voice-send-btn'));
    expect(onSendVoice).toHaveBeenCalledTimes(1);
  });

  it('ChatMessageItem shows quote image thumbnail, double-tap heart react, highlight state, and rejects unsafe javascript: links', () => {
    const onReact = vi.fn();
    render(
      <ChatMessageItem
        msg={{
          id: 'm-rich',
          room_id: 'room-1',
          sender_id: 'peer-1',
          text_content: 'Check javascript:alert(1) vs https://mindflow.app/study',
          created_at: new Date().toISOString(),
          reply_to: {
            id: 'q1',
            sender_id: 'user-1',
            sender_name: 'You',
            text_content: 'Diagram',
            media_type: 'image',
            media_url: 'https://cdn.example.com/quote.webp',
          },
        }}
        isMine={false}
        showTimeSeparator={false}
        isHighlighted={true}
        onReact={onReact}
      />
    );

    expect(screen.getByTestId('quoted-message-thumb').getAttribute('src')).toBe(
      'https://cdn.example.com/quote.webp'
    );
    expect(screen.getByTestId('chat-message-m-rich').getAttribute('data-highlighted')).toBe('true');

    // Only https link renders as <a>, never javascript:
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://mindflow.app/study');

    // Double-tap bubble quick-reacts with ❤️
    const bubble = screen.getByTestId('chat-message-m-rich').querySelector('.select-text')!;
    fireEvent.click(bubble);
    fireEvent.click(bubble);
    expect(onReact).toHaveBeenCalledWith('m-rich', '❤️');
  });
});
