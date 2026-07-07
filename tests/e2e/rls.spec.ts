import { test, expect } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  createHouseholdFixture,
  destroyHouseholdFixture,
} from "./helpers/invite-fixtures";

// API-level RLS suite: talks straight to the local Supabase stack as each
// seeded user and asserts the *enforcement layer* (not the UI) holds every
// permission invariant — forged inputs included. Fixtures from
// supabase/seed.sql:
//   test@         adult of Test Household  (b1)
//   kid@          kid   of Test Household  (b1)
//   other-adult@  adult of Other Household (b3)
//   newuser@      no household
//   invite d1 pending (token repeat('a1',32)) in b1

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const PASSWORD = "test-password-123";

const TEST_HOUSEHOLD = "00000000-0000-0000-0000-0000000000b1";
const OTHER_HOUSEHOLD = "00000000-0000-0000-0000-0000000000b3";
const PENDING_INVITE_ID = "00000000-0000-0000-0000-0000000000d1";
const ADULT_MEMBER_ID = "00000000-0000-0000-0000-0000000000c1";
const KID_MEMBER_ID = "00000000-0000-0000-0000-0000000000c3";
const KID_USER_ID = "00000000-0000-0000-0000-0000000000a4";

function anonClient(): SupabaseClient {
  return createClient(URL, ANON_KEY, { auth: { persistSession: false } });
}

// Never call signOut() on these — Supabase sign-out is global and would
// revoke the storage-state session the browser specs depend on.
async function signedInClient(email: string): Promise<SupabaseClient> {
  const client = anonClient();
  const { error } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return client;
}

const admin = createClient(URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

test.describe("RLS: member visibility", () => {
  test("a kid reads the full member list of their own household", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const { data, error } = await kid.from("household_members").select("*");
    expect(error).toBeNull();
    const households = new Set(data!.map((m) => m.household_id));
    expect(households).toEqual(new Set([TEST_HOUSEHOLD]));
    const names = data!.map((m) => m.display_name).sort();
    expect(names).toEqual(["Kid Tester", "Test User"]);
  });

  test("a member of another household sees none of Test Household's rows", async () => {
    const other = await signedInClient("other-adult@choremander.local");
    const { data } = await other.from("household_members").select("*");
    expect(data!.every((m) => m.household_id === OTHER_HOUSEHOLD)).toBe(true);

    const { data: households } = await other.from("households").select("*");
    expect(households!.map((h) => h.id)).toEqual([OTHER_HOUSEHOLD]);
  });

  test("a household-less user sees no members and no households", async () => {
    const newuser = await signedInClient("newuser@choremander.local");
    const { data: members } = await newuser.from("household_members").select("*");
    expect(members).toEqual([]);
    const { data: households } = await newuser.from("households").select("*");
    expect(households).toEqual([]);
  });
});

test.describe("RLS: invitations", () => {
  test("an adult creates an invitation with an unguessable single-use token", async () => {
    const adult = await signedInClient("test@choremander.local");
    const { data, error } = await adult
      .from("household_invitations")
      .insert({
        household_id: TEST_HOUSEHOLD,
        role: "adult",
        created_by: ADULT_MEMBER_ID,
      })
      .select("id, token, status, expires_at")
      .single();

    expect(error).toBeNull();
    expect(data!.token).toMatch(/^[0-9a-f]{64}$/);
    expect(data!.status).toBe("pending");
    expect(new Date(data!.expires_at).getTime()).toBeGreaterThan(Date.now());

    // Cleanup so local reruns don't accumulate pending invites.
    await admin.from("household_invitations").delete().eq("id", data!.id);
  });

  test("a kid cannot create an invitation", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const { error } = await kid.from("household_invitations").insert({
      household_id: TEST_HOUSEHOLD,
      role: "adult",
      created_by: KID_MEMBER_ID,
    });
    expect(error).not.toBeNull();
  });

  test("an adult cannot forge an invitation into another household", async () => {
    const other = await signedInClient("other-adult@choremander.local");
    const { error } = await other.from("household_invitations").insert({
      household_id: TEST_HOUSEHOLD, // forged: not their household
      role: "adult",
      created_by: ADULT_MEMBER_ID, // forged: someone else's member row
    });
    expect(error).not.toBeNull();
  });

  test("an invitation cannot be born pre-accepted", async () => {
    const adult = await signedInClient("test@choremander.local");
    const { error } = await adult.from("household_invitations").insert({
      household_id: TEST_HOUSEHOLD,
      role: "adult",
      created_by: ADULT_MEMBER_ID,
      status: "accepted", // forged
      accepted_by: KID_USER_ID, // forged
    });
    expect(error).not.toBeNull();
  });

  test("kids and outsiders cannot read invitations (tokens stay secret)", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const { data: kidView } = await kid.from("household_invitations").select("*");
    expect(kidView).toEqual([]);

    const other = await signedInClient("other-adult@choremander.local");
    const { data: otherView } = await other
      .from("household_invitations")
      .select("*")
      .eq("household_id", TEST_HOUSEHOLD);
    expect(otherView).toEqual([]);

    const { data: anonView, error: anonError } = await anonClient()
      .from("household_invitations")
      .select("*");
    if (!anonError) {
      expect(anonView).toEqual([]);
    }
  });

  test("only adults of the owning household can revoke", async () => {
    // Cross-household adult: no effect.
    const other = await signedInClient("other-adult@choremander.local");
    await other
      .from("household_invitations")
      .update({ status: "revoked" })
      .eq("id", PENDING_INVITE_ID);

    // Kid of the owning household: no effect.
    const kid = await signedInClient("kid@choremander.local");
    await kid
      .from("household_invitations")
      .update({ status: "revoked" })
      .eq("id", PENDING_INVITE_ID);

    const { data } = await admin
      .from("household_invitations")
      .select("status")
      .eq("id", PENDING_INVITE_ID)
      .single();
    expect(data!.status).toBe("pending");
  });
});

