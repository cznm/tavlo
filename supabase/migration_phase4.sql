-- =============================================================================
-- Tavlo — Phase 4 Migration: Emoji Reactions, Read Receipts, Nicknames, Themes
-- Non-destructive & safe to re-run. Keeps all existing data intact.
-- Paste into Supabase Dashboard -> SQL Editor -> Run.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. READ RECEIPTS ON MESSAGES
-- -----------------------------------------------------------------------------
alter table public.messages
  add column if not exists delivered_at timestamptz,
  add column if not exists read_at timestamptz;

create index if not exists messages_unread_idx
  on public.messages (conversation_id, sender_id)
  where read_at is null;

-- Secure RPCs so recipients can only update delivery/read timestamps on
-- the OTHER participant's messages inside their own conversations.
create or replace function public.mark_conversation_delivered(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    return;
  end if;

  if not exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id and (c.user_a = v_me or c.user_b = v_me)
  ) then
    raise exception 'Not a participant in this conversation';
  end if;

  update public.messages
  set delivered_at = coalesce(delivered_at, now())
  where conversation_id = p_conversation_id
    and sender_id <> v_me
    and delivered_at is null;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    return;
  end if;

  if not exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id and (c.user_a = v_me or c.user_b = v_me)
  ) then
    raise exception 'Not a participant in this conversation';
  end if;

  update public.messages
  set
    delivered_at = coalesce(delivered_at, now()),
    read_at = coalesce(read_at, now())
  where conversation_id = p_conversation_id
    and sender_id <> v_me
    and read_at is null;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. EMOJI REACTIONS TABLE
-- -----------------------------------------------------------------------------
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create index if not exists message_reactions_message_id_idx
  on public.message_reactions (message_id);

alter table public.message_reactions enable row level security;

drop policy if exists "Participants can view message reactions" on public.message_reactions;
create policy "Participants can view message reactions"
  on public.message_reactions for select
  using (
    exists (
      select 1
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      where m.id = message_id
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  );

drop policy if exists "Participants can add message reactions" on public.message_reactions;
create policy "Participants can add message reactions"
  on public.message_reactions for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.messages m
      join public.conversations c on c.id = m.conversation_id
      where m.id = message_id
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  );

drop policy if exists "Users can remove their own reactions" on public.message_reactions;
create policy "Users can remove their own reactions"
  on public.message_reactions for delete
  using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 3. CHAT THEMES & WALLPAPERS ON CONVERSATIONS
-- -----------------------------------------------------------------------------
alter table public.conversations
  add column if not exists theme text not null default 'classic',
  add column if not exists wallpaper_url text,
  add column if not exists wallpaper_path text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'conversations_theme_check'
  ) then
    alter table public.conversations
      add constraint conversations_theme_check
      check (theme in ('classic', 'midnight', 'emerald', 'plum', 'sunset', 'grid'));
  end if;
end $$;

drop policy if exists "Participants can update their conversations" on public.conversations;
create policy "Participants can update their conversations"
  on public.conversations for update
  using (auth.uid() = user_a or auth.uid() = user_b)
  with check (auth.uid() = user_a or auth.uid() = user_b);

-- -----------------------------------------------------------------------------
-- 4. CHAT NICKNAMES TABLE (per user per conversation)
-- -----------------------------------------------------------------------------
create table if not exists public.conversation_nicknames (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  nickname text not null check (char_length(trim(nickname)) between 1 and 32),
  updated_by uuid not null references public.profiles(id) on delete cascade,
  updated_at timestamptz not null default now(),
  unique (conversation_id, target_user_id)
);

create index if not exists conversation_nicknames_conv_idx
  on public.conversation_nicknames (conversation_id);

alter table public.conversation_nicknames enable row level security;

drop policy if exists "Participants can view chat nicknames" on public.conversation_nicknames;
create policy "Participants can view chat nicknames"
  on public.conversation_nicknames for select
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  );

drop policy if exists "Participants can insert chat nicknames" on public.conversation_nicknames;
create policy "Participants can insert chat nicknames"
  on public.conversation_nicknames for insert
  with check (
    auth.uid() = updated_by
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
        and (target_user_id = c.user_a or target_user_id = c.user_b)
    )
  );

drop policy if exists "Participants can update chat nicknames" on public.conversation_nicknames;
create policy "Participants can update chat nicknames"
  on public.conversation_nicknames for update
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  )
  with check (
    auth.uid() = updated_by
    and exists (
      select 1 from public.conversations c
      where c.id = conversation_id
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
        and (target_user_id = c.user_a or target_user_id = c.user_b)
    )
  );

drop policy if exists "Participants can delete chat nicknames" on public.conversation_nicknames;
create policy "Participants can delete chat nicknames"
  on public.conversation_nicknames for delete
  using (
    exists (
      select 1 from public.conversations c
      where c.id = conversation_id and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- 5. STORAGE BUCKET FOR CHAT WALLPAPERS
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-wallpapers',
  'chat-wallpapers',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public can view chat wallpapers" on storage.objects;
create policy "Public can view chat wallpapers"
  on storage.objects for select
  using (bucket_id = 'chat-wallpapers');

drop policy if exists "Participants can upload chat wallpapers" on storage.objects;
create policy "Participants can upload chat wallpapers"
  on storage.objects for insert
  with check (
    bucket_id = 'chat-wallpapers'
    and auth.role() = 'authenticated'
    and exists (
      select 1 from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  );

drop policy if exists "Participants can delete chat wallpapers" on storage.objects;
create policy "Participants can delete chat wallpapers"
  on storage.objects for delete
  using (
    bucket_id = 'chat-wallpapers'
    and auth.role() = 'authenticated'
    and exists (
      select 1 from public.conversations c
      where c.id::text = (storage.foldername(name))[1]
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
    )
  );

-- -----------------------------------------------------------------------------
-- 6. EXPLICIT GRANTS (anon & authenticated)
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on
  public.message_reactions,
  public.conversation_nicknames
  to authenticated;

grant update on public.conversations to authenticated;

revoke all on function public.mark_conversation_delivered(uuid) from public, anon;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_delivered(uuid) to authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. REALTIME PUBLICATION
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions'
  ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_nicknames'
  ) then
    alter publication supabase_realtime add table public.conversation_nicknames;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
