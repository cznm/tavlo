import { useEffect, useState, type FormEvent } from 'react';
import { Globe, Loader2, Star, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import type { Audience, NoteItem } from '../lib/types';
import { formatTimeRemaining, getReadableError } from '../lib/utils';
import { Avatar } from './Avatar';

interface NoteEditorModalProps {
  open: boolean;
  existingNote: NoteItem | null;
  onClose: () => void;
  onSaved: () => void;
}

const MAX_NOTE_LEN = 60;

export function NoteEditorModal({ open, existingNote, onClose, onSaved }: NoteEditorModalProps) {
  const { user, profile } = useAuth();
  const [content, setContent] = useState('');
  const [audience, setAudience] = useState<Audience>('everyone');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setContent(existingNote?.content ?? '');
      setAudience(existingNote?.audience ?? 'everyone');
      setError(null);
    }
  }, [open, existingNote]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !deleting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, deleting, onClose]);

  if (!open || !user) return null;

  const trimmed = content.trim();
  const remaining = MAX_NOTE_LEN - content.length;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!trimmed) {
      setError('Write something before sharing your note.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const now = new Date();
      const expires = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const { error: upsertErr } = await supabase.from('notes').upsert(
        {
          user_id: user.id,
          content: trimmed,
          audience,
          created_at: now.toISOString(),
          expires_at: expires.toISOString(),
        },
        { onConflict: 'user_id' }
      );
      if (upsertErr) throw upsertErr;
      onSaved();
      onClose();
    } catch (err) {
      setError(getReadableError(err, 'Could not save your note.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existingNote) return;
    setDeleting(true);
    setError(null);
    try {
      const { error: delErr } = await supabase
        .from('notes')
        .delete()
        .eq('user_id', user.id);
      if (delErr) throw delErr;
      onSaved();
      onClose();
    } catch (err) {
      setError(getReadableError(err, 'Could not delete your note.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={() => !saving && !deleting && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Your note"
        className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-[#111114] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              {existingNote ? 'Edit your note' : 'Share a note'}
            </h2>
            <p className="text-[11px] text-zinc-500">
              {existingNote
                ? `Active · ${formatTimeRemaining(existingNote.expires_at)}`
                : 'Visible at the top of the feed for 24 hours'}
            </p>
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

        {/* Live bubble preview */}
        <div className="mb-4 flex flex-col items-center py-2">
          <div
            className={`mb-2 max-w-[220px] rounded-2xl border px-3.5 py-2 text-center text-xs shadow-lg transition ${
              audience === 'close_friends'
                ? 'border-emerald-500/60 bg-[#131f1a] text-emerald-100'
                : 'border-zinc-700 bg-[#1a1a20] text-zinc-100'
            }`}
          >
            {trimmed ? content : <span className="text-zinc-500">Drop a thought...</span>}
          </div>
          <div
            className={`rounded-full p-[2px] transition ${
              audience === 'close_friends' ? 'ring-2 ring-emerald-500/85' : ''
            }`}
          >
            <Avatar
              src={profile?.avatar_url}
              displayName={profile?.display_name}
              username={profile?.username}
              color={profile?.avatar_color}
              size="lg"
            />
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-3">
          {/* Audience selector */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800/80 bg-zinc-950 p-1">
            <button
              type="button"
              onClick={() => setAudience('everyone')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium transition ${
                audience === 'everyone'
                  ? 'bg-zinc-800 text-zinc-100'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Globe className="h-3 w-3" />
              Everyone
            </button>
            <button
              type="button"
              onClick={() => setAudience('close_friends')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-medium transition ${
                audience === 'close_friends'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Star className={`h-3 w-3 ${audience === 'close_friends' ? 'fill-emerald-400 text-emerald-400' : ''}`} />
              Close Friends
            </button>
          </div>
          <div>
            <input
              type="text"
              autoFocus
              value={content}
              onChange={(e) => setContent(e.target.value.slice(0, MAX_NOTE_LEN))}
              placeholder="What's on your mind?"
              maxLength={MAX_NOTE_LEN}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
            <div className="mt-1.5 flex items-center justify-between text-[11px]">
              <span className="text-zinc-500">1 active note per account</span>
              <span className={remaining <= 10 ? 'text-amber-400' : 'text-zinc-500'}>
                {remaining} left
              </span>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-1">
            {existingNote && (
              <button
                type="button"
                disabled={saving || deleting}
                onClick={handleDelete}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 px-3.5 py-2.5 text-xs font-medium text-red-400 transition hover:border-red-900/60 hover:bg-red-950/30 disabled:opacity-50"
              >
                {deleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Delete
              </button>
            )}
            <button
              type="submit"
              disabled={saving || deleting || !trimmed}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-100 py-2.5 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {existingNote ? 'Update note' : 'Share note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
