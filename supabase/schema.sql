-- ============================================================================
-- Curio — Cross-Platform Note & Vocabulary Capture App
-- Supabase PostgreSQL Schema
-- Project: cncielddmovetqpvnizb
-- ============================================================================

-- 1. Create the shared notes table
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  selected_text text not null check (char_length(btrim(selected_text)) > 0),
  html text,
  source_title text,
  source_url text,
  platform text not null default 'web'
    check (platform in ('pc', 'android', 'ios', 'web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Helpful indexes for fast newest-first listing and filtering
create index if not exists idx_notes_created_at
  on public.notes (created_at desc);

create index if not exists idx_notes_user_id_created_at
  on public.notes (user_id, created_at desc);

create index if not exists idx_notes_platform
  on public.notes (platform);

-- 3. Expose table to Supabase Data API roles (PostgREST + Realtime)
--    Least-privilege grants for MVP: select, insert, update, delete
grant select, insert, update, delete on table public.notes to anon, authenticated;

-- 4. Enable Row Level Security (required on all tables in exposed schemas)
alter table public.notes enable row level security;

-- ============================================================================
-- MVP POLICIES (Open demo access for instant testing without login)
-- Replace these with the Production Auth Policies below before shipping.
-- ============================================================================

drop policy if exists "MVP allow select notes" on public.notes;
create policy "MVP allow select notes"
  on public.notes
  for select
  to anon, authenticated
  using (true);

drop policy if exists "MVP allow insert notes" on public.notes;
create policy "MVP allow insert notes"
  on public.notes
  for insert
  to anon, authenticated
  with check (char_length(btrim(selected_text)) > 0);

drop policy if exists "MVP allow update notes" on public.notes;
create policy "MVP allow update notes"
  on public.notes
  for update
  to anon, authenticated
  using (true)
  with check (char_length(btrim(selected_text)) > 0);

drop policy if exists "MVP allow delete notes" on public.notes;
create policy "MVP allow delete notes"
  on public.notes
  for delete
  to anon, authenticated
  using (true);

-- 5. Enable Supabase Realtime (Postgres Changes)
alter table public.notes replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notes'
  ) then
    alter publication supabase_realtime add table public.notes;
  end if;
end
$$;

-- ============================================================================
-- PRODUCTION AUTH UPGRADE (Run when enabling Supabase Auth)
-- ============================================================================
-- -- 1. Link user_id to auth.users and default to the signed-in user:
-- alter table public.notes
--   alter column user_id set default auth.uid();
-- alter table public.notes
--   add constraint notes_user_id_fkey
--   foreign key (user_id) references auth.users(id) on delete cascade;
--
-- -- 2. Remove open MVP policies and revoke anon access:
-- drop policy if exists "MVP allow select notes" on public.notes;
-- drop policy if exists "MVP allow insert notes" on public.notes;
-- drop policy if exists "MVP allow delete notes" on public.notes;
-- revoke select, insert, delete on table public.notes from anon;
--
-- -- 3. Scope access strictly to each authenticated user's own notes:
-- create policy "Users can view their own notes"
--   on public.notes for select
--   to authenticated
--   using ((select auth.uid()) = user_id);
--
-- create policy "Users can insert their own notes"
--   on public.notes for insert
--   to authenticated
--   with check ((select auth.uid()) = user_id);
--
-- create policy "Users can delete their own notes"
--   on public.notes for delete
--   to authenticated
--   using ((select auth.uid()) = user_id);
