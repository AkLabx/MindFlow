import React from 'react';

export interface ChatRoomStatusBannersProps {
  stickyDateLabel: string | null;
  showScrollToBottom: boolean;
}

export const ChatRoomStatusBanners: React.FC<ChatRoomStatusBannersProps> = ({
  stickyDateLabel,
  showScrollToBottom,
}) => {
  if (!stickyDateLabel || !showScrollToBottom) return null;

  return (
    <div
      data-testid="chat-sticky-date-pill"
      className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20"
    >
      <span className="text-[11px] font-bold tracking-wider uppercase text-slate-600 dark:text-slate-300 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3.5 py-1 rounded-full shadow-sm border border-slate-200/80 dark:border-slate-800">
        {stickyDateLabel}
      </span>
    </div>
  );
};
