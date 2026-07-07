-- Meals, recipes & meal feedback (meal-planning epic, slice 11).
--
-- The meal planner is a LIST, not a schedule: a meal is a named idea the
-- household intends to cook — no weekday, no date, ever (epic decision,
-- re-scoped 2026-07-06; lunches keep their weekday tags). Meals are
-- household-level and collaboratively editable (any member, kids included),
-- with the same status lifecycle as lunches:
--   draft → ready (any member, reversible) → processed (adults, via grocery
--   review) — processed is terminal, settled history.
--
-- recipes is model-only this round (no import UI): it exists so a Recipe
-- Keeper export / manual recipes can land later without a data migration;
-- meals.recipe_id already links.
--
-- meal_feedback is REAL but display-only: rating/veto are binary one-row-
-- per-member-per-meal toggles (the row's presence is the thumbs-up / veto),
-- suggestion rows are free-standing meal ideas (meal_id null). Nothing here
-- aggregates into planning — the epic's influence principle.

-- 1. recipes -------------------------------------------------------------------

create table if not exists public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  source text not null default 'name_only'
    check (source in ('recipe_keeper', 'manual', 'url', 'name_only')),
  url text,
  body text,
  external_id text,
  created_at timestamptz not null default now()
);

create index if not exists recipes_household_id_idx
  on public.recipes (household_id);

alter table public.recipes enable row level security;

drop policy if exists "Members can view their household's recipes" on public.recipes;
create policy "Members can view their household's recipes"
  on public.recipes for select
  using (household_id = public.user_household_id());

-- Adult-curated (no UI yet — the importer will be adult-only when it lands).
drop policy if exists "Adults add recipes" on public.recipes;
create policy "Adults add recipes"
  on public.recipes for insert
  with check (
    household_id = public.user_household_id()
    and public.user_is_adult()
  );

drop policy if exists "Adults update recipes" on public.recipes;
create policy "Adults update recipes"
  on public.recipes for update
  using (household_id = public.user_household_id() and public.user_is_adult())
  with check (household_id = public.user_household_id());

drop policy if exists "Adults remove recipes" on public.recipes;
create policy "Adults remove recipes"
  on public.recipes for delete
  using (household_id = public.user_household_id() and public.user_is_adult());

-- 2. meals ---------------------------------------------------------------------

