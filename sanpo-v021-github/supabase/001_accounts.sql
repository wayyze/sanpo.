-- Run once in a dedicated sanpo Supabase project.
begin;
create table public.sanpo_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace jsonb not null check (jsonb_typeof(workspace) = 'object' and octet_length(workspace::text) <= 2000000),
  revision bigint not null default 1 check (revision >= 1),
  updated_at timestamptz not null default now()
);
alter table public.sanpo_workspaces enable row level security;
revoke all on table public.sanpo_workspaces from public, anon, authenticated;
grant select, insert, update, delete on table public.sanpo_workspaces to authenticated;
create policy "Read own workspace" on public.sanpo_workspaces for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own workspace" on public.sanpo_workspaces for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own workspace" on public.sanpo_workspaces for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Delete own workspace" on public.sanpo_workspaces for delete to authenticated using ((select auth.uid()) = user_id);
commit;
