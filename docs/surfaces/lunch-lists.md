# Lunch lists (adult: curate approved components)

- **Route:** adult curation + the suggestion queue render inside the shell's
  **Family view** at `/family/lists` (the **Lunch lists** tab of the
  [Family sub-navigation](members.md)); `/settings/lunch-lists` redirects
  adults there and keeps serving the **kid read-only view** ·
  `src/app/family/lists/page.tsx` + `src/app/settings/lunch-lists/page.tsx`
- **Auth:** Gated (household). Any member may view; **edits are adult-only**
  (UI hides the controls for kids; RLS rejects the writes regardless).
- **Purpose:** The five per-category lists the kid lunch-builder picks from.
  Adults own them; the app ships sensible defaults so a new household starts
  populated, never empty.

## Defaults

Every household is seeded with the shipped defaults — the canonical list lives
in the migration
(`supabase/migrations/20260705212725_lunch_components.sql`), including
allergen tags (dairy, egg, wheat, soy, fish). `create_household()` copies them
into each new household; existing households were backfilled by the same
migration. Defaults are per-household copies: editing them never affects other
households.

## User flows

### Browse the lists (any member)
1. Entry: from [Settings](settings.md) via `settings-lunch-lists-link`.
2. Five category sections (protein, carb, veggie, fruit, dessert), each
   listing its components with allergen tags. Kids see the same lists,
   read-only.

### Add a component (adult)
1. `lists-add-{category}`: name + optional comma-separated allergen tags →
   submit (`lists-add-submit-{category}`); the component appears in that
   category and immediately becomes pickable in the builder (slice 3).
2. Duplicate name within a category → inline error (`lists-error`).

### Edit / deactivate a component (adult)
1. Each row (`lists-row-{id}`) has an **active** toggle
   (`lists-active-toggle-{id}`). Deactivating hides it from the builder but
   keeps history intact — existing lunches that picked it still display it.
   No hard delete (avoids orphaning picks; revisit later).

### Review suggestions (adult)

Kids ask for new components from the [Lunch builder](lunch-builder.md) —
"ask a grown-up" places a **provisional pick** in their lunch and queues the
ask here. Approve-as-is or reject; there is no editing before approval.

1. A `lists-suggestions` section (adult-only; hidden for kids, writes
   adult-only) lists **pending** suggestions: who suggested it, the category,
   and the name (`lists-suggestion-{id}`).
2. **Approve** (`lists-suggestion-approve-{id}`) — one RPC: create an active
   `lunch_component` in that category with that name **or reuse the existing
   component of the same name in that category** if one exists
   (case-insensitive; an inactive match is reactivated, never duplicated);
   stamp the suggestion `approved` with `component_id` +
   `resolved_by`/`resolved_at`; and repoint the suggestion's provisional picks
   on **non-processed** lunches to the resulting `component_id` (clearing
   `suggestion_id`). The new component is now pickable for everyone.
3. **Reject** (`lists-suggestion-reject-{id}`) — one RPC: stamp the suggestion
   `rejected` with `resolved_by`/`resolved_at` and empty the suggestion's
   provisional picks on **non-processed** lunches (clearing those slots). No
   component is created.
4. **Already-processed lunches are frozen.** If a provisional pick was already
   swept into grocery (its lunch is `processed`), resolve leaves that historical
   pick exactly as-is — approve never rewrites a processed lunch, reject never
   deletes from one. The kid still asked and the adult can still approve the
   component for future lunches; the settled record just keeps the suggested
   name it processed with.
5. Resolved suggestions leave the pending queue.

Grocery review is unchanged by suggestions: a still-pending suggestion
proposes no grocery item (it has no component), and processing a ready lunch
that still carries one is allowed — it settles the lunch and freezes that
slot's suggested name. The adult adds the item manually at review if they
want it.

## Invariants (tested)

- Writes are adult-only and household-scoped (RLS: insert/update rejected for
  kids, other households, and anon; no DELETE path exists).
- Every member can read their own household's components and nothing of any
  other household's (RLS).
- A household created via `create_household()` has the full default set (50
  components across the five categories), allergen-tagged.
- Adding a component makes it appear in its category section; deactivating
  flips its `active` state (and, from slice 3, removes it from the builder's
  options).
- Kids see no add form and no active toggles.
- The suggestions section and its approve/reject writes are **adult-only**
  (hidden for kids; the RPCs reject the resolve for non-adults and other
  households).
- **Approve** yields an `active` component in the right category (new, or the
  existing same-name one reused — never a duplicate), and every
  **non-processed** provisional pick tied to that suggestion becomes a normal
  pick of it (processed picks stay frozen).
- **Reject** creates no component and empties every **non-processed** slot that
  held the provisional pick; the kid's other picks are untouched, and the kid is
  told via `builder-suggestion-declined` (never `builder-error`).
- **Resolve never mutates a `processed` lunch:** a provisional pick on an
  already-processed lunch is left exactly as-is by both approve and reject
  (processed lunches stay immutable, per the shipped board); only non-processed
  provisional picks are repointed (approve) or emptied (reject).
- A resolved suggestion no longer appears in the pending queue; the same
  suggestion can't be approved twice (already-resolved is a no-op with
  `lists-suggestion-error`).

## Craft (review-only, never asserted)

- Utilitarian but friendly: category headers reuse the builder's icons so
  adults recognize what kids see. Fast inline editing, no modal maze.
- The suggestion queue is a fast approve/reject line item that fits the
  existing utilitarian layout — one confident tap each.

## Key elements

- `lists-section-{category}` — one category section (`protein | carb | veggie
  | fruit | dessert`).
- `lists-row-{id}` — one component row.
- `lists-add-{category}` — per-category add form; `lists-add-name-{category}`,
  `lists-add-allergens-{category}`, `lists-add-submit-{category}`.
- `lists-active-toggle-{id}` — activate/deactivate.
- `lists-allergen-tags-{id}` — a row's allergen tags.
- `lists-error` — inline error message.
- `lists-suggestions` — the pending-suggestions section (adult-only).
- `lists-suggestion-{id}` — one pending suggestion row;
  `lists-suggestion-approve-{id}` / `lists-suggestion-reject-{id}`.
- `lists-suggestion-error` — resolve failures (already resolved, race), inline.

## Related surfaces

- ← [Settings](settings.md) via `settings-lunch-lists-link`.
- Feeds the Lunch builder's options, and resolves the builder's
  "ask a grown-up" suggestions.
- An approved suggestion behaves exactly like any curated component
  (pickable, deactivatable) and composes with the builder's preference and
  shared-protein ordering.
