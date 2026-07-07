# Lunches (role-split: kid week · adult household view)

- **Route:** `/lunches` · `src/app/lunches/page.tsx`
- **Auth:** Gated (household). Renders **by role**.
- **Purpose:** The lunches entry point. **Kids** land on their own
  [lunch-builder week summary](lunch-builder.md) — their entire lunches
  experience. **Adults** get the **adult shell** (sidebar nav) with the
  **Household view**: every kid's week at a glance, the protein check, and
  the review CTA.
- **Design source:** the 2026-07-06 adult-household handoff — warm paper
  surfaces, Newsreader serif headings, hairline dividers, one calm green
  accent; a typography-led counterpoint to the kid flow. (The handoff bundle
  rode in the meal-planning epic folder and retired with it when the epic
  shipped.)

This is a **UX split, not a permissions change**: household-wide read and the
shipped RLS edit rules are untouched. A kid's view narrows for focus, not
secrecy — sibling lunches stay household-readable data; kids still get the
peer signal via the builder's shared-protein badges.

## Kid view

1. A kid at `/lunches` is sent straight to their own **week summary**
   (`/lunches/build/{their memberId}`) — day cards, week progress, the ready
   CTA, and entry into each day's picker all live there
   ([lunch builder](lunch-builder.md)).
2. No family matrix, no other members' plans, no review CTA, no protein
   strip.
3. The one-tap clear-a-day is adult-only now; a kid empties a day by
   unpicking in the builder.

## Adult view — the shell + the Household view

### The adult shell (`adult-shell-nav`)

1. A persistent sidebar (collapsing to a tab row on small screens):
   household name (→ [Home](home.md)), nav — **Lunches**
   (`adult-shell-nav-lunches`, this view, carrying the ready-count badge),
   **Groceries** (`adult-shell-nav-groceries` → [grocery](grocery.md)),
   **Meals** (`adult-shell-nav-meals` → [meal planner](meals.md)),
   **Family & lists** (`adult-shell-nav-family` → [members](members.md)).
2. **Settings sits by the avatar**: the sidebar-footer user chip (avatar,
   name, gear) is a link to [Settings](settings.md)
   (`adult-shell-settings`); on small screens, where the footer is hidden, a
   compact avatar/gear button at the trailing edge of the tab row goes to
   the same place (`adult-shell-settings-mobile`).
3. The shell is **total adult chrome**: every signed-in adult surface renders
   inside it — this view, [Home](home.md), [Grocery](grocery.md),
   [Meals](meals.md), [Family & lists](members.md),
   [Settings](settings.md), and [member profiles](member-profile.md) — except
   the deliberately kid-styled builder routes (`/lunches/build/...`). Pages
   outside the four nav sections highlight no nav item.
4. The nav routes to the shipped surfaces; the shell is adult chrome, not a
   permissions boundary — kids keep the plain surfaces.

### The Household view (`lunches-household`)