test.describe("RLS: membership writes are locked down", () => {
  test("nobody can insert membership rows directly — not even into their own household", async () => {
    const adult = await signedInClient("test@choremander.local");
    const { error } = await adult.from("household_members").insert({
      household_id: TEST_HOUSEHOLD,
      user_id: KID_USER_ID,
      display_name: "Forged",
      role: "adult",
    });
    expect(error).not.toBeNull();

    // A household-less user can't self-insert into someone else's household.
    const newuser = await signedInClient("newuser@choremander.local");
    const {
      data: { user },
    } = await newuser.auth.getUser();
    const { error: selfInsert } = await newuser.from("household_members").insert({
      household_id: TEST_HOUSEHOLD,
      user_id: user!.id,
      display_name: "Gatecrasher",
      role: "adult",
    });
    expect(selfInsert).not.toBeNull();
  });

  test("no member can change their own role", async () => {
    const kid = await signedInClient("kid@choremander.local");
    await kid
      .from("household_members")
      .update({ role: "adult" })
      .eq("id", KID_MEMBER_ID);

    const { data } = await admin
      .from("household_members")
      .select("role")
      .eq("id", KID_MEMBER_ID)
      .single();
    expect(data!.role).toBe("kid");
  });

  test("create_household is rejected for a user who already has one", async () => {
    const adult = await signedInClient("test@choremander.local");
    const { error } = await adult.rpc("create_household", {
      p_name: "Second Household",
      p_display_name: "Test User",
    });
    expect(error).not.toBeNull();
    expect(error!.message).toContain("already_in_household");

    // One household per user still holds.
    const { count } = await admin
      .from("household_members")
      .select("*", { count: "exact", head: true })
      .eq("user_id", "00000000-0000-0000-0000-0000000000a1");
    expect(count).toBe(1);
  });

  test("create_household requires authentication", async () => {
    const { error } = await anonClient().rpc("create_household", {
      p_name: "Anon Household",
      p_display_name: "Nobody",
    });
    expect(error).not.toBeNull();
  });
});

