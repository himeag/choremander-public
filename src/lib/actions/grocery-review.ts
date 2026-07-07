"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient } from "@/lib/supabase/server";

// Grocery review's writes. Adult-only is enforced by RLS end to end: the
// confirm RPC is SECURITY INVOKER (its lunch update + item inserts run under
// the caller's policies) and the pantry table only has adult write policies.
// These actions orchestrate and map failures to honest messages.

const itemName = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().min(1).max(80));

export type ConfirmReviewResult =
  | { error: string; stale?: boolean }
  | { processed: number };

const confirmSchema = z
  .object({
    lunchIds: z.array(uuidish).max(100),
    mealIds: z.array(uuidish).max(100),
    lunchItemNames: z.array(itemName).max(200),
    mealItemNames: z.array(itemName).max(200),
    adhocItemNames: z.array(itemName).max(200),
  })
  .refine((v) => v.lunchIds.length + v.mealIds.length > 0);

/**
 * The atomic confirm: marks the reviewed lunches AND meals processed and
 * appends the curated items to the active grocery list — all or nothing,
 * via the process_ready_plans RPC. If the plan changed underneath the
 * review (any reviewed lunch or meal no longer ready), nothing is written
 * and `stale` is set so the client can say "reload".
 */
export async function confirmReviewAction(input: {
  lunchIds: string[];
  mealIds: string[];
  lunchItemNames: string[];
  mealItemNames: string[];
  adhocItemNames: string[];
}): Promise<ConfirmReviewResult> {
  const parsed = confirmSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "That didn't make sense — try again." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const { data, error } = await supabase.rpc("process_ready_plans", {
    p_lunch_ids: parsed.data.lunchIds,
    p_meal_ids: parsed.data.mealIds,
    p_lunch_item_names: parsed.data.lunchItemNames,
    p_meal_item_names: parsed.data.mealItemNames,
    p_adhoc_item_names: parsed.data.adhocItemNames,
  });

  if (error) {
    if (error.message.includes("stale_review")) {
      return {
        error:
          "The plan changed while you were reviewing — reload to see the latest.",
        stale: true,
      };
    }
    return { error: "Couldn't finish the review. Try again?" };
  }

  // Coarse, once-per-review action: the views lose their ready plans, Home
  // loses its ready count, and the grocery list gains rows.
  revalidatePath("/lunches");
  revalidatePath("/meals");
  revalidatePath("/grocery");
  revalidatePath("/");

  return {
    processed:
      (data as number) ??
      parsed.data.lunchIds.length + parsed.data.mealIds.length,
  };
}

export type PantryActionResult =
  | { error: string }
  | { item: { id: string; name: string } };

/** Adds a staple to the household's pantry (adults — RLS-enforced). */
export async function addPantryItemAction(input: {
  name: string;
}): Promise<PantryActionResult> {
  const parsed = z.object({ name: itemName }).safeParse(input);
  if (!parsed.success) {
    return { error: "Give the staple a name (up to 80 characters)." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const { data: membership, error: memberError } = await supabase
    .from("household_members")
    .select("household_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (memberError) {
    return { error: "Hiccup while saving — try that again?" };
  }
  if (!membership) {
    return { error: "You need a household first." };
  }

  const { data: item, error: insertError } = await supabase
    .from("pantry_items")
    .insert({
      household_id: membership.household_id,
      name: parsed.data.name,
    })
    .select("id, name")
    .single();

  if (insertError || !item) {
    if (insertError?.code === "23505") {
      return { error: "That staple is already in the pantry." };
    }
    return { error: "Couldn't add that staple. Try again?" };
  }

  revalidatePath("/grocery");
  return { item };
}

export type RemovePantryItemResult = { error: string } | { removed: true };

/** Removes a staple from the pantry (adults — RLS-enforced). */
export async function removePantryItemAction(input: {
  itemId: string;
}): Promise<RemovePantryItemResult> {
  const parsed = z.object({ itemId: uuidish }).safeParse(input);
  if (!parsed.success) {
    return { error: "That didn't make sense — try again." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  // RLS silently filters rows the caller may not delete — zero rows means
  // the staple is gone or not theirs to remove, which the UI should hear.
  const { data, error } = await supabase
    .from("pantry_items")
    .delete()
    .eq("id", parsed.data.itemId)
    .select("id");

  if (error || !data || data.length === 0) {
    return { error: "Couldn't remove that staple. Try again?" };
  }

  revalidatePath("/grocery");
  return { removed: true };
}
