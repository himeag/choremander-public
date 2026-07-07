# Grocery list

- **Route:** `/grocery` · `src/app/grocery/page.tsx` — **role-shaped chrome**:
  adults get the shell's **Groceries view** (`adult-groceries`) with the
  [review flow](grocery-review.md) as its left column and this live list on
  the right; kids get the plain list page, unchanged. Both render the same
  list state.
- **Auth:** Gated (household)
- **Purpose:** The household's single active grocery list. Multiple people add
  to and shop from it at once, so it must be live — stale views cause
  double-buys. This is the one surface where real-time is a requirement, not a
  nicety.

## User flows

### View the live list (any member)
1. Entry: Home nav, the adult shell's Groceries tab, or after
   [Grocery review](grocery-review.md) creates items (for adults the review
   sits beside the list — a confirm on the left is visible on the right
   without reload, same realtime channel).
2. Items show name, source tag (from lunches / meals / ad-hoc), who added —
   with the adder's avatar (`grocery-adder-avatar`) when they've picked a pair
   on their [profile](member-profile.md) — and a checkbox. Items added or
   checked by anyone else appear/update **without a page reload** (Supabase
   Realtime on `grocery_items`).

### Add an ad-hoc item (any member, kids included)
1. Type into `grocery-add-input`, submit (`grocery-add-submit`).
2. The item appears **optimistically** at once, then reconciles with the
   server row (temp id → real id); on failure it's removed with an inline
   error, not silently.

### Check off / uncheck while shopping (any member)
1. Tap an item's checkbox (`grocery-item-check-{id}`) — optimistic toggle,
   last-write-wins per item.
2. Checked items sink to a "got it" section; unchecking restores them.

### Clear checked items (adults)
1. `grocery-clear-checked` archives checked items off the active list (they
   are retained in the table, not deleted — reversible in data even though the
   UI offers no undo yet).

## Invariants (tested)

- One active list per household; all members see the same list.
- Any member — including a kid — can insert an ad-hoc item and toggle any
  item's checked state (RLS-verified, not just UI).
- An add made in one client appears in a second client **without reload**
  (e2e with two browser contexts).
- Optimistic add renders before the server responds; a rejected insert removes
  the optimistic row and surfaces an error.
- Items carry their source (`lunch | meal | adhoc`) and adder; per-item
  last-write-wins — no lost rows when two members add simultaneously
  (distinct rows, no merging).
- Clear-checked is adult-only and archives rather than deletes.

## Craft (review-only, never asserted)

- Feels instant and calm under concurrent use — new items slide in unobtrusively
  (reduced-motion safe); the "got it" section gives light satisfaction without
  ceremony. Collaborative, a little charming, mostly utilitarian: this is an
  adult-in-a-store surface. The kid-avatar attribution is the one playful
  touch — a small buddy by the name, never louder than the item.

## Key elements

- `grocery-list` / `grocery-item-{id}` — the live list and rows. The list
  carries two honest signals: `data-pending` (in-flight write count — `"0"`
  means everything the user did has persisted or errored) and `data-live`
  (`"true"` once the realtime channel is subscribed).
- `grocery-add-input` / `grocery-add-submit` — ad-hoc add.
- `grocery-item-check-{id}` — per-item checkbox.
- `grocery-clear-checked` — adult archive action (rendered only for adults,
  and only while checked items exist).
- `grocery-adder-avatar` — the adder's avatar in an item's attribution
  (present only when that member has a theme).
- `grocery-error` — inline failure message (optimistic reverts are never
  silent).

## Stub boundary

No quantities, no aisles/categories, no store integration, no pantry inventory
sync. The list is names + checkboxes + sources.

## Related surfaces

- ← [Grocery review](grocery-review.md) appends confirmed items here.
- ← [Home](home.md) navigation.
