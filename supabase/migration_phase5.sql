-- =============================================================================
-- Tavlo — Phase 5 Migration: Verified Badges, Voice Notes, DM Power-Ups
-- Non-destructive & safe to re-run. Keeps all existing data intact.
-- Paste into Supabase Dashboard -> SQL Editor -> Run.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. VERIFIED BADGES ON PROFILES (Admin / DB-controlled ONLY)
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_verified boolean not null default false,
  add column if not exists verification_type text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_verification_type_check'
  ) then
    alter table public.profiles
      add constraint profiles_verification_type_check
      check (
        verification_type is null
        or verification_type in ('staff', 'creator', 'paid', 'official')
      );
  end if;
end $$;

-- Block authenticated/anon users from modifying their own verification fields.
-- Only SQL Editor (postgres / supabase_admin) or service_role can grant badges.
create or replace function public.protect_profile_verification_fields()
returns trigger
language plpgsql
as $$
begin
  if (
    old.is_verified is distinct from new.is_verified
    or old.verification_type is distinct from new.verification_type
  ) then
    if current_user in ('authenticated', 'anon')
       and coalesce(auth.role(), '') <> 'service_role' then
      raise exception 'Only administrators can modify verification status.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_verification on public.profiles;
create trigger trg_protect_profile_verification
  before update on public.profiles
  for each row execute function public.protect_profile_verification_fields();

-- -----------------------------------------------------------------------------
-- 2. VOICE NOTES, REPLY-TO, AND EDIT COLUMNS ON MESSAGES
-- -----------------------------------------------------------------------------
alter table public.messages
  add column if not exists audio_url text,
  add column if not exists audio_path text,
  add column if not exists audio_duration_sec integer,
  add column if not exists reply_to_message_id uuid references public.messages(id) on delete set null,
  add column if not exists edited_at timestamptz;

create index if not exists messages_reply_to_idx
  on public.messages (reply_to_message_id)
  where reply_to_message_id is not null;

-- Relax the old inline content check so voice notes can have empty text content
do $$
declare
  v_con text;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'public.messages'::regclass
      and contype = 'c'
      and conname <> 'messages_body_or_audio_check'
  loop
    execute format('alter table public.messages drop constraint if exists %I', v_con);
  end loop;

  if not exists (
    select 1 from pg_constraint where conname = 'messages_body_or_audio_check'
  ) then
    alter table public.messages
      add constraint messages_body_or_audio_check
      check (
        char_length(content) <= 2000
        and (char_length(trim(content)) > 0 or audio_url is not null)
      );
  end if;
end $$;

-- Protect immutable message fields during client-side edits
create or replace function public.protect_message_immutable_fields()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon')
     and coalesce(auth.role(), '') <> 'service_role' then
    if old.sender_id is distinct from new.sender_id
       or old.conversation_id is distinct from new.conversation_id
       or old.created_at is distinct from new.created_at
       or old.audio_url is distinct from new.audio_url
       or old.audio_path is distinct from new.audio_path
       or old.audio_duration_sec is distinct from new.audio_duration_sec
       or old.reply_to_message_id is distinct from new.reply_to_message_id
       or old.delivered_at is distinct from new.delivered_at
       or old.read_at is distinct from new.read_at then
      raise exception 'Only message text can be edited.';
    end if;

    if old.audio_url is not null then
      raise exception 'Voice notes cannot be edited.';
    end if;

    new.edited_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_message_immutable on public.messages;
create trigger trg_protect_message_immutable
  before update on public.messages
  for each row execute function public.protect_message_immutable_fields();

drop policy if exists "Users can edit their own messages" on public.messages;
create policy "Users can edit their own messages"
  on public.messages for update
  using (auth.uid() = sender_id)
  with check (auth.uid() = sender_id and audio_url is null);

-- -----------------------------------------------------------------------------
-- 3. STORAGE BUCKET: voice-notes (audio/webm, audio/mp4, audio/ogg, max 10MB)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'voice-notes',
  'voice-notes',
  true,
  10485760,
  array['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/x-m4a', 'audio/aac']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can listen to voice notes" on storage.objects;
create policy "Public can listen to voice notes"
  on storage.objects for select
  using (bucket_id = 'voice-notes');

drop policy if exists "Participants can upload voice notes" on storage.objects;
create policy "Participants can upload voice notes"
  on storage.objects for insert
  with check (
    bucket_id = 'voice-notes'
    and auth.role() = 'authenticated'
    and exists (
      select 1 from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  );

drop policy if exists "Participants can delete voice notes" on storage.objects;
create policy "Participants can delete voice notes"
  on storage.objects for delete
  using (
    bucket_id = 'voice-notes'
    and auth.role() = 'authenticated'
    and exists (
      select 1 from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- 4. EXPLICIT GRANTS
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant select, insert, update, delete on public.messages to authenticated;

-- -----------------------------------------------------------------------------
-- HOW TO GRANT A VERIFIED BADGE (run manually in SQL Editor):
--   update public.profiles
--   set is_verified = true, verification_type = 'staff'   -- or 'creator' / 'paid' / 'official'
--   where username = 'your_username';
-- -----------------------------------------------------------------------------
