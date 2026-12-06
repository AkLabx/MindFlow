import React, { useState } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CommentThread } from '../components/CommentThread';
import { supabase } from '../../../lib/supabase';
import { fetchComments, fetchPublicProfileMap, toggleLikePost, createComment, Post } from '../api/communityApi';
import { useAuth } from '../../auth/context/AuthContext';
import { isSyntheticPlaceholderEmail } from '../../auth/utils/usernameUtils';
import { Heart, MessageCircle, Send, Loader2, Trash2, MoreVertical } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import { translateError } from '../utils/errorTranslation';
import { CommentSkeleton } from '../components/CommentSkeleton';
import { useDeletePost } from '../hooks/useDeletion';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { Menu, Transition } from '@headlessui/react';
import { ErrorState } from '../../../components/ui/ErrorState';
import { KeyboardAwareBottomBar } from '../../../components/ui/KeyboardAwareBottomBar';
import { VerifyIdentityModal, useVerificationGate } from '../../auth/components/VerifyIdentityModal';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { getCanonicalAvatarUrl } from '@/utils/avatar';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { ROUTES } from '@/config/routes';
import { triggerHaptic } from '@/lib/haptics';

export const PostPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user, profile } = useAuth();
  const verificationGate = useVerificationGate(user, profile);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { showToast } = useNotificationStore();
  const [commentText, setCommentText] = useState('');
  const [replyingTo, setReplyingTo] = useState<{ id: string; username: string } | null>(null);

  const { deletePost, isPending: isDeleting } = useDeletePost();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const backTarget = resolveSafeReturnPath(location.state) ?? ROUTES.COMMUNITY;
  const handleBack = () => {
    navigate(backTarget, { replace: true });
  };

  const {
    data: post,
    isLoading: postLoading,
    isError: isPostError,
    error: postError,
    refetch: refetchPost,
  } = useQuery({
    queryKey: ['community-post', id],
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from('posts')
          .select('*')
          .eq('id', id)
          .maybeSingle();
        if (error) throw error;
        if (!data) return null;

        const [likesReq, commentsReq, myLikesReq, profileMap] = await Promise.all([
          supabase.from('post_likes').select('post_id', { count: 'exact' }).eq('post_id', id),
          supabase.from('post_comments').select('post_id', { count: 'exact' }).eq('post_id', id),
          user
            ? supabase.from('post_likes').select('post_id').eq('user_id', user.id).eq('post_id', id).maybeSingle()
            : Promise.resolve({ data: null }),
          fetchPublicProfileMap([data.user_id]),
        ]);

        return {
          ...data,
          profiles: profileMap.get(data.user_id),
          likes_count: likesReq.count || 0,
          comments_count: commentsReq.count || 0,
          is_liked_by_me: !!myLikesReq.data,
        } as Post;
      } catch (err) {
        console.error('[Supabase Error - fetchPostPage]:', err);
        throw err;
      }
    },
    enabled: !!id,
  });

  const { data: comments, isLoading: commentsLoading } = useQuery({
    queryKey: ['community-comments', id],
    queryFn: () => fetchComments(id!, user?.id),
    enabled: !!id,
  });

  const handleDeleteConfirm = async () => {
    if (!user || !post) return;
    try {
      await deletePost({ id: post.id, ownerId: user.id });
      setIsDeleteModalOpen(false);
      navigate(backTarget, { replace: true });
    } catch {
      // Error handled by hook toast
    }
  };

  const likePostMutation = useMutation({
    mutationFn: (currentlyLiked: boolean) => toggleLikePost(id!, user!.id, currentlyLiked),
    onMutate: async (currentlyLiked) => {
      await queryClient.cancelQueries({ queryKey: ['community-post', id] });
      const previousPost = queryClient.getQueryData(['community-post', id]);

      queryClient.setQueryData(['community-post', id], (old: any) => ({
        ...old,
        is_liked_by_me: !currentlyLiked,
        likes_count: old?.likes_count ? old.likes_count + (currentlyLiked ? -1 : 1) : currentlyLiked ? 0 : 1,
      }));
      return { previousPost };
    },
    onError: (_err, _newTodo, context) => {
      if (context?.previousPost) {
        queryClient.setQueryData(['community-post', id], context.previousPost);
      }
    },
  });

  const submitCommentMutation = useMutation({
    mutationFn: (content: string) => createComment(id!, user!.id, content, replyingTo?.id),
    onSuccess: () => {
      setCommentText('');
      setReplyingTo(null);
      queryClient.invalidateQueries({ queryKey: ['community-comments', id] });
      queryClient.invalidateQueries({ queryKey: ['community-post', id] });
      showToast({ title: 'Success', message: 'Comment posted', variant: 'success' });
    },
    onError: (error: any) => {
      const translated = translateError(error, 'submitCommentMutation');
      showToast({ title: 'Error', message: translated.userMessage, variant: 'error' });
    },
  });

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || !user) return;
    const textToSubmit = commentText;
    verificationGate.requireVerified(() => submitCommentMutation.mutate(textToSubmit), {
      title: 'Verify Email to Comment',
      reason: 'Link and verify a real email address with a 6-digit code before posting comments or replies.',
    });
  };

  const safeAvatarUser =
    user && isSyntheticPlaceholderEmail(user.email) ? { ...user, email: undefined } : user;
  const composerAvatarUrl = getCanonicalAvatarUrl(profile, safeAvatarUser, {
    fallbackSeed: profile?.username || profile?.full_name || 'User',
  });

  const ownerMenu =
    user && post && post.user_id === user.id ? (
      <Menu as="div" className="relative">
        <Menu.Button
          type="button"
          aria-label="Post options"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors active:scale-95 touch-manipulation cursor-pointer"
        >
          <MoreVertical className="w-5 h-5" aria-hidden="true" />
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
          <Menu.Items
            anchor={{ to: 'bottom end', gap: 8 }}
            className="w-48 origin-top-right bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 focus:outline-none z-50"
          >
            <div className="py-1">
              <Menu.Item>
                {({ active }) => (
                  <button
                    type="button"
                    onClick={() => setIsDeleteModalOpen(true)}
                    disabled={isDeleting}
                    className={cn(
                      active ? 'bg-rose-50 dark:bg-rose-950/40' : '',
                      'min-h-[44px] flex items-center gap-2 w-full text-left px-4 py-2 text-sm text-rose-600 dark:text-rose-400 font-semibold disabled:opacity-50 cursor-pointer'
                    )}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>{isDeleting ? 'Deleting...' : 'Delete Post'}</span>
                  </button>
                )}
              </Menu.Item>
            </div>
          </Menu.Items>
        </Transition>
      </Menu>
    ) : undefined;

  return (
    <div className="flex flex-col w-full min-h-[100dvh] bg-slate-50 dark:bg-slate-950 overflow-x-clip pb-[200px] scroll-mb-28 relative transition-colors">
      <DedicatedPageHeader
        title="Post"
        onBack={handleBack}
        backLabel="Back to Community"
        maxWidthClass="max-w-2xl"
        rightActions={ownerMenu}
      />

      {postLoading ? (
        <div className="flex-1 flex items-center justify-center min-h-[50vh]">
          <Loader2 className="animate-spin text-indigo-600 dark:text-indigo-400 w-8 h-8" aria-label="Loading post" />
        </div>
      ) : isPostError ? (
        <div className="w-full max-w-2xl mx-auto px-4 pt-6">
          <ErrorState
            message={
              postError instanceof Error
                ? postError.message
                : 'Unable to load this post right now. Please try again.'
            }
            onRetry={() => refetchPost()}
          />
        </div>
      ) : !post ? (
        <div className="w-full max-w-2xl mx-auto px-4 pt-12">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Post not found</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              This post may have been deleted or is no longer available.
            </p>
            <button
              type="button"
              onClick={handleBack}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold active:scale-95 transition-all touch-manipulation cursor-pointer"
            >
              Back to Community
            </button>
          </div>
        </div>
      ) : (
        <div className="w-full max-w-2xl mx-auto flex-1 flex flex-col">
          <ConfirmDeleteModal
            isOpen={isDeleteModalOpen}
            onClose={() => setIsDeleteModalOpen(false)}
            onConfirm={handleDeleteConfirm}
            isDeleting={isDeleting}
          />

          {/* Main Post Content */}
          <article className="bg-white dark:bg-slate-900 p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                navigate(ROUTES.SOCIAL.USER_PROFILE(post.profiles?.username || post.user_id), {
                  state: { returnTo: location.pathname },
                });
              }}
              className="flex items-center gap-3 mb-4 min-h-[44px] text-left rounded-xl hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer"
            >
              <img
                src={getCanonicalAvatarUrl(post.profiles, null, {
                  fallbackSeed: post.profiles?.username || post.profiles?.full_name || 'User',
                })}
                className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                alt={`${post.profiles?.full_name || 'MindFlow User'} avatar`}
              />
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 dark:text-white truncate">
                  {post.profiles?.full_name || 'MindFlow User'}
                </div>
                <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  {new Date(post.created_at).toLocaleString()}
                </div>
              </div>
            </button>

            <div className="text-slate-900 dark:text-slate-100 text-base sm:text-lg mb-4 whitespace-pre-wrap break-words leading-relaxed">
              {post.content}
            </div>

            {post.media_url && (
              <img
                src={post.media_url}
                alt="Post attachment"
                className="w-full rounded-2xl mb-4 object-cover max-h-[60vh] border border-slate-200 dark:border-slate-800"
              />
            )}

            <div className="flex items-center gap-6 mt-2 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  if (!user) return;
                  triggerHaptic('light');
                  likePostMutation.mutate(!!post.is_liked_by_me);
                }}
                aria-label={post.is_liked_by_me ? 'Unlike post' : 'Like post'}
                aria-pressed={!!post.is_liked_by_me}
                className="flex items-center gap-2 group min-h-[44px] min-w-[44px] active:scale-95 transition-transform touch-manipulation cursor-pointer"
              >
                <div
                  className={cn(
                    'p-2 rounded-full transition-colors duration-200',
                    post.is_liked_by_me
                      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-500 dark:text-rose-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 group-hover:bg-slate-200 dark:group-hover:bg-slate-700'
                  )}
                >
                  <Heart size={22} className={cn(post.is_liked_by_me && 'fill-current')} aria-hidden="true" />
                </div>
                <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                  {post.likes_count || 0}
                </span>
              </button>
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 min-h-[44px]">
                <MessageCircle size={22} className="p-0.5" aria-hidden="true" />
                <span className="font-semibold tabular-nums">{post.comments_count || 0}</span>
              </div>
            </div>
          </article>

          {/* Comments Section */}
          <section className="flex-1 bg-white dark:bg-slate-900 px-4 sm:px-5 py-4">
            <h2 className="font-bold text-slate-900 dark:text-white mb-5">Comments</h2>

            {commentsLoading ? (
              <div className="space-y-6">
                <CommentSkeleton />
                <CommentSkeleton />
                <CommentSkeleton isReply />
              </div>
            ) : (
              <div className="space-y-6">
                {comments && comments.length > 0 ? (
                  comments.map((comment) => (
                    <CommentThread
                      key={comment.id}
                      comment={comment}
                      onReply={(replyId, username) => setReplyingTo({ id: replyId, username })}
                      currentUserId={user?.id}
                    />
                  ))
                ) : (
                  <div className="flex flex-col items-center justify-center py-12 text-slate-500 dark:text-slate-400 space-y-3">
                    <MessageCircle size={48} className="text-slate-300 dark:text-slate-700" strokeWidth={1.5} aria-hidden="true" />
                    <p className="text-base font-medium text-slate-700 dark:text-slate-300">No comments yet</p>
                    <p className="text-sm">Be the first to share your thoughts!</p>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Comment Input Keyboard-Aware Fixed Bottom */}
          <KeyboardAwareBottomBar hasGlobalFooter={true} className="!py-3">
            {replyingTo && (
              <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-800 px-3 py-1.5 rounded-t-xl mb-3 -mt-3 border border-slate-200 dark:border-slate-700 border-b-0 shadow-sm">
                <span className="text-xs text-slate-600 dark:text-slate-300">
                  Replying to <span className="font-semibold text-slate-900 dark:text-white">{replyingTo.username}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  className="min-h-[44px] min-w-[44px] -my-2 px-2 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white text-xs font-bold inline-flex items-center justify-center cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
            <form onSubmit={handleCommentSubmit} className="flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <img
                  src={composerAvatarUrl}
                  className="w-10 h-10 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700 mt-1"
                  alt="Your avatar"
                />
                <textarea
                  value={commentText}
                  onChange={(e) => {
                    setCommentText(e.target.value);
                    e.target.style.height = 'auto';
                    e.target.style.height = `${e.target.scrollHeight}px`;
                  }}
                  onFocus={(e) => {
                    setTimeout(() => e.target.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 300);
                  }}
                  placeholder={replyingTo ? 'Write a reply...' : 'Write a comment...'}
                  aria-label={replyingTo ? 'Write a reply' : 'Write a comment'}
                  className="flex-1 bg-slate-100 dark:bg-slate-800 border border-transparent rounded-2xl px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-500 dark:placeholder-slate-400 focus:ring-2 focus:ring-indigo-500 focus:bg-white dark:focus:bg-slate-900 focus:border-indigo-200 dark:focus:border-indigo-700 transition-colors outline-none resize-none min-h-[46px] max-h-[120px]"
                  rows={1}
                  disabled={submitCommentMutation.isPending}
                />
              </div>
              {commentText.trim() && (
                <div className="flex justify-end pr-1">
                  <button
                    type="submit"
                    disabled={submitCommentMutation.isPending}
                    className="min-h-[44px] px-6 py-2 bg-indigo-600 text-white rounded-full text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 transition-all active:scale-95 touch-manipulation flex items-center gap-2 cursor-pointer"
                  >
                    {submitCommentMutation.isPending ? (
                      <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <>
                        <Send size={14} aria-hidden="true" />
                        <span>Post</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </form>
          </KeyboardAwareBottomBar>
          <VerifyIdentityModal
            isOpen={verificationGate.isModalOpen}
            onClose={verificationGate.closeModal}
            title={verificationGate.modalTitle}
            reason={verificationGate.modalReason}
            onVerified={verificationGate.handleVerified}
          />
        </div>
      )}
    </div>
  );
};
