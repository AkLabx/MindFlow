import React, { useState, useMemo } from 'react';
import { PresenceAvatar } from '../../../components/ui/PresenceAvatar';
import { PresenceDot } from '../../../components/ui/PresenceDot';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { toggleLikeComment, toggleLikeReelComment } from '../api/communityApi';
import { cn } from '../../../utils/cn';
import { useDeleteComment } from '../hooks/useDeletion';
import { Trash2, Loader2, MoreVertical, Flag } from 'lucide-react';
import { Menu, Transition } from '@headlessui/react';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import { getCanonicalAvatarUrl } from '@/utils/avatar';
import { ROUTES } from '@/config/routes';

// Helper to flatten the replies array to avoid infinite DOM recursion
const flattenReplies = (replies: any[], replyingToUsername?: string): any[] => {
  let flat: any[] = [];
  replies.forEach(reply => {
    flat.push({ ...reply, replyingToUsername });
    if (reply.replies && reply.replies.length > 0) {
      const username = reply.profiles?.username || reply.profiles?.full_name || 'User';
      flat = flat.concat(flattenReplies(reply.replies, username));
    }
  });
  return flat;
};

const SingleComment: React.FC<{
  comment: any;
  onReply: (id: string, username: string) => void;
  currentUserId?: string;
  isReply?: boolean;
  isReelComment?: boolean;
  replyingToUsername?: string;
}> = React.memo(({ comment, onReply, currentUserId, isReply, isReelComment, replyingToUsername }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useNotificationStore();

  const { deleteComment, isPending: isDeleting } = useDeleteComment(
    isReelComment ? 'reel' : 'post',
    isReelComment ? comment.reel_id : comment.post_id
  );
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const handleDeleteConfirm = async () => {
    if (!currentUserId) return;
    try {
      await deleteComment({ id: comment.id, ownerId: currentUserId });
      setIsDeleteModalOpen(false);
    } catch {
      // Error handled by hook toast
    }
  };

  const likeCommentMutation = useMutation({
    mutationFn: (currentlyLiked: boolean) =>
      isReelComment
        ? toggleLikeReelComment(comment.id, currentUserId!, currentlyLiked)
        : toggleLikeComment(comment.id, currentUserId!, currentlyLiked),
    onMutate: async (currentlyLiked) => {
      const queryKey = isReelComment
        ? ['community-reel-comments', comment.reel_id]
        : ['community-comments', comment.post_id];

      await queryClient.cancelQueries({ queryKey });
      const previousData = queryClient.getQueryData(queryKey);

      queryClient.setQueryData(queryKey, (old: any) => {
        if (!old) return old;
        // Helper to recursively find and update the comment in the tree
        const updateInTree = (nodes: any[]): any[] => {
          return nodes.map((c: any) => {
            if (c.id === comment.id) {
              return { ...c, is_liked_by_me: !currentlyLiked, likes_count: (c.likes_count || 0) + (currentlyLiked ? -1 : 1) };
            }
            if (c.replies) {
              return { ...c, replies: updateInTree(c.replies) };
            }
            return c;
          });
        };
        return updateInTree(old);
      });
      return { previousData, queryKey };
    },
    onError: (_err, _newTodo, context) => {
      if (context?.previousData && context?.queryKey) {
        queryClient.setQueryData(context.queryKey, context.previousData);
      }
      showToast({ title: 'Error', message: 'Failed to like comment', variant: 'error' });
    }
  });

  const authorTarget = ROUTES.SOCIAL.USER_PROFILE(comment.profiles?.username || comment.user_id);
  const authorDisplayName = comment.profiles?.full_name || comment.profiles?.username || 'User';

  const navigateToAuthor = (e: React.MouseEvent) => {
    e.stopPropagation();
    navigate(authorTarget, { state: { returnTo: location.pathname } });
  };

  return (
    <div className={cn('w-full flex items-start justify-between mb-5 transition-opacity', isReply ? 'mt-3 pl-12' : 'mt-2', isDeleting && 'opacity-50 pointer-events-none')}>
      <button
        type="button"
        onClick={navigateToAuthor}
        aria-label={`View ${authorDisplayName} profile`}
        className="min-w-[44px] min-h-[44px] -ml-1 flex items-center justify-center rounded-full shrink-0 cursor-pointer active:scale-95 transition-transform"
      >
        <PresenceAvatar
          userId={comment.user_id}
          avatarUrl={getCanonicalAvatarUrl(comment.profiles, null, {
            fallbackSeed: comment.profiles?.username || comment.profiles?.full_name || 'User',
          })}
          altText="avatar"
          className={cn(isReply ? 'w-8 h-8' : 'w-10 h-10')}
        />
      </button>
      <div className="flex-1 pr-1 ml-2.5 flex flex-col justify-start min-w-0">
        <div className="flex justify-between items-start gap-2">
          <div className="text-[14px] leading-snug pr-2 min-w-0">
            <div className="inline-flex items-center gap-1.5 mr-2">
              <button
                type="button"
                className="font-bold text-slate-900 dark:text-slate-100 cursor-pointer hover:underline text-left"
                onClick={navigateToAuthor}
              >
                {comment.profiles?.full_name || 'User'}
              </button>
              <PresenceDot userId={comment.user_id} className="w-2 h-2" />
            </div>
            <div className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words min-w-0" style={{ overflowWrap: 'break-word', wordBreak: 'break-word' }}>
              {replyingToUsername && (
                <span className="text-indigo-600 dark:text-indigo-400 font-medium mr-1">
                  @{replyingToUsername}
                </span>
              )}
              {comment.content}
            </div>
          </div>
          <div className="shrink-0 pt-0.5">
            {comment.user_id === currentUserId ? (
              <Menu as="div" className="relative">
                <Menu.Button
                  type="button"
                  aria-label="Comment options"
                  className="p-1 min-w-[44px] min-h-[44px] -m-1.5 flex items-center justify-center rounded-full text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <MoreVertical size={16} aria-hidden="true" />
                </Menu.Button>
                <Transition
                  as={React.Fragment}
                  enter="transition ease-out duration-100"
                  enterFrom="transform opacity-0 scale-95"
                  enterTo="transform opacity-100 scale-100"
                  leave="transition ease-in duration-75"
                  leaveFrom="transform opacity-100 scale-100"
                  leaveTo="transform opacity-0 scale-95"
                >
                  <Menu.Items anchor={{ to: 'bottom end', gap: 4 }} className="w-40 origin-top-right bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 focus:outline-none z-50">
                    <div className="py-1">
                      <Menu.Item>
                        {({ active }) => (
                          <button
                            type="button"
                            onClick={() => setIsDeleteModalOpen(true)}
                            disabled={isDeleting}
                            className={cn(
                              active ? 'bg-rose-50 dark:bg-rose-950/40' : '',
                              'min-h-[44px] flex items-center gap-2 w-full text-left px-4 py-2 text-sm text-rose-600 dark:text-rose-400 font-medium disabled:opacity-50 cursor-pointer'
                            )}
                          >
                            {isDeleting ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                            <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
                          </button>
                        )}
                      </Menu.Item>
                    </div>
                  </Menu.Items>
                </Transition>
              </Menu>
            ) : (
              <Menu as="div" className="relative">
                <Menu.Button
                  type="button"
                  aria-label="Comment options"
                  className="p-1 min-w-[44px] min-h-[44px] -m-1.5 flex items-center justify-center rounded-full text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <MoreVertical size={16} aria-hidden="true" />
                </Menu.Button>
                <Transition
                  as={React.Fragment}
                  enter="transition ease-out duration-100"
                  enterFrom="transform opacity-0 scale-95"
                  enterTo="transform opacity-100 scale-100"
                  leave="transition ease-in duration-75"
                  leaveFrom="transform opacity-100 scale-100"
                  leaveTo="transform opacity-0 scale-95"
                >
                  <Menu.Items anchor={{ to: 'bottom end', gap: 4 }} className="w-44 origin-top-right bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 focus:outline-none z-50">
                    <div className="py-1">
                      <Menu.Item>
                        {({ active }) => (
                          <button
                            type="button"
                            className={cn(
                              active ? 'bg-slate-50 dark:bg-slate-800' : '',
                              'min-h-[44px] flex items-center gap-2 w-full text-left px-4 py-2 text-sm text-slate-700 dark:text-slate-200 font-medium cursor-pointer'
                            )}
                            onClick={() => {
                              showToast({
                                variant: 'info',
                                title: 'Report Comment',
                                message: 'Visit the author profile to submit a moderation report.',
                              });
                            }}
                          >
                            <Flag size={16} aria-hidden="true" />
                            <span>Report</span>
                          </button>
                        )}
                      </Menu.Item>
                    </div>
                  </Menu.Items>
                </Transition>
              </Menu>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 mt-1">
          <span className="text-[12px] text-slate-500 dark:text-slate-400 font-medium">
            {new Date(comment.created_at).toLocaleDateString()}
          </span>
          <button
            type="button"
            onClick={() => onReply(comment.id, comment.profiles?.username || comment.profiles?.full_name || 'User')}
            disabled={isDeleting}
            className="min-h-[44px] px-2 -my-2 inline-flex items-center text-[12px] text-slate-600 dark:text-slate-400 font-semibold hover:text-slate-900 dark:hover:text-slate-100 transition-colors active:scale-95 disabled:opacity-50 cursor-pointer"
          >
            Reply
          </button>

          <ConfirmDeleteModal
            isOpen={isDeleteModalOpen}
            onClose={() => setIsDeleteModalOpen(false)}
            onConfirm={handleDeleteConfirm}
            isDeleting={isDeleting}
            title="Delete Comment"
            message="Are you sure you want to delete this comment?"
          />
        </div>
      </div>

      <div className="flex flex-col items-center justify-start ml-auto pl-3 pt-1">
        <button
          type="button"
          onClick={() => currentUserId && likeCommentMutation.mutate(!!comment.is_liked_by_me)}
          className={cn(
            'p-3 min-w-[44px] min-h-[44px] flex items-center justify-center -mr-2 transition-all active:scale-95 cursor-pointer',
            comment.is_liked_by_me
              ? 'text-rose-500 dark:text-rose-400 scale-110'
              : 'text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300'
          )}
          aria-label={comment.is_liked_by_me ? 'Unlike comment' : 'Like comment'}
          aria-pressed={!!comment.is_liked_by_me}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill={comment.is_liked_by_me ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={comment.is_liked_by_me ? '0' : '2'} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
          </svg>
        </button>
        {(comment.likes_count || 0) > 0 && (
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {comment.likes_count}
          </span>
        )}
      </div>
    </div>
  );
});

export const CommentThread: React.FC<{
  comment: any;
  onReply: (id: string, username: string) => void;
  currentUserId?: string;
  isReelComment?: boolean;
  isReply?: boolean;
}> = React.memo(({ comment, onReply, currentUserId, isReelComment, isReply }) => {
  const [showReplies, setShowReplies] = useState(false);

  const flatRepliesCorrected = useMemo(() => {
    if (!comment.replies || comment.replies.length === 0) return [];

    let flat: any[] = [];
    comment.replies.forEach((reply: any) => {
      // Level 1 replies get NO replyingToUsername
      flat.push({ ...reply, replyingToUsername: undefined });
      if (reply.replies && reply.replies.length > 0) {
        const username = reply.profiles?.username || reply.profiles?.full_name || 'User';
        flat = flat.concat(flattenReplies(reply.replies, username));
      }
    });
    return flat;
  }, [comment.replies]);

  return (
    <div className="flex flex-col w-full">
      {/* Top Level Parent Comment */}
      <SingleComment
        comment={comment}
        onReply={onReply}
        currentUserId={currentUserId}
        isReelComment={isReelComment}
        isReply={isReply}
      />

      {/* View Replies Toggle & Flat Replies List */}
      {flatRepliesCorrected.length > 0 && (
        <div className="pl-12">
          {!showReplies ? (
            <button
              type="button"
              className="min-h-[44px] flex items-center gap-3 py-1 cursor-pointer active:scale-95 transition-transform"
              onClick={() => setShowReplies(true)}
            >
              <div className="w-8 h-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors">
                View replies ({flatRepliesCorrected.length})
              </span>
            </button>
          ) : (
            <div className="flex flex-col">
              <button
                type="button"
                className="min-h-[44px] flex items-center gap-3 py-1 cursor-pointer active:scale-95 transition-transform"
                onClick={() => setShowReplies(false)}
              >
                <div className="w-8 h-px bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors">
                  Hide replies
                </span>
              </button>
              {flatRepliesCorrected.map((reply: any) => (
                <SingleComment
                  key={reply.id}
                  comment={reply}
                  onReply={onReply}
                  currentUserId={currentUserId}
                  isReelComment={isReelComment}
                  isReply={true}
                  replyingToUsername={reply.replyingToUsername}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export default CommentThread;
