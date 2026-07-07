import { requireAdult } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import { FamilyAllergies, type FamilyAllergyRow } from "../family-allergies";

export const dynamic = "force-dynamic";

type MemberRow = {
  id: string;
  display_name: string;
  role: "adult" | "kid";
  theme: string | null;
};

/**
 * The Family view's Allergies section: the household roll-up of the same
 * records each member profile shows — adult-only edits, same RLS.
 */
export default async function FamilyAllergiesPage() {
  const { membership } = await requireAdult();
  const supabase = await createClient();

  const [{ data: members }, { data: allergies }] = await Promise.all([
    supabase
      .from("household_members")
      .select("id, display_name, role, theme")
      .eq("household_id", membership.household_id)
      .order("created_at", { ascending: true })
      .returns<MemberRow[]>(),
    supabase
      .from("member_allergies")
      .select("id, member_id, substance, notes")
      .order("created_at", { ascending: true })
      .returns<FamilyAllergyRow[]>(),
  ]);

  return (
    <main className="max-w-[560px]">
      <section>
        <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
          Allergies &amp; dietary · warns, never blocks
        </h2>
        <p className="mb-3 text-sm text-(--ad-muted)">
          The same records as each member&apos;s profile — viewable by all,
          edited here or there.
        </p>
        <FamilyAllergies allergies={allergies ?? []} members={members ?? []} />
      </section>
    </main>
  );
}
