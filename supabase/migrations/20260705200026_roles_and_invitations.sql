-- Roles + household invitations (household-accounts epic, slice H1).
--
-- 1. household_members.role ('adult' | 'kid'); existing rows backfill 'adult'.
-- 2. SECURITY DEFINER helpers (user_household_id, user_is_adult) so policies
--    can consult household_members without RLS recursion (see the warning in
--    20260705174818_households.sql).
-- 3. Member visibility becomes household-wide (any member can read their own
--    household's member rows — and nothing of any other household).
-- 4. Membership writes move into the atomic SECURITY DEFINER
--    create_household(); the permissive Phase 2 bootstrap INSERT policies are
--    dropped. From here on, household_members rows are only ever written by
--    SECURITY DEFINER functions or the service-role admin path.
-- 5. household_invitations: single-use, expiring, unguessable-token invites.
--    Adults create/view/revoke. Redemption (join) arrives in slice H2.

-- 1. Role column -------------------------------------------------------------

alter table public.household_members
  add column if not exists role text not null default 'adult';

alter table public.household_members
  drop constraint if exists household_members_role_check;
alter table public.household_members
  add constraint household_members_role_check check (role in ('adult', 'kid'));

-- Every write path sets role explicitly; no default so nothing silently
-- becomes an adult.
alter table public.household_members alter column role drop default;

-- 2. SECURITY DEFINER helpers ------------------------------------------------
-- These read household_members as the function owner (bypassing RLS), which is
-- what makes household-wide policies safe from infinite recursion.

create or replace function public.user_household_id()
returns uuid
language sql
security definer
stable
set search_path = ''
as $$
  select household_id
  from public.household_members
  where user_id = auth.uid();
$$;

create or replace function public.user_is_adult()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.household_members
    where user_id = auth.uid() and role = 'adult'
  );
$$;

-- 3. Household-wide member visibility -----------------------------------------

drop policy if exists "Users can view their own membership" on public.household_members;
drop policy if exists "Members can view their household's members" on public.household_members;
create policy "Members can view their household's members"
  on public.household_members for select
  using (household_id = public.user_household_id());

drop policy if exists "Members can view their household" on public.households;
create policy "Members can view their household"
  on public.households for select
  using (id = public.user_household_id());

-- 4. Atomic household creation; drop the permissive bootstrap policies ---------

drop policy if exists "Authenticated users can create households" on public.households;
drop policy if exists "Users can add themselves to a household" on public.household_members;

create or replace function public.create_household(p_name text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_display_name), '') = '' then
    raise exception 'invalid_input';
  end if;
  -- One household per user. The unique (user_id) constraint backstops the race
  -- between this check and the insert below.
  if exists (select 1 from public.household_members where user_id = auth.uid()) then
    raise exception 'already_in_household';
  end if;

  insert into public.households (name)
  values (trim(p_name))
  returning id into v_household_id;

  insert into public.household_members (household_id, user_id, display_name, role)
  values (v_household_id, auth.uid(), trim(p_display_name), 'adult');

  return v_household_id;
end;
$$;

-- 5. Invitations ---------------------------------------------------------------

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  role text not null default 'adult' check (role in ('adult', 'kid')),
  -- 32 random bytes, hex-encoded (64 chars): unguessable by construction.
  token text not null unique default encode(extensions.gen_random_bytes(32), 'hex'),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'revoked', 'expired')),
  created_by uuid not null references public.household_members (id) on delete cascade,
  accepted_by uuid references auth.users (id),
  expires_at timestamptz not null default now() + interval '7 days',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists household_invitations_household_id_idx
  on public.household_invitations (household_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists household_invitations_set_updated_at on public.household_invitations;
create trigger household_invitations_set_updated_at
  before update on public.household_invitations
  for each row execute function public.set_updated_at();

alter table public.household_invitations enable row level security;

-- Adults of the household see its invitations (including tokens, so the join
-- link can be re-shown). Nobody else can read tokens; the join flow (H2)
-- validates a presented token via a SECURITY DEFINER function instead.
drop policy if exists "Adults can view their household's invitations" on public.household_invitations;
create policy "Adults can view their household's invitations"
  on public.household_invitations for select
  using (household_id = public.user_household_id() and public.user_is_adult());

drop policy if exists "Adults can create invitations for their household" on public.household_invitations;
create policy "Adults can create invitations for their household"
  on public.household_invitations for insert
  with check (
    household_id = public.user_household_id()
    and public.user_is_adult()
    and created_by = (
      select id from public.household_members where user_id = auth.uid()
    )
    and status = 'pending'
    and accepted_by is null
  );

-- Update = revoke (and later, expire). Scoped to the caller's own household.
drop policy if exists "Adults can update their household's invitations" on public.household_invitations;
create policy "Adults can update their household's invitations"
  on public.household_invitations for update
  using (household_id = public.user_household_id() and public.user_is_adult())
  with check (household_id = public.user_household_id());
