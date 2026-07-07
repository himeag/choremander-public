"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { uuidish } from "@/lib/actions/validation";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getMembershipForUser } from "@/lib/supabase/queries";

const childSchema = z.object({
  displayName: z.string().trim().min(1, "A name is required").max(80),
  email: z.string().trim().email("A valid email is required"),
  // Matches Supabase's minimum_password_length.
  password: z.string().min(6, "The password needs at least 6 characters"),
});

export type CreateChildState =
  | { success: string }
  | { error: string }
  | undefined;

/**
 * Directly creates a child account: a real auth user + a household_members
 * row with role='kid', provisioned by an adult in one server-side step. The
 * kid can sign in at /login immediately.
 *
 * Implementation note: the auth user is created via a throwaway server-side
 * signUp (email confirmation is off, so the account is active immediately)
 * rather than the GoTrue admin API — the local stack signs tokens with ES256
 * and rejects the admin API's available keys, and signUp behaves identically
 * in every environment. The membership insert uses the service-role key
 * (server-side only; RLS deliberately has no INSERT policy for members).
 */
export async function createChildAction(
  _prevState: CreateChildState,
  formData: FormData,
): Promise<CreateChildState> {
  const parsed = childSchema.safeParse({
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password"),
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
    return { error: "Only adults can create child accounts." };
  }

  // Throwaway anon client: creates the kid's auth user without touching the
  // calling adult's cookie session.
  const signupClient = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { data: signUpData, error: signUpError } =
    await signupClient.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
    });

  if (signUpError || !signUpData.user) {
    if (signUpError?.code === "user_already_exists") {
      return { error: "That email already has an account. Pick another." };
    }
    return { error: "Could not create the account. Please try again." };
  }

  const serviceClient = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const { error: memberError } = await serviceClient
    .from("household_members")
    .insert({
      household_id: membership.household_id,
      user_id: signUpData.user.id,
      display_name: parsed.data.displayName,
      role: "kid",
    });

  if (memberError) {
    // The auth user stays behind household-less (harmless: they'd land on
    // onboarding); GoTrue admin deletion isn't available here.
    return { error: "Could not add the child to the household. Please try again." };
  }

  revalidatePath("/settings/members");
  revalidatePath("/family", "layout");
  return { success: parsed.data.displayName };
}

const updateSchema = z.object({
  memberId: uuidish,
  displayName: z.string().trim().min(1, "A name is required").max(80),
  role: z.enum(["adult", "kid"]),
});

export type UpdateMemberState =
  | { success: true }
  | { error: string }
  | undefined;

/**
 * Edits a member's display name / role via the SECURITY DEFINER
 * `admin_update_member` function, which enforces adults-only, own-household,
 * and the nobody-changes-their-own-role rule at the DB layer.
 */
export async function updateMemberAction(
  _prevState: UpdateMemberState,
  formData: FormData,
): Promise<UpdateMemberState> {
  const parsed = updateSchema.safeParse({
    memberId: formData.get("memberId"),
    displayName: formData.get("displayName"),
    role: formData.get("role"),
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

  const { error } = await supabase.rpc("admin_update_member", {
    p_member_id: parsed.data.memberId,
    p_display_name: parsed.data.displayName,
    p_role: parsed.data.role,
  });

  if (error) {
    if (error.message.includes("cannot_change_own_role")) {
      return { error: "You can't change your own role." };
    }
    return { error: "Could not update the member. Please try again." };
  }

  revalidatePath("/settings/members");
  revalidatePath("/family", "layout");
  return { success: true };
}

const resetSchema = z.object({
  memberId: uuidish,
  password: z.string().min(6, "The password needs at least 6 characters"),
});

export type ResetPasswordState =
  | { success: true }
  | { error: string }
  | undefined;

/**
 * Resets a KID's password via the SECURITY DEFINER
 * `admin_reset_member_password` function (adults-only, own household, kid
 * accounts only — adult credentials are personal and never resettable).
 */
export async function resetMemberPasswordAction(
  _prevState: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const parsed = resetSchema.safeParse({
    memberId: formData.get("memberId"),
    password: formData.get("password"),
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

  const { error } = await supabase.rpc("admin_reset_member_password", {
    p_member_id: parsed.data.memberId,
    p_new_password: parsed.data.password,
  });

  if (error) {
    return { error: "Could not reset the password. Please try again." };
  }

  revalidatePath("/settings/members");
  revalidatePath("/family", "layout");
  return { success: true };
}
