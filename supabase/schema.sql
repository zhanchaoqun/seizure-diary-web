-- Seizure diary cloud schema (Supabase / Postgres)
-- Run in Supabase SQL editor. Enable Email auth in Authentication settings.
-- RLS: members only see rows for families they belong to.

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  updated_at timestamptz default now()
);

create table if not exists public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null,
  created_by uuid references auth.users (id),
  created_at timestamptz default now()
);

create unique index if not exists families_invite_code_uidx on public.families (invite_code);

create table if not exists public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  display_name text,
  joined_at timestamptz default now(),
  primary key (family_id, user_id)
);

create table if not exists public.clusters (
  id text primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz default now(),
  updated_by uuid references auth.users (id)
);

create index if not exists clusters_family_id_idx on public.clusters (family_id);

create table if not exists public.regimens (
  id text primary key,
  family_id uuid not null references public.families (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz default now(),
  updated_by uuid references auth.users (id)
);

create table if not exists public.daily_doses (
  date_key text not null,
  family_id uuid not null references public.families (id) on delete cascade,
  payload jsonb not null,
  updated_at timestamptz default now(),
  updated_by uuid references auth.users (id),
  primary key (family_id, date_key)
);

create or replace function public.is_family_member(fid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.family_members m
    where m.family_id = fid and m.user_id = auth.uid()
  );
$$;

alter table public.profiles enable row level security;
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.clusters enable row level security;
alter table public.regimens enable row level security;
alter table public.daily_doses enable row level security;

drop policy if exists "profiles_select_own_or_family" on public.profiles;
create policy "profiles_select_own_or_family"
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1 from public.family_members fm
      join public.family_members me on me.family_id = fm.family_id
      where fm.user_id = profiles.id and me.user_id = auth.uid()
    )
  );

drop policy if exists "profiles_upsert_own" on public.profiles;
create policy "profiles_upsert_own"
  on public.profiles for insert to authenticated
  with check (id = auth.uid());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Scaffolding: authenticated users may read families to resolve invite_code.
-- Tighten later with an RPC that returns only a match.
-- See supabase/rls_tighten_families.sql (member-only SELECT + join_family RPC).
drop policy if exists "families_select_authenticated" on public.families;
create policy "families_select_authenticated"
  on public.families for select to authenticated
  using (true);

drop policy if exists "families_insert_auth" on public.families;
create policy "families_insert_auth"
  on public.families for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "families_update_admin" on public.families;
create policy "families_update_admin"
  on public.families for update to authenticated
  using (exists (
    select 1 from public.family_members m
    where m.family_id = id and m.user_id = auth.uid() and m.role = 'admin'
  ));

drop policy if exists "members_select_same_family" on public.family_members;
create policy "members_select_same_family"
  on public.family_members for select to authenticated
  using (public.is_family_member(family_id) or user_id = auth.uid());

drop policy if exists "members_insert_self" on public.family_members;
create policy "members_insert_self"
  on public.family_members for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "members_update_admin_or_self" on public.family_members;
create policy "members_update_admin_or_self"
  on public.family_members for update to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.family_members m
      where m.family_id = family_members.family_id
        and m.user_id = auth.uid() and m.role = 'admin'
    )
  );

drop policy if exists "clusters_member_all" on public.clusters;
create policy "clusters_member_all"
  on public.clusters for all to authenticated
  using (public.is_family_member(family_id))
  with check (public.is_family_member(family_id));

drop policy if exists "regimens_member_all" on public.regimens;
create policy "regimens_member_all"
  on public.regimens for all to authenticated
  using (public.is_family_member(family_id))
  with check (public.is_family_member(family_id));

drop policy if exists "daily_doses_member_all" on public.daily_doses;
create policy "daily_doses_member_all"
  on public.daily_doses for all to authenticated
  using (public.is_family_member(family_id))
  with check (public.is_family_member(family_id));

-- Optional realtime (Dashboard → Database → Replication):
-- alter publication supabase_realtime add table public.clusters;
