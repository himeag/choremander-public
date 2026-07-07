# Database & Migrations

Postgres via Supabase. Two databases share one set of migration files:
- **Local** (dev + test) — the local stack.
- **Remote** (preview / prod) — project `YOUR_PROJECT_REF`.

## The rule (mandatory)
All schema changes go through migration files: apply locally via the CLI, then
deploy the same files to remote. Never edit the database directly. Full rule:
[.claude/rules/database-migrations.md](../.claude/rules/database-migrations.md).

## Layout
- `supabase/migrations/` — timestamped `.sql` migrations (source of truth).
- `supabase/config.toml` — local stack config (ports, auth settings).
- `supabase/seed.sql` — local seed data (test users). Runs on `supabase db reset`.

## Schema

### Households (`20260705174818_households.sql` + `20260705200026_roles_and_invitations.sql`)
- **`households`** — `id`, `name`, `created_at`.
- **`household_members`** — `household_id` → households, `user_id` → `auth.users`,
  `display_name`, `avatar_url`, `role` (`adult | kid`, no default — every write
  path sets it explicitly). `unique (user_id)` enforces **one household per
  user**.
- **`household_invitations`** — `household_id`, `role`, `token` (32 random
  bytes hex via `gen_random_bytes`, unique, unguessable), `status`
  (`pending | accepted | revoked | expired`), `created_by` → household_members,
  `accepted_by` → `auth.users` (nullable), `expires_at` (default +7 days),
  timestamps (`updated_at` via trigger).

**SECURITY DEFINER helpers & functions** (all `set search_path = ''`):
- `user_household_id()` / `user_is_adult()` — read `household_members` as owner
  so policies can consult membership without RLS recursion.
- `create_household(p_name, p_display_name)` — atomic: creates the household +
  the caller's membership as the first **adult** in one transaction. Rejects
  unauthenticated callers and users who already have a household
  (`already_in_household`); `unique (user_id)` backstops the race.

**RLS:**
- `households` SELECT — members only (`id = user_household_id()`). No INSERT
  policy: creation goes through `create_household()`.
- `household_members` SELECT — household-wide (`household_id =
  user_household_id()`): any member reads their own household's member list,
  nothing of any other household. **No INSERT/UPDATE/DELETE policies** —
  membership rows are only written by `SECURITY DEFINER` functions or the
  service-role admin path (so nobody can self-join, forge a member, or change
  their own role).
- `household_invitations` SELECT/INSERT/UPDATE — adults of the owning household
  only. INSERT additionally pins `created_by` to the caller's member row and
  forces `status = 'pending'`, `accepted_by is null` (no pre-accepted forgeries).

**RLS recursion warning:** never let a `household_members` policy query
`household_members` directly — that's infinite recursion. Route any membership
lookup through the `SECURITY DEFINER` helpers above.

### Lunch components (`20260705212725_lunch_components.sql`)
- **`lunch_components`** — the approved lists the kid lunch-builder picks from:
  `household_id` → households, `category`
  (`protein | carb | veggie | fruit | dessert`), `name`, `allergens text[]`,
  `active`, timestamps. Unique per `(household_id, category, lower(name))`.
- **`seed_default_lunch_components(household_id)`** — copies the canonical
  shipped defaults (50 components, allergen-tagged; the VALUES list in the
  migration is the source of truth) into one household; idempotent.
  `create_household()` calls it, the migration backfilled existing households,
  and `seed.sql` runs it for the seeded local households.
- **RLS:** SELECT household-wide; INSERT/UPDATE adults of the owning household
  (via the helpers above); **no DELETE policy** — components are deactivated,
  never removed, so existing lunch picks keep rendering.

### Lunches (`20260705214906_lunches.sql`)
- **`lunches`** — `household_id`, `member_id` → household_members, `weekday`
  (`mon…sun` — relative planning, never dates), `status`
  (`draft | ready | processed`), `archived_at` (added by the week-lock
  migration below; NULL = the live week), timestamps. Partial unique index
  on `(member_id, weekday) WHERE archived_at IS NULL`: one *live* lunch per
  member per weekday — a processed (locked) lunch keeps its weekday occupied
  until an adult clears the week.
- **`lunch_items`** — per-slot picks: `lunch_id`, `category`, `component_id`
  → lunch_components, unique `(lunch_id, category)` (picking again replaces
  via upsert).
- **`user_member_id()`** — third `SECURITY DEFINER` helper (caller's own
  member row), sibling of the two above.
