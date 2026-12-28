import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Send, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { PROFILE_SELECT, type PostItem, type Profile, type ReplyItem } from '../lib/types';
import { formatRelativeTime, getReadableError } from '../lib/utils';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';

interface ReplyDrawerProps {
  post: PostItem | null;
  onClose: () => void;
  onReplyCountChange: (postId: string, delta: number) => void;
}

interface RawReplyRow {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  created_at: string;
  profiles: Profile;
}

export function ReplyDrawer({ post, onClose, onReplyCountChange }: ReplyDrawerProps) {
  const { user, profile, requireAuth } = useAuth();
  const [replies, setReplies] = useState<ReplyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [content, setContent] = useState('');
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadReplies = useCallback(async (postId: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchErr } = await supabase
        .from('replies')
        .select(`id, post_id, user_id, content, created_at, profiles(${PROFILE_SELECT})`)
        .eq('post_id', postId)
        .order('created_at', { ascending: true });

      if (fetchErr) throw fetchErr;
      const rows = (data as unknown as RawReplyRow[]) ?? [];
      setReplies(
        rows.map((r) => ({
          id: r.id,
          post_id: r.post_id,
          user_id: r.user_id,
          content: r.content,
          created_at: r.created_at,
          author: r.profiles,
        }))
      );
    } catch (err) {
      setError(getReadableError(err, 'Could not load replies.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (post) {
      setContent('');
      void loadReplies(post.id);
    }
  }, [post, loadReplies]);

  useEffect(() => {
    if (!post) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [post, onClose]);

  if (!post) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!requireAuth('Log in to reply to this post.')) return;
    if (!user || !content.trim()) return;

    setSending(true);
    setError(null);
    try {
      const { data, error: insErr } = await supabase
        .from('replies')
        .insert({
          post_id: post.id,
          user_id: user.id,
          content: content.trim(),
        })
        .select(`id, post_id, user_id, content, created_at, profiles(${PROFILE_SELECT})`)
        .single();

      if (insErr) throw insErr;
      const row = data as unknown as RawReplyRow;
      setReplies((prev) => [
        ...prev,
        {
          id: row.id,
          post_id: row.post_id,
          user_id: row.user_id,
          content: row.content,
          created_at: row.created_at,
          author: row.profiles,
        },
      ]);
      setContent('');
      onReplyCountChange(post.id, 1);
    } catch (err) {
      setError(getReadableError(err, 'Could not post reply.'));
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (replyId: string) => {
    if (!user) return;
    setDeletingId(replyId);
    setError(null);
    try {
      const { error: delErr } = await supabase
        .from('replies')
        .delete()
        .eq('id', replyId)
        .eq('user_id', user.id);

      if (delErr) throw delErr;
      setReplies((prev) => prev.filter((r) => r.id !== replyId));
      onReplyCountChange(post.id, -1);
    } catch (err) {
      setError(getReadableError(err, 'Could not delete reply.'));
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Replies"
        className="flex max-h-[85vh] w-full max-w-[600px] flex-col rounded-t-2xl border border-zinc-800 bg-[#111114] shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer header */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-100">
            Replies {replies.length > 0 && <span className="text-zinc-500">({replies.length})</span>}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable content */}
        <div className="dark-scrollbar flex-1 overflow-y-auto px-4 py-3">
          {/* Original post preview */}
          <div className="mb-4 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3">
            <div className="flex items-center gap-2 text-xs">
              <Avatar
                src={post.author.avatar_url}
                displayName={post.author.display_name}
                username={post.author.username}
                color={post.author.avatar_color}
                size="xs"
              />
              <span className="font-medium text-zinc-200">@{post.author.username}</span>
              <span className="text-zinc-600">·</span>
              <span className="text-zinc-500">{formatRelativeTime(post.created_at)}</span>
            </div>
            {post.content && (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-zinc-200">
                {post.content}
              </p>
            )}
            {post.image_url && (
              <img
                src={post.image_url}
                alt=""
                className="mt-2 max-h-40 rounded-lg object-cover"
              />
            )}
          </div>

          {error && (
            <div className="mb-3 rounded-xl border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
            </div>
          ) : replies.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500">
              No replies yet. Be the first to chime in.
            </p>
          ) : (
            <div className="space-y-3">
              {replies.map((reply) => {
                const isOwn = Boolean(user && user.id === reply.user_id);
                return (
                  <div
                    key={reply.id}
                    className="flex gap-2.5 border-b border-zinc-800/50 pb-3 last:border-b-0"
                  >
                    <Link to={`/u/${reply.author.username}`} onClick={onClose}>
                      <Avatar
                        src={reply.author.avatar_url}
                        displayName={reply.author.display_name}
                        username={reply.author.username}
                        color={reply.author.avatar_color}
                        size="sm"
                      />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5 text-xs">
                          <Link
                            to={`/u/${reply.author.username}`}
                            onClick={onClose}
                            className="inline-flex min-w-0 items-center gap-0.5 truncate font-medium text-zinc-200 hover:underline"
                          >
                            <span className="truncate">@{reply.author.username}</span>
                            <VerifiedBadge
                              verified={reply.author.is_verified}
                              type={reply.author.verification_type}
                              size="xs"
                            />
                          </Link>
                          <span className="text-zinc-600">·</span>
                          <span className="shrink-0 text-zinc-500">
                            {formatRelativeTime(reply.created_at)}
                          </span>
                        </div>
                        {isOwn && (
                          <button
                            type="button"
                            disabled={deletingId === reply.id}
                            onClick={() => handleDelete(reply.id)}
                            aria-label="Delete reply"
                            className="text-zinc-600 transition hover:text-red-400 disabled:opacity-50"
                          >
                            {deletingId === reply.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-zinc-300">
                        {reply.content}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Reply input */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-zinc-800/80 px-4 py-3 pb-safe"
        >
          {user && profile && (
            <Avatar
              src={profile.avatar_url}
              displayName={profile.display_name}
              username={profile.username}
              color={profile.avatar_color}
              size="sm"
            />
          )}
          <input
            type="text"
            value={content}
            onFocus={() => {
              if (!user) requireAuth('Log in to write a reply.');
            }}
            onChange={(e) => setContent(e.target.value.slice(0, 280))}
            readOnly={!user}
            placeholder={user ? 'Write a reply...' : 'Log in to reply...'}
            maxLength={280}
            className="flex-1 rounded-full border border-zinc-800 bg-zinc-950 px-3.5 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || (Boolean(user) && !content.trim())}
            aria-label="Send reply"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-950 transition hover:bg-white disabled:opacity-40"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      </div>
    </div>
  );
}
