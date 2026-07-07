# Development Environment

## Running the app
`npm run dev` starts Next.js on port 3000. The app needs a running Supabase
backend — for local dev that's the local stack (below), not a hosted project.

## Local Supabase stack
Dev and test run against a Dockerized local Supabase stack.

- Requires a container runtime — **OrbStack** (recommended on macOS) or Docker.
- `supabase start` — boot the stack (Postgres, Auth/GoTrue, Studio, Mailpit, …).
  First run pulls images (a few minutes).
- `supabase status` — print URLs + local keys.
- `supabase db reset` — rebuild the DB from migrations + `supabase/seed.sql`.
- Studio: http://127.0.0.1:54323 · Mailpit (catches outbound email): http://127.0.0.1:54324

## Environment variables
- `.env.local` points at the local stack. Its values are the CLI's deterministic
  local demo keys (not secrets) — re-print them with `supabase status`.
- `.env.example` documents the three Supabase vars.
- **Do NOT run `vercel env pull`.** It overwrites `.env.local` with remote values
  and breaks local dev. Remote (preview/prod) env lives in Vercel and is managed
  there, not pulled down.

## Local vs remote
| Environment | Database | Supabase keys source |
|---|---|---|
| Local dev + test | local stack (`supabase start`) | `supabase status` → `.env.local` |
| Preview / Prod | remote project `YOUR_PROJECT_REF` | Vercel env vars |

Migration files are the bridge between them — see [database.md](database.md).

## Test seed users (local only)
`supabase/seed.sql` seeds pre-confirmed users for dev + E2E (all password
`test-password-123`):
- `test@choremander.local` — primary; **owns a household** ("Test Household")
- `signout-test@choremander.local` — dedicated to the sign-out E2E; owns a
  household (see [testing.md](testing.md))
- `newuser@choremander.local` — **no household**; lands on `/onboarding`. For
  manual dev; the onboarding E2E uses fresh signups instead (see testing.md).

## Running E2E alongside the dev server
Next 16 holds a single lock on `.next`, so a second Next process can't share
it. The Playwright web server builds and serves a **production** bundle from
`NEXT_DIST_DIR=.next-e2e` (port 3100), so `npm run test:e2e` runs without
stopping `npm run dev` (see [testing.md](testing.md) for why it's a prod
build and the stale-server gotcha).

The same dist dir works for **manual verification against a prod build**
without touching the dev server or its lock:

```sh
NEXT_DIST_DIR=.next-e2e npm run build
NEXT_DIST_DIR=.next-e2e node_modules/.bin/next start --port 3200
```

Rebuild after code changes — `next start` serves whatever was last built,
silently stale otherwise. Pick a port nothing owns (3000 = dev, 3100 =
Playwright's own server) and kill it by **port** when done
(`kill $(lsof -ti :3200)`), never by process name.
