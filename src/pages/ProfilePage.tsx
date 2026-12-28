import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Edit3,
  Loader2,
  Lock,
  MessageCircle,
  Settings,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { EditProfileModal } from '../components/EditProfileModal';
import { PostCard } from '../components/PostCard';
import { ReplyDrawer } from '../components/ReplyDrawer';
import { SettingsModal } from '../components/SettingsModal';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  PROFILE_SELECT,
  type FollowRequestItem,
  type FollowStatus,
  type PostItem,
  type PostRow,
  type Profile,
} from '../lib/types';
import { formatJoinedDate, getReadableError, normalizeUsername } from '../lib/utils';

interface RawFollowRequestRow {
  id: string;
  follower_id: string;
  following_id: string;
  status: FollowStatus;
  created_at: string;
  profiles: Profile;
}

export function ProfilePage() {
  const { username: routeUsername } = useParams<{ username?: string }>();
  const navigate = useNavigate();
  const { user, profile: myProfile, refreshProfile, requireAuth, openAuthModal } = useAuth();

  const [viewedProfile, setViewedProfile] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [followerCount, setFollowerCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [followStatus, setFollowStatus] = useState<FollowStatus | null>(null);
  const [followRequests, setFollowRequests] = useState<FollowRequestItem[]>([]);
  const [busyFollow, setBusyFollow] = useState(false);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeReplyPost, setActiveReplyPost] = useState<PostItem | null>(null);
  const [startingChat, setStartingChat] = useState(false);

  const isMyRoute = !routeUsername;

  const loadProfileData = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    if (isMyRoute && !user) {
      setViewedProfile(null);
      setPosts([]);
      setFollowRequests([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      let targetProfile: Profile | null = null;

      if (isMyRoute && user) {
        const { data, error: profErr } = await supabase
          .from('profiles')
          .select(PROFILE_SELECT)
          .eq('id', user.id)
          .maybeSingle();
        if (profErr) throw profErr;
        targetProfile = data as unknown as Profile | null;
      } else if (routeUsername) {
        const clean = normalizeUsername(routeUsername);
        const { data, error: profErr } = await supabase
          .from('profiles')
          .select(PROFILE_SELECT)
          .eq('username', clean)
          .maybeSingle();
        if (profErr) throw profErr;
        targetProfile = data as unknown as Profile | null;
      }

      setViewedProfile(targetProfile);

      if (!targetProfile) {
        setPosts([]);
        setFollowerCount(0);
        setFollowingCount(0);
        setFollowStatus(null);
        setFollowRequests([]);
        return;
      }

      const viewingOwn = Boolean(user && user.id === targetProfile.id);

      // Load counts + relationship status in parallel
      const [followersRes, followingRes, statusRes, requestsRes] = await Promise.all([
        supabase
          .from('follows')
          .select('id', { count: 'exact', head: true })
          .eq('following_id', targetProfile.id)
          .eq('status', 'accepted'),
        supabase
          .from('follows')
          .select('id', { count: 'exact', head: true })
          .eq('follower_id', targetProfile.id)
          .eq('status', 'accepted'),
        user && !viewingOwn
          ? supabase
              .from('follows')
              .select('status')
              .eq('follower_id', user.id)
              .eq('following_id', targetProfile.id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        viewingOwn
          ? supabase
              .from('follows')
              .select(
                `id, follower_id, following_id, status, created_at, profiles!follows_follower_id_fkey(${PROFILE_SELECT})`
              )
              .eq('following_id', targetProfile.id)
              .eq('status', 'pending')
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
      ]);

      setFollowerCount(followersRes.count ?? 0);
      setFollowingCount(followingRes.count ?? 0);

      const relStatus =
        ((statusRes.data as { status?: FollowStatus } | null)?.status as FollowStatus | undefined) ??
        null;
      setFollowStatus(relStatus);

      if (viewingOwn) {
        const reqRows = (requestsRes.data as unknown as RawFollowRequestRow[]) ?? [];
        setFollowRequests(
          reqRows
            .filter((r) => r.profiles)
            .map((r) => ({
              id: r.id,
              follower_id: r.follower_id,
              following_id: r.following_id,
              status: r.status,
              created_at: r.created_at,
              follower: r.profiles,
            }))
        );
      } else {
        setFollowRequests([]);
      }

      // Skip querying posts if private and viewer is not an accepted follower (also enforced by RLS)
      const isLocked = targetProfile.is_private && !viewingOwn && relStatus !== 'accepted';
      if (isLocked) {
        setPosts([]);
        return;
      }

      const { data: postData, error: postErr } = await supabase
        .from('posts')
        .select(
          `id, user_id, content, image_url, image_path, audience, created_at, profiles(${PROFILE_SELECT}), likes(user_id), replies(id)`
        )
        .eq('user_id', targetProfile.id)
        .order('created_at', { ascending: false });

      if (postErr) throw postErr;
      const rows = (postData as unknown as PostRow[]) ?? [];
      setPosts(
        rows
          .filter((r) => r.profiles)
          .map((r) => ({
            id: r.id,
            user_id: r.user_id,
            content: r.content,
            image_url: r.image_url,
            image_path: r.image_path,
            audience: r.audience ?? 'everyone',
            created_at: r.created_at,
            author: r.profiles,
            like_count: r.likes?.length ?? 0,
            reply_count: r.replies?.length ?? 0,
            liked_by_me: Boolean(user && r.likes?.some((l) => l.user_id === user.id)),
          }))
      );
    } catch (err) {
      setError(getReadableError(err, 'Could not load profile.'));
    } finally {
      setLoading(false);
    }
  }, [isMyRoute, routeUsername, user]);

  useEffect(() => {
    void loadProfileData();
  }, [loadProfileData]);

  // Keep own profile synced when AuthContext updates
  useEffect(() => {
    if (isMyRoute && myProfile) {
      setViewedProfile(myProfile);
    }
  }, [isMyRoute, myProfile]);

  const isOwnProfile = Boolean(user && viewedProfile && user.id === viewedProfile.id);
  const isLocked = Boolean(viewedProfile?.is_private && !isOwnProfile && followStatus !== 'accepted');

  const handleFollowAction = async () => {
    if (!viewedProfile) return;
    if (!requireAuth(`Log in to follow @${viewedProfile.username}.`)) return;
    if (!user) return;

    setBusyFollow(true);
    setError(null);
    try {
      if (followStatus) {
        // Unfollow or cancel pending request
        const { error: delErr } = await supabase
          .from('follows')
          .delete()
          .eq('follower_id', user.id)
          .eq('following_id', viewedProfile.id);
        if (delErr) throw delErr;

        if (followStatus === 'accepted') {
          setFollowerCount((c) => Math.max(0, c - 1));
        }
        setFollowStatus(null);
        if (viewedProfile.is_private) {
          setPosts([]);
        }
      } else {
        const { data: newStatus, error: rpcErr } = await supabase.rpc('follow_user', {
          target_user_id: viewedProfile.id,
        });
        if (rpcErr) throw rpcErr;

        const status = newStatus as FollowStatus;
        setFollowStatus(status);
        if (status === 'accepted') {
          setFollowerCount((c) => c + 1);
        }
      }
    } catch (err) {
      setError(getReadableError(err, 'Could not update follow status.'));
    } finally {
      setBusyFollow(false);
    }
  };

  const handleRequestDecision = async (req: FollowRequestItem, accept: boolean) => {
    setBusyReqId(req.id);
    setError(null);
    try {
      if (accept) {
        const { error: updErr } = await supabase
          .from('follows')
          .update({ status: 'accepted' })
          .eq('id', req.id);
        if (updErr) throw updErr;
        setFollowerCount((c) => c + 1);
      } else {
        const { error: delErr } = await supabase.from('follows').delete().eq('id', req.id);
        if (delErr) throw delErr;
      }
      setFollowRequests((prev) => prev.filter((r) => r.id !== req.id));
    } catch (err) {
      setError(getReadableError(err, 'Could not update follow request.'));
    } finally {
      setBusyReqId(null);
    }
  };

  const handleToggleLike = async (post: PostItem) => {
    if (!requireAuth('Log in to like posts.')) return;
    if (!user) return;
    const wasLiked = post.liked_by_me;
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              liked_by_me: !wasLiked,
              like_count: Math.max(0, p.like_count + (wasLiked ? -1 : 1)),
            }
          : p
      )
    );
    try {
      if (wasLiked) {
        const { error: delErr } = await supabase
          .from('likes')
          .delete()
          .eq('post_id', post.id)
          .eq('user_id', user.id);
        if (delErr) throw delErr;
      } else {
        const { error: insErr } = await supabase.from('likes').insert({
          post_id: post.id,
          user_id: user.id,
        });
        if (insErr) throw insErr;
      }
    } catch {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, liked_by_me: wasLiked, like_count: post.like_count }
            : p
        )
      );
    }
  };

  const handleDeletePost = async (post: PostItem) => {
    if (!user || user.id !== post.user_id) return;
    const { error: delErr } = await supabase
      .from('posts')
      .delete()
      .eq('id', post.id)
      .eq('user_id', user.id);

    if (delErr) {
      setError(getReadableError(delErr, 'Could not delete post.'));
      return;
    }
    if (post.image_path) {
      await supabase.storage.from('post-images').remove([post.image_path]);
    }
    setPosts((prev) => prev.filter((p) => p.id !== post.id));
  };

  const handleStartMessage = async () => {
    if (!viewedProfile) return;
    if (!requireAuth(`Log in to message @${viewedProfile.username}.`)) return;
    setStartingChat(true);
    setError(null);
    try {
      const { data: convId, error: rpcErr } = await supabase.rpc('get_or_create_conversation', {
        other_user_id: viewedProfile.id,
      });
      if (rpcErr) throw rpcErr;
      navigate(`/messages/${convId}`);
    } catch (err) {
      setError(getReadableError(err, 'Could not open chat.'));
    } finally {
      setStartingChat(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-20 text-zinc-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="text-xs">Loading profile...</span>
      </div>
    );
  }

  if (isMyRoute && !user) {
    return (
      <div className="px-6 py-20 text-center">
        <p className="text-sm font-medium text-zinc-200">Your profile awaits</p>
        <p className="mx-auto mt-1.5 max-w-xs text-xs text-zinc-500">
          Log in or create an account to customize your profile, bio, avatar, and see your posts.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('login', 'Log in to view your profile.')}
          className="mt-5 rounded-full bg-zinc-100 px-5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
        >
          Log in
        </button>
      </div>
    );
  }

  if (!viewedProfile) {
    return (
      <div className="px-6 py-20 text-center">
        <p className="text-sm font-medium text-zinc-200">User not found</p>
        <p className="mt-1 text-xs text-zinc-500">
          {routeUsername ? `We couldn't find @${normalizeUsername(routeUsername)}.` : 'Profile unavailable.'}
        </p>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="mt-5 rounded-full border border-zinc-800 px-4 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-900"
        >
          Back to feed
        </button>
      </div>
    );
  }

  return (
    <div>
      {!isMyRoute && (
        <div className="flex items-center gap-3 border-b border-zinc-800/80 px-4 py-2.5">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Go back"
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-900 hover:text-zinc-100"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-zinc-100">
              <span className="truncate">{viewedProfile.display_name || viewedProfile.username}</span>
              <VerifiedBadge
                verified={viewedProfile.is_verified}
                type={viewedProfile.verification_type}
                size="xs"
              />
              {viewedProfile.is_private && <Lock className="h-3 w-3 shrink-0 text-zinc-500" />}
            </p>
            {!isLocked && (
              <p className="text-[11px] text-zinc-500">{posts.length} posts</p>
            )}
          </div>
        </div>
      )}

      {/* Profile header card */}
      <section className="border-b border-zinc-800/80 px-4 py-6">
        <div className="flex items-start justify-between gap-4">
          <Avatar
            src={viewedProfile.avatar_url}
            displayName={viewedProfile.display_name}
            username={viewedProfile.username}
            color={viewedProfile.avatar_color}
            size="xl"
          />

          {isOwnProfile ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className="flex items-center gap-1.5 rounded-full border border-zinc-700 px-3.5 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-900"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit profile
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="Settings & Privacy"
                aria-label="Settings and privacy"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-zinc-700 text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busyFollow}
                onClick={() => void handleFollowAction()}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                  followStatus === 'accepted'
                    ? 'border border-zinc-700 bg-transparent text-zinc-200 hover:border-red-800/70 hover:text-red-300'
                    : followStatus === 'pending'
                    ? 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                    : 'bg-zinc-100 text-zinc-950 hover:bg-white'
                }`}
              >
                {busyFollow ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : followStatus === 'accepted' ? (
                  <UserCheck className="h-3.5 w-3.5" />
                ) : followStatus === 'pending' ? (
                  <Clock className="h-3.5 w-3.5" />
                ) : (
                  <UserPlus className="h-3.5 w-3.5" />
                )}
                {followStatus === 'accepted'
                  ? 'Following'
                  : followStatus === 'pending'
                  ? 'Requested'
                  : 'Follow'}
              </button>

              <button
                type="button"
                disabled={startingChat}
                onClick={() => void handleStartMessage()}
                aria-label={`Message @${viewedProfile.username}`}
                className="flex items-center gap-1.5 rounded-full border border-zinc-700 px-3.5 py-1.5 text-xs font-medium text-zinc-100 transition hover:bg-zinc-900 disabled:opacity-60"
              >
                {startingChat ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <MessageCircle className="h-3.5 w-3.5" />
                )}
                Message
              </button>
            </div>
          )}
        </div>

        <div className="mt-4">
          <div className="flex items-center gap-1.5">
            <h1 className="text-xl font-bold tracking-tight text-zinc-100">
              {viewedProfile.display_name || viewedProfile.username}
            </h1>
            <VerifiedBadge
              verified={viewedProfile.is_verified}
              type={viewedProfile.verification_type}
              size="md"
            />
            {viewedProfile.is_private && (
              <span
                title="Private account"
                className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900/70 px-2 py-0.5 text-[10px] font-medium text-zinc-400"
              >
                <Lock className="h-2.5 w-2.5" />
                Private
              </span>
            )}
          </div>
          <p className="text-sm text-zinc-500">@{viewedProfile.username}</p>

          {viewedProfile.bio && (
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-200">
              {viewedProfile.bio}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-500">
            <span>
              <strong className="font-semibold text-zinc-200">{followerCount}</strong>{' '}
              {followerCount === 1 ? 'follower' : 'followers'}
            </span>
            <span>
              <strong className="font-semibold text-zinc-200">{followingCount}</strong> following
            </span>
            {!isLocked && (
              <span>
                <strong className="font-semibold text-zinc-200">{posts.length}</strong>{' '}
                {posts.length === 1 ? 'post' : 'posts'}
              </span>
            )}
            <span className="flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5" />
              Joined {formatJoinedDate(viewedProfile.created_at)}
            </span>
          </div>
        </div>
      </section>

      {/* Follow Requests section (only on own profile when requests exist) */}
      {isOwnProfile && followRequests.length > 0 && (
        <section className="border-b border-zinc-800/80 bg-zinc-950/50 px-4 py-3.5">
          <div className="mb-2.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-zinc-200">
              Follow requests{' '}
              <span className="ml-1 rounded-full bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                {followRequests.length}
              </span>
            </h2>
          </div>

          <div className="space-y-2">
            {followRequests.map((req) => {
              const isBusy = busyReqId === req.id;
              return (
                <div
                  key={req.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/70 bg-[#111114] px-3 py-2"
                >
                  <Link
                    to={`/u/${req.follower.username}`}
                    className="flex min-w-0 items-center gap-2.5"
                  >
                    <Avatar
                      src={req.follower.avatar_url}
                      displayName={req.follower.display_name}
                      username={req.follower.username}
                      color={req.follower.avatar_color}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-zinc-100">
                        {req.follower.display_name || req.follower.username}
                      </p>
                      <p className="truncate text-[11px] text-zinc-500">
                        @{req.follower.username}
                      </p>
                    </div>
                  </Link>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRequestDecision(req, true)}
                      className="flex items-center gap-1 rounded-full bg-zinc-100 px-3 py-1 text-[11px] font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRequestDecision(req, false)}
                      aria-label="Decline request"
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-zinc-800 text-zinc-400 transition hover:border-red-900/60 hover:bg-red-950/30 hover:text-red-300 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {error && (
        <div className="mx-4 mt-4 rounded-xl border border-red-900/60 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Private profile gate OR posts */}
      {isLocked ? (
        <div className="mx-4 my-10 rounded-2xl border border-zinc-800/80 bg-[#111114]/70 px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-zinc-700/80 bg-zinc-900 text-zinc-300">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-sm font-semibold text-zinc-100">This account is private</h2>
          <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-zinc-500">
            Follow @{viewedProfile.username} to see their posts and 24-hour notes once approved.
          </p>
          <button
            type="button"
            disabled={busyFollow}
            onClick={() => void handleFollowAction()}
            className={`mt-5 inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-semibold transition disabled:opacity-60 ${
              followStatus === 'pending'
                ? 'border border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                : 'bg-zinc-100 text-zinc-950 hover:bg-white'
            }`}
          >
            {busyFollow ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : followStatus === 'pending' ? (
              <Clock className="h-3.5 w-3.5" />
            ) : (
              <UserPlus className="h-3.5 w-3.5" />
            )}
            {followStatus === 'pending' ? 'Requested' : 'Follow Request'}
          </button>
        </div>
      ) : (
        <>
          <div className="border-b border-zinc-800/60 px-4 py-2.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
              Posts
            </span>
          </div>

          {posts.length === 0 ? (
            <div className="px-6 py-14 text-center text-xs text-zinc-500">
              {isOwnProfile
                ? "You haven't posted anything yet."
                : `@${viewedProfile.username} hasn't posted yet.`}
            </div>
          ) : (
            <div>
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  onToggleLike={(p) => void handleToggleLike(p)}
                  onOpenReplies={(p) => setActiveReplyPost(p)}
                  onDeletePost={handleDeletePost}
                />
              ))}
            </div>
          )}
        </>
      )}

      {isOwnProfile && viewedProfile && (
        <>
          <EditProfileModal
            open={editOpen}
            profile={viewedProfile}
            onClose={() => setEditOpen(false)}
            onSaved={async () => {
              await refreshProfile();
              await loadProfileData();
            }}
          />
          <SettingsModal
            open={settingsOpen}
            profile={viewedProfile}
            onClose={() => setSettingsOpen(false)}
            onSaved={async () => {
              await refreshProfile();
              await loadProfileData();
            }}
          />
        </>
      )}

      <ReplyDrawer
        post={activeReplyPost}
        onClose={() => setActiveReplyPost(null)}
        onReplyCountChange={(postId, delta) =>
          setPosts((prev) =>
            prev.map((p) =>
              p.id === postId ? { ...p, reply_count: Math.max(0, p.reply_count + delta) } : p
            )
          )
        }
      />
    </div>
  );
}
