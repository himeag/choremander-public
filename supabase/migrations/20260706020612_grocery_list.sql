-- Grocery list (meal-planning epic, slice 4).
--
-- One list per household — "the active list". Items archive individually
-- (archived_at) instead of the list rotating, so the list row is stable and
-- a fine realtime filter key. Created lazily by the app (first visit /
-- first add); nothing here mints one per existing household.
--
-- Sources: 'adhoc' is the only client-insertable source this slice. 'lunch'
-- and 'meal' arrive with grocery review (slice 5), which will extend the
-- INSERT policy; the check constraint already admits them so that's a
-- policy-only change.

-- 1. grocery_lists ----------------------------------------------------------------

create table if not exists public.grocery_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- One list per household, full stop. Concurrent first-creates race on this;
-- the loser re-reads (same pattern as lunches' first-pick).
create unique index if not exists grocery_lists_household_key
  on public.grocery_lists (household_id);

alter table public.grocery_lists enable row level security;

drop policy if exists "Members can view their household's grocery list" on public.grocery_lists;
create policy "Members can view their household's grocery list"
  on public.grocery_lists for select
  using (household_id = public.user_household_id());

-- Any member — kids included — may mint the household's list (it appears on
-- first use, whoever gets there first).
drop policy if exists "Members create their household's grocery list" on public.grocery_lists;
create policy "Members create their household's grocery list"
  on public.grocery_lists for insert
  with check (household_id = public.user_household_id());

-- No UPDATE/DELETE policies: the list row is permanent plumbing.

-- 2. grocery_items ----------------------------------------------------------------

create table if not exists public.grocery_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.grocery_lists (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  source text not null default 'adhoc'
    check (source in ('lunch', 'meal', 'adhoc')),
  checked boolean not null default false,
  -- Who added it (shown on the row). SET NULL keeps the item if the member
  -- row ever goes away — the list is the household's, not the adder's.
  added_by uuid references public.household_members (id) on delete set null,
  -- NULL = on the active list; "clear checked" stamps it. Archived rows are
  -- retained history, invisible to the UI and immutable to clients.
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists grocery_items_list_id_idx
  on public.grocery_items (list_id);

drop trigger if exists grocery_items_set_updated_at on public.grocery_items;
create trigger grocery_items_set_updated_at
  before update on public.grocery_items
  for each row execute function public.set_updated_at();

alter table public.grocery_items enable row level security;

drop policy if exists "Members can view their household's grocery items" on public.grocery_items;
create policy "Members can view their household's grocery items"
  on public.grocery_items for select
  using (
    list_id in (
      select id from public.grocery_lists
      where household_id = public.user_household_id()
    )
  );

-- Ad-hoc adds: any member, onto their household's list, as themselves.
-- Items are born unchecked, unarchived, and 'adhoc' — the other sources are
-- minted by grocery review (slice 5), not by hand.
drop policy if exists "Members add ad-hoc grocery items" on public.grocery_items;
create policy "Members add ad-hoc grocery items"
  on public.grocery_items for insert
  with check (
    list_id in (
      select id from public.grocery_lists
      where household_id = public.user_household_id()
    )
    and added_by = public.user_member_id()
    and source = 'adhoc'
    and checked = false
    and archived_at is null
  );

-- Shopping updates: any member may edit ACTIVE items (check/uncheck is the
-- real use; last-write-wins per row). Stamping archived_at — "clear checked"
-- — is adult-only, and archived rows fail USING, so archiving is one-way for
-- every client-side caller.
drop policy if exists "Members update active grocery items" on public.grocery_items;
create policy "Members update active grocery items"
  on public.grocery_items for update
  using (
    archived_at is null
    and list_id in (
      select id from public.grocery_lists
      where household_id = public.user_household_id()
    )
  )
  with check (
    list_id in (
      select id from public.grocery_lists
      where household_id = public.user_household_id()
    )
    and (archived_at is null or public.user_is_adult())
  );

-- No DELETE policy: clearing archives (reversible in data); nothing is
-- client-deletable.

-- 3. Realtime ---------------------------------------------------------------------

-- Liveness is this surface's hard requirement: clients subscribe to
-- postgres_changes on grocery_items (filtered by list_id, RLS-scoped).
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'grocery_items'
  ) then
    alter publication supabase_realtime add table public.grocery_items;
  end if;
end $$;
