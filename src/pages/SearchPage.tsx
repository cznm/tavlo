import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Lock, Search, X } from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { PostCard } from '../components/PostCard';
import { ReplyDrawer } from '../components/ReplyDrawer';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { PROFILE_SELECT, type PostItem, type PostRow, type Profile } from '../lib/types';
import { getReadableError, normalizeUsername } from '../lib/utils';

type SearchTab = 'all' | 'users' | 'posts';

export function SearchPage() {
  const { user, requireAuth } = useAuth();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<SearchTab>('all');
  const [users, setUsers] = useState<Profile[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeReplyPost, setActiveReplyPost] = useState<PostItem | null>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed || !isSupabaseConfigured) {
      setUsers([]);
      setPosts([]);
      setLoading(false);
      setError(null);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const cleanUserQuery = normalizeUsername(trimmed);
        const [usersRes, postsRes] = await Promise.all([
          supabase
            .from('profiles')
            .select(PROFILE_SELECT)
            .or(`username.ilike.%${cleanUserQuery || trimmed}%,display_name.ilike.%${trimmed}%`)
            .order('username', { ascending: true })
            .limit(15),
          supabase
            .from('posts')
            .select(
              `id, user_id, content, image_url, image_path, audience, created_at, profiles(${PROFILE_SELECT}), likes(user_id), replies(id)`
            )
            .ilike('content', `%${trimmed}%`)
            .order('created_at', { ascending: false })
            .limit(25),
        ]);

        if (usersRes.error) throw usersRes.error;
        if (postsRes.error) throw postsRes.error;

        setUsers((usersRes.data as unknown as Profile[]) ?? []);
        const rows = (postsRes.data as unknown as PostRow[]) ?? [];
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
        setError(getReadableError(err, 'Search failed.'));
      } finally {
        setLoading(false);
      }
    }, 240);

    return () => clearTimeout(timer);
  }, [query, user]);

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
        await supabase.from('likes').delete().eq('post_id', post.id).eq('user_id', user.id);
      } else {
        await supabase.from('likes').insert({ post_id: post.id, user_id: user.id });
      }
    } catch {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id ? { ...p, liked_by_me: wasLiked, like_count: post.like_count } : p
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

  const hasQuery = query.trim().length > 0;
  const showUsers = tab === 'all' || tab === 'users';
  const showPosts = tab === 'all' || tab === 'posts';

  return (
    <div>
      <div className="border-b border-zinc-800/80 px-4 pb-0 pt-3.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search @usernames or posts..."
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pl-9 pr-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="mt-3 flex gap-4">
          {(['all', 'users', 'posts'] as SearchTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`border-b-2 pb-2.5 text-xs font-medium capitalize transition ${
                tab === t
                  ? 'border-zinc-100 text-zinc-100'
                  : 'border-transparent text-zinc-500 hover:text-zinc-300'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mx-4 mt-3 rounded-xl border border-red-900/60 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {!hasQuery ? (
        <div className="px-6 py-16 text-center">
          <Search className="mx-auto h-7 w-7 text-zinc-700" />
          <p className="mt-3 text-sm font-medium text-zinc-300">Search Tavlo</p>
          <p className="mt-1 text-xs text-zinc-500">
            Find people by @username or search text across posts you can see.
          </p>
        </div>
      ) : loading ? (
        <div className="flex justify-center py-14">
          <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
        </div>
      ) : (showUsers ? users.length : 0) + (showPosts ? posts.length : 0) === 0 ? (
        <p className="py-14 text-center text-xs text-zinc-500">
          No results for &ldquo;{query.trim()}&rdquo;.
        </p>
      ) : (
        <div>
          {showUsers && users.length > 0 && (
            <section>
              {tab === 'all' && (
                <div className="border-b border-zinc-800/60 px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  People
                </div>
              )}
              {users.map((person) => (
                <Link
                  key={person.id}
                  to={`/u/${person.username}`}
                  className="flex items-center gap-3 border-b border-zinc-800/70 px-4 py-3 transition hover:bg-zinc-900/35"
                >
                  <Avatar
                    src={person.avatar_url}
                    displayName={person.display_name}
                    username={person.username}
                    color={person.avatar_color}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1 truncate text-sm font-medium text-zinc-100">
                      <span className="truncate">{person.display_name || person.username}</span>
                      <VerifiedBadge
                        verified={person.is_verified}
                        type={person.verification_type}
                        size="xs"
                      />
                      {person.is_private && <Lock className="h-3 w-3 shrink-0 text-zinc-500" />}
                    </p>
                    <p className="truncate text-xs text-zinc-500">@{person.username}</p>
                  </div>
                </Link>
              ))}
            </section>
          )}

          {showPosts && posts.length > 0 && (
            <section>
              {tab === 'all' && (
                <div className="border-b border-zinc-800/60 px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                  Posts
                </div>
              )}
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  onToggleLike={(p) => void handleToggleLike(p)}
                  onOpenReplies={(p) => setActiveReplyPost(p)}
                  onDeletePost={handleDeletePost}
                />
              ))}
            </section>
          )}
        </div>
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
