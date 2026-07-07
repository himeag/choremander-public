"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient } from "@/lib/supabase/server";
import { getMembershipForUser } from "@/lib/supabase/queries";
import { LUNCH_CATEGORIES, WEEKDAYS } from "@/lib/supabase/queries";

// Slice 10's writes all go through SECURITY DEFINER RPCs, which enforce the
// permissions themselves (own-lunch-or-adult for suggesting, adults-only for
// resolving). These actions orchestrate and map errors to friendly messages.

export type SuggestResult = { error: string } | { suggestionId: string };

const suggestSchema = z.object({
  memberId: uuidish,
  weekday: z.enum(WEEKDAYS),
  category: z.enum(LUNCH_CATEGORIES),
  name: z.string().trim().min(1).max(80),
});

/**
 * The builder's "ask a grown-up": atomically records a pending suggestion and
 * places it as the provisional pick for that category on the member's lunch
 * (creating the draft on a first-slot ask). Addressed by (member, weekday)
 * like the pick actions, so it rides the builder's FIFO write queue.
 */
export async function suggestComponentAction(input: {
  memberId: string;
  weekday: string;
  category: string;
  name: string;
}): Promise<SuggestResult> {
  const parsed = suggestSchema.safeParse(input);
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

  const { data, error } = await supabase.rpc("suggest_component", {
    p_member_id: parsed.data.memberId,
    p_weekday: parsed.data.weekday,
    p_category: parsed.data.category,
    p_name: parsed.data.name,
  });

  if (error || !data) {
    if (error?.message.includes("lunch_not_editable")) {
      return { error: "This lunch is marked ready — un-ready it to edit." };
    }
    if (error?.message.includes("not_your_lunch")) {
      return { error: "Couldn't start this lunch. Is it yours?" };
    }
    return { error: "Hiccup while asking — try that again?" };
  }

  // No revalidatePath — same reasoning as picks: revalidating re-mounts the
  // builder mid-flow and loses rapid-fire optimistic state.
  return { suggestionId: data as string };
}

export type SuggestionResolveState = { error: string } | undefined;

/**
 * Adult approve: the suggestion becomes an active component (new, or the
 * same-name one reused) and its provisional picks on non-processed lunches
 * become normal picks. The adult check here just makes a friendlier error
 * than the RPC's raise; the RPC enforces it regardless.
 */
export async function approveSuggestionAction(
  _prevState: SuggestionResolveState,
  formData: FormData,
): Promise<SuggestionResolveState> {
  return resolveSuggestion(formData, "approve_component_suggestion");
}

/** Adult reject: the suggestion is stamped and its provisional slots empty. */
export async function rejectSuggestionAction(
  _prevState: SuggestionResolveState,
  formData: FormData,
): Promise<SuggestionResolveState> {
  return resolveSuggestion(formData, "reject_component_suggestion");
}

async function resolveSuggestion(
  formData: FormData,
  rpc: "approve_component_suggestion" | "reject_component_suggestion",
): Promise<SuggestionResolveState> {
  const parsed = uuidish.safeParse(formData.get("suggestionId"));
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

  const membership = await getMembershipForUser(supabase, user.id);
  if (!membership || membership.role !== "adult") {
    return { error: "Only adults can decide on suggestions." };
  }

  const { error } = await supabase.rpc(rpc, {
    p_suggestion_id: parsed.data,
  });

  if (error) {
    if (error.message.includes("already_resolved")) {
      return { error: "Already handled — refresh to see the latest." };
    }
    return { error: "Couldn't save that decision. Try again?" };
  }

  revalidatePath("/settings/lunch-lists");
  revalidatePath("/family", "layout");
  return undefined;
}
