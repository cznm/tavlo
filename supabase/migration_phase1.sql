-- =============================================================================
-- Tavlo — Phase 1 Migration: Privacy, Follows, Close Friends, DM/Call Privacy
-- Non-destructive & safe to re-run. Keeps all existing data intact.
-- Paste into Supabase Dashboard -> SQL Editor -> Run.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. PROFILES: privacy columns
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_private boolean not null default false,
  add column if not exists dm_privacy text not null default 'everyone',
  add column if not exists call_privacy text not null default 'following';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_dm_privacy_check'
  ) then
    alter table public.profiles
      add constraint profiles_dm_privacy_check
      check (dm_privacy in ('everyone', 'following', 'close_friends', 'nobody'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'profiles_call_privacy_check'
  ) then
    alter table public.profiles
      add constraint profiles_call_privacy_check
      check (call_privacy in ('everyone', 'following', 'close_friends', 'nobody'));
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. FOLLOWS TABLE
-- -----------------------------------------------------------------------------
create table if not exists public.follows (
  id uuid primary key default gen_random_uuid(),
  follower_id uuid not null references public.profiles(id) on delete cascade,
  following_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'accepted' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  constraint follows_no_self check (follower_id <> following_id),
  constraint follows_unique_pair unique (follower_id, following_id)
);

create index if not exists follows_following_status_idx
  on public.follows (following_id, status);
create index if not exists follows_follower_status_idx
  on public.follows (follower_id, status);

alter table public.follows enable row level security;

-- -----------------------------------------------------------------------------
-- 3. CLOSE FRIENDS TABLE
-- -----------------------------------------------------------------------------
create table if not exists public.close_friends (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint close_friends_no_self check (user_id <> friend_id),
  constraint close_friends_unique_pair unique (user_id, friend_id)
);

create index if not exists close_friends_user_id_idx on public.close_friends (user_id);
create index if not exists close_friends_friend_id_idx on public.close_friends (friend_id);

alter table public.close_friends enable row level security;

-- -----------------------------------------------------------------------------
-- 4. AUDIENCE COLUMNS ON POSTS & NOTES
-- -----------------------------------------------------------------------------
alter table public.posts
  add column if not exists audience text not null default 'everyone';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'posts_audience_check'
  ) then
    alter table public.posts
      add constraint posts_audience_check
      check (audience in ('everyone', 'close_friends'));
  end if;
end $$;

alter table public.notes
  add column if not exists audience text not null default 'everyone';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'notes_audience_check'
  ) then
    alter table public.notes
      add constraint notes_audience_check
      check (audience in ('everyone', 'close_friends'));
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 5. SECURITY DEFINER HELPERS
-- -----------------------------------------------------------------------------
create or replace function public.is_accepted_follower(viewer_id uuid, target_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.follows
    where follower_id = viewer_id
      and following_id = target_id
      and status = 'accepted'
  );
$$;

create or replace function public.is_close_friend(owner_id uuid, viewer_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.close_friends
    where user_id = owner_id
      and friend_id = viewer_id
  );
$$;

create or replace function public.can_view_content(owner_id uuid, content_audience text)
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_viewer uuid := auth.uid();
  v_is_private boolean;
begin
  if v_viewer is not null and v_viewer = owner_id then
    return true;
  end if;

  if content_audience = 'close_friends' then
    return v_viewer is not null and public.is_close_friend(owner_id, v_viewer);
  end if;

  select p.is_private into v_is_private
  from public.profiles p
  where p.id = owner_id;

  if coalesce(v_is_private, false) = false then
    return true;
  end if;

  return v_viewer is not null and public.is_accepted_follower(v_viewer, owner_id);
end;
$$;

