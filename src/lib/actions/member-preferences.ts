"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient } from "@/lib/supabase/server";
import { getMembershipForUser } from "@/lib/supabase/queries";

const addSchema = z.object({
  memberId: uuidish,
  kind: z.enum(["like", "dislike"]),
  food: z.string().trim().min(1, "A food is required").max(80),
});

export type PreferenceState = { error: string } | undefined;

/**
 * Records a like/dislike on a member. Writes as the calling user, so RLS
 * enforces own-member-or-adult + own-household; the membership check here just
 * produces a friendlier error than a raw policy violation. A duplicate
 * (member, kind, food) — case-insensitive, per the unique index — maps to an
 * inline "already on the list" message.
 */
export async function addPreferenceAction(
  _prevState: PreferenceState,
  formData: FormData,
): Promise<PreferenceState> {
  const parsed = addSchema.safeParse({
    memberId: formData.get("memberId"),
    kind: formData.get("kind"),
    food: formData.get("food"),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const membership = await getMembershipForUser(supabase, user.id);
  if (
    !membership ||
    (membership.role !== "adult" && membership.id !== parsed.data.memberId)
  ) {
    return { error: "You can only edit your own likes and dislikes." };
  }

  const { error } = await supabase.from("member_preferences").insert({
    household_id: membership.household_id,
    member_id: parsed.data.memberId,
    kind: parsed.data.kind,
    food: parsed.data.food,
  });

  if (error) {
    return error.code === "23505"
      ? { error: "That one's already on the list." }
      : { error: "Could not add it. Please try again." };
  }

  revalidatePath(`/members/${parsed.data.memberId}`);
  return undefined;
}

const removeSchema = z.object({
  preferenceId: uuidish,
  memberId: uuidish,
});

/**
 * Removes a preference (hard delete). A plain form action — RLS enforces
 * own-member-or-adult + own-household, so a forged submit silently matches
 * zero rows. Returns nothing; the lists just re-render.
 */
export async function removePreferenceAction(
  formData: FormData,
): Promise<void> {
  const parsed = removeSchema.safeParse({
    preferenceId: formData.get("preferenceId"),
    memberId: formData.get("memberId"),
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
    .from("member_preferences")
    .delete()
    .eq("id", parsed.data.preferenceId);

  revalidatePath(`/members/${parsed.data.memberId}`);
}
