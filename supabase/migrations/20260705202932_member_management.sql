-- Member management (household-accounts epic, slice H4).
--
-- Membership rows still have no RLS write policies — edits go through these
-- SECURITY DEFINER functions, which enforce the permission table:
--   admin_update_member    — adults edit a member's display name / role in
--                            their own household; NOBODY changes their own
--                            role (no self-promotion; protects a lone adult).
--   admin_reset_member_password — adults reset a KID's password. Adult
--                            accounts are personal credentials (they arrive
--                            via invite-and-join) and are never resettable by
--                            another member.

create or replace function public.admin_update_member(
  p_member_id uuid,
  p_display_name text,
  p_role text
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
  if not public.user_is_adult() then
    raise exception 'not_an_adult';
  end if;
  if coalesce(trim(p_display_name), '') = '' then
    raise exception 'invalid_input';
  end if;
  if p_role not in ('adult', 'kid') then
    raise exception 'invalid_input';
  end if;

  select * into v_member
  from public.household_members
  where id = p_member_id
  for update;

  if not found or v_member.household_id <> public.user_household_id() then
    raise exception 'member_not_found';
  end if;

  if v_member.user_id = auth.uid() and v_member.role <> p_role then
    raise exception 'cannot_change_own_role';
  end if;

  update public.household_members
  set display_name = trim(p_display_name), role = p_role
  where id = p_member_id;
end;
$$;

create or replace function public.admin_reset_member_password(
  p_member_id uuid,
  p_new_password text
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
  if not public.user_is_adult() then
    raise exception 'not_an_adult';
  end if;
  if length(coalesce(p_new_password, '')) < 6 then
    raise exception 'password_too_short';
  end if;

  select * into v_member
  from public.household_members
  where id = p_member_id
  for update;

  if not found or v_member.household_id <> public.user_household_id() then
    raise exception 'member_not_found';
  end if;

  -- Kid accounts are parent-controlled; adult credentials are personal.
  if v_member.role <> 'kid' then
    raise exception 'adult_password_not_resettable';
  end if;

  update auth.users
  set encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  where id = v_member.user_id;
end;
$$;
