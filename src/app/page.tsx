import Link from "next/link";
import {
  ClipboardCheck,
  Sandwich,
  Settings,
  ShoppingCart,
  UtensilsCrossed,
} from "lucide-react";
import { AdultShell } from "@/components/adult-shell";
import { MemberAvatar } from "@/components/member-avatar";
import { requireHousehold } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import { countReadyPlans } from "@/lib/supabase/queries";

export default async function Home() {
  const { user, household, membership } = await requireHousehold();

  if (membership.role === "adult") {
    const supabase = await createClient();
    const readyCount = await countReadyPlans(supabase);

    return (
      <AdultShell
        householdName={household.name}
        userName={membership.display_name}
        readyCount={readyCount}
      >
        <main data-testid="adult-home">
          <header className="mb-6 border-b border-(--ad-hairline) pb-5">
            <p
              className="text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)"
              data-testid="current-user"
            >
              Signed in as {user.email}
            </p>
            <h1 className="ad-serif mt-1 text-[32px] font-medium leading-tight">
              Hi, {membership.display_name}
            </h1>
            <p className="mt-1 text-sm text-(--ad-muted)">
              Your household&apos;s chief of staff. Tasks, schedules, and notes
              in one place.
            </p>
          </header>

          {readyCount > 0 && (
            <Link
              href="/grocery"
              data-testid="home-review-link"
              className="mb-6 flex items-center gap-3 rounded-[10px] border border-(--ad-hairline) bg-(--ad-card) px-4 py-3.5 shadow-card transition-colors hover:bg-(--ad-panel)"
            >
              <ClipboardCheck aria-hidden className="h-5 w-5 text-(--ad-green)" />
              <span className="text-sm font-semibold">
                {readyCount} ready to review
              </span>
              <span className="ml-auto text-sm text-(--ad-muted)">
                Build the grocery list →
              </span>
            </Link>
          )}

          <section className="grid gap-3 sm:grid-cols-3">
            <Link
              href="/lunches"
              data-testid="home-lunches-link"
              className="flex items-center gap-3 rounded-[10px] border border-(--ad-hairline) bg-(--ad-card) px-4 py-4 text-sm font-semibold shadow-card transition-colors hover:bg-(--ad-panel)"
            >
              <Sandwich aria-hidden className="h-4 w-4 text-(--ad-muted)" />
              Lunches
            </Link>
            <Link
              href="/grocery"
              data-testid="home-grocery-link"
              className="flex items-center gap-3 rounded-[10px] border border-(--ad-hairline) bg-(--ad-card) px-4 py-4 text-sm font-semibold shadow-card transition-colors hover:bg-(--ad-panel)"
            >
              <ShoppingCart aria-hidden className="h-4 w-4 text-(--ad-muted)" />
              Groceries
            </Link>
            <Link
              href="/meals"
              data-testid="home-meals-link"
              className="flex items-center gap-3 rounded-[10px] border border-(--ad-hairline) bg-(--ad-card) px-4 py-4 text-sm font-semibold shadow-card transition-colors hover:bg-(--ad-panel)"
            >
              <UtensilsCrossed aria-hidden className="h-4 w-4 text-(--ad-muted)" />
              Meals
            </Link>
          </section>

          <section className="mt-8 flex flex-wrap items-center gap-3 border-t border-(--ad-hairline) pt-6">
            {/* Every member's durable path to their own profile — the avatar +
                palette picker and likes/dislikes live there. */}
            <Link
              href={`/members/${membership.id}`}
              data-testid="home-profile-link"
              className="inline-flex items-center gap-2 rounded-[7px] border border-(--ad-hairline) py-1.5 pl-1.5 pr-4 text-sm font-semibold transition-colors hover:bg-(--ad-panel)"
            >
              <MemberAvatar theme={membership.theme} />
              {membership.display_name}
            </Link>
            <Link
              href="/settings"
              data-testid="settings-link"
              className="inline-flex items-center gap-2 rounded-[7px] border border-(--ad-hairline) px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-(--ad-panel)"
            >
              <Settings aria-hidden className="h-4 w-4" />
              Settings
            </Link>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                data-testid="signout-button"
                className="inline-flex items-center gap-2 rounded-[7px] border border-(--ad-hairline) px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-(--ad-panel)"
              >
                Sign out
              </button>
            </form>
          </section>
        </main>
      </AdultShell>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col items-center justify-center gap-8 px-6 py-16 text-center">
      <div className="space-y-3">
        <h1
          className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl"
          data-testid="household-name"
        >
          {household.name}
        </h1>
        <p className="text-lg text-foreground-muted">
          Your household&apos;s chief of staff. Tasks, schedules, and notes in one place.
        </p>
        <p className="text-sm text-foreground-muted" data-testid="current-user">
          Signed in as {user.email}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/lunches"
          data-testid="home-lunches-link"
          className="inline-flex items-center gap-2 rounded-lg bg-accent-primary px-5 py-2.5 text-sm font-semibold text-background transition-opacity hover:opacity-90"
        >
          <Sandwich className="h-4 w-4" />
          Lunches
        </Link>

        <Link
          href="/grocery"
          data-testid="home-grocery-link"
          className="inline-flex items-center gap-2 rounded-lg bg-accent-primary px-5 py-2.5 text-sm font-semibold text-background transition-opacity hover:opacity-90"
        >
          <ShoppingCart className="h-4 w-4" />
          Grocery
        </Link>

        <Link
          href="/meals"
          data-testid="home-meals-link"
          className="inline-flex items-center gap-2 rounded-lg bg-accent-primary px-5 py-2.5 text-sm font-semibold text-background transition-opacity hover:opacity-90"
        >
          <UtensilsCrossed className="h-4 w-4" />
          Meals
        </Link>

        {/* Every member's durable path to their own profile — the avatar +
            palette picker and likes/dislikes live there (kids included). */}
        <Link
          href={`/members/${membership.id}`}
          data-testid="home-profile-link"
          className="inline-flex items-center gap-2 rounded-lg border border-card-border py-1.5 pl-1.5 pr-5 text-sm font-semibold text-foreground transition-colors hover:bg-card-background"
        >
          <MemberAvatar theme={membership.theme} />
          {membership.display_name}
        </Link>

        <Link
          href="/settings"
          data-testid="settings-link"
          className="inline-flex items-center gap-2 rounded-lg border border-card-border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-card-background"
        >
          <Settings className="h-4 w-4" />
          Settings
        </Link>

        <form action="/auth/signout" method="post">
          <button
            type="submit"
            data-testid="signout-button"
            className="inline-flex items-center gap-2 rounded-lg border border-card-border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-card-background"
          >
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
