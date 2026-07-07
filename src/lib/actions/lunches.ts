"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient } from "@/lib/supabase/server";
import {
  isLunchComplete,
  LUNCH_CATEGORIES,
  WEEKDAYS,
} from "@/lib/supabase/queries";

// Every write here goes through the calling user's client, so RLS is the
// enforcement layer: own-member-or-adult, drafts only, active same-category
// components, processed immutable. These actions just orchestrate and map
// errors to kid-friendly messages.

export type LunchActionResult = { error: string } | { lunchId: string };

const pickSchema = z.object({
  memberId: uuidish,
  weekday: z.enum(WEEKDAYS),
  category: z.enum(LUNCH_CATEGORIES),
  componentId: uuidish,
});

/**
 * Picks a component for one slot of a member's lunch on a weekday, creating
 * the draft lunch on the first pick. Picking a category again replaces that
 * slot (upsert on (lunch_id, category)).
 */
export async function pickComponentAction(input: {
  memberId: string;
  weekday: string;
  category: string;
  componentId: string;
}): Promise<LunchActionResult> {
  const parsed = pickSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "That pick didn't make sense — try again." };
  }
  const { memberId, weekday, category, componentId } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  // Find the member's live lunch for that weekday, or start a draft.
  // A failed READ is not "not found" — misreading it as absence would send
  // us down the create path against an existing row. Surface it instead;
  // the builder retries once for transient hiccups.
  const { data: existing, error: readError } = await supabase
    .from("lunches")
    .select("id, status, household_id")
    .eq("member_id", memberId)
    .eq("weekday", weekday)
    .is("archived_at", null)
    .maybeSingle();
  if (readError) {
    return { error: "Hiccup while saving — try that again?" };
  }

  let lunchId = existing?.id;

  if (existing && existing.status === "ready") {
    return { error: "This lunch is marked ready — un-ready it to edit." };
  }
  // A processed (locked) lunch falls through: the item upsert below runs
  // under RLS, which admits adult pick-fixes and rejects kids — the kid UI
  // never offers editing on a locked day, so this only guards forged calls.

  if (!lunchId) {
    const { data: membership, error: memberReadError } = await supabase
      .from("household_members")
      .select("household_id")
      .eq("id", memberId)
      .maybeSingle();
    if (memberReadError) {
      return { error: "Hiccup while saving — try that again?" };
    }
    if (!membership) {
      return { error: "Couldn't find that family member." };
    }

    const { data: created, error: createError } = await supabase
      .from("lunches")
      .insert({
        household_id: membership.household_id,
        member_id: memberId,
        weekday,
      })
      .select("id")
      .single();

    if (createError || !created) {
      // A concurrent first-pick may have raced us; re-read before giving up.
      const { data: raced } = await supabase
        .from("lunches")
        .select("id, status")
        .eq("member_id", memberId)
        .eq("weekday", weekday)
        .is("archived_at", null)
        .maybeSingle();
      if (!raced || raced.status !== "draft") {
        return { error: "Couldn't start this lunch. Is it yours?" };
      }
      lunchId = raced.id;
    } else {
      lunchId = created.id;
    }
  }

  // suggestion_id: null matters — picking an approved tile over a provisional
  // (suggested) pick flips the slot back to a normal component; leaving the
  // old suggestion_id in place would violate the exactly-one-source check.
  // The suggestion row itself stays in the adult queue: replacing the pick is
  // not the same as withdrawing the ask.
  const { error: pickError } = await supabase
    .from("lunch_items")
    .upsert(
      {
        lunch_id: lunchId,
        category,
        component_id: componentId,
        suggestion_id: null,
      },
      { onConflict: "lunch_id,category" },
    );

  if (pickError) {
    return { error: "Couldn't save that pick. Try another?" };
  }

  // Deliberately NO revalidatePath here: revalidating re-mounts the builder
  // mid-flow, resetting its optimistic state and losing rapid-fire taps. The
  // board is a dynamic page and refetches on navigation.
  return { lunchId };
}

const unpickSchema = z.object({
  memberId: uuidish,
  weekday: z.enum(WEEKDAYS),
  category: z.enum(LUNCH_CATEGORIES),
});

/**
 * Clears one slot of a draft lunch — tapping a picked tile again unselects
 * it (and the dessert "no treat today" button uses the same path). Addressed
 * by (member, weekday, category) like picking, so it works even when the
 * client hasn't learned the lunch id yet (the FIFO queue guarantees the
 * creating pick committed first). RLS limits deletes to editable drafts
 * (own member or adult).
 */
