# CLAUDE.md — Repo Instructions

## Project Overview
Choremander v2 — a household "chief of staff" app (tasks, schedules, notes). A
fresh rebuild. Stack: Next.js 16 (App Router) · React 19 · Tailwind 4 ·
TypeScript · npm. Supabase (auth + Postgres). Vitest + Testing Library (unit) and
Playwright (e2e).

## Key Directories
- `src/app/` — App Router routes (`page.tsx`, `login/`, `auth/`, `settings/`, `layout.tsx`, `globals.css`)
- `src/components/` — Shared UI
- `src/lib/` — Non-UI logic (`lib/supabase/` clients, `lib/theme/` theme context)
- `src/proxy.ts` — Next 16 proxy (auth session refresh)
- `supabase/` — Local stack config, migrations, seed
- `tests/` — `unit/` (Vitest) and `e2e/` (Playwright)
- `docs/` — current state of the repo/branch ONLY (see docs rule below)
- `in-progress-epics/` — one dated folder per epic: cross-slice decisions + spec drafts for unbuilt work ([in-progress-epics/README.md](in-progress-epics/README.md))

## Commands
- `npm run dev` — dev server (port 3000)
- `npm run build` — production build
- `npm run lint` — ESLint
- `npm test` — unit tests (Vitest)
- `npm run test:e2e` — e2e tests (Playwright, port 3100)
- `supabase start` / `supabase status` / `supabase db reset` — local Supabase stack (needs Docker/OrbStack)

## Detailed docs — read the relevant one before working in that area
This file stays lean; depth lives in `docs/`. Load the doc for the concern you're
touching.

| Concern | Doc | Read when… |
|---|---|---|
| Local dev environment | [docs/development.md](docs/development.md) | running the app, env vars, the Supabase local stack |
| Authentication | [docs/authentication.md](docs/authentication.md) | login, sessions, route protection |
| Database & migrations | [docs/database.md](docs/database.md) | schema changes, RLS, seed data |
| Testing | [docs/testing.md](docs/testing.md) | writing/running unit or e2e tests |
| Theming | [docs/theming.md](docs/theming.md) | colors, dark/light, CSS variables |
| Optimistic writes | [docs/optimistic-writes.md](docs/optimistic-writes.md) | client components calling server actions (instant UI, write ordering, reverts) |
| Realtime | [docs/realtime.md](docs/realtime.md) | live-updating views (Supabase Realtime subscriptions, RLS-scoped events) |
| Surfaces & user flows | [docs/surfaces/](docs/surfaces/README.md) | adding/changing a screen or its flows |

Rules in `.claude/rules/` are always in effect. The migrations rule
([.claude/rules/database-migrations.md](.claude/rules/database-migrations.md)) is
mandatory: schema changes go through migration files, never direct DB edits.
The docs rule
([.claude/rules/docs-current-state.md](.claude/rules/docs-current-state.md)) is
mandatory: `docs/` describes the current state only — never scope or future
work, which live in `in-progress-epics/`; a slice's spec moves into `docs/` as the
first commit of the PR that builds it.