create or replace function public.can_message_user(sender_id uuid, target_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_privacy text;
begin
  if sender_id is null or target_id is null or sender_id = target_id then
    return false;
  end if;

  select p.dm_privacy into v_privacy
  from public.profiles p
  where p.id = target_id;

  case coalesce(v_privacy, 'everyone')
    when 'everyone' then
      return true;
    when 'following' then
      return public.is_accepted_follower(target_id, sender_id);
    when 'close_friends' then
      return public.is_close_friend(target_id, sender_id);
    when 'nobody' then
      return false;
    else
      return false;
  end case;
end;
$$;

create or replace function public.can_call_user(caller_id uuid, target_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_privacy text;
begin
  if caller_id is null or target_id is null or caller_id = target_id then
    return false;
  end if;

  select p.call_privacy into v_privacy
  from public.profiles p
  where p.id = target_id;

  case coalesce(v_privacy, 'following')
    when 'everyone' then
      return true;
    when 'following' then
      return public.is_accepted_follower(target_id, caller_id);
    when 'close_friends' then
      return public.is_close_friend(target_id, caller_id);
    when 'nobody' then
      return false;
    else
      return false;
  end case;
end;
$$;

-- Smart follow RPC: sets 'pending' if target is private, 'accepted' otherwise
create or replace function public.follow_user(target_user_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_is_private boolean;
  v_status text;
  v_existing text;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  if target_user_id is null or target_user_id = v_me then
    raise exception 'Cannot follow yourself';
  end if;

  select status into v_existing
  from public.follows
  where follower_id = v_me and following_id = target_user_id;

  if v_existing is not null then
    return v_existing;
  end if;

  select p.is_private into v_is_private
  from public.profiles p
  where p.id = target_user_id;

  if v_is_private is null then
    raise exception 'User not found';
  end if;

  v_status := case when v_is_private then 'pending' else 'accepted' end;

  insert into public.follows (follower_id, following_id, status)
  values (v_me, target_user_id, v_status)
  on conflict (follower_id, following_id) do nothing;

  return v_status;
end;
$$;

-- Auto-accept pending follow requests when a user switches from private to public
create or replace function public.handle_profile_privacy_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.is_private = true and new.is_private = false then
    update public.follows
    set status = 'accepted'
    where following_id = new.id and status = 'pending';
  end if;
  return new;
end;
$$;

drop trigger if exists on_profile_privacy_change on public.profiles;
create trigger on_profile_privacy_change
  after update of is_private on public.profiles
  for each row execute function public.handle_profile_privacy_change();

-- Update conversation RPC to respect dm_privacy for new conversations
create or replace function public.get_or_create_conversation(other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_a uuid;
  v_b uuid;
  v_id uuid;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  if other_user_id is null or other_user_id = v_me then
    raise exception 'Cannot start a conversation with yourself';
  end if;

  v_a := least(v_me, other_user_id);
  v_b := greatest(v_me, other_user_id);

  select id into v_id
  from public.conversations
  where user_a = v_a and user_b = v_b;

  if v_id is not null then
    return v_id;
  end if;

  if not public.can_message_user(v_me, other_user_id) then
    raise exception 'This user restricts who can send them messages.';
  end if;

  insert into public.conversations (user_a, user_b)
  values (v_a, v_b)
  on conflict (user_a, user_b) do nothing;

  select id into v_id
  from public.conversations
  where user_a = v_a and user_b = v_b;

  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. RLS POLICIES
-- -----------------------------------------------------------------------------

-- FOLLOWS policies
drop policy if exists "Accepted follows and own requests are viewable" on public.follows;
create policy "Accepted follows and own requests are viewable"
  on public.follows for select
  using (
    status = 'accepted'
    or auth.uid() = follower_id
    or auth.uid() = following_id
  );

drop policy if exists "Users can create follows respecting privacy" on public.follows;
create policy "Users can create follows respecting privacy"
  on public.follows for insert
  with check (
    auth.uid() = follower_id
    and follower_id <> following_id
    and (
      (
        status = 'accepted'
        and exists (
          select 1 from public.profiles p
          where p.id = following_id and p.is_private = false
        )
      )
      or (
        status = 'pending'
        and exists (
          select 1 from public.profiles p
          where p.id = following_id and p.is_private = true
        )
      )
    )
  );

drop policy if exists "Recipients can accept pending follow requests" on public.follows;
create policy "Recipients can accept pending follow requests"
  on public.follows for update
  using (auth.uid() = following_id)
  with check (auth.uid() = following_id and status = 'accepted');

drop policy if exists "Follower or recipient can delete follow" on public.follows;
create policy "Follower or recipient can delete follow"
  on public.follows for delete
  using (auth.uid() = follower_id or auth.uid() = following_id);

-- CLOSE FRIENDS policies
drop policy if exists "Users can view their own close friends" on public.close_friends;
create policy "Users can view their own close friends"
  on public.close_friends for select
  using (auth.uid() = user_id);

drop policy if exists "Users can add their own close friends" on public.close_friends;
create policy "Users can add their own close friends"
  on public.close_friends for insert
  with check (auth.uid() = user_id and user_id <> friend_id);

drop policy if exists "Users can remove their own close friends" on public.close_friends;
create policy "Users can remove their own close friends"
  on public.close_friends for delete
  using (auth.uid() = user_id);

-- POSTS policies (updated for private profiles & close friends)
drop policy if exists "Posts are viewable by everyone" on public.posts;
drop policy if exists "Posts are viewable respecting privacy and audience" on public.posts;
create policy "Posts are viewable respecting privacy and audience"
  on public.posts for select
  using (public.can_view_content(user_id, audience));

-- NOTES policies (updated for private profiles & close friends)
drop policy if exists "Active notes are viewable by everyone" on public.notes;
drop policy if exists "Active notes are viewable respecting privacy and audience" on public.notes;
create policy "Active notes are viewable respecting privacy and audience"
  on public.notes for select
  using (
    auth.uid() = user_id
    or (expires_at > now() and public.can_view_content(user_id, audience))
  );

-- LIKES policies (respect parent post visibility)
drop policy if exists "Likes are viewable by everyone" on public.likes;
drop policy if exists "Likes are viewable for accessible posts" on public.likes;
create policy "Likes are viewable for accessible posts"
  on public.likes for select
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_id and public.can_view_content(p.user_id, p.audience)
    )
  );

drop policy if exists "Authenticated users can like posts" on public.likes;
drop policy if exists "Authenticated users can like accessible posts" on public.likes;
create policy "Authenticated users can like accessible posts"
  on public.likes for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.posts p
      where p.id = post_id and public.can_view_content(p.user_id, p.audience)
    )
  );

