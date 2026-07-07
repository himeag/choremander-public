import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireHousehold } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import {
  getActiveGroceryItems,
  getActiveLunches,
  getHouseholdMembers,
  getMeals,
  getOrCreateGroceryListId,
  getPantryItems,
} from "@/lib/supabase/queries";
import { memberTheme } from "@/lib/member-themes";
import { AdultShell } from "@/components/adult-shell";
import { GroceryList } from "./grocery-list";
import { ReviewColumn } from "./review-column";
import { PantryManager } from "./pantry-manager";

/**
 * /grocery is role-shaped chrome over one list (slice 14). Kids keep the
 * plain live list, unchanged. Adults get the shell's Groceries view: the
 * review flow as the left column ("process the plans"), the same live list
 * on the right ("then shop"). Both render the same list state.
 */
export default async function GroceryPage() {
  const { household, membership } = await requireHousehold();
  const supabase = await createClient();
  const isAdult = membership.role === "adult";

  // The list row is minted here (idempotent, any member) so every client —
  // including one staring at an empty list — has a stable id to subscribe
  // its realtime channel to before anyone adds the first item.
  const listId = await getOrCreateGroceryListId(supabase, household.id);

  const [items, members] = listId
    ? await Promise.all([
        getActiveGroceryItems(supabase, listId),
        getHouseholdMembers(supabase),
      ])
    : [[], []];

  const memberMeta = Object.fromEntries(
    members.map((m) => [
      m.id,
      { name: m.display_name, avatar: memberTheme(m.theme)?.avatar ?? null },
    ]),
  );

  const list = listId ? (
    <GroceryList
      householdId={household.id}
      listId={listId}
      initialItems={items}
      members={memberMeta}
      selfMemberId={membership.id}
      isAdult={isAdult}
    />
  ) : (
    <p role="alert" className="text-sm text-error">
      Couldn&apos;t load the grocery list — refresh to try again.
    </p>
  );

  if (!isAdult) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <Link
          href="/"
          data-testid="back-link"
          className="mb-6 inline-flex items-center gap-1.5 text-sm text-foreground-muted transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Home
        </Link>

        <div className="mb-6">
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            🛒 Grocery list
          </h1>
          <p className="mt-1 text-sm text-foreground-muted">
            One list for the whole household — it updates live while you shop.
          </p>
        </div>

        {list}
      </main>
    );
  }

  // Adult: the review column's data rides along.
  const [lunches, meals, pantry] = await Promise.all([
    getActiveLunches(supabase),
    getMeals(supabase),
    getPantryItems(supabase),
  ]);
  const readyLunches = lunches.filter((l) => l.status === "ready");
  const readyMeals = meals.filter((m) => m.status === "ready");
  const memberNames = Object.fromEntries(
    members.map((m) => [m.id, m.display_name]),
  );

  return (
    <AdultShell
      active="groceries"
      householdName={household.name}
      userName={membership.display_name}
      readyCount={readyLunches.length + readyMeals.length}
    >
      <main data-testid="adult-groceries">
        <header className="mb-6 border-b border-(--ad-hairline) pb-5">
          <p className="text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
            Shared · updates live
          </p>
          <h1 className="ad-serif mt-1 text-[32px] font-medium leading-tight">
            Grocery list
          </h1>
        </header>

        <div className="flex flex-col gap-8 lg:flex-row">
          <section className="w-full shrink-0 lg:w-[340px]">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
              Ready to process
            </h2>
            <ReviewColumn
              readyLunches={readyLunches}
              readyMeals={readyMeals}
              memberNames={memberNames}
              pantryNames={pantry.map((p) => p.name)}
            />
            <PantryManager items={pantry} />
          </section>

          <section className="min-w-0 flex-1">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
              The list · anyone can add, even the kids
            </h2>
            {list}
          </section>
        </div>
      </main>
    </AdultShell>
  );
}
