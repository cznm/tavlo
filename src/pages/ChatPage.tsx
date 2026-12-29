import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Info,
  Loader2,
  Mic,
  Pencil,
  Phone,
  Reply,
  Send,
  SmilePlus,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { Avatar } from '../components/Avatar';
import { ChatInfoModal } from '../components/ChatInfoModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { ReactionPicker } from '../components/ReactionPicker';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { VoiceNotePlayer } from '../components/VoiceNotePlayer';
import { useAuth } from '../contexts/AuthContext';
import { useCall } from '../contexts/CallContext';
import { getChatTheme } from '../lib/chatThemes';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  PROFILE_SELECT,
  type ChatThemeId,
  type ConversationNickname,
  type MessageItem,
  type MessageReaction,
  type Profile,
} from '../lib/types';
import { formatChatTime, getReadableError } from '../lib/utils';

interface ConversationDetailRow {
  id: string;
  user_a: string;
  user_b: string;
  theme?: ChatThemeId;
  wallpaper_url?: string | null;
  wallpaper_path?: string | null;
  profile_a: Profile;
  profile_b: Profile;
}

const MESSAGE_SELECT =
  'id, conversation_id, sender_id, content, audio_url, audio_path, audio_duration_sec, reply_to_message_id, edited_at, created_at, delivered_at, read_at';

const MAX_RECORD_SEC = 180;

function pickAudioMimeType(): { mimeType: string; ext: string } {
  const candidates: { mimeType: string; ext: string }[] = [
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/mp4', ext: 'mp4' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
    { mimeType: 'audio/ogg', ext: 'ogg' },
  ];
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'audio/webm', ext: 'webm' };
  }
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: '', ext: 'webm' };
}

function formatRecordTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function ChatPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const navigate = useNavigate();
  const { user, profile: myProfile, openAuthModal } = useAuth();
  const { startCall, callStatus } = useCall();

  const [partner, setPartner] = useState<Profile | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [reactions, setReactions] = useState<MessageReaction[]>([]);
  const [nicknames, setNicknames] = useState<Record<string, string>>({});
  const [themeId, setThemeId] = useState<ChatThemeId>('classic');
  const [wallpaperUrl, setWallpaperUrl] = useState<string | null>(null);
  const [wallpaperPath, setWallpaperPath] = useState<string | null>(null);

  const [pickerMsgId, setPickerMsgId] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  // Power-ups: reply, edit, unsend, typing
  const [replyTo, setReplyTo] = useState<MessageItem | null>(null);
  const [editingMsg, setEditingMsg] = useState<MessageItem | null>(null);
  const [unsendTarget, setUnsendTarget] = useState<MessageItem | null>(null);
  const [unsending, setUnsending] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [partnerTyping, setPartnerTyping] = useState(false);

  // Voice note recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);
  const recordMimeRef = useRef<{ mimeType: string; ext: string }>({ mimeType: 'audio/webm', ext: 'webm' });
  const discardAudioRef = useRef(false);

  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const lastTypingEmitRef = useRef<number>(0);
  const typingIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const partnerTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
  }, []);

  const markRead = useCallback(async () => {
    if (!conversationId || !user) return;
    await supabase.rpc('mark_conversation_read', { p_conversation_id: conversationId });
  }, [conversationId, user]);

  const stopRecordingCleanup = useCallback(() => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recordStreamRef.current) {
      recordStreamRef.current.getTracks().forEach((t) => t.stop());
      recordStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setRecording(false);
    setRecordSec(0);
  }, []);

  useEffect(() => {
    return () => {
      discardAudioRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      stopRecordingCleanup();
      if (typingIdleTimerRef.current) clearTimeout(typingIdleTimerRef.current);
      if (partnerTypingTimeoutRef.current) clearTimeout(partnerTypingTimeoutRef.current);
    };
  }, [stopRecordingCleanup]);

  const loadChat = useCallback(async () => {
    if (!isSupabaseConfigured || !user || !conversationId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data: convData, error: convErr } = await supabase
        .from('conversations')
        .select(
          `id, user_a, user_b, theme, wallpaper_url, wallpaper_path, profile_a:profiles!conversations_user_a_fkey(${PROFILE_SELECT}), profile_b:profiles!conversations_user_b_fkey(${PROFILE_SELECT})`
        )
        .eq('id', conversationId)
        .maybeSingle();

      if (convErr) throw convErr;
      if (!convData) {
        setError('Conversation not found.');
        setLoading(false);
        return;
      }

      const detail = convData as unknown as ConversationDetailRow;
      setPartner(detail.user_a === user.id ? detail.profile_b : detail.profile_a);
      setThemeId(detail.theme ?? 'classic');
      setWallpaperUrl(detail.wallpaper_url ?? null);
      setWallpaperPath(detail.wallpaper_path ?? null);

      const [msgRes, nickRes] = await Promise.all([
        supabase
          .from('messages')
          .select(MESSAGE_SELECT)
          .eq('conversation_id', conversationId)
          .order('created_at', { ascending: true }),
        supabase
          .from('conversation_nicknames')
          .select('id, conversation_id, target_user_id, nickname, updated_by, updated_at')
          .eq('conversation_id', conversationId),
      ]);

      if (msgRes.error) throw msgRes.error;
      const loadedMsgs = (msgRes.data as unknown as MessageItem[]) ?? [];
      setMessages(loadedMsgs);

      const nickMap: Record<string, string> = {};
      for (const n of (nickRes.data as ConversationNickname[] | null) ?? []) {
        nickMap[n.target_user_id] = n.nickname;
      }
      setNicknames(nickMap);

      if (loadedMsgs.length > 0) {
        const msgIds = loadedMsgs.map((m) => m.id);
        const { data: rxData } = await supabase
          .from('message_reactions')
          .select('id, message_id, user_id, emoji, created_at')
          .in('message_id', msgIds);
        setReactions((rxData as MessageReaction[]) ?? []);
      } else {
        setReactions([]);
      }

      void markRead();
      setTimeout(() => scrollToBottom('auto'), 40);
    } catch (err) {
      setError(getReadableError(err, 'Could not load chat.'));
    } finally {
      setLoading(false);
    }
  }, [conversationId, user, scrollToBottom, markRead]);

  useEffect(() => {
    void loadChat();
  }, [loadChat]);

  const messageIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    messageIdsRef.current = new Set(messages.map((m) => m.id));
  }, [messages]);

  const messagesById = useMemo(() => {
    const map = new Map<string, MessageItem>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  // Realtime subscriptions (messages CRUD, reactions, theme/wallpaper, nicknames, typing)
  useEffect(() => {
    if (!isSupabaseConfigured || !user || !conversationId) return;

    const channel = supabase
      .channel(`chat-${conversationId}`, {
        config: { broadcast: { self: false } },
      })
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const incoming = payload.new as MessageItem;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
          if (incoming.sender_id !== user.id) {
            setPartnerTyping(false);
            void markRead();
          }
          setTimeout(() => scrollToBottom('smooth'), 30);
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const updated = payload.new as MessageItem;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === updated.id
                ? {
                    ...m,
                    content: updated.content,
                    edited_at: updated.edited_at,
                    delivered_at: updated.delivered_at,
                    read_at: updated.read_at,
                  }
                : m
            )
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'messages',
        },
        (payload) => {
          const oldMsg = payload.old as Partial<MessageItem>;
          if (!oldMsg.id) return;
          setMessages((prev) => prev.filter((m) => m.id !== oldMsg.id));
          setReactions((prev) => prev.filter((r) => r.message_id !== oldMsg.id));
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'message_reactions',
        },
        (payload) => {
          const rx = payload.new as MessageReaction;
          if (!messageIdsRef.current.has(rx.message_id)) return;
          setReactions((prev) => {
            if (
              prev.some(
                (r) =>
                  r.id === rx.id ||
                  (r.message_id === rx.message_id &&
                    r.user_id === rx.user_id &&
                    r.emoji === rx.emoji)
              )
            ) {
              return prev;
            }
            return [...prev, rx];
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'message_reactions',
        },
        (payload) => {
          const oldRx = payload.old as Partial<MessageReaction>;
          if (!oldRx.id) return;
          setReactions((prev) => prev.filter((r) => r.id !== oldRx.id));
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'conversations',
          filter: `id=eq.${conversationId}`,
        },
        (payload) => {
          const row = payload.new as Partial<ConversationDetailRow>;
          if (row.theme) setThemeId(row.theme);
          if ('wallpaper_url' in row) setWallpaperUrl(row.wallpaper_url ?? null);
          if ('wallpaper_path' in row) setWallpaperPath(row.wallpaper_path ?? null);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'conversation_nicknames',
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as Partial<ConversationNickname>;
            if (oldRow.target_user_id) {
              setNicknames((prev) => {
                const next = { ...prev };
                delete next[oldRow.target_user_id!];
                return next;
              });
            }
          } else {
            const row = payload.new as ConversationNickname;
            if (row.target_user_id && row.nickname) {
              setNicknames((prev) => ({
                ...prev,
                [row.target_user_id]: row.nickname,
              }));
            }
          }
        }
      )
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (!payload || payload.userId === user.id) return;
        const isTyping = Boolean(payload.typing);
        setPartnerTyping(isTyping);
        if (partnerTypingTimeoutRef.current) clearTimeout(partnerTypingTimeoutRef.current);
        if (isTyping) {
          partnerTypingTimeoutRef.current = setTimeout(() => {
            setPartnerTyping(false);
          }, 3500);
        }
      })
      .subscribe();

    channelRef.current = channel;

    return () => {
      channelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }, [conversationId, user, scrollToBottom, markRead]);

  const emitTyping = useCallback(
    (isTyping: boolean) => {
      if (!channelRef.current || !user) return;
      void channelRef.current.send({
        type: 'broadcast',
        event: 'typing',
        payload: { userId: user.id, typing: isTyping },
      });
    },
    [user]
  );

  const handleDraftChange = (value: string) => {
    setDraft(value.slice(0, 2000));
    if (typingIdleTimerRef.current) clearTimeout(typingIdleTimerRef.current);

    if (value.trim().length > 0 && !editingMsg) {
      const now = Date.now();
      if (now - lastTypingEmitRef.current > 1500) {
        lastTypingEmitRef.current = now;
        emitTyping(true);
      }
      typingIdleTimerRef.current = setTimeout(() => {
        emitTyping(false);
      }, 2500);
    } else {
      emitTyping(false);
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!user) return;
    const existing = reactions.find(
      (r) => r.message_id === messageId && r.user_id === user.id && r.emoji === emoji
    );

    if (existing) {
      setReactions((prev) => prev.filter((r) => r.id !== existing.id));
      const { error: delErr } = await supabase
        .from('message_reactions')
        .delete()
        .eq('id', existing.id);
      if (delErr) {
        setReactions((prev) => [...prev, existing]);
        setError(getReadableError(delErr, 'Could not remove reaction.'));
      }
    } else {
      const tempId = `temp-${crypto.randomUUID()}`;
      const optimistic: MessageReaction = {
        id: tempId,
        message_id: messageId,
        user_id: user.id,
        emoji,
        created_at: new Date().toISOString(),
      };
      setReactions((prev) => [...prev, optimistic]);
      const { data, error: insErr } = await supabase
        .from('message_reactions')
        .insert({ message_id: messageId, user_id: user.id, emoji })
        .select('id, message_id, user_id, emoji, created_at')
        .single();
      if (insErr) {
        setReactions((prev) => prev.filter((r) => r.id !== tempId));
        setError(getReadableError(insErr, 'Could not add reaction.'));
      } else if (data) {
        const saved = data as MessageReaction;
        setReactions((prev) => {
          const withoutTemp = prev.filter((r) => r.id !== tempId);
          if (withoutTemp.some((r) => r.id === saved.id)) return withoutTemp;
          return [...withoutTemp, saved];
        });
      }
    }
  };

  // Start / Cancel / Send Voice Note
  const startRecording = async () => {
    if (!user || !conversationId || recording || uploadingAudio) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Voice notes are not supported in this browser.');
      return;
    }

    setError(null);
    discardAudioRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordStreamRef.current = stream;
      const chosen = pickAudioMimeType();
      recordMimeRef.current = chosen;

      const recorder = chosen.mimeType
        ? new MediaRecorder(stream, { mimeType: chosen.mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      recordStartRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const shouldDiscard = discardAudioRef.current;
        const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const baseMime = (chosen.mimeType || 'audio/webm').split(';')[0];
        const blob = new Blob(audioChunksRef.current, { type: baseMime });
        audioChunksRef.current = [];
        stopRecordingCleanup();

        if (!shouldDiscard && blob.size > 0) {
          void uploadAndSendVoiceNote(blob, baseMime, chosen.ext, durationSec);
        }
      };

      recorder.start();
      setRecording(true);
      setRecordSec(0);
      recordTimerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordStartRef.current) / 1000);
        setRecordSec(elapsed);
        if (elapsed >= MAX_RECORD_SEC && recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, 250);
    } catch {
      stopRecordingCleanup();
      setError('Microphone permission denied. Allow mic access in your browser to record voice notes.');
    }
  };

  const cancelRecording = () => {
    discardAudioRef.current = true;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      stopRecordingCleanup();
    }
  };

  const finishAndSendRecording = () => {
    discardAudioRef.current = false;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
  };

  const uploadAndSendVoiceNote = async (
    blob: Blob,
    contentType: string,
    ext: string,
    durationSec: number
  ) => {
    if (!user || !conversationId) return;
    setUploadingAudio(true);
    setError(null);
    let uploadedPath: string | null = null;
    try {
      const path = `${conversationId}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('voice-notes')
        .upload(path, blob, { contentType, upsert: false });
      if (upErr) throw upErr;
      uploadedPath = path;

      const { data: pub } = supabase.storage.from('voice-notes').getPublicUrl(path);

      const { data, error: insErr } = await supabase
        .from('messages')
        .insert({
          conversation_id: conversationId,
          sender_id: user.id,
          content: '',
          audio_url: pub.publicUrl,
          audio_path: path,
          audio_duration_sec: durationSec,
          reply_to_message_id: replyTo?.id ?? null,
        })
        .select(MESSAGE_SELECT)
        .single();

      if (insErr) {
        if (uploadedPath) {
          await supabase.storage.from('voice-notes').remove([uploadedPath]);
        }
        throw insErr;
      }

      const inserted = data as unknown as MessageItem;
      setMessages((prev) => {
        if (prev.some((m) => m.id === inserted.id)) return prev;
        return [...prev, inserted];
      });
      setReplyTo(null);
      setTimeout(() => scrollToBottom('smooth'), 30);
    } catch (err) {
      setError(
        getReadableError(
          err,
          'Could not send voice note. Run supabase/migration_phase5.sql in Supabase first.'
        )
      );
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleConfirmUnsend = async () => {
    if (!user || !unsendTarget) return;
    setUnsending(true);
    setError(null);
    try {
      const target = unsendTarget;
      const { error: delErr } = await supabase
        .from('messages')
        .delete()
        .eq('id', target.id)
        .eq('sender_id', user.id);
      if (delErr) throw delErr;

      if (target.audio_path) {
        await supabase.storage.from('voice-notes').remove([target.audio_path]);
      }

      setMessages((prev) => prev.filter((m) => m.id !== target.id));
      setReactions((prev) => prev.filter((r) => r.message_id !== target.id));
      if (replyTo?.id === target.id) setReplyTo(null);
      if (editingMsg?.id === target.id) {
        setEditingMsg(null);
        setDraft('');
      }
      setUnsendTarget(null);
    } catch (err) {
      setError(getReadableError(err, 'Could not unsend message.'));
    } finally {
      setUnsending(false);
    }
  };

  const jumpToMessage = (msgId: string) => {
    const el = document.getElementById(`msg-${msgId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightId(msgId);
    setTimeout(() => setHighlightId((cur) => (cur === msgId ? null : cur)), 1400);
  };

  const reactionsByMessage = useMemo(() => {
    const map = new Map<string, { emoji: string; count: number; mine: boolean }[]>();
    for (const r of reactions) {
      let list = map.get(r.message_id);
      if (!list) {
        list = [];
        map.set(r.message_id, list);
      }
      const entry = list.find((e) => e.emoji === r.emoji);
      if (entry) {
        entry.count += 1;
        if (user && r.user_id === user.id) entry.mine = true;
      } else {
        list.push({ emoji: r.emoji, count: 1, mine: Boolean(user && r.user_id === user.id) });
      }
    }
    return map;
  }, [reactions, user]);

  const latestOwnReadId = useMemo(() => {
    if (!user) return null;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].sender_id === user.id && messages[i].read_at) {
        return messages[i].id;
      }
    }
    return null;
  }, [messages, user]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !conversationId) return;
    const text = draft.trim();
    if (!text) return;

    emitTyping(false);
    setSending(true);
    setError(null);

    if (editingMsg) {
      try {
        const { data, error: updErr } = await supabase
          .from('messages')
          .update({ content: text, edited_at: new Date().toISOString() })
          .eq('id', editingMsg.id)
          .eq('sender_id', user.id)
          .select(MESSAGE_SELECT)
          .single();

        if (updErr) throw updErr;
        const updated = data as unknown as MessageItem;
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        setEditingMsg(null);
        setDraft('');
      } catch (err) {
        setError(getReadableError(err, 'Could not edit message.'));
      } finally {
        setSending(false);
      }
      return;
    }

    const prevReply = replyTo;
    setDraft('');
    setReplyTo(null);

    try {
      const { data, error: insErr } = await supabase
        .from('messages')
        .insert({
          conversation_id: conversationId,
          sender_id: user.id,
          content: text,
          reply_to_message_id: prevReply?.id ?? null,
        })
        .select(MESSAGE_SELECT)
        .single();

      if (insErr) throw insErr;
      const inserted = data as unknown as MessageItem;
      setMessages((prev) => {
        if (prev.some((m) => m.id === inserted.id)) return prev;
        return [...prev, inserted];
      });
      setTimeout(() => scrollToBottom('smooth'), 30);
    } catch (err) {
      setDraft(text);
      setReplyTo(prevReply);
      const raw = getReadableError(err, 'Could not send message.');
      if (raw.toLowerCase().includes('row-level security')) {
        setError('This user restricts who can send them messages.');
      } else {
        setError(raw);
      }
    } finally {
      setSending(false);
    }
  };

  const activeTheme = getChatTheme(themeId);
  const partnerNickname = partner ? nicknames[partner.id] ?? null : null;
  const partnerDisplay = partner
    ? partnerNickname || partner.display_name || partner.username
    : 'Chat';
  const myNickname = user ? nicknames[user.id] ?? null : null;
  const usesDarkOwnBubble = false;

  if (!user) {
    return (
      <div className="px-6 py-20 text-center">
        <p className="text-sm font-medium text-zinc-200">Log in to read this conversation</p>
        <button
          type="button"
          onClick={() => openAuthModal('login', 'Log in to access your direct messages.')}
          className="mt-4 rounded-full bg-zinc-100 px-5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white"
        >
          Log in
        </button>
      </div>
    );
  }

  return (
    <div
      className="flex h-[calc(100dvh-7rem)] flex-col"
      onClick={() => {
        if (pickerMsgId) setPickerMsgId(null);
      }}
    >
      {/* Chat header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 bg-[#09090b]/95 px-3 py-2.5 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/messages')}
            aria-label="Back to messages"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-900 hover:text-zinc-100"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          {partner ? (
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              className="flex min-w-0 items-center gap-2.5 text-left group outline-none"
            >
              <Avatar
                src={partner.avatar_url}
                displayName={partnerDisplay}
                username={partner.username}
                color={partner.avatar_color}
                size="sm"
              />
              <div className="min-w-0">
                <p className="flex items-center gap-1 truncate text-sm font-semibold text-zinc-100 group-hover:underline">
                  <span className="truncate">{partnerDisplay}</span>
                  <VerifiedBadge
                    verified={partner.is_verified}
                    type={partner.verification_type}
                    size="xs"
                  />
                </p>
                <p className="truncate text-[11px] text-zinc-500">
                  {partnerTyping ? (
                    <span className="text-emerald-400">typing...</span>
                  ) : (
                    `@${partner.username}`
                  )}
                </p>
              </div>
            </button>
          ) : (
            <span className="text-sm text-zinc-400">Chat</span>
          )}
        </div>

        {partner && conversationId && (
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              disabled={callStatus !== 'idle'}
              onClick={() => void startCall(partner, conversationId, 'audio')}
              title="Voice call"
              aria-label={`Voice call @${partner.username}`}
              className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-300 transition hover:bg-zinc-900 hover:text-white disabled:opacity-40"
            >
              <Phone className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={callStatus !== 'idle'}
              onClick={() => void startCall(partner, conversationId, 'video')}
              title="Video call"
              aria-label={`Video call @${partner.username}`}
              className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-300 transition hover:bg-zinc-900 hover:text-white disabled:opacity-40"
            >
              <Video className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setInfoOpen(true)}
              title="Chat info, nicknames & theme"
              aria-label="Chat info"
              className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-300 transition hover:bg-zinc-900 hover:text-white"
            >
              <Info className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Messages stage with theme / custom wallpaper */}
      <div className="relative flex-1 overflow-hidden">
        <div className="pointer-events-none absolute inset-0" style={activeTheme.bgStyle} />

        {wallpaperUrl && (
          <>
            <img
              src={wallpaperUrl}
              alt=""
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-black/55 backdrop-blur-[1px]" />
          </>
        )}

        <div className="dark-scrollbar relative z-10 h-full overflow-y-auto px-4 py-4">
          {error && (
            <div className="mb-3 rounded-xl border border-red-900/60 bg-red-950/70 px-3 py-2 text-xs text-red-200 backdrop-blur">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              {partner && (
                <Avatar
                  src={partner.avatar_url}
                  displayName={partnerDisplay}
                  username={partner.username}
                  color={partner.avatar_color}
                  size="lg"
                />
              )}
              <p className="mt-3 text-sm font-medium text-zinc-100">
                {partner ? `Message ${partnerDisplay}` : 'Start chatting'}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                Text, voice notes, reactions, and read receipts sync in realtime.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {messages.map((msg) => {
                const isMine = msg.sender_id === user.id;
                const msgReactions = reactionsByMessage.get(msg.id) ?? [];
                const myEmojis = new Set(msgReactions.filter((r) => r.mine).map((r) => r.emoji));
                const isPickerOpen = pickerMsgId === msg.id;
                const quoted = msg.reply_to_message_id
                  ? messagesById.get(msg.reply_to_message_id) ?? null
                  : null;
                const isLightOwn =
                  isMine && (themeId === 'classic' || themeId === 'grid') && !usesDarkOwnBubble;

                return (
                  <div
                    key={msg.id}
                    id={`msg-${msg.id}`}
                    className={`group flex flex-col transition-all ${
                      isMine ? 'items-end' : 'items-start'
                    } ${highlightId === msg.id ? 'scale-[1.01]' : ''}`}
                  >
                    {/* Quoted reply snippet */}
                    {quoted && (
                      <button
                        type="button"
                        onClick={() => jumpToMessage(quoted.id)}
                        className={`mb-1 max-w-[70%] truncate rounded-xl border px-2.5 py-1 text-left text-[11px] backdrop-blur-sm transition hover:opacity-100 ${
                          isMine
                            ? 'border-white/15 bg-black/45 text-zinc-300 opacity-85'
                            : 'border-white/10 bg-black/45 text-zinc-300 opacity-85'
                        }`}
                      >
                        <span className="font-medium text-zinc-400">
                          {quoted.sender_id === user.id ? 'You' : partnerDisplay}:{' '}
                        </span>
                        {quoted.audio_url && !quoted.content ? 'Voice note' : quoted.content}
                      </button>
                    )}

                    <div
                      className={`relative flex max-w-[85%] items-center gap-1 ${
                        isMine ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      <div
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setPickerMsgId(isPickerOpen ? null : msg.id);
                        }}
                        onTouchStart={() => {
                          longPressRef.current = setTimeout(() => {
                            setPickerMsgId(msg.id);
                          }, 420);
                        }}
                        onTouchEnd={() => {
                          if (longPressRef.current) {
                            clearTimeout(longPressRef.current);
                            longPressRef.current = null;
                          }
                        }}
                        onTouchMove={() => {
                          if (longPressRef.current) {
                            clearTimeout(longPressRef.current);
                            longPressRef.current = null;
                          }
                        }}
                        className={`relative rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed shadow-sm transition ${
                          highlightId === msg.id ? 'ring-2 ring-sky-400/70' : ''
                        } ${
                          isMine
                            ? `rounded-br-md ${activeTheme.ownBubbleClass}`
                            : `rounded-bl-md ${activeTheme.peerBubbleClass}`
                        }`}
                      >
                        {isPickerOpen && (
                          <ReactionPicker
                            myEmojis={myEmojis}
                            align={isMine ? 'right' : 'left'}
                            onSelect={(emoji) => void handleToggleReaction(msg.id, emoji)}
                            onClose={() => setPickerMsgId(null)}
                          />
                        )}

                        {msg.audio_url ? (
                          <VoiceNotePlayer
                            src={msg.audio_url}
                            durationSec={msg.audio_duration_sec}
                            isMine={isMine}
                            onDarkBubble={!isLightOwn}
                          />
                        ) : (
                          <span className="whitespace-pre-wrap break-words">{msg.content}</span>
                        )}
                      </div>

                      {/* Quick action icons on hover */}
                      <div
                        className={`flex shrink-0 items-center gap-0.5 transition ${
                          isPickerOpen
                            ? 'opacity-100'
                            : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPickerMsgId(isPickerOpen ? null : msg.id);
                          }}
                          title="React"
                          aria-label="React to message"
                          className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-400 hover:bg-black/45 hover:text-zinc-100"
                        >
                          <SmilePlus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingMsg(null);
                            setReplyTo(msg);
                            inputRef.current?.focus();
                          }}
                          title="Reply"
                          aria-label="Reply to message"
                          className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-400 hover:bg-black/45 hover:text-zinc-100"
                        >
                          <Reply className="h-3.5 w-3.5" />
                        </button>
                        {isMine && !msg.audio_url && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReplyTo(null);
                              setEditingMsg(msg);
                              setDraft(msg.content);
                              inputRef.current?.focus();
                            }}
                            title="Edit"
                            aria-label="Edit message"
                            className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-400 hover:bg-black/45 hover:text-zinc-100"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                        {isMine && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setUnsendTarget(msg);
                            }}
                            title="Unsend"
                            aria-label="Unsend message"
                            className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-400 hover:bg-red-950/60 hover:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Reaction pills under bubble */}
                    {msgReactions.length > 0 && (
                      <div
                        className={`mt-1 flex flex-wrap gap-1 ${
                          isMine ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        {msgReactions.map((r) => (
                          <button
                            key={r.emoji}
                            type="button"
                            onClick={() => void handleToggleReaction(msg.id, r.emoji)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] backdrop-blur-sm transition ${
                              r.mine
                                ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-100'
                                : 'border-zinc-700/80 bg-[#18181d]/85 text-zinc-200 hover:border-zinc-500'
                            }`}
                          >
                            <span>{r.emoji}</span>
                            {r.count > 1 && <span className="tabular-nums">{r.count}</span>}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Timestamp + Edited + Sent/Delivered/Seen ticks */}
                    <div className="mt-1 flex items-center gap-1 px-1 text-[10px] text-zinc-400/90">
                      <span>{formatChatTime(msg.created_at)}</span>
                      {msg.edited_at && <span className="italic text-zinc-500">· Edited</span>}
                      {isMine && (
                        <>
                          {msg.read_at ? (
                            <CheckCheck className="h-3 w-3 text-sky-400" aria-label="Seen" />
                          ) : msg.delivered_at ? (
                            <CheckCheck className="h-3 w-3 text-zinc-400" aria-label="Delivered" />
                          ) : (
                            <Check className="h-3 w-3 text-zinc-500" aria-label="Sent" />
                          )}
                          {msg.id === latestOwnReadId && (
                            <span className="text-[10px] font-medium text-sky-400">Seen</span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Typing indicator */}
              {partnerTyping && partner && (
                <div className="flex items-center gap-2 pt-1 text-xs text-zinc-400">
                  <div className="inline-flex items-center gap-1 rounded-2xl border border-zinc-800/80 bg-[#151519]/90 px-3 py-1.5 backdrop-blur-sm">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.2s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400 [animation-delay:-0.1s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-zinc-400" />
                    <span className="ml-1.5 text-[11px] text-zinc-400">
                      {partnerDisplay} is typing...
                    </span>
                  </div>
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          )}
        </div>
      </div>

      {/* Reply-to or Editing preview bar */}
      {(replyTo || editingMsg) && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-zinc-800/80 bg-[#111114] px-4 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            {editingMsg ? (
              <Pencil className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            ) : (
              <Reply className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            )}
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-zinc-300">
                {editingMsg
                  ? 'Editing message'
                  : `Replying to ${replyTo!.sender_id === user.id ? 'yourself' : partnerDisplay}`}
              </p>
              <p className="truncate text-[11px] text-zinc-500">
                {editingMsg
                  ? editingMsg.content
                  : replyTo!.audio_url && !replyTo!.content
                  ? 'Voice note'
                  : replyTo!.content}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setReplyTo(null);
              if (editingMsg) {
                setEditingMsg(null);
                setDraft('');
              }
            }}
            aria-label="Cancel"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Composer OR active voice-note recording bar */}
      {recording ? (
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-zinc-800/80 bg-[#09090b] px-4 py-3">
          <button
            type="button"
            onClick={cancelRecording}
            aria-label="Discard voice note"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-zinc-800 text-red-400 transition hover:bg-red-950/40"
          >
            <Trash2 className="h-4 w-4" />
          </button>

          <div className="flex flex-1 items-center justify-center gap-2 rounded-full border border-red-900/50 bg-red-950/20 py-2">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
            <span className="text-sm font-medium tabular-nums text-red-200">
              {formatRecordTime(recordSec)}
            </span>
            <span className="text-[11px] text-zinc-400">Recording...</span>
          </div>

          <button
            type="button"
            onClick={finishAndSendRecording}
            aria-label="Send voice note"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-950 transition hover:bg-white"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSend}
          className="flex shrink-0 items-center gap-2 border-t border-zinc-800/80 bg-[#09090b] px-4 pt-3 pb-safe"
        >
          <input
            ref={inputRef}
            type="text"
            value={draft}
            onChange={(e) => handleDraftChange(e.target.value)}
            onBlur={() => emitTyping(false)}
            placeholder={
              editingMsg
                ? 'Edit your message...'
                : partner
                ? `Message ${partnerDisplay}...`
                : 'Write a message...'
            }
            maxLength={2000}
            className="flex-1 rounded-full border border-zinc-800 bg-zinc-950 px-4 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-500 focus:outline-none"
          />

          {!draft.trim() && !editingMsg ? (
            <button
              type="button"
              disabled={uploadingAudio}
              onClick={() => void startRecording()}
              title="Record voice note"
              aria-label="Record voice note"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800 disabled:opacity-50"
            >
              {uploadingAudio ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
          ) : (
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label={editingMsg ? 'Save edit' : 'Send message'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-zinc-950 transition hover:bg-white disabled:opacity-40"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : editingMsg ? (
                <Check className="h-4 w-4" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          )}
        </form>
      )}

      {partner && conversationId && (
        <ChatInfoModal
          open={infoOpen}
          conversationId={conversationId}
          myUserId={user.id}
          myProfile={myProfile}
          partner={partner}
          partnerNickname={partnerNickname}
          myNickname={myNickname}
          theme={themeId}
          wallpaperUrl={wallpaperUrl}
          wallpaperPath={wallpaperPath}
          onClose={() => setInfoOpen(false)}
          onThemeUpdated={(nextTheme, nextUrl, nextPath) => {
            setThemeId(nextTheme);
            setWallpaperUrl(nextUrl);
            setWallpaperPath(nextPath);
          }}
          onNicknameUpdated={(targetUserId, nickname) => {
            setNicknames((prev) => {
              const next = { ...prev };
              if (nickname) next[targetUserId] = nickname;
              else delete next[targetUserId];
              return next;
            });
          }}
        />
      )}

      <ConfirmModal
        open={Boolean(unsendTarget)}
        title="Unsend message?"
        description="This removes the message for both people in this chat."
        confirmLabel="Unsend"
        loading={unsending}
        onConfirm={() => void handleConfirmUnsend()}
        onCancel={() => setUnsendTarget(null)}
      />
    </div>
  );
}
