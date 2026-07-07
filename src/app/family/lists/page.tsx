import { requireAdult } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import {
  getLunchComponents,
  LUNCH_CATEGORIES,
  type LunchCategory,
} from "@/lib/supabase/queries";
import { CategorySection } from "@/app/settings/lunch-lists/category-section";
import {
  SuggestionsSection,
  type PendingSuggestion,
} from "@/app/settings/lunch-lists/suggestions-section";

export const dynamic = "force-dynamic";

const CATEGORY_LABELS: Record<LunchCategory, string> = {
  protein: "Protein",
  carb: "Carb / starch",
  veggie: "Veggie",
  fruit: "Fruit",
  dessert: "Dessert",
};

/**
 * The Family view's Lunch lists section: the parent-approved lists the kids'
 * builder picks from, plus the suggestion queue. Adult-only edits, same RLS;
 * kids keep the read-only view at /settings/lunch-lists.
 */
export default async function FamilyListsPage() {
  const { membership } = await requireAdult();
  const supabase = await createClient();

  const [components, { data: suggestionRows }, { data: members }] =
    await Promise.all([
      getLunchComponents(supabase),
      supabase
        .from("component_suggestions")
        .select("id, category, name, member_id")
        .eq("status", "pending")
        .order("created_at"),
      supabase
        .from("household_members")
        .select("id, display_name")
        .eq("household_id", membership.household_id),
    ]);

  const memberNames = Object.fromEntries(
    (members ?? []).map((m) => [m.id, m.display_name]),
  );

  return (
    <main className="min-w-0 max-w-[720px]">
      <section>
        <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
          Parent-approved lists
        </h2>
        <p className="mb-4 text-sm text-(--ad-muted)">
          Exactly what the kids choose from in their lunch builder — deactivate
          anything you don&apos;t want offered; nothing is ever deleted.
        </p>
        <div className="space-y-8">
          <SuggestionsSection
            suggestions={(suggestionRows ?? []) as PendingSuggestion[]}
            memberNames={memberNames}
          />
          {LUNCH_CATEGORIES.map((category) => (
            <CategorySection
              key={category}
              category={category}
              label={CATEGORY_LABELS[category]}
              components={components.filter((c) => c.category === category)}
              canEdit
            />
          ))}
        </div>
      </section>
    </main>
  );
}
