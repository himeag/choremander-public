"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient } from "@/lib/supabase/server";
import { getMembershipForUser } from "@/lib/supabase/queries";

export type CreateInvitationState =
  | { token: string }
  | { error: string }
  | undefined;

/**
 * Creates a pending adult invitation for the caller's household and returns
 * its token so the UI can show the shareable join link.
 *
 * The adult check here is UI convenience — RLS (insert policy on
 * household_invitations) enforces it regardless.
 */
export async function createInvitationAction(): Promise<CreateInvitationState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const membership = await getMembershipForUser(supabase, user.id);
  if (!membership || membership.role !== "adult") {
    return { error: "Only adults can invite members." };
  }

  const { data, error } = await supabase
    .from("household_invitations")
    .insert({
      household_id: membership.household_id,
      role: "adult",
      created_by: membership.id,
    })
    .select("token")
    .single();

  if (error || !data) {
    return { error: "Could not create the invitation. Please try again." };
  }

  revalidatePath("/settings/members");
  revalidatePath("/family", "layout");
  return { token: data.token };
}

const revokeSchema = z.object({ invitationId: uuidish });

/**
 * Revokes a pending invitation. Scoped by RLS to adults of the invitation's
 * own household; revoking an already-consumed invite is a no-op.
 */
export async function revokeInvitationAction(formData: FormData): Promise<void> {
  const parsed = revokeSchema.safeParse({
    invitationId: formData.get("invitationId"),
  });
  if (!parsed.success) {
    return;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  await supabase
    .from("household_invitations")
    .update({ status: "revoked" })
    .eq("id", parsed.data.invitationId)
    .eq("status", "pending");

  revalidatePath("/settings/members");
  revalidatePath("/family", "layout");
}
