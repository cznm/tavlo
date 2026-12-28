import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Check, ImagePlus, Loader2, Palette, Trash2, UserPen, X } from 'lucide-react';
import { CHAT_THEMES } from '../lib/chatThemes';
import { supabase } from '../lib/supabase';
import type { ChatThemeId, Profile } from '../lib/types';
import { getFileExtension, getReadableError, validateImageFile } from '../lib/utils';
import { Avatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';

interface ChatInfoModalProps {
  open: boolean;
  conversationId: string;
  myUserId: string;
  myProfile: Profile | null;
  partner: Profile;
  partnerNickname: string | null;
  myNickname: string | null;
  theme: ChatThemeId;
  wallpaperUrl: string | null;
  wallpaperPath: string | null;
  onClose: () => void;
  onThemeUpdated: (theme: ChatThemeId, wallpaperUrl: string | null, wallpaperPath: string | null) => void;
  onNicknameUpdated: (targetUserId: string, nickname: string | null) => void;
}

export function ChatInfoModal({
  open,
  conversationId,
  myUserId,
  myProfile,
  partner,
  partnerNickname,
  myNickname,
  theme,
  wallpaperUrl,
  wallpaperPath,
  onClose,
  onThemeUpdated,
  onNicknameUpdated,
}: ChatInfoModalProps) {
  const [partnerDraft, setPartnerDraft] = useState('');
  const [myDraft, setMyDraft] = useState('');
  const [savingNickFor, setSavingNickFor] = useState<string | null>(null);
  const [savingTheme, setSavingTheme] = useState(false);
  const [uploadingWall, setUploadingWall] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setPartnerDraft(partnerNickname ?? '');
      setMyDraft(myNickname ?? '');
      setError(null);
    }
  }, [open, partnerNickname, myNickname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const saveNickname = async (targetUserId: string, rawValue: string) => {
    const clean = rawValue.trim().slice(0, 32);
    setSavingNickFor(targetUserId);
    setError(null);
    try {
      if (!clean) {
        const { error: delErr } = await supabase
          .from('conversation_nicknames')
          .delete()
          .eq('conversation_id', conversationId)
          .eq('target_user_id', targetUserId);
        if (delErr) throw delErr;
        onNicknameUpdated(targetUserId, null);
      } else {
        const { error: upErr } = await supabase.from('conversation_nicknames').upsert(
          {
            conversation_id: conversationId,
            target_user_id: targetUserId,
            nickname: clean,
            updated_by: myUserId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'conversation_id,target_user_id' }
        );
        if (upErr) throw upErr;
        onNicknameUpdated(targetUserId, clean);
      }
    } catch (err) {
      setError(
        getReadableError(
          err,
          'Could not save nickname. Run supabase/migration_phase4.sql in Supabase first.'
        )
      );
    } finally {
      setSavingNickFor(null);
    }
  };

  const selectTheme = async (nextTheme: ChatThemeId) => {
    setSavingTheme(true);
    setError(null);
    try {
      const { error: updErr } = await supabase
        .from('conversations')
        .update({ theme: nextTheme })
        .eq('id', conversationId);
      if (updErr) throw updErr;
      onThemeUpdated(nextTheme, wallpaperUrl, wallpaperPath);
    } catch (err) {
      setError(getReadableError(err, 'Could not update chat theme.'));
    } finally {
      setSavingTheme(false);
    }
  };

  const handleWallpaperChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setUploadingWall(true);
    setError(null);
    try {
      const ext = getFileExtension(file);
      const path = `${conversationId}/${crypto.randomUUID()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('chat-wallpapers')
        .upload(path, file, {
          contentType: file.type,
          upsert: false,
        });
      if (upErr) throw upErr;

      const { data: pub } = supabase.storage.from('chat-wallpapers').getPublicUrl(path);
      const nextUrl = pub.publicUrl;

      const { error: updErr } = await supabase
        .from('conversations')
        .update({ wallpaper_url: nextUrl, wallpaper_path: path })
        .eq('id', conversationId);
      if (updErr) {
        await supabase.storage.from('chat-wallpapers').remove([path]);
        throw updErr;
      }

      if (wallpaperPath && wallpaperPath !== path) {
        await supabase.storage.from('chat-wallpapers').remove([wallpaperPath]);
      }

      onThemeUpdated(theme, nextUrl, path);
    } catch (err) {
      setError(getReadableError(err, 'Could not upload wallpaper.'));
    } finally {
      setUploadingWall(false);
    }
  };

  const removeWallpaper = async () => {
    setUploadingWall(true);
    setError(null);
    try {
      const oldPath = wallpaperPath;
      const { error: updErr } = await supabase
        .from('conversations')
        .update({ wallpaper_url: null, wallpaper_path: null })
        .eq('id', conversationId);
      if (updErr) throw updErr;

      if (oldPath) {
        await supabase.storage.from('chat-wallpapers').remove([oldPath]);
      }

      onThemeUpdated(theme, null, null);
    } catch (err) {
      setError(getReadableError(err, 'Could not remove wallpaper.'));
    } finally {
      setUploadingWall(false);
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
        aria-label="Chat info"
        className="dark-scrollbar max-h-[88vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-zinc-800 bg-[#111114] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Avatar
              src={partner.avatar_url}
              displayName={partnerNickname || partner.display_name}
              username={partner.username}
              color={partner.avatar_color}
              size="md"
            />
            <div className="min-w-0">
              <h2 className="flex items-center gap-1 truncate text-sm font-semibold text-zinc-100">
                <span className="truncate">
                  {partnerNickname || partner.display_name || partner.username}
                </span>
                <VerifiedBadge
                  verified={partner.is_verified}
                  type={partner.verification_type}
                  size="xs"
                />
              </h2>
              <p className="truncate text-xs text-zinc-500">@{partner.username}</p>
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

        {error && (
          <div className="mb-4 rounded-xl border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {/* Nicknames */}
        <section className="space-y-3 border-t border-zinc-800/80 pt-4">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
            <UserPen className="h-3.5 w-3.5 text-zinc-400" />
            Nicknames
          </h3>

          {/* Partner nickname */}
          <div>
            <label className="mb-1 block text-[11px] text-zinc-500">
              @{partner.username}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={partnerDraft}
                onChange={(e) => setPartnerDraft(e.target.value.slice(0, 32))}
                placeholder={partner.display_name || partner.username}
                maxLength={32}
                className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
              />
              <button
                type="button"
                disabled={savingNickFor === partner.id}
                onClick={() => void saveNickname(partner.id, partnerDraft)}
                className="shrink-0 rounded-xl bg-zinc-100 px-3 py-2 text-[11px] font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
              >
                {savingNickFor === partner.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : partnerDraft.trim() ? (
                  'Save'
                ) : (
                  'Clear'
                )}
              </button>
            </div>
          </div>

          {/* Own nickname */}
          <div>
            <label className="mb-1 block text-[11px] text-zinc-500">
              You (@{myProfile?.username || 'you'})
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={myDraft}
                onChange={(e) => setMyDraft(e.target.value.slice(0, 32))}
                placeholder={myProfile?.display_name || 'Set your nickname'}
                maxLength={32}
                className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
              />
              <button
                type="button"
                disabled={savingNickFor === myUserId}
                onClick={() => void saveNickname(myUserId, myDraft)}
                className="shrink-0 rounded-xl bg-zinc-100 px-3 py-2 text-[11px] font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
              >
                {savingNickFor === myUserId ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : myDraft.trim() ? (
                  'Save'
                ) : (
                  'Clear'
                )}
              </button>
            </div>
          </div>
          <p className="text-[10px] text-zinc-600">
            Changes sync immediately for both people in this chat.
          </p>
        </section>

        {/* Themes */}
        <section className="mt-5 space-y-3 border-t border-zinc-800/80 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Palette className="h-3.5 w-3.5 text-zinc-400" />
              Chat theme
            </h3>
            {savingTheme && <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-500" />}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {CHAT_THEMES.map((t) => {
              const selected = theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={savingTheme}
                  onClick={() => void selectTheme(t.id)}
                  className={`group relative flex flex-col items-center gap-1.5 rounded-xl border p-2 transition ${
                    selected
                      ? 'border-zinc-200 bg-zinc-900'
                      : 'border-zinc-800/80 bg-zinc-950/60 hover:border-zinc-700'
                  }`}
                >
                  <div
                    className="relative flex h-11 w-full items-center justify-center rounded-lg border border-white/10"
                    style={t.previewStyle}
                  >
                    {selected && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-zinc-950 shadow">
                        <Check className="h-3 w-3" strokeWidth={2.75} />
                      </span>
                    )}
                  </div>
                  <span className="truncate text-[10px] font-medium text-zinc-300">
                    {t.name}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Custom Wallpaper */}
        <section className="mt-5 space-y-2.5 border-t border-zinc-800/80 pt-4">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
            <ImagePlus className="h-3.5 w-3.5 text-zinc-400" />
            Custom wallpaper
          </h3>

          {wallpaperUrl && (
            <div className="relative h-24 overflow-hidden rounded-xl border border-zinc-800">
              <img
                src={wallpaperUrl}
                alt="Chat wallpaper"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-black/40" />
            </div>
          )}

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => void handleWallpaperChange(e)}
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={uploadingWall}
              onClick={() => fileRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-zinc-700 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-900 disabled:opacity-50"
            >
              {uploadingWall ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ImagePlus className="h-3.5 w-3.5" />
              )}
              {wallpaperUrl ? 'Change image' : 'Upload image'}
            </button>

            {wallpaperUrl && (
              <button
                type="button"
                disabled={uploadingWall}
                onClick={() => void removeWallpaper()}
                className="flex items-center justify-center gap-1 rounded-xl border border-zinc-800 px-3 py-2 text-xs font-medium text-red-400 transition hover:border-red-900/60 hover:bg-red-950/30 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>
          <p className="text-[10px] text-zinc-600">
            JPEG, PNG, WebP, GIF · max 5MB. Syncs for both users with a dark scrim for readability.
          </p>
        </section>
      </div>
    </div>
  );
}