test.describe("RLS: lunches and lunch items", () => {
  const KID_READY_LUNCH = "00000000-0000-0000-0000-0000000000f1"; // mon, ready
  const KID_DRAFT_LUNCH = "00000000-0000-0000-0000-0000000000f4"; // thu, draft
  const ADULT_DRAFT_LUNCH = "00000000-0000-0000-0000-0000000000f5"; // fri, draft

  async function componentId(name: string, category: string) {
    const { data } = await admin
      .from("lunch_components")
      .select("id")
      .eq("household_id", TEST_HOUSEHOLD)
      .eq("category", category)
      .eq("name", name)
      .single();
    return data!.id as string;
  }

  test("every member sees the whole household's lunches — and no other household's", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const { data } = await kid.from("lunches").select("id, member_id");
    const ids = data!.map((l) => l.id);
    expect(ids).toContain(KID_DRAFT_LUNCH);
    expect(ids).toContain(ADULT_DRAFT_LUNCH); // the adult's lunch is visible too

    const other = await signedInClient("other-adult@choremander.local");
    const { data: otherView } = await other.from("lunches").select("id");
    expect(otherView!.map((l) => l.id)).not.toContain(KID_DRAFT_LUNCH);
  });

  test("a kid cannot start a lunch for another member or born-ready", async () => {
    const kid = await signedInClient("kid@choremander.local");

    const { error: forgedMember } = await kid.from("lunches").insert({
      household_id: TEST_HOUSEHOLD,
      member_id: ADULT_MEMBER_ID, // someone else's lunch
      weekday: "sat",
    });
    expect(forgedMember).not.toBeNull();

    const { error: forgedStatus } = await kid.from("lunches").insert({
      household_id: TEST_HOUSEHOLD,
      member_id: KID_MEMBER_ID,
      weekday: "sat",
      status: "ready", // must be born draft
    });
    expect(forgedStatus).not.toBeNull();
  });

  test("a kid flips their own lunch draft<->ready but never to processed", async () => {
    const kid = await signedInClient("kid@choremander.local");

    // ready -> draft -> ready (reversible until processed)
    const { error: toDraft } = await kid
      .from("lunches")
      .update({ status: "draft" })
      .eq("id", KID_READY_LUNCH);
    expect(toDraft).toBeNull();
    const { error: backToReady } = await kid
      .from("lunches")
      .update({ status: "ready" })
      .eq("id", KID_READY_LUNCH);
    expect(backToReady).toBeNull();

    // processed is adult-only; the kid's forged write must not stick.
    await kid
      .from("lunches")
      .update({ status: "processed" })
      .eq("id", KID_READY_LUNCH);
    const { data } = await admin
      .from("lunches")
      .select("status")
      .eq("id", KID_READY_LUNCH)
      .single();
    expect(data!.status).toBe("ready");
  });

  test("a kid cannot edit a sibling/adult member's lunch; an adult can edit anyone's", async () => {
    const kid = await signedInClient("kid@choremander.local");
    await kid
      .from("lunches")
      .update({ status: "ready" })
      .eq("id", ADULT_DRAFT_LUNCH);
    const { data: after } = await admin
      .from("lunches")
      .select("status")
      .eq("id", ADULT_DRAFT_LUNCH)
      .single();
    expect(after!.status).toBe("draft"); // untouched

    const adult = await signedInClient("test@choremander.local");
    const { error } = await adult
      .from("lunches")
      .update({ status: "ready" })
      .eq("id", KID_DRAFT_LUNCH);
    expect(error).toBeNull();
    // restore seed state
    await admin
      .from("lunches")
      .update({ status: "draft" })
      .eq("id", KID_DRAFT_LUNCH);
  });

  test("clear-a-day: only editable DRAFTS are deletable, only by their household", async () => {
    // Stage everything in the OTHER household — its lunches are untouched by
    // every parallel spec, so no weekday-slot races (per the parallel-safety
    // conventions in docs/testing.md).
    const OTHER_MEMBER = "00000000-0000-0000-0000-0000000000c4";
    const stage = async (weekday: string, status: string) => {
      const { data } = await admin
        .from("lunches")
        .insert({
          household_id: OTHER_HOUSEHOLD,
          member_id: OTHER_MEMBER,
          weekday,
          status,
        })
        .select("id")
        .single();
      return data!.id as string;
    };
    const stillExists = async (id: string) => {
      const { data } = await admin
        .from("lunches")
        .select("id")
        .eq("id", id)
        .maybeSingle();
      return data !== null;
    };
    await admin
      .from("lunches")
      .delete()
      .eq("member_id", OTHER_MEMBER)
      .neq("status", "processed");
    const draft = await stage("mon", "draft");
    const ready = await stage("tue", "ready");
    const processed = await stage("wed", "processed");

    try {
      // A member of ANOTHER household (adult or kid) can't clear it.
      const outsideAdult = await signedInClient("test@choremander.local");
      await outsideAdult.from("lunches").delete().eq("id", draft);
      const outsideKid = await signedInClient("kid@choremander.local");
      await outsideKid.from("lunches").delete().eq("id", draft);
      expect(await stillExists(draft)).toBe(true);

      // Ready and processed rows are undeletable even for the owning adult.
      const owner = await signedInClient("other-adult@choremander.local");
      await owner.from("lunches").delete().eq("id", ready);
      await owner.from("lunches").delete().eq("id", processed);
      expect(await stillExists(ready)).toBe(true);
      expect(await stillExists(processed)).toBe(true);

      // The owner clears their own draft (items go with it).
      await owner.from("lunches").delete().eq("id", draft);
      expect(await stillExists(draft)).toBe(false);
    } finally {
      await admin
        .from("lunches")
        .delete()
        .in("id", [draft, ready, processed]);
    }
  });

  test("locked lunches stay adult-reachable; ARCHIVED lunches are immutable to everyone", async () => {
    // The week-lock slice moved the immutability boundary: processed
    // (locked) rows stay open to adults for pick fixes; archived rows are
    // settled history. Kid lock-out is covered in week-lock.spec. Staged in
    // the OTHER household (its sun slot is untouched by parallel specs).
    const OTHER_HOUSEHOLD = "00000000-0000-0000-0000-0000000000b3";
    const OTHER_MEMBER = "00000000-0000-0000-0000-0000000000c4";
    const { data: staged } = await admin
      .from("lunches")
      .insert({
        household_id: OTHER_HOUSEHOLD,
        member_id: OTHER_MEMBER,
        weekday: "sun",
        status: "processed",
      })
      .select("id")
      .single();

    try {
      // Locked (processed, unarchived): the owning household's adult can
      // still update it — the RLS reach behind post-processing pick fixes.
      const adult = await signedInClient("other-adult@choremander.local");
      const { error: unlockError } = await adult
        .from("lunches")
        .update({ status: "draft" })
        .eq("id", staged!.id);
      expect(unlockError).toBeNull();
      const { data: unlocked } = await admin
        .from("lunches")
        .select("status")
        .eq("id", staged!.id)
        .single();
      expect(unlocked!.status).toBe("draft");

      // Archived: immutable to every client-side caller, adults included.
      await admin
        .from("lunches")
        .update({ status: "processed", archived_at: new Date().toISOString() })
        .eq("id", staged!.id);
      await adult
        .from("lunches")
        .update({ status: "draft" })
        .eq("id", staged!.id);
      const { data: after } = await admin
        .from("lunches")
        .select("status")
        .eq("id", staged!.id)
        .single();
      expect(after!.status).toBe("processed");
    } finally {
      await admin.from("lunches").delete().eq("id", staged!.id);
    }
  });

  test("picks: only active, same-category, same-household components — and only on your own draft", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const veggie = await componentId("Baby carrots", "veggie");

    // Stage this test's OWN lunches (kid fri draft + kid sun ready): sibling
    // tests flip the seeded fixtures' statuses concurrently, so sharing them
    // makes the draft-only policy checks racy. A dedicated inactive component
    // avoids toggling a shared default for the same reason.
    await admin
      .from("lunches")
      .delete()
      .eq("member_id", KID_MEMBER_ID)
      .in("weekday", ["fri", "sun"])
      .neq("status", "processed"); // never sweep the immutability test's row
    const { data: draftLunch } = await admin
      .from("lunches")
      .insert({
        household_id: TEST_HOUSEHOLD,
        member_id: KID_MEMBER_ID,
        weekday: "fri",
        status: "draft",
      })
      .select("id")
      .single();
    const { data: readyLunch } = await admin
      .from("lunches")
      .insert({
        household_id: TEST_HOUSEHOLD,
        member_id: KID_MEMBER_ID,
        weekday: "sun",
        status: "ready",
      })
      .select("id")
      .single();
    const { data: inactiveComponent } = await admin
      .from("lunch_components")
      .insert({
        household_id: TEST_HOUSEHOLD,
        category: "fruit",
        name: `RLS Inactive Fruit ${Date.now()}`,
        active: false,
      })
      .select("id")
      .single();

    try {
      // Happy path: kid picks a veggie for their own draft.
      const { error: ok } = await kid.from("lunch_items").insert({
        lunch_id: draftLunch!.id,
        category: "veggie",
        component_id: veggie,
      });
      expect(ok).toBeNull();

      // Cross-category forge: a veggie component in the fruit slot.
      const { error: wrongCategory } = await kid.from("lunch_items").insert({
        lunch_id: draftLunch!.id,
        category: "fruit",
        component_id: veggie,
      });
      expect(wrongCategory).not.toBeNull();

      // Inactive component.
      const { error: inactive } = await kid.from("lunch_items").insert({
        lunch_id: draftLunch!.id,
        category: "fruit",
        component_id: inactiveComponent!.id,
      });
      expect(inactive).not.toBeNull();

      // Someone else's lunch.
      const { error: notYours } = await kid.from("lunch_items").insert({
        lunch_id: ADULT_DRAFT_LUNCH,
        category: "dessert",
        component_id: await componentId("Cookie", "dessert"),
      });
      expect(notYours).not.toBeNull();

      // A ready lunch is not editable (un-ready first).
      const { error: readyLocked } = await kid.from("lunch_items").insert({
        lunch_id: readyLunch!.id,
        category: "dessert",
        component_id: await componentId("Cookie", "dessert"),
      });
      expect(readyLocked).not.toBeNull();

      // One pick per category: a second plain insert collides.
      const { error: duplicate } = await kid.from("lunch_items").insert({
        lunch_id: draftLunch!.id,
        category: "veggie",
        component_id: await componentId("Cucumber slices", "veggie"),
      });
      expect(duplicate).not.toBeNull();
    } finally {
      await admin
        .from("lunches")
        .delete()
        .in("id", [draftLunch!.id, readyLunch!.id]);
      await admin
        .from("lunch_components")
        .delete()
        .eq("id", inactiveComponent!.id);
    }
  });
});

