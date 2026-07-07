# Meal planner (dateless meal list + rate/veto/suggest)

- **Route:** `/meals` · `src/app/meals/page.tsx`
- **Auth:** Gated (household). Every member (kids included) can add, edit,
  ready, rate, veto, and suggest — the collaborative default; RLS scopes
  everything to the household.
- **Purpose:** Minimal but **real** meal planning as a **list, not a
  schedule**: a meal is a named idea the household intends to cook — it is
  **not tied to a day**. Add a meal, mark it ready, let grocery review
  settle it — plus **rate / veto / suggest**, persisted and shown as counts
  and badges. This is the **adult counterpart to the kid lunch builder**
  (adults don't build lunches); household-visible and collaboratively
  editable all the same. Thin by design (see the stub boundary), but nothing
  here is inert.
- **Design source:** the adult-household handoff §3 (Meals) — the meal-card
  list, the "Add a meal" panel with starter-library chips, and the dashed
  Recipe Keeper "coming soon" card, in the shell's paper/Newsreader
  language. Adults see it inside the shell's **Meals** view; `/meals` is the
  same surface for kids (plain chrome). Two handoff reconciliations: the
  prototype's ★ rating that cycles 1→3 is scaffold — the **binary thumbs-up
  decision stands**; the per-row remove maps to the drafts-only delete rule
  below.

## User flows

### Add / edit a meal (any member)
1. Entry: the adult shell's **Meals** tab (`adult-shell-nav-meals`),
   `home-meals-link` on Home, or `/meals` directly. A **list** of meal cards
   (`meals-list`, `meals-card-{id}`), unprocessed first.
2. `meals-add`: plain meal name (`meals-add-name`) → submit
   (`meals-add-submit`). That's the whole form — **no day picker**; a meal
   functions as a list entry, not a calendar slot. Starter-library chips
   (`meals-starter-{n}`) prefill the name input — a nudge, not a picker; the
   input stays editable.
3. Meals are household-level (not per-member); **any member** (kids
   included) can add or rename (`meals-edit-{id}`) — the collaborative
   default, no tighter rule. No dates anywhere.
4. A **draft** meal can be removed (`meals-delete-{id}`) by any member — for
   a mistaken or junk entry. `ready`/`processed` meals don't delete
   (un-ready first), mirroring the drafts-only delete shipped for lunches.

### Ready → processed
1. `meals-ready-toggle-{id}` marks a meal `ready` (reversible, like
   lunches).
2. Ready meals appear in [Grocery review](grocery-review.md) alongside ready
   lunches. A name-only meal proposes no components, so the adult adds its
   items there. Confirm marks the reviewed meals `processed` — settled
   history, off the active list.

### Rate / veto / suggest (real, display-only)
1. On a meal card, open to kids and adults alike:
   - `meal-rate-{id}` — a thumbs-up toggle (one per member per meal); the
     card shows the count.
   - `meal-veto-{id}` — an "I won't eat this" toggle (one per member per
     meal); the card shows a veto badge with the count.
   - Both are your own `meal_feedback` row — tapping again clears it.
2. `meals-suggest` — a free-standing "suggest a meal" (name only,
   `meals-suggest-name` / `meals-suggest-submit`); suggestions collect in a
   list (`meals-suggestions-list`, each `meals-suggestion-{id}`) that anyone
   can read and turn into a real meal via `meals-add`.
3. Counts/badges show on the card (`meal-feedback-counts-{id}`). **They are
   display-only:** no aggregation logic, no influence on planning, ordering,
   or proposals (the epic's influence principle).

### Recipe Keeper — coming soon (importer not built)
1. A visible but inert affordance (`meals-recipe-keeper-soon`) explains that
   import is coming. The `recipes` table is ready to receive an export
   later; `meals.recipe_id` already links. Model only — no UI beyond the
   name field.

## Invariants (tested)

- A meal has a name and **no day of any kind** — no weekday tag, no date;
  the planner is an ordered list of unprocessed-then-processed meals.
- Any member (kid included) can add/edit a meal and toggle it ready; writes
  are household-scoped (RLS rejects other households and anon).
- A **draft** meal can be deleted by any member; a `ready` or `processed`
  meal cannot be deleted (UI hides it and RLS rejects the write) — un-ready
  first.
- Ready meals reach grocery review; processing marks them `processed`, which
  removes them from the active set (they no longer show in the next review
  or as ready).
- Rate/veto are **one per member per meal** (one row per
  `(meal_id, member_id, kind)`); tapping again clears the row; counts on the
  card reflect exactly the stored rows. A member can rate/veto only under
  their **own** member id (RLS own-row write; household read).
- A "suggest a meal" creates a free-standing `meal_feedback` suggestion row
  (`meal_id` null) shown in the suggestions list; it does **not** create a
  meal until someone adds one.
- Feedback is display-only: nothing about a rating/veto/suggestion changes
  what is planned, ordered, or proposed for grocery.

## Craft (review-only, never asserted)

- Intentionally plain next to the lunch builder — a real but calm shelf, not
  a competing playground. Rate/veto are one warm tap each; the "coming soon"
  recipe note is honest, not a dead button masquerading as a feature.

## Stub boundary (do not exceed)

No recipe import UI, no recipe editor, no suggestion/recommendation engine,
no feedback **aggregation** or influence on planning, no per-member meal
assignment, no quantities/units. Rate/veto/suggest are built and persisted
but stop at counts/badges/lists. Growth beyond this requires a new spec.

## Key elements

- `meals-list` / `meals-card-{id}`.
- `meals-add` / `meals-add-name` / `meals-add-submit` / `meals-starter-{n}`
  · `meals-edit-{id}` · `meals-delete-{id}` (draft meals only) ·
  `meals-error`.
- `meals-ready-toggle-{id}`.
- `meal-rate-{id}` / `meal-veto-{id}` / `meal-feedback-counts-{id}`.
- `meals-suggest` / `meals-suggest-name` / `meals-suggest-submit` /
  `meals-suggestions-list` / `meals-suggestion-{id}`.
- `meals-recipe-keeper-soon`.

## Related surfaces

- → [Grocery review](grocery-review.md) consumes ready meals.
- ← [Home](home.md) via `home-meals-link`; ← the adult shell's Meals tab.
- The [Lunches](lunches.md) Household view shows the date-free "this week's
  meals" chips row.
