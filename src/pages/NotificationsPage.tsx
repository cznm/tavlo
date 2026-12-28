import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, Check, Heart, Loader2, MessageSquare, UserPlus, X } from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { PROFILE_SELECT, type Profile } from '../lib/types';
import { formatRelativeTime, getReadableError } from '../lib/utils';

type NotifKind = 'follow_request' | 'follow' | 'like' | 'reply';

interface NotificationItem {
  id: string;
  kind: NotifKind;
  actor: Profile;
  created_at: string;
  snippet?: string;
  follow_id?: string;
}

interface RawFollowRow {
  id: string;
  follower_id: string;
  status: 'pending' | 'accepted';
  created_at: string;
  profiles: Profile;
}

interface RawLikeRow {
  id: string;
  user_id: string;
  created_at: string;
  profiles: Profile;
  posts: { id: string; content: string; user_id: string };
}

interface RawReplyRow {
  id: string;
  user_id: string;
  content: string;
  created_at: string;
  profiles: Profile;
  posts: { id: string; content: string; user_id: string };
}

export function getNotifSeenKey(userId: string): string {
  return `tavlo_notif_seen_${userId}`;
}

export function NotificationsPage() {
  const { user, openAuthModal } = useAuth();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyFollowId, setBusyFollowId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    if (!isSupabaseConfigured || !user) {
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const [followsRes, likesRes, repliesRes] = await Promise.all([
        supabase
          .from('follows')
          .select(
            `id, follower_id, status, created_at, profiles!follows_follower_id_fkey(${PROFILE_SELECT})`
          )
          .eq('following_id', user.id)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('likes')
          .select(
            `id, user_id, created_at, profiles(${PROFILE_SELECT}), posts!inner(id, content, user_id)`
          )
          .eq('posts.user_id', user.id)
          .neq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(25),
        supabase
          .from('replies')
          .select(
            `id, user_id, content, created_at, profiles(${PROFILE_SELECT}), posts!inner(id, content, user_id)`
          )
          .eq('posts.user_id', user.id)
          .neq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(25),
      ]);

      const combined: NotificationItem[] = [];

      for (const f of (followsRes.data as unknown as RawFollowRow[]) ?? []) {
        if (!f.profiles) continue;
        combined.push({
          id: `follow-${f.id}`,
          kind: f.status === 'pending' ? 'follow_request' : 'follow',
          actor: f.profiles,
          created_at: f.created_at,
          follow_id: f.id,
        });
      }

      for (const l of (likesRes.data as unknown as RawLikeRow[]) ?? []) {
        if (!l.profiles) continue;
        combined.push({
          id: `like-${l.id}`,
          kind: 'like',
          actor: l.profiles,
          created_at: l.created_at,
          snippet: l.posts?.content || 'your photo post',
        });
      }

      for (const r of (repliesRes.data as unknown as RawReplyRow[]) ?? []) {
        if (!r.profiles) continue;
        combined.push({
          id: `reply-${r.id}`,
          kind: 'reply',
          actor: r.profiles,
          created_at: r.created_at,
          snippet: r.content,
        });
      }

      combined.sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      setItems(combined);
      localStorage.setItem(getNotifSeenKey(user.id), new Date().toISOString());
      window.dispatchEvent(new Event('tavlo-notifications-read'));
    } catch (err) {
      setError(getReadableError(err, 'Could not load notifications.'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleRequestAction = async (followId: string, accept: boolean) => {
    setBusyFollowId(followId);
    setError(null);
    try {
      if (accept) {
        const { error: updErr } = await supabase
          .from('follows')
          .update({ status: 'accepted' })
          .eq('id', followId);
        if (updErr) throw updErr;
        setItems((prev) =>
          prev.map((it) => (it.follow_id === followId ? { ...it, kind: 'follow' } : it))
        );
      } else {
        const { error: delErr } = await supabase.from('follows').delete().eq('id', followId);
        if (delErr) throw delErr;
        setItems((prev) => prev.filter((it) => it.follow_id !== followId));
      }
    } catch (err) {
      setError(getReadableError(err, 'Could not update follow request.'));
    } finally {
      setBusyFollowId(null);
    }
  };

  if (!user) {
    return (
      <div className="px-6 py-20 text-center">
        <Bell className="mx-auto h-8 w-8 text-zinc-600" />
        <p className="mt-3 text-sm font-medium text-zinc-200">Notifications</p>
        <p className="mx-auto mt-1.5 max-w-xs text-xs text-zinc-500">
          Log in to see likes, replies, new followers, and follow requests.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('login', 'Log in to view your notifications.')}
          className="mt-5 rounded-full bg-zinc-100 px-5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
        >
          Log in
        </button>
      </div>
    );
  }

  return (
    <div>
      <div className="border-b border-zinc-800/80 px-4 py-3.5">
        <h1 className="text-base font-semibold tracking-tight text-zinc-100">Notifications</h1>
      </div>

      {error && (
        <div className="mx-4 mt-3 rounded-xl border border-red-900/60 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
        </div>
      ) : items.length === 0 ? (
        <div className="px-6 py-16 text-center">
          <p className="text-sm font-medium text-zinc-300">All caught up</p>
          <p className="mt-1 text-xs text-zinc-500">
            Likes, replies, and follow requests will appear here.
          </p>
        </div>
      ) : (
        <div>
          {items.map((item) => {
            const isBusy = Boolean(item.follow_id && busyFollowId === item.follow_id);
            return (
              <div
                key={item.id}
                className="flex items-start gap-3 border-b border-zinc-800/70 px-4 py-3.5 transition hover:bg-zinc-900/25"
              >
                <div className="relative shrink-0">
                  <Link to={`/u/${item.actor.username}`}>
                    <Avatar
                      src={item.actor.avatar_url}
                      displayName={item.actor.display_name}
                      username={item.actor.username}
                      color={item.actor.avatar_color}
                      size="md"
                    />
                  </Link>
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-[#09090b] ${
                      item.kind === 'like'
                        ? 'bg-rose-500 text-white'
                        : item.kind === 'reply'
                        ? 'bg-sky-500 text-white'
                        : 'bg-emerald-500 text-white'
                    }`}
                  >
                    {item.kind === 'like' ? (
                      <Heart className="h-2.5 w-2.5 fill-white" />
                    ) : item.kind === 'reply' ? (
                      <MessageSquare className="h-2.5 w-2.5" />
                    ) : (
                      <UserPlus className="h-2.5 w-2.5" />
                    )}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs leading-relaxed text-zinc-300">
                      <Link
                        to={`/u/${item.actor.username}`}
                        className="inline-flex items-center gap-0.5 font-semibold text-zinc-100 hover:underline"
                      >
                        <span>@{item.actor.username}</span>
                        <VerifiedBadge
                          verified={item.actor.is_verified}
                          type={item.actor.verification_type}
                          size="xs"
                        />
                      </Link>{' '}
                      {item.kind === 'like' && 'liked your post'}
                      {item.kind === 'reply' && 'replied to your post'}
                      {item.kind === 'follow' && 'started following you'}
                      {item.kind === 'follow_request' && 'requested to follow you'}
                    </p>
                    <span className="shrink-0 text-[11px] text-zinc-500">
                      {formatRelativeTime(item.created_at)}
                    </span>
                  </div>

                  {item.snippet && (
                    <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{item.snippet}</p>
                  )}

                  {item.kind === 'follow_request' && item.follow_id && (
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRequestAction(item.follow_id!, true)}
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
                        onClick={() => void handleRequestAction(item.follow_id!, false)}
                        className="flex items-center gap-1 rounded-full border border-zinc-800 px-3 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-red-900/60 hover:bg-red-950/30 hover:text-red-300 disabled:opacity-50"
                      >
                        <X className="h-3 w-3" />
                        Decline
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
