-- Seed data for the local Supabase stack. Runs automatically after migrations
-- on `supabase db reset`. Keep this idempotent.
--
-- Local-only test users (used by dev + E2E). Emails are pre-confirmed so they
-- can sign in immediately. Do NOT rely on these users in remote environments.
--   test@choremander.local         — primary user; belongs to a household
--   signout-test@choremander.local — dedicated user for the sign-out test, so
--                                    its global signOut() can't revoke the
--                                    primary user's session in parallel runs;
--                                    belongs to a household
--   newuser@choremander.local      — NO household; used for the onboarding flow
--                                    (two-tier gate redirects it to /onboarding)
--   kid@choremander.local          — kid member of Test Household; used for
--                                    role-gate + RLS negative tests and as the
--                                    demo kid account
--   other-adult@choremander.local  — adult in a separate household; used for
--                                    cross-household isolation tests

insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  created_at,
  updated_at,
  raw_app_meta_data,
  raw_user_meta_data,
  -- GoTrue scans these into non-nullable Go strings; NULL causes
  -- "Database error querying schema" on sign-in, so seed them as ''.
  confirmation_token,
  recovery_token,
  email_change,
  email_change_token_new,
  email_change_token_current,
  phone_change,
  phone_change_token,
  reauthentication_token
)
values
  (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-0000000000a1',
    'authenticated',
    'authenticated',
    'test@choremander.local',
    crypt('test-password-123', gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    '', '', '', '', '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-0000000000a2',
    'authenticated',
    'authenticated',
    'signout-test@choremander.local',
    crypt('test-password-123', gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    '', '', '', '', '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-0000000000a3',
    'authenticated',
    'authenticated',
    'newuser@choremander.local',
    crypt('test-password-123', gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    '', '', '', '', '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-0000000000a4',
    'authenticated',
    'authenticated',
    'kid@choremander.local',
    crypt('test-password-123', gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    '', '', '', '', '', '', '', ''
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    '00000000-0000-0000-0000-0000000000a5',
    'authenticated',
    'authenticated',
    'other-adult@choremander.local',
    crypt('test-password-123', gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    '', '', '', '', '', '', '', ''
  )
on conflict (id) do nothing;

-- Matching email identities (required by GoTrue for email/password sign-in).
insert into auth.identities (
  id,
  user_id,
  provider_id,
  identity_data,
  provider,
  created_at,
  updated_at,
  last_sign_in_at
)
values
  (
    '00000000-0000-0000-0000-0000000000a1',
    '00000000-0000-0000-0000-0000000000a1',
    '00000000-0000-0000-0000-0000000000a1',
    '{"sub":"00000000-0000-0000-0000-0000000000a1","email":"test@choremander.local","email_verified":true}',
    'email',
    now(), now(), now()
  ),
  (
    '00000000-0000-0000-0000-0000000000a2',
    '00000000-0000-0000-0000-0000000000a2',
    '00000000-0000-0000-0000-0000000000a2',
    '{"sub":"00000000-0000-0000-0000-0000000000a2","email":"signout-test@choremander.local","email_verified":true}',
    'email',
    now(), now(), now()
  ),
  (
    '00000000-0000-0000-0000-0000000000a3',
    '00000000-0000-0000-0000-0000000000a3',
    '00000000-0000-0000-0000-0000000000a3',
    '{"sub":"00000000-0000-0000-0000-0000000000a3","email":"newuser@choremander.local","email_verified":true}',
    'email',
    now(), now(), now()
  ),
  (
    '00000000-0000-0000-0000-0000000000a4',
    '00000000-0000-0000-0000-0000000000a4',
    '00000000-0000-0000-0000-0000000000a4',
    '{"sub":"00000000-0000-0000-0000-0000000000a4","email":"kid@choremander.local","email_verified":true}',
    'email',
    now(), now(), now()
  ),
  (
    '00000000-0000-0000-0000-0000000000a5',
    '00000000-0000-0000-0000-0000000000a5',
    '00000000-0000-0000-0000-0000000000a5',
    '{"sub":"00000000-0000-0000-0000-0000000000a5","email":"other-adult@choremander.local","email_verified":true}',
    'email',
    now(), now(), now()
  )
on conflict (provider_id, provider) do nothing;

-- Households + memberships. test@ (adult) and kid@ (kid) share Test Household —
-- the clearly-labeled local demo household. signout-test@ owns its own
-- household so the sign-out test can't disturb the others. other-adult@ owns a
-- separate household for cross-household isolation tests. newuser@ has none,
-- so it lands on /onboarding.
insert into public.households (id, name)
values
  ('00000000-0000-0000-0000-0000000000b1', 'Test Household'),
  ('00000000-0000-0000-0000-0000000000b2', 'Signout Household'),
  ('00000000-0000-0000-0000-0000000000b3', 'Other Household')
on conflict (id) do nothing;

insert into public.household_members (id, household_id, user_id, display_name, role)
values
  (
    '00000000-0000-0000-0000-0000000000c1',
    '00000000-0000-0000-0000-0000000000b1',
    '00000000-0000-0000-0000-0000000000a1',
    'Test User',
    'adult'
  ),
  (
    '00000000-0000-0000-0000-0000000000c2',
    '00000000-0000-0000-0000-0000000000b2',
    '00000000-0000-0000-0000-0000000000a2',
    'Signout User',
    'adult'
  ),
  (
    '00000000-0000-0000-0000-0000000000c3',
    '00000000-0000-0000-0000-0000000000b1',
    '00000000-0000-0000-0000-0000000000a4',
    'Kid Tester',
    'kid'
  ),
  (
    '00000000-0000-0000-0000-0000000000c4',
    '00000000-0000-0000-0000-0000000000b3',
    '00000000-0000-0000-0000-0000000000a5',
    'Other Adult',
    'adult'
  )
on conflict (id) do nothing;

-- Kid Tester wears a themed pair (slice 8) so the avatar/palette layer is
-- visible on the demo board, builder, and grocery list right after a reset.
update public.household_members
set theme = 'fox-orange'
where id = '00000000-0000-0000-0000-0000000000c3';

-- Seeded households are created after migrations run, so give them the shipped
-- default lunch-component lists the same way create_household() would.
-- Idempotent via the (household, category, lower(name)) unique index.
select public.seed_default_lunch_components(id) from public.households;

-- Demo lunches for Test Household: a sample week that makes the board
-- immediately explorable. Kid Tester has mon-wed READY (complete) and thu as
-- an in-progress draft; Test User (adult) has a complete fri draft.
-- Deterministic ids (f1..f5) so tests and humans can find them.
insert into public.lunches (id, household_id, member_id, weekday, status)
values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c3', 'mon', 'ready'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c3', 'tue', 'ready'),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c3', 'wed', 'ready'),
  ('00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c3', 'thu', 'draft'),
  ('00000000-0000-0000-0000-0000000000f5', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', 'fri', 'draft')
on conflict (id) do nothing;

-- Their picks, resolved from the household's seeded default components.
-- (mon/tue/wed share rotisserie chicken — the shared-protein pattern the
-- nudge will later celebrate. thu is deliberately incomplete: 2 of 4.)
insert into public.lunch_items (lunch_id, category, component_id)
select v.lunch_id::uuid, v.category, lc.id
from (values
  ('00000000-0000-0000-0000-0000000000f1', 'protein', 'Cooked / rotisserie chicken'),
  ('00000000-0000-0000-0000-0000000000f1', 'carb',    'Whole-grain crackers'),
  ('00000000-0000-0000-0000-0000000000f1', 'veggie',  'Baby carrots'),
  ('00000000-0000-0000-0000-0000000000f1', 'fruit',   'Apple slices'),
  ('00000000-0000-0000-0000-0000000000f1', 'dessert', 'Cookie'),
  ('00000000-0000-0000-0000-0000000000f2', 'protein', 'Cooked / rotisserie chicken'),
  ('00000000-0000-0000-0000-0000000000f2', 'carb',    'Tortilla / wrap'),
  ('00000000-0000-0000-0000-0000000000f2', 'veggie',  'Cucumber slices'),
  ('00000000-0000-0000-0000-0000000000f2', 'fruit',   'Grapes'),
  ('00000000-0000-0000-0000-0000000000f3', 'protein', 'Cooked / rotisserie chicken'),
  ('00000000-0000-0000-0000-0000000000f3', 'carb',    'Rice cakes'),
  ('00000000-0000-0000-0000-0000000000f3', 'veggie',  'Sugar snap peas'),
  ('00000000-0000-0000-0000-0000000000f3', 'fruit',   'Blueberries'),
  ('00000000-0000-0000-0000-0000000000f3', 'dessert', 'Fruit snacks / fruit leather'),
  ('00000000-0000-0000-0000-0000000000f4', 'protein', 'Hummus'),
  ('00000000-0000-0000-0000-0000000000f4', 'carb',    'Pita bread'),
  ('00000000-0000-0000-0000-0000000000f5', 'protein', 'Turkey slices (deli)'),
  ('00000000-0000-0000-0000-0000000000f5', 'carb',    'Sandwich bread'),
  ('00000000-0000-0000-0000-0000000000f5', 'veggie',  'Bell pepper strips'),
  ('00000000-0000-0000-0000-0000000000f5', 'fruit',   'Banana')
) as v(lunch_id, category, name)
join public.lunch_components lc
  on lc.household_id = '00000000-0000-0000-0000-0000000000b1'
 and lc.category = v.category
 and lc.name = v.name
on conflict (lunch_id, category) do nothing;

-- Demo grocery list for Test Household (deterministic id e1) with a few
-- items, so /grocery is explorable immediately. One unchecked item from each
-- member plus one checked item (shows the "got it" section). Parallel e2e
-- specs never mutate these rows — they add (and assert on) uniquely-named
-- items, and clear-checked tests run in isolated fixture households.
-- Targetless ON CONFLICT also absorbs the unique(household_id) collision if
-- a list was already created lazily in a long-lived local stack.
insert into public.grocery_lists (id, household_id)
values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000b1')
on conflict do nothing;

insert into public.grocery_items (id, list_id, name, source, checked, added_by)
values
  (
    '00000000-0000-0000-0000-0000000000e2',
    '00000000-0000-0000-0000-0000000000e1',
    'Milk', 'adhoc', false,
    '00000000-0000-0000-0000-0000000000c1'
  ),
  (
    '00000000-0000-0000-0000-0000000000e3',
    '00000000-0000-0000-0000-0000000000e1',
    'Bananas', 'adhoc', false,
    '00000000-0000-0000-0000-0000000000c3'
  ),
  (
    '00000000-0000-0000-0000-0000000000e4',
    '00000000-0000-0000-0000-0000000000e1',
    'Peanut butter', 'adhoc', true,
    '00000000-0000-0000-0000-0000000000c1'
  )
on conflict (id) do nothing;

-- Demo pantry for Test Household: one staple that matches a component in the
-- seeded ready lunches ('Baby carrots' in f1) so /grocery/review demos the
-- "in pantry" pre-uncheck, plus one generic staple. Parallel e2e specs never
-- mutate these rows — pantry-manage tests run in isolated fixture households.
insert into public.pantry_items (id, household_id, name)
values
  ('00000000-0000-0000-0000-000000000091', '00000000-0000-0000-0000-0000000000b1', 'Baby carrots'),
  ('00000000-0000-0000-0000-000000000092', '00000000-0000-0000-0000-0000000000b1', 'Ketchup')
on conflict (id) do nothing;

-- Invitations for the demo household + deterministic tokens for tests.
-- Tokens are fixed (not secret) — local/test only.
--   d1 pending — the demo "share this link" invite (also H2 happy-path fixture)
--   d2 expired — expiry in the past
--   d3 revoked — revoked by the adult
insert into public.household_invitations
  (id, household_id, role, token, status, created_by, expires_at)
values
  (
    '00000000-0000-0000-0000-0000000000d1',
    '00000000-0000-0000-0000-0000000000b1',
    'adult',
    repeat('a1', 32),
    'pending',
    '00000000-0000-0000-0000-0000000000c1',
    now() + interval '7 days'
  ),
  (
    '00000000-0000-0000-0000-0000000000d2',
    '00000000-0000-0000-0000-0000000000b1',
    'adult',
    repeat('e2', 32),
    'expired',
    '00000000-0000-0000-0000-0000000000c1',
    now() - interval '1 day'
  ),
  (
    '00000000-0000-0000-0000-0000000000d3',
    '00000000-0000-0000-0000-0000000000b1',
    'adult',
    repeat('c3', 32),
    'revoked',
    '00000000-0000-0000-0000-0000000000c1',
    now() + interval '7 days'
  )
on conflict (id) do nothing;
