import { test, expect, type Page } from "@playwright/test";
import {
  admin,
  createHouseholdFixture,
  destroyHouseholdFixture,
  signUpApiUser,
  FIXTURE_PASSWORD,
} from "./helpers/invite-fixtures";

// Member profile — allergy records (slice 6). Adults record/remove allergies;
// the whole household reads them; kids see the list read-only. Everything runs
// in isolated fixture households.

/** Adds a fresh kid member directly (service role) to a fixture household. */
async function addKidMember(householdId: string, displayName: string) {
  const kid = await signUpApiUser("profile-kid");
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

test.describe("member profile — UI", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  async function signIn(page: Page, email: string, password = FIXTURE_PASSWORD) {
    await page.goto("/login");
    await page.getByTestId("login-email").fill(email);
    await page.getByTestId("login-password").fill(password);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/$/);
  }

  test("an adult reaches a kid's profile from the members list, records an allergy, and removes it", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("profile-adult");
    const kid = await addKidMember(fixture.householdId, "Maya");
    try {
      await signIn(page, fixture.ownerEmail);

      // Entry point: the members list links to the profile.
      await page.goto("/settings/members");
      await page.getByTestId(`member-profile-link-${kid.memberId}`).click();
      await expect(page).toHaveURL(`/members/${kid.memberId}`);
      await expect(page.getByTestId("member-profile-name")).toHaveText("Maya");

      // Empty state, then add an allergy with a note.
      await expect(page.getByTestId("profile-allergy-list")).toContainText(
        "No allergies recorded",
      );
      await page.getByTestId("profile-allergy-substance").fill("Peanut");
      await page.getByTestId("profile-allergy-note").fill("carries an EpiPen");
      await page
        .getByTestId("profile-allergy-add")
        .getByRole("button")
        .click();

      const list = page.getByTestId("profile-allergy-list");
      await expect(list).toContainText("Peanut");
      await expect(list).toContainText("carries an EpiPen");

      // Server-side truth.
      const { data: rows } = await admin
        .from("member_allergies")
        .select("substance, notes")
        .eq("member_id", kid.memberId);
      expect(rows).toEqual([{ substance: "Peanut", notes: "carries an EpiPen" }]);

      // Remove it.
      const { data: created } = await admin
        .from("member_allergies")
        .select("id")
        .eq("member_id", kid.memberId)
        .single();
      await page.getByTestId(`profile-allergy-remove-${created!.id}`).click();
      await expect(list).toContainText("No allergies recorded");

      const { data: after } = await admin
        .from("member_allergies")
        .select("id")
        .eq("member_id", kid.memberId);
      expect(after).toEqual([]);
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("the Family view's allergy roll-up and the profile show the same records", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("family-allergy");
    const kid = await addKidMember(fixture.householdId, "Isla");
    try {
      await signIn(page, fixture.ownerEmail);

      // Record from the Family roll-up (its own sub-nav tab since the
      // nav-cleanup epic)…
      await page.goto("/family/allergies");
      await page
        .getByTestId("family-allergy-member")
        .selectOption(kid.memberId);
      await page.getByTestId("family-allergy-substance").fill("Sesame");
      await page.getByTestId("family-allergy-submit").click();
      await expect(page.getByTestId("family-allergy-list")).toContainText(
        "Isla",
      );
      await expect(page.getByTestId("family-allergy-list")).toContainText(
        "Sesame",
      );

      // …the profile shows the same record…
      await page.goto(`/members/${kid.memberId}`);
      await expect(page.getByTestId("profile-allergy-list")).toContainText(
        "Sesame",
      );

      // …and a removal from the roll-up is visible on the profile too.
      const { data: record } = await admin
        .from("member_allergies")
        .select("id")
        .eq("member_id", kid.memberId)
        .single();
      await page.goto("/family/allergies");
      await page
        .getByTestId(`family-allergy-remove-${record!.id}`)
        .click();
      await expect(page.getByTestId("family-allergy-list")).toContainText(
        "No allergies recorded",
      );
      await page.goto(`/members/${kid.memberId}`);
      await expect(page.getByTestId("profile-allergy-list")).toContainText(
        "No allergies recorded",
      );
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("a kid reaches their own profile from Home via the My-profile entry", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("profile-home-entry");
    const kid = await addKidMember(fixture.householdId, "Nora");
    try {
      await signIn(page, kid.email);

      // Home carries the member's own-profile entry (slice 15) — the kid's
      // durable path, independent of the board and of adult-only pages.
      const link = page.getByTestId("home-profile-link");
      await expect(link).toContainText("Nora");
      await link.click();
      await expect(page).toHaveURL(`/members/${kid.memberId}`);
      await expect(page.getByTestId("member-profile-name")).toHaveText("Nora");
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("a kid sees allergies read-only — no add form, no remove controls", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("profile-kid-view");
    const kid = await addKidMember(fixture.householdId, "Milo");
    const { data: staged } = await admin
      .from("member_allergies")
      .insert({
        household_id: fixture.householdId,
        member_id: kid.memberId,
        substance: "Dairy",
      })
      .select("id")
      .single();
    try {
      await signIn(page, kid.email);
      await page.goto(`/members/${kid.memberId}`);

      await expect(page.getByTestId("profile-allergy-list")).toContainText(
        "Dairy",
      );
      // The write controls are absent for kids.
      await expect(page.getByTestId("profile-allergy-add")).toHaveCount(0);
      await expect(
        page.getByTestId(`profile-allergy-remove-${staged!.id}`),
      ).toHaveCount(0);
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});
