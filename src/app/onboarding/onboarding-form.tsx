"use client";

import { useActionState, useState } from "react";
import {
  createHouseholdAction,
  type CreateHouseholdState,
} from "@/lib/actions/household";
import {
  joinHouseholdAction,
  type JoinHouseholdState,
} from "@/lib/actions/join";

type Mode = "create" | "join";

const inputClassName =
  "w-full rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent-primary";

/**
 * Create-or-join onboarding. Two calm choices: start a new household, or
 * join an existing one with an invite code (pre-filled when arriving from a
 * join link).
 */
export function OnboardingForm({ initialToken }: { initialToken?: string }) {
  const [mode, setMode] = useState<Mode>(initialToken ? "join" : "create");

  const [createState, createAction, createPending] = useActionState<
    CreateHouseholdState,
    FormData
  >(createHouseholdAction, undefined);
  const [joinState, joinAction, joinPending] = useActionState<
    JoinHouseholdState,
    FormData
  >(joinHouseholdAction, undefined);

  const modeButtonClassName = (active: boolean) =>
    `flex-1 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors ${
      active
        ? "border-accent-primary bg-accent-primary text-background"
        : "border-card-border text-foreground hover:bg-card-background"
    }`;

  return (
    <div className="space-y-6">
      <div className="flex gap-2" role="tablist" aria-label="Create or join">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "create"}
          data-testid="onboarding-mode-create"
          onClick={() => setMode("create")}
          className={modeButtonClassName(mode === "create")}
        >
          Start a new family
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "join"}
          data-testid="onboarding-mode-join"
          onClick={() => setMode("join")}
          className={modeButtonClassName(mode === "join")}
        >
          Join your family
        </button>
      </div>

      {mode === "create" ? (
        <form
          action={createAction}
          className="space-y-4"
          data-testid="onboarding-form"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="householdName"
              className="block text-sm font-medium text-foreground"
            >
              Household name
            </label>
            <input
              id="householdName"
              name="householdName"
              type="text"
              required
              maxLength={80}
              data-testid="onboarding-household-name"
              className={inputClassName}
            />
          </div>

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
              data-testid="onboarding-display-name"
              className={inputClassName}
            />
          </div>

          {createState?.error && (
            <p
              role="alert"
              data-testid="onboarding-error"
              className="text-sm text-red-500"
            >
              {createState.error}
            </p>
          )}

          <button
            type="submit"
            disabled={createPending}
            data-testid="onboarding-submit"
            className="w-full rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {createPending ? "Creating…" : "Create household"}
          </button>
        </form>
      ) : (
        <form action={joinAction} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="joinToken"
              className="block text-sm font-medium text-foreground"
            >
              Invite code or link
            </label>
            <input
              id="joinToken"
              name="token"
              type="text"
              required
              defaultValue={initialToken ?? ""}
              data-testid="onboarding-join-code"
              className={inputClassName}
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="joinDisplayName"
              className="block text-sm font-medium text-foreground"
            >
              Your name
            </label>
            <input
              id="joinDisplayName"
              name="displayName"
              type="text"
              required
              maxLength={80}
              data-testid="onboarding-join-display-name"
              className={inputClassName}
            />
          </div>

          {joinState?.error && (
            <p
              role="alert"
              data-testid="onboarding-join-error"
              className="text-sm text-red-500"
            >
              {joinState.error}
            </p>
          )}

          <button
            type="submit"
            disabled={joinPending}
            data-testid="onboarding-join-submit"
            className="w-full rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {joinPending ? "Joining…" : "Join household"}
          </button>
        </form>
      )}
    </div>
  );
}
