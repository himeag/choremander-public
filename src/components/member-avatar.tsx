import { UserRound } from "lucide-react";
import { memberTheme } from "@/lib/member-themes";

const SIZES = {
  sm: { slot: "h-8 w-8 text-lg", glyph: "h-4 w-4" },
  md: { slot: "h-10 w-10 text-2xl", glyph: "h-5 w-5" },
} as const;

/**
 * A member's avatar in a fixed-size round slot: their curated pair's mascot
 * (slice 8) when a theme is set, the default glyph when not. Same footprint
 * either way — swapping a theme on/off never shifts layout.
 */
export function MemberAvatar({
  theme,
  size = "sm",
}: {
  theme: string | null;
  size?: keyof typeof SIZES;
}) {
  const pair = memberTheme(theme);
  const { slot, glyph } = SIZES[size];

  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-accent-primary/15 ${slot}`}
    >
      {pair ? (
        pair.avatar
      ) : (
        <UserRound className={`${glyph} text-foreground-muted`} />
      )}
    </span>
  );
}