- **RLS:** SELECT household-wide (both tables). `lunches` INSERT: own member
  or adult, born `draft` only. UPDATE: owner/adult may flip draft↔ready;
  → `processed` is adult-only; processed rows are **locked for kids** but
  stay reachable to adults (the week-lock migration below replaced the
  original processed-rows-immutable policy). DELETE: drafts only (below).
  `lunch_items` writes require the parent lunch to be editable — a **draft**
  (owner or adult) or, since the week-lock migration, an unarchived
  **processed** lunch for **adults** — and the component to be an **active,
  same-category, same-household** approved component — forged
  cross-category/inactive/cross-household picks fail at the DB even though
  the UI never offers them.
- **Seed:** `seed.sql` stages a demo week for the local Test Household
  (kid mon–wed ready, thu in-progress, adult fri draft) with deterministic
  ids `f1…f5`.

### Clear draft lunches (`20260706000733_clear_draft_lunches.sql`)
- **RLS:** the one DELETE policy on `lunches` — **drafts only**, own member or
  adult (items go with it via the `lunch_items.lunch_id` cascade). A `ready`
  lunch must be un-readied first (same rule as editing); `processed` rows stay
  undeletable by every client-side caller.

### Grocery list (`20260706020612_grocery_list.sql`)
- **`grocery_lists`** — one row per household (unique `household_id`): the
  single active list. Created lazily on first use; no client UPDATE/DELETE.
- **`grocery_items`** — `list_id` → grocery_lists (cascade), `name` (1–80
  chars trimmed), `source` (`lunch | meal | adhoc`), `checked`, `added_by` →
  household_members (SET NULL), `archived_at` (NULL = on the active list;
  "clear checked" stamps it — archive, never delete).
