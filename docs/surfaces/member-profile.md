# Member profile

- **Route:** `/members/[memberId]` · `src/app/members/[memberId]/page.tsx`
- **Auth:** Gated (household). Everyone can view every profile; allergy edits
  are adult-only; likes/dislikes are editable by that member or an adult.
- **Purpose:** One place per member for the personal layers: the member's name,
  their **avatar + palette pair**, their **allergy records**, and their **food
  likes/dislikes**. Adults view profiles inside the
  [adult shell](lunches.md) (no nav item highlighted); kids keep the plain
  page with its back link. Chrome only — the profile body, its testids, and
  the `data-member-theme` wrapper are identical either way.

## User flows

### View a profile (any member)
1. Entry: **My profile** on [Home](home.md) (`home-profile-link` — every
   member's own-profile path, kids included), the button-styled Profile
   control on the [Members](members.md) management list
   (`member-profile-link-{id}`, adults), or a board row header on
   [Lunches](lunches.md).
2. Shows the member's name and their allergies (prominent — safety info,
   visible to the whole household). With none recorded, an empty-state line.

### Edit allergies (adult) — records only
1. `profile-allergy-add`: substance (`profile-allergy-substance`, free text,
   e.g. "peanut", "dairy") + optional note (`profile-allergy-note`). Submit adds
   a row to `profile-allergy-list`. Remove via `profile-allergy-remove-{id}`.
   The shell's Family view carries a household **roll-up** of the same
   records (`family-allergy-*` on [/family/allergies](members.md)) with the
   same adult-only add/remove — an edit in either place is visible in both;
   the profile stays the per-member home.
2. The add form and remove buttons are **absent for kids** — they see the list
   read-only. RLS rejects a kid write regardless of the UI.
3. Allergies are **recorded and displayed only** — no builder warning or other
   enforcement (no allergies in the household today; this is a thin record layer
   for future members/guests). Component allergen tags
   (`lunch_components.allergens`) are kept as data so re-adding a warning later
   is a UI-only change, no data migration.

### Pick an avatar + palette (that member or adult)

1. `profile-theme-picker` offers the **curated pairs** — cat + teal,
   sloth + blue, fox + orange, penguin + purple, frog + green, bunny + pink —
   as swatches (`profile-theme-{themeId}`, e.g. `profile-theme-fox-orange`).
   Avatar and palette are **coupled by design**: a themed set, not
   mix-and-match. No uploads, no custom colors.
2. Picking one applies to that member's own experience — their
   [lunch builder](lunch-builder.md), their board row marker on
   [Lunches](lunches.md), and their grocery-add attribution on
   [Grocery](grocery.md). Tapping the pair they're already wearing clears back
   to the default look (`theme` null).
3. The palette **composes with the app-wide theme** (light/dark): it layers
   accent colors on top of the `data-theme` setting via `data-member-theme` on
   the surface wrapper — see [theming.md](../theming.md). Each pair has
   working values under both modes.
4. The picker is rendered only for allowed writers (that member or an adult);
   others see the member's avatar by their name, read-only. The write goes
   through the `set_member_theme` RPC, which enforces the same boundary and
   the curated set regardless of the UI.

### Record likes / dislikes (member or adult)
1. On the profile, a **Likes** list and a **Dislikes** list
   (`profile-pref-list`), each showing the foods the member has recorded.
2. `profile-pref-add`: pick a kind (like/dislike, `profile-pref-kind`) + a food
   name (`profile-pref-food`, free text) → submit (`profile-pref-submit`). The
   entry appears in the matching list.
3. Remove via `profile-pref-remove-{id}`. A member manages their **own**
   entries; adults manage anyone's (UI hides the controls for a kid viewing a
   sibling; RLS rejects the write regardless).
4. Softer than allergies — presented as a friendly "what I like / don't like,"
   no warning styling, viewable by the whole household. A preference whose name
   matches an active component reorders that member's
   [lunch builder](lunch-builder.md) (ordering only); unmatched free text still
   shows here, it just has no builder effect.

## Invariants (tested)

- Allergy **reads** are household-wide; **writes** (add/remove) are adult-only —
  enforced in RLS both ways, and mirrored by the UI hiding the controls for kids.
- An adult of another household can neither read nor write these rows.
- A member row links to its profile from Home (`home-profile-link`, own
  profile), the members list (visible `member-profile-link-{id}` control), and
  the board header.
- Preference **reads** are household-wide; **writes** (add/remove) are the
  member's own **or** an adult's — RLS rejects a kid writing a sibling's
  preferences even if the form is forged.
- Duplicate `(member, kind, food)` (case-insensitive) is rejected inline
  (`profile-pref-error`), matching the unique index.
- A recorded preference shows in the correct list and is removable by an
  allowed writer.
- Theme **writes** are the member's own or an adult's — the RPC rejects a kid
  setting a sibling's theme even if the call is forged; the picker is absent
  from a profile the viewer can't edit.
- The theme **value is constrained to the curated set** (DB CHECK + RPC): an
  arbitrary string is rejected at the database.
- The app-wide light/dark setting still applies with a member palette active
  (`data-theme` and `data-member-theme` coexist; the palette never touches the
  theme toggle or `localStorage`).

## Craft (review-only, never asserted)

- Allergies presented calmly but unmistakably (this is the "check before you
  share snacks" page).
- Likes/dislikes are the friendly counterweight — no warning styling, kid-warm
  copy.
- Choosing a pair is a delight moment — swatches that feel like choosing a
  bedroom color, an avatar that waves when chosen (reduced-motion safe).

## Key elements

- `member-profile-name` — the member's display name heading.
- `profile-theme-picker` / `profile-theme-{themeId}` — the curated pair
  swatches (selection exposed via `aria-pressed`) · `profile-theme-error`.
- `profile-allergy-list` — the allergy records (or the empty state).
- `profile-allergy-add` / `profile-allergy-substance` / `profile-allergy-note`
  — the adult-only add form.
- `profile-allergy-remove-{id}` — remove one record (adult-only).
- `profile-pref-list` (contains a likes group and a dislikes group).
- `profile-pref-add` / `profile-pref-kind` / `profile-pref-food` /
  `profile-pref-submit` — the add form (own member or adult).
- `profile-pref-remove-{id}` · `profile-pref-error`.

## Related surfaces

- ← [Home](home.md) via `home-profile-link` (own profile, every member),
  [Members](members.md) rows via the visible `member-profile-link-{id}`
  control, [Lunches board](lunches.md) row headers.
- Allergies are display-only — no [Lunch builder](lunch-builder.md) integration.
- Likes/dislikes lightly reorder that member's
  [Lunch builder](lunch-builder.md) grid (liked float, disliked sink — see its
  "Preference-aware ordering" flow).
- The avatar + palette pair follows the member to the
  [Lunch builder](lunch-builder.md), the [Lunches board](lunches.md) row
  marker, and [Grocery](grocery.md) attribution; how palettes layer on the
  app theme lives in [theming.md](../theming.md).
