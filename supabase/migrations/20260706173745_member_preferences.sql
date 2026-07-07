-- Member food preferences (meal-planning epic, slice 9).
--
-- Likes/dislikes per member — the friendly counterweight to allergy records.
-- Read household-wide; their only planning influence is lunch-builder
-- ordering (liked float, disliked sink; nothing disabled or hidden).
--
-- Writes follow the member_allergies pattern (no RPC, direct RLS) with one
-- widening: a member manages their OWN entries (kids included), and adults
-- manage anyone's in the household. Rows are add/remove only — no UPDATE
-- policy (change of heart = remove + add), so no updated_at either.

create table if not exists public.member_preferences (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid not null
    references public.household_members (id) on delete cascade,
  kind text not null check (kind in ('like', 'dislike')),
  food text not null check (length(trim(food)) between 1 and 80),
  created_at timestamptz not null default now()
);

-- One entry per member/kind/food, case-insensitive — the same identity the
-- builder's pantry-style name match uses.
create unique index if not exists member_preferences_member_kind_food_key
  on public.member_preferences (member_id, kind, lower(food));

alter table public.member_preferences enable row level security;

-- Read: household-wide (prefs are shared color, not secrets).
drop policy if exists "Members can view their household's preferences" on public.member_preferences;
create policy "Members can view their household's preferences"
  on public.member_preferences for select
  using (household_id = public.user_household_id());

-- Write: the member themself (kids included) or an adult, own household only.
-- member_id must belong to that same household either way.
drop policy if exists "Members record their own preferences" on public.member_preferences;
create policy "Members record their own preferences"
  on public.member_preferences for insert
  with check (
    household_id = public.user_household_id()
    and (member_id = public.user_member_id() or public.user_is_adult())
    and member_id in (
      select id from public.household_members
      where household_id = public.user_household_id()
    )
  );

drop policy if exists "Members remove their own preferences" on public.member_preferences;
create policy "Members remove their own preferences"
  on public.member_preferences for delete
  using (
    household_id = public.user_household_id()
    and (member_id = public.user_member_id() or public.user_is_adult())
  );
