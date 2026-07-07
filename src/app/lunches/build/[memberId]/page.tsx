import Link from "next/link";
import { redirect } from "next/navigation";
import { requireHousehold } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import {
  getActiveLunches,
  summarizeMemberWeek,
  LUNCH_CATEGORIES,
  isLunchComplete,
  type MemberDay,
  type Weekday,
} from "@/lib/supabase/queries";
import { foodEmoji, WEEKDAY_LABELS } from "@/lib/lunch-visuals";
import { memberTheme } from "@/lib/member-themes";
import { WeekReadyCta } from "./week-ready-cta";

const SCHOOL_DAYS: readonly Weekday[] = ["mon", "tue", "wed", "thu", "fri"];
const WEEKEND: readonly Weekday[] = ["sat", "sun"];

const STATUS_LABEL: Record<MemberDay["status"], string> = {
  empty: "Tap to start",
  progress: "In progress",
  complete: "All set ✓",
};

/**
 * The week summary ("market pager" view 1): the member's seven days at a
 * glance, week progress over the school days, and the ready CTA — the same
 * action as the board's toggle, in its second home.
 */
export default async function WeekSummaryPage({
  params,
}: {
  params: Promise<{ memberId: string }>;
}) {
  const { memberId } = await params;
  const { membership } = await requireHousehold();

  // Only your own week, unless you're an adult (RLS enforces every write
  // regardless — this is the friendly front door).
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

  const lunches = await getActiveLunches(supabase);
  const memberLunches = lunches.filter((l) => l.member_id === memberId);
  const week = summarizeMemberWeek(memberLunches, memberId);

  // Progress counts Mon–Fri only (the design's /5); weekends never gate.
  const completeSchoolDays = SCHOOL_DAYS.filter(
    (d) => week[d].status === "complete",
  ).length;
  const hasReady = memberLunches.some((l) => l.status === "ready");
  const hasCompleteDraft = memberLunches.some(
    (l) => l.status === "draft" && isLunchComplete(l.items),
  );
  // Locked = on the grocery list (week-lock slice): the picks stay visible
  // all week; only an adult's Clear week releases the days.
  const hasLocked = memberLunches.some((l) => l.status === "processed");

  const theme = memberTheme(member.theme);

  return (
    <main
      className="market-pager mx-auto flex min-h-dvh max-w-4xl flex-col gap-5 px-4 py-6 sm:px-6"
      data-testid="builder-week"
      data-member-theme={member.theme ?? undefined}
    >
      <header className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-accent-primary/15 text-4xl"
        >
          {theme ? theme.avatar : "🧺"}
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {member.display_name}&apos;s lunch week
          </h1>
          <p className="text-sm text-foreground-muted">
            Tap a day to fill its lunchbox!
          </p>
        </div>
        {/* Role-shaped exit: /lunches would just bounce a kid back here. */}
        <Link
          href={membership.role === "adult" ? "/lunches" : "/"}
          data-testid="back-link"
          className="ml-auto shrink-0 rounded-full border-2 border-card-border bg-card-background px-4 py-2 text-sm font-bold text-accent-primary transition-colors hover:border-accent-primary"
        >
          {membership.role === "adult" ? "Household" : "Home"}
        </Link>
      </header>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 md:grid-cols-5">
        {SCHOOL_DAYS.map((weekday) => (
          <DayCard key={weekday} memberId={memberId} day={week[weekday]} />
        ))}
      </div>

      {/* The weekend pair — same anatomy, visually quieter (Mon–Sun is the
          shipped model; weekend-trip lunches are real). */}
      <div className="grid max-w-md grid-cols-2 gap-3.5">
        {WEEKEND.map((weekday) => (
          <DayCard
            key={weekday}
            memberId={memberId}
            day={week[weekday]}
            quiet
          />
        ))}
      </div>

      {hasLocked && (
        <p
          data-testid="builder-week-locked"
          className="rounded-2xl border-2 border-card-border bg-card-background px-4 py-3 text-sm font-bold text-foreground-muted"
        >
          🛒 Days with a cart are on the grocery list — a grown-up can clear
          the week when it&apos;s done.
        </p>
      )}

      <footer className="mt-2 flex flex-wrap items-center gap-4">
        <div
          data-testid="builder-week-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={5}
          aria-valuenow={completeSchoolDays}
          aria-label={`${completeSchoolDays} of 5 school-day lunches complete`}
          className="h-3 min-w-40 flex-1 overflow-hidden rounded-full bg-(--mp-slot-empty)"
        >
          <div
            className="h-full rounded-full bg-(--mp-complete) transition-[width]"
            style={{ width: `${(completeSchoolDays / 5) * 100}%` }}
          />
        </div>
        <WeekReadyCta
          memberId={memberId}
          hasReady={hasReady}
          hasCompleteDraft={hasCompleteDraft}
        />
      </footer>
    </main>
  );
}

function DayCard({
  memberId,
  day,
  quiet = false,
}: {
  memberId: string;
  day: MemberDay;
  quiet?: boolean;
}) {
  const border =
    day.status === "complete"
      ? "border-(--mp-complete-border)"
      : day.status === "progress"
        ? "border-(--mp-progress-border)"
        : "border-card-border";
  const statusColor =
    day.status === "complete"
      ? "text-(--mp-complete-text)"
      : day.status === "progress"
        ? "text-(--mp-progress-text)"
        : "text-foreground-muted";

  const picksByCategory = new Map(day.items.map((i) => [i.category, i]));
  const locked = day.lunchStatus === "processed";

  return (
    <Link
      href={`/lunches/build/${memberId}/${day.weekday}`}
      data-testid={`builder-day-card-${day.weekday}`}
      data-status={day.status}
      data-locked={locked || undefined}
      className={`flex flex-col gap-2 rounded-[22px] border-[3px] bg-(--mp-card) transition-all hover:-translate-y-0.5 hover:shadow-card active:scale-[.97] motion-reduce:transform-none ${border} ${
        quiet ? "p-3 opacity-80" : "p-4"
      }`}
    >
      <span className="flex items-center justify-between text-sm font-bold text-foreground">
        {WEEKDAY_LABELS[day.weekday].short}
        <span aria-hidden className="text-base">
          {locked
            ? "🛒"
            : day.status === "complete"
              ? "✅"
              : day.status === "progress"
                ? "✏️"
                : "➕"}
        </span>
      </span>
      <span className="flex gap-1">
        {LUNCH_CATEGORIES.map((category) => {
          const item = picksByCategory.get(category);
          return (
            <span
              key={category}
              aria-hidden
              className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-xs ${
                item
                  ? `bg-card-background ${item.pending ? "border-dashed" : ""}`
                  : "border-transparent bg-(--mp-slot-empty)"
              }`}
              style={
                item
                  ? { borderColor: `var(--lunch-${category})` }
                  : undefined
              }
            >
              {item ? foodEmoji(item.component_name, category) : ""}
            </span>
          );
        })}
      </span>
      <span className={`text-xs font-bold ${statusColor}`}>
        {locked
          ? "On the grocery list 🛒"
          : day.status === "progress"
            ? `In progress · ${day.filled}/5`
            : STATUS_LABEL[day.status]}
      </span>
    </Link>
  );
}
