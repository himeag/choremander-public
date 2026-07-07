-- Households and household membership, with RLS.
--
-- Phase 2 scope: one household per user (unique on user_id), create-only
-- onboarding. Households are effectively single-member until invitations land,
-- so the member SELECT policy is the simple non-recursive `user_id = auth.uid()`
-- form. Co-member visibility (needed once households have >1 member) will be
-- added with a SECURITY DEFINER helper when invitations arrive — do NOT make a
-- household_members policy query household_members (infinite RLS recursion).

create table if not exists public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  display_name text not null,
  avatar_url text,
  created_at timestamptz not null default now(),
  -- One household per user (Phase 2 decision).
  unique (user_id)
);

create index if not exists household_members_household_id_idx
  on public.household_members (household_id);

alter table public.households enable row level security;
alter table public.household_members enable row level security;

-- households: a user can see a household they belong to.
drop policy if exists "Members can view their household" on public.households;
create policy "Members can view their household"
  on public.households for select
  using (
    id in (
      select household_id
      from public.household_members
      where user_id = auth.uid()
    )
  );

-- households: any authenticated user can create one (bootstrap — the creator is
-- not a member yet, so this checks only auth, not membership).
drop policy if exists "Authenticated users can create households" on public.households;
create policy "Authenticated users can create households"
  on public.households for insert
  with check (auth.uid() is not null);

-- household_members: a user can see their own membership row.
drop policy if exists "Users can view their own membership" on public.household_members;
create policy "Users can view their own membership"
  on public.household_members for select
  using (user_id = auth.uid());

-- household_members: a user can add themselves to a household.
drop policy if exists "Users can add themselves to a household" on public.household_members;
create policy "Users can add themselves to a household"
  on public.household_members for insert
  with check (user_id = auth.uid());
