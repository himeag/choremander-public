# Settings

- **Route:** `/settings` · `src/app/settings/page.tsx`
- **Auth:** Gated (two-tier via `requireHousehold()`, same as Home): redirects to
  `/login` if signed out, or to `/onboarding` if signed in without a household.
- **Purpose:** App preferences. Renders **by role**: adults get the page inside
  the [adult shell](lunches.md) (no nav item highlighted — Settings isn't a
  section); kids keep the plain page with a back link.

## User flows

### Change theme
1. Entry: from [Home](home.md) via `settings-link`, or (adults) from any shell
   page via the avatar-chip entry (`adult-shell-settings` /
   `adult-shell-settings-mobile`).
2. Toggle the theme (`theme-toggle`, in `src/components/theme-toggle.tsx`).
3. Sets the `data-theme` attribute and persists the choice to `localStorage`
   (`choremander-theme`). See [theming.md](../theming.md).
4. Per-member avatar/palette pairs (picked on
   [member profiles](member-profile.md)) **layer on** this setting and never
   change it — toggling here restyles themed surfaces too, with each palette's
   mode-appropriate values.

### Go to Lunch lists
1. The **Lunch lists** section links (`settings-lunch-lists-link`) to
   [Lunch lists](lunch-lists.md) — adults are forwarded on to the shell's
   Family & lists curation; kids get the read-only view.

### Go to Members (adults only)
1. Adults see a **Members** section with a link (`settings-members-link`) to
   [Members](members.md) — which forwards to the shell's Family & lists view.
   Kids don't see the link (and the Members page redirects them back here if
   they navigate directly).

### Back to Home (kids)
1. Click Back (`back-link`, kid view only — adults navigate with the shell).
2. Navigate to [Home](home.md).

## Key elements
- `back-link` — link back to `/` (kid view only).
- `theme-toggle` — light/dark switch (shared component).
- `settings-lunch-lists-link` — link to Lunch lists (both roles).
- `settings-members-link` — link to Members (rendered for adults only).

## Related surfaces
- ← [Home](home.md) via `settings-link`; ← any shell page via
  `adult-shell-settings` (adults).
- → [Lunch lists](lunch-lists.md) via `settings-lunch-lists-link`.
- → [Members](members.md) via `settings-members-link` (adults).
- → [Home](home.md) via `back-link` (kids).
