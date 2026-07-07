import Link from "next/link";
import { ArrowLeft, Users, UtensilsCrossed } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { AdultShell } from "@/components/adult-shell";
import { requireHousehold } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import { countReadyPlans } from "@/lib/supabase/queries";

export default async function SettingsPage() {
  const { household, membership } = await requireHousehold();
  const isAdult = membership.role === "adult";

  const body = (
    <>
      <section className="rounded-xl border border-card-border bg-card-background p-5 shadow-card">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Appearance</h2>
            <p className="mt-1 text-sm text-foreground-muted">
              Choose how Choremander looks to you.
            </p>
          </div>
          <ThemeToggle />
        </div>
      </section>

      <section className="mt-6 rounded-xl border border-card-border bg-card-background p-5 shadow-card">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Lunch lists
            </h2>
            <p className="mt-1 text-sm text-foreground-muted">
              {isAdult
                ? "Curate what the kids can pick from."
                : "See everything you can pick from."}
            </p>
          </div>
          <Link
            href="/settings/lunch-lists"
            data-testid="settings-lunch-lists-link"
            className="inline-flex items-center gap-2 rounded-lg border border-card-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-background"
          >
            <UtensilsCrossed className="h-4 w-4" />
            {isAdult ? "Manage" : "View"}
          </Link>
        </div>
      </section>

      {isAdult && (
        <section className="mt-6 rounded-xl border border-card-border bg-card-background p-5 shadow-card">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Members</h2>
              <p className="mt-1 text-sm text-foreground-muted">
                Invite adults and manage your household.
              </p>
            </div>
            <Link
              href="/settings/members"
              data-testid="settings-members-link"
              className="inline-flex items-center gap-2 rounded-lg border border-card-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-background"
            >
              <Users className="h-4 w-4" />
              Manage
            </Link>
          </div>
        </section>
      )}
    </>
  );

  if (isAdult) {
    const supabase = await createClient();
    const readyCount = await countReadyPlans(supabase);

    return (
      <AdultShell
        householdName={household.name}
        userName={membership.display_name}
        readyCount={readyCount}
      >
        <main className="max-w-2xl">
          <header className="mb-6 border-b border-(--ad-hairline) pb-5">
            <h1 className="ad-serif text-[32px] font-medium leading-tight">
              Settings
            </h1>
          </header>
          {body}
        </main>
      </AdultShell>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <Link
        href="/"
        data-testid="back-link"
        className="mb-8 inline-flex items-center gap-1.5 text-sm text-foreground-muted transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back
      </Link>

      <h1 className="mb-8 text-3xl font-bold tracking-tight text-foreground">
        Settings
      </h1>

      {body}
    </main>
  );
}