export async function unpickComponentAction(input: {
  memberId: string;
  weekday: string;
  category: string;
}): Promise<LunchActionResult> {
  const parsed = unpickSchema.safeParse(input);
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

  const { data: lunch, error: readError } = await supabase
    .from("lunches")
    .select("id")
    .eq("member_id", parsed.data.memberId)
    .eq("weekday", parsed.data.weekday)
    .is("archived_at", null)
    .maybeSingle();
  if (readError) {
    return { error: "Hiccup while saving — try that again?" };
  }
  if (!lunch) {
    return { error: "Couldn't find that lunch." };
  }

  const { error } = await supabase
    .from("lunch_items")
    .delete()
    .eq("lunch_id", lunch.id)
    .eq("category", parsed.data.category);

  if (error) {
    return { error: "Couldn't take that out. Try again?" };
  }

  // No revalidatePath — see pickComponentAction.
  return { lunchId: lunch.id };
}

/**
 * Clears a whole day: deletes the member's DRAFT lunch (items cascade).
 * RLS scopes it to drafts of your own (or, for adults, anyone's) — ready
 * lunches must be un-readied first; processed lunches are undeletable.
 */
export async function clearLunchAction(input: {
  lunchId: string;
}): Promise<{ error: string } | { cleared: true }> {
  const parsed = z.object({ lunchId: uuidish }).safeParse(input);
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

  const { error } = await supabase
    .from("lunches")
    .delete()
    .eq("id", parsed.data.lunchId);

  if (error) {
    return { error: "Couldn't clear that day. Try again?" };
  }

  revalidatePath("/lunches");
  return { cleared: true };
}

export type ReadyToggleResult =
  | { error: string }
  | { readied: number }
  | { reverted: number };

/**
 * The per-member "I'm done planning!" toggle:
 * - if the member has any READY lunches → revert them all to draft
 *   (kid-reversible until an adult processes them);
 * - otherwise promote every COMPLETE draft (all four required categories
 *   picked) to ready. Incomplete drafts stay drafts.
 * RLS restricts the writes to the member themself or an adult.
 */
export async function toggleReadyAction(input: {
  memberId: string;
}): Promise<ReadyToggleResult> {
  const parsed = z.object({ memberId: uuidish }).safeParse(input);
  if (!parsed.success) {
    return { error: "That didn't make sense — try again." };
  }
  const { memberId } = parsed.data;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  // Live lunches only; the status filters below keep processed (locked)
  // rows outside the toggle's reach entirely.
  const { data: lunches } = await supabase
    .from("lunches")
    .select("id, status, lunch_items (category)")
    .eq("member_id", memberId)
    .is("archived_at", null);

  if (!lunches) {
    return { error: "Couldn't load the plan. Try again?" };
  }

  const readyIds = lunches.filter((l) => l.status === "ready").map((l) => l.id);

  if (readyIds.length > 0) {
    const { error } = await supabase
      .from("lunches")
      .update({ status: "draft" })
      .in("id", readyIds);
    if (error) {
      return { error: "Couldn't un-ready the plan. Try again?" };
    }
    revalidatePath("/lunches");
    return { reverted: readyIds.length };
  }

  const completeDraftIds = lunches
    .filter((l) => l.status === "draft" && isLunchComplete(l.lunch_items))
    .map((l) => l.id);

  if (completeDraftIds.length === 0) {
    return { error: "Finish a lunch first — pick all four groups." };
  }

  const { error } = await supabase
    .from("lunches")
    .update({ status: "ready" })
    .in("id", completeDraftIds);
  if (error) {
    return { error: "Couldn't mark the plan ready. Try again?" };
  }

  revalidatePath("/lunches");
  return { readied: completeDraftIds.length };
}

/**
 * The adult "Clear week": archives the household's locked (processed)
 * lunches via clear_processed_lunches() — drafts and ready plans are never
 * touched, so nothing in-flight is dropped. SECURITY INVOKER + RLS make
 * adult-only a database fact; the RPC raises for kids.
 */
export async function clearWeekAction(): Promise<
  { error: string } | { cleared: number }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/login");
  }

  const { data, error } = await supabase.rpc("clear_processed_lunches");
  if (error) {
    return { error: "Couldn't clear the week. Try again?" };
  }

  revalidatePath("/lunches");
  return { cleared: data ?? 0 };
}
