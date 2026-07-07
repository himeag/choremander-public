# Rule: Database changes go through migration files

**ALWAYS write a migration file in the repo first, then apply it. NEVER change the
database schema directly.**

This applies to every schema or data-definition change: creating/altering/dropping
tables, columns, indexes, constraints, enums, functions, triggers, RLS policies,
grants, and seed/reference data that must exist in every environment.

## Environments

- **Local (dev + test)** — the Dockerized stack from `supabase start`. This is the
  default target while developing. Apply migrations here with the **Supabase CLI**.
- **Remote (preview / prod)** — the hosted project (`YOUR_PROJECT_REF`). The
  Supabase **MCP** is bound to this project. Schema reaches it by deploying the same
  migration files, never by hand-editing.

The migration files are the single source of truth shared by both.

## Workflow

1. **Write the file.** Create a new file in `supabase/migrations/` named
   `YYYYMMDDHHMMSS_short_description.sql` (UTC timestamp prefix so ordering is
   deterministic). One logical change per migration. Make it idempotent where
   reasonable (`create table if not exists`, `drop policy if exists` before
   `create policy`).
2. **Apply locally first** with the CLI:
   - `supabase migration up` to apply new migrations, or
   - `supabase db reset` to rebuild the local DB from scratch (re-runs every
     migration + `supabase/seed.sql`). Use this to confirm migrations replay cleanly
     on an empty database.
   Verify the change locally (dev + tests) before it goes anywhere else.
3. **Commit the file** alongside the code that depends on it.
4. **Deploy to remote** only when shipping: `supabase db push` (preferred — it
   pushes pending migration files and records them), or the MCP `apply_migration`
   tool passing the file's contents and a matching `name`. Both record the migration
   in the remote history. Either way, the SQL deployed MUST be the committed file —
   nothing ad-hoc.

## Releasing (order matters)

Vercel auto-deploys production on merge to `main`, so:

- **Migrate before you deploy.** Apply a migration to remote (`supabase db push`)
  **before** merging the PR that depends on it — never after.
- **Keep migrations backward-compatible** so they're safe against both the old
  code (still running) and the new code (about to deploy). Additive changes are
  safe; for destructive ones use **expand-contract** across multiple releases.

Full flow (per-PR steps, expand-contract, preview caveat, automation): see
[docs/database.md](../../docs/database.md) → "Releasing migrations".

## Never do this

- ❌ `execute_sql` (Supabase MCP) for schema/DDL changes — it runs ad-hoc SQL that
  is **not** tracked in migration history and leaves no artifact in the repo.
  `execute_sql` is for read-only queries and one-off inspection ONLY.
- ❌ Editing tables/policies/functions by hand in the Supabase dashboard SQL editor
  or table editor.
- ❌ Applying SQL that has no corresponding committed file.

If you find the live schema has drifted from the migration files (something was
changed directly), STOP and tell the user — don't paper over it. Capture the drift
as a new migration so the repo becomes the source of truth again.

## Why

The migration files in the repo are the source of truth for the database. Direct
changes are invisible to code review, can't be reproduced on a fresh/branch
project, and silently desync environments. A file-first flow keeps schema versioned,
reviewable, and replayable.
