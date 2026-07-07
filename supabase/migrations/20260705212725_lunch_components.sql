-- Approved lunch-component lists (meal-planning epic, slice 2).
--
-- 1. lunch_components: the five per-category lists the kid lunch-builder picks
--    from. Household-scoped; adults curate; no hard delete (deactivate keeps
--    history intact once lunches reference components).
-- 2. seed_default_lunch_components(): copies the shipped defaults into one
--    household. Idempotent per (household, category, name).
-- 3. create_household() gains a call to it, so every new household starts
--    populated.
-- 4. Backfill: existing households get the defaults now.
--
-- The VALUES list in seed_default_lunch_components is the canonical shipped
-- default set (allergen tags: dairy, egg, wheat, soy, fish). Everything is
-- lunchbox-friendly and aimed at 7-to-10-year-olds; the default spread uses
-- sunflower-seed butter rather than peanut butter since many schools are
-- nut-free.

-- 1. Table ---------------------------------------------------------------------

create table if not exists public.lunch_components (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  category text not null
    check (category in ('protein', 'carb', 'veggie', 'fruit', 'dessert')),
  name text not null check (length(trim(name)) between 1 and 80),
  allergens text[] not null default '{}',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lunch_components_household_id_idx
  on public.lunch_components (household_id);

-- One name per category per household (case-insensitive), so duplicates fail
-- loudly and the default seeding can be idempotent.
create unique index if not exists lunch_components_household_category_name_key
  on public.lunch_components (household_id, category, lower(name));

drop trigger if exists lunch_components_set_updated_at on public.lunch_components;
create trigger lunch_components_set_updated_at
  before update on public.lunch_components
  for each row execute function public.set_updated_at();

alter table public.lunch_components enable row level security;

-- Read: household-wide (kids browse the lists; the builder reads them).
drop policy if exists "Members can view their household's components" on public.lunch_components;
create policy "Members can view their household's components"
  on public.lunch_components for select
  using (household_id = public.user_household_id());

-- Write: adults of the owning household only. No DELETE policy — components
-- are deactivated, never removed (existing lunch picks must keep rendering).
drop policy if exists "Adults can add components" on public.lunch_components;
create policy "Adults can add components"
  on public.lunch_components for insert
  with check (household_id = public.user_household_id() and public.user_is_adult());

drop policy if exists "Adults can update components" on public.lunch_components;
create policy "Adults can update components"
  on public.lunch_components for update
  using (household_id = public.user_household_id() and public.user_is_adult())
  with check (household_id = public.user_household_id());

-- 2. Shipped defaults ------------------------------------------------------------

create or replace function public.seed_default_lunch_components(p_household_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.lunch_components (household_id, category, name, allergens)
  values
    -- Protein (reusable staples first, so the shared-protein nudge has
    -- something to converge on)
    (p_household_id, 'protein', 'Cooked / rotisserie chicken', '{}'),
    (p_household_id, 'protein', 'Turkey slices (deli)', '{}'),
    (p_household_id, 'protein', 'Ham slices (deli)', '{}'),
    (p_household_id, 'protein', 'String cheese / cheese cubes', '{dairy}'),
    (p_household_id, 'protein', 'Hard-boiled egg', '{egg}'),
    (p_household_id, 'protein', 'Hummus', '{}'),
    (p_household_id, 'protein', 'Sunflower-seed butter', '{}'),
    (p_household_id, 'protein', 'Greek yogurt', '{dairy}'),
    (p_household_id, 'protein', 'Tuna', '{fish}'),
    (p_household_id, 'protein', 'Edamame or black beans', '{soy}'),
    (p_household_id, 'protein', 'Turkey / chicken meatballs', '{}'),
    -- Carb / starch
    (p_household_id, 'carb', 'Sandwich bread', '{wheat}'),
    (p_household_id, 'carb', 'Tortilla / wrap', '{wheat}'),
    (p_household_id, 'carb', 'Whole-grain crackers', '{wheat}'),
    (p_household_id, 'carb', 'Pita bread', '{wheat}'),
    (p_household_id, 'carb', 'Pasta salad', '{wheat}'),
    (p_household_id, 'carb', 'Rice cakes', '{}'),
    (p_household_id, 'carb', 'Mini bagel', '{wheat}'),
    (p_household_id, 'carb', 'Pretzels', '{wheat}'),
    (p_household_id, 'carb', 'Dinner roll', '{wheat}'),
    (p_household_id, 'carb', 'Granola', '{}'),
    -- Veggie
    (p_household_id, 'veggie', 'Baby carrots', '{}'),
    (p_household_id, 'veggie', 'Cucumber slices', '{}'),
    (p_household_id, 'veggie', 'Cherry / grape tomatoes', '{}'),
    (p_household_id, 'veggie', 'Bell pepper strips', '{}'),
    (p_household_id, 'veggie', 'Sugar snap peas', '{}'),
    (p_household_id, 'veggie', 'Celery sticks', '{}'),
    (p_household_id, 'veggie', 'Broccoli florets', '{}'),
    (p_household_id, 'veggie', 'Edamame', '{soy}'),
    (p_household_id, 'veggie', 'Corn cup', '{}'),
    (p_household_id, 'veggie', 'Avocado slices', '{}'),
    -- Fruit
    (p_household_id, 'fruit', 'Apple slices', '{}'),
    (p_household_id, 'fruit', 'Grapes', '{}'),
    (p_household_id, 'fruit', 'Banana', '{}'),
    (p_household_id, 'fruit', 'Strawberries', '{}'),
    (p_household_id, 'fruit', 'Blueberries', '{}'),
    (p_household_id, 'fruit', 'Clementine segments', '{}'),
    (p_household_id, 'fruit', 'Melon cubes', '{}'),
    (p_household_id, 'fruit', 'Applesauce pouch', '{}'),
    (p_household_id, 'fruit', 'Pineapple chunks', '{}'),
    (p_household_id, 'fruit', 'Raisins / dried fruit', '{}'),
    -- Dessert (optional category)
    (p_household_id, 'dessert', 'Cookie', '{}'),
    (p_household_id, 'dessert', 'Yogurt tube', '{dairy}'),
    (p_household_id, 'dessert', 'Granola bar', '{}'),
    (p_household_id, 'dessert', 'Fruit snacks / fruit leather', '{}'),
    (p_household_id, 'dessert', 'Brownie bite', '{}'),
    (p_household_id, 'dessert', 'Pudding cup', '{dairy}'),
    (p_household_id, 'dessert', 'Dark chocolate square', '{}'),
    (p_household_id, 'dessert', 'Mini muffin', '{}'),
    (p_household_id, 'dessert', 'Animal crackers', '{wheat}')
  on conflict (household_id, category, lower(name)) do nothing;
$$;

-- 3. New households start populated ---------------------------------------------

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

  perform public.seed_default_lunch_components(v_household_id);

  return v_household_id;
end;
$$;

-- 4. Backfill existing households --------------------------------------------------

select public.seed_default_lunch_components(id) from public.households;
