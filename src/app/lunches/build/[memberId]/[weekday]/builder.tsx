"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import Link from "next/link";
import {
  pickComponentAction,
  unpickComponentAction,
} from "@/lib/actions/lunches";
import { suggestComponentAction } from "@/lib/actions/suggestions";
import {
  LUNCH_CATEGORIES,
  REQUIRED_CATEGORIES,
  WEEKDAYS,
  type DayStatus,
  type LunchCategory,
  type LunchComponent,
  type Weekday,
} from "@/lib/supabase/queries";
import { CATEGORY_META, foodEmoji, WEEKDAY_LABELS } from "@/lib/lunch-visuals";
import { memberTheme, type MemberThemeId } from "@/lib/member-themes";
import { orderBuilderOptions } from "@/lib/builder-ordering";

// componentId is null while the slot holds a pending suggestion ("ask a
// grown-up", slice 10) — the suggested name fills the category until an
// adult approves (it becomes a normal pick) or rejects (the slot empties).
type Pick = { componentId: string | null; name: string; pending?: boolean };

export type InitialPicks = Partial<Record<LunchCategory, Pick>>;

type Picks = Record<LunchCategory, Pick | null>;

export type DeclinedSuggestion = { id: string; name: string };

const PAGE_SIZE = 4;

// Rejections already shown on this device (localStorage) — the declined
// notice explains once, not on every visit forever.
const DECLINED_SEEN_KEY = "choremander-declined-suggestions-seen";

