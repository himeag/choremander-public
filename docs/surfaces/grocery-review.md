# Grocery review (adult: process ready lunches & meals → grocery items)

- **Route:** the review lives as the **left column of the adult Groceries
  view** at `/grocery` (`adult-groceries` — see [grocery](grocery.md));
  `/grocery/review` survives as a redirect there for old links ·
  `src/app/grocery/review-panel.tsx`
- **Auth:** Gated (household) + **adult role** (kids get the plain list at
  `/grocery` with no review column; the processing writes are adult-only in
  RLS regardless).
- **Purpose:** The handoff that settles planning: an adult reviews the
  household's `ready` lunches **and ready meals**, curates what actually
  needs buying, appends it to the grocery list — and in doing so marks those
  plans `processed`.

## User flows

### Review & create groceries
1. Entry: `lunches-review-cta` on the [Household view](lunches.md), the
   shell's Groceries tab, or `home-review-link` on [Home](home.md) — the
   CTAs land on `/grocery`, are adult-only, and show only while **ready
   lunches or ready meals** exist (the Groceries view itself always shows;
   with nothing ready its review column says so).
2. The surface lists every `ready` lunch (member, weekday, components) —
   what's about to be settled (`review-ready-list`) — and, beside it, the
   **ready meals** group (`review-ready-meals`, one
   `review-ready-meal-{mealId}` per meal).
3. Below, a **proposed items** list (`review-proposed-list`): the distinct
   components across those lunches, de-duplicated with a "×3 lunches" count.
   Name-only meals propose **no** components — they have none.
4. **Pantry confirm:** items whose name matches a `pantry_items` staple start
   **unchecked** with an "in pantry" tag (`review-pantry-tag`) — we already own
   most staples, so nothing auto-adds silently. Everything else starts checked.
   The adult toggles freely and can add manual items (`review-manual-add`),
   which are appended as `adhoc`.
5. While ready meals are in the review, a dedicated **meal groceries** input
   (`review-meal-add`) collects what those meals need
   (`review-meal-item-{i}` rows, removable); these are appended with the
   **`meal`** source, so meal-driven buys stay distinguishable from `lunch`
   and `adhoc`.
6. Confirm (`review-confirm`) atomically: appends the checked items to the
   active grocery list (source `lunch`; meal adds `meal`; manual adds
   `adhoc`) **and** marks the reviewed lunches **and meals** `processed`.
   The left column flips to the green **"List created ✓"** panel
   (`review-created`) and the items appear in the list beside it. For
   lunches, `processed` means **locked, not gone**: the kids' weeks stay
   visible everywhere (they pack from them each morning), kids can't edit
   them, adults still can — until an adult clears the week from the
   [Household view](lunches.md) (`lunches-clear-week`). There is
   **no "undo & reopen"** — the ready toggle covers pre-processing
   mistakes, and adults can still fix individual picks on the locked week.
7. If the plan changed underneath the review (a reviewed lunch or meal was
   un-readied, or another adult already processed it), confirm refuses with
   an error and nothing is written — reload to review the current plan.
8. Cancel (`review-cancel`) leaves everything untouched — lunches and meals
   stay `ready` and reversible.

### Maintain the pantry list (adults, minimal)
1. From this surface, a staple can be added/removed from `pantry_items`
   (`review-pantry-manage`) — a flat name list, nothing more. Every household's
   pantry starts empty; staples exist only if an adult added them here.

## Invariants (tested)

- Kids cannot reach the flow's writes: processing (lunches **and meals**) and
  pantry writes are rejected by RLS for non-adults.
- Review is offered iff there is at least one ready lunch **or** ready meal;
  the summary line counts both.
- Proposed items = distinct components across exactly the shown `ready` set;
  pantry-matched items (case-insensitive name match) default unchecked, others
  checked; nothing is ever added to the grocery list without the adult's
  confirm.
- Confirm marks **only** the reviewed lunches and meals `processed` (a plan
  marked ready after the page loaded is not silently swept up) and appends
  exactly the curated items, tagged with their source. If any reviewed lunch
  **or meal** is no longer `ready`, the whole confirm fails atomically — no
  items, no status changes.
- Grocery items added through the meal-groceries input carry the `meal`
  source (distinct from `lunch` and `adhoc`).
- `processed` lunches and meals leave the **review** set: they no longer
  appear in the next review or on ready toggles. Processed **lunches** stay
  on the active views as locked days until an adult's Clear week archives
  them; processed meals keep their settled row on the planner (unchanged).
- Cancel is a true no-op.

## Craft (review-only, never asserted)

- An efficient adult checklist — quick scan, quick toggle, one confident
  confirm. The moment of settling ("5 lunches → 12 items") gets a clear,
  quiet summary, no confetti.

## Key elements

- `review-ready-list` / `review-ready-lunch-{lunchId}` — the ready lunches
  being settled.
- `review-ready-meals` / `review-ready-meal-{mealId}` — the ready meals
  being settled.
- `review-meal-add` / `review-meal-add-submit` — meal-groceries entry
  (rendered only while ready meals are in the review); added rows are
  `review-meal-item-{i}` with `review-meal-remove-{i}`.
- `review-proposed-list` / `review-item-{n}` — proposed items;
  `review-item-check-{n}` toggles one.
- `review-pantry-tag` — "in pantry" marker on a proposed item.
- `review-manual-add` / `review-manual-add-submit` — manual item entry;
  added rows are `review-manual-item-{i}` with `review-manual-remove-{i}`.
- `review-summary` — the "N plans → M items" settling line (lunches +
  meals).
- `review-pantry-manage` — the pantry section: `review-pantry-input` /
  `review-pantry-add` / `review-pantry-remove-{id}` /
  `review-pantry-error`.
- `review-confirm` / `review-cancel` (a link back to the Household view;
  leaving is the no-op).
- `review-created` — the green post-confirm panel.
- `review-error` — confirm failures, inline (never silent).
- `review-empty` — shown when nothing is ready to review.

## Stub boundary

Pantry is a flat name list used only to pre-uncheck proposals. No quantities,
no consumption tracking, no unit math.

## Related surfaces

- ← [Lunches](lunches.md) Household-view CTA; ← [Home](home.md) adult link.
- ← [Meals](meals.md) supplies the ready meals.
- → [Grocery](grocery.md) on confirm.
