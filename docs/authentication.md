# Authentication

Email/password auth via Supabase (`@supabase/ssr`). No OAuth.

## Clients
- `src/lib/supabase/client.ts` — browser client (Client Components).
- `src/lib/supabase/server.ts` — server client (Server Components, Route
  Handlers, Server Actions); cookie-based sessions. Call with `await`.

Both read `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the
latter holds the publishable key — the var name is historical).

## Session refresh
- `src/proxy.ts` — Next 16 "proxy" convention (formerly `middleware.ts`). Runs on
  every matched request and refreshes the auth cookie.
- `src/lib/supabase/middleware.ts` — the `updateSession` helper it calls.
- It **refreshes only** — it does NOT gate routes.

## Route protection
Gate in the page/route itself, not in the proxy. There are three tiers:

1. **Signed in?** — else redirect to `/login`.
2. **Has a household?** — else redirect to `/onboarding`.
3. **Is an adult?** (admin surfaces only) — else redirect to `/settings`.

Household-scoped pages use the shared helper `requireHousehold()`
(`src/lib/guards.ts`), which does the first two checks and returns
`{ user, household, membership }` (membership includes the `role`):

```ts
const { user, household, membership } = await requireHousehold();
```

Adult-only surfaces (e.g. `/settings/members`) use `requireAdult()`, which adds
tier 3. Page gating is UI convenience — **RLS enforces the same boundaries on
every read/write** regardless (see [database.md](database.md)).

## Roles & permissions

Every member is a real `auth.users` row + a `household_members` row with a
role (`adult | kid`); one household per user (`unique (user_id)`). The
permission matrix, enforced at the DB layer (RLS policies + `SECURITY
DEFINER` functions) and mirrored in the UI:

| Action | Who |
|---|---|
| Create an invitation | adults |
| View / revoke pending invitations | adults (own household) |
| Redeem an invitation (join) | a signed-in user **without** a household |
| Directly create a child account | adults |
| Edit a member (name, role) | adults (own household) |
| Reset a member's password | adults, **kid accounts only** (adult credentials are personal — they arrive via invite-and-join) |
| Change one's **own** role | nobody (no self-promotion; protects a lone adult) |
| View the member list | any household member (read is household-wide) |

Two ways into a household: **invite-and-join** (adults own their credentials;
single-use expiring link) and **direct-create** (an adult provisions a kid's
account; parent-controlled / plus-addressed emails are fine — no real email
required). The app never sends invite emails — the adult shares the join link
themselves.

For a page that only needs auth (no household), do the first tier inline:

```ts
const supabase = await createClient();
const { data: { user } } = await supabase.auth.getUser();
if (!user) redirect("/login");
```

`/onboarding` uses only tier 1 (plus: if the user *already* has a household it
redirects to `/`). See [surfaces/onboarding.md](surfaces/onboarding.md).

## Routes
- `/login` — sign-in / sign-up (`src/app/login/page.tsx`), honors `?redirect=`.
- `POST /auth/signout` — signs out, redirects to `/login`. Uses Supabase's
  default **global** scope (revokes all of that user's sessions).

## Email confirmation — intentionally OFF
By decision, email confirmation is disabled so signup returns a session
immediately (no "check your email" step, no SMTP dependency).

- Local: `enable_confirmations = false` in `supabase/config.toml`.
- Remote: **must be turned off in the dashboard** (Authentication → Providers →
  Email → Confirm email) — the hosted project defaults to ON. Keep this in sync
  with local so prod doesn't diverge.
- Consequence: there is **no `auth/callback` route**, and none is needed while
  confirmation is off. If confirmation is ever enabled, add that route
  (`exchangeCodeForSession`) plus a confirmation-pending state on `/login`.
