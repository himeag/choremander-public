"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { suggestMealAction } from "@/lib/actions/meals";

/**
 * "Suggest a meal" — a free-standing idea (meal_id null), open to every
 * member. Ideas collect in the list above; someone turns one into a real
 * meal via Add. Display-only by design.
 */
export function SuggestMealForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="meals-suggest"
        className="flex items-center gap-2 rounded-xl border border-dashed border-card-border px-4 py-2.5 text-sm font-semibold text-foreground-muted transition-colors hover:text-foreground"
      >
        <span aria-hidden>💡</span>
        Suggest a meal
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
        setError(null);
        startTransition(async () => {
          const result = await suggestMealAction({ name: trimmed });
          if ("error" in result) {
            setError(result.error);
            return;
          }
          setName("");
          setOpen(false);
          router.refresh();
        });
      }}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={80}
        autoFocus
        placeholder="What sounds good?"
        data-testid="meals-suggest-name"
        className="min-w-0 flex-1 rounded-xl border border-card-border bg-card-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-foreground-muted focus:border-accent-primary"
      />
      <button
        type="submit"
        disabled={pending || name.trim().length === 0}
        data-testid="meals-suggest-submit"
        className="shrink-0 rounded-xl bg-accent-primary px-4 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {pending ? "…" : "Suggest"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      )}
    </form>
  );
}
