"use client";

import { useActionState, useState } from "react";
import {
  createInvitationAction,
  type CreateInvitationState,
} from "@/lib/actions/invitations";

/**
 * "Invite an adult" — creates a pending invitation and shows the shareable
 * join link. The app never emails it; the adult shares it themselves.
 */
export function InviteAdultSection() {
  const [state, formAction, pending] = useActionState<
    CreateInvitationState,
    FormData
  >(createInvitationAction, undefined);
  const [copied, setCopied] = useState(false);

  const token = state && "token" in state ? state.token : null;
  const error = state && "error" in state ? state.error : null;
  // Only rendered after a client-side action completes, so window is available.
  const inviteUrl = token ? `${window.location.origin}/join/${token}` : null;

  return (
    <div className="space-y-3">
      <form action={formAction}>
        <button
          type="submit"
          disabled={pending}
          data-testid="members-invite-adult"
          className="rounded-lg bg-accent-primary px-4 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Creating link…" : "Invite an adult"}
        </button>
      </form>

      {inviteUrl && (
        <div className="space-y-1.5">
          <p className="text-sm text-foreground-muted">
            Share this link with them — it works once and expires in 7 days.
          </p>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={inviteUrl}
              onFocus={(e) => e.currentTarget.select()}
              data-testid="members-invite-link"
              className="w-full rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent-primary"
            />
            <button
              type="button"
              onClick={async () => {
                await navigator.clipboard.writeText(inviteUrl);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="shrink-0 rounded-lg border border-card-border px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-card-background"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" data-testid="members-error" className="text-sm text-red-500">
          {error}
        </p>
      )}
    </div>
  );
}
