import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getNotifSeenKey } from '../pages/NotificationsPage';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';

export function TopHeader() {
  const { user, profile, openAuthModal, signOut } = useAuth();
  const navigate = useNavigate();
  const [hasUnread, setHasUnread] = useState(false);

  const checkUnread = useCallback(async () => {
    if (!isSupabaseConfigured || !user) {
      setHasUnread(false);
      return;
    }

    const seenAt = localStorage.getItem(getNotifSeenKey(user.id)) ?? '1970-01-01T00:00:00.000Z';

    const [pendingRes, recentFollowsRes, recentLikesRes, recentRepliesRes] = await Promise.all([
      supabase
        .from('follows')
        .select('id', { count: 'exact', head: true })
        .eq('following_id', user.id)
        .eq('status', 'pending'),
      supabase
        .from('follows')
        .select('id', { count: 'exact', head: true })
        .eq('following_id', user.id)
        .gt('created_at', seenAt),
      supabase
        .from('likes')
        .select('id, posts!inner(user_id)', { count: 'exact', head: true })
        .eq('posts.user_id', user.id)
        .neq('user_id', user.id)
        .gt('created_at', seenAt),
      supabase
        .from('replies')
        .select('id, posts!inner(user_id)', { count: 'exact', head: true })
        .eq('posts.user_id', user.id)
        .neq('user_id', user.id)
        .gt('created_at', seenAt),
    ]);

    const total =
      (pendingRes.count ?? 0) +
      (recentFollowsRes.count ?? 0) +
      (recentLikesRes.count ?? 0) +
      (recentRepliesRes.count ?? 0);

    setHasUnread(total > 0);
  }, [user]);

  useEffect(() => {
    void checkUnread();
    const onRead = () => setHasUnread(false);
    window.addEventListener('tavlo-notifications-read', onRead);
    const interval = setInterval(() => void checkUnread(), 30_000);
    return () => {
      window.removeEventListener('tavlo-notifications-read', onRead);
      clearInterval(interval);
    };
  }, [checkUnread]);

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090b]/85 backdrop-blur-md pt-safe">
      <div className="mx-auto flex h-14 max-w-[600px] items-center justify-between px-4">
        <Link
          to="/"
          className="flex items-center gap-2 text-zinc-100 hover:opacity-90 transition-opacity outline-none focus-visible:outline-none"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-100 text-xs font-bold tracking-tight text-zinc-950">
            T
          </span>
          <span className="text-[17px] font-semibold tracking-tight">Tavlo</span>
        </Link>

        <div className="flex items-center gap-1.5">
          <Link
            to="/search"
            title="Search"
            aria-label="Search users and posts"
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-900 hover:text-zinc-100 outline-none focus-visible:outline-none"
          >
            <Search className="h-4 w-4" />
          </Link>

          {user && profile ? (
            <>
              <Link
                to="/notifications"
                title="Notifications"
                aria-label="Notifications"
                className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-900 hover:text-zinc-100 outline-none focus-visible:outline-none"
              >
                <Bell className="h-4 w-4" />
                {hasUnread && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-[#09090b]" />
                )}
              </Link>

              <Link
                to="/profile"
                className="flex items-center gap-2 rounded-full border border-zinc-800/80 bg-zinc-900/70 p-0.5 sm:py-1 sm:pl-1 sm:pr-2.5 text-xs text-zinc-300 transition hover:border-zinc-700 hover:text-white outline-none focus-visible:outline-none"
              >
                <Avatar
                  src={profile.avatar_url}
                  displayName={profile.display_name}
                  username={profile.username}
                  color={profile.avatar_color}
                  size="xs"
                />
                <span className="hidden max-w-[110px] items-center gap-1 truncate font-medium sm:inline-flex">
                  <span className="truncate">@{profile.username}</span>
                  <VerifiedBadge
                    verified={profile.is_verified}
                    type={profile.verification_type}
                    size="xs"
                  />
                </span>
              </Link>

              <button
                type="button"
                onClick={handleSignOut}
                title="Log out"
                aria-label="Log out"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-zinc-800/80 text-zinc-400 transition hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="rounded-full px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('signup')}
                className="rounded-full bg-zinc-100 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white"
              >
                Sign up
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
