import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import {
  getMembershipForUser,
  type Household,
  type Membership,
} from "@/lib/supabase/queries";

/**
 * Two-tier gate for household-scoped pages:
 *   1. signed in?          → else redirect to /login
 *   2. has a household?     → else redirect to /onboarding
 * Returns the resolved user + household + membership (incl. role) for the
 * page to use.
 */
export async function requireHousehold(): Promise<{
  user: User;
  household: Household;
  membership: Membership;
}> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const membership = await getMembershipForUser(supabase, user.id);
  if (!membership) {
    redirect("/onboarding");
  }

  return { user, household: membership.household, membership };
}

/**
 * Third tier on top of requireHousehold: the member must be an adult.
 * Kids are sent back to /settings (UI convenience — RLS enforces the same
 * boundary on every write regardless).
 */
export async function requireAdult(): Promise<{
  user: User;
  household: Household;
  membership: Membership;
}> {
  const resolved = await requireHousehold();
  if (resolved.membership.role !== "adult") {
    redirect("/settings");
  }
  return resolved;
}
