"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient } from "@/lib/supabase/server";
import { getMembershipForUser } from "@/lib/supabase/queries";

const addSchema = z.object({
  memberId: uuidish,
  substance: z.string().trim().min(1, "A substance is required").max(80),
  // Optional note. FormData.get() returns null when absent, hence nullish.
  notes: z
    .string()
    .nullish()
    .transform((value) => {
      const trimmed = (value ?? "").trim();
      return trimmed.length > 0 ? trimmed : null;
    })
    .refine((value) => value === null || value.length <= 280, {
      message: "The note is too long",
    }),
});

export type AllergyState = { error: string } | undefined;

/**
 * Records an allergy on a member. Writes as the calling user, so RLS enforces
 * adults-only + own-household + member-in-household; the role check here just
 * produces a friendlier error than a raw policy violation.
 */
export async function addAllergyAction(
  _prevState: AllergyState,
  formData: FormData,
): Promise<AllergyState> {
  const parsed = addSchema.safeParse({
    memberId: formData.get("memberId"),
    substance: formData.get("substance"),
    notes: formData.get("notes"),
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
  if (!membership || membership.role !== "adult") {
    return { error: "Only adults can edit allergies." };
  }

  const { error } = await supabase.from("member_allergies").insert({
    household_id: membership.household_id,
    member_id: parsed.data.memberId,
    substance: parsed.data.substance,
    notes: parsed.data.notes,
  });

  if (error) {
    return { error: "Could not add it. Please try again." };
  }

  revalidatePath(`/members/${parsed.data.memberId}`);
  revalidatePath("/family", "layout");
  return undefined;
}

const removeSchema = z.object({
  allergyId: uuidish,
  memberId: uuidish,
});

/**
 * Removes an allergy record (hard delete). A plain form action — RLS enforces
 * adults-only + own-household, so a kid's forged submit silently matches zero
 * rows. Returns nothing; the list just re-renders.
 */
export async function removeAllergyAction(formData: FormData): Promise<void> {
  const parsed = removeSchema.safeParse({
    allergyId: formData.get("allergyId"),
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
    .from("member_allergies")
    .delete()
    .eq("id", parsed.data.allergyId);

  revalidatePath(`/members/${parsed.data.memberId}`);
  revalidatePath("/family", "layout");
}
