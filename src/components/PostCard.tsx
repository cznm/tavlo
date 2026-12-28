import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, MessageSquare, Star, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { PostItem } from '../lib/types';
import { formatRelativeTime } from '../lib/utils';
import { Avatar } from './Avatar';
import { ConfirmModal } from './ConfirmModal';
import { VerifiedBadge } from './VerifiedBadge';

interface PostCardProps {
  post: PostItem;
  onToggleLike: (post: PostItem) => void;
  onOpenReplies: (post: PostItem) => void;
  onDeletePost: (post: PostItem) => Promise<void>;
}

export function PostCard({ post, onToggleLike, onOpenReplies, onDeletePost }: PostCardProps) {
  const { user } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isOwner = Boolean(user && user.id === post.user_id);

  const handleConfirmDelete = async () => {
    setDeleting(true);
    try {
      await onDeletePost(post);
      setConfirmOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <article className="border-b border-zinc-800/80 px-4 py-4 transition-colors hover:bg-zinc-900/20">
        {/* Inline avatar + @username · timestamp */}
        <div className="flex items-center justify-between gap-2">
          <Link
            to={`/u/${post.author.username}`}
            className="flex min-w-0 items-center gap-2 group"
          >
            <Avatar
              src={post.author.avatar_url}
              displayName={post.author.display_name}
              username={post.author.username}
              color={post.author.avatar_color}
              size="sm"
            />
            <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
              <span className="flex min-w-0 items-center gap-1 truncate font-medium text-zinc-100 group-hover:underline">
                <span className="truncate">@{post.author.username}</span>
                <VerifiedBadge
                  verified={post.author.is_verified}
                  type={post.author.verification_type}
                  size="xs"
                />
              </span>
              <span className="text-zinc-600">·</span>
              <time
                dateTime={post.created_at}
                title={new Date(post.created_at).toLocaleString()}
                className="shrink-0 text-xs text-zinc-500"
              >
                {formatRelativeTime(post.created_at)}
              </time>
              {post.audience === 'close_friends' && (
                <span className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                  <Star className="h-2.5 w-2.5 fill-emerald-400" />
                  Close Friends
                </span>
              )}
            </div>
          </Link>

          {isOwner && (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              aria-label="Delete post"
              className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-600 transition hover:bg-red-950/40 hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Post body */}
        {post.content && (
          <p className="mt-2.5 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-zinc-100">
            {post.content}
          </p>
        )}

        {post.image_url && (
          <div className="mt-3 overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-950">
            <img
              src={post.image_url}
              alt={`Post by @${post.author.username}`}
              className="max-h-[460px] w-full object-cover"
              loading="lazy"
            />
          </div>
        )}

        {/* Actions */}
        <div className="mt-3 flex items-center gap-5">
          <button
            type="button"
            onClick={() => onToggleLike(post)}
            aria-label={post.liked_by_me ? 'Unlike post' : 'Like post'}
            className={`group flex items-center gap-1.5 text-xs transition ${
              post.liked_by_me ? 'text-rose-400' : 'text-zinc-500 hover:text-rose-400'
            }`}
          >
            <Heart
              className={`h-4 w-4 transition-transform group-active:scale-90 ${
                post.liked_by_me ? 'fill-rose-400' : ''
              }`}
            />
            <span className="tabular-nums">{post.like_count}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenReplies(post)}
            aria-label="Open replies"
            className="flex items-center gap-1.5 text-xs text-zinc-500 transition hover:text-zinc-200"
          >
            <MessageSquare className="h-4 w-4" />
            <span className="tabular-nums">{post.reply_count}</span>
          </button>
        </div>
      </article>

      <ConfirmModal
        open={confirmOpen}
        title="Delete post?"
        description="This permanently removes your post, its replies, and any attached image."
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
