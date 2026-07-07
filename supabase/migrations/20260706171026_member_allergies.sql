-- Member allergy records (meal-planning epic, slice 6).
--
-- A thin record layer on the member profile: adults record a member's
-- allergies (substance + optional note), the whole household can read them.
-- Records-only this round — no builder warnings or other enforcement. The
-- lunch_components.allergens tags are kept as data so a warning can be added
-- later as a UI-only change.
--
-- Writes follow the lunch_components pattern: no RPC, just RLS policies —
-- adults of the owning household insert/delete directly. member_id must belong
-- to the same household (a member can't be tagged with another household's
-- person). Unlike components, allergy rows are hard-deletable (removing a
-- record is the intended "remove" action; nothing references them).

create table if not exists public.member_allergies (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid not null
    references public.household_members (id) on delete cascade,
  substance text not null check (length(trim(substance)) between 1 and 80),
  notes text check (notes is null or length(notes) <= 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists member_allergies_member_id_idx
  on public.member_allergies (member_id);

drop trigger if exists member_allergies_set_updated_at on public.member_allergies;
create trigger member_allergies_set_updated_at
  before update on public.member_allergies
  for each row execute function public.set_updated_at();

alter table public.member_allergies enable row level security;

-- Read: household-wide (safety info — any member can check before sharing food).
drop policy if exists "Members can view their household's allergies" on public.member_allergies;
create policy "Members can view their household's allergies"
  on public.member_allergies for select
  using (household_id = public.user_household_id());

-- Write: adults of the owning household only. member_id must be a member of
-- that same household.
drop policy if exists "Adults can add allergies" on public.member_allergies;
create policy "Adults can add allergies"
  on public.member_allergies for insert
  with check (
    household_id = public.user_household_id()
    and public.user_is_adult()
    and member_id in (
      select id from public.household_members
      where household_id = public.user_household_id()
    )
  );

drop policy if exists "Adults can remove allergies" on public.member_allergies;
create policy "Adults can remove allergies"
  on public.member_allergies for delete
  using (household_id = public.user_household_id() and public.user_is_adult());
