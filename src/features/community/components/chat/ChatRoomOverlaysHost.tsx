import React from 'react';
import type { ChatMessage, ChatRoom } from '../../api/chatApi';
import type { ChatPrivacySettings } from '../../services/nativePushService';
import { formatMessageTime } from '../../utils/chatTheme';
import type { ChatDeleteTarget } from '../../pages/ChatMessageItem';
import { ChatDeleteDialog } from './ChatDeleteDialog';
import { MediaLightbox, type MediaLightboxItem } from './MediaLightbox';
import { ForwardToChatsSheet } from './ForwardToChatsSheet';
import { MessageInfoSheet } from './MessageInfoSheet';
import { RoomMediaDocsLinksSheet } from './RoomMediaDocsLinksSheet';
import { RoomStarredMessagesSheet } from './RoomStarredMessagesSheet';
import { ChatPrivacyAndLockSheet } from './ChatPrivacyAndLockSheet';
import { ReportModal } from '../reports/ReportModal';
import { BlockUserPromptModal } from '../reports/BlockUserPromptModal';
import { VerifyIdentityModal } from '../../../auth/components/VerifyIdentityModal';

export interface ChatRoomOverlaysHostProps {
  currentUserId: string | undefined;
  room: ChatRoom;
  rooms: ChatRoom[];
  otherParticipant: NonNullable<ChatRoom['participants']>[number] | undefined;
  otherName: string;
  roomImages: MediaLightboxItem[];
  lightboxIndex: number | null;
  onCloseLightbox: () => void;
  forwardMessageIds: string[] | null;
  isForwarding: boolean;
  onCloseForward: () => void;
  onConfirmForward: (targetRoomIds: string[]) => Promise<void>;
  infoMessage: ChatMessage | null;
  onCloseInfoMessage: () => void;
  isMediaGalleryOpen: boolean;
  onCloseMediaGallery: () => void;
  onOpenMedia: (url: string, senderName?: string, timestamp?: string, messageId?: string) => void;
  isRoomStarredOpen: boolean;
  onCloseRoomStarred: () => void;
  isRoomPrivacyOpen: boolean;
  onCloseRoomPrivacy: () => void;
  onChangeDisappearingSeconds: (seconds: number) => Promise<void>;
  onPrivacyUpdated: (settings: ChatPrivacySettings) => void;
  deleteTarget: ChatDeleteTarget | null;
  isDeletingMessage: boolean;
  canDeleteTargetForEveryone: boolean;
  onCloseDeleteDialog: () => void;
  onDeleteForMe: () => Promise<void>;
  onDeleteForEveryone: () => Promise<void>;
  isReportModalOpen: boolean;
  onCloseReportModal: () => void;
  onSubmitReport: (reason: string, customNote: string) => void;
  isBlockPromptOpen: boolean;
  onCloseBlockPrompt: () => void;
  onConfirmBlock: () => void;
  verificationGate: {
    isModalOpen: boolean;
    modalTitle: string;
    modalReason: string;
    closeModal: () => void;
    handleVerified: () => void;
  };
  onScrollToMessage: (targetMessageId: string) => void;
}

