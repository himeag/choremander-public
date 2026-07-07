-- Invitation redemption (household-accounts epic, slice H2).
--
-- Two SECURITY DEFINER functions complete the invite lifecycle:
--   get_invitation_public(token) — safe public lookup so /join/[token] can
--     show "you've been invited to X" without exposing the invitations table.
--     Returns a row only for a pending, unexpired token; anything else
--     (unknown / expired / revoked / accepted) returns nothing — the surface
--     renders one dead-end for all of them.
--   redeem_invitation(token, display_name) — atomic join: locks the invite
--     row, validates status + expiry + caller-has-no-household, inserts the
--     membership with the *invited* role, marks the invite accepted. The row
--     lock serializes concurrent redeems (double-submit: the second caller
--     sees status='accepted' and fails); unique(user_id) backstops the
--     one-household rule.

create or replace function public.get_invitation_public(p_token text)
returns table (household_name text, invited_role text, invited_by text)
language sql
security definer
stable
set search_path = ''
as $$
  select h.name, i.role, m.display_name
  from public.household_invitations i
  join public.households h on h.id = i.household_id
  join public.household_members m on m.id = i.created_by
  where i.token = p_token
    and i.status = 'pending'
    and i.expires_at > now();
$$;

create or replace function public.redeem_invitation(p_token text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invite public.household_invitations%rowtype;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if coalesce(trim(p_display_name), '') = '' then
    raise exception 'invalid_input';
  end if;

  select * into v_invite
  from public.household_invitations
  where token = p_token
  for update;

  if not found
    or v_invite.status <> 'pending'
    or v_invite.expires_at <= now()
  then
    raise exception 'invalid_invitation';
  end if;

  if exists (select 1 from public.household_members where user_id = auth.uid()) then
    raise exception 'already_in_household';
  end if;

  insert into public.household_members (household_id, user_id, display_name, role)
  values (v_invite.household_id, auth.uid(), trim(p_display_name), v_invite.role);

  update public.household_invitations
  set status = 'accepted', accepted_by = auth.uid()
  where id = v_invite.id;

  return v_invite.household_id;
end;
$$;
