-- Grocery review (meal-planning epic, slice 5).
--
-- Three pieces:
--   1. pantry_items — flat per-household staples list, adult-curated, and
--      empty until an adult adds to it (no shipped defaults, by decision).
--      Used only to pre-uncheck proposed items during review — no
--      quantities, no tracking (stub boundary).
--   2. grocery_items INSERT policy — extended so adults can append
--      source='lunch'/'meal' items; slice 4 anticipated this as a
--      policy-only change (the check constraint already admits them).
--   3. process_ready_lunches() — the atomic confirm: marks the reviewed
--      lunches processed AND appends the adult's curated items to the
--      active grocery list, all-or-nothing. SECURITY INVOKER on purpose:
--      every write inside runs under the caller's own RLS, so adult-only
--      stays a database fact rather than a function argument.

-- 1. pantry_items -------------------------------------------------------------

create table if not exists public.pantry_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);

-- One staple per name per household, case-insensitively — "Milk" and "milk"
-- are the same staple, and review matching is case-insensitive to match.
create unique index if not exists pantry_items_household_name_key
  on public.pantry_items (household_id, lower(btrim(name)));

alter table public.pantry_items enable row level security;

drop policy if exists "Members can view their household's pantry" on public.pantry_items;
create policy "Members can view their household's pantry"
  on public.pantry_items for select
  using (household_id = public.user_household_id());

-- Curation is adult-only (the epic's permissions matrix), enforced here and
-- merely mirrored in UI.
drop policy if exists "Adults add pantry staples" on public.pantry_items;
create policy "Adults add pantry staples"
  on public.pantry_items for insert
  with check (
    household_id = public.user_household_id()
    and public.user_is_adult()
  );

drop policy if exists "Adults remove pantry staples" on public.pantry_items;
create policy "Adults remove pantry staples"
  on public.pantry_items for delete
  using (
    household_id = public.user_household_id()
    and public.user_is_adult()
  );

-- No UPDATE policy: it's a flat name list — a rename is remove + add.

-- 2. grocery_items INSERT policy ----------------------------------------------

-- Same shape as slice 4's policy plus the adult review branch: adults may
-- mint 'lunch'/'meal' items (grocery review's append); 'adhoc' stays open to
-- every member. Items are still always born unchecked, unarchived, and as
-- the caller.
drop policy if exists "Members add ad-hoc grocery items" on public.grocery_items;
drop policy if exists "Members add grocery items" on public.grocery_items;
create policy "Members add grocery items"
  on public.grocery_items for insert
  with check (
    list_id in (
      select id from public.grocery_lists
      where household_id = public.user_household_id()
    )
    and added_by = public.user_member_id()
    and checked = false
    and archived_at is null
    and (
      source = 'adhoc'
      or (source in ('lunch', 'meal') and public.user_is_adult())
    )
  );

-- 3. process_ready_lunches ------------------------------------------------------

-- The confirm behind /grocery/review. Everything runs in one transaction
-- under the CALLER's RLS:
--   - the lunches UPDATE only reaches rows in the caller's household
--     (USING), and promoting to 'processed' passes WITH CHECK only for
--     adults — a kid's forged call errors and rolls back whole;
--   - the item INSERTs require the adult branch of the policy above.
-- The reviewed set must settle exactly as reviewed: if any passed lunch is
-- no longer 'ready' (un-readied mid-review, processed by another adult, or
-- not the caller's to see), the whole confirm aborts — no items, no status
-- changes. The client surfaces that as "reload and re-review".
create or replace function public.process_ready_lunches(
  p_lunch_ids uuid[],
  p_lunch_item_names text[] default '{}',
  p_adhoc_item_names text[] default '{}'
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_list_id uuid;
  v_processed integer;
begin
  if p_lunch_ids is null or cardinality(p_lunch_ids) = 0 then
    raise exception 'nothing to process';
  end if;

  v_household_id := public.user_household_id();
  if v_household_id is null then
    raise exception 'not a household member';
  end if;

  update public.lunches
     set status = 'processed'
   where id = any (p_lunch_ids)
     and status = 'ready';
  get diagnostics v_processed = row_count;

  if v_processed <> (select count(distinct id) from unnest(p_lunch_ids) as t(id)) then
    raise exception 'stale_review';
  end if;

  -- The list row is minted lazily; the household's first confirm may be the
  -- thing that creates it (any member may under RLS). Loser of a concurrent
  -- first-create re-reads, as everywhere else.
  select id into v_list_id
    from public.grocery_lists
   where household_id = v_household_id;
  if v_list_id is null then
    insert into public.grocery_lists (household_id)
    values (v_household_id)
    on conflict (household_id) do nothing
    returning id into v_list_id;
    if v_list_id is null then
      select id into v_list_id
        from public.grocery_lists
       where household_id = v_household_id;
    end if;
  end if;
  if v_list_id is null then
    raise exception 'no grocery list';
  end if;

  -- Curated items (name checks ride the table constraint; empty arrays are
  -- fine — an all-in-pantry confirm still settles the lunches).
  insert into public.grocery_items (list_id, name, source, added_by)
  select v_list_id, btrim(n), 'lunch', public.user_member_id()
    from unnest(coalesce(p_lunch_item_names, '{}')) as t(n);

  insert into public.grocery_items (list_id, name, source, added_by)
  select v_list_id, btrim(n), 'adhoc', public.user_member_id()
    from unnest(coalesce(p_adhoc_item_names, '{}')) as t(n);

  return v_processed;
end;
$$;
