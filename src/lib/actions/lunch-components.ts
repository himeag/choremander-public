"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient } from "@/lib/supabase/server";
import { getMembershipForUser } from "@/lib/supabase/queries";
import { LUNCH_CATEGORIES } from "@/lib/supabase/queries";

const addSchema = z.object({
  category: z.enum(LUNCH_CATEGORIES),
  name: z.string().trim().min(1, "A name is required").max(80),
  // Comma-separated tags, e.g. "dairy, soy". Optional — FormData.get()
  // returns null when the field is absent, hence nullish.
  allergens: z
    .string()
    .nullish()
    .transform((value) =>
      (value ?? "")
        .split(",")
        .map((tag) => tag.trim().toLowerCase())
        .filter(Boolean),
    ),
});

export type LunchComponentState = { error: string } | undefined;

/**
 * Adds an approved component to one category list. Writes as the calling
 * user, so RLS enforces adults-only + own-household; the role check here just
 * produces a friendlier error than a raw policy violation.
 */
export async function addLunchComponentAction(
  _prevState: LunchComponentState,
  formData: FormData,
): Promise<LunchComponentState> {
  const parsed = addSchema.safeParse({
    category: formData.get("category"),
    name: formData.get("name"),
    allergens: formData.get("allergens"),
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
    return { error: "Only adults can edit the lists." };
  }

  const { error } = await supabase.from("lunch_components").insert({
    household_id: membership.household_id,
    category: parsed.data.category,
    name: parsed.data.name,
    allergens: parsed.data.allergens,
  });

  if (error) {
    if (error.code === "23505") {
      return { error: "That one's already on the list." };
    }
    return { error: "Could not add it. Please try again." };
  }

  revalidatePath("/settings/lunch-lists");
  revalidatePath("/family", "layout");
  return undefined;
}

const toggleSchema = z.object({
  componentId: uuidish,
  active: z.enum(["true", "false"]).transform((value) => value === "true"),
});

/**
 * Activates/deactivates a component. Deactivated components disappear from
 * the kid builder's options (slice 3) but keep history intact — there is no
 * delete. RLS enforces adults-only + own-household.
 */
export async function toggleLunchComponentAction(
  _prevState: LunchComponentState,
  formData: FormData,
): Promise<LunchComponentState> {
  const parsed = toggleSchema.safeParse({
    componentId: formData.get("componentId"),
    active: formData.get("active"),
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
    return { error: "Only adults can edit the lists." };
  }

  const { error } = await supabase
    .from("lunch_components")
    .update({ active: parsed.data.active })
    .eq("id", parsed.data.componentId);

  if (error) {
    return { error: "Could not update it. Please try again." };
  }

  revalidatePath("/settings/lunch-lists");
  revalidatePath("/family", "layout");
  return undefined;
}
