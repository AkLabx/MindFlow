import React, { useState, useMemo } from 'react';
import { getCanonicalAvatarUrl } from '../../../utils/avatar';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { PresenceAvatar } from '../../../components/ui/PresenceAvatar';
import { PresenceDot } from '../../../components/ui/PresenceDot';
import { motion, useReducedMotion } from 'framer-motion';
import {
  UserPlus,
  UserCheck,
  MessageSquare,
  Image as ImageIcon,
  Video,
  FileText,
  MoreVertical,
  ShieldAlert,
  Ban,
} from 'lucide-react';
import { Menu, Transition } from '@headlessui/react';
import { submitReport } from '../api/reportsApi';
import { ReportModal } from '../components/reports/ReportModal';
import { BlockUserPromptModal } from '../components/reports/BlockUserPromptModal';
import { checkBlockStatus, blockUser, unblockUser, fetchUserProfile, fetchUserPosts, toggleFollow, getOrCreateChatRoom } from '../api/communityApi';
import { fetchSharedRoomMedia } from '../api/chatApi';
import { useNotification } from '../../../hooks/useNotification';
import { useAuth } from '../../auth/context/AuthContext';
import { cn } from '../../../utils/cn';
import { DedicatedPageHeader } from '../../../components/ui/DedicatedPageHeader';
import { resolveSafeReturnPath } from '../../../hooks/useHardwareBackButton';
import { ROUTES } from '../../../config/routes';
import { MediaLightbox, MediaLightboxItem } from '../components/chat/MediaLightbox';