test.describe("RLS: lunch components", () => {
  test("any member reads their own household's components and nothing else", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const { data, error } = await kid.from("lunch_components").select("household_id");
    expect(error).toBeNull();
    // At least the shipped default set — parallel specs may add temporaries,
    // so the exact-count assertion lives in the fresh-household test below.
    expect(data!.length).toBeGreaterThanOrEqual(50);
    expect(new Set(data!.map((c) => c.household_id))).toEqual(
      new Set([TEST_HOUSEHOLD]),
    );

    const { data: anonView, error: anonError } = await anonClient()
      .from("lunch_components")
      .select("id");
    if (!anonError) {
      expect(anonView).toEqual([]);
    }
  });

  test("a kid cannot add or edit components", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const { error } = await kid.from("lunch_components").insert({
      household_id: TEST_HOUSEHOLD,
      category: "dessert",
      name: "Kid Contraband",
    });
    expect(error).not.toBeNull();

    // Update attempt silently matches zero rows; verify nothing changed.
    const { data: target } = await admin
      .from("lunch_components")
      .select("id, active")
      .eq("household_id", TEST_HOUSEHOLD)
      .eq("name", "Cookie")
      .single();
    await kid
      .from("lunch_components")
      .update({ active: false })
      .eq("id", target!.id);
    const { data: after } = await admin
      .from("lunch_components")
      .select("active")
      .eq("id", target!.id)
      .single();
    expect(after!.active).toBe(true);
  });

  test("an adult curates only their own household", async () => {
    const adult = await signedInClient("test@choremander.local");

    // Own household: insert + deactivate + reactivate all work.
    const { data: created, error } = await adult
      .from("lunch_components")
      .insert({
        household_id: TEST_HOUSEHOLD,
        category: "veggie",
        name: "RLS Test Radish",
        allergens: [],
      })
      .select("id, active")
      .single();
    expect(error).toBeNull();
    expect(created!.active).toBe(true);

    const { error: updateError } = await adult
      .from("lunch_components")
      .update({ active: false })
      .eq("id", created!.id);
    expect(updateError).toBeNull();

    // Another household: insert is rejected, update matches nothing.
    const { error: forgedInsert } = await adult.from("lunch_components").insert({
      household_id: OTHER_HOUSEHOLD,
      category: "veggie",
      name: "Forged Radish",
    });
    expect(forgedInsert).not.toBeNull();

    const { data: otherRow } = await admin
      .from("lunch_components")
      .select("id")
      .eq("household_id", OTHER_HOUSEHOLD)
      .eq("name", "Cookie")
      .single();
    await adult
      .from("lunch_components")
      .update({ active: false })
      .eq("id", otherRow!.id);
    const { data: otherAfter } = await admin
      .from("lunch_components")
      .select("active")
      .eq("id", otherRow!.id)
      .single();
    expect(otherAfter!.active).toBe(true);

    // No DELETE path, even for adults of the owning household.
    await adult.from("lunch_components").delete().eq("id", created!.id);
    const { data: stillThere } = await admin
      .from("lunch_components")
      .select("id")
      .eq("id", created!.id)
      .single();
    expect(stillThere).not.toBeNull();

    // Cleanup so reruns don't accumulate.
    await admin.from("lunch_components").delete().eq("id", created!.id);
  });

  test("a household created via create_household starts with the full default set", async () => {
    // Fresh user so create_household succeeds (one household per user).
    const email = `components-seed-${Date.now()}@choremander.local`;
    const client = anonClient();
    const { error: signUpError } = await client.auth.signUp({
      email,
      password: PASSWORD,
    });
    expect(signUpError).toBeNull();

    const { data: householdId, error } = await client.rpc("create_household", {
      p_name: "Seeded Household",
      p_display_name: "Seed Tester",
    });
    expect(error).toBeNull();

    const { data: components } = await client
      .from("lunch_components")
      .select("category")
      .eq("household_id", householdId);
    const byCategory = new Map<string, number>();
    for (const c of components!) {
      byCategory.set(c.category, (byCategory.get(c.category) ?? 0) + 1);
    }
    expect(byCategory.get("protein")).toBe(11);
    expect(byCategory.get("carb")).toBe(10);
    expect(byCategory.get("veggie")).toBe(10);
    expect(byCategory.get("fruit")).toBe(10);
    expect(byCategory.get("dessert")).toBe(9);

    // Cleanup the household (cascades members + components). The auth user
    // stays behind household-less — harmless locally, cleared by db reset.
    await admin.from("households").delete().eq("id", householdId);
  });
});

