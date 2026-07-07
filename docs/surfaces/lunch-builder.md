# Lunch builder (kid-first, the core surface) — "market pager"

- **Routes:**
  - `/lunches/build/[memberId]` — the **week summary** ·
    `src/app/lunches/build/[memberId]/page.tsx`
  - `/lunches/build/[memberId]/[weekday]` (`weekday` ∈ mon…sun) — the **day
    builder** and its **day review** ·
    `src/app/lunches/build/[memberId]/[weekday]/page.tsx`
- **Auth:** Gated (household). Editable only by that member or an adult
  (enforced by RLS; others get a read-only view via the board, not these
  routes — a forged URL bounces to `/lunches`).
- **Purpose:** A 7-year-old plans a week of lunches: a week summary of their
  days, a playful "market pager" picker per day, and a small celebration when
  a day is done. This is the surface the whole app exists for — the craft bar
  is highest here.
- **Design source:** the 2026-07-06 "market pager" handoff. Emoji are
  placeholders for a commissioned illustration set — sizes and positions are
  the contract, glyphs are slots. (The handoff bundle rode in the
  meal-planning epic folder and retired with it when the epic shipped.)

## Categories

**Protein, Carb/starch, Veggie, Fruit** — required. **Dessert** — optional.
Options come exclusively from the household's `active` approved components
([Lunch lists](lunch-lists.md)); there is no free-text entry.

## The three views

### Week summary (`builder-week`)

1. Entry: **a kid's `/lunches` lands here** (their lunches home — see
   [lunches](lunches.md)); "← Week" from a day builder; the adult Household
   view's cells and per-kid week links deep-link in.
2. Header: the member's avatar + "{Name}'s lunch week". The view shows **only
   that member's** week.
3. A grid of day cards (`builder-day-card-{weekday}`): **Mon–Fri lead** (the
   design's five school days); **Sat/Sun follow as a quieter, compact
   secondary pair** (same anatomy, visually subdued). Each card shows the
   five category slots (filled = food art + category-color ring, pending =
   dashed ring, empty = faint), and a status line — "Tap to start" /
   "In progress · N/5" / "All set ✓" (`data-status`:
   `empty | progress | complete`; complete = the four required categories,
   dessert never counts against it). A **locked** day (its lunch is
   `processed` — sent to groceries) keeps its completeness status and adds
   `data-locked` + a "On the grocery list 🛒" status line: the picks stay
   visible all week so the kid can pack from them each morning.
4. Tapping a card opens that day's builder **at its first empty required
   category** (falling back to dessert, then protein, when the day is
   complete).
5. **Week progress** (`builder-week-progress`): a bar counting complete
   **Mon–Fri** days out of 5 (matching the design; weekend days never gate
   or count).
6. **"I'm ready!"** (`builder-week-ready`): the same action as the adult
   Household view's `lunches-ready-toggle-{memberId}` — promotes that
   member's **complete** draft lunches to `ready`; reversible until
   processed. Enabled once ≥1 day is complete; while ready it renders as the
   green confirmation pill (tapping reverts to planning). Promoting from
   either home is visible in both. This is the kid's only ready control.
   Locked (processed) days are outside its reach entirely — it never
   promotes, reverts, or counts them.
7. While the week holds any locked day, the summary carries a quiet
   explainer (`builder-week-locked`): "On the grocery list 🛒 — a grown-up
   can clear the week when it's done."

### Day builder

1. **Top bar:** "← Week" (back to the summary), the **day-tab row**
   (`builder-day-tab-{weekday}`, all seven days, each with a status dot —
   complete / in-progress / empty, exposed via `data-status`), "{Day}'s
   lunch" beneath, and the member's avatar. Tabs hop directly between days —
   a new lunch row is only created when the first pick lands (unchanged
   write model).
2. **Category chips row** = primary step navigation: five 44px circle chips
   (`builder-chip-{category}`) showing the picked component (or empty), ring
   = picked (category color) / current step / none. This row carries the
   **`builder-tray` contract**: the container has `builder-tray` +
   `data-pending` (in-flight write count; `"0"` = all picks persisted or
   reported failed), and each chip exposes
   `aria-label="{Category}: {pick|empty|pending …}"` — the stable way to
   assert picks.
3. **Picker:** "Choose your {category}" title; the **pinned pick card**
   (`builder-pick-card`) — the chosen component large, or the dashed
   "Nothing yet! PICK ONE →" empty state; a **pager** of up to 4 tiles per
   page (`builder-pager-prev` / `builder-pager-next` /
   `builder-pager-dot-{n}`). Every tile keeps `builder-option-{id}`; tap to
   pick, tap again to unpick — semantics identical to the previous tiles.
   Paging is **presentation only**: all tiles stay in the DOM (non-current
   pages hidden), every active component stays reachable, nothing is dropped
   by pagination.
4. Ordering (shared-protein tier → liked → neutral → disliked) determines
   the tile **sequence across pages** — page 1 is the front of the order.
5. **Next →** (`builder-next`) advances a step; it requires a pick on
   required categories (a pending suggestion counts). On Dessert it reads
   **"Finish 🎀"** — finishing without a dessert pick *is* the skip — and
   opens the day review. Required categories block **Next**, never the
   exits: "← Week", day tabs, and category chips always work.

### Day review (`builder-review`)

1. On Finish: "{Day}'s lunch is packed! 🎉" celebration, summary chips of
   the picks, then **"change something"** (back to the picker), **"Back to
   my week"**, and **"Next: {Day} →"** (`builder-review-next-day`) routing
   to the next incomplete day — or the "Every day is planned! 🌈" pill when
   none remains.

## User flows

### Build a lunch
1. Entry: a day card on the week summary, or (adults) a cell on the
   [Household view](lunches.md) — member and weekday are already decided.
2. Each pick saves immediately (per-slot `lunch_items` row) — there is no
   submit button to lose work behind. Writes run through a FIFO queue; the
   chips row's `data-pending` reflects the in-flight count.
3. Tapping the tile that's already picked takes it back out — the slot
   empties, no advance.
4. Exit: "← Week" to the summary, or Finish → review → onward.

### Edit a draft lunch
1. Entry: a day card / board cell for an existing `draft` lunch.
2. Same picker, pre-filled; changing a category replaces that slot's pick.
3. `ready` lunches don't open here (the day route sends them back to the
   week summary; un-ready first).