-- REPLIES policies (respect parent post visibility)
drop policy if exists "Replies are viewable by everyone" on public.replies;
drop policy if exists "Replies are viewable for accessible posts" on public.replies;
create policy "Replies are viewable for accessible posts"
  on public.replies for select
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_id and public.can_view_content(p.user_id, p.audience)
    )
  );

drop policy if exists "Authenticated users can reply to posts" on public.replies;
drop policy if exists "Authenticated users can reply to accessible posts" on public.replies;
create policy "Authenticated users can reply to accessible posts"
  on public.replies for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.posts p
      where p.id = post_id and public.can_view_content(p.user_id, p.audience)
    )
  );

-- MESSAGES insert policy (enforce recipient dm_privacy)
drop policy if exists "Participants can send messages" on public.messages;
create policy "Participants can send messages"
  on public.messages for insert
  with check (
    auth.uid() = sender_id
    and exists (
      select 1
      from public.conversations c
      where c.id = conversation_id
        and (c.user_a = auth.uid() or c.user_b = auth.uid())
        and public.can_message_user(
          auth.uid(),
          case when c.user_a = auth.uid() then c.user_b else c.user_a end
        )
    )
  );

-- -----------------------------------------------------------------------------
-- 7. EXPLICIT GRANTS (anon & authenticated)
-- -----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select on public.profiles, public.posts, public.likes, public.replies, public.notes, public.follows
  to anon, authenticated;

grant select on public.close_friends, public.conversations, public.messages
  to authenticated;

grant insert, update, delete on
  public.profiles,
  public.posts,
  public.likes,
  public.replies,
  public.notes,
  public.follows,
  public.close_friends,
  public.conversations,
  public.messages
  to authenticated;

grant execute on function public.is_username_available(text) to anon, authenticated;
grant execute on function public.is_accepted_follower(uuid, uuid) to anon, authenticated;
grant execute on function public.is_close_friend(uuid, uuid) to anon, authenticated;
grant execute on function public.can_view_content(uuid, text) to anon, authenticated;

grant execute on function public.follow_user(uuid) to authenticated;
grant execute on function public.can_message_user(uuid, uuid) to authenticated;
grant execute on function public.can_call_user(uuid, uuid) to authenticated;
grant execute on function public.get_or_create_conversation(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. REALTIME
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'follows'
  ) then
    alter publication supabase_realtime add table public.follows;
  end if;
end $$;
```