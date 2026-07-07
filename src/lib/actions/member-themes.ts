"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient } from "@/lib/supabase/server";
import { getMembershipForUser } from "@/lib/supabase/queries";
import { MEMBER_THEME_IDS } from "@/lib/member-themes";

const schema = z.object({
  memberId: uuidish,
  theme: z.enum(MEMBER_THEME_IDS).nullable(),
});

export type ThemeResult = { error: string } | { ok: true };

/**
 * Sets (or, with null, clears) a member's avatar+palette pair. The write goes
 * through the set_member_theme SECURITY DEFINER RPC, which enforces
 * own-member-or-adult and the curated set; the membership check here just
 * produces a friendlier error than a raw raise.
 */
export async function setMemberThemeAction(input: {
  memberId: string;
  theme: string | null;
}): Promise<ThemeResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { error: "That look isn't one of the choices." };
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
    return { error: "You can only pick your own look." };
  }

  const { error } = await supabase.rpc("set_member_theme", {
    p_member_id: parsed.data.memberId,
    p_theme: parsed.data.theme,
  });

  if (error) {
    return { error: "Couldn't save that look. Try again?" };
  }

  revalidatePath(`/members/${parsed.data.memberId}`);
  return { ok: true };
}
