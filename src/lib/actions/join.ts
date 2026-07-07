"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const schema = z.object({
  token: z
    .string()
    .trim()
    .regex(/^[0-9a-f]{64}$/, "That doesn't look like an invite code."),
  displayName: z.string().trim().min(1, "Your name is required").max(80),
});

export type JoinHouseholdState = { error: string } | undefined;

/**
 * Redeems an invitation via the atomic SECURITY DEFINER `redeem_invitation`
 * function: token + status + expiry + no-existing-household are validated
 * server-side in one transaction, and the joiner receives exactly the
 * invited role. Accepts the raw token or a full join link.
 */
export async function joinHouseholdAction(
  _prevState: JoinHouseholdState,
  formData: FormData,
): Promise<JoinHouseholdState> {
  const rawToken = String(formData.get("token") ?? "");
  // Tolerate a pasted full link: take the last path segment.
  const tokenCandidate = rawToken.trim().split("/").pop() ?? "";

  const parsed = schema.safeParse({
    token: tokenCandidate,
    displayName: formData.get("displayName"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?redirect=${encodeURIComponent(`/join/${parsed.data.token}`)}`);
  }

  const { error } = await supabase.rpc("redeem_invitation", {
    p_token: parsed.data.token,
    p_display_name: parsed.data.displayName,
  });

  if (error) {
    if (error.message.includes("already_in_household")) {
      return { error: "This account already belongs to a household." };
    }
    return { error: "That invite isn't valid anymore. Ask for a new link." };
  }

  redirect("/");
}