### A locked (processed) day
1. **Kids** opening a locked day get a read-only view (`builder-locked`):
   the day's picks as summary chips, the "On the grocery list 🛒"
   explainer, and "← Week" — no tray, no picker, no writes. RLS rejects a
   forged kid write regardless.
2. **Adults** opening a locked day get the normal builder — the week-lock
   RLS admits adult pick swaps on processed, unarchived lunches — so a
   parent can fix a pick after the groceries are settled without unlocking
   anything. The day stays locked for the kid throughout; only
   [Clear week](lunches.md) releases it.

### Shared-protein nudge (in the protein picker)
1. Proteins another household member already picked in an **unprocessed**
   lunch float to the front of the protein order, each wearing a warm badge
   (`builder-shared-badge`) that names the sibling — "Maya picked this too!".
2. This is **ordering + a badge only**: every approved protein stays exactly
   as pickable, nothing is disabled, and non-protein categories are
   untouched. The family-wide view lives on the
   [Lunches board](lunches.md) (`lunches-protein-strip`).

### Preference-aware ordering — liked float, disliked sink (all categories)

So each kid's favorites are the easy first pick and the foods they dislike
don't get in the way. **Ordering only — nothing is ever disabled, hidden, or
removed; every approved option stays exactly as pickable.**

1. The **building member's own** preferences
   ([member profile](member-profile.md) likes/dislikes) reorder each
   category. A component matching one of their **likes** floats toward the
   front and wears `builder-liked-badge` (a small heart); a component
   matching a **dislike** sinks to the back with a quiet de-emphasis and
   **no** label (soft, never scolding).
2. Matching is **exact, case-insensitive name equality** between a
   component's name and the member's preference `food` (the same match the
   pantry uses in grocery review). A preference that matches no active
   component has no builder effect.
3. **Precedence** (this is *my* box), front → back:
   - non-disliked **shared-by-another** protein — floats first, keeps
     `builder-shared-badge`;
   - non-disliked **liked** component — floats next, wears
     `builder-liked-badge`;
   - neutral component — default order;
   - **disliked** component — sinks last, **regardless** of whether a
     sibling picked it (my dislike outranks the shared nudge for my own
     lunch; a disliked-and-shared protein loses its shared badge and sinks).
   Within a tier, the prior (shared-nudge / default) order is preserved —
   ordering stays deterministic.
