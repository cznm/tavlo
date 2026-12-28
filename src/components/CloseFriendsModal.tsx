import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, Search, Star, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { PROFILE_SELECT, type Profile } from '../lib/types';
import { getReadableError, normalizeUsername } from '../lib/utils';
import { Avatar } from './Avatar';

interface CloseFriendsModalProps {
  open: boolean;
  onClose: () => void;
  onChanged?: (count: number) => void;
}

interface FollowingRow {
  following_id: string;
  profiles: Profile;
}

export function CloseFriendsModal({ open, onClose, onChanged }: CloseFriendsModalProps) {
  const { user } = useAuth();
  const [following, setFollowing] = useState<Profile[]>([]);
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [{ data: followData, error: fErr }, { data: cfData, error: cfErr }] =
        await Promise.all([
          supabase
            .from('follows')
            .select(`following_id, profiles!follows_following_id_fkey(${PROFILE_SELECT})`)
            .eq('follower_id', user.id)
            .eq('status', 'accepted'),
          supabase.from('close_friends').select('friend_id').eq('user_id', user.id),
        ]);

      if (fErr) throw fErr;
      if (cfErr) throw cfErr;

      const people = ((followData as unknown as FollowingRow[]) ?? [])
        .map((r) => r.profiles)
        .filter(Boolean)
        .sort((a, b) => a.username.localeCompare(b.username));

      const ids = new Set<string>(((cfData as { friend_id: string }[]) ?? []).map((r) => r.friend_id));
      setFollowing(people);
      setFriendIds(ids);
      onChanged?.(ids.size);
    } catch (err) {
      setError(getReadableError(err, 'Could not load close friends.'));
    } finally {
      setLoading(false);
    }
  }, [user, onChanged]);

  useEffect(() => {
    if (open) {
      setQuery('');
      void load();
    }
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !user) return null;

  const toggleFriend = async (friendId: string) => {
    const isAdded = friendIds.has(friendId);
    setBusyId(friendId);
    setError(null);
    try {
      if (isAdded) {
        const { error: delErr } = await supabase
          .from('close_friends')
          .delete()
          .eq('user_id', user.id)
          .eq('friend_id', friendId);
        if (delErr) throw delErr;
        setFriendIds((prev) => {
          const next = new Set(prev);
          next.delete(friendId);
          onChanged?.(next.size);
          return next;
        });
      } else {
        const { error: insErr } = await supabase.from('close_friends').insert({
          user_id: user.id,
          friend_id: friendId,
        });
        if (insErr) throw insErr;
        setFriendIds((prev) => {
          const next = new Set(prev);
          next.add(friendId);
          onChanged?.(next.size);
          return next;
        });
      }
    } catch (err) {
      setError(getReadableError(err, 'Could not update Close Friends.'));
    } finally {
      setBusyId(null);
    }
  };

  const cleanQuery = normalizeUsername(query);
  const filtered = cleanQuery
    ? following.filter(
        (p) =>
          p.username.includes(cleanQuery) ||
          p.display_name.toLowerCase().includes(cleanQuery)
      )
    : following;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Close Friends"
        className="flex max-h-[80vh] w-full max-w-sm flex-col rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
              <Star className="h-3.5 w-3.5 fill-emerald-400" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Close Friends</h2>
              <p className="text-[11px] text-zinc-500">{friendIds.size} selected</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-zinc-800/60 px-4 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter people you follow..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
            />
          </div>
          <p className="mt-2 text-[11px] text-zinc-500">
            Only people on this list see your Close Friends posts and green-ring notes.
          </p>
        </div>

        <div className="dark-scrollbar flex-1 overflow-y-auto px-2 py-2">
          {error && (
            <div className="mx-2 mb-2 rounded-xl border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
            </div>
          ) : following.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-xs font-medium text-zinc-300">You&apos;re not following anyone yet</p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Follow someone first to add them to your Close Friends list.
              </p>
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-zinc-500">No matches found.</p>
          ) : (
            <div className="space-y-0.5">
              {filtered.map((person) => {
                const isAdded = friendIds.has(person.id);
                const isBusy = busyId === person.id;
                return (
                  <button
                    key={person.id}
                    type="button"
                    disabled={isBusy}
                    onClick={() => void toggleFriend(person.id)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-zinc-900/60 disabled:opacity-60"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar
                        src={person.avatar_url}
                        displayName={person.display_name}
                        username={person.username}
                        color={person.avatar_color}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-zinc-100">
                          {person.display_name || person.username}
                        </p>
                        <p className="truncate text-[11px] text-zinc-500">@{person.username}</p>
                      </div>
                    </div>

                    <span
                      className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium transition ${
                        isAdded
                          ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                          : 'border border-zinc-700 text-zinc-300'
                      }`}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : isAdded ? (
                        <>
                          <Check className="h-3 w-3" />
                          Added
                        </>
                      ) : (
                        'Add'
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="border-t border-zinc-800/80 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-zinc-100 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
