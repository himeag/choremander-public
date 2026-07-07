import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireHousehold } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import {
  getHouseholdMembers,
  getLunchComponents,
  LUNCH_CATEGORIES,
  type LunchCategory,
} from "@/lib/supabase/queries";
import { CategorySection } from "./category-section";
import {
  SuggestionsSection,
  type PendingSuggestion,
} from "./suggestions-section";

const CATEGORY_LABELS: Record<LunchCategory, string> = {
  protein: "Protein",
  carb: "Carb / starch",
  veggie: "Veggie",
  fruit: "Fruit",
  dessert: "Dessert",
};

export default async function LunchListsPage() {
  const { membership } = await requireHousehold();

  // Curation moved into the shell's Family view (slice 14); this route keeps
  // serving the kid read-only view and forwards adults.
  if (membership.role === "adult") {
    redirect("/family/lists");
  }

  const supabase = await createClient();
  const canEdit = false;

  const [components, members] = await Promise.all([
    getLunchComponents(supabase),
    getHouseholdMembers(supabase),
  ]);
  const suggestions: PendingSuggestion[] = [];
  const memberNames = Object.fromEntries(
    members.map((m) => [m.id, m.display_name]),
  );

  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <Link
        href="/settings"
        data-testid="back-link"
        className="mb-8 inline-flex items-center gap-1.5 text-sm text-foreground-muted transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Settings
      </Link>

      <h1 className="mb-2 text-3xl font-bold tracking-tight text-foreground">
        Lunch lists
      </h1>
      <p className="mb-8 text-sm text-foreground-muted">
        {canEdit
          ? "What the kids can pick from when they build a lunch. Deactivate anything you don't want offered — nothing is ever deleted."
          : "Everything you can pick from when you build a lunch."}
      </p>

      <div className="space-y-8">
        {canEdit && (
          <SuggestionsSection
            suggestions={suggestions}
            memberNames={memberNames}
          />
        )}
        {LUNCH_CATEGORIES.map((category) => (
          <CategorySection
            key={category}
            category={category}
            label={CATEGORY_LABELS[category]}
            components={components.filter((c) => c.category === category)}
            canEdit={canEdit}
          />
        ))}
      </div>
    </main>
  );
}
