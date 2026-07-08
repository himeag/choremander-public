# Choremander

Your household's chief of staff — kid-driven lunch planning, meal planning, a
live shared grocery list, and family management in one place.

> 📖 **The story behind this repo:** [My Best Design Partners Are Seven and Seven](https://meags.work/musings/best-design-partners) —
> building this app alongside my seven-year-old twins, and how the repo is
> structured so an AI build agent (Claude Fable 5) can plan and ship features
> against it. If you're here for the docs/spec workflow, start with the post,
> then [docs/surfaces/](docs/surfaces/README.md) and
> [in-progress-epics/](in-progress-epics/README.md).

| The kid's day builder — one decision per screen | The week at a glance — hand it off when ready |
| --- | --- |
| ![The lunch builder's protein step: a carousel of food cards with a "Grace picked this too!" nudge when a sibling chose the same thing, and an "Ask a grown-up for a new protein" escape hatch.](.github/images/lunch-builder-day.png) | ![A kid's lunch week in dark mode: a card per day showing the five picks and whether the day is on the grocery list, with an "I'm ready!" button to hand the plan to a grown-up.](.github/images/lunch-week-summary.png) |

## Stack

- [Next.js 16](https://nextjs.org) (App Router) + React 19
- TypeScript
- [Supabase](https://supabase.com) — auth + Postgres (RLS-first; writes go through RPCs)
- Tailwind CSS 4 (CSS-variable theming, `data-theme` light/dark)
- Vitest + Testing Library (unit) / Playwright (e2e)

## Prerequisites

- **Node 20+** and npm
- **A container runtime** — [OrbStack](https://orbstack.dev) (recommended on macOS) or Docker Desktop
- **[Supabase CLI](https://supabase.com/docs/guides/local-development)** — `brew install supabase/tap/supabase`

## Getting started

The app needs a running Supabase backend. Local dev uses the Dockerized local
stack — you don't need a hosted Supabase project.

```bash
npm install

# 1. Boot the local Supabase stack (first run pulls images — a few minutes)
supabase start

# 2. Create your env file, then fill in the two keys that
#    `supabase start` printed (re-print anytime with `supabase status`)
cp .env.example .env.local

# 3. Build the database from migrations + seed data
supabase db reset

# 4. Run the app
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with a seeded
account (all passwords are `test-password-123`):

| Account | Use it to see |
| --- | --- |
| `test@choremander.local` | The adult experience — household dashboard, grocery review, family management |
| `kid@choremander.local` | The kid experience — week summary and the lunch builder |
| `newuser@choremander.local` | The onboarding flow (no household yet) |

Handy local URLs: Supabase Studio at http://127.0.0.1:54323, Mailpit (catches
all outbound email) at http://127.0.0.1:54324.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Dev server (port 3000) |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` | Unit tests (Vitest, watch) |
| `npm run test:unit` | Unit tests, single run |
| `npm run test:e2e` | E2E tests (Playwright — builds its own prod bundle on port 3100, so it runs alongside `npm run dev`; needs the Supabase stack up) |
| `npm run test:e2e:ui` | E2E tests in the Playwright UI |

## Finding your way around

```
src/
  app/              App Router routes (lunches, meals, grocery, family, …)
  components/       Shared UI (adult shell, avatars, theme toggle)
  lib/              Server actions, Supabase clients, domain logic
  proxy.ts          Next 16 proxy (auth session refresh)
supabase/
  migrations/       Schema — the single source of truth for the database
  seed.sql          Local/test users and demo household
tests/
  unit/  e2e/       Vitest and Playwright suites
docs/               How the app works *today* (see below)
in-progress-epics/  Specs for work that hasn't shipped yet
```

The documentation follows one hard rule: **`docs/` describes only what
exists**; anything planned-but-unbuilt lives in `in-progress-epics/` until the
PR that builds it. Each screen has a spec in
[docs/surfaces/](docs/surfaces/README.md) — route, auth, user flows, and test
IDs. Start with [docs/development.md](docs/development.md) for the full local
setup and [docs/database.md](docs/database.md) before touching the schema.

`CLAUDE.md` and `.claude/rules/` wire the same docs into Claude Code, so AI
agents working in the repo follow the same rules humans do.

## Deploying your own

The app deploys anywhere Next.js runs (it was built on Vercel) with a hosted
Supabase project as the backend:

1. Create a Supabase project and push the schema: `supabase link --project-ref <your-ref>` then `supabase db push`.
2. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in your host's env settings (values from your project's dashboard).
3. Placeholders in this repo (`YOUR_PROJECT_REF` in `.mcp.json` and the docs) mark the spots that point at a specific hosted project — swap in your own ref.

Don't run the seed against a real project — it creates test users with a known
password.

## License

[MIT](LICENSE)
