import { test, expect, type Page } from "@playwright/test";
import {
  admin,
  createHouseholdFixture,
  destroyHouseholdFixture,
  signUpApiUser,
  FIXTURE_PASSWORD,
} from "./helpers/invite-fixtures";

// Per-kid avatar + palette (slice 8): the curated pair picker on the member
// profile (docs/surfaces/member-profile.md) and the layer it applies to the
// builder, board, and grocery attribution. Permission and curated-set
// enforcement live in the set_member_theme RPC — checked API-level here too.
// Everything runs in isolated fixture households.

/** Adds a fresh kid member directly (service role) to a fixture household. */
async function addKidMember(householdId: string, displayName: string) {
  const kid = await signUpApiUser("theme-kid");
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

async function ownerMemberId(householdId: string): Promise<string> {
  const { data, error } = await admin
    .from("household_members")
    .select("id")
    .eq("household_id", householdId)
    .eq("role", "adult")
    .single();
  if (error) throw error;
  return data.id;
}

async function themeOf(memberId: string): Promise<string | null> {
  const { data, error } = await admin
    .from("household_members")
    .select("theme")
    .eq("id", memberId)
    .single();
  if (error) throw error;
  return data.theme;
}

test.use({ storageState: { cookies: [], origins: [] } });

async function signIn(page: Page, email: string, password = FIXTURE_PASSWORD) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe("member themes — pick a pair and wear it everywhere", () => {
  test("a kid picks their pair; it marks their profile, builder, board row, and grocery adds; tapping again clears it", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("theme-own");
    const kid = await addKidMember(fixture.householdId, "Nova");
    try {
      await signIn(page, kid.email);
      await page.goto(`/members/${kid.memberId}`);

      // Pick the fox + orange pair.
      const swatch = page.getByTestId("profile-theme-fox-orange");
      await swatch.click();
      await expect(swatch).toHaveAttribute("aria-pressed", "true");
      await expect.poll(() => themeOf(kid.memberId)).toBe("fox-orange");

      // The builder renders in the pair — palette scope + avatar buddy.
      await page.goto(`/lunches/build/${kid.memberId}/mon`);
      const themedBuilder = page.locator(
        'main[data-member-theme="fox-orange"]',
      );
      await expect(themedBuilder).toBeVisible();
      await expect(themedBuilder.locator("header")).toContainText("🦊");

      // A kid's /lunches is their own week summary — it wears the pair too.
      await page.goto("/lunches");
      await expect(page).toHaveURL(
        new RegExp(`/lunches/build/${kid.memberId}$`),
      );
      const themedWeek = page.locator('main[data-member-theme="fox-orange"]');
      await expect(themedWeek).toBeVisible();
      await expect(themedWeek.locator("header")).toContainText("🦊");

      // A grocery add is attributed with the avatar.
      await page.goto("/grocery");
      await page.getByTestId("grocery-add-input").fill("Nova's juice boxes");
      await page.getByTestId("grocery-add-submit").click();
      await expect(page.getByTestId("grocery-list")).toHaveAttribute(
        "data-pending",
        "0",
      );
      const row = page
        .locator('[data-testid^="grocery-item-"]')
        .filter({ hasText: "Nova's juice boxes" })
        .first();
      await expect(row.getByTestId("grocery-adder-avatar")).toContainText(
        "🦊",
      );

      // Tapping the worn pair takes it back off (default look).
      await page.goto(`/members/${kid.memberId}`);
      const worn = page.getByTestId("profile-theme-fox-orange");
      await expect(worn).toHaveAttribute("aria-pressed", "true");
      await worn.click();
      await expect(worn).toHaveAttribute("aria-pressed", "false");
      await expect.poll(() => themeOf(kid.memberId)).toBeNull();
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("a kid can't touch a sibling's look — no picker on their profile, and forged writes bounce at the RPC", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("theme-perms");
    const adultMember = await ownerMemberId(fixture.householdId);
    const kid = await addKidMember(fixture.householdId, "Milo");
    try {
      await signIn(page, kid.email);
      await page.goto(`/members/${adultMember}`);

      // The profile renders, but the picker is for allowed writers only.
      await expect(page.getByTestId("member-profile-name")).toBeVisible();
      await expect(page.getByTestId("profile-theme-picker")).toHaveCount(0);

      // Forged RPC as the kid, aimed at the adult: rejected.
      const forged = await kid.client.rpc("set_member_theme", {
        p_member_id: adultMember,
        p_theme: "cat-teal",
      });
      expect(forged.error?.message).toContain("not_allowed");

      // A value outside the curated set is rejected even on their own row.
      const bogus = await kid.client.rpc("set_member_theme", {
        p_member_id: kid.memberId,
        p_theme: "hot-pink-flames",
      });
      expect(bogus.error?.message).toContain("invalid_theme");

      expect(await themeOf(adultMember)).toBeNull();
      expect(await themeOf(kid.memberId)).toBeNull();
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("an adult picks a pair for a kid, and the palette layers on the app-wide light theme", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("theme-adult");
    const kid = await addKidMember(fixture.householdId, "Juno");
    try {
      await signIn(page, fixture.ownerEmail);
      await page.goto(`/members/${kid.memberId}`);
      await page.getByTestId("profile-theme-sloth-blue").click();
      await expect.poll(() => themeOf(kid.memberId)).toBe("sloth-blue");

      // Flip the app to light mode — the member palette must compose with
      // it, not replace it: both attributes present at once.
      await page.goto("/settings");
      await page.getByTestId("theme-toggle").click();
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        "light",
      );
      await page.goto(`/lunches/build/${kid.memberId}/tue`);
      await expect(
        page.locator('main[data-member-theme="sloth-blue"]'),
      ).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute(
        "data-theme",
        "light",
      );
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});