- **RLS:** SELECT household-wide (both tables). List INSERT: any member for
  their own household. Item INSERT: any member — kids included — onto their
  household's list, as themselves, born `adhoc`/unchecked/unarchived
  (the `20260706033017` policy adds the adult branch for `lunch`/`meal`
  sources — grocery review's append). Item
  UPDATE: any member on **active** items (check/uncheck, last-write-wins);
  setting `archived_at` is adult-only, and archived rows fail USING, so
  archiving is one-way for clients. No DELETE policies.
- **Realtime:** `grocery_items` is in the `supabase_realtime` publication —
  the live-list surface subscribes to postgres_changes filtered by `list_id`
  (RLS-scoped).
- **Seed:** `seed.sql` gives the local Test Household a deterministic list
  (`e1`) with a couple of active items so `/grocery` is explorable after
  `supabase db reset`.

### Grocery review (`20260706033017_grocery_review.sql`)
- **`pantry_items`** — flat per-household staples list: `household_id`
  (cascade), `name` (1–80 chars trimmed, unique per household
  case-insensitively). No quantities, no tracking (stub boundary); starts
  empty — there are no shipped defaults.
- **RLS:** SELECT household-wide; INSERT/DELETE adult-only. No UPDATE policy
  (rename = remove + add).
- **`process_ready_lunches(p_lunch_ids, p_lunch_item_names, p_adhoc_item_names)`**
  — the review confirm: marks the given lunches `processed` and appends the
  curated item names to the household's grocery list (creating it lazily),
  all in one transaction. `SECURITY INVOKER`: every write runs under the
  caller's RLS, so kid calls die on the processed-transition WITH CHECK and
  the item-INSERT policy. If any passed lunch is no longer `ready`, it raises
  `stale_review` and nothing is written.
- **Seed:** two pantry staples for the local Test Household (one matches a
  seeded ready-lunch component so `/grocery/review` demos the "in pantry"
  pre-uncheck).

### Member allergies (`20260706171026_member_allergies.sql`)
- **`member_allergies`** — per-member allergy records: `household_id`
  (cascade), `member_id` → household_members (cascade), `substance` (1–80
  chars trimmed), `notes` (≤280, nullable). Records-only — no builder warning
  or other enforcement; `lunch_components.allergens` tags are kept as data so
  a warning can be added later without a data migration.
- **RLS:** SELECT household-wide (safety info). INSERT/DELETE adult-only, and
  `member_id` must belong to the caller's household. No UPDATE policy
  (edit = remove + add).

### Member preferences (`20260706173745_member_preferences.sql`)
- **`member_preferences`** — per-member food likes/dislikes: `household_id`
  (cascade), `member_id` → household_members (cascade), `kind`
  (`like | dislike`), `food` (1–80 chars trimmed). Unique
  `(member_id, kind, lower(food))` — the same case-insensitive identity the
  builder's name match uses. Their only planning influence is lunch-builder
  ordering (liked float, disliked sink); nothing is ever disabled or hidden.
- **RLS:** SELECT household-wide. INSERT/DELETE by the member themself (kids
  included, via `user_member_id()`) or an adult, own household only; INSERT
  also requires `member_id` to belong to the caller's household. No UPDATE
  policy (change of heart = remove + add).

### Lunch-item component cascade (`20260706184031_lunch_items_component_cascade.sql`)
- Recreates `lunch_items.component_id` → `lunch_components` with
  **`ON DELETE CASCADE`**. The original FK had no delete action, which made
  household deletion order-dependent (the components' cascade could trip on
  items the lunches' cascade hadn't removed yet). Client-facing behavior is
  unchanged: `lunch_components` has no DELETE policy (curation deactivates,
  never deletes), so the cascade only fires on service-role/admin deletes —
  e.g. e2e fixture-household cleanup.

### Component suggestions (`20260706200000_component_suggestions.sql`)
- **`component_suggestions`** — a kid's "ask a grown-up" from the builder:
  `household_id` (cascade), `member_id` → household_members (who suggested —
  the caller, not necessarily the lunch's member), `category`, `name` (1–80
  trimmed), `status` (`pending | approved | rejected`), `component_id` →
  lunch_components (SET NULL; set on approve), `resolved_by`/`resolved_at`.
- **`lunch_items`** widened: `component_id` now nullable, new `suggestion_id`
  → component_suggestions (CASCADE), CHECK `num_nonnulls(component_id,
  suggestion_id) = 1` — a slot holds an approved component **or** a pending
  suggestion, never both/neither.
- **RLS:** suggestions SELECT household-wide; **no write policies** — all
  writes go through the `SECURITY DEFINER` RPCs below, which check every
  permission explicitly (DEFINER bypasses RLS). The existing `lunch_items`
  policies still require a valid `component_id`, so provisional slots can't
  be forged with direct writes.
- **`suggest_component(member, weekday, category, name)`** — that lunch's
  member or an adult: atomically records a `pending` suggestion **and** places
  it as the provisional pick (creating the draft lunch on a first-slot ask).
  Raises `not_your_lunch` / `lunch_not_editable`.
- **`approve_component_suggestion(id)`** / **`reject_component_suggestion(id)`**
  — adults of the owning household only. Approve mints an active component
  (or reuses the same-name one case-insensitively, reactivating if needed)
  and repoints the suggestion's provisional picks; reject empties them. Both
  touch **non-processed lunches only** (processed history stays frozen) and
  raise `already_resolved` on a double-resolve.

### Member themes (`20260706211500_member_themes.sql`)
- **`household_members.theme`** — the member's curated avatar + palette pair
  (nullable; NULL = default look). CHECK-constrained to the six pair ids
  (`cat-teal`, `sloth-blue`, `fox-orange`, `penguin-purple`, `frog-green`,
  `bunny-pink`) — the same set as `src/lib/member-themes.ts` and the CSS
  palettes; no arbitrary strings.
- **`set_member_theme(p_member_id, p_theme)`** — `SECURITY DEFINER`, the only
  write path (household_members still has no RLS write policies). That member
  **or** an adult, own household only; NULL clears; a non-curated value raises
  `invalid_theme`. Not adult-only on purpose — kids pick their own look.
- **Seed:** Kid Tester wears `fox-orange` so the demo board/builder/grocery
  show the layer after `supabase db reset`.

### Meals, recipes & meal feedback (`20260707013032_meals_and_feedback.sql`)
- **`meals`** — the dateless meal list (slice 11): `household_id`, `name`,
  `recipe_id` (nullable → `recipes`), `status`
  (`draft | ready | processed`), `created_by`. **No weekday and no date** —
  a list, not a schedule. Read: household. Insert: any member (drafts only,
  `created_by` = self). Update: any member while unprocessed;
  `→ processed` passes WITH CHECK only for adults (same shape as lunches).
  Delete: **drafts only**, any member — ready/processed never delete.
- **`recipes`** — model only, no UI: `title`, `source`
  (`recipe_keeper | manual | url | name_only`), `url`, `body`,
  `external_id`. Ready to receive a Recipe Keeper export later. Read:
  household; writes: adults.
- **`meal_feedback`** — `meal_id` (nullable), `member_id`, `kind`
  (`rating | veto | suggestion`), `value`. A CHECK makes the two shapes
  explicit: `rating`/`veto` rows have a `meal_id` and no `value` (their
  presence *is* the thumbs-up/veto); `suggestion` rows have no `meal_id` and
  `value` = the suggested name. One row per `(meal_id, member_id, kind)`
  (partial unique index). Read: household. Insert/delete: **own rows only**
  (`member_id` = self) — toggling clears your own row.
- **`process_ready_plans(p_lunch_ids, p_meal_ids, p_lunch_item_names,
  p_meal_item_names, p_adhoc_item_names)`** — supersedes
  `process_ready_lunches` (kept one release for deploy-order safety): the
  same SECURITY INVOKER atomic confirm, now settling ready **meals**
  alongside ready lunches and appending `meal`-sourced grocery items. The
  staleness guard covers both sets: any reviewed lunch or meal no longer
  `ready` aborts the whole confirm.

### Week lock (`20260707044620_lunch_week_lock.sql`)
- **What changed:** grocery processing now *locks* a lunch week instead of
  retiring it. `processed` = "sent to groceries — visible to everyone,
  locked for kids, still adult-editable, weekday occupied"; **archived**
  (`lunches.archived_at IS NOT NULL`) is the settled-history state, entered
  only by an adult's explicit *Clear week*.
- **`lunches.archived_at`** — new nullable timestamptz. Pre-existing
  processed rows were backfilled `archived_at = updated_at` (they were
  history under the old model, and the new index would otherwise collide).
- **Index:** `lunches_member_weekday_active_key`
  (`WHERE status <> 'processed'`) is replaced by
  `lunches_member_weekday_unarchived_key` (`WHERE archived_at IS NULL`).
- **`lunches` UPDATE policy:** USING now admits adults to processed rows
  (kids still can't reach them); WITH CHECK pins kids to
  `draft`/`ready` **with `archived_at IS NULL`** — kids can never lock,
  unlock, or archive. Adults are unrestricted.
- **`lunch_items` policies:** the editable-lunch subquery in all three write
  policies becomes *(draft and (owner or adult)) or (processed, unarchived,
  and adult)* — adults fix picks on a locked week without unlocking it.
- **`clear_processed_lunches()`** — SECURITY INVOKER RPC: raises unless
  `user_is_adult()`, then stamps `archived_at = now()` on the household's
  unarchived processed lunches and returns the count. Drafts/ready rows are
  never touched.

## Releasing migrations (merge → deploy)

Vercel auto-deploys production on merge to `main`, so a migration must reach the
remote DB **before** the code that needs it. The golden rule:

> **Migrate before you deploy.** Apply the migration to remote *before* merging
> the PR that depends on it.

**Prerequisites (once):**
1. `supabase link --project-ref YOUR_PROJECT_REF` (needs the DB password).

**Per PR that adds a migration:**
1. CI already proves the migration replays (the e2e job runs `supabase start` on
   a fresh DB every PR). A migration that can't replay fails CI before merge.
2. Apply to remote first: `supabase db push` (records it in remote history;
   idempotent).
3. Then merge → Vercel deploys the code, and its tables already exist.

Additive migrations (new tables/columns/policies) are safe to push before the
merge — the currently-deployed old code simply ignores them, so there's no broken
window.

### Breaking changes → expand-contract

A migration must be safe against **both** the old code (still running) and the
new code (about to deploy). Additive changes satisfy this for free; destructive
ones (drop/rename a column, add NOT NULL, tighten a constraint) do not. Split
those across releases so every intermediate state works:

1. **Expand** — add the new schema + code that writes old **and** new → push → merge.
2. **Backfill** existing rows.
3. **Migrate reads** — switch to the new shape, stop writing the old → merge.
4. **Contract** — drop the old schema → push → merge.

Never let a single deploy require a schema state the other side of the deploy
can't handle.

### Caveat: preview deploys share the prod DB

Vercel **Preview** env vars point at the same remote project as Production, so PR
previews hit (and could write to) the prod database and need the migration
already applied. Fine pre-launch; adopt **Supabase branching** (an ephemeral DB
per Git branch, wired to Vercel previews) before there's real prod data.

### Level-up (when releases get frequent)

- Automate `supabase db push` in a GitHub Actions job on `main` (secrets:
  `SUPABASE_ACCESS_TOKEN` + DB password), gating the deploy on it.
- Supabase branching for isolated preview databases.

## Gotcha: seeding `auth.users` via SQL
GoTrue scans several token columns into non-nullable Go strings, so SQL-inserted
`auth.users` rows must set them to `''` (empty string) or sign-in fails with
"Database error querying schema":

`confirmation_token`, `recovery_token`, `email_change`, `email_change_token_new`,
`email_change_token_current`, `phone_change`, `phone_change_token`,
`reauthentication_token`.

See `supabase/seed.sql` for a working example.
