import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Loader2, Lock, Trash2, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Profile } from '../lib/types';
import { getFileExtension, getReadableError, validateImageFile } from '../lib/utils';
import { Avatar } from './Avatar';

interface EditProfileModalProps {
  open: boolean;
  profile: Profile;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const MAX_BIO_LEN = 160;

export function EditProfileModal({ open, profile, onClose, onSaved }: EditProfileModalProps) {
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [bio, setBio] = useState(profile.bio);
  const [isPrivate, setIsPrivate] = useState(profile.is_private);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeExistingAvatar, setRemoveExistingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setDisplayName(profile.display_name);
      setBio(profile.bio);
      setIsPrivate(profile.is_private);
      setAvatarFile(null);
      setRemoveExistingAvatar(false);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setError(null);
    }
  }, [open, profile]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const currentAvatar = removeExistingAvatar ? null : previewUrl || profile.avatar_url;

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validateImageFile(file);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setRemoveExistingAvatar(false);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setAvatarFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      let nextAvatarUrl = profile.avatar_url;
      let nextAvatarPath = profile.avatar_path;
      const oldAvatarPath = profile.avatar_path;

      if (avatarFile) {
        const ext = getFileExtension(avatarFile);
        const path = `${profile.id}/avatar-${Date.now()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('avatars')
          .upload(path, avatarFile, {
            contentType: avatarFile.type,
            upsert: false,
          });
        if (uploadErr) throw uploadErr;

        const { data: pub } = supabase.storage.from('avatars').getPublicUrl(path);
        nextAvatarUrl = pub.publicUrl;
        nextAvatarPath = path;
      } else if (removeExistingAvatar) {
        nextAvatarUrl = null;
        nextAvatarPath = null;
      }

      const { error: updateErr } = await supabase
        .from('profiles')
        .update({
          display_name: displayName.trim() || profile.username,
          bio: bio.trim().slice(0, MAX_BIO_LEN),
          is_private: isPrivate,
          avatar_url: nextAvatarUrl,
          avatar_path: nextAvatarPath,
        })
        .eq('id', profile.id);

      if (updateErr) throw updateErr;

      // Best-effort cleanup of replaced/removed avatar
      if ((avatarFile || removeExistingAvatar) && oldAvatarPath && oldAvatarPath !== nextAvatarPath) {
        await supabase.storage.from('avatars').remove([oldAvatarPath]);
      }

      await onSaved();
      onClose();
    } catch (err) {
      setError(getReadableError(err, 'Could not update profile.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={() => !saving && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit profile"
        className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-[#111114] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-zinc-100">Edit profile</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Avatar upload */}
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar
                src={currentAvatar}
                displayName={displayName || profile.username}
                username={profile.username}
                color={profile.avatar_color}
                size="xl"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Change avatar"
                className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#111114] bg-zinc-100 text-zinc-950 transition hover:bg-white"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="rounded-lg border border-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-900"
              >
                Upload photo
              </button>
              {currentAvatar && (
                <button
                  type="button"
                  onClick={() => {
                    if (previewUrl) URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                    setAvatarFile(null);
                    setRemoveExistingAvatar(true);
                  }}
                  className="flex items-center gap-1 text-[11px] text-zinc-500 transition hover:text-red-400"
                >
                  <Trash2 className="h-3 w-3" />
                  Remove photo
                </button>
              )}
              <p className="text-[11px] text-zinc-500">JPEG, PNG, WebP, GIF · max 5MB</p>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">Display name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={40}
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-300">Bio</label>
              <span className="text-[11px] tabular-nums text-zinc-500">
                {MAX_BIO_LEN - bio.length}
              </span>
            </div>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, MAX_BIO_LEN))}
              rows={3}
              maxLength={MAX_BIO_LEN}
              placeholder="A short bio about you..."
              className="w-full resize-none rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-zinc-400" />
              <div>
                <p className="text-xs font-medium text-zinc-200">Private account</p>
                <p className="text-[10px] text-zinc-500">Approve who can follow you</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isPrivate}
              onClick={() => setIsPrivate((v) => !v)}
              className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                isPrivate ? 'bg-emerald-500' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                  isPrivate ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-xl border border-zinc-800 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-900"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex items-center gap-1.5 rounded-xl bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
