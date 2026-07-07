-- Week lock (nav-cleanup epic, slice 3).
--
-- Grocery processing now LOCKS a lunch week instead of retiring it:
--   processed  — sent to groceries; visible to everyone (the kids pack from
--                it each morning), locked for kids, still adult-editable,
--                weekday occupied
--   archived   — settled history (archived_at is not null), entered only by
--                an adult's explicit "Clear week"; off every view
-- Pre-existing processed rows were history under the old model, so they are
-- backfilled as archived — without that the new unique index could collide
-- with a live row on the same (member, weekday).

-- 1. archived_at + backfill --------------------------------------------------

alter table public.lunches
  add column if not exists archived_at timestamptz;

update public.lunches
   set archived_at = updated_at
 where status = 'processed'
   and archived_at is null;

-- 2. one LIVE lunch per member per weekday -----------------------------------

-- The old predicate freed a weekday the moment it was processed; now a
-- locked day keeps its weekday occupied until the week is cleared.
drop index if exists public.lunches_member_weekday_active_key;
create unique index if not exists lunches_member_weekday_unarchived_key
  on public.lunches (member_id, weekday)
  where archived_at is null;

-- 3. lunches UPDATE: kids never touch processed rows; adults keep access ------

-- USING: kids stop at processed (locked); adults pass (pick fixes, unlock
-- if ever needed, and Clear week's archive all run under this).
-- WITH CHECK: kids stay inside draft/ready AND can never set archived_at;
-- adults are unrestricted.
drop policy if exists "Members update their own unprocessed lunches" on public.lunches;
create policy "Members update their own unprocessed lunches"
  on public.lunches for update
  using (
    household_id = public.user_household_id()
    and (status <> 'processed' or public.user_is_adult())
    and archived_at is null
    and (member_id = public.user_member_id() or public.user_is_adult())
  )
  with check (
    household_id = public.user_household_id()
    and (
      (status in ('draft', 'ready') and archived_at is null)
      or public.user_is_adult()
    )
  );

-- 4. lunch_items: adults may fix picks on a locked (processed) week -----------

-- The editable-lunch subquery in all three write policies becomes:
-- (draft and (owner or adult)) or (processed, unarchived, and adult).
drop policy if exists "Members pick items for editable lunches" on public.lunch_items;
create policy "Members pick items for editable lunches"
  on public.lunch_items for insert
  with check (
    lunch_id in (
      select id from public.lunches
      where household_id = public.user_household_id()
        and archived_at is null
        and (
          (status = 'draft'
            and (member_id = public.user_member_id() or public.user_is_adult()))
          or (status = 'processed' and public.user_is_adult())
        )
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
        and archived_at is null
        and (
          (status = 'draft'
            and (member_id = public.user_member_id() or public.user_is_adult()))
          or (status = 'processed' and public.user_is_adult())
        )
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

drop policy if exists "Members unpick items on editable lunches" on public.lunch_items;
create policy "Members unpick items on editable lunches"
  on public.lunch_items for delete
  using (
    lunch_id in (
      select id from public.lunches
      where household_id = public.user_household_id()
        and archived_at is null
        and (
          (status = 'draft'
            and (member_id = public.user_member_id() or public.user_is_adult()))
          or (status = 'processed' and public.user_is_adult())
        )
    )
  );

-- 5. clear_processed_lunches -------------------------------------------------

-- The adult "Clear week": archives the household's locked lunches (and only
-- those — drafts and ready plans are never touched). SECURITY INVOKER like
-- process_ready_plans: the UPDATE runs under the caller's own RLS, so the
-- adult boundary is a database fact; the explicit guard just gives a clean
-- error instead of a silent 0-row no-op.
create or replace function public.clear_processed_lunches()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cleared integer;
begin
  if not public.user_is_adult() then
    raise exception 'adults only';
  end if;

  update public.lunches
     set archived_at = now()
   where household_id = public.user_household_id()
     and status = 'processed'
     and archived_at is null;
  get diagnostics v_cleared = row_count;

  return v_cleared;
end;
$$;
