import { requireAdult } from "@/lib/guards";
import { createClient } from "@/lib/supabase/server";
import { revokeInvitationAction } from "@/lib/actions/invitations";
import { MemberEditor } from "./member-editor";
import { InviteAdultSection } from "./invite-section";
import { AddChildSection } from "./add-child-section";

export const dynamic = "force-dynamic";

type MemberRow = {
  id: string;
  display_name: string;
  role: "adult" | "kid";
  theme: string | null;
};

type InvitationRow = {
  id: string;
  role: "adult" | "kid";
  status: string;
  expires_at: string;
};

const expiryFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/**
 * The Family view's Members section (default tab): the shipped members
 * flows — manage members, invite adults, add children, revoke pending
 * invitations. The layout provides the shell + sub-nav.
 */
export default async function FamilyMembersPage() {
  const { membership } = await requireAdult();
  const supabase = await createClient();

  const [{ data: members }, { data: invitations }] = await Promise.all([
    supabase
      .from("household_members")
      .select("id, display_name, role, theme")
      .eq("household_id", membership.household_id)
      .order("created_at", { ascending: true })
      .returns<MemberRow[]>(),
    supabase
      .from("household_invitations")
      .select("id, role, status, expires_at")
      .eq("household_id", membership.household_id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .returns<InvitationRow[]>(),
  ]);

  const memberList = members ?? [];

  return (
    <main data-testid="adult-family" className="max-w-[560px] space-y-8">
      <section>
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
          Household members
        </h2>
        <ul className="space-y-3" data-testid="members-list">
          {memberList.map((member) => (
            <MemberEditor
              key={member.id}
              member={member}
              isSelf={member.id === membership.id}
            />
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
          Invite an adult
        </h2>
        <p className="mb-3 text-sm text-(--ad-muted)">
          They&apos;ll join with their own account using a single-use link.
        </p>
        <InviteAdultSection />
      </section>

      <section>
        <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
          Add a child
        </h2>
        <p className="mb-3 text-sm text-(--ad-muted)">
          Set up their account here — they sign in with it right away.
        </p>
        <AddChildSection />
      </section>

      <section>
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[.09em] text-(--ad-muted)">
          Pending invitations
        </h2>
        {(invitations ?? []).length === 0 ? (
          <p
            className="text-sm text-(--ad-muted)"
            data-testid="members-invitations"
          >
            No pending invitations.
          </p>
        ) : (
          <ul className="space-y-3" data-testid="members-invitations">
            {(invitations ?? []).map((invitation) => (
              <li
                key={invitation.id}
                data-testid={`members-invite-row-${invitation.id}`}
                className="flex items-center justify-between gap-4"
              >
                <span className="text-sm text-(--ad-ink)">
                  <span className="capitalize">{invitation.role}</span> invite
                  <span className="text-(--ad-muted)">
                    {" · "}
                    {new Date(invitation.expires_at) < new Date()
                      ? "expired"
                      : `expires ${expiryFormat.format(new Date(invitation.expires_at))}`}
                  </span>
                </span>
                <form action={revokeInvitationAction}>
                  <input
                    type="hidden"
                    name="invitationId"
                    value={invitation.id}
                  />
                  <button
                    type="submit"
                    data-testid={`members-invite-revoke-${invitation.id}`}
                    className="rounded-lg border border-(--ad-hairline) px-3 py-1.5 text-xs font-semibold text-(--ad-ink) transition-colors hover:bg-(--ad-panel)"
                  >
                    Revoke
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