export const ChatRoomOverlaysHost: React.FC<ChatRoomOverlaysHostProps> = ({
  currentUserId,
  room,
  rooms,
  otherParticipant,
  otherName,
  roomImages,
  lightboxIndex,
  onCloseLightbox,
  forwardMessageIds,
  isForwarding,
  onCloseForward,
  onConfirmForward,
  infoMessage,
  onCloseInfoMessage,
  isMediaGalleryOpen,
  onCloseMediaGallery,
  onOpenMedia,
  isRoomStarredOpen,
  onCloseRoomStarred,
  isRoomPrivacyOpen,
  onCloseRoomPrivacy,
  onChangeDisappearingSeconds,
  onPrivacyUpdated,
  deleteTarget,
  isDeletingMessage,
  canDeleteTargetForEveryone,
  onCloseDeleteDialog,
  onDeleteForMe,
  onDeleteForEveryone,
  isReportModalOpen,
  onCloseReportModal,
  onSubmitReport,
  isBlockPromptOpen,
  onCloseBlockPrompt,
  onConfirmBlock,
  verificationGate,
  onScrollToMessage,
}) => (
  <>
    {/* Full-Screen Zoomable 3-Slide Media Lightbox (+ 3-dot Share Menu) */}
    <MediaLightbox
      isOpen={lightboxIndex !== null && roomImages.length > 0}
      onClose={onCloseLightbox}
      items={roomImages}
      initialIndex={lightboxIndex ?? 0}
      onShowInChat={onScrollToMessage}
    />

    {/* Forward Messages Picker Sheet (max 5 rooms) */}
    <ForwardToChatsSheet
      isOpen={Boolean(forwardMessageIds && forwardMessageIds.length > 0)}
      onClose={onCloseForward}
      rooms={rooms}
      currentUserId={currentUserId || ''}
      itemCount={forwardMessageIds?.length ?? 1}
      isSubmitting={isForwarding}
      onConfirmForward={onConfirmForward}
    />

    {/* Message Info Sheet */}
    <MessageInfoSheet message={infoMessage} onClose={onCloseInfoMessage} />

    {/* Room Media, Links & Docs Sheet */}
    <RoomMediaDocsLinksSheet
      isOpen={isMediaGalleryOpen}
      onClose={onCloseMediaGallery}
      roomId={room.id}
      roomTitle={otherName}
      onOpenImage={(msg) =>
        onOpenMedia(msg.media_url!, otherName, formatMessageTime(msg.created_at), msg.id)
      }
      onJumpToMessage={onScrollToMessage}
    />

    {/* Room Starred Messages Sheet */}
    <RoomStarredMessagesSheet
      isOpen={isRoomStarredOpen}
      onClose={onCloseRoomStarred}
      roomId={room.id}
      title={`Starred in ${otherName}`}
      onSelectMessage={(msg) => onScrollToMessage(msg.id)}
    />

    {/* Disappearing Timer & Privacy Lock Sheet */}
    {currentUserId && (
      <ChatPrivacyAndLockSheet
        isOpen={isRoomPrivacyOpen}
        onClose={onCloseRoomPrivacy}
        userId={currentUserId}
        roomId={room.id}
        currentDisappearingSeconds={room.disappearing_seconds || 0}
        onChangeDisappearingSeconds={onChangeDisappearingSeconds}
        onPrivacyUpdated={onPrivacyUpdated}
      />
    )}

    {/* Delete for Me / Delete for Everyone Dialog */}
    <ChatDeleteDialog
      isOpen={Boolean(deleteTarget)}
      onClose={onCloseDeleteDialog}
      isMine={Boolean(deleteTarget?.isMine)}
      canDeleteForEveryone={canDeleteTargetForEveryone}
      itemCount={deleteTarget?.messageIds.length ?? 1}
      isDeleting={isDeletingMessage}
      onDeleteForMe={onDeleteForMe}
      onDeleteForEveryone={onDeleteForEveryone}
    />

    {/* Modals */}
    <ReportModal
      isOpen={isReportModalOpen}
      onClose={onCloseReportModal}
      onSubmit={onSubmitReport}
      targetName={otherParticipant?.full_name || 'User'}
      targetType="user"
    />

    <BlockUserPromptModal
      isOpen={isBlockPromptOpen}
      onClose={onCloseBlockPrompt}
      onBlock={onConfirmBlock}
      targetName={otherParticipant?.full_name || 'User'}
    />

    <VerifyIdentityModal
      isOpen={verificationGate.isModalOpen}
      onClose={verificationGate.closeModal}
      title={verificationGate.modalTitle}
      reason={verificationGate.modalReason}
      onVerified={verificationGate.handleVerified}
    />
  </>
);
