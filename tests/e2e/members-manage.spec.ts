import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  admin,
  createHouseholdFixture,
  destroyHouseholdFixture,
  signUpApiUser,
  FIXTURE_PASSWORD,
} from "./helpers/invite-fixtures";

// Member management (slice H4): rename, role changes, kid password resets —
// and every rule the SECURITY DEFINER functions must hold against forged
// calls. All mutations happen in isolated fixture households.

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/** Adds a fresh kid member directly (service role) to a fixture household. */
async function addKidMember(householdId: string, displayName: string) {
  const kid = await signUpApiUser("manage-kid");
  const { data, error } = await admin
    .from("household_members")
    .insert({
      household_id: householdId,
      user_id: kid.userId,
      display_name: displayName,
      role: "kid",
    })
    .select("id")
    .single();
  if (error) throw error;
  return { ...kid, memberId: data.id };
}

test.describe("members management — UI", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  async function signIn(page: Page, email: string, password = FIXTURE_PASSWORD) {
    await page.goto("/login");
    await page.getByTestId("login-email").fill(email);
    await page.getByTestId("login-password").fill(password);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/$/);
  }

  test("an adult renames a kid, changes their role, and cannot touch their own role", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("manage-ui");
    const kid = await addKidMember(fixture.householdId, "Maya");
    try {
      await signIn(page, fixture.ownerEmail);
      await page.goto("/settings/members");

      // Own editor offers no role control.
      const { data: ownMember } = await admin
        .from("household_members")
        .select("id")
        .eq("user_id", fixture.ownerUserId)
        .single();
      await page.getByTestId(`members-edit-${ownMember!.id}`).click();
      await expect(page.getByTestId("members-edit-name")).toBeVisible();
      await expect(page.getByTestId("members-role-select")).not.toBeVisible();
      await page.getByTestId(`members-edit-${ownMember!.id}`).click(); // close

      // Rename the kid and promote them, then demote back.
      const kidRow = page.getByTestId(`members-row-${kid.memberId}`);
      await page.getByTestId(`members-edit-${kid.memberId}`).click();
      await page.getByTestId("members-edit-name").fill("Maya Bird");
      await page.getByTestId("members-role-select").selectOption("adult");
      await page.getByTestId("members-edit-save").click();

      await expect(kidRow).toContainText("Maya Bird");
      await expect(kidRow).toContainText("adult");

      // Server-side truth.
      const { data: updated } = await admin
        .from("household_members")
        .select("display_name, role")
        .eq("id", kid.memberId)
        .single();
      expect(updated).toEqual({ display_name: "Maya Bird", role: "adult" });
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("an adult resets a kid's password and the kid signs in with it", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("manage-reset");
    const kid = await addKidMember(fixture.householdId, "Milo");
    const newPassword = "brand-new-pass-42";
    try {
      await signIn(page, fixture.ownerEmail);
      await page.goto("/settings/members");

      await page.getByTestId(`members-edit-${kid.memberId}`).click();
      await page.getByTestId("members-reset-password-input").fill(newPassword);
      await page.getByTestId("members-reset-password").click();
      await expect(page.getByTestId("members-reset-success")).toBeVisible();

      // The kid's new password works immediately.
      await page.context().clearCookies();
      await signIn(page, kid.email, newPassword);
      await expect(page.getByTestId("household-name")).toHaveText(
        fixture.householdName,
      );
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});

test.describe("members management — DB rules against forged calls", () => {
  test("self role change is rejected even with a direct RPC call", async () => {
    const fixture = await createHouseholdFixture("manage-self");
    try {
      const { data: ownMember } = await admin
        .from("household_members")
        .select("id")
        .eq("user_id", fixture.ownerUserId)
        .single();

      const { error } = await fixture.client.rpc("admin_update_member", {
        p_member_id: ownMember!.id,
        p_display_name: "Sneaky",
        p_role: "kid",
      });
      expect(error).not.toBeNull();
      expect(error!.message).toContain("cannot_change_own_role");

      // Renaming yourself (same role) is fine.
      const { error: renameError } = await fixture.client.rpc(
        "admin_update_member",
        {
          p_member_id: ownMember!.id,
          p_display_name: "Renamed Adult",
          p_role: "adult",
        },
      );
      expect(renameError).toBeNull();
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("kids cannot edit members or reset passwords", async () => {
    const fixture = await createHouseholdFixture("manage-kid-forge");
    const kid = await addKidMember(fixture.householdId, "Forger");
    try {
      const kidClient = createClient(URL, ANON_KEY, {
        auth: { persistSession: false },
      });
      await kidClient.auth.signInWithPassword({
        email: kid.email,
        password: FIXTURE_PASSWORD,
      });

      const { error: updateError } = await kidClient.rpc("admin_update_member", {
        p_member_id: kid.memberId,
        p_display_name: "Boss",
        p_role: "adult",
      });
      expect(updateError).not.toBeNull();

      const { error: resetError } = await kidClient.rpc(
        "admin_reset_member_password",
        { p_member_id: kid.memberId, p_new_password: "hacked-pass" },
      );
      expect(resetError).not.toBeNull();

      // Untouched.
      const { data } = await admin
        .from("household_members")
        .select("display_name, role")
        .eq("id", kid.memberId)
        .single();
      expect(data).toEqual({ display_name: "Forger", role: "kid" });
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("adults cannot reach into another household", async () => {
    const fixture = await createHouseholdFixture("manage-cross");
    const kid = await addKidMember(fixture.householdId, "Target");
    try {
      // Seeded adult of a different household.
      const outsider = createClient(URL, ANON_KEY, {
        auth: { persistSession: false },
      });
      await outsider.auth.signInWithPassword({
        email: "other-adult@choremander.local",
        password: FIXTURE_PASSWORD,
      });

      const { error: updateError } = await outsider.rpc("admin_update_member", {
        p_member_id: kid.memberId,
        p_display_name: "Stolen",
        p_role: "adult",
      });
      expect(updateError).not.toBeNull();
      expect(updateError!.message).toContain("member_not_found");

      const { error: resetError } = await outsider.rpc(
        "admin_reset_member_password",
        { p_member_id: kid.memberId, p_new_password: "stolen-pass" },
      );
      expect(resetError).not.toBeNull();
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("adult passwords are never resettable; anon and weak passwords rejected", async () => {
    const fixture = await createHouseholdFixture("manage-limits");
    const kid = await addKidMember(fixture.householdId, "Shorty");
    try {
      const { data: ownMember } = await admin
        .from("household_members")
        .select("id")
        .eq("user_id", fixture.ownerUserId)
        .single();

      // Adult target → rejected at the DB layer.
      const { error: adultReset } = await fixture.client.rpc(
        "admin_reset_member_password",
        { p_member_id: ownMember!.id, p_new_password: "new-pass-123" },
      );
      expect(adultReset).not.toBeNull();
      expect(adultReset!.message).toContain("adult_password_not_resettable");

      // Weak password → rejected.
      const { error: weak } = await fixture.client.rpc(
        "admin_reset_member_password",
        { p_member_id: kid.memberId, p_new_password: "tiny" },
      );
      expect(weak).not.toBeNull();
      expect(weak!.message).toContain("password_too_short");

      // Anonymous → rejected.
      const anon = createClient(URL, ANON_KEY, {
        auth: { persistSession: false },
      });
      const { error: anonError } = await anon.rpc("admin_update_member", {
        p_member_id: kid.memberId,
        p_display_name: "Anon",
        p_role: "kid",
      });
      expect(anonError).not.toBeNull();
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});
