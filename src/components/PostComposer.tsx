import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Globe, ImagePlus, Loader2, Star, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import type { Audience } from '../lib/types';
import { getFileExtension, getReadableError, validateImageFile } from '../lib/utils';
import { Avatar } from './Avatar';

interface PostComposerProps {
  onPosted: () => void;
}

const MAX_POST_LEN = 280;

export function PostComposer({ onPosted }: PostComposerProps) {
  const { user, profile, requireAuth } = useAuth();
  const [content, setContent] = useState('');
  const [audience, setAudience] = useState<Audience>('everyone');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const remaining = MAX_POST_LEN - content.length;
  const canPost = (content.trim().length > 0 || imageFile !== null) && !posting;

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!requireAuth('Log in to attach images to a post.')) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    setError(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const removeImage = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(null);
    setPreviewUrl(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!requireAuth('Log in to publish a post on Tavlo.')) return;
    if (!user) return;
    if (!content.trim() && !imageFile) return;

    setPosting(true);
    setError(null);

    let uploadedPath: string | null = null;

    try {
      let imageUrl: string | null = null;

      if (imageFile) {
        const ext = getFileExtension(imageFile);
        const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadErr } = await supabase.storage
          .from('post-images')
          .upload(path, imageFile, {
            contentType: imageFile.type,
            upsert: false,
          });
        if (uploadErr) throw uploadErr;
        uploadedPath = path;

        const { data: pubData } = supabase.storage.from('post-images').getPublicUrl(path);
        imageUrl = pubData.publicUrl;
      }

      const { error: insertErr } = await supabase.from('posts').insert({
        user_id: user.id,
        content: content.trim(),
        image_url: imageUrl,
        image_path: uploadedPath,
        audience,
      });

      if (insertErr) {
        // Roll back uploaded file if DB insert failed
        if (uploadedPath) {
          await supabase.storage.from('post-images').remove([uploadedPath]);
        }
        throw insertErr;
      }

      setContent('');
      setAudience('everyone');
      removeImage();
      onPosted();
    } catch (err) {
      setError(getReadableError(err, 'Failed to publish post.'));
    } finally {
      setPosting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="border-b border-zinc-800/80 px-4 py-4">
      <div className="flex gap-3">
        <Avatar
          src={profile?.avatar_url}
          displayName={profile?.display_name || (user ? 'You' : 'T')}
          username={profile?.username}
          color={profile?.avatar_color || '#27272a'}
          size="md"
        />

        <div className="min-w-0 flex-1">
          <textarea
            value={content}
            onFocus={() => {
              if (!user) {
                requireAuth('Log in to write and publish a post.');
              }
            }}
            onChange={(e) => setContent(e.target.value.slice(0, MAX_POST_LEN))}
            placeholder={user ? "What's happening?" : 'Log in to share something with Tavlo...'}
            rows={2}
            maxLength={MAX_POST_LEN}
            readOnly={!user}
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />

          {previewUrl && (
            <div className="relative mt-2.5 overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950">
              <img
                src={previewUrl}
                alt="Upload preview"
                className="max-h-72 w-full object-cover"
              />
              <button
                type="button"
                onClick={removeImage}
                aria-label="Remove image"
                className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-zinc-100 backdrop-blur transition hover:bg-black"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {error && (
            <p className="mt-2 text-xs text-red-400">{error}</p>
          )}

          <div className="mt-3 flex items-center justify-between border-t border-zinc-800/60 pt-2.5">
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={handleImageChange}
              />
              <button
                type="button"
                onClick={() => {
                  if (!requireAuth('Log in to upload images.')) return;
                  fileInputRef.current?.click();
                }}
                title="Add image (JPEG, PNG, WebP, GIF · max 5MB)"
                className="flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs text-zinc-400 transition hover:bg-zinc-900 hover:text-zinc-100"
              >
                <ImagePlus className="h-4 w-4" />
                <span>Photo</span>
              </button>

              {user && (
                <button
                  type="button"
                  onClick={() =>
                    setAudience((prev) => (prev === 'everyone' ? 'close_friends' : 'everyone'))
                  }
                  title="Toggle post audience"
                  className={`flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-medium transition ${
                    audience === 'close_friends'
                      ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/20'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                  }`}
                >
                  {audience === 'close_friends' ? (
                    <>
                      <Star className="h-3 w-3 fill-emerald-400 text-emerald-400" />
                      <span>Close Friends</span>
                    </>
                  ) : (
                    <>
                      <Globe className="h-3 w-3" />
                      <span>Everyone</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <span
                className={`text-[11px] tabular-nums ${
                  remaining <= 20
                    ? remaining <= 0
                      ? 'text-red-400'
                      : 'text-amber-400'
                    : 'text-zinc-500'
                }`}
              >
                {remaining}
              </span>
              <button
                type="submit"
                disabled={user ? !canPost : false}
                className="flex items-center gap-1.5 rounded-full bg-zinc-100 px-4 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-40"
              >
                {posting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Post
              </button>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