4. **Liked *and* shared:** sits in the **shared** tier (floats first) and
   wears **both** badges; neither suppresses the other.

### Suggest a component ("ask a grown-up")

Lets a kid propose something that isn't on the parent-approved list
**without** breaking the no-free-text-components invariant: the suggestion
becomes a **provisional pick** in their lunch (visibly pending) and is
queued for an adult on [Lunch lists](lunch-lists.md), who approves or
rejects it.

1. In the picker's nav row, `builder-suggest` ("Ask a grown-up for a new
   {category}") opens an inline input (`builder-suggest-name`) + submit
   (`builder-suggest-submit`). The input resets when switching
   category/day.
2. Submitting calls one RPC that **atomically**: (a) records a `pending`
   `component_suggestions` row for that category + name, and (b) places it
   as the provisional pick for that category on the member's lunch (creating
   the lunch if this is the first slot), writing a `lunch_items` row with
   `suggestion_id` set and `component_id` null. It goes through the **same
   FIFO write queue** as normal picks (so a suggest-then-replace can't
   resurrect it, same as the unselect invariant).
3. The category chip shows the suggested name with a pending marker
   (`builder-pending-tag`, "waiting for a grown-up" — amber, per the
   handoff's request-chip style); the pinned pick card echoes the pending
   state when that category is current. A pending pick **fills its
   category** for the complete-day rule, so the kid isn't blocked from
   marking ready while they wait. (The handoff's "requests are not
   immediately pickable" describes *other* members' pickers — a pending
   suggestion still fills its owner's slot, the shipped slice-10 decision.)
4. The kid can change their mind like any pick: tapping an approved tile
   replaces the provisional pick. The `component_suggestions` row stays in
   the adult queue regardless — replacing the pick is not withdrawing the
   ask.
5. When an adult **approves**, the provisional pick becomes a normal,
   approved pick and the pending tag clears (on next load). When an adult
   **rejects**, the provisional slot **empties** and a gentle
   `builder-suggestion-declined` notice explains once — **not**
   `builder-error`, which stays reserved for actual write failures.

## Invariants (tested)

- Only `active` approved components of the matching category are offered;
  nothing free-text; a component deactivated by an adult stops appearing.
- Exactly one pick per category per lunch (`lunch_items` unique on
  `(lunch_id, category)`); dessert may be empty; a lunch is **complete** iff
  the four required categories are picked.
- Picks persist immediately — reload mid-build and picks are still there.
- Unselects persist the same way: tapping a picked tile empties that slot
  optimistically and durably — even a pick-then-instant-unpick on a
  brand-new lunch cannot resurrect the pick (writes are addressed by
  member/weekday/category and queued FIFO, so the unpick always lands after
  the pick that created the lunch).
- A kid cannot write another member's lunch: the insert/update is rejected
  by RLS even if the route is forged.
- A pick that can't reach the server (thrown fetch or returned error, after
  the one in-queue retry) reverts the slot and surfaces `builder-error` —
  never silently kept.
- Builder is operable with keyboard alone; state changes are announced via
  `role="status"` — a11y-of-flow is an invariant, look/feel is craft.
- With a member theme set ([member profile](member-profile.md)), both views
  carry `data-member-theme="{themeId}"` and show the member's avatar; the
  app-wide `data-theme` still applies (palette layers, never replaces). No
  theme → no attribute.
- Shared-protein ordering and badges derive from **unprocessed** lunches by
  **other** members only; every option remains enabled.
- Preference ordering derives from the **building member's own**
  likes/dislikes; the two compose with the precedence above. Each tier
  boundary holds (liked ahead of neutral with the badge; shared ahead of
  merely-liked; disliked below neutral, sinking even when shared, and
  carrying no shared badge in that case; both-liked-and-shared wears both
  badges). Preferences that don't name-match any active component leave the
  order unchanged. Ordering is deterministic and stable across reloads.
- **Nothing is ever disabled or hidden by a preference** — a disliked
  component is still fully pickable, just last.
- The week summary shows **only that member's** week — no other member's
  data renders on this surface.
- A day card's completeness = the four required categories picked (dessert
  never counts against it) — same rule as the shipped ready toggle.
