import { requireAdult } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import { countReadyPlans } from "@/lib/supabase/queries";
import { AdultShell } from "@/components/adult-shell";
import { FamilySubnav } from "./subnav";

export const dynamic = "force-dynamic";

/**
 * The shell's Family view (slice 14; sub-navigated by nav-cleanup slice 2):
 * one adult console split across three sections — Members (`/family`),
 * Allergies (`/family/allergies`), Lunch lists (`/family/lists`). This
 * layout owns the guard, the shell, the header, and the sub-nav; each
 * section page fetches only its own data. Adult-only edits, shared viewing;
 * every RLS rule is the shipped one.
 */
export default async function FamilyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { household, membership } = await requireAdult();
  const supabase = await createClient();
  const readyCount = await countReadyPlans(supabase);

  return (
    <AdultShell
      active="family"
      householdName={household.name}
      userName={membership.display_name}
      readyCount={readyCount}
    >
      <header className="mb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
          Adult-only edits · shared viewing
        </p>
        <h1 className="ad-serif mt-1 mb-4 text-[32px] font-medium leading-tight">
          Family &amp; lists
        </h1>
        <FamilySubnav />
      </header>
      {children}
    </AdultShell>
  );
}