1. Header: "The household's week" with the count of plans ready to review.
2. **Kids' lunches matrix** — one row per **kid** (`lunches-kid-{memberId}`):
   avatar + name (linking to their profile, `member-profile-link-{id}`), a
   status tag, an "open week" link to that kid's week summary
   (`lunches-kid-open-{memberId}`), and the per-kid ready/un-ready toggle
   (`lunches-ready-toggle-{memberId}` — unchanged id and action; the same
   state the kid's week-summary CTA shows).
3. Day cells (`lunches-kid-cell-{memberId}-{weekday}`): the lunch's protein
   (or first pick), an uppercase status sub (`lunches-status-{lunchId}` —
   ready / building / complete / **on the list** for processed), and the
   draft-only clear ✕ (`lunches-clear-{lunchId}`, adult-view-only in the UI;
   the shipped DELETE policy is unchanged). A cell opens that kid's day in
   the builder (adults edit anyone's — including **locked** processed days;
   the week-lock RLS admits adult pick-fixes without unlocking).
4. **Columns: Mon–Fri always render; Sat/Sun appear only when a kid has a
   weekend lunch** (the Mon–Sun model stays).
5. **Adults have no lunch row.** Adult self-lunches keep working at the
   builder routes (RLS allows them; deep links don't break) but have no UI
   path — the adult planning surface is the meal planner (future Meals
   view).
6. **Protein check + review CTA row:**
   - The insight panel (`lunches-protein-strip`) restyles the shipped strip:
     distinct proteins across **unprocessed** lunches, each with its ×count;
     at **≥4 distinct** a gentle "could two lunches share one?" line.
     Advisory only — nothing is blocked or disabled.
   - Beside it, while ≥1 `ready` lunch exists: "N plans are ready" and
     **"Review & build grocery list →"** (`lunches-review-cta`) →
     [Grocery review](grocery-review.md).
7. **"This week's meals"** (`lunches-meals-strip`): a date-free chips row of
   the household's **unprocessed** meals ("{name} · lunch or dinner"),
   linking to the [meal planner](meals.md). Absent while there are none.
8. **Clear week** (`lunches-clear-week`): renders whenever the household has
   **locked** (processed, unarchived) lunches. Confirming archives exactly
   those lunches via `clear_processed_lunches()` — drafts and ready plans
   are never touched — and reopens the archived weekdays for fresh
   planning. This is the **only** path from locked to gone; grocery review
   confirm no longer empties anyone's week.

## Invariants (tested)

- A kid at `/lunches` sees only their own week: no other member's picks,
  status, or name renders.
- An adult at `/lunches` sees a row for **every kid** in the household, each
  with that kid's live plan and ready state — and no adult lunch rows.
- Kid-role gating is UI routing; RLS is unchanged — a kid's builder writes
  are still own-lunch-only, adult edits still reach any kid's lunch, and a
  kid's forged URL to another member's builder or week bounces.
- The review CTA and protein strip render only in the adult view.
- Clear-a-day stays drafts-only and adult-gated in the UI; the shipped
  DELETE policy (own member + adults) is unchanged at the database.
- One **live** lunch per member per weekday (unique while
  `archived_at IS NULL`), weekday tags Mon–Sun. A locked (processed) day
  stays visible and occupied until Clear week archives it.
- Clear week archives **only** processed lunches — a kid's in-flight draft
  or ready plan survives every clear (tested at the RLS layer too: kids
  can't call the RPC, can't edit locked lunches, can't archive).
- Sat/Sun columns render only when a kid has a weekend lunch.

## Craft (review-only, never asserted)

- Fidelity to the adult handoff is the craft bar: paper background,
  Newsreader headings, hairline dividers (grouping via space + rules, not
  boxes), the one calm green accent — clearly the same product at a grown-up
  register. Review against the prototype.
- Ready states legible across the room; the review CTA reads as the room's
  one strong action.
- Subtle motion only (hover shifts); `prefers-reduced-motion` respected.

## Key elements

- `adult-shell-nav` / `adult-shell-nav-{lunches|groceries|meals|family}` —
  the adult sidebar and its items (the first was `adult-shell-nav-household`
  until the nav-cleanup epic renamed it with its label).
- `adult-shell-settings` (sidebar-footer chip) /
  `adult-shell-settings-mobile` (tab-row button, small screens) — the
  Settings entries by the avatar.
- `lunches-meals-strip` — the date-free "this week's meals" chips row.
- `lunches-household` — the adult Household view.
- `lunches-kid-{memberId}` — a kid's matrix row ·
  `lunches-kid-open-{memberId}` — opens that kid's week summary ·
  `lunches-kid-cell-{memberId}-{weekday}` — a day cell (links into the
  builder).
- `lunches-status-{lunchId}` — a lunch's status sub, unchanged id.
- `lunches-ready-toggle-{memberId}` — per-kid ready/un-ready, unchanged id.
- `lunches-clear-{lunchId}` — draft-only clear ✕, unchanged id
  (adult-view-only).
- `lunches-protein-strip` / `lunches-review-cta` — unchanged ids, adult view
  only.
- `lunches-clear-week` — archives the locked (processed) lunches; renders
  only while some exist.
- `member-profile-link-{memberId}` — the kid row's name → profile.
- Retired: `lunches-board`, `lunches-cell-{memberId}-{weekday}` (the shared
  board matrix).

## Related surfaces

- → [Lunch builder](lunch-builder.md): the kid's entire lunches experience;
  adults enter it per kid-day (cells) or per kid (week links).
- → [Grocery review](grocery-review.md) via `lunches-review-cta` (adult view
  only — unchanged flow).
- ← [Home](home.md) via `home-lunches-link` (role-shaped destination).
- Members' avatars/themes: [member profile](member-profile.md).
