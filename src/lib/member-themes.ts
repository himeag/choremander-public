// Per-member avatar + palette pairs (slice 8). The pairing is fixed by
// design — a themed set, not mix-and-match — and the ids here must match the
// DB CHECK on household_members.theme and the CSS palettes in globals.css.
// Colors live only in CSS (per data-theme mode); this module owns identity,
// avatars, and kid-facing labels.

export const MEMBER_THEME_IDS = [
  "cat-teal",
  "sloth-blue",
  "fox-orange",
  "penguin-purple",
  "frog-green",
  "bunny-pink",
] as const;

export type MemberThemeId = (typeof MEMBER_THEME_IDS)[number];

export type MemberTheme = {
  id: MemberThemeId;
  /** The emoji avatar — the "hand-illustrated" mascot, same idiom as food tiles. */
  avatar: string;
  /** Kid-facing pair name, e.g. "Teal cat". */
  label: string;
};

export const MEMBER_THEMES: readonly MemberTheme[] = [
  { id: "cat-teal", avatar: "🐱", label: "Teal cat" },
  { id: "sloth-blue", avatar: "🦥", label: "Blue sloth" },
  { id: "fox-orange", avatar: "🦊", label: "Orange fox" },
  { id: "penguin-purple", avatar: "🐧", label: "Purple penguin" },
  { id: "frog-green", avatar: "🐸", label: "Green frog" },
  { id: "bunny-pink", avatar: "🐰", label: "Pink bunny" },
];

export function isMemberThemeId(value: unknown): value is MemberThemeId {
  return (
    typeof value === "string" &&
    (MEMBER_THEME_IDS as readonly string[]).includes(value)
  );
}

/** The theme for a member's stored value, or null for the default look. */
export function memberTheme(
  id: string | null | undefined,
): MemberTheme | null {
  return MEMBER_THEMES.find((theme) => theme.id === id) ?? null;
}
