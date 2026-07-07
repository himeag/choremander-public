import Link from "next/link";
import type { LunchCategory, Weekday } from "@/lib/supabase/queries";
import { foodEmoji, WEEKDAY_LABELS } from "@/lib/lunch-visuals";
import { memberTheme } from "@/lib/member-themes";

/**
 * A kid's view of a locked (processed) day (week-lock slice): the picks,
 * read-only — no tray, no picker, no writes. The picks stay visible all week
 * so the lunchbox gets packed right; only a grown-up's Clear week releases
 * the day. Adults never land here — they get the normal builder.
 */
export function LockedDayView({
  memberId,
  memberName,
  memberTheme: themeId,
  weekday,
  picks,
}: {
  memberId: string;
  memberName: string;
  memberTheme: string | null;
  weekday: Weekday;
  picks: { category: LunchCategory; name: string }[];
}) {
  const theme = memberTheme(themeId);

  return (
    <main
      className="market-pager mx-auto flex min-h-dvh max-w-2xl flex-col gap-5 px-4 py-6 sm:px-6"
      data-testid="builder-locked"
      data-member-theme={themeId ?? undefined}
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
            {WEEKDAY_LABELS[weekday].long}&apos;s lunch
          </h1>
          <p className="text-sm text-foreground-muted">
            {memberName}&apos;s picks, safe and sound.
          </p>
        </div>
        <Link
          href={`/lunches/build/${memberId}`}
          data-testid="back-link"
          className="ml-auto shrink-0 rounded-full border-2 border-card-border bg-card-background px-4 py-2 text-sm font-bold text-accent-primary transition-colors hover:border-accent-primary"
        >
          ← Week
        </Link>
      </header>

      <section className="rounded-[22px] border-[3px] border-card-border bg-(--mp-card) p-5">
        <ul className="flex flex-wrap gap-2">
          {picks.map((pick) => (
            <li
              key={pick.category}
              className="inline-flex items-center gap-2 rounded-full border-2 bg-card-background px-3.5 py-1.5 text-sm font-bold text-foreground"
              style={{ borderColor: `var(--lunch-${pick.category})` }}
            >
              <span aria-hidden>{foodEmoji(pick.name, pick.category)}</span>
              {pick.name}
            </li>
          ))}
        </ul>
      </section>

      <p className="rounded-2xl border-2 border-card-border bg-card-background px-4 py-3 text-sm font-bold text-foreground-muted">
        🛒 This lunch is on the grocery list — a grown-up can clear the week
        when it&apos;s done.
      </p>
    </main>
  );
}
