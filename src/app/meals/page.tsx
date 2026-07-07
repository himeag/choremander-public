import Link from "next/link";
import { ArrowLeft, NotebookPen } from "lucide-react";
import { requireHousehold } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import {
  getMealFeedback,
  getMeals,
  getActiveLunches,
} from "@/lib/supabase/queries";
import { AdultShell } from "@/components/adult-shell";
import { AddMealPanel } from "./add-meal-panel";
import { MealCard } from "./meal-card";
import { SuggestMealForm } from "./suggest-meal-form";

/**
 * The meal planner (slice 11): a dateless LIST of meals the household
 * intends to cook — the adult counterpart to the kid lunch builder, but
 * collaboratively editable by every member (kids reach it here too). Thin
 * by design; rate/veto/suggest are real but display-only.
 */
export default async function MealsPage() {
  const { household, membership } = await requireHousehold();
  const supabase = await createClient();
  const [meals, feedback, lunches] = await Promise.all([
    getMeals(supabase),
    getMealFeedback(supabase),
    getActiveLunches(supabase),
  ]);

  const suggestions = feedback.filter((f) => f.kind === "suggestion");
  const readyCount =
    lunches.filter((l) => l.status === "ready").length +
    meals.filter((m) => m.status === "ready").length;

  const content = (
    <main data-testid="meals-page">
      <header className="mb-6 border-b border-card-border pb-5">
        <p className="text-[11px] font-semibold uppercase tracking-[.09em] text-foreground-muted">
          Shared planner · no set days
        </p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-foreground">
          Meals we&apos;ll make
        </h1>
        <p className="mt-1 text-sm text-foreground-muted">
          A short list — a few things to eat for lunch or dinner. No set days;
          mark one ready and it joins the next grocery review.
        </p>
      </header>

      <div className="flex flex-col gap-8 lg:flex-row">
        <section className="min-w-0 flex-1">
          {meals.length === 0 ? (
            <p
              data-testid="meals-list"
              className="rounded-xl border border-dashed border-card-border p-6 text-sm text-foreground-muted"
            >
              Nothing planned yet — add the first meal!
            </p>
          ) : (
            <ul data-testid="meals-list" className="space-y-2">
              {meals.map((meal) => (
                <MealCard
                  key={meal.id}
                  meal={meal}
                  ratingCount={
                    feedback.filter(
                      (f) => f.meal_id === meal.id && f.kind === "rating",
                    ).length
                  }
                  vetoCount={
                    feedback.filter(
                      (f) => f.meal_id === meal.id && f.kind === "veto",
                    ).length
                  }
                  myRating={feedback.some(
                    (f) =>
                      f.meal_id === meal.id &&
                      f.kind === "rating" &&
                      f.member_id === membership.id,
                  )}
                  myVeto={feedback.some(
                    (f) =>
                      f.meal_id === meal.id &&
                      f.kind === "veto" &&
                      f.member_id === membership.id,
                  )}
                />
              ))}
            </ul>
          )}

          <section className="mt-8">
            <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[.09em] text-foreground-muted">
              Meal ideas · anyone can suggest
            </h2>
            {suggestions.length > 0 && (
              <ul data-testid="meals-suggestions-list" className="mb-3 space-y-1.5">
                {suggestions.map((s) => (
                  <li
                    key={s.id}
                    data-testid={`meals-suggestion-${s.id}`}
                    className="rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground"
                  >
                    <span aria-hidden className="mr-1.5">
                      💡
                    </span>
                    {s.value}
                  </li>
                ))}
              </ul>
            )}
            <SuggestMealForm />
          </section>
        </section>

        <aside className="w-full shrink-0 lg:w-[330px]">
          <AddMealPanel />

          {/* Honest about what's coming — recipes.recipe_id is modeled, the
              importer isn't built (stub boundary). */}
          <div
            data-testid="meals-recipe-keeper-soon"
            className="mt-4 flex items-start gap-3 rounded-xl border border-dashed border-card-border p-4 text-sm text-foreground-muted"
          >
            <NotebookPen aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <span className="font-semibold text-foreground">
                Recipe Keeper import
              </span>{" "}
              <span className="ml-1 rounded-full border border-card-border px-2 py-0.5 text-[11px] font-semibold">
                Coming soon
              </span>
              <br />
              Bring your recipe library in and link meals to real recipes.
            </p>
          </div>
        </aside>
      </div>
    </main>
  );

  if (membership.role === "adult") {
    return (
      <AdultShell
        active="meals"
        householdName={household.name}
        userName={membership.display_name}
        readyCount={readyCount}
      >
        {content}
      </AdultShell>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-5 py-8">
      <Link
        href="/"
        data-testid="back-link"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-foreground-muted transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Home
      </Link>
      {content}
    </div>
  );
}
