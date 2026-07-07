"use client";

import { useActionState } from "react";
import {
  createChildAction,
  type CreateChildState,
} from "@/lib/actions/members";

const inputClassName =
  "w-full rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent-primary";

/**
 * "Set up Maya" — an adult provisions the kid's account (parent-controlled
 * email is fine) and the kid can sign in immediately.
 */
export function AddChildSection() {
  const [state, formAction, pending] = useActionState<
    CreateChildState,
    FormData
  >(createChildAction, undefined);

  const success = state && "success" in state ? state.success : null;
  const error = state && "error" in state ? state.error : null;

  return (
    <form action={formAction} className="space-y-4" data-testid="members-add-child">
      <div className="space-y-1.5">
        <label
          htmlFor="childDisplayName"
          className="block text-sm font-medium text-foreground"
        >
          Child&apos;s name
        </label>
        <input
          id="childDisplayName"
          name="displayName"
          type="text"
          required
          maxLength={80}
          data-testid="members-child-name"
          className={inputClassName}
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="childEmail"
          className="block text-sm font-medium text-foreground"
        >
          Email for signing in
        </label>
        <input
          id="childEmail"
          name="email"
          type="email"
          required
          data-testid="members-child-email"
          className={inputClassName}
        />
        <p className="text-xs text-foreground-muted">
          A parent-managed address is fine — like yourname+maya@example.com.
        </p>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="childPassword"
          className="block text-sm font-medium text-foreground"
        >
          Initial password
        </label>
        <input
          id="childPassword"
          name="password"
          type="text"
          required
          minLength={6}
          autoComplete="off"
          data-testid="members-child-password"
          className={inputClassName}
        />
      </div>

      {error && (
        <p
          role="alert"
          data-testid="members-add-error"
          className="text-sm text-red-500"
        >
          {error}
        </p>
      )}
      {success && (
        <p data-testid="members-add-success" className="text-sm text-foreground-muted">
          {success} is all set — they can sign in now.
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        data-testid="members-add-submit"
        className="rounded-lg bg-accent-primary px-4 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {pending ? "Setting up…" : "Add child"}
      </button>
    </form>
  );
}
