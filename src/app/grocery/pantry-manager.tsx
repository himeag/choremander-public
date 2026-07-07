"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addPantryItemAction,
  removePantryItemAction,
} from "@/lib/actions/grocery-review";
import type { PantryItem } from "@/lib/supabase/queries";

/**
 * The pantry staples list — a flat name list adults maintain here (and only
 * here). Low-frequency admin writes: plain pending state + refresh, no
 * optimism. A refresh also re-tags the proposals above.
 */
export function PantryManager({ items }: { items: PantryItem[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  function handleAdd() {
    const name = draft.trim();
    if (!name) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await addPantryItemAction({ name });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setDraft("");
      router.refresh();
    });
  }

  function handleRemove(itemId: string) {
    setError(null);
    startTransition(async () => {
      const result = await removePantryItemAction({ itemId });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <section data-testid="review-pantry-manage" className="mt-10">
      <h2 className="text-sm font-semibold text-foreground">Pantry staples</h2>
      <p className="mb-2 mt-0.5 text-xs text-foreground-muted">
        Things you usually have — matching items start unchecked in reviews.
      </p>

      {items.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {items.map((item) => (
            <li
              key={item.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-card-border bg-card-background px-2.5 py-1 text-xs text-foreground"
            >
              {item.name}
              <button
                type="button"
                onClick={() => handleRemove(item.id)}
                disabled={pending}
                data-testid={`review-pantry-remove-${item.id}`}
                aria-label={`Remove ${item.name} from pantry`}
                className="text-foreground-muted transition-colors hover:text-error disabled:opacity-50"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          handleAdd();
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a staple (e.g. ketchup)"
          maxLength={80}
          data-testid="review-pantry-input"
          className="min-w-0 flex-1 rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground placeholder:text-foreground-muted focus:border-accent-primary focus:outline-none"
        />
        <button
          type="submit"
          data-testid="review-pantry-add"
          disabled={pending || draft.trim().length === 0}
          className="rounded-lg border border-card-border px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-card-background disabled:opacity-50"
        >
          {pending ? "…" : "Add"}
        </button>
      </form>

      {error && (
        <p role="alert" data-testid="review-pantry-error" className="mt-1.5 text-sm text-error">
          {error}
        </p>
      )}
    </section>
  );
}
