-- IMPORTANT: Apply this in the Supabase SQL editor ONLY AFTER deploying the client
-- that calls join_family via sb.rpc(...). Applying before that client update breaks
-- invite join (old client selects families by invite_code / inserts members directly).
--
-- Tighten family invite RLS: security-definer join_family RPC + member-only SELECT
-- + creator-only members INSERT (RPC bypasses RLS for invite joins).

create or replace function public.join_family(p_invite_code text, p_display_name text default null)
returns public.families
language plpgsql
security definer
set search_path = public
as $$
declare
  fam public.families;
  uname text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select * into fam
  from public.families
  where lower(invite_code) = lower(trim(p_invite_code))
  limit 1;

  if fam.id is null then
    raise exception 'invalid invite code';
  end if;

  uname := coalesce(nullif(trim(p_display_name), ''), '成员');

  insert into public.family_members (family_id, user_id, role, display_name)
  values (fam.id, auth.uid(), 'member', left(uname, 64))
  on conflict (family_id, user_id) do update
    set display_name = excluded.display_name;

  return fam;
end;
$$;

revoke all on function public.join_family(text, text) from public;
grant execute on function public.join_family(text, text) to authenticated;


-- Helper for RLS (security definer avoids policy recursion on family_members).
create or replace function public.is_family_admin(fid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.family_members m
    where m.family_id = fid and m.user_id = auth.uid() and m.role = 'admin'
  );
$$;

revoke all on function public.is_family_admin(uuid) from public;
grant execute on function public.is_family_admin(uuid) to authenticated;


-- Members may only see families they belong to (no global invite scrape).
-- getCloudInviteCode / bootstrap select-by-id still work via is_family_member(id).
drop policy if exists "families_select_authenticated" on public.families;
drop policy if exists "families_select_member" on public.families;
create policy "families_select_member"
  on public.families for select to authenticated
  using (public.is_family_member(id));

-- Block direct invite self-join; joining goes through join_family() (security definer).
-- createCloudFamily admin insert still works: families.created_by = auth.uid().
-- Do NOT require is_family_member on insert (chicken-egg with first admin row).
drop policy if exists "members_insert_self" on public.family_members;
drop policy if exists "members_insert_creator_or_rpc" on public.family_members;
drop policy if exists "members_insert_family_creator" on public.family_members;
create policy "members_insert_family_creator"
  on public.family_members for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.families f
      where f.id = family_id and f.created_by = auth.uid()
    )
    and role in ('admin', 'member')
  );

-- Prevent self-escalation to admin; admins may update any member; self may update display_name but not raise role.
drop policy if exists "members_update_admin_or_self" on public.family_members;
create policy "members_update_admin_or_self"
  on public.family_members for update to authenticated
  using (
    user_id = auth.uid()
    or public.is_family_admin(family_id)
  )
  with check (
    public.is_family_admin(family_id)
    or (
      user_id = auth.uid()
      and role = 'member'
    )
  );

-- Admins may remove other members (not themselves).
drop policy if exists "members_delete_admin" on public.family_members;
create policy "members_delete_admin"
  on public.family_members for delete to authenticated
  using (
    public.is_family_admin(family_id)
    and user_id <> auth.uid()
  );


-- Fix chicken-egg: creator membership insert + see own new family.
create or replace function public.is_family_creator(fid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.families f
    where f.id = fid and f.created_by = auth.uid()
  );
$$;

revoke all on function public.is_family_creator(uuid) from public;
grant execute on function public.is_family_creator(uuid) to authenticated;

drop policy if exists "members_insert_family_creator" on public.family_members;
create policy "members_insert_family_creator"
  on public.family_members for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.is_family_creator(family_id)
    and role in ('admin', 'member')
  );

drop policy if exists "families_select_member" on public.families;
create policy "families_select_member"
  on public.families for select to authenticated
  using (
    public.is_family_member(id)
    or created_by = auth.uid()
  );
