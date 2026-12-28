-- =============================================================================
-- Tavlo — Phase 3 Migration: Self-Service Account Deletion RPC
-- Non-destructive & safe to re-run. Keeps all existing data intact.
-- Paste into Supabase Dashboard -> SQL Editor -> Run.
-- =============================================================================

-- Allows an authenticated user to permanently delete their own account.
-- All related rows (profiles, posts, likes, replies, notes, follows,
-- close_friends, conversations, messages) cascade delete automatically.
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  delete from auth.users where id = v_me;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
