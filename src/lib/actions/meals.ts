"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient } from "@/lib/supabase/server";
import type { Membership } from "@/lib/supabase/queries";
import { getMembershipForUser } from "@/lib/supabase/queries";

// The meal planner's writes (slice 11). Everything is RLS-enforced at the
// database — any member adds/edits/readies (collaborative default), drafts
// only delete, feedback is own-row only. These actions orchestrate and map
// failures to honest messages.

const mealName = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().min(1).max(80));

type ActionError = { error: string };

async function requireMembership(): Promise<Membership | ActionError> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }
  const membership = await getMembershipForUser(supabase, user.id);
  if (!membership) {
    return { error: "You need a household first." };
  }
  return membership;
}

function refreshMealViews() {
  // Meals show on /meals, the Household view's chips, Home's review count,
  // and grocery review's ready set.
  revalidatePath("/meals");
  revalidatePath("/lunches");
  revalidatePath("/grocery/review");
  revalidatePath("/");
}

export type MealActionResult = ActionError | { mealId: string };

/** Adds a draft meal — any member, kids included (RLS-checked). */
export async function addMealAction(input: {
  name: string;
}): Promise<MealActionResult> {
  const parsed = z.object({ name: mealName }).safeParse(input);
  if (!parsed.success) {
    return { error: "Give the meal a name (up to 80 characters)." };
  }

  const membership = await requireMembership();
  if ("error" in membership) {
    return membership;
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("meals")
    .insert({
      household_id: membership.household_id,
      name: parsed.data.name,
      created_by: membership.id,
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: "Couldn't add that meal. Try again?" };
  }

  refreshMealViews();
  return { mealId: data.id };
}

export type SimpleMealResult = ActionError | { done: true };

/** Renames an unprocessed meal — any member (collaborative default). */
export async function renameMealAction(input: {
  mealId: string;
  name: string;
}): Promise<SimpleMealResult> {
  const parsed = z
    .object({ mealId: uuidish, name: mealName })
    .safeParse(input);
  if (!parsed.success) {
    return { error: "Give the meal a name (up to 80 characters)." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const { data, error } = await supabase
    .from("meals")
    .update({ name: parsed.data.name })
    .eq("id", parsed.data.mealId)
    .select("id");

  if (error || !data || data.length === 0) {
    return { error: "Couldn't rename that meal. Try again?" };
  }

  refreshMealViews();
  return { done: true };
}

/** Deletes a DRAFT meal — RLS rejects ready/processed (un-ready first). */
export async function deleteMealAction(input: {
  mealId: string;
}): Promise<SimpleMealResult> {
  const parsed = z.object({ mealId: uuidish }).safeParse(input);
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

  const { data, error } = await supabase
    .from("meals")
    .delete()
    .eq("id", parsed.data.mealId)
    .select("id");

  if (error || !data || data.length === 0) {
    return { error: "Only draft meals can be removed — un-ready it first." };
  }

  refreshMealViews();
  return { done: true };
}

/** draft ↔ ready — any member, reversible until processed. */
export async function toggleMealReadyAction(input: {
  mealId: string;
}): Promise<SimpleMealResult> {
  const parsed = z.object({ mealId: uuidish }).safeParse(input);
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

  const { data: meal } = await supabase
    .from("meals")
    .select("id, status")
    .eq("id", parsed.data.mealId)
    .maybeSingle();
  if (!meal || meal.status === "processed") {
    return { error: "That meal is already settled." };
  }

  const { data, error } = await supabase
    .from("meals")
    .update({ status: meal.status === "ready" ? "draft" : "ready" })
    .eq("id", meal.id)
    .eq("status", meal.status)
    .select("id");

  if (error || !data || data.length === 0) {
    return { error: "Couldn't update that meal. Try again?" };
  }

  refreshMealViews();
  return { done: true };
}

/**
 * Toggles the caller's own rating or veto on a meal: one row per member per
 * meal per kind — present = on. Display-only by design (the epic's
 * influence principle).
 */
export async function toggleMealFeedbackAction(input: {
  mealId: string;
  kind: "rating" | "veto";
}): Promise<SimpleMealResult> {
  const parsed = z
    .object({ mealId: uuidish, kind: z.enum(["rating", "veto"]) })
    .safeParse(input);
  if (!parsed.success) {
    return { error: "That didn't make sense — try again." };
  }

  const membership = await requireMembership();
  if ("error" in membership) {
    return membership;
  }

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("meal_feedback")
    .select("id")
    .eq("meal_id", parsed.data.mealId)
    .eq("member_id", membership.id)
    .eq("kind", parsed.data.kind)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("meal_feedback")
      .delete()
      .eq("id", existing.id);
    if (error) {
      return { error: "Couldn't update that. Try again?" };
    }
  } else {
    const { error } = await supabase.from("meal_feedback").insert({
      household_id: membership.household_id,
      meal_id: parsed.data.mealId,
      member_id: membership.id,
      kind: parsed.data.kind,
    });
    // A concurrent double-tap trips the unique index — the toggle already
    // landed, which is what the caller wanted.
    if (error && error.code !== "23505") {
      return { error: "Couldn't update that. Try again?" };
    }
  }

  revalidatePath("/meals");
  return { done: true };
}

/** Records a free-standing meal idea (meal_id null) — any member. */
export async function suggestMealAction(input: {
  name: string;
}): Promise<SimpleMealResult> {
  const parsed = z.object({ name: mealName }).safeParse(input);
  if (!parsed.success) {
    return { error: "Give the idea a name (up to 80 characters)." };
  }

  const membership = await requireMembership();
  if ("error" in membership) {
    return membership;
  }

  const supabase = await createClient();
  const { error } = await supabase.from("meal_feedback").insert({
    household_id: membership.household_id,
    member_id: membership.id,
    kind: "suggestion",
    value: parsed.data.name,
  });

  if (error) {
    return { error: "Couldn't save that idea. Try again?" };
  }

  revalidatePath("/meals");
  return { done: true };
}