create table if not exists public.meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  recipe_id uuid references public.recipes (id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft', 'ready', 'processed')),
  created_by uuid not null references public.household_members (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists meals_household_id_idx
  on public.meals (household_id);

drop trigger if exists meals_set_updated_at on public.meals;
create trigger meals_set_updated_at
  before update on public.meals
  for each row execute function public.set_updated_at();

alter table public.meals enable row level security;

drop policy if exists "Members can view their household's meals" on public.meals;
create policy "Members can view their household's meals"
  on public.meals for select
  using (household_id = public.user_household_id());

-- Any member adds a meal (the collaborative default — kids included). New
-- meals are always drafts, attributed to the caller.
drop policy if exists "Members add meals" on public.meals;
create policy "Members add meals"
  on public.meals for insert
  with check (
    household_id = public.user_household_id()
    and created_by = public.user_member_id()
    and status = 'draft'
  );

-- Any member edits / readies an unprocessed meal; -> processed passes WITH
-- CHECK only for adults (grocery review). Processed rows fail USING, so
-- settled history stays settled — the same shape as lunches.
drop policy if exists "Members update unprocessed meals" on public.meals;
create policy "Members update unprocessed meals"
  on public.meals for update
  using (
    household_id = public.user_household_id()
    and status <> 'processed'
  )
  with check (
    household_id = public.user_household_id()
    and (status in ('draft', 'ready') or public.user_is_adult())
  );

-- Drafts only — a mistaken or junk entry. Ready/processed never delete
-- (un-ready first), mirroring the drafts-only rule shipped for lunches.
drop policy if exists "Members delete draft meals" on public.meals;
create policy "Members delete draft meals"
  on public.meals for delete
  using (
    household_id = public.user_household_id()
    and status = 'draft'
  );

-- 3. meal_feedback ---------------------------------------------------------------

create table if not exists public.meal_feedback (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  meal_id uuid references public.meals (id) on delete cascade,
  member_id uuid not null references public.household_members (id) on delete cascade,
  kind text not null check (kind in ('rating', 'veto', 'suggestion')),
  value text check (value is null or length(btrim(value)) between 1 and 80),
  created_at timestamptz not null default now(),
  -- Two shapes, made explicit: rating/veto rows point at a meal and carry no
  -- value (the row's presence IS the thumbs-up / veto); suggestion rows are
  -- free-standing ideas (no meal, value = the suggested name).
  constraint meal_feedback_shape check (
    (kind in ('rating', 'veto') and meal_id is not null and value is null)
    or (kind = 'suggestion' and meal_id is null and value is not null)
  )
);

-- Binary: one rating and one veto per member per meal.
create unique index if not exists meal_feedback_member_meal_kind_key
  on public.meal_feedback (meal_id, member_id, kind)
  where kind in ('rating', 'veto');

create index if not exists meal_feedback_household_id_idx
  on public.meal_feedback (household_id);

alter table public.meal_feedback enable row level security;

drop policy if exists "Members can view their household's meal feedback" on public.meal_feedback;
create policy "Members can view their household's meal feedback"
  on public.meal_feedback for select
  using (household_id = public.user_household_id());

-- Own rows only — you rate/veto/suggest as yourself (kids included). The
-- meal, when present, must be in the caller's household.
drop policy if exists "Members add their own meal feedback" on public.meal_feedback;
create policy "Members add their own meal feedback"
  on public.meal_feedback for insert
  with check (
    household_id = public.user_household_id()
    and member_id = public.user_member_id()
    and (
      meal_id is null
      or meal_id in (
        select id from public.meals
        where household_id = public.user_household_id()
      )
    )
  );

-- Toggling off / withdrawing = deleting your own row.
drop policy if exists "Members remove their own meal feedback" on public.meal_feedback;
create policy "Members remove their own meal feedback"
  on public.meal_feedback for delete
  using (
    household_id = public.user_household_id()
    and member_id = public.user_member_id()
  );

-- No UPDATE policy: feedback rows are presence-only or a fixed name — a
-- change is remove + re-add.

-- 4. process_ready_plans ----------------------------------------------------------

-- Supersedes process_ready_lunches (kept below for one release so the old
-- deployed code keeps working — migrate-before-deploy ordering). Same
-- SECURITY INVOKER contract: every write runs under the caller's own RLS,
-- so adult-only processing stays a database fact. The staleness guard now
-- covers both sets: if any passed lunch OR meal is no longer 'ready', the
-- whole confirm aborts — no items, no status changes.
create or replace function public.process_ready_plans(
  p_lunch_ids uuid[] default '{}',
  p_meal_ids uuid[] default '{}',
  p_lunch_item_names text[] default '{}',
  p_meal_item_names text[] default '{}',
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
  v_lunches integer := 0;
  v_meals integer := 0;
begin
  if cardinality(coalesce(p_lunch_ids, '{}')) = 0
     and cardinality(coalesce(p_meal_ids, '{}')) = 0 then
    raise exception 'nothing to process';
  end if;

  v_household_id := public.user_household_id();
  if v_household_id is null then
    raise exception 'not a household member';
  end if;

  if cardinality(coalesce(p_lunch_ids, '{}')) > 0 then
    update public.lunches
       set status = 'processed'
     where id = any (p_lunch_ids)
       and status = 'ready';
    get diagnostics v_lunches = row_count;
    if v_lunches <> (select count(distinct id) from unnest(p_lunch_ids) as t(id)) then
      raise exception 'stale_review';
    end if;
  end if;

  if cardinality(coalesce(p_meal_ids, '{}')) > 0 then
    update public.meals
       set status = 'processed'
     where id = any (p_meal_ids)
       and status = 'ready';
    get diagnostics v_meals = row_count;
    if v_meals <> (select count(distinct id) from unnest(p_meal_ids) as t(id)) then
      raise exception 'stale_review';
    end if;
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

  insert into public.grocery_items (list_id, name, source, added_by)
  select v_list_id, btrim(n), 'lunch', public.user_member_id()
    from unnest(coalesce(p_lunch_item_names, '{}')) as t(n);

  insert into public.grocery_items (list_id, name, source, added_by)
  select v_list_id, btrim(n), 'meal', public.user_member_id()
    from unnest(coalesce(p_meal_item_names, '{}')) as t(n);

  insert into public.grocery_items (list_id, name, source, added_by)
  select v_list_id, btrim(n), 'adhoc', public.user_member_id()
    from unnest(coalesce(p_adhoc_item_names, '{}')) as t(n);

  return v_lunches + v_meals;
end;
$$;