test.describe("RLS: grocery list", () => {
  const SEEDED_LIST = "00000000-0000-0000-0000-0000000000e1";

  // Stage this suite's OWN items on the seeded list (unique rows nobody else
  // reads) — the seeded demo items are shared fixtures and stay untouched.
  async function stageItem(overrides: {
    added_by: string;
    checked?: boolean;
    archived_at?: string;
  }) {
    const { data, error } = await admin
      .from("grocery_items")
      .insert({
        list_id: SEEDED_LIST,
        name: `RLS Stage ${Date.now()}-${Math.floor(Math.random() * 1e6)}`,
        ...overrides,
      })
      .select("id")
      .single();
    if (error) throw error;
    return data!.id as string;
  }

  test("household-wide read; nothing leaks across households", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const { data, error } = await kid
      .from("grocery_items")
      .select("id, list_id")
      .eq("list_id", SEEDED_LIST);
    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThanOrEqual(3); // the seeded demo items

    const other = await signedInClient("other-adult@choremander.local");
    const { data: otherItems } = await other
      .from("grocery_items")
      .select("id");
    expect(otherItems).toEqual([]);
    const { data: otherLists } = await other.from("grocery_lists").select("id");
    expect(otherLists).toEqual([]);

    const { data: anonView, error: anonError } = await anonClient()
      .from("grocery_items")
      .select("id");
    if (!anonError) {
      expect(anonView).toEqual([]);
    }
  });

  test("a kid adds an ad-hoc item as themself — and only that shape", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const name = `RLS Kid Add ${Date.now()}`;

    const { data: created, error } = await kid
      .from("grocery_items")
      .insert({ list_id: SEEDED_LIST, name, added_by: KID_MEMBER_ID })
      .select("id, source, checked, archived_at")
      .single();
    expect(error).toBeNull();
    expect(created!.source).toBe("adhoc");
    expect(created!.checked).toBe(false);
    expect(created!.archived_at).toBeNull();

    // Forgeries: as someone else, born-checked, born-archived, non-adhoc.
    const forged: Record<string, unknown>[] = [
      { list_id: SEEDED_LIST, name, added_by: ADULT_MEMBER_ID },
      { list_id: SEEDED_LIST, name, added_by: KID_MEMBER_ID, checked: true },
      {
        list_id: SEEDED_LIST,
        name,
        added_by: KID_MEMBER_ID,
        archived_at: new Date().toISOString(),
      },
      { list_id: SEEDED_LIST, name, added_by: KID_MEMBER_ID, source: "lunch" },
    ];
    for (const attempt of forged) {
      const { error: forgedError } = await kid
        .from("grocery_items")
        .insert(attempt);
      expect(forgedError).not.toBeNull();
    }

    await admin.from("grocery_items").delete().eq("id", created!.id);
  });

  test("an outsider cannot add to another household's list", async () => {
    const other = await signedInClient("other-adult@choremander.local");
    const { data: member } = await other
      .from("household_members")
      .select("id")
      .single();
    const { error } = await other.from("grocery_items").insert({
      list_id: SEEDED_LIST,
      name: "Forged groceries",
      added_by: member!.id,
    });
    expect(error).not.toBeNull();
  });

  test("any member toggles any active item; archiving is adult-only and one-way", async () => {
    // An adult-added item the kid will toggle (any-member invariant).
    const itemId = await stageItem({ added_by: ADULT_MEMBER_ID });

    try {
      const kid = await signedInClient("kid@choremander.local");
      const { data: toggled, error: toggleError } = await kid
        .from("grocery_items")
        .update({ checked: true })
        .eq("id", itemId)
        .select("checked");
      expect(toggleError).toBeNull();
      expect(toggled).toHaveLength(1);

      // Kid tries to archive — must not stick.
      await kid
        .from("grocery_items")
        .update({ archived_at: new Date().toISOString() })
        .eq("id", itemId);
      const { data: afterKid } = await admin
        .from("grocery_items")
        .select("archived_at")
        .eq("id", itemId)
        .single();
      expect(afterKid!.archived_at).toBeNull();

      // Adult archives; then the row is immutable to clients — even adults.
      const adult = await signedInClient("test@choremander.local");
      const { data: archived, error: archiveError } = await adult
        .from("grocery_items")
        .update({ archived_at: new Date().toISOString() })
        .eq("id", itemId)
        .select("id");
      expect(archiveError).toBeNull();
      expect(archived).toHaveLength(1);

      await adult
        .from("grocery_items")
        .update({ checked: false, archived_at: null })
        .eq("id", itemId);
      const { data: final } = await admin
        .from("grocery_items")
        .select("checked, archived_at")
        .eq("id", itemId)
        .single();
      expect(final!.checked).toBe(true); // untouched
      expect(final!.archived_at).not.toBeNull(); // still archived
    } finally {
      await admin.from("grocery_items").delete().eq("id", itemId);
    }
  });

  test("no client-side deletes, even for adults", async () => {
    const itemId = await stageItem({ added_by: ADULT_MEMBER_ID });
    try {
      const adult = await signedInClient("test@choremander.local");
      await adult.from("grocery_items").delete().eq("id", itemId);
      const { data } = await admin
        .from("grocery_items")
        .select("id")
        .eq("id", itemId)
        .maybeSingle();
      expect(data).not.toBeNull();
    } finally {
      await admin.from("grocery_items").delete().eq("id", itemId);
    }
  });

  test("list creation: own household only, one per household", async () => {
    // A fresh fixture household has no list yet — the clean canvas for
    // INSERT-policy checks (the seeded households already have theirs).
    const fixture = await createHouseholdFixture("grocery-rls");
    try {
      // An outsider can't mint a list for someone else's household.
      const other = await signedInClient("other-adult@choremander.local");
      const { error: forged } = await other
        .from("grocery_lists")
        .insert({ household_id: fixture.householdId });
      expect(forged).not.toBeNull();

      // A household-less user can't mint one anywhere.
      const newuser = await signedInClient("newuser@choremander.local");
      const { error: homeless } = await newuser
        .from("grocery_lists")
        .insert({ household_id: fixture.householdId });
      expect(homeless).not.toBeNull();

      // The member themself can — exactly once.
      const { error: ok } = await fixture.client
        .from("grocery_lists")
        .insert({ household_id: fixture.householdId });
      expect(ok).toBeNull();
      const { error: second } = await fixture.client
        .from("grocery_lists")
        .insert({ household_id: fixture.householdId });
      expect(second).not.toBeNull(); // unique(household_id)
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});

test.describe("RLS: member allergies", () => {
  const OTHER_MEMBER_ID = "00000000-0000-0000-0000-0000000000c4"; // Other Adult (b3)

  test("any member reads their own household's allergies and nothing else", async () => {
    // Stage a record on the kid (owned by the adult), readable household-wide.
    const { data: staged, error: stageError } = await admin
      .from("member_allergies")
      .insert({
        household_id: TEST_HOUSEHOLD,
        member_id: KID_MEMBER_ID,
        substance: `RLS Peanut ${Date.now()}`,
      })
      .select("id")
      .single();
    expect(stageError).toBeNull();

    try {
      const kid = await signedInClient("kid@choremander.local");
      const { data, error } = await kid
        .from("member_allergies")
        .select("id, household_id");
      expect(error).toBeNull();
      expect(data!.some((a) => a.id === staged!.id)).toBe(true);
      expect(new Set(data!.map((a) => a.household_id))).toEqual(
        new Set([TEST_HOUSEHOLD]),
      );

      // Another household sees none of ours.
      const other = await signedInClient("other-adult@choremander.local");
      const { data: otherView } = await other
        .from("member_allergies")
        .select("id");
      expect(otherView!.some((a) => a.id === staged!.id)).toBe(false);
    } finally {
      await admin.from("member_allergies").delete().eq("id", staged!.id);
    }
  });

  test("a kid cannot add or remove allergies", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const { error: insertError } = await kid.from("member_allergies").insert({
      household_id: TEST_HOUSEHOLD,
      member_id: KID_MEMBER_ID,
      substance: "Kid Self-Diagnosis",
    });
    expect(insertError).not.toBeNull();

    // Delete attempt silently matches zero rows; verify nothing is removed.
    const { data: staged } = await admin
      .from("member_allergies")
      .insert({
        household_id: TEST_HOUSEHOLD,
        member_id: KID_MEMBER_ID,
        substance: `Kid Delete Target ${Date.now()}`,
      })
      .select("id")
      .single();
    try {
      await kid.from("member_allergies").delete().eq("id", staged!.id);
      const { data: after } = await admin
        .from("member_allergies")
        .select("id")
        .eq("id", staged!.id)
        .single();
      expect(after).not.toBeNull();
    } finally {
      await admin.from("member_allergies").delete().eq("id", staged!.id);
    }
  });

  test("an adult records and removes only in their own household", async () => {
    const adult = await signedInClient("test@choremander.local");

    // Own household: insert + delete both work.
    const { data: created, error } = await adult
      .from("member_allergies")
      .insert({
        household_id: TEST_HOUSEHOLD,
        member_id: KID_MEMBER_ID,
        substance: "RLS Test Shellfish",
        notes: "hives",
      })
      .select("id")
      .single();
    expect(error).toBeNull();

    const { error: deleteError } = await adult
      .from("member_allergies")
      .delete()
      .eq("id", created!.id);
    expect(deleteError).toBeNull();
    const { data: gone } = await admin
      .from("member_allergies")
      .select("id")
      .eq("id", created!.id)
      .maybeSingle();
    expect(gone).toBeNull();

    // Forged household_id is rejected outright.
    const { error: forgedHousehold } = await adult
      .from("member_allergies")
      .insert({
        household_id: OTHER_HOUSEHOLD,
        member_id: OTHER_MEMBER_ID,
        substance: "Forged",
      });
    expect(forgedHousehold).not.toBeNull();

    // Own household_id but another household's member is also rejected (the
    // member-in-household check in the insert policy).
    const { error: forgedMember } = await adult
      .from("member_allergies")
      .insert({
        household_id: TEST_HOUSEHOLD,
        member_id: OTHER_MEMBER_ID,
        substance: "Forged Member",
      });
    expect(forgedMember).not.toBeNull();
  });
});

