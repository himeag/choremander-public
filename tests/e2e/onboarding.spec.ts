import { test, expect } from "@playwright/test";
import {
  admin,
  createInviteFixture,
  destroyInviteFixture,
} from "./helpers/invite-fixtures";

// Onboarding tests run signed-out and create a fresh user each time (signup is
// enabled, email confirmation off), so they never mutate the seeded users'
// household state and stay repeatable.
test.use({ storageState: { cookies: [], origins: [] } });

async function signUpFreshUser(page: import("@playwright/test").Page) {
  const email = `onboarding-${Date.now()}-${Math.floor(
    Math.random() * 1e6,
  )}@choremander.local`;
  await page.goto("/login");
  await page.getByTestId("login-toggle").click(); // switch to sign-up
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill("test-password-123");
  await page.getByTestId("login-submit").click();
}

test("a new user without a household is sent to onboarding", async ({
  page,
}) => {
  await signUpFreshUser(page);
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByTestId("onboarding-form")).toBeVisible();
});

test("completing onboarding creates the household and lands on home", async ({
  page,
}) => {
  await signUpFreshUser(page);
  await expect(page).toHaveURL(/\/onboarding$/);

  await page.getByTestId("onboarding-household-name").fill("The Nest");
  await page.getByTestId("onboarding-display-name").fill("Alex");
  await page.getByTestId("onboarding-submit").click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("household-name")).toHaveText("The Nest");
});

test("onboarding requires authentication", async ({ page }) => {
  await page.goto("/onboarding");
  await expect(page).toHaveURL(/\/login$/);
});

test("a household-less user reaches both paths", async ({ page }) => {
  await signUpFreshUser(page);
  await expect(page).toHaveURL(/\/onboarding$/);

  await expect(page.getByTestId("onboarding-mode-create")).toBeVisible();
  await page.getByTestId("onboarding-mode-join").click();
  await expect(page.getByTestId("onboarding-join-code")).toBeVisible();
  await page.getByTestId("onboarding-mode-create").click();
  await expect(page.getByTestId("onboarding-household-name")).toBeVisible();
});

test("joining with a valid invite from onboarding lands in the invited household", async ({
  page,
}) => {
  const fixture = await createInviteFixture("adult");
  try {
    await signUpFreshUser(page);
    await expect(page).toHaveURL(/\/onboarding$/);

    await page.getByTestId("onboarding-mode-join").click();
    await page.getByTestId("onboarding-join-code").fill(fixture.token);
    await page.getByTestId("onboarding-join-display-name").fill("Onboard Joiner");
    await page.getByTestId("onboarding-join-submit").click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("household-name")).toHaveText(
      fixture.householdName,
    );

    // The invite is consumed server-side.
    const { data: invite } = await admin
      .from("household_invitations")
      .select("status")
      .eq("id", fixture.invitationId)
      .single();
    expect(invite!.status).toBe("accepted");
  } finally {
    await destroyInviteFixture(fixture);
  }
});

test("an unusable invite code fails inline with no membership created", async ({
  page,
}) => {
  await signUpFreshUser(page);
  await expect(page).toHaveURL(/\/onboarding$/);

  await page.getByTestId("onboarding-mode-join").click();
  await page.getByTestId("onboarding-join-code").fill("f0".repeat(32));
  await page.getByTestId("onboarding-join-display-name").fill("Hopeful");
  await page.getByTestId("onboarding-join-submit").click();

  await expect(page.getByTestId("onboarding-join-error")).toBeVisible();
  await expect(page).toHaveURL(/\/onboarding$/);

  // Still household-less: home bounces straight back to onboarding.
  await page.goto("/");
  await expect(page).toHaveURL(/\/onboarding$/);
});
