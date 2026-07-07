"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getHouseholdForUser } from "@/lib/supabase/queries";

const schema = z.object({
  householdName: z.string().trim().min(1, "Household name is required").max(80),
  displayName: z.string().trim().min(1, "Your name is required").max(80),
});

export type CreateHouseholdState = { error: string } | undefined;

/**
 * Creates a household and adds the current user as its first adult, via the
 * atomic SECURITY DEFINER `create_household` function (both rows in one
 * transaction; membership writes are not allowed through plain RLS inserts).
 */
export async function createHouseholdAction(
  _prevState: CreateHouseholdState,
  formData: FormData,
): Promise<CreateHouseholdState> {
  const parsed = schema.safeParse({
    householdName: formData.get("householdName"),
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
    redirect("/login");
  }

  // Already in a household — nothing to do.
  const existing = await getHouseholdForUser(supabase, user.id);
  if (existing) {
    redirect("/");
  }

  const { error } = await supabase.rpc("create_household", {
    p_name: parsed.data.householdName,
    p_display_name: parsed.data.displayName,
  });

  if (error) {
    if (error.message.includes("already_in_household")) {
      redirect("/");
    }
    return { error: "Could not create the household. Please try again." };
  }

  redirect("/");
}
