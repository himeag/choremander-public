import type { LunchComponent } from "@/lib/supabase/queries";

// The builder grid's option ordering (slices 7 + 9), kept pure so the tier
// precedence — shared-by-another first, then liked, then neutral, then
// disliked last — is unit-testable without a browser. Ordering + badges only:
// every option stays exactly as pickable, whatever tier it lands in.

export type OrderedOption = {
  component: LunchComponent;
  /**
   * The household member who also picked this protein (the shared-nudge
   * badge), or null. A dislike by the building member drops the badge — their
   * dislike outranks the nudge for their own box.
   */
  sharedBy: string | null;
  /** Wears `builder-liked-badge`. Stacks with sharedBy (both badges show). */
  liked: boolean;
  /** Order-last with a quiet de-emphasis. No badge, no label — never scolding. */
  disliked: boolean;
};

/** Case-insensitive identity for names — matches pantry/grocery matching. */
function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Orders one category's options for the builder. `sharedProteins` maps
 * protein component ids to the sibling who picked them (empty for other
 * categories); `likes`/`dislikes` are the building member's own preference
 * foods, matched against component names. Sort is stable, so within a tier
 * the incoming (default) order is preserved — ordering stays deterministic.
 */
export function orderBuilderOptions(
  categoryOptions: LunchComponent[],
  {
    sharedProteins = {},
    likes = [],
    dislikes = [],
  }: {
    sharedProteins?: Record<string, string>;
    likes?: string[];
    dislikes?: string[];
  },
): OrderedOption[] {
  const liked = new Set(likes.map(nameKey));
  const disliked = new Set(dislikes.map(nameKey));

  const entries = categoryOptions.map<OrderedOption>((component) => {
    const key = nameKey(component.name);
    const isDisliked = disliked.has(key);
    return {
      component,
      sharedBy: isDisliked ? null : (sharedProteins[component.id] ?? null),
      // A food both liked and disliked sinks plain — the dislike wins whole.
      liked: !isDisliked && liked.has(key),
      disliked: isDisliked,
    };
  });

  const tier = (entry: OrderedOption) =>
    entry.disliked ? 3 : entry.sharedBy ? 0 : entry.liked ? 1 : 2;
  return entries.sort((a, b) => tier(a) - tier(b));
}