function readSeenDeclinedIds(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(DECLINED_SEEN_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Hydration-safe "is this the client?" — localStorage can't be read during
// SSR or the hydration render, and setState-in-effect is a lint error, so the
// declined notice derives from this instead of a mounted flag.
const noopSubscribe = () => () => {};
function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}

/** The day opens at its first empty required category (spec), falling back
 *  to dessert (a complete-but-treatless day) and then protein. */
function firstOpenStep(picks: Picks): LunchCategory {
  return (
    REQUIRED_CATEGORIES.find((c) => !picks[c]) ??
    (picks.dessert ? LUNCH_CATEGORIES[0] : "dessert")
  );
}

/**
 * The "market pager" day builder (slice 12): day tabs up top, category chips
 * as step navigation, a pinned pick card beside a paged tile grid, and a
 * small celebration view when the day is finished. Every shipped write
 * guarantee carries over: picks save per-slot the moment they're tapped
 * through a FIFO queue — no submit button to lose work behind.
 */
export function Builder({
  memberId,
  memberName,
  memberTheme: memberThemeId = null,
  weekday,
  dayStatuses,
  options,
  initialPicks,
  sharedProteins = {},
  likes = [],
  dislikes = [],
  declinedSuggestions = [],
}: {
  memberId: string;
  memberName: string;
  /** The member's avatar+palette pair (slice 8); null = default look. */
  memberTheme?: MemberThemeId | null;
  weekday: Weekday;
  /** Server-computed week statuses for the day tabs + review routing. */
  dayStatuses: Record<Weekday, DayStatus>;
  options: LunchComponent[];
  initialPicks: InitialPicks;
  /** protein componentId → the household member who already picked it. */
  sharedProteins?: Record<string, string>;
  /** The building member's own preference foods (matched by name). */
  likes?: string[];
  dislikes?: string[];
  /** This member's recently rejected asks — shown gently, once. */
  declinedSuggestions?: DeclinedSuggestion[];
}) {
  const [picks, setPicks] = useState<Picks>(() => {
    const initial = {} as Picks;
    for (const category of LUNCH_CATEGORIES) {
      initial[category] = initialPicks[category] ?? null;
    }
    return initial;
  });
  const [step, setStep] = useState<LunchCategory>(() => {
    const initial = {} as Picks;
    for (const category of LUNCH_CATEGORIES) {
      initial[category] = initialPicks[category] ?? null;
    }
    return firstOpenStep(initial);
  });
  const [page, setPage] = useState(0);
  const [review, setReview] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [poppedId, setPoppedId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  // Server calls run FIFO: rapid taps must reach the database in tap order,
  // or an earlier pick's write can land after (and silently clobber) a later
  // one. Optimistic UI stays instant; only the persistence is queued.
  // pendingSends is exposed as data-pending on the chips row — an honest
  // "still saving" signal for tests and future UI.
  const sendQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [pendingSends, setPendingSends] = useState(0);
  function enqueue<T extends object>(send: () => Promise<T>): Promise<T> {
    setPendingSends((n) => n + 1);
    // A thrown fetch (offline, 500) normalizes to the actions' error shape,
    // so the callers' one failure path covers both — nothing rejects inside
    // a transition.
    const attempt = () =>
      send().catch(
        () => ({ error: "Hiccup while saving — try that again?" }) as T,
      );
    // One in-queue retry: a transient fetch hiccup (server under load)
    // shouldn't cost a kid their pick. Real rejections fail twice the same
    // way. Retrying inside the queued task preserves FIFO order.
    const settle = () =>
      attempt()
        .then((result) => ("error" in result ? attempt() : result))
        .finally(() => setPendingSends((n) => n - 1));
    const next = sendQueue.current.then(settle, settle);
    sendQueue.current = next;
    return next;
  }

  const complete = REQUIRED_CATEGORIES.every((c) => picks[c] !== null);
  const filledCount = LUNCH_CATEGORIES.filter((c) => picks[c]).length;

  // Shared-protein nudge + preference ordering: shared-by-another floats
  // first, then liked, then neutral, dislikes sink last (badges below).
  // Ordering only — every option stays pickable, across every page.
  const stepOptions = useMemo(
    () =>
      orderBuilderOptions(
        options.filter((o) => o.category === step),
        { sharedProteins, likes, dislikes },
      ),
    [options, step, sharedProteins, likes, dislikes],
  );
  const pageCount = Math.max(1, Math.ceil(stepOptions.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);

  function showStep(category: LunchCategory) {
    setStep(category);
    setPage(0);
    setReview(false);
  }

  function pick(component: LunchComponent) {
    const previous = picks[component.category];

    // Tapping the tile you already picked takes it back out.
    if (previous?.componentId === component.id) {
      unpick(component, previous);
      return;
    }

    setPicks((p) => ({
      ...p,
      [component.category]: {
        componentId: component.id,
        name: component.name,
      },
    }));
    setPoppedId(component.id);
    setError(null);
    setAnnouncement(`${component.name} is in the lunchbox!`);

    // enqueue OUTSIDE the transition: React sequences async-transition
    // callbacks, so enqueueing inside would defer the actual server call
    // (and the pending counter) until every earlier transition finished —
    // a reload in that window silently loses the queued write.
    const settled = enqueue(() =>
      pickComponentAction({
        memberId,
        weekday,
        category: component.category,
        componentId: component.id,
      }),
    );
    startTransition(async () => {
      const result = await settled;
      if ("error" in result) {
        // Revert only if this pick still owns the slot — a newer pick's
        // optimistic value must never be clobbered by an older failure.
        setPicks((p) =>
          p[component.category]?.componentId === component.id
            ? { ...p, [component.category]: previous ?? null }
            : p,
        );
        setError(result.error);
        setAnnouncement("");
      }
    });
  }

  function unpick(component: LunchComponent, previous: Pick) {
    setPicks((p) => ({ ...p, [component.category]: null }));
    setError(null);
    setAnnouncement(`${component.name} is out of the lunchbox.`);

    const settled = enqueue(() =>
      unpickComponentAction({
        memberId,
        weekday,
        category: component.category,
      }),
    );
    startTransition(async () => {
      const result = await settled;
      if ("error" in result) {
        // Restore only if the slot is still empty — don't clobber a newer pick.
        setPicks((p) =>
          p[component.category] === null
            ? { ...p, [component.category]: previous }
            : p,
        );
        setError(result.error);
        setAnnouncement("");
      }
    });
  }

  function suggest(name: string) {
    const category = step;
    const previous = picks[category];

    setPicks((p) => ({
      ...p,
      [category]: { componentId: null, name, pending: true },
    }));
    setError(null);
    setAnnouncement(`Asked a grown-up for ${name}!`);

    // Same FIFO queue as picks, so a suggest-then-replace can't resurrect
    // the provisional pick (the replace always lands after).
    const settled = enqueue(() =>
      suggestComponentAction({ memberId, weekday, category, name }),
    );
    startTransition(async () => {
      const result = await settled;
      if ("error" in result) {
        // Revert only if this suggestion still owns the slot.
        setPicks((p) =>
          p[category]?.pending && p[category]?.name === name
            ? { ...p, [category]: previous ?? null }
            : p,
        );
        setError(result.error);
        setAnnouncement("");
      }
    });
  }

  // The declined notice: rejections not yet shown on this device, surfaced
  // once and remembered. A grown-up's decision, never an error — this stays
  // apart from builder-error, which is reserved for write failures.
  const hydrated = useHydrated();
  const [declinedDismissed, setDeclinedDismissed] = useState(false);
  const declinedFresh = useMemo(() => {
    if (!hydrated || declinedSuggestions.length === 0) return [];
    const seen = readSeenDeclinedIds();
    return declinedSuggestions.filter((s) => !seen.includes(s.id));
  }, [hydrated, declinedSuggestions]);
  useEffect(() => {
    // Remember what's been shown (external write only; the notice itself
    // stays up until dismissed or the next visit).
    if (declinedFresh.length === 0) return;
    const seen = new Set([
      ...readSeenDeclinedIds(),
      ...declinedFresh.map((s) => s.id),
    ]);
    localStorage.setItem(
      DECLINED_SEEN_KEY,
      JSON.stringify([...seen].slice(-50)),
    );
  }, [declinedFresh]);
  const declinedNames = declinedDismissed
    ? []
    : declinedFresh.map((s) => s.name);

  // The current day's tab dot tracks live picks; other days are server truth.
  const liveStatuses: Record<Weekday, DayStatus> = {
    ...dayStatuses,
    [weekday]: complete ? "complete" : filledCount > 0 ? "progress" : "empty",
  };

  // The review view's "Next: {day}" — the next not-complete day after this
  // one, wrapping the week; null when every day is planned.
  const start = WEEKDAYS.indexOf(weekday);
  const nextIncompleteDay =
    WEEKDAYS.map(
      (_, offset) => WEEKDAYS[(start + offset + 1) % WEEKDAYS.length],
    ).find((day) => liveStatuses[day] !== "complete") ?? null;

  const stepIndex = LUNCH_CATEGORIES.indexOf(step);
  const stepRequired = (REQUIRED_CATEGORIES as readonly string[]).includes(
    step,
  );
  const nextBlocked = stepRequired && !picks[step];
  const lastStep = stepIndex === LUNCH_CATEGORIES.length - 1;

  function advance() {
    if (nextBlocked) return;
    if (lastStep) {
      // Finishing without a dessert pick IS the skip — no separate control.
      setReview(true);
      setAnnouncement(
        `${WEEKDAY_LABELS[weekday].long}'s lunch is packed!`,
      );
    } else {
      setStep(LUNCH_CATEGORIES[stepIndex + 1]);
      setPage(0);
    }
  }

  const theme = memberTheme(memberThemeId);
  const currentPick = picks[step];

  const DOT_COLOR: Record<DayStatus, string> = {
    complete: "var(--mp-complete)",
    progress: "var(--mp-progress-icon)",
    empty: "var(--mp-ring)",
  };

  return (
    <main
      className="market-pager mx-auto flex min-h-dvh max-w-4xl flex-col px-0 pb-8 sm:px-4 sm:py-4"
      data-member-theme={memberThemeId ?? undefined}
    >
      {/* Top bar: ← Week · day tabs + heading · avatar */}
      <header className="flex flex-wrap items-center gap-3 rounded-b-3xl bg-(--mp-topbar) px-4 py-4 sm:rounded-3xl sm:px-7">
        <Link
          href={`/lunches/build/${memberId}`}
          className="shrink-0 rounded-[20px] border-[3px] border-(--mp-ring) bg-card-background px-3.5 py-1.5 text-sm font-bold text-accent-primary transition-colors hover:border-accent-primary"
        >
          ← Week
        </Link>
        <div className="order-last flex w-full flex-col items-center gap-1.5 sm:order-none sm:w-auto sm:flex-1">
          <nav aria-label="Days" className="flex max-w-full gap-1 overflow-x-auto">
            {WEEKDAYS.map((day) => {
              const status = liveStatuses[day];
              const active = day === weekday;
              return (
                <Link
                  key={day}
                  href={`/lunches/build/${memberId}/${day}`}
                  aria-current={active ? "page" : undefined}
                  data-testid={`builder-day-tab-${day}`}
                  data-status={status}
                  className={`flex shrink-0 items-center gap-1.5 rounded-2xl px-2.5 py-1 text-xs font-bold transition-colors ${
                    active
                      ? "bg-accent-primary text-background"
                      : "bg-card-background text-foreground hover:text-accent-primary"
                  } ${day === "sat" || day === "sun" ? "opacity-75" : ""}`}
                >
                  {WEEKDAY_LABELS[day].short}
                  <span
                    aria-hidden
                    className="h-[9px] w-[9px] rounded-full"
                    style={{ backgroundColor: DOT_COLOR[status] }}
                  />
                </Link>
              );
            })}
          </nav>
          <h1 className="text-base font-extrabold tracking-tight text-foreground">
            {WEEKDAY_LABELS[weekday].long}&apos;s lunch
          </h1>
        </div>
        <span
          aria-hidden
          key={complete ? "complete" : (poppedId ?? "hello")}
          className={`ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-primary/15 text-2xl sm:ml-0 ${
            complete ? "lunch-celebrate" : poppedId ? "lunch-pop" : "theme-wave"
          }`}
          title={memberName}
        >
          {theme ? theme.avatar : "🧒"}
        </span>
      </header>

      {/* Category chips = step navigation. The row carries the builder-tray
          contract: data-pending write count + per-slot aria-labels. */}
      <div
        data-testid="builder-tray"
        data-pending={pendingSends}
        className="flex justify-center gap-2 px-4 pb-1 pt-4 sm:gap-4 sm:px-7"
      >
        {LUNCH_CATEGORIES.map((category) => {
          const picked = picks[category];
          const isCurrent = category === step && !review;
          return (
            <button
              key={category}
              type="button"
              onClick={() => showStep(category)}
              aria-current={isCurrent}
              data-testid={`builder-chip-${category}`}
              aria-label={`${CATEGORY_META[category].label}${
                picked
                  ? `: ${picked.name}${picked.pending ? " (waiting for a grown-up)" : ""}`
                  : ": empty"
              }`}
              className={`flex flex-col items-center gap-1 ${
                isCurrent || picked ? "" : "opacity-45"
              }`}
            >
              <span
                className={`relative flex h-11 w-11 items-center justify-center rounded-full border-[3px] bg-card-background text-2xl ${
                  picked?.pending ? "border-dashed" : ""
                } ${picked ? "lunch-drop-in" : ""}`}
                style={{
                  borderColor: picked
                    ? `var(--lunch-${category})`
                    : isCurrent
                      ? "var(--mp-ring)"
                      : "transparent",
                }}
              >
                {picked ? foodEmoji(picked.name, category) : ""}
                {picked?.pending && (
                  <span
                    data-testid="builder-pending-tag"
                    className="absolute -right-2 -top-2 animate-pulse rounded-full bg-(--mp-topbar) px-0.5 text-xs motion-reduce:animate-none"
                  >
                    <span aria-hidden>💭</span>
                    <span className="sr-only">waiting for a grown-up</span>
                  </span>
                )}
              </span>
              <span
                className={`text-[11px] font-bold ${
                  isCurrent ? "text-foreground" : "text-foreground-muted"
                }`}
              >
                {CATEGORY_META[category].label.split(" ")[0]}
              </span>
            </button>
          );
        })}
      </div>

      {/* A grown-up said not this time — gentle, shown once, never an error. */}
      {declinedNames.length > 0 && (
        <div
          data-testid="builder-suggestion-declined"
          className="mx-4 mt-3 flex items-start justify-between gap-3 rounded-2xl border-2 border-card-border bg-(--mp-card) p-3 text-sm text-foreground sm:mx-7"
        >
          <p>
            <span aria-hidden>💛</span> A grown-up peeked at your idea
            {declinedNames.length > 1 ? "s" : ""} —{" "}
            <strong>{declinedNames.join(", ")}</strong>{" "}
            {declinedNames.length > 1 ? "aren't" : "isn't"} going in the box
            this time. Pick something else yummy!
          </p>
          <button
            type="button"
            onClick={() => setDeclinedDismissed(true)}
            aria-label="Okay, got it"
            className="shrink-0 rounded-full px-2 text-foreground-muted transition-colors hover:text-foreground"
          >
            ✕
          </button>
        </div>
      )}

      {error && (
        <p
          role="alert"
          data-testid="builder-error"
          className="mx-4 mt-3 text-sm text-error sm:mx-7"
        >
          {error}
        </p>
      )}

      {review ? (
        <DayReview
          memberId={memberId}
          weekday={weekday}
          picks={picks}
          nextIncompleteDay={nextIncompleteDay}
          onChange={() => setReview(false)}
        />
      ) : (
        <section className="flex flex-1 flex-col gap-4 px-4 pt-4 sm:px-7">
          <h2 className="text-2xl font-bold text-foreground">
            Choose your {CATEGORY_META[step].pickerLabel}
            {step === "dessert" && (
              <span className="ml-2 text-sm font-normal text-foreground-muted">
                (only if you want!)
              </span>
            )}
          </h2>

          <div className="flex flex-col gap-4 md:flex-row">
            {/* The pinned pick card — this slot's current answer. */}
            <div
              data-testid="builder-pick-card"
              className={`flex min-h-40 w-full shrink-0 flex-col items-center justify-center gap-1.5 rounded-3xl border-[3px] border-dashed p-4 text-center md:w-[168px] ${
                currentPick
                  ? "bg-card-background"
                  : "bg-(--mp-card) text-foreground-muted"
              }`}
              style={{
                borderColor: currentPick
                  ? `var(--lunch-${step})`
                  : "var(--mp-ring)",
              }}
            >
              {currentPick ? (
                <>
                  <span aria-hidden className="text-6xl">
                    {foodEmoji(currentPick.name, step)}
                  </span>
                  <span className="text-sm font-bold text-foreground">
                    {currentPick.name}
                  </span>
                  <span
                    className="text-[11px] font-bold uppercase tracking-[.06em]"
                    style={{ color: `var(--lunch-${step})` }}
                  >
                    {currentPick.pending
                      ? "waiting for a grown-up"
                      : CATEGORY_META[step].label}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-lg font-bold">Nothing yet!</span>
                  <span className="text-[11px] font-bold uppercase tracking-[.06em]">
                    Pick one →
                  </span>
                </>
              )}
            </div>

            {/* The market pager: ◀ · up to 4 tiles per page · ▶. Every tile
                stays in the DOM (hidden off-page) — paging never drops an
                option. */}
            <div className="flex min-w-0 flex-1 items-stretch gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setPage(Math.max(0, currentPage - 1))}
                disabled={currentPage === 0}
                aria-label="Previous page"
                data-testid="builder-pager-prev"
                className="w-10 shrink-0 rounded-2xl border-2 border-card-border text-lg font-bold text-foreground transition-colors hover:border-accent-primary disabled:opacity-30 sm:w-12"
              >
                ◀
              </button>
              <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
                {stepOptions.map(
                  ({ component: option, sharedBy, liked, disliked }, index) => {
                    const isPicked =
                      picks[option.category]?.componentId === option.id;
                    const onPage =
                      Math.floor(index / PAGE_SIZE) === currentPage;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        hidden={!onPage}
                        onClick={() => pick(option)}
                        aria-pressed={isPicked}
                        data-testid={`builder-option-${option.id}`}
                        data-name={option.name}
                        className={`relative flex min-h-28 flex-col items-center justify-center gap-2 rounded-[20px] border-[3px] bg-card-background p-3 text-center transition-transform hover:-translate-y-1 active:scale-95 motion-reduce:transform-none ${
                          poppedId === option.id ? "lunch-pop" : ""
                        } ${
                          // A quiet de-emphasis, no label — disliked options
                          // recede but stay fully pickable.
                          disliked && !isPicked ? "opacity-60 saturate-50" : ""
                        }`}
                        style={{
                          borderColor: isPicked
                            ? `var(--lunch-${option.category})`
                            : "transparent",
                        }}
                      >
                        {/* A warm peer nudge — a sibling picked this too. */}
                        {sharedBy && (
                          <span
                            data-testid="builder-shared-badge"
                            className="absolute -top-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-accent-primary px-2 py-0.5 text-[10px] font-bold text-background shadow-card"
                          >
                            {sharedBy} picked this too! ✨
                          </span>
                        )}
                        {/* A gentle "yum" — one of their recorded likes. */}
                        {liked && (
                          <span
                            data-testid="builder-liked-badge"
                            className="absolute -right-1.5 -top-1.5 rounded-full bg-card-background px-1 text-sm shadow-card"
                          >
                            <span aria-hidden>💛</span>
                            <span className="sr-only">You like this!</span>
                          </span>
                        )}
                        <span aria-hidden className="text-4xl">
                          {foodEmoji(option.name, option.category)}
                        </span>
                        <span className="text-sm font-bold leading-tight text-foreground">
                          {option.name}
                        </span>
                        {isPicked && (
                          <span
                            className="text-[10px] font-bold"
                            style={{ color: `var(--lunch-${option.category})` }}
                          >
                            In the box! Tap to take out
                          </span>
                        )}
                      </button>
                    );
                  },
                )}
              </div>
              <button
                type="button"
                onClick={() => setPage(Math.min(pageCount - 1, currentPage + 1))}
                disabled={currentPage >= pageCount - 1}
                aria-label="Next page"
                data-testid="builder-pager-next"
                className="w-10 shrink-0 rounded-2xl border-2 border-card-border text-lg font-bold text-foreground transition-colors hover:border-accent-primary disabled:opacity-30 sm:w-12"
              >
                ▶
              </button>
            </div>
          </div>

          {/* Page dots, under the tiles. */}
          {pageCount > 1 && (
            <div className="flex justify-center gap-1.5 md:pl-[184px]">
              {Array.from({ length: pageCount }, (_, n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  aria-label={`Page ${n + 1}`}
                  aria-current={n === currentPage}
                  data-testid={`builder-pager-dot-${n}`}
                  className={`h-3 rounded-full transition-all ${
                    n === currentPage
                      ? "w-[30px] bg-accent-primary"
                      : "w-3 bg-(--mp-ring)"
                  }`}
                />
              ))}
            </div>
          )}

          {/* Nav row: ask a grown-up · Next / Finish. */}
          <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
            <div className="min-w-0 flex-1">
              <SuggestBox key={`${weekday}-${step}`} step={step} onSuggest={suggest} />
            </div>
            <button
              type="button"
              onClick={advance}
              disabled={nextBlocked}
              data-testid="builder-next"
              className="shrink-0 rounded-[28px] bg-accent-primary px-10 py-3 text-base font-bold text-background transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {lastStep ? "Finish 🎀" : "Next →"}
            </button>
          </div>
        </section>
      )}

      {/* Screen-reader announcements for each pick. */}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </main>
  );
}

/** The day-review celebration: summary chips + onward routing. */
function DayReview({
  memberId,
  weekday,
  picks,
  nextIncompleteDay,
  onChange,
}: {
  memberId: string;
  weekday: Weekday;
  picks: Picks;
  nextIncompleteDay: Weekday | null;
  onChange: () => void;
}) {
  const pickedCategories = LUNCH_CATEGORIES.filter((c) => picks[c]);
  return (
    <section
      data-testid="builder-review"
      className="flex flex-1 flex-col items-center gap-5 px-4 pt-7 text-center sm:px-7"
    >
      <h2 className="lunch-pop text-[26px] font-bold text-foreground">
        {WEEKDAY_LABELS[weekday].long}&apos;s lunch is packed!{" "}
        <span aria-hidden>🎉</span>
      </h2>

      <ul className="flex flex-wrap justify-center gap-2.5">
        {pickedCategories.map((category) => {
          const pick = picks[category]!;
          return (
            <li
              key={category}
              className="flex items-center gap-2.5 rounded-2xl bg-card-background px-4 py-2.5 shadow-card"
            >
              <span aria-hidden className="text-[38px]">
                {foodEmoji(pick.name, category)}
              </span>
              <span className="text-left">
                <span className="block text-sm font-bold text-foreground">
                  {pick.name}
                </span>
                <span
                  className="block text-[10px] font-bold uppercase tracking-[.06em]"
                  style={{ color: `var(--lunch-${category})` }}
                >
                  {CATEGORY_META[category].label}
                  {pick.pending ? " · waiting" : ""}
                </span>
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
        <button
          type="button"
          onClick={onChange}
          className="text-sm font-bold text-foreground-muted underline underline-offset-4 transition-colors hover:text-foreground"
        >
          change something
        </button>
        <Link
          href={`/lunches/build/${memberId}`}
          className="rounded-[28px] border-[3px] border-(--mp-ring) bg-card-background px-6 py-2.5 text-sm font-bold text-accent-primary transition-colors hover:border-accent-primary"
        >
          Back to my week
        </Link>
        {nextIncompleteDay ? (
          <Link
            href={`/lunches/build/${memberId}/${nextIncompleteDay}`}
            data-testid="builder-review-next-day"
            className="rounded-[28px] bg-accent-primary px-6 py-2.5 text-sm font-bold text-background transition-opacity hover:opacity-90"
          >
            Next: {WEEKDAY_LABELS[nextIncompleteDay].long} →
          </Link>
        ) : (
          <span className="rounded-[28px] border-[3px] border-(--mp-complete) bg-(--mp-complete)/15 px-6 py-2.5 text-sm font-bold text-(--mp-complete-text)">
            Every day is planned! <span aria-hidden>🌈</span>
          </span>
        )}
      </div>
    </section>
  );
}

/** "Ask a grown-up for a new {category}" — the ask lands in the box right
 *  away as a pending pick — asking, not adding. Resets on category/day. */
function SuggestBox({
  step,
  onSuggest,
}: {
  step: LunchCategory;
  onSuggest: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="builder-suggest"
        className="flex items-center gap-2 rounded-2xl border-2 border-dashed border-card-border px-4 py-2.5 text-sm font-bold text-foreground-muted transition-colors hover:text-foreground"
      >
        <span aria-hidden className="text-xl">
          💭
        </span>
        Ask a grown-up for a new {CATEGORY_META[step].pickerLabel}
      </button>
    );
  }

  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return;
        onSuggest(trimmed);
        setName("");
        setOpen(false);
      }}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={80}
        autoFocus
        placeholder="What should we ask for?"
        data-testid="builder-suggest-name"
        className="min-w-0 flex-1 rounded-[18px] border-2 border-accent-primary bg-card-background px-4 py-2.5 text-sm font-bold text-foreground outline-none placeholder:font-normal"
      />
      <button
        type="submit"
        disabled={name.trim().length === 0}
        data-testid="builder-suggest-submit"
        className="shrink-0 rounded-[18px] bg-accent-primary px-5 py-2.5 text-sm font-bold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        Ask!
      </button>
    </form>
  );
}
