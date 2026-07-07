import { redirect } from "next/navigation";
import { requireHousehold } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import {
  getActiveLunches,
  getHouseholdMembers,
  getLunchComponents,
  getMemberPreferences,
  summarizeMemberWeek,
  summarizeProteins,
  WEEKDAYS,
  type LunchCategory,
  type Weekday,
} from "@/lib/supabase/queries";
import { Builder, type InitialPicks } from "./builder";
import { LockedDayView } from "./locked-day";

type LunchWithItems = {
  id: string;
  status: string;
  lunch_items: {
    category: LunchCategory;
    component_id: string | null;
    suggestion_id: string | null;
    component_suggestions: { name: string } | null;
  }[];
};

export default async function BuildLunchPage({
  params,
}: {
  params: Promise<{ memberId: string; weekday: string }>;
}) {
  const { memberId, weekday } = await params;
  const { membership } = await requireHousehold();

  if (!WEEKDAYS.includes(weekday as Weekday)) {
    redirect("/lunches");
  }
  // Only your own lunch, unless you're an adult. (RLS enforces this on every
  // write regardless — this is just the friendly front door.)
  if (membership.role !== "adult" && membership.id !== memberId) {
    redirect("/lunches");
  }

  const supabase = await createClient();

  const { data: member } = await supabase
    .from("household_members")
    .select("id, display_name, theme")
    .eq("id", memberId)
    .maybeSingle();
  if (!member) {
    redirect("/lunches");
  }

  const { data: lunchRow } = await supabase
    .from("lunches")
    .select(
      "id, status, lunch_items (category, component_id, suggestion_id, component_suggestions (name))",
    )
    .eq("member_id", memberId)
    .eq("weekday", weekday)
    .is("archived_at", null)
    .maybeSingle();
  const lunch = lunchRow as unknown as LunchWithItems | null;

  // Ready lunches don't open in the builder — back to the week summary
  // (un-ready first). A processed (locked) day splits by role below: kids
  // get the read-only view, adults get the builder (RLS admits their pick
  // fixes on the locked week).
  if (lunch && lunch.status === "ready") {
    redirect(`/lunches/build/${memberId}`);
  }

  const components = await getLunchComponents(supabase);
  const options = components.filter((c) => c.active);

  if (lunch && lunch.status === "processed" && membership.role !== "adult") {
    return (
      <LockedDayView
        memberId={memberId}
        memberName={member.display_name}
        memberTheme={member.theme}
        weekday={weekday as Weekday}
        picks={lunch.lunch_items.map((item) => ({
          category: item.category,
          name:
            components.find((c) => c.id === item.component_id)?.name ??
            item.component_suggestions?.name ??
            "Something new",
        }))}
      />
    );
  }

  // Shared-protein nudge (slice 7): proteins another household member already
  // has in an unprocessed lunch float to the front of the picker with a warm
  // "{name} picked this too!" badge. Reuse is the easy path — but every option
  // stays equally pickable; this is ordering + a badge, nothing more.
  // Preference-aware ordering (slice 9): the building member's own likes
  // float (with a heart), dislikes sink (quietly). Ordering only — the
  // tiering itself lives in orderBuilderOptions, inside the Builder.
  const [activeLunches, members, preferences] = await Promise.all([
    getActiveLunches(supabase),
    getHouseholdMembers(supabase),
    getMemberPreferences(supabase, memberId),
  ]);
  const nameById = new Map(members.map((m) => [m.id, m.display_name]));
  const sharedProteins: Record<string, string> = {};
  for (const protein of summarizeProteins(activeLunches)) {
    // Name a member other than the one being built for — "you picked this too"
    // reads oddly. A kid's own repeats show on the board strip instead.
    const other = protein.memberIds.find((id) => id !== memberId);
    if (other) {
      sharedProteins[protein.componentId] = nameById.get(other) ?? "Someone";
    }
  }

  // The whole week's day statuses drive the top-bar day tabs and the review
  // view's "Next: {day}" routing (slice 12).
  const week = summarizeMemberWeek(
    activeLunches.filter((l) => l.member_id === memberId),
    memberId,
  );
  const dayStatuses = Object.fromEntries(
    WEEKDAYS.map((d) => [d, week[d].status]),
  ) as Record<Weekday, "empty" | "progress" | "complete">;

  const initialPicks: InitialPicks = {};
  for (const item of lunch?.lunch_items ?? []) {
    if (item.suggestion_id) {
      // A pending "ask a grown-up" fills its slot until an adult decides.
      initialPicks[item.category] = {
        componentId: null,
        name: item.component_suggestions?.name ?? "Something new",
        pending: true,
      };
      continue;
    }
    const component = components.find((c) => c.id === item.component_id);
    if (component) {
      initialPicks[item.category] = {
        componentId: component.id,
        name: component.name,
      };
    }
  }

  // Recently declined asks by this member — the builder explains each once
  // (a device-local seen list keeps it from nagging).
  const { data: declinedRows } = await supabase
    .from("component_suggestions")
    .select("id, name")
    .eq("member_id", memberId)
    .eq("status", "rejected")
    .order("resolved_at", { ascending: false })
    .limit(5);

  return (
    <Builder
      memberId={memberId}
      memberName={member.display_name}
      memberTheme={member.theme}
      weekday={weekday as Weekday}
      dayStatuses={dayStatuses}
      options={options}
      initialPicks={initialPicks}
      sharedProteins={sharedProteins}
      likes={preferences.filter((p) => p.kind === "like").map((p) => p.food)}
      dislikes={preferences
        .filter((p) => p.kind === "dislike")
        .map((p) => p.food)}
      declinedSuggestions={declinedRows ?? []}
    />
  );
}
