"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addMealAction } from "@/lib/actions/meals";

// Tappable prefills — a nudge, not a picker; the input stays editable.
const STARTERS = [
  "Stir-fry",
  "Chicken bowls",
  "Soup & bread",
  "Breakfast for dinner",
];

/** "Add a meal": a name is the whole form — no day picker, ever. */
export function AddMealPanel() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setError(null);
    startTransition(async () => {
      const result = await addMealAction({ name: trimmed });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setName("");
      router.refresh();
    });
  }

  return (
    <form
      data-testid="meals-add"
      className="rounded-xl border border-card-border bg-card-background p-4 shadow-card"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h2 className="mb-2 text-sm font-semibold text-foreground">
        Add a meal
      </h2>
      <div className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder="What will we make?"
          data-testid="meals-add-name"
          className="min-w-0 flex-1 rounded-lg border border-card-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-foreground-muted focus:border-accent-primary"
        />
        <button
          type="submit"
          disabled={pending || name.trim().length === 0}
          data-testid="meals-add-submit"
          className="shrink-0 rounded-lg bg-accent-primary px-4 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Adding…" : "Add"}
        </button>
      </div>

      <p className="mb-1.5 mt-3 text-[11px] font-semibold uppercase tracking-[.09em] text-foreground-muted">
        Starter library
      </p>
      <div className="flex flex-wrap gap-1.5">
        {STARTERS.map((starter, n) => (
          <button
            key={starter}
            type="button"
            onClick={() => setName(starter)}
            data-testid={`meals-starter-${n}`}
            className="rounded-full border border-card-border px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:border-accent-primary"
          >
            {starter}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" data-testid="meals-error" className="mt-2 text-xs text-error">
          {error}
        </p>
      )}
    </form>
  );
}
