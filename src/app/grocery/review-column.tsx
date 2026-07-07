"use client";

import { useState } from "react";
import type { Lunch, Meal } from "@/lib/supabase/queries";
import { ReviewForm } from "./review-form";

/**
 * The Groceries view's left column (slice 14): the shipped review flow, in
 * place. While ready plans exist it renders the review checklist; a
 * successful confirm flips to the green "List created ✓" panel (the list
 * beside it gains the rows — same page, no navigation). No "undo & reopen":
 * processed is immutable; the ready toggle covers pre-processing mistakes.
 */
export function ReviewColumn({
  readyLunches,
  readyMeals,
  memberNames,
  pantryNames,
}: {
  readyLunches: Lunch[];
  readyMeals: Meal[];
  memberNames: Record<string, string>;
  pantryNames: string[];
}) {
  const [created, setCreated] = useState<number | null>(null);

  if (created !== null) {
    return (
      <div
        data-testid="review-created"
        className="rounded-xl border border-success/50 bg-success/10 p-4 text-sm text-foreground"
      >
        <p className="font-semibold text-success">List created ✓</p>
        <p className="mt-1 text-foreground-muted">
          {created} plan{created === 1 ? " is" : "s are"} now processed.
          Staples you already had were skipped — the list beside you has the
          rest. Lunch weeks are now locked for the kids (they can still see
          every pick); clear the week from Lunches when you&apos;re ready to
          plan again.
        </p>
      </div>
    );
  }

  if (readyLunches.length + readyMeals.length === 0) {
    return (
      <p
        data-testid="review-empty"
        className="rounded-xl border border-dashed border-card-border p-6 text-sm text-foreground-muted"
      >
        Nothing is ready to process yet — plans show up here once someone
        marks their lunches or a meal ready.
      </p>
    );
  }

  return (
    <ReviewForm
      readyLunches={readyLunches}
      readyMeals={readyMeals}
      memberNames={memberNames}
      pantryNames={pantryNames}
      onCreated={setCreated}
    />
  );
}
