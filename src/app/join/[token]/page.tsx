import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getMembershipForUser } from "@/lib/supabase/queries";
import { AcceptForm } from "./accept-form";

export const dynamic = "force-dynamic";

type InvitationSummary = {
  household_name: string;
  invited_role: "adult" | "kid";
  invited_by: string;
};

/**
 * The invitee's landing spot: public entry, then sign-up/sign-in (token
 * carried via ?redirect=), then the single-confirm join for a signed-in,
 * household-less account.
 */
export default async function JoinPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();

  const { data: invitations } = await supabase.rpc("get_invitation_public", {
    p_token: token,
  });
  const invitation = (invitations as InvitationSummary[] | null)?.[0] ?? null;

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const membership = user ? await getMembershipForUser(supabase, user.id) : null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-16">
      {!invitation ? (
        <div data-testid="join-invalid" className="space-y-3">
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            This invite isn&apos;t usable anymore
          </h1>
          <p className="text-sm text-foreground-muted">
            It may have expired, been revoked, or already been used. Ask the
            person who invited you to send a fresh link.
          </p>
        </div>
      ) : membership ? (
        <div data-testid="join-has-household" className="space-y-3">
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            You already have a household
          </h1>
          <p className="text-sm text-foreground-muted">
            This account belongs to {membership.household.name}, and accounts
            can only belong to one household. To accept this invite, sign out
            and use a different account.
          </p>
          <Link
            href="/"
            className="inline-block text-sm font-semibold text-accent-primary hover:underline"
          >
            Back to {membership.household.name}
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <div data-testid="join-summary" className="space-y-2">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              You&apos;ve been invited to {invitation.household_name}
            </h1>
            <p className="text-sm text-foreground-muted">
              {invitation.invited_by} invited you to join as an{" "}
              {invitation.invited_role === "adult" ? "adult" : "kid"}.
            </p>
          </div>

          {user ? (
            <AcceptForm token={token} />
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-foreground-muted">
                Sign in or create your own account to accept — the invite will
                be waiting for you right here.
              </p>
              <Link
                href={`/login?redirect=${encodeURIComponent(`/join/${token}`)}`}
                data-testid="join-signin-link"
                className="block w-full rounded-lg bg-accent-primary px-4 py-2.5 text-center text-sm font-semibold text-background transition-opacity hover:opacity-90"
              >
                Sign in or create an account
              </Link>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
