-- Component suggestions (meal-planning epic, slice 10).
--
-- "Ask a grown-up": a kid proposes a component that isn't on the approved
-- list. One atomic RPC records the ask AND places it as a provisional pick in
-- their lunch (lunch_items.suggestion_id set, component_id null); an adult
-- later approves (mints/reuses a real component and repoints the picks) or
-- rejects (empties the slots). The parent-approved-list invariant holds:
-- nothing a kid types becomes pickable for everyone without an adult approve.
--
-- Writes go through SECURITY DEFINER RPCs (the no-write-policy pattern —
-- every permission is checked explicitly inside, since DEFINER bypasses RLS):
--   suggest_component()             — that lunch's member or adult
--   approve_component_suggestion()  — adult only
--   reject_component_suggestion()   — adult only
-- Provisional lunch_items rows stay unreachable by direct client writes: the
-- existing lunch_items INSERT/UPDATE policies require a valid component_id,
-- so a forged suggestion_id write fails WITH CHECK; only the RPCs mint them.

-- 1. component_suggestions -----------------------------------------------------

create table if not exists public.component_suggestions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  -- Who suggested it (an adult can ask on a kid's behalf, so this is the
  -- caller, not necessarily the lunch's member).
  member_id uuid not null
    references public.household_members (id) on delete cascade,
  category text not null
    check (category in ('protein', 'carb', 'veggie', 'fruit', 'dessert')),
  name text not null check (length(trim(name)) between 1 and 80),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  -- Set on approve: the created/reused component.
  component_id uuid references public.lunch_components (id) on delete set null,
  resolved_by uuid references public.household_members (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists component_suggestions_household_id_idx
  on public.component_suggestions (household_id);

alter table public.component_suggestions enable row level security;

-- Read: household-wide (the kid's pending tag and the adult queue both read
-- it). No write policies — all writes go through the RPCs below.
drop policy if exists "Members can view their household's suggestions" on public.component_suggestions;
create policy "Members can view their household's suggestions"
  on public.component_suggestions for select
  using (household_id = public.user_household_id());

-- 2. lunch_items: a slot holds a component OR a pending suggestion --------------

alter table public.lunch_items alter column component_id drop not null;

alter table public.lunch_items
  add column if not exists suggestion_id uuid
    references public.component_suggestions (id) on delete cascade;

-- Exactly one of the two — a slot is never empty-handed or double-booked.
alter table public.lunch_items
  drop constraint if exists lunch_items_exactly_one_source;
alter table public.lunch_items
  add constraint lunch_items_exactly_one_source
  check (num_nonnulls(component_id, suggestion_id) = 1);

create index if not exists lunch_items_suggestion_id_idx
  on public.lunch_items (suggestion_id);

-- 3. suggest_component -----------------------------------------------------------

-- The builder's "ask a grown-up": atomically records a pending suggestion and
-- places it as the provisional pick for that category on the member's lunch
-- (creating the draft on a first-slot ask, same as a normal first pick).
-- Addressed by (member, weekday) like the pick actions, so it rides the same
-- FIFO client queue.
create or replace function public.suggest_component(
  p_member_id uuid,
  p_weekday text,
  p_category text,
  p_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_caller_member uuid;
  v_lunch_id uuid;
  v_lunch_status text;
  v_suggestion_id uuid;
begin
  v_household_id := public.user_household_id();
  v_caller_member := public.user_member_id();
  if v_household_id is null or v_caller_member is null then
    raise exception 'not_a_member';
  end if;

  -- Only your own lunch, unless you're an adult — the builder's core
  -- permission, checked explicitly because DEFINER bypasses RLS.
  if p_member_id <> v_caller_member and not public.user_is_adult() then
    raise exception 'not_your_lunch';
  end if;
  if not exists (
    select 1 from public.household_members
    where id = p_member_id and household_id = v_household_id
  ) then
    raise exception 'not_your_lunch';
  end if;

  if p_weekday not in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun') then
    raise exception 'bad_weekday';
  end if;

  -- The ask itself; category/name validity ride the table constraints.
  insert into public.component_suggestions (household_id, member_id, category, name)
  values (v_household_id, v_caller_member, p_category, btrim(p_name))
  returning id into v_suggestion_id;

  -- The member's active lunch for that weekday, or a fresh draft.
  select id, status into v_lunch_id, v_lunch_status
    from public.lunches
   where member_id = p_member_id
     and weekday = p_weekday
     and status <> 'processed';
  if v_lunch_id is not null and v_lunch_status <> 'draft' then
    raise exception 'lunch_not_editable';
  end if;
  if v_lunch_id is null then
    insert into public.lunches (household_id, member_id, weekday)
    values (v_household_id, p_member_id, p_weekday)
    returning id into v_lunch_id;
  end if;

  -- The provisional pick: fills its category (visibly pending), replacing any
  -- prior pick in the slot like a normal pick would.
  insert into public.lunch_items (lunch_id, category, component_id, suggestion_id)
  values (v_lunch_id, p_category, null, v_suggestion_id)
  on conflict (lunch_id, category)
  do update set component_id = null, suggestion_id = excluded.suggestion_id;

  return v_suggestion_id;
end;
$$;

-- 4. approve_component_suggestion -------------------------------------------------

-- Adult approve: mint (or reuse, case-insensitively; an inactive match is
-- reactivated, never duplicated) an active component, stamp the suggestion,
-- and turn its provisional picks into normal picks — non-processed lunches
-- only; settled history keeps the suggested name it processed with.
create or replace function public.approve_component_suggestion(
  p_suggestion_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_category text;
  v_name text;
  v_status text;
  v_component_id uuid;
  v_resolved integer;
begin
  v_household_id := public.user_household_id();
  if v_household_id is null or not public.user_is_adult() then
    raise exception 'adults_only';
  end if;

  select category, name, status into v_category, v_name, v_status
    from public.component_suggestions
   where id = p_suggestion_id and household_id = v_household_id;
  if v_category is null then
    raise exception 'not_found';
  end if;
  if v_status <> 'pending' then
    raise exception 'already_resolved';
  end if;

  select id into v_component_id
    from public.lunch_components
   where household_id = v_household_id
     and category = v_category
     and lower(name) = lower(v_name);
  if v_component_id is null then
    insert into public.lunch_components (household_id, category, name)
    values (v_household_id, v_category, v_name)
    returning id into v_component_id;
  else
    update public.lunch_components set active = true
     where id = v_component_id and not active;
  end if;

  -- Exactly one pending → approved; the loser of a concurrent resolve raises
  -- and rolls the whole thing (component mint included) back.
  update public.component_suggestions
     set status = 'approved',
         component_id = v_component_id,
         resolved_by = public.user_member_id(),
         resolved_at = now()
   where id = p_suggestion_id and status = 'pending';
  get diagnostics v_resolved = row_count;
  if v_resolved = 0 then
    raise exception 'already_resolved';
  end if;

  update public.lunch_items
     set component_id = v_component_id, suggestion_id = null
   where suggestion_id = p_suggestion_id
     and lunch_id in (
       select id from public.lunches where status <> 'processed'
     );

  return v_component_id;
end;
$$;

-- 5. reject_component_suggestion --------------------------------------------------

-- Adult reject: stamp the suggestion and empty its provisional slots — again
-- non-processed lunches only. No component is created.
create or replace function public.reject_component_suggestion(
  p_suggestion_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
  v_resolved integer;
begin
  v_household_id := public.user_household_id();
  if v_household_id is null or not public.user_is_adult() then
    raise exception 'adults_only';
  end if;

  update public.component_suggestions
     set status = 'rejected',
         resolved_by = public.user_member_id(),
         resolved_at = now()
   where id = p_suggestion_id
     and household_id = v_household_id
     and status = 'pending';
  get diagnostics v_resolved = row_count;
  if v_resolved = 0 then
    if exists (
      select 1 from public.component_suggestions
      where id = p_suggestion_id and household_id = v_household_id
    ) then
      raise exception 'already_resolved';
    end if;
    raise exception 'not_found';
  end if;

  delete from public.lunch_items
   where suggestion_id = p_suggestion_id
     and lunch_id in (
       select id from public.lunches where status <> 'processed'
     );
end;
$$;
