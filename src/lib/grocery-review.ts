import type { Lunch, LunchCategory } from "@/lib/supabase/queries";

// The proposal math behind /grocery/review, kept pure so the invariant —
// proposals = distinct components across exactly the reviewed ready set,
// pantry-matched ones defaulting unchecked — is unit-testable without a
// browser.

export type ProposedItem = {
  /** Display name (first-seen casing, trimmed). */
  name: string;
  /** How many of the reviewed lunches include it — the "×3 lunches" count. */
  count: number;
  /** The component's category (first seen) — display only. */
  category: LunchCategory;
  /** Case-insensitive name match against the household's pantry staples. */
  inPantry: boolean;
};

/** Case-insensitive identity for names — matches the DB's unique index. */
export function proposalKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * De-duplicates the components of the given lunches into proposed grocery
 * items. Counts are per lunch (a component can only appear once per lunch —
 * one pick per category — but the guard keeps the count honest regardless).
 * Sorted most-shared first, then alphabetically, so the biggest buys lead.
 */
export function buildProposals(
  readyLunches: Lunch[],
  pantryNames: string[],
): ProposedItem[] {
  const pantry = new Set(pantryNames.map(proposalKey));
  const proposals = new Map<string, ProposedItem>();

  for (const lunch of readyLunches) {
    const seenInLunch = new Set<string>();
    for (const item of lunch.items) {
      // A still-pending suggestion proposes no grocery item — it has no
      // component. Settling the lunch is still allowed; the slot's suggested
      // name just freezes with it (slice 10's stub boundary).
      if (item.pending) {
        continue;
      }
      const key = proposalKey(item.component_name);
      if (seenInLunch.has(key)) {
        continue;
      }
      seenInLunch.add(key);

      const existing = proposals.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        proposals.set(key, {
          name: item.component_name.trim(),
          count: 1,
          category: item.category,
          inPantry: pantry.has(key),
        });
      }
    }
  }

  return [...proposals.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
}
