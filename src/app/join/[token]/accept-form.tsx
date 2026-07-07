"use client";

import { useActionState } from "react";
import {
  joinHouseholdAction,
  type JoinHouseholdState,
} from "@/lib/actions/join";

/**
 * The single confirm step for a signed-in, household-less invitee: enter a
 * display name, accept, and the atomic redeem links the account.
 */
export function AcceptForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState<
    JoinHouseholdState,
    FormData
  >(joinHouseholdAction, undefined);

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="token" value={token} />

      <div className="space-y-1.5">
        <label
          htmlFor="displayName"
          className="block text-sm font-medium text-foreground"
        >
          Your name
        </label>
        <input
          id="displayName"
          name="displayName"
          type="text"
          required
          maxLength={80}
          data-testid="join-display-name"
          className="w-full rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent-primary"
        />
      </div>

      {state?.error && (
        <p role="alert" data-testid="join-error" className="text-sm text-red-500">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        data-testid="join-accept"
        className="w-full rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {pending ? "Joining…" : "Join the household"}
      </button>
    </form>
  );
}
