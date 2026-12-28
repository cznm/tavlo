import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, MessageCircle, Star, User, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import type { NoteItem } from '../lib/types';
import { formatTimeRemaining, getReadableError } from '../lib/utils';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';

interface NoteViewModalProps {
  note: NoteItem | null;
  onClose: () => void;
}

export function NoteViewModal({ note, onClose }: NoteViewModalProps) {
  const { requireAuth } = useAuth();
  const navigate = useNavigate();
  const [startingChat, setStartingChat] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
  }, [note]);

  useEffect(() => {
    if (!note) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [note, onClose]);

  if (!note) return null;

  const handleViewProfile = () => {
    onClose();
    navigate(`/u/${note.author.username}`);
  };

  const handleSendMessage = async () => {
    if (!requireAuth(`Log in to message @${note.author.username}.`)) return;
    setStartingChat(true);
    setError(null);
    try {
      const { data: convId, error: rpcErr } = await supabase.rpc('get_or_create_conversation', {
        other_user_id: note.author.id,
      });
      if (rpcErr) throw rpcErr;
      onClose();
      navigate(`/messages/${convId}`);
    } catch (err) {
      setError(getReadableError(err, 'Could not open chat.'));
    } finally {
      setStartingChat(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-xs rounded-2xl border border-zinc-800 bg-[#111114] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <Avatar
              src={note.author.avatar_url}
              displayName={note.author.display_name}
              username={note.author.username}
              color={note.author.avatar_color}
              size="md"
            />
            <div className="min-w-0">
              <p className="flex items-center gap-1 truncate text-sm font-semibold text-zinc-100">
                <span className="truncate">{note.author.display_name || note.author.username}</span>
                <VerifiedBadge
                  verified={note.author.is_verified}
                  type={note.author.verification_type}
                  size="xs"
                />
              </p>
              <p className="truncate text-xs text-zinc-500">
                @{note.author.username} · {formatTimeRemaining(note.expires_at)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {note.audience === 'close_friends' && (
          <div className="mt-3 flex justify-center">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300 ring-1 ring-emerald-500/30">
              <Star className="h-2.5 w-2.5 fill-emerald-400" />
              Close Friends
            </span>
          </div>
        )}

        <div
          className={`my-4 rounded-2xl border px-4 py-3.5 text-center text-sm leading-relaxed ${
            note.audience === 'close_friends'
              ? 'border-emerald-500/40 bg-[#131f1a] text-emerald-50'
              : 'border-zinc-700/80 bg-[#1a1a20] text-zinc-100'
          }`}
        >
          {note.content}
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleViewProfile}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 py-2.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-900"
          >
            <User className="h-3.5 w-3.5" />
            View Profile
          </button>
          <button
            type="button"
            disabled={startingChat}
            onClick={handleSendMessage}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-zinc-100 py-2.5 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-60"
          >
            {startingChat ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <MessageCircle className="h-3.5 w-3.5" />
            )}
            Send Message
          </button>
        </div>
      </div>
    </div>
  );
}
