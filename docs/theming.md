# Theming

Theme is driven by a `data-theme` attribute (NOT a `.dark` class), so Tailwind's
`dark:` variant is a **no-op** and never activates.

- Colors are CSS variables in `src/app/globals.css` that switch under
  `[data-theme="light"]`.
- Theme state lives in `src/lib/theme/theme-context.tsx`.

Because `dark:` doesn't work, style light/dark differences via the CSS variables,
not Tailwind variants. This applies to plugin styles too (e.g. `prose`): override
their `--tw-prose-*` variables under `[data-theme]` rather than using
`dark:prose-invert`.

## Member palettes (layering on `data-theme`)

Members can wear a curated avatar + palette pair
(`household_members.theme`, picked on the
[member profile](surfaces/member-profile.md)). Palettes **layer on** the
app-wide theme; they never replace or fight it:

- A surface that renders "as" a member (their lunch builder, their board row
  header, their profile) sets `data-member-theme="{themeId}"` on its wrapper —
  never on `<html>`, which stays owned by `data-theme`.
- Inside that scope, only `--accent-primary` is re-pointed (to
  `--member-accent`); backgrounds, foregrounds, status and category colors
  are untouched, so contrast comes from the base theme.
- Each pair defines `--member-accent` twice in `src/app/globals.css`: a
  default (dark) value and a `[data-theme="light"] [data-member-theme=…]`
  override. **A new pair must supply both** — every value has to read against
  the card/background colors of its mode.
- The pair ids and avatars live in `src/lib/member-themes.ts` and must match
  the CSS selectors and the DB CHECK constraint.
- The user's theme toggle (`/settings`) is untouched by member palettes: it
  keeps writing `data-theme` + `localStorage`, and the member attribute
  simply cascades differently under each mode.