test.describe("RLS: member preferences", () => {
  const OTHER_MEMBER_ID = "00000000-0000-0000-0000-0000000000c4"; // Other Adult (b3)

  test("a kid manages their own list; duplicates rejected; reads stay household-scoped", async () => {
    const kid = await signedInClient("kid@choremander.local");
    const food = `RLS Hummus ${Date.now()}`;

    const { data: created, error } = await kid
      .from("member_preferences")
      .insert({
        household_id: TEST_HOUSEHOLD,
        member_id: KID_MEMBER_ID,
        kind: "like",
        food,
      })
      .select("id")
      .single();
    expect(error).toBeNull();

    try {
      // Case-insensitive duplicate dies on the unique index.
      const { error: duplicate } = await kid.from("member_preferences").insert({
        household_id: TEST_HOUSEHOLD,
        member_id: KID_MEMBER_ID,
        kind: "like",
        food: food.toUpperCase(),
      });
      expect(duplicate).not.toBeNull();
      expect(duplicate!.code).toBe("23505");

      // Another household sees none of ours.
      const other = await signedInClient("other-adult@choremander.local");
      const { data: otherView } = await other
        .from("member_preferences")
        .select("id");
      expect(otherView!.some((p) => p.id === created!.id)).toBe(false);

      // The kid removes their own entry.
      const { error: deleteError } = await kid
        .from("member_preferences")
        .delete()
        .eq("id", created!.id);
      expect(deleteError).toBeNull();
      const { data: gone } = await admin
        .from("member_preferences")
        .select("id")
        .eq("id", created!.id)
        .maybeSingle();
      expect(gone).toBeNull();
    } finally {
      await admin.from("member_preferences").delete().eq("id", created!.id);
    }
  });

  test("a kid cannot write a sibling's list, even forged", async () => {
    const kid = await signedInClient("kid@choremander.local");

    // Insert onto another member is rejected outright.
    const { error: insertError } = await kid.from("member_preferences").insert({
      household_id: TEST_HOUSEHOLD,
      member_id: ADULT_MEMBER_ID,
      kind: "dislike",
      food: "Kid Forgery",
    });
    expect(insertError).not.toBeNull();

    // Delete of another member's entry silently matches zero rows.
    const { data: staged } = await admin
      .from("member_preferences")
      .insert({
        household_id: TEST_HOUSEHOLD,
        member_id: ADULT_MEMBER_ID,
        kind: "like",
        food: `Kid Delete Target ${Date.now()}`,
      })
      .select("id")
      .single();
    try {
      await kid.from("member_preferences").delete().eq("id", staged!.id);
      const { data: after } = await admin
        .from("member_preferences")
        .select("id")
        .eq("id", staged!.id)
        .single();
      expect(after).not.toBeNull();
    } finally {
      await admin.from("member_preferences").delete().eq("id", staged!.id);
    }
  });

  test("an adult manages anyone's list — in their own household only", async () => {
    const adult = await signedInClient("test@choremander.local");

    // Own household: an adult records + removes on the kid.
    const { data: created, error } = await adult
      .from("member_preferences")
      .insert({
        household_id: TEST_HOUSEHOLD,
        member_id: KID_MEMBER_ID,
        kind: "dislike",
        food: `RLS Peas ${Date.now()}`,
      })
      .select("id")
      .single();
    expect(error).toBeNull();

    const { error: deleteError } = await adult
      .from("member_preferences")
      .delete()
      .eq("id", created!.id);
    expect(deleteError).toBeNull();

    // Forged household_id is rejected outright.
    const { error: forgedHousehold } = await adult
      .from("member_preferences")
      .insert({
        household_id: OTHER_HOUSEHOLD,
        member_id: OTHER_MEMBER_ID,
        kind: "like",
        food: "Forged",
      });
    expect(forgedHousehold).not.toBeNull();

    // Own household_id but another household's member is also rejected (the
    // member-in-household check in the insert policy).
    const { error: forgedMember } = await adult
      .from("member_preferences")
      .insert({
        household_id: TEST_HOUSEHOLD,
        member_id: OTHER_MEMBER_ID,
        kind: "like",
        food: "Forged Member",
      });
    expect(forgedMember).not.toBeNull();
  });
});
