"use client";

import { useActionState } from "react";
import {
  approveSuggestionAction,
  rejectSuggestionAction,
  type SuggestionResolveState,
} from "@/lib/actions/suggestions";
import type { LunchCategory } from "@/lib/supabase/queries";
import { CATEGORY_META } from "@/lib/lunch-visuals";

export type PendingSuggestion = {
  id: string;
  category: LunchCategory;
  name: string;
  member_id: string;
};

/**
 * The adult approval queue for kids' "ask a grown-up" suggestions. Approve
 * mints (or reuses) an active component and turns the kid's provisional pick
 * into a normal one; reject empties the slot. One confident tap each — the
 * page revalidates and the resolved ask leaves the queue.
 */
export function SuggestionsSection({
  suggestions,
  memberNames,
}: {
  suggestions: PendingSuggestion[];
  memberNames: Record<string, string>;
}) {
  if (suggestions.length === 0) {
    return null;
  }

  return (
    <section
      data-testid="lists-suggestions"
      className="rounded-xl border border-accent-primary/40 bg-accent-primary/5 p-5 shadow-card"
    >
      <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-foreground">
        <span aria-hidden>💭</span>
        The kids are asking
      </h2>
      <p className="mb-3 text-xs text-foreground-muted">
        Approve puts it on the list (and in their lunchbox); decline just
        empties that slot.
      </p>
      <ul className="divide-y divide-card-border">
        {suggestions.map((suggestion) => (
          <SuggestionRow
            key={suggestion.id}
            suggestion={suggestion}
            memberName={memberNames[suggestion.member_id] ?? "Someone"}
          />
        ))}
      </ul>
    </section>
  );
}

function SuggestionRow({
  suggestion,
  memberName,
}: {
  suggestion: PendingSuggestion;
  memberName: string;
}) {
  const [approveState, approveAction, approving] = useActionState<
    SuggestionResolveState,
    FormData
  >(approveSuggestionAction, undefined);
  const [rejectState, rejectAction, rejecting] = useActionState<
    SuggestionResolveState,
    FormData
  >(rejectSuggestionAction, undefined);
  const error = approveState?.error ?? rejectState?.error;
  const busy = approving || rejecting;

  return (
    <li
      data-testid={`lists-suggestion-${suggestion.id}`}
      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-foreground">
          {suggestion.name}
        </span>
        <span className="rounded-full border border-card-border px-2 py-0.5 text-xs text-foreground-muted">
          {CATEGORY_META[suggestion.category].label}
        </span>
        <span className="text-xs text-foreground-muted">
          asked by {memberName}
        </span>
        {error && (
          <span
            role="alert"
            data-testid="lists-suggestion-error"
            className="text-xs text-red-500"
          >
            {error}
          </span>
        )}
      </div>
      <div className="flex gap-2">
        <form action={approveAction}>
          <input type="hidden" name="suggestionId" value={suggestion.id} />
          <button
            type="submit"
            disabled={busy}
            data-testid={`lists-suggestion-approve-${suggestion.id}`}
            className="rounded-full bg-accent-primary px-3 py-1 text-xs font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {approving ? "Approving…" : "Approve"}
          </button>
        </form>
        <form action={rejectAction}>
          <input type="hidden" name="suggestionId" value={suggestion.id} />
          <button
            type="submit"
            disabled={busy}
            data-testid={`lists-suggestion-reject-${suggestion.id}`}
            className="rounded-full border border-card-border px-3 py-1 text-xs font-semibold text-foreground-muted transition-colors hover:text-foreground disabled:opacity-50"
          >
            {rejecting ? "Declining…" : "Decline"}
          </button>
        </form>
      </div>
    </li>
  );
}
