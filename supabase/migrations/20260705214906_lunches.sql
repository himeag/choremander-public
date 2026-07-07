-- Lunches + per-slot picks (meal-planning epic, slice 3).
--
-- Planning is relative: a lunch belongs to a member and a weekday tag
-- (mon..sun), never a calendar date. Status is the planning lifecycle:
--   draft      — being built; owner (or an adult) edits freely
--   ready      — the member marked their planning done; kid-reversible
--   processed  — an adult turned it into groceries (slice 5); terminal and
--                immutable — history is settled
-- lunch_items are per-slot records (one pick per category), so concurrent
-- edits collide per-slot at worst and last-write-wins per row is acceptable.

-- Helper: the caller's own member row (SECURITY DEFINER like its siblings in
-- 20260705200026, so policies can use it without RLS recursion).
create or replace function public.user_member_id()
returns uuid
language sql
security definer
stable
set search_path = ''
as $$
  select id
  from public.household_members
  where user_id = auth.uid();
$$;

-- 1. lunches ---------------------------------------------------------------------

create table if not exists public.lunches (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  member_id uuid not null references public.household_members (id) on delete cascade,
  weekday text not null
    check (weekday in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')),
  status text not null default 'draft'
    check (status in ('draft', 'ready', 'processed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lunches_household_id_idx
  on public.lunches (household_id);

-- One ACTIVE lunch per member per weekday; processed lunches are history and
-- don't block next week's planning for the same weekday.
create unique index if not exists lunches_member_weekday_active_key
  on public.lunches (member_id, weekday)
  where status <> 'processed';

drop trigger if exists lunches_set_updated_at on public.lunches;
create trigger lunches_set_updated_at
  before update on public.lunches
  for each row execute function public.set_updated_at();

alter table public.lunches enable row level security;

-- Everyone in the household sees every lunch (the collaborative premise).
drop policy if exists "Members can view their household's lunches" on public.lunches;
create policy "Members can view their household's lunches"
  on public.lunches for select
  using (household_id = public.user_household_id());

-- A member starts their own lunch; adults start anyone's. New lunches are
-- always drafts, and the target member must be in the caller's household.
drop policy if exists "Members start their own lunches" on public.lunches;
create policy "Members start their own lunches"
  on public.lunches for insert
  with check (
    household_id = public.user_household_id()
    and (member_id = public.user_member_id() or public.user_is_adult())
    and member_id in (
      select id from public.household_members
      where household_id = public.user_household_id()
    )
    and status = 'draft'
  );

-- draft <-> ready by the owner (or an adult); -> processed by adults only
-- (slice 5's grocery review). Processed rows fail the USING clause, so they
-- are immutable for every client-side caller — settled history stays settled.
drop policy if exists "Members update their own unprocessed lunches" on public.lunches;
create policy "Members update their own unprocessed lunches"
  on public.lunches for update
  using (
    household_id = public.user_household_id()
    and status <> 'processed'
    and (member_id = public.user_member_id() or public.user_is_adult())
  )
  with check (
    household_id = public.user_household_id()
    and (status in ('draft', 'ready') or public.user_is_adult())
  );

-- No DELETE policy: an abandoned empty draft is harmless, and history is
-- never removed by clients.

-- 2. lunch_items -------------------------------------------------------------------

create table if not exists public.lunch_items (
  id uuid primary key default gen_random_uuid(),
  lunch_id uuid not null references public.lunches (id) on delete cascade,
  category text not null
    check (category in ('protein', 'carb', 'veggie', 'fruit', 'dessert')),
  component_id uuid not null references public.lunch_components (id),
  created_at timestamptz not null default now()
);

-- Exactly one pick per category per lunch; picking again replaces (upsert).
create unique index if not exists lunch_items_lunch_category_key
  on public.lunch_items (lunch_id, category);

create index if not exists lunch_items_lunch_id_idx
  on public.lunch_items (lunch_id);

alter table public.lunch_items enable row level security;

-- Visible with the lunch (subqueries run under lunches' own RLS, which is
-- already household-wide).
drop policy if exists "Members can view their household's lunch items" on public.lunch_items;
create policy "Members can view their household's lunch items"
  on public.lunch_items for select
  using (
    lunch_id in (
      select id from public.lunches
      where household_id = public.user_household_id()
    )
  );

-- Writable only while the parent lunch is a DRAFT the caller may edit (own
-- lunch, or adult), and only with an ACTIVE approved component of the SAME
-- category from the same household — no free entry, no cross-category or
-- cross-household picks, ever (kids' UI never offers them; this makes forged
-- requests fail too).
drop policy if exists "Members pick items for editable lunches" on public.lunch_items;
create policy "Members pick items for editable lunches"
  on public.lunch_items for insert
  with check (
    lunch_id in (
      select id from public.lunches
      where household_id = public.user_household_id()
        and status = 'draft'
        and (member_id = public.user_member_id() or public.user_is_adult())
    )
    and component_id in (
      select id from public.lunch_components
      where household_id = public.user_household_id()
        and active
        and category = lunch_items.category
    )
  );

drop policy if exists "Members replace items on editable lunches" on public.lunch_items;
create policy "Members replace items on editable lunches"
  on public.lunch_items for update
  using (
    lunch_id in (
      select id from public.lunches
      where household_id = public.user_household_id()
        and status = 'draft'
        and (member_id = public.user_member_id() or public.user_is_adult())
    )
  )
  with check (
    component_id in (
      select id from public.lunch_components
      where household_id = public.user_household_id()
        and active
        and category = lunch_items.category
    )
  );

-- Delete = un-pick (used for the optional dessert slot). Same edit rights.
drop policy if exists "Members unpick items on editable lunches" on public.lunch_items;
create policy "Members unpick items on editable lunches"
  on public.lunch_items for delete
  using (
    lunch_id in (
      select id from public.lunches
      where household_id = public.user_household_id()
        and status = 'draft'
        and (member_id = public.user_member_id() or public.user_is_adult())
    )
  );
