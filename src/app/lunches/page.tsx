import Link from "next/link";
import { redirect } from "next/navigation";
import { requireHousehold } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import {
  getActiveLunches,
  getHouseholdMembers,
  getMeals,
  isLunchComplete,
  summarizeProteins,
  type Lunch,
  type ProteinUsage,
  type Weekday,
} from "@/lib/supabase/queries";
import { foodEmoji, WEEKDAY_LABELS } from "@/lib/lunch-visuals";
import { AdultShell } from "@/components/adult-shell";
import { MemberAvatar } from "@/components/member-avatar";
import { ClearLunchButton } from "./clear-lunch-button";
import { ClearWeekButton } from "./clear-week-button";
import { ReadyToggle } from "./ready-toggle";

const SCHOOL_DAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri"];

/**
 * /lunches renders by role (slice 13). Kids land on their own week summary —
 * their entire lunches experience. Adults get the shell's Household view:
 * every kid's week, the protein check, and the review CTA. A UX split, not a
 * permissions change: household-wide read and the shipped RLS edit rules are
 * untouched.
 */
export default async function LunchesPage() {
  const { household, membership } = await requireHousehold();

  if (membership.role !== "adult") {
    redirect(`/lunches/build/${membership.id}`);
  }

  const supabase = await createClient();
  const [members, lunches, meals] = await Promise.all([
    getHouseholdMembers(supabase),
    getActiveLunches(supabase),
    getMeals(supabase),
  ]);

  const kids = members.filter((m) => m.role === "kid");
  const activeMeals = meals.filter((m) => m.status !== "processed");
  const readyCount =
    lunches.filter((l) => l.status === "ready").length +
    activeMeals.filter((m) => m.status === "ready").length;
  // Locked = processed but not yet cleared: the kids' current week, on the
  // grocery list. Clear week (below) archives exactly these.
  const lockedCount = lunches.filter((l) => l.status === "processed").length;
  const proteins = summarizeProteins(lunches);
  const byMemberDay = new Map<string, Lunch>();
  for (const lunch of lunches) {
    byMemberDay.set(`${lunch.member_id}:${lunch.weekday}`, lunch);
  }

  // Mon–Fri always render; a weekend column joins only when a kid actually
  // has a lunch that day (the Mon–Sun model is untouched).
  const kidIds = new Set(kids.map((k) => k.id));
  const days: Weekday[] = [
    ...SCHOOL_DAYS,
    ...(["sat", "sun"] as const).filter((day) =>
      lunches.some((l) => l.weekday === day && kidIds.has(l.member_id)),
    ),
  ];

  return (
    <AdultShell
      active="lunches"
      householdName={household.name}
      userName={membership.display_name}
      readyCount={readyCount}
    >
      <main data-testid="lunches-household">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-(--ad-hairline) pb-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
              This week · relative plan
            </p>
            <h1 className="ad-serif mt-1 text-[32px] font-medium leading-tight">
              The household&apos;s week
            </h1>
          </div>
          <div className="text-right">
            <p className="ad-serif text-[32px] font-medium leading-none text-(--ad-green)">
              {readyCount}
            </p>
            <p className="text-xs text-(--ad-muted)">
              plan{readyCount === 1 ? "" : "s"} ready to shop
            </p>
          </div>
        </header>

        <section className="mb-8">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
              Kids&apos; lunches
            </h2>
            {lockedCount > 0 && <ClearWeekButton lockedCount={lockedCount} />}
          </div>
          {kids.length === 0 ? (
            <p className="text-sm text-(--ad-muted)">
              No kids in the household yet — add one from Family &amp; lists.
            </p>
          ) : (
            <div className="overflow-x-auto pb-1">
              <div className="min-w-[720px] space-y-2">
                <div
                  className="grid gap-2"
                  style={{
                    gridTemplateColumns: `186px repeat(${days.length}, 1fr)`,
                  }}
                >
                  <span aria-hidden />
                  {days.map((day) => (
                    <span
                      key={day}
                      className="text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)"
                    >
                      {WEEKDAY_LABELS[day].short}
                    </span>
                  ))}
                </div>
                {kids.map((kid) => (
                  <KidRow
                    key={kid.id}
                    kid={kid}
                    days={days}
                    byMemberDay={byMemberDay}
                    lunches={lunches}
                  />
                ))}
              </div>
            </div>
          )}
        </section>

        {/* The date-free meals strip: what the household plans to cook, no
            set day (the meal planner owns the list itself). */}
        {activeMeals.length > 0 && (
          <section data-testid="lunches-meals-strip" className="mb-8">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
              This week&apos;s meals · a few we eat for lunch or dinner — no
              set day
            </h2>
            <div className="flex flex-wrap gap-2">
              {activeMeals.map((meal) => (
                <Link
                  key={meal.id}
                  href="/meals"
                  className="inline-flex items-center gap-2 rounded-[9px] border border-(--ad-hairline) bg-(--ad-panel) px-3 py-1.5 text-[13px] text-(--ad-ink) transition-colors hover:border-(--ad-green)"
                >
                  <span aria-hidden>🍽️</span>
                  {meal.name}
                  <span className="text-[11px] uppercase tracking-[.06em] text-(--ad-muted)">
                    lunch or dinner
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="flex flex-col gap-4 lg:flex-row">
          <ProteinPanel proteins={proteins} />
          {readyCount > 0 && (
            <div className="flex w-full shrink-0 flex-col justify-between gap-3 rounded-[9px] bg-(--ad-green) p-5 text-white lg:w-[270px]">
              <p className="ad-serif text-xl leading-snug">
                {readyCount} plan{readyCount === 1 ? " is" : "s are"} ready for
                review
              </p>
              <Link
                href="/grocery"
                data-testid="lunches-review-cta"
                className="rounded-md bg-white/95 px-4 py-2 text-center text-sm font-semibold text-(--ad-green-strong) transition-opacity hover:opacity-90"
              >
                Review &amp; build grocery list →
              </Link>
            </div>
          )}
        </section>
      </main>
    </AdultShell>
  );
}

function KidRow({
  kid,
  days,
  byMemberDay,
  lunches,
}: {
  kid: { id: string; display_name: string; theme: string | null };
  days: Weekday[];
  byMemberDay: Map<string, Lunch>;
  lunches: Lunch[];
}) {
  const kidLunches = lunches.filter((l) => l.member_id === kid.id);
  const readyCount = kidLunches.filter((l) => l.status === "ready").length;
  const completeDraftCount = kidLunches.filter(
    (l) => l.status === "draft" && isLunchComplete(l.items),
  ).length;

  return (
    <div
      data-testid={`lunches-kid-${kid.id}`}
      className="grid items-start gap-2 border-t border-(--ad-hairline) pt-2"
      style={{ gridTemplateColumns: `186px repeat(${days.length}, 1fr)` }}
      data-member-theme={kid.theme ?? undefined}
    >
      <div className="flex flex-col gap-1 pr-2">
        <span className="flex items-center gap-2">
          <MemberAvatar theme={kid.theme} />
          <span className="min-w-0">
            <Link
              href={`/members/${kid.id}`}
              data-testid={`member-profile-link-${kid.id}`}
              className="block truncate text-sm font-semibold text-(--ad-ink) transition-colors hover:text-(--ad-green)"
            >
              {kid.display_name}
            </Link>
            <Link
              href={`/lunches/build/${kid.id}`}
              data-testid={`lunches-kid-open-${kid.id}`}
              className="text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted) transition-colors hover:text-(--ad-green)"
            >
              Open week →
            </Link>
          </span>
        </span>
        {(readyCount > 0 || completeDraftCount > 0) && (
          <ReadyToggle memberId={kid.id} hasReady={readyCount > 0} />
        )}
      </div>
      {days.map((day) => (
        <DayCell
          key={day}
          memberId={kid.id}
          weekday={day}
          lunch={byMemberDay.get(`${kid.id}:${day}`)}
        />
      ))}
    </div>
  );
}

/** One kid-day: protein-first summary + status sub; links into the builder
 *  (adults edit anyone's — RLS-backed). Draft cells keep the one-tap ✕. */
function DayCell({
  memberId,
  weekday,
  lunch,
}: {
  memberId: string;
  weekday: Weekday;
  lunch?: Lunch;
}) {
  const protein = lunch?.items.find((i) => i.category === "protein");
  const first = protein ?? lunch?.items[0];
  const complete = lunch ? isLunchComplete(lunch.items) : false;

  const stateClass = !lunch
    ? "border-(--ad-hairline) bg-(--ad-card) text-(--ad-faint)"
    : lunch.status === "processed"
      ? "border-(--ad-hairline) bg-(--ad-panel)"
      : lunch.status === "ready"
        ? "border-(--ad-green-border) bg-(--ad-green-soft)"
        : "border-(--ad-amber-border) bg-(--ad-amber-soft)";

  return (
    <div className="relative h-full">
      <Link
        href={`/lunches/build/${memberId}/${weekday}`}
        data-testid={`lunches-kid-cell-${memberId}-${weekday}`}
        aria-label={`${WEEKDAY_LABELS[weekday].long}: ${
          first ? first.component_name : "empty"
        }`}
        className={`flex h-full min-h-[52px] flex-col justify-between gap-1 rounded-[7px] border p-2 transition-colors hover:border-(--ad-green) ${stateClass}`}
      >
        <span className="text-[13px] leading-tight text-(--ad-ink)">
          {first ? (
            <>
              <span aria-hidden className="mr-1">
                {foodEmoji(first.component_name, first.category)}
              </span>
              {first.component_name}
            </>
          ) : (
            "—"
          )}
        </span>
        {lunch && (
          <span
            data-testid={`lunches-status-${lunch.id}`}
            className={`text-[10px] font-semibold uppercase tracking-[.09em] ${
              lunch.status === "processed"
                ? "text-(--ad-muted)"
                : lunch.status === "ready"
                  ? "text-(--ad-green)"
                  : "text-(--ad-amber)"
            }`}
          >
            {lunch.status === "processed"
              ? "🛒 On the list"
              : lunch.status === "ready"
                ? "Ready"
                : complete
                  ? "Complete"
                  : "Building…"}
          </span>
        )}
      </Link>
      {lunch && lunch.status === "draft" && (
        <ClearLunchButton lunchId={lunch.id} />
      )}
    </div>
  );
}

// The protein check (slice 7's nudge at the adult register): what proteins
// are in play across the kids' unprocessed lunches. A warm hint at ≥4
// distinct — never a rule, never a block; no option is ever disabled by this.
function ProteinPanel({ proteins }: { proteins: ProteinUsage[] }) {
  if (proteins.length === 0) return null;
  const fragmented = proteins.length >= 4;
  const top = proteins[0];

  return (
    <div
      data-testid="lunches-protein-strip"
      className="flex-1 rounded-[9px] bg-(--ad-panel) p-5"
    >
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
        Protein check · across the unprocessed lunches
      </p>
      <p className="ad-serif mb-3 text-lg leading-snug text-(--ad-ink)">
        {fragmented ? (
          <>
            {proteins.length} different proteins this week — could two lunches
            share one? (Totally fine if not!)
          </>
        ) : (
          <>
            {top.name} anchors {top.count} of the lunches this week — nicely
            consolidated.
          </>
        )}
      </p>
      <span className="flex flex-wrap gap-2">
        {proteins.map((p, index) => (
          <span
            key={p.componentId}
            className={`inline-flex items-center gap-1.5 rounded-[10px] border px-2.5 py-1 text-[13px] text-(--ad-ink) ${
              index === 0
                ? "border-(--ad-green-border) bg-(--ad-green-soft)"
                : p.count === 1
                  ? "border-(--ad-amber-border) bg-(--ad-amber-soft)"
                  : "border-(--ad-hairline) bg-(--ad-card)"
            }`}
          >
            <span aria-hidden>{foodEmoji(p.name, "protein")}</span>
            {p.name}
            <span
              className={`text-xs font-bold ${
                index === 0 ? "text-(--ad-green)" : "text-(--ad-muted)"
              }`}
            >
              ×{p.count}
            </span>
          </span>
        ))}
      </span>
    </div>
  );
}

