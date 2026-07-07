import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AdultShell } from "@/components/adult-shell";
import { requireHousehold } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import { countReadyPlans, getMemberPreferences } from "@/lib/supabase/queries";
import { memberTheme, type MemberThemeId } from "@/lib/member-themes";
import { AllergyEditor } from "./allergy-editor";
import { PreferenceEditor } from "./preference-editor";
import { ThemePicker } from "./theme-picker";

export const dynamic = "force-dynamic";

type MemberRow = {
  id: string;
  display_name: string;
  role: "adult" | "kid";
  theme: MemberThemeId | null;
};

export type AllergyRow = {
  id: string;
  substance: string;
  notes: string | null;
};

export default async function MemberProfilePage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  const { household, membership } = await requireHousehold();
  const supabase = await createClient();

  // RLS scopes all three reads to the caller's household — a member from
  // another household simply isn't found.
  const [{ data: member }, { data: allergies }, preferences] =
    await Promise.all([
      supabase
        .from("household_members")
        .select("id, display_name, role, theme")
        .eq("id", memberId)
        .maybeSingle<MemberRow>(),
      supabase
        .from("member_allergies")
        .select("id, substance, notes")
        .eq("member_id", memberId)
        .order("created_at", { ascending: true })
        .returns<AllergyRow[]>(),
      getMemberPreferences(supabase, memberId),
    ]);

  if (!member) {
    notFound();
  }

  const isAdult = membership.role === "adult";
  const canEditTheme = isAdult || membership.id === member.id;
  const theme = memberTheme(member.theme);

  const body = (
    <main
      className={isAdult ? "max-w-2xl" : "mx-auto max-w-2xl px-6 py-12"}
      data-member-theme={member.theme ?? undefined}
    >
      {!isAdult && (
        <Link
          href="/lunches"
          data-testid="back-link"
          className="mb-8 inline-flex items-center gap-1.5 text-sm text-foreground-muted transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Lunches
        </Link>
      )}

      <div className="mb-8 flex items-center gap-3">
        {theme && (
          <span
            aria-hidden
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent-primary/15 text-3xl"
          >
            {theme.avatar}
          </span>
        )}
        <h1
          data-testid="member-profile-name"
          className="text-3xl font-bold tracking-tight text-foreground"
        >
          {member.display_name}
        </h1>
        <span className="rounded-full border border-card-border px-2.5 py-0.5 text-xs font-medium capitalize text-foreground-muted">
          {member.role}
        </span>
      </div>

      {canEditTheme && (
        <section className="mb-6 rounded-xl border border-card-border bg-card-background p-5 shadow-card">
          <h2 className="mb-1 text-sm font-semibold text-foreground">
            Avatar &amp; colors
          </h2>
          <p className="mb-4 text-sm text-foreground-muted">
            Pick {member.display_name}&apos;s look — a buddy and its colors,
            together.
          </p>
          <ThemePicker
            memberId={member.id}
            memberName={member.display_name}
            theme={member.theme}
          />
        </section>
      )}

      <section className="rounded-xl border border-card-border bg-card-background p-5 shadow-card">
        <h2 className="mb-1 text-sm font-semibold text-foreground">Allergies</h2>
        <p className="mb-4 text-sm text-foreground-muted">
          Recorded for the whole household to see — check here before sharing
          food.
        </p>
        <AllergyEditor
          memberId={member.id}
          memberName={member.display_name}
          allergies={allergies ?? []}
          canEdit={isAdult}
        />
      </section>

      <section className="mt-6 rounded-xl border border-card-border bg-card-background p-5 shadow-card">
        <h2 className="mb-1 text-sm font-semibold text-foreground">
          Likes &amp; dislikes
        </h2>
        <p className="mb-4 text-sm text-foreground-muted">
          What {member.display_name} likes (and doesn&apos;t) — favorites float
          to the front of their lunch builder.
        </p>
        <PreferenceEditor
          memberId={member.id}
          memberName={member.display_name}
          preferences={preferences}
          canEdit={isAdult || membership.id === member.id}
        />
      </section>
    </main>
  );

  if (!isAdult) {
    return body;
  }

  // Adults view profiles inside the shell (nav-cleanup slice 1) — chrome
  // only; the profile body and its member palette are identical either way.
  const readyCount = await countReadyPlans(supabase);
  return (
    <AdultShell
      householdName={household.name}
      userName={membership.display_name}
      readyCount={readyCount}
    >
      {body}
    </AdultShell>
  );
}
