import { ChatMessage } from '../api/chatApi';

export const ALBUM_BURST_WINDOW_MS = 15_000;
export const MAX_ALBUM_BUBBLE_SIZE = 10;

export type ChatStreamEntry =
  | {
      kind: 'single';
      key: string;
      msg: ChatMessage;
      messageIds: string[];
      showTimeSeparator: boolean;
      isGroupedWithPrev: boolean;
      showUnreadDivider: boolean;
      unreadCountBanner: number;
    }
  | {
      kind: 'album';
      key: string;
      messages: ChatMessage[];
      leadMsg: ChatMessage;
      lastMsg: ChatMessage;
      messageIds: string[];
      showTimeSeparator: boolean;
      isGroupedWithPrev: boolean;
      showUnreadDivider: boolean;
      unreadCountBanner: number;
    };

function isGroupableImageMessage(msg: ChatMessage): boolean {
  return Boolean(
    msg &&
      !msg.deleted_at &&
      msg.media_type === 'image' &&
      typeof msg.media_url === 'string' &&
      msg.media_url.length > 0
  );
}

function canJoinAlbum(lead: ChatMessage, candidate: ChatMessage, currentLen: number): boolean {
  if (currentLen >= MAX_ALBUM_BUBBLE_SIZE) return false;
  if (!isGroupableImageMessage(lead) || !isGroupableImageMessage(candidate)) return false;
  if (lead.sender_id !== candidate.sender_id) return false;

  // Different day splits albums cleanly under date separators
  const leadDate = lead.created_at ? new Date(lead.created_at).toDateString() : '';
  const candDate = candidate.created_at ? new Date(candidate.created_at).toDateString() : '';
  if (leadDate && candDate && leadDate !== candDate) return false;

  if (lead.batch_id && candidate.batch_id) {
    return lead.batch_id === candidate.batch_id;
  }
  if (lead.batch_id || candidate.batch_id) {
    return false;
  }

  const t1 = lead.created_at ? new Date(lead.created_at).getTime() : 0;
  const t2 = candidate.created_at ? new Date(candidate.created_at).getTime() : 0;
  return Math.abs(t2 - t1) <= ALBUM_BURST_WINDOW_MS;
}

/**
 * Groups consecutive non-deleted image bursts (`batch_id` match or <=15s same-sender burst)
 * into WhatsApp-style collage albums while computing date dividers, grouping, and unread banner slots.
 */
export function groupChatMessagesIntoStream(
  messages: ChatMessage[] = [],
  firstUnreadMessageId?: string | null,
  unreadBannerCount = 0
): ChatStreamEntry[] {
  const entries: ChatStreamEntry[] = [];
  let i = 0;

  while (i < messages.length) {
    const current = messages[i];
    const prevEntry = entries.length > 0 ? entries[entries.length - 1] : null;
    const prevMsg = prevEntry
      ? prevEntry.kind === 'album'
        ? prevEntry.lastMsg
        : prevEntry.msg
      : null;

    let showTimeSeparator = false;
    if (current.created_at) {
      if (!prevMsg || !prevMsg.created_at) {
        showTimeSeparator = true;
      } else {
        showTimeSeparator =
          new Date(current.created_at).toDateString() !==
          new Date(prevMsg.created_at).toDateString();
      }
    }

    const isGroupedWithPrev = Boolean(
      prevMsg &&
        !showTimeSeparator &&
        !prevMsg.deleted_at &&
        !current.deleted_at &&
        prevMsg.sender_id === current.sender_id &&
        current.created_at &&
        prevMsg.created_at &&
        Math.abs(
          new Date(current.created_at).getTime() - new Date(prevMsg.created_at).getTime()
        ) <= 120_000
    );

    if (isGroupableImageMessage(current)) {
      const group: ChatMessage[] = [current];
      let j = i + 1;
      while (j < messages.length && canJoinAlbum(current, messages[j], group.length)) {
        // Don't merge across an unread divider boundary
        if (firstUnreadMessageId && messages[j].id === firstUnreadMessageId) {
          break;
        }
        group.push(messages[j]);
        j += 1;
      }

      if (group.length >= 2) {
        const showUnreadDivider = Boolean(
          firstUnreadMessageId && group.some((m) => m.id === firstUnreadMessageId)
        );
        entries.push({
          kind: 'album',
          key: `album-${current.batch_id || current.id}`,
          messages: group,
          leadMsg: group[0],
          lastMsg: group[group.length - 1],
          messageIds: group.map((m) => m.id),
          showTimeSeparator,
          isGroupedWithPrev,
          showUnreadDivider,
          unreadCountBanner: showUnreadDivider ? unreadBannerCount : 0,
        });
        i = j;
        continue;
      }
    }

    const showUnreadDivider = Boolean(
      firstUnreadMessageId && current.id === firstUnreadMessageId
    );
    entries.push({
      kind: 'single',
      key: current.id,
      msg: current,
      messageIds: [current.id],
      showTimeSeparator,
      isGroupedWithPrev,
      showUnreadDivider,
      unreadCountBanner: showUnreadDivider ? unreadBannerCount : 0,
    });
    i += 1;
  }

  return entries;
}
