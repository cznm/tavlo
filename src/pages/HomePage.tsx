import { useCallback, useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { NoteEditorModal } from '../components/NoteEditorModal';
import { NotesBar } from '../components/NotesBar';
import { NoteViewModal } from '../components/NoteViewModal';
import { PostCard } from '../components/PostCard';
import { PostComposer } from '../components/PostComposer';
import { ReplyDrawer } from '../components/ReplyDrawer';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { PROFILE_SELECT, type Audience, type NoteItem, type PostItem, type PostRow, type Profile } from '../lib/types';
import { getReadableError } from '../lib/utils';

interface RawNoteRow {
  id: string;
  user_id: string;
  content: string;
  audience: Audience;
  created_at: string;
  expires_at: string;
  profiles: Profile;
}

export function HomePage() {
  const { user, requireAuth } = useAuth();
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [noteEditorOpen, setNoteEditorOpen] = useState(false);
  const [selectedNote, setSelectedNote] = useState<NoteItem | null>(null);
  const [activeReplyPost, setActiveReplyPost] = useState<PostItem | null>(null);

  const fetchNotes = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data, error: notesErr } = await supabase
      .from('notes')
      .select(`id, user_id, content, audience, created_at, expires_at, profiles(${PROFILE_SELECT})`)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });

    if (notesErr) throw notesErr;
    const rows = (data as unknown as RawNoteRow[]) ?? [];
    setNotes(
      rows
        .filter((r) => r.profiles)
        .map((r) => ({
          id: r.id,
          user_id: r.user_id,
          content: r.content,
          audience: r.audience ?? 'everyone',
          created_at: r.created_at,
          expires_at: r.expires_at,
          author: r.profiles,
        }))
    );
  }, []);

  const fetchPosts = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data, error: postsErr } = await supabase
      .from('posts')
      .select(
        `id, user_id, content, image_url, image_path, audience, created_at, profiles(${PROFILE_SELECT}), likes(user_id), replies(id)`
      )
      .order('created_at', { ascending: false })
      .limit(100);

    if (postsErr) throw postsErr;
    const rows = (data as unknown as PostRow[]) ?? [];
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
  }, [user]);

  const loadAll = useCallback(
    async (isRefresh = false) => {
      if (!isSupabaseConfigured) {
        setLoading(false);
        return;
      }
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        await Promise.all([fetchNotes(), fetchPosts()]);
      } catch (err) {
        setError(getReadableError(err, 'Could not load feed. Have you run supabase/schema.sql?'));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchNotes, fetchPosts]
  );

  useEffect(() => {
    void loadAll(false);
  }, [loadAll]);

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
      // Revert optimistic update on failure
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

  const handleReplyCountChange = (postId: string, delta: number) => {
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, reply_count: Math.max(0, p.reply_count + delta) } : p
      )
    );
  };

  const myNote = user ? notes.find((n) => n.user_id === user.id) ?? null : null;

  return (
    <div>
      <NotesBar
        notes={notes}
        onEditOwnNote={() => setNoteEditorOpen(true)}
        onSelectNote={(note) => setSelectedNote(note)}
      />

      <PostComposer onPosted={() => void fetchPosts()} />

      <div className="flex items-center justify-between border-b border-zinc-800/60 px-4 py-2">
        <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
          Latest
        </span>
        {isSupabaseConfigured && (
          <button
            type="button"
            onClick={() => void loadAll(true)}
            disabled={refreshing}
            className="flex items-center gap-1 rounded-full px-2 py-1 text-[11px] text-zinc-500 transition hover:bg-zinc-900 hover:text-zinc-200 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        )}
      </div>

      {error && (
        <div className="mx-4 mt-4 rounded-xl border border-red-900/60 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center gap-2 py-16 text-zinc-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span className="text-xs">Loading feed...</span>
        </div>
      ) : !isSupabaseConfigured ? (
        <div className="px-6 py-16 text-center">
          <p className="text-sm font-medium text-zinc-200">Welcome to Tavlo</p>
          <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-zinc-500">
            Your minimal dark feed is ready. Connect your Supabase project in{' '}
            <code className="rounded bg-zinc-900 px-1 py-0.5 text-zinc-300">.env</code> to load
            posts, notes, profiles, and realtime DMs.
          </p>
        </div>
      ) : posts.length === 0 ? (
        <div className="px-6 py-16 text-center">
          <p className="text-sm font-medium text-zinc-300">No posts yet</p>
          <p className="mt-1 text-xs text-zinc-500">
            Start the conversation by sharing the first post above.
          </p>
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

      <NoteEditorModal
        open={noteEditorOpen}
        existingNote={myNote}
        onClose={() => setNoteEditorOpen(false)}
        onSaved={() => void fetchNotes()}
      />

      <NoteViewModal note={selectedNote} onClose={() => setSelectedNote(null)} />

      <ReplyDrawer
        post={activeReplyPost}
        onClose={() => setActiveReplyPost(null)}
        onReplyCountChange={handleReplyCountChange}
      />
    </div>
  );
}
