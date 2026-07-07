# Testing

## Unit (Vitest + Testing Library)
- `npm test` — run. Config: `vitest.config.ts`. Setup: `tests/setup.ts`.
- Files: `tests/unit/**/*.test.ts(x)`.
- Mock Supabase + `next/navigation` for component tests — see
  `tests/unit/login-page.test.tsx` for the pattern.

## E2E (Playwright)
- `npm run test:e2e` — runs on port 3100 against the **local Supabase stack**
  (start it first with `supabase start`).
- `tests/e2e/auth.setup.ts` — signs in the seeded primary user and saves storage
  state. The `chromium` project loads it, so specs start **authenticated**.
- Specs that need a signed-out state override per-file:
  `test.use({ storageState: { cookies: [], origins: [] } })`.
- The E2E web server is a **production build** (`next build && exec next
  start` in `NEXT_DIST_DIR=.next-e2e`, port 3100), NOT `next dev`: the dev
  server's on-demand compiles fire Fast Refresh remounts that silently reset
  client-component state mid-test, and its `<nextjs-portal>` overlay can
  steal coordinate-based clicks. `exec` matters — without it Playwright's
  shutdown kills only the shell and orphans `next-server`.
- **Stale-server warning:** locally, `reuseExistingServer` means anything
  already on port 3100 gets reused — including an orphaned server running OLD
  code, which makes every run silently test the wrong build. Next renames its
  process to `next-server (vX)`, so `pkill -f "next start"` does NOT kill it.
  Check/kill by port: `lsof -ti :3100 | xargs kill`.
- **Read the whole summary.** Failures print *above* the final "N passed"
  line, and serial-mode dependents show as "did not run" — `tail -1` (or
  skimming the last line) will happily report a failing suite as green. The
  full suite currently totals 120 tests; anything less passed means look up.

## Gotchas
- **Global sign-out** revokes *all* of a user's sessions. The sign-out E2E uses a
  dedicated seeded user (`signout-test@choremander.local`) so it can't invalidate
  the primary user's session in parallel runs.
- Seed users are pre-confirmed, so authenticated specs work even though the app
  itself doesn't run a signup→confirmation flow.
- **Onboarding specs create a fresh user per run** (`onboarding.spec.ts` signs up
  a unique email). This avoids mutating a seeded user's household state — a
  seeded no-household user would get a household on the first run and stop
  redirecting to `/onboarding` on the next. Fresh signup keeps them repeatable.
- **GoTrue rate limits are raised in `config.toml`** (`sign_in_sign_ups`,
  `token_refresh`) for the parallel suite. All workers share one IP, so the
  default `sign_in_sign_ups = 30` per 5 min throttled signups and 429'd onboarding
  in CI (passes locally, fails in CI). Local/CI only — the remote project keeps
  its own limits.
- **Parallel-safety conventions** (`fullyParallel` is on; every test runs
  concurrently with every other):
  - Don't mutate a *shared seeded fixture's* status/state — a sibling test may
    be reading it that instant. Stage your own rows via the service-role
    client (own weekday/member), and clean them up in the same test.
  - Assert client state on an always-mounted element (the builder's tray),
    not on elements whose presence depends on transient UI focus; assert
    *persistence* by reloading and checking what the server rendered.
  - After an interaction that writes, wait for the app's settle signal (the
    builder's tray and the grocery list expose `data-pending` — "0" means no
    in-flight writes) before reloading or asserting the database.
- **Two-client realtime tests** (`grocery.spec.ts`): contexts created with
  `browser.newContext()` do NOT inherit the project's `storageState` — pass
  `{ storageState: "playwright/.auth/user.json" }` explicitly. And wait for
  the subscriber's `data-live="true"` before triggering the cross-client
  event: events fired before the channel is subscribed are lost, not queued
  (see [docs/realtime.md](realtime.md)).
- **Fixture households can't catch seeded-id bugs.** Fixtures get real
  `gen_random_uuid()` v4 ids; the seeded demo rows use hand-written ids like
  `00000000-…-0000000000c3` whose version nibble is 0. Anything that validates
  ids more strictly than shape — e.g. zod's `.uuid()`, which enforces RFC
  version bits — passes every fixture-based spec and then fails against every
  seeded row in local dev ("Invalid UUID"). This shipped twice. Server actions
  must validate ids with the shape-only `uuidish` regex (see
  `src/lib/actions/lunches.ts`), and a new surface is worth one manual drive
  against the seeded household, not only fixtures.
- **Fixture cleanup must fail loud.** `destroyHouseholdFixture` throws on a
  failed delete — it used to swallow errors, and households whose fixture
  lunches had picks silently leaked into the shared local DB for months
  (the `lunch_items → lunch_components` FK didn't cascade until migration
  `20260706184031`). If you write other cleanup helpers, check the error.
- **Optimistic-failure paths** are stageable without breaking the server:
  `page.route()` the page URL and fulfill server-action POSTs with a 500 —
  the UI must revert the optimistic state and surface an error
  (`grocery.spec.ts` "a rejected add…", `lunches.spec.ts` "builder failure
  path"). Bonus: with POSTs intercepted nothing persists, so these tests can
  safely use shared seeded fixtures.

## CI (`.github/workflows/ci.yml`)
Runs on every pull request and on push to `main`. There is no lefthook/pre-push
gate — CI is the automated check.

- **quality** job — `npm run lint`, `npm run typecheck`, `npm run test:unit`.
- **e2e** job — installs the Playwright browser, sets up the Supabase CLI, runs
  `supabase start` (a fresh volume applies migrations + `seed.sql`), writes
  `.env.local` from `supabase status`, then `npm run test:e2e`. The Playwright
  report is uploaded as an artifact on failure.

`npm test` is Vitest **watch** mode — CI uses `npm run test:unit` (`vitest run`).
