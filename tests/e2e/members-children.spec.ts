import { test, expect, type Page } from "@playwright/test";
import {
  createHouseholdFixture,
  destroyHouseholdFixture,
  FIXTURE_PASSWORD,
} from "./helpers/invite-fixtures";

// Direct-create child accounts (slice H3). Runs in an ISOLATED fixture
// household — creating kids in the seeded Test Household would drift the
// member list other specs assert exactly.

test.use({ storageState: { cookies: [], origins: [] } });

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(FIXTURE_PASSWORD);
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/$/);
}

test("an adult creates a child who can sign in to the same household as a kid", async ({
  page,
}) => {
  test.slow(); // full lifecycle: fixture + create + re-auth as the child
  const fixture = await createHouseholdFixture("child-create");
  const childEmail = `child-${Date.now()}-${Math.floor(Math.random() * 1e6)}@choremander.local`;

  try {
    await signIn(page, fixture.ownerEmail);
    await page.goto("/settings/members");

    await page.getByTestId("members-child-name").fill("Maya");
    await page.getByTestId("members-child-email").fill(childEmail);
    await page.getByTestId("members-child-password").fill(FIXTURE_PASSWORD);
    await page.getByTestId("members-add-submit").click();

    await expect(page.getByTestId("members-add-success")).toContainText("Maya");

    // The child appears in the member list with a kid badge.
    const list = page.getByTestId("members-list");
    await expect(list).toContainText("Maya");
    await expect(list).toContainText("kid");

    // The child signs in immediately — same household, gated straight in.
    await page.context().clearCookies();
    await signIn(page, childEmail);
    await expect(page.getByTestId("household-name")).toHaveText(
      fixture.householdName,
    );

    // And the kid role holds: no Members link, members page bounces.
    await page.goto("/settings/members");
    await expect(page).toHaveURL(/\/settings$/);
  } finally {
    await destroyHouseholdFixture(fixture.householdId);
  }
});

test("an email that already has an account fails cleanly", async ({ page }) => {
  const fixture = await createHouseholdFixture("child-dup");
  try {
    await signIn(page, fixture.ownerEmail);
    await page.goto("/settings/members");

    // kid@ is the seeded kid — already registered AND already in a household.
    await page.getByTestId("members-child-name").fill("Duplicate");
    await page.getByTestId("members-child-email").fill("kid@choremander.local");
    await page.getByTestId("members-child-password").fill(FIXTURE_PASSWORD);
    await page.getByTestId("members-add-submit").click();

    await expect(page.getByTestId("members-add-error")).toBeVisible();
    await expect(page.getByTestId("members-add-success")).not.toBeVisible();

    // No sneaky second membership for the seeded kid.
    const list = page.getByTestId("members-list");
    await expect(list).not.toContainText("Duplicate");
  } finally {
    await destroyHouseholdFixture(fixture.householdId);
  }
});
