import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, MessageCircle, Search, X } from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { useAuth } from '../contexts/AuthContext';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { PROFILE_SELECT, type ConversationPreview, type Profile } from '../lib/types';
import { formatRelativeTime, getReadableError, normalizeUsername } from '../lib/utils';

interface ConversationRow {
  id: string;
  user_a: string;
  user_b: string;
  updated_at: string;
  profile_a: Profile;
  profile_b: Profile;
}

interface LastMessageRow {
  conversation_id: string;
  content: string;
  audio_url: string | null;
  sender_id: string;
  created_at: string;
}

export function MessagesPage() {
  const { user, openAuthModal } = useAuth();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<ConversationPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Profile[]>([]);
  const [searching, setSearching] = useState(false);
  const [startingUserId, setStartingUserId] = useState<string | null>(null);

  const loadConversations = useCallback(async () => {
    if (!isSupabaseConfigured || !user) {
      setConversations([]);
      setLoading(false);
      return;
    }

    setError(null);
    try {
      const { data, error: convErr } = await supabase
        .from('conversations')
        .select(
          `id, user_a, user_b, updated_at, profile_a:profiles!conversations_user_a_fkey(${PROFILE_SELECT}), profile_b:profiles!conversations_user_b_fkey(${PROFILE_SELECT})`
        )
        .or(`user_a.eq.${user.id},user_b.eq.${user.id}`)
        .order('updated_at', { ascending: false });

      if (convErr) throw convErr;
      const convRows = (data as unknown as ConversationRow[]) ?? [];

      if (convRows.length === 0) {
        setConversations([]);
        return;
      }

      const convIds = convRows.map((c) => c.id);
      const [{ data: msgData }, { data: nickData }] = await Promise.all([
        supabase
          .from('messages')
          .select('conversation_id, content, audio_url, sender_id, created_at')
          .in('conversation_id', convIds)
          .order('created_at', { ascending: false }),
        supabase
          .from('conversation_nicknames')
          .select('conversation_id, target_user_id, nickname')
          .in('conversation_id', convIds),
      ]);

      // Mark unread incoming messages as delivered while viewing inbox
      void Promise.all(
        convIds.map((cid) =>
          supabase.rpc('mark_conversation_delivered', { p_conversation_id: cid })
        )
      );

      const lastByConv = new Map<string, LastMessageRow>();
      for (const m of (msgData as LastMessageRow[]) ?? []) {
        if (!lastByConv.has(m.conversation_id)) {
          lastByConv.set(m.conversation_id, m);
        }
      }

      const nickMap = new Map<string, string>();
      for (const n of (nickData as
        | { conversation_id: string; target_user_id: string; nickname: string }[]
        | null) ?? []) {
        nickMap.set(`${n.conversation_id}:${n.target_user_id}`, n.nickname);
      }

      const previews: ConversationPreview[] = convRows
        .map((c) => {
          const other = c.user_a === user.id ? c.profile_b : c.profile_a;
          const last = lastByConv.get(c.id) ?? null;
          const otherNickname = other ? nickMap.get(`${c.id}:${other.id}`) ?? null : null;
          return {
            id: c.id,
            other_user: other,
            other_nickname: otherNickname,
            last_message: last
              ? {
                  content: last.content,
                  audio_url: last.audio_url ?? null,
                  sender_id: last.sender_id,
                  created_at: last.created_at,
                }
              : null,
            updated_at: last?.created_at ?? c.updated_at,
          };
        })
        .filter((c) => Boolean(c.other_user))
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());

      setConversations(previews);
    } catch (err) {
      setError(getReadableError(err, 'Could not load conversations.'));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    setLoading(true);
    void loadConversations();
  }, [loadConversations]);

  // Realtime updates for conversation list & nicknames
  useEffect(() => {
    if (!isSupabaseConfigured || !user) return;
    const channel = supabase
      .channel(`messages-list-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        () => {
          void loadConversations();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'conversation_nicknames' },
        () => {
          void loadConversations();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, loadConversations]);

  // Debounced @username search
  useEffect(() => {
    const clean = normalizeUsername(query);
    if (!clean || !user || !isSupabaseConfigured) {
      setSearchResults([]);
      setSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const { data, error: searchErr } = await supabase
          .from('profiles')
          .select(PROFILE_SELECT)
          .neq('id', user.id)
          .ilike('username', `%${clean}%`)
          .order('username', { ascending: true })
          .limit(10);

        if (searchErr) throw searchErr;
        setSearchResults((data as unknown as Profile[]) ?? []);
      } catch (err) {
        console.error(err);
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [query, user]);

  const handleStartChat = async (otherUser: Profile) => {
    if (!user) return;
    setStartingUserId(otherUser.id);
    setError(null);
    try {
      const { data: convId, error: rpcErr } = await supabase.rpc('get_or_create_conversation', {
        other_user_id: otherUser.id,
      });
      if (rpcErr) throw rpcErr;
      navigate(`/messages/${convId}`);
    } catch (err) {
      setError(getReadableError(err, 'Could not start conversation.'));
    } finally {
      setStartingUserId(null);
    }
  };

  if (!user) {
    return (
      <div className="px-6 py-20 text-center">
        <MessageCircle className="mx-auto h-8 w-8 text-zinc-600" />
        <p className="mt-3 text-sm font-medium text-zinc-200">Direct Messages</p>
        <p className="mx-auto mt-1.5 max-w-xs text-xs text-zinc-500">
          Log in to search users by @username and chat 1-on-1 in realtime.
        </p>
        <button
          type="button"
          onClick={() => openAuthModal('login', 'Log in to access direct messages.')}
          className="mt-5 rounded-full bg-zinc-100 px-5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
        >
          Log in
        </button>
      </div>
    );
  }

  const showSearch = normalizeUsername(query).length > 0;

  return (
    <div>
      <div className="border-b border-zinc-800/80 px-4 py-3.5">
        <h1 className="text-base font-semibold tracking-tight text-zinc-100">Messages</h1>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by @username to start a chat..."
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2 pl-9 pr-9 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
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
      </div>

      {error && (
        <div className="mx-4 mt-3 rounded-xl border border-red-900/60 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Search results mode */}
      {showSearch ? (
        <div>
          <div className="border-b border-zinc-800/60 px-4 py-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            Users
          </div>
          {searching ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
            </div>
          ) : searchResults.length === 0 ? (
            <p className="py-12 text-center text-xs text-zinc-500">
              No users matching &ldquo;@{normalizeUsername(query)}&rdquo;.
            </p>
          ) : (
            <div>
              {searchResults.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  disabled={startingUserId === person.id}
                  onClick={() => void handleStartChat(person)}
                  className="flex w-full items-center justify-between gap-3 border-b border-zinc-800/70 px-4 py-3 text-left transition hover:bg-zinc-900/40 disabled:opacity-60"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar
                      src={person.avatar_url}
                      displayName={person.display_name}
                      username={person.username}
                      color={person.avatar_color}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-sm font-medium text-zinc-100">
                        <span className="truncate">{person.display_name || person.username}</span>
                        <VerifiedBadge
                          verified={person.is_verified}
                          type={person.verification_type}
                          size="xs"
                        />
                      </p>
                      <p className="truncate text-xs text-zinc-500">@{person.username}</p>
                    </div>
                  </div>
                  {startingUserId === person.id ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin text-zinc-400" />
                  ) : (
                    <span className="shrink-0 rounded-full border border-zinc-700 px-3 py-1 text-[11px] font-medium text-zinc-200">
                      Chat
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
        </div>
      ) : conversations.length === 0 ? (
        <div className="px-6 py-16 text-center">
          <p className="text-sm font-medium text-zinc-300">No conversations yet</p>
          <p className="mt-1 text-xs text-zinc-500">
            Search a friend by @username above to send your first message.
          </p>
        </div>
      ) : (
        <div>
          {conversations.map((conv) => (
            <button
              key={conv.id}
              type="button"
              onClick={() => navigate(`/messages/${conv.id}`)}
              className="flex w-full items-center gap-3 border-b border-zinc-800/70 px-4 py-3.5 text-left transition hover:bg-zinc-900/35"
            >
              <Avatar
                src={conv.other_user.avatar_url}
                displayName={conv.other_user.display_name}
                username={conv.other_user.username}
                color={conv.other_user.avatar_color}
                size="md"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="inline-flex min-w-0 items-center gap-1 truncate text-sm font-medium text-zinc-100">
                      <span className="truncate">
                        {conv.other_nickname ||
                          conv.other_user.display_name ||
                          `@${conv.other_user.username}`}
                      </span>
                      <VerifiedBadge
                        verified={conv.other_user.is_verified}
                        type={conv.other_user.verification_type}
                        size="xs"
                      />
                    </span>
                    <span className="truncate text-[11px] text-zinc-500">
                      @{conv.other_user.username}
                    </span>
                  </div>
                  <span className="shrink-0 text-[11px] text-zinc-500">
                    {formatRelativeTime(conv.updated_at)}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs text-zinc-500">
                  {conv.last_message ? (
                    <>
                      {conv.last_message.sender_id === user.id && (
                        <span className="text-zinc-400">You: </span>
                      )}
                      {conv.last_message.audio_url && !conv.last_message.content
                        ? 'Voice note'
                        : conv.last_message.content}
                    </>
                  ) : (
                    <span className="italic text-zinc-600">Say hello</span>
                  )}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