export const UserProfile: React.FC = () => {
  const { username } = useParams<{ username: string }>();
  const { user: currentUser } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useNotification();
  const queryClient = useQueryClient();
  const prefersReducedMotion = useReducedMotion();

  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isBlockPromptOpen, setIsBlockPromptOpen] = useState(false);
  const [sharedLightboxIndex, setSharedLightboxIndex] = useState<number | null>(null);

  const returnToPath = resolveSafeReturnPath(location.state);
  const inboxReturnCandidate = (location.state as { inboxReturnTo?: unknown } | null)?.inboxReturnTo;
  const inboxReturnTo =
    typeof inboxReturnCandidate === 'string' &&
    inboxReturnCandidate.startsWith('/') &&
    !inboxReturnCandidate.startsWith('//')
      ? inboxReturnCandidate
      : null;

  const handleBack = () => {
    const target = returnToPath ?? ROUTES.COMMUNITY;
    if (target.startsWith('/messages/') && inboxReturnTo) {
      navigate(target, { state: { inboxReturnTo } });
      return;
    }
    navigate(target);
  };

  const { data: profile, isLoading: isProfileLoading } = useQuery({
    queryKey: ['user-profile', username, currentUser?.id],
    queryFn: () => fetchUserProfile(username!, currentUser?.id),
    enabled: !!username,
  });

  const { data: posts, isLoading: isPostsLoading } = useQuery({
    queryKey: ['user-posts', profile?.id],
    queryFn: () => fetchUserPosts(profile!.id),
    enabled: !!profile?.id,
  });

  const isOwnProfile = Boolean(currentUser?.id && profile?.id && currentUser.id === profile.id);

  const { data: sharedMedia } = useQuery({
    queryKey: ['shared-room-media', currentUser?.id, profile?.id],
    queryFn: () => fetchSharedRoomMedia(currentUser!.id, profile!.id),
    enabled: Boolean(currentUser?.id && profile?.id && !isOwnProfile),
    staleTime: 1000 * 30,
  });

  const toggleFollowMutation = useMutation({
    mutationFn: () => toggleFollow(currentUser!.id, profile!.id, !!profile?.is_following),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user-profile', username, currentUser?.id] });
      queryClient.invalidateQueries({ queryKey: ['community-posts'] });
      queryClient.invalidateQueries({ queryKey: ['community-search'] });
    },
  });

  const messageMutation = useMutation({
    mutationFn: () => getOrCreateChatRoom(currentUser!.id, profile!.id),
    onSuccess: (roomId) => {
      if (roomId) {
        navigate(`/messages/${roomId}`, {
          state: { inboxReturnTo: returnToPath ?? ROUTES.MESSAGES },
        });
      }
    },
    onError: (err: any) => {
      showToast({
        title: 'Cannot Open Chat',
        message: err?.message || 'Unable to start conversation with this user.',
        variant: 'error',
      });
    },
  });

  const { data: blockStatus, refetch: refetchBlockStatus } = useQuery({
    queryKey: ['blockStatus', currentUser?.id, profile?.id],
    queryFn: () => checkBlockStatus(currentUser!.id, profile!.id),
    enabled: Boolean(currentUser?.id && profile?.id && !isOwnProfile),
  });

  const blockMutation = useMutation({
    mutationFn: () => blockUser(currentUser!.id, profile!.id),
    onSuccess: () => {
      showToast({
        title: 'User Blocked',
        message: 'You have blocked this user.',
        variant: 'success',
      });
      refetchBlockStatus();
      queryClient.invalidateQueries({ queryKey: ['community-posts'] });
      queryClient.invalidateQueries({ queryKey: ['user-posts'] });
      queryClient.invalidateQueries({ queryKey: ['reels'] });
    },
    onError: () => {
      showToast({
        title: 'Error',
        message: 'Failed to block user. Please try again.',
        variant: 'error',
      });
    },
  });

  const unblockMutation = useMutation({
    mutationFn: () => unblockUser(currentUser!.id, profile!.id),
    onSuccess: () => {
      showToast({
        title: 'User Unblocked',
        message: 'You have unblocked this user.',
        variant: 'success',
      });
      refetchBlockStatus();
      queryClient.invalidateQueries({ queryKey: ['community-posts'] });
      queryClient.invalidateQueries({ queryKey: ['user-posts'] });
      queryClient.invalidateQueries({ queryKey: ['reels'] });
    },
    onError: () => {
      showToast({
        title: 'Error',
        message: 'Failed to unblock user. Please try again.',
        variant: 'error',
      });
    },
  });

  const reportMutation = useMutation({
    mutationFn: (data: { reason: string; customNote: string }) =>
      submitReport({
        target_id: profile!.id,
        reporter_id: currentUser!.id,
        reason: data.reason,
        custom_note: data.customNote,
        evidence_data: {
          id: profile!.id,
          username: profile!.username,
          full_name: profile!.full_name,
          avatar_url: getCanonicalAvatarUrl(profile, null),
          bio: null,
        },
      }),
    onSuccess: () => {
      setIsReportModalOpen(false);
      showToast({
        title: 'Report Submitted',
        message: 'Thank you for keeping MindFlow safe. We are reviewing this.',
        variant: 'success',
      });
      setIsBlockPromptOpen(true);
    },
    onError: () => {
      showToast({
        title: 'Error',
        message: 'Failed to submit report. Please try again.',
        variant: 'error',
      });
    },
  });

  const sharedLightboxItems = useMemo<MediaLightboxItem[]>(() => {
    if (!sharedMedia?.images?.length || !profile) return [];
    return sharedMedia.images.map((img) => ({
      id: img.id,
      url: img.url,
      senderName: profile.full_name || `@${profile.username}`,
      timestamp: new Date(img.created_at).toLocaleDateString([], {
        month: 'short',
        day: 'numeric',
      }),
    }));
  }, [sharedMedia?.images, profile]);

  if (isProfileLoading) {
    return (
      <div
        data-testid="user-profile-loading"
        className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 flex flex-col"
      >
        <DedicatedPageHeader title="Profile" onBack={handleBack} backLabel="Go back" />
        <div className="flex-1 flex items-center justify-center p-6 text-sm font-semibold">
          Loading Profile...
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div
        data-testid="user-profile-not-found"
        className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col"
      >
        <DedicatedPageHeader title="Profile" onBack={handleBack} backLabel="Go back" />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <h2 className="text-xl font-bold mb-2">User not found</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
            This account may have changed its handle or is unavailable.
          </p>
          <button
            type="button"
            onClick={handleBack}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold active:scale-95 transition-all cursor-pointer"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  const displayHandle = profile.username ? `@${profile.username}` : '';

  return (
    <div
      data-testid="user-profile-page"
      className="flex flex-col min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-x-clip pb-[max(6rem,calc(5.5rem+env(safe-area-inset-bottom,0px)))] scroll-mb-28"
    >
      <DedicatedPageHeader
        title={profile.full_name || displayHandle || 'User Profile'}
        subtitle={displayHandle || undefined}
        onBack={handleBack}
        backLabel="Go back"
        maxWidthClass="max-w-3xl"
        badge={<PresenceDot userId={profile.id} />}
        rightActions={
          !isOwnProfile ? (
            <Menu as="div" className="relative">
              <Menu.Button
                type="button"
                aria-label="Profile options"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
              >
                <MoreVertical size={20} />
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
                  className="w-52 origin-top-right rounded-2xl bg-white dark:bg-slate-900 shadow-xl ring-1 ring-black/5 dark:ring-white/10 border border-slate-200/80 dark:border-slate-800 focus:outline-none overflow-hidden z-50 py-1.5"
                >
                  <Menu.Item>
                    {({ active }) =>
                      blockStatus?.hasBlocked ? (
                        <button
                          type="button"
                          onClick={() => unblockMutation.mutate()}
                          className={cn(
                            'w-full min-h-[44px] px-4 py-2.5 text-left text-sm font-medium flex items-center gap-2 text-emerald-600 dark:text-emerald-400 cursor-pointer',
                            active && 'bg-slate-100 dark:bg-slate-800'
                          )}
                        >
                          <UserCheck className="w-4 h-4" /> Unblock User
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => blockMutation.mutate()}
                          className={cn(
                            'w-full min-h-[44px] px-4 py-2.5 text-left text-sm font-medium flex items-center gap-2 text-rose-600 dark:text-rose-400 cursor-pointer',
                            active && 'bg-rose-50 dark:bg-rose-950/30'
                          )}
                        >
                          <Ban className="w-4 h-4" /> Block User
                        </button>
                      )
                    }
                  </Menu.Item>
                  <Menu.Item>
                    {({ active }) => (
                      <button
                        type="button"
                        onClick={() => setIsReportModalOpen(true)}
                        className={cn(
                          'w-full min-h-[44px] px-4 py-2.5 text-left text-sm font-medium flex items-center gap-2 text-rose-600 dark:text-rose-400 cursor-pointer',
                          active && 'bg-rose-50 dark:bg-rose-950/30'
                        )}
                      >
                        <ShieldAlert className="w-4 h-4" /> Report User
                      </button>
                    )}
                  </Menu.Item>
                </Menu.Items>
              </Transition>
            </Menu>
          ) : undefined
        }
      />

      <div className="max-w-3xl w-full mx-auto flex-1 flex flex-col">
        {/* Profile Hero Card */}
        <div className="p-6 flex flex-col items-center border-b border-slate-200/80 dark:border-slate-800 bg-gradient-to-b from-indigo-500/10 via-indigo-500/5 to-transparent dark:from-indigo-500/15 dark:via-slate-900/40 dark:to-transparent">
          <div className="w-24 h-24 rounded-full flex items-center justify-center text-3xl font-bold mb-4 shadow-lg shadow-indigo-500/20 ring-2 ring-white dark:ring-slate-800 overflow-hidden bg-slate-200 dark:bg-slate-800">
            <PresenceAvatar
              userId={profile.id}
              avatarUrl={getCanonicalAvatarUrl(profile, null)}
              altText={profile.full_name || 'User'}
              className="w-full h-full"
            />
          </div>

          <h2 className="text-2xl font-extrabold mb-1 flex items-center justify-center gap-2 text-slate-900 dark:text-white text-center">
            <span>{profile.full_name || displayHandle || 'MindFlow Student'}</span>
            <PresenceDot userId={profile.id} />
          </h2>

          {profile.created_at ? (
            <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">
              Joined {new Date(profile.created_at).toLocaleDateString()}
            </p>
          ) : (
            <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">{displayHandle}</p>
          )}

          <div className="grid grid-cols-3 gap-6 sm:gap-10 mb-6 text-center">
            <div>
              <div className="font-extrabold text-xl text-slate-900 dark:text-white tabular-nums">
                {posts?.length || 0}
              </div>
              <div className="text-slate-500 dark:text-slate-400 text-xs font-medium">Posts</div>
            </div>
            <div>
              <div className="font-extrabold text-xl text-slate-900 dark:text-white tabular-nums">
                {profile.followers_count}
              </div>
              <div className="text-slate-500 dark:text-slate-400 text-xs font-medium">Followers</div>
            </div>
            <div>
              <div className="font-extrabold text-xl text-slate-900 dark:text-white tabular-nums">
                {profile.following_count}
              </div>
              <div className="text-slate-500 dark:text-slate-400 text-xs font-medium">Following</div>
            </div>
          </div>

          {isOwnProfile ? (
            <div className="flex gap-3 w-full max-w-xs">
              <button
                type="button"
                onClick={() => navigate(ROUTES.PROFILE.ROOT)}
                className="flex-1 min-h-[44px] py-2.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-sm active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                View My Profile
              </button>
            </div>
          ) : (
            <div className="flex gap-3 w-full max-w-xs">
              <button
                type="button"
                onClick={() => toggleFollowMutation.mutate()}
                disabled={toggleFollowMutation.isPending}
                className={cn(
                  'flex-1 min-h-[44px] py-2.5 rounded-xl font-semibold text-sm active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer',
                  profile.is_following
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700'
                    : 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25 hover:bg-indigo-500'
                )}
              >
                {profile.is_following ? (
                  <>
                    <UserCheck size={18} /> Following
                  </>
                ) : (
                  <>
                    <UserPlus size={18} /> Follow
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => messageMutation.mutate()}
                disabled={messageMutation.isPending}
                className="flex-1 min-h-[44px] py-2.5 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-sm active:scale-95 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <MessageSquare size={18} /> Message
              </button>
            </div>
          )}
        </div>

        {/* Shared Chat Media Summary */}
        {!isOwnProfile && sharedMedia && sharedMedia.imageCount > 0 && (
          <div
            data-testid="user-profile-shared-media"
            className="mx-4 mt-4 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs"
          >
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                <ImageIcon size={16} className="text-indigo-600 dark:text-indigo-400" />
                <span>Shared Chat Media</span>
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 text-xs tabular-nums">
                  {sharedMedia.imageCount}
                </span>
              </div>
              {sharedMedia.roomId && (
                <button
                  type="button"
                  onClick={() => navigate(`/messages/${sharedMedia.roomId}`)}
                  className="min-h-[44px] px-3 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-xl active:scale-95 transition-all cursor-pointer"
                >
                  Open Chat
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {sharedMedia.images.slice(0, 6).map((img, idx) => (
                <button
                  type="button"
                  key={img.id}
                  onClick={() => setSharedLightboxIndex(idx)}
                  className="w-16 h-16 min-w-[64px] rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200/70 dark:border-slate-700 shrink-0 active:scale-95 transition-transform cursor-pointer"
                  aria-label={`View shared photo ${idx + 1}`}
                >
                  <img src={img.url} alt="Shared chat photo" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Posts Grid */}
        <div className="flex-1 p-4">
          <h3 className="text-base font-bold mb-3 text-slate-900 dark:text-slate-100">Posts</h3>
          {isPostsLoading ? (
            <div className="flex justify-center mt-10">
              <div className="w-8 h-8 border-4 border-indigo-500/30 border-t-indigo-500 rounded-full animate-spin" />
            </div>
          ) : posts && posts.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {posts.map((post, i) => (
                <motion.div
                  initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: prefersReducedMotion ? 0 : i * 0.04 }}
                  key={post.id}
                  className="aspect-square bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden relative group hover:border-indigo-500/60 transition-colors"
                >
                  {post.media_url ? (
                    <img
                      src={post.media_url}
                      alt="Post media"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full p-3 flex items-center justify-center text-center bg-gradient-to-br from-slate-800 to-slate-900 dark:from-slate-900 dark:to-slate-950">
                      <p className="text-xs sm:text-sm line-clamp-4 text-slate-100 font-medium">
                        {post.content}
                      </p>
                    </div>
                  )}

                  <div className="absolute top-2 right-2 p-1.5 bg-black/55 backdrop-blur-md rounded-full text-white">
                    {post.type === 'reel' ? (
                      <Video size={14} />
                    ) : post.type === 'image' ? (
                      <ImageIcon size={14} />
                    ) : (
                      <FileText size={14} />
                    )}
                  </div>
                </motion.div>
              ))}
            </div>
          ) : (
            <div className="text-center text-slate-500 dark:text-slate-400 mt-10 text-sm">
              No posts yet.
            </div>
          )}
        </div>
      </div>

      <MediaLightbox
        isOpen={sharedLightboxIndex !== null && sharedLightboxItems.length > 0}
        onClose={() => setSharedLightboxIndex(null)}
        items={sharedLightboxItems}
        initialIndex={sharedLightboxIndex ?? 0}
      />

      {profile && (
        <>
          <ReportModal
            isOpen={isReportModalOpen}
            onClose={() => setIsReportModalOpen(false)}
            onSubmit={(reason: string, customNote: string) =>
              reportMutation.mutate({ reason, customNote })
            }
            targetName={profile.full_name || profile.username}
          />
          <BlockUserPromptModal
            isOpen={isBlockPromptOpen}
            onClose={() => setIsBlockPromptOpen(false)}
            onBlock={() => blockMutation.mutate()}
            targetName={profile.full_name || profile.username}
          />
        </>
      )}
    </div>
  );
};
