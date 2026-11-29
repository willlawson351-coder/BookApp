-- BookApp: one row per user holding their whole library as JSON (STRATEGY §7.3).
-- Run this once in your Supabase project's SQL editor.

create table if not exists public.libraries (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.libraries enable row level security;

-- Each person can only see and change their own library.
drop policy if exists "read own library" on public.libraries;
create policy "read own library" on public.libraries
  for select using (auth.uid() = user_id);

drop policy if exists "insert own library" on public.libraries;
create policy "insert own library" on public.libraries
  for insert with check (auth.uid() = user_id);

drop policy if exists "update own library" on public.libraries;
create policy "update own library" on public.libraries
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "delete own library" on public.libraries;
create policy "delete own library" on public.libraries
  for delete using (auth.uid() = user_id);