- The week-summary ready CTA and the adult view's per-kid toggle are the
  **same action** on the same state: promoting from either is visible in both
  places.
- Every active approved component is reachable through the pager (paging
  never drops options); tile order across pages follows the shipped
  preference/shared-protein precedence.
- Required categories block **Next**, never the exits — "← Week", day tabs,
  and category chips always work regardless of the current slot.
- All motion (pop-ins, hover lifts, celebration) is disabled under
  `prefers-reduced-motion`; state changes remain visible without it.
- Suggesting is allowed only on **your own** lunch (or by an adult): the RPC
  rejects a kid suggesting onto a sibling's lunch even if the route is
  forged.
- A submitted suggestion creates **both** a `pending` suggestion row and a
  provisional `lunch_items` row (exactly-one-of `component_id`/
  `suggestion_id` holds), atomically — never one without the other.
- A provisional pick fills its category for completeness but is visibly
  pending (`builder-pending-tag`); it is **not** an approved component and
  does not appear in any other member's builder options.
- Replacing a provisional pick with an approved tile leaves the suggestion
  in the adult queue; the slot now holds a normal component.
- On **approve**, the member's provisional pick(s) become normal picks. On
  **reject**, they are removed (slot emptied) — neither leaves a dangling
  half-state.

## Craft (review-only, never asserted)

Fidelity to the market-pager handoff **is** the craft bar: Quicksand, the
handoff's token sheet (colors, radii, shadows, sizes), ≥44px hit targets,
the pop/lift/press motion language, the celebration view — reviewed against
the prototype side by side. Plus the carried-over voice:

- Copy at a 7-year-old reading level; warm, hand-illustrated feel (emoji as
  slots for the commissioned set).
- The shared badge and like heart are peer-warm invitations, never
  corrections or gold stars; disliked options recede without any "you don't
  like this" text.
- Suggesting reads as asking, not adding; a declined ask is explained
  softly — a grown-up's decision, never a failure.
- The member's avatar buddy rides along in the top bar; the member palette
  re-tints the accent (the handoff's purple is the accent variable), not the
  category colors.

## Key elements

- `builder-week` — the week-summary view · `builder-day-card-{weekday}`
  (with `data-status`, and `data-locked` on processed days) ·
  `builder-week-progress` · `builder-week-ready` · `builder-week-locked`
  (the locked-week explainer).
- `builder-locked` — the kid's read-only view of a locked day.
- `builder-day-tab-{weekday}` — top-bar day tabs (with `data-status`).
- `builder-chip-{category}` — the category-chip step nav; the chips-row
  container carries `builder-tray` + `data-pending`, chips carry the
  `aria-label="{Category}: …"` slot contract.
- `builder-pick-card` — the pinned pick card.
- `builder-pager-prev` / `builder-pager-next` / `builder-pager-dot-{n}` —
  pager controls (tiles beyond the current page are `hidden`, never
  removed).
- `builder-option-{componentId}` — pickable tile (`aria-pressed`, and
  `data-name` for stable name reads).
- `builder-next` — Next → / Finish 🎀.
- `builder-review` — the day-review view · `builder-review-next-day` — its
  next-incomplete-day CTA.
- `builder-error` — inline failure message (reverts are never silent).
- `builder-shared-badge` · `builder-liked-badge` — the nudge badges.
- `builder-suggest` / `builder-suggest-name` / `builder-suggest-submit` —
  the "ask a grown-up" affordance · `builder-pending-tag` — the pending
  marker on the suggested category's chip · `builder-suggestion-declined` —
  the gentle rejected-ask notice.
- Retired: `builder-category-{category}` (now `builder-chip-{category}`),
  `builder-skip-dessert` (Finish-without-pick is the skip), `builder-done`
  (exits are "← Week" / the review actions).

## Related surfaces

- ← / → [Lunches](lunches.md): a kid's `/lunches` is the week summary; the
  adult Household view deep-links into days and carries the ready toggle's
  other home.
- Options curated in [Lunch lists](lunch-lists.md), which also carries the
  adult approval queue for suggestions.
- Likes/dislikes are recorded on the [member profile](member-profile.md);
  their builder influence is the ordering above and nothing more.
- The avatar + palette pair is picked on the
  [member profile](member-profile.md); palette layering rules live in
  [theming.md](../theming.md).
