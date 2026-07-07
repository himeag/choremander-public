import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Join-flow fixtures. Redemption tests create an ISOLATED household + invite
// per test (never consume the seeded demo invite or mutate the seeded
// households — other specs assert their exact state).
//
// Fixtures are built through the real product paths — signUp (email
// confirmation is off, so a session returns immediately) + the
// create_household RPC + an RLS-scoped invitation insert. The GoTrue *admin*
// API is deliberately avoided: the local stack issues sb_secret keys that
// PostgREST accepts but GoTrue's admin endpoints reject.

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
export const FIXTURE_PASSWORD = "test-password-123";

// Service-role PostgREST client for verification + cleanup (bypasses RLS).
export const admin = createClient(URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

export type InviteFixture = {
  token: string;
  invitationId: string;
  householdId: string;
  householdName: string;
  ownerUserId: string;
};

let counter = 0;

function uniqueSuffix() {
  return `${Date.now()}-${process.pid}-${counter++}-${Math.floor(Math.random() * 1e6)}`;
}

/** Signs up a brand-new user and returns a client authenticated as them. */
export async function signUpApiUser(prefix: string): Promise<{
  client: SupabaseClient;
  userId: string;
  email: string;
}> {
  const email = `${prefix}-${uniqueSuffix()}@choremander.local`;
  const client = createClient(URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.signUp({
    email,
    password: FIXTURE_PASSWORD,
  });
  if (error) throw new Error(`signUp failed for ${email}: ${error.message}`);
  return { client, userId: data.user!.id, email };
}

export type HouseholdFixture = {
  client: SupabaseClient;
  ownerUserId: string;
  ownerEmail: string;
  householdId: string;
  householdName: string;
};

/** A fresh adult + their own household, isolated from the seeded fixtures. */
export async function createHouseholdFixture(
  prefix = "fixture-owner",
): Promise<HouseholdFixture> {
  const householdName = `Fixture Household ${uniqueSuffix()}`;
  const owner = await signUpApiUser(prefix);

  const { data: householdId, error: rpcError } = await owner.client.rpc(
    "create_household",
    { p_name: householdName, p_display_name: "Fixture Adult" },
  );
  if (rpcError) throw new Error(`create_household failed: ${rpcError.message}`);

  return {
    client: owner.client,
    ownerUserId: owner.userId,
    ownerEmail: owner.email,
    householdId: householdId as string,
    householdName,
  };
}

export async function destroyHouseholdFixture(householdId: string) {
  const { error } = await admin
    .from("households")
    .delete()
    .eq("id", householdId);
  // A silent failure here leaks rows into the shared local DB — fail loud.
  if (error) throw error;
}

export async function createInviteFixture(
  role: "adult" | "kid" = "adult",
): Promise<InviteFixture> {
  const householdName = `Join Fixture ${uniqueSuffix()}`;

  const owner = await signUpApiUser("join-owner");

  const { data: householdId, error: rpcError } = await owner.client.rpc(
    "create_household",
    { p_name: householdName, p_display_name: "Fixture Adult" },
  );
  if (rpcError) throw new Error(`create_household failed: ${rpcError.message}`);

  const { data: member, error: memberError } = await owner.client
    .from("household_members")
    .select("id")
    .eq("user_id", owner.userId)
    .single();
  if (memberError) throw memberError;

  const { data: invite, error: inviteError } = await owner.client
    .from("household_invitations")
    .insert({
      household_id: householdId,
      role,
      created_by: member.id,
    })
    .select("id, token")
    .single();
  if (inviteError) throw inviteError;

  return {
    token: invite.token,
    invitationId: invite.id,
    householdId: householdId as string,
    householdName,
    ownerUserId: owner.userId,
  };
}

export async function destroyInviteFixture(fixture: InviteFixture) {
  // Household delete cascades members + invitations. The fixture auth user
  // stays behind (household-less), matching the existing fresh-signup
  // pattern — GoTrue admin deletion isn't available with sb_secret keys.
  await admin.from("households").delete().eq("id", fixture.householdId);
}
