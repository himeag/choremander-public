-- Per-kid avatar + palette (meal-planning epic, slice 8).
--
-- One column on household_members: a curated avatar+palette PAIR (the
-- coupling is fixed by design — no mix-and-match, no uploads, no custom
-- colors). NULL = the default Choremander look. The palette layers accent
-- colors on top of the app-wide data-theme; it never replaces it.
--
-- household_members has no RLS write policies (see member_management) — all
-- edits go through SECURITY DEFINER functions. set_member_theme follows that
-- pattern and enforces the permission row: that member or an adult. Unlike
-- admin_update_member it is NOT adult-only — picking your own look is every
-- member's right, kids included.

alter table public.household_members
  add column if not exists theme text
    check (theme in (
      'cat-teal', 'sloth-blue', 'fox-orange',
      'penguin-purple', 'frog-green', 'bunny-pink'
    ));

create or replace function public.set_member_theme(
  p_member_id uuid,
  p_theme text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member public.household_members%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  -- NULL clears back to the default look; anything else must be curated.
  -- The column CHECK backstops this, but raising here gives a named error.
  if p_theme is not null and p_theme not in (
    'cat-teal', 'sloth-blue', 'fox-orange',
    'penguin-purple', 'frog-green', 'bunny-pink'
  ) then
    raise exception 'invalid_theme';
  end if;

  select * into v_member
  from public.household_members
  where id = p_member_id
  for update;

  if not found or v_member.household_id <> public.user_household_id() then
    raise exception 'member_not_found';
  end if;

  if v_member.user_id <> auth.uid() and not public.user_is_adult() then
    raise exception 'not_allowed';
  end if;

  update public.household_members
  set theme = p_theme
  where id = p_member_id;
end;
$$;
