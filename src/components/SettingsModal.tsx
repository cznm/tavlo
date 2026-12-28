import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  KeyRound,
  Loader2,
  Lock,
  MessageCircle,
  Phone,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import type { PrivacyLevel, Profile } from '../lib/types';
import { getReadableError } from '../lib/utils';
import { CloseFriendsModal } from './CloseFriendsModal';

interface SettingsModalProps {
  open: boolean;
  profile: Profile;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

const PRIVACY_OPTIONS: { value: PrivacyLevel; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'following', label: 'People I follow' },
  { value: 'close_friends', label: 'Close Friends' },
  { value: 'nobody', label: 'Nobody' },
];

export function SettingsModal({ open, profile, onClose, onSaved }: SettingsModalProps) {
  const { updatePassword, signOut } = useAuth();
  const navigate = useNavigate();

  const [isPrivate, setIsPrivate] = useState(profile.is_private);
  const [dmPrivacy, setDmPrivacy] = useState<PrivacyLevel>(profile.dm_privacy);
  const [callPrivacy, setCallPrivacy] = useState<PrivacyLevel>(profile.call_privacy);
  const [cfCount, setCfCount] = useState<number | null>(null);
  const [cfOpen, setCfOpen] = useState(false);

  // Change password state
  const [pwSectionOpen, setPwSectionOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  // Delete account state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setIsPrivate(profile.is_private);
    setDmPrivacy(profile.dm_privacy);
    setCallPrivacy(profile.call_privacy);
    setError(null);
    setPwSectionOpen(false);
    setNewPassword('');
    setConfirmPassword('');
    setPwError(null);
    setPwSuccess(null);
    setDeleteOpen(false);
    setDeleteConfirmText('');
    setDeleteError(null);

    supabase
      .from('close_friends')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', profile.id)
      .then(({ count }) => setCfCount(count ?? 0));
  }, [open, profile]);

  useEffect(() => {
    if (!open || cfOpen || deleteOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving && !deleting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, cfOpen, deleteOpen, saving, deleting, onClose]);

  if (!open) return null;

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const { error: updateErr } = await supabase
        .from('profiles')
        .update({
          is_private: isPrivate,
          dm_privacy: dmPrivacy,
          call_privacy: callPrivacy,
        })
        .eq('id', profile.id);

      if (updateErr) throw updateErr;
      await onSaved();
      onClose();
    } catch (err) {
      setError(getReadableError(err, 'Could not save privacy settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async () => {
    setPwError(null);
    setPwSuccess(null);
    if (newPassword.length < 6) {
      setPwError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Passwords do not match.');
      return;
    }

    setPwSaving(true);
    try {
      const res = await updatePassword(newPassword);
      if (res.error) {
        setPwError(res.error);
      } else {
        setPwSuccess('Password updated successfully.');
        setNewPassword('');
        setConfirmPassword('');
      }
    } finally {
      setPwSaving(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeleting(true);
    setDeleteError(null);
    try {
      // Best-effort storage cleanup for user's own avatar & post images
      const { data: userPosts } = await supabase
        .from('posts')
        .select('image_path')
        .eq('user_id', profile.id)
        .not('image_path', 'is', null);

      const postPaths = ((userPosts as { image_path: string }[] | null) ?? [])
        .map((p) => p.image_path)
        .filter(Boolean);

      if (postPaths.length > 0) {
        await supabase.storage.from('post-images').remove(postPaths);
      }
      if (profile.avatar_path) {
        await supabase.storage.from('avatars').remove([profile.avatar_path]);
      }

      const { error: rpcErr } = await supabase.rpc('delete_my_account');
      if (rpcErr) {
        if (rpcErr.message.includes('function')) {
          throw new Error('Run supabase/migration_phase3.sql in your Supabase SQL Editor first.');
        }
        throw rpcErr;
      }

      await signOut();
      onClose();
      navigate('/');
    } catch (err) {
      setDeleteError(getReadableError(err, 'Could not delete account.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        onClick={() => !saving && !deleting && onClose()}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Settings and privacy"
          className="dark-scrollbar max-h-[88vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-zinc-800 bg-[#111114] p-5 shadow-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-zinc-100">Settings &amp; Privacy</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4">
            {/* Private Account Toggle */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3.5">
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                <div>
                  <p className="text-xs font-medium text-zinc-100">Private Account</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-zinc-500">
                    Only approved followers can see your posts and notes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isPrivate}
                onClick={() => setIsPrivate((v) => !v)}
                className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                  isPrivate ? 'bg-emerald-500' : 'bg-zinc-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    isPrivate ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Close Friends manager trigger */}
            <button
              type="button"
              onClick={() => setCfOpen(true)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-3.5 text-left transition hover:border-zinc-700"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
                  <Star className="h-3.5 w-3.5 fill-emerald-400" />
                </span>
                <div>
                  <p className="text-xs font-medium text-zinc-100">Close Friends</p>
                  <p className="text-[11px] text-zinc-500">
                    {cfCount === null
                      ? 'Manage your list'
                      : `${cfCount} ${cfCount === 1 ? 'person' : 'people'}`}
                  </p>
                </div>
              </div>
              <ChevronRight className="h-4 w-4 text-zinc-500" />
            </button>

            {/* DM Privacy */}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <MessageCircle className="h-3.5 w-3.5 text-zinc-500" />
                Who can message me
              </label>
              <select
                value={dmPrivacy}
                onChange={(e) => setDmPrivacy(e.target.value as PrivacyLevel)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
              >
                {PRIVACY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Call Privacy */}
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <Phone className="h-3.5 w-3.5 text-zinc-500" />
                Who can call me
              </label>
              <select
                value={callPrivacy}
                onChange={(e) => setCallPrivacy(e.target.value as PrivacyLevel)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none"
              >
                {PRIVACY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <div className="rounded-xl border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="rounded-xl border border-zinc-800 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-900"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="flex items-center gap-1.5 rounded-xl bg-zinc-100 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-60"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save privacy
              </button>
            </div>

            {/* Divider */}
            <div className="border-t border-zinc-800/80 pt-3">
              {/* Change password accordion */}
              <button
                type="button"
                onClick={() => setPwSectionOpen((v) => !v)}
                className="flex w-full items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5 text-left transition hover:border-zinc-700"
              >
                <span className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                  <KeyRound className="h-3.5 w-3.5 text-zinc-400" />
                  Change password
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-zinc-500 transition-transform ${
                    pwSectionOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {pwSectionOpen && (
                <div className="mt-2.5 space-y-2.5 rounded-xl border border-zinc-800/70 bg-zinc-950/40 p-3">
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (min 6 chars)"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
                  />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm new password"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
                  />
                  {pwError && <p className="text-[11px] text-red-400">{pwError}</p>}
                  {pwSuccess && <p className="text-[11px] text-emerald-400">{pwSuccess}</p>}
                  <button
                    type="button"
                    disabled={pwSaving || !newPassword || !confirmPassword}
                    onClick={() => void handleChangePassword()}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-800 py-2 text-xs font-medium text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-50"
                  >
                    {pwSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Update password
                  </button>
                </div>
              )}
            </div>

            {/* Danger zone */}
            <div className="border-t border-zinc-800/80 pt-3">
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmText('');
                  setDeleteError(null);
                  setDeleteOpen(true);
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-900/50 bg-red-950/20 py-2.5 text-xs font-medium text-red-400 transition hover:border-red-800 hover:bg-red-950/40 hover:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Account
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Delete Account confirmation modal */}
      {deleteOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => !deleting && setDeleteOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Delete account confirmation"
            className="w-full max-w-xs rounded-2xl border border-red-900/50 bg-[#111114] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-semibold text-zinc-100">Delete your account?</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              This permanently removes <strong className="text-zinc-200">@{profile.username}</strong>,
              your posts, notes, likes, replies, follows, and messages. This cannot be undone.
            </p>

            <div className="mt-4">
              <label className="mb-1.5 block text-[11px] text-zinc-400">
                Type <code className="rounded bg-zinc-900 px-1 py-0.5 text-red-300">DELETE</code> to
                confirm
              </label>
              <input
                type="text"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="DELETE"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-red-700 focus:outline-none"
              />
            </div>

            {deleteError && (
              <div className="mt-3 rounded-xl border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteOpen(false)}
                className="rounded-xl border border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-900"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onClick={() => void handleDeleteAccount()}
                className="flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-40"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Delete forever
              </button>
            </div>
          </div>
        </div>
      )}

      <CloseFriendsModal
        open={cfOpen}
        onClose={() => setCfOpen(false)}
        onChanged={(count) => setCfCount(count)}
      />
    </>
  );
}
