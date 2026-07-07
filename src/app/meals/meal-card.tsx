"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  deleteMealAction,
  renameMealAction,
  toggleMealFeedbackAction,
  toggleMealReadyAction,
} from "@/lib/actions/meals";
import type { Meal } from "@/lib/supabase/queries";

/**
 * One meal row: name (renamable while unprocessed), rate/veto toggles with
 * counts (display-only by design), the ready toggle, and a drafts-only
 * remove. Processed meals render muted and read-only — settled history.
 */
export function MealCard({
  meal,
  ratingCount,
  vetoCount,
  myRating,
  myVeto,
}: {
  meal: Meal;
  ratingCount: number;
  vetoCount: number;
  myRating: boolean;
  myVeto: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(meal.name);

  function run(action: () => Promise<{ error: string } | object>) {
    setError(null);
    startTransition(async () => {
      const result = await action();
      if ("error" in result) {
        setError(result.error as string);
        return;
      }
      router.refresh();
    });
  }

  const processed = meal.status === "processed";
  const ready = meal.status === "ready";

  return (
    <li
      data-testid={`meals-card-${meal.id}`}
      className={`rounded-xl border bg-card-background p-3 shadow-card ${
        ready ? "border-success/50" : "border-card-border"
      } ${processed ? "opacity-60" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="text-2xl">
          🍽️
        </span>
        <div className="min-w-0 flex-1">
          {editing ? (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const name = draftName.trim();
                if (!name) return;
                setEditing(false);
                run(() => renameMealAction({ mealId: meal.id, name }));
              }}
            >
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                maxLength={80}
                autoFocus
                data-testid="meals-edit-name"
                className="min-w-0 flex-1 rounded-lg border border-card-border bg-background px-2 py-1 text-sm text-foreground outline-none focus:border-accent-primary"
              />
              <button
                type="submit"
                data-testid="meals-edit-save"
                className="rounded-lg border border-card-border px-2.5 py-1 text-xs font-semibold text-foreground hover:bg-background"
              >
                Save
              </button>
            </form>
          ) : (
            <>
              <p className="truncate text-sm font-semibold text-foreground">
                {meal.name}
              </p>
              <p className="text-[11px] uppercase tracking-[.09em] text-foreground-muted">
                lunch or dinner
                {processed && " · settled"}
                {ready && " · ready for review"}
              </p>
            </>
          )}
        </div>

        {/* Rate / veto: one warm tap each, your own row, counts for all. */}
        {!processed && (
          <span
            data-testid={`meal-feedback-counts-${meal.id}`}
            className="flex items-center gap-1.5"
          >
            <button
              type="button"
              onClick={() =>
                run(() =>
                  toggleMealFeedbackAction({ mealId: meal.id, kind: "rating" }),
                )
              }
              disabled={pending}
              aria-pressed={myRating}
              data-testid={`meal-rate-${meal.id}`}
              className={`rounded-full border px-2.5 py-1 text-xs font-bold transition-colors disabled:opacity-50 ${
                myRating
                  ? "border-success bg-success/15 text-success"
                  : "border-card-border text-foreground-muted hover:text-foreground"
              }`}
            >
              👍 {ratingCount}
            </button>
            <button
              type="button"
              onClick={() =>
                run(() =>
                  toggleMealFeedbackAction({ mealId: meal.id, kind: "veto" }),
                )
              }
              disabled={pending}
              aria-pressed={myVeto}
              data-testid={`meal-veto-${meal.id}`}
              className={`rounded-full border px-2.5 py-1 text-xs font-bold transition-colors disabled:opacity-50 ${
                myVeto
                  ? "border-error bg-error/15 text-error"
                  : "border-card-border text-foreground-muted hover:text-foreground"
              }`}
            >
              🙅 {vetoCount}
            </button>
          </span>
        )}

        {!processed && (
          <span className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => run(() => toggleMealReadyAction({ mealId: meal.id }))}
              disabled={pending}
              data-testid={`meals-ready-toggle-${meal.id}`}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                ready
                  ? "border border-card-border text-foreground-muted hover:text-foreground"
                  : "bg-success/20 text-success hover:bg-success/30"
              }`}
            >
              {ready ? "Keep planning" : "Ready!"}
            </button>
            {!editing && (
              <button
                type="button"
                onClick={() => {
                  setDraftName(meal.name);
                  setEditing(true);
                }}
                data-testid={`meals-edit-${meal.id}`}
                className="rounded-lg border border-card-border px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-background"
              >
                Rename
              </button>
            )}
            {meal.status === "draft" && (
              <button
                type="button"
                onClick={() => run(() => deleteMealAction({ mealId: meal.id }))}
                disabled={pending}
                aria-label={`Remove ${meal.name}`}
                data-testid={`meals-delete-${meal.id}`}
                className="rounded-lg px-2 py-1.5 text-sm text-foreground-muted transition-colors hover:text-error"
              >
                ✕
              </button>
            )}
          </span>
        )}
      </div>
      {error && (
        <p role="alert" data-testid="meals-error" className="mt-2 text-xs text-error">
          {error}
        </p>
      )}
    </li>
  );
}
