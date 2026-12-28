import { Plus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { NoteItem } from '../lib/types';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';

interface NotesBarProps {
  notes: NoteItem[];
  onEditOwnNote: () => void;
  onSelectNote: (note: NoteItem) => void;
}

export function NotesBar({ notes, onEditOwnNote, onSelectNote }: NotesBarProps) {
  const { user, profile, requireAuth } = useAuth();

  const myNote = user ? notes.find((n) => n.user_id === user.id) ?? null : null;
  const myNoteIsCF = myNote?.audience === 'close_friends';
  const otherNotes = notes.filter((n) => !user || n.user_id !== user.id);

  const handleOwnClick = () => {
    if (!requireAuth('Log in to share a 24-hour note.')) return;
    onEditOwnNote();
  };

  return (
    <section
      aria-label="Notes"
      className="border-b border-zinc-800/80 px-4 pb-3 pt-4"
    >
      <div className="no-scrollbar flex items-end gap-4 overflow-x-auto pb-1 pt-6">
        {/* Own note slot */}
        <button
          type="button"
          onClick={handleOwnClick}
          className="group relative flex w-[72px] shrink-0 flex-col items-center focus:outline-none"
        >
          {/* Floating speech bubble */}
          <div
            className={`absolute -top-6 z-10 max-w-[82px] rounded-2xl border px-2 py-1 text-center text-[10px] leading-tight shadow-md transition ${
              myNote
                ? myNoteIsCF
                  ? 'border-emerald-500/60 bg-[#131f1a] text-emerald-100 group-hover:border-emerald-400'
                  : 'border-zinc-700 bg-[#1a1a20] text-zinc-100 group-hover:border-zinc-500'
                : 'border-zinc-800 bg-zinc-900/95 text-zinc-400 group-hover:border-zinc-700 group-hover:text-zinc-200'
            }`}
          >
            <span className="line-clamp-2 break-words">
              {myNote ? myNote.content : 'Note...'}
            </span>
          </div>
          {/* Thought dot */}
          <span
            className={`absolute top-0 right-4 z-10 h-1.5 w-1.5 rounded-full border ${
              myNote
                ? myNoteIsCF
                  ? 'border-emerald-500/60 bg-[#131f1a]'
                  : 'border-zinc-700 bg-[#1a1a20]'
                : 'border-zinc-800 bg-zinc-900'
            }`}
          />

          <div
            className={`relative rounded-full p-0.5 transition ${
              myNoteIsCF
                ? 'ring-2 ring-emerald-500/85 group-hover:ring-emerald-400'
                : 'ring-1 ring-zinc-800 group-hover:ring-zinc-600'
            }`}
          >
            <Avatar
              src={profile?.avatar_url}
              displayName={profile?.display_name || (user ? 'You' : 'T')}
              username={profile?.username}
              color={profile?.avatar_color || '#27272a'}
              size="lg"
            />
            {!myNote && (
              <span className="absolute bottom-0 right-0 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#09090b] bg-zinc-100 text-zinc-950">
                <Plus className="h-3 w-3" strokeWidth={2.75} />
              </span>
            )}
          </div>
          <span className="mt-1.5 max-w-full truncate text-[11px] font-medium text-zinc-400 group-hover:text-zinc-200">
            Your note
          </span>
        </button>

        {/* Other users' active notes */}
        {otherNotes.map((note) => {
          const isCF = note.audience === 'close_friends';
          return (
            <button
              key={note.id}
              type="button"
              onClick={() => onSelectNote(note)}
              className="group relative flex w-[72px] shrink-0 flex-col items-center focus:outline-none"
            >
              <div
                className={`absolute -top-6 z-10 max-w-[84px] rounded-2xl border px-2 py-1 text-center text-[10px] leading-tight shadow-md transition ${
                  isCF
                    ? 'border-emerald-500/60 bg-[#131f1a] text-emerald-100 group-hover:border-emerald-400'
                    : 'border-zinc-700/90 bg-[#18181d] text-zinc-100 group-hover:border-zinc-500'
                }`}
              >
                <span className="line-clamp-2 break-words">{note.content}</span>
              </div>
              <span
                className={`absolute top-0 right-4 z-10 h-1.5 w-1.5 rounded-full border ${
                  isCF
                    ? 'border-emerald-500/60 bg-[#131f1a]'
                    : 'border-zinc-700/90 bg-[#18181d]'
                }`}
              />

              <div
                className={`rounded-full p-[2px] transition ${
                  isCF
                    ? 'ring-2 ring-emerald-500/85 group-hover:ring-emerald-400'
                    : 'ring-1 ring-zinc-600/80 group-hover:ring-zinc-300'
                }`}
              >
                <Avatar
                  src={note.author.avatar_url}
                  displayName={note.author.display_name}
                  username={note.author.username}
                  color={note.author.avatar_color}
                  size="lg"
                />
              </div>
              <span className="mt-1.5 flex max-w-full items-center gap-0.5 truncate text-[11px] text-zinc-400 group-hover:text-zinc-100">
                <span className="truncate">@{note.author.username}</span>
                <VerifiedBadge
                  verified={note.author.is_verified}
                  type={note.author.verification_type}
                  size="xs"
                />
              </span>
            </button>
          );
        })}

        {otherNotes.length === 0 && (
          <div className="flex h-[56px] items-center pl-1 text-[11px] text-zinc-600">
            {user ? 'Share a quick thought — fades in 24h.' : 'No active notes yet.'}
          </div>
        )}
      </div>
    </section>
  );
}
