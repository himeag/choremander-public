"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { confirmReviewAction } from "@/lib/actions/grocery-review";
import { buildProposals, proposalKey } from "@/lib/grocery-review";
import type { Lunch, Meal } from "@/lib/supabase/queries";
import { foodEmoji, WEEKDAY_LABELS } from "@/lib/lunch-visuals";

/**
 * The adult's review checklist. Proposals derive from props (so a refresh
 * after a pantry edit recomputes tags and defaults) with the adult's own
 * toggles held as overrides on top — their choices survive a recompute.
 * Ready meals settle alongside the lunches; name-only meals propose no
 * components, so their groceries are typed in (tagged `meal`). Nothing is
 * written until the single confirm, which settles atomically.
 */
export function ReviewForm({
  readyLunches,
  readyMeals = [],
  memberNames,
  pantryNames,
  onCreated,
}: {
  readyLunches: Lunch[];
  readyMeals?: Meal[];
  memberNames: Record<string, string>;
  pantryNames: string[];
  /** Called after a successful confirm — the column flips to "created". */
  onCreated: (processed: number) => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [manualItems, setManualItems] = useState<string[]>([]);
  const [manualDraft, setManualDraft] = useState("");
  const [mealItems, setMealItems] = useState<string[]>([]);
  const [mealDraft, setMealDraft] = useState("");

  const proposals = useMemo(
    () => buildProposals(readyLunches, pantryNames),
    [readyLunches, pantryNames],
  );

  const isChecked = (key: string, inPantry: boolean) =>
    overrides[key] ?? !inPantry;

  const checkedNames = proposals
    .filter((p) => isChecked(proposalKey(p.name), p.inPantry))
    .map((p) => p.name);
  const itemCount = checkedNames.length + mealItems.length + manualItems.length;
  const planCount = readyLunches.length + readyMeals.length;

  function addManualItem() {
    const name = manualDraft.trim();
    if (!name) {
      return;
    }
    setManualItems((items) => [...items, name]);
    setManualDraft("");
  }

  function addMealItem() {
    const name = mealDraft.trim();
    if (!name) {
      return;
    }
    setMealItems((items) => [...items, name]);
    setMealDraft("");
  }

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      const result = await confirmReviewAction({
        lunchIds: readyLunches.map((l) => l.id),
        mealIds: readyMeals.map((m) => m.id),
        lunchItemNames: checkedNames,
        mealItemNames: mealItems,
        adhocItemNames: manualItems,
      });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      // The review lives beside the list now: no navigation — flip to the
      // created panel and let the refreshed list show the new rows.
      onCreated(result.processed);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-2 text-sm font-semibold text-foreground">
          Being settled
        </h2>
        <ul data-testid="review-ready-list" className="space-y-1.5">
          {readyLunches.map((lunch) => (
            <li
              key={lunch.id}
              data-testid={`review-ready-lunch-${lunch.id}`}
              className="rounded-xl border border-card-border bg-card-background px-3 py-2 text-sm shadow-card"
            >
              <span className="font-semibold text-foreground">
                {memberNames[lunch.member_id] ?? "Someone"} ·{" "}
                {WEEKDAY_LABELS[lunch.weekday]?.long ?? lunch.weekday}
              </span>{" "}
              <span className="text-foreground-muted">
                {lunch.items.map((i) => i.component_name).join(", ")}
              </span>
            </li>
          ))}
        </ul>

        {readyMeals.length > 0 && (
          <ul data-testid="review-ready-meals" className="mt-1.5 space-y-1.5">
            {readyMeals.map((meal) => (
              <li
                key={meal.id}
                data-testid={`review-ready-meal-${meal.id}`}
                className="rounded-xl border border-card-border bg-card-background px-3 py-2 text-sm shadow-card"
              >
                <span className="font-semibold text-foreground">
                  <span aria-hidden className="mr-1">
                    🍽️
                  </span>
                  {meal.name}
                </span>{" "}
                <span className="text-foreground-muted">
                  meal · lunch or dinner
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Name-only meals propose nothing — what they need is typed in here
          and lands with the `meal` source (distinguishable from adhoc). */}
      {readyMeals.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-foreground">
            Groceries for the meals
          </h2>
          <ul className="space-y-1.5">
            {mealItems.map((name, i) => (
              <li
                key={`meal-${i}`}
                data-testid={`review-meal-item-${i}`}
                className="flex items-center gap-3 rounded-xl border border-card-border bg-card-background px-3 py-2 shadow-card"
              >
                <span className="flex-1 text-sm text-foreground">{name}</span>
                <button
                  type="button"
                  onClick={() =>
                    setMealItems((items) => items.filter((_, j) => j !== i))
                  }
                  data-testid={`review-meal-remove-${i}`}
                  aria-label={`Remove ${name}`}
                  className="text-sm text-foreground-muted transition-colors hover:text-error"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              addMealItem();
            }}
          >
            <input
              value={mealDraft}
              onChange={(e) => setMealDraft(e.target.value)}
              placeholder="What do these meals need?"
              maxLength={80}
              data-testid="review-meal-add"
              className="min-w-0 flex-1 rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground placeholder:text-foreground-muted focus:border-accent-primary focus:outline-none"
            />
            <button
              type="submit"
              data-testid="review-meal-add-submit"
              disabled={mealDraft.trim().length === 0}
              className="rounded-lg border border-card-border px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-card-background disabled:opacity-50"
            >
              Add
            </button>
          </form>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-foreground">
          Needs buying
        </h2>
        <ul data-testid="review-proposed-list" className="space-y-1.5">
          {proposals.map((proposal, n) => {
            const key = proposalKey(proposal.name);
            const checked = isChecked(key, proposal.inPantry);
            return (
              <li
                key={key}
                data-testid={`review-item-${n}`}
                className="flex items-center gap-3 rounded-xl border border-card-border bg-card-background px-3 py-2 shadow-card"
              >
                <input
                  id={`review-item-check-${n}`}
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    setOverrides((o) => ({ ...o, [key]: e.target.checked }))
                  }
                  data-testid={`review-item-check-${n}`}
                  className="h-5 w-5 accent-accent-primary"
                />
                <label
                  htmlFor={`review-item-check-${n}`}
                  className={`flex-1 text-sm ${
                    checked ? "text-foreground" : "text-foreground-muted"
                  }`}
                >
                  <span aria-hidden className="mr-1.5">
                    {foodEmoji(proposal.name, proposal.category)}
                  </span>
                  {proposal.name}
                  {proposal.count > 1 && (
                    <span className="ml-1.5 text-xs text-foreground-muted">
                      ×{proposal.count} lunches
                    </span>
                  )}
                </label>
                {proposal.inPantry && (
                  <span
                    data-testid="review-pantry-tag"
                    className="rounded-full bg-warning/20 px-2 py-0.5 text-[11px] font-bold text-warning"
                  >
                    in pantry
                  </span>
                )}
              </li>
            );
          })}
          {manualItems.map((name, i) => (
            <li
              key={`manual-${i}`}
              data-testid={`review-manual-item-${i}`}
              className="flex items-center gap-3 rounded-xl border border-card-border bg-card-background px-3 py-2 shadow-card"
            >
              <span className="flex-1 text-sm text-foreground">{name}</span>
              <button
                type="button"
                onClick={() =>
                  setManualItems((items) => items.filter((_, j) => j !== i))
                }
                data-testid={`review-manual-remove-${i}`}
                aria-label={`Remove ${name}`}
                className="text-sm text-foreground-muted transition-colors hover:text-error"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>

        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addManualItem();
          }}
        >
          <input
            value={manualDraft}
            onChange={(e) => setManualDraft(e.target.value)}
            placeholder="Anything else? (added as ad-hoc)"
            maxLength={80}
            data-testid="review-manual-add"
            className="min-w-0 flex-1 rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground placeholder:text-foreground-muted focus:border-accent-primary focus:outline-none"
          />
          <button
            type="submit"
            data-testid="review-manual-add-submit"
            disabled={manualDraft.trim().length === 0}
            className="rounded-lg border border-card-border px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-card-background disabled:opacity-50"
          >
            Add
          </button>
        </form>
      </section>

      <section className="rounded-xl border border-card-border bg-card-background p-4 shadow-card">
        <p data-testid="review-summary" className="text-sm text-foreground">
          <strong>{planCount}</strong>{" "}
          {planCount === 1 ? "plan" : "plans"} →{" "}
          <strong>{itemCount}</strong>{" "}
          {itemCount === 1 ? "item" : "items"} for the list
        </p>
        {error && (
          <p
            role="alert"
            data-testid="review-error"
            className="mt-2 text-sm text-error"
          >
            {error}
          </p>
        )}
        <div className="mt-3 flex items-center gap-3">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={pending}
            data-testid="review-confirm"
            className="rounded-lg bg-accent-primary px-5 py-2.5 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {pending ? "Settling…" : "Add to grocery list"}
          </button>
          <Link
            href="/lunches"
            data-testid="review-cancel"
            className="rounded-lg border border-card-border px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:bg-card-background"
          >
            Cancel
          </Link>
        </div>
      </section>
    </div>
  );
}
