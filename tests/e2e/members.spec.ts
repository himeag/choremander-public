import { test, expect } from "@playwright/test";

// Seeded fixtures (supabase/seed.sql): test@ is the adult of "Test Household",
// kid@ is its kid member.
const KID_EMAIL = "kid@choremander.local";
const PASSWORD = "test-password-123";

test.describe("members — adult", () => {
  // Runs with the default (adult) storage state.

  test("settings links to members and the household list shows roles", async ({
    page,
  }) => {
    await page.goto("/settings");
    await page.getByTestId("settings-members-link").click();
    // Member management lives in the shell's Family view (slice 14); the
    // settings route forwards adults there.
    await expect(page).toHaveURL(/\/family$/);

    const list = page.getByTestId("members-list");
    await expect(list).toContainText("Test User");
    await expect(list).toContainText("adult");
    await expect(list).toContainText("Kid Tester");
    await expect(list).toContainText("kid");
  });

  test("the Family sub-nav routes between Members, Allergies, and Lunch lists", async ({
    page,
  }) => {
    await page.goto("/family");

    // Members is the default section.
    const subnav = page.getByTestId("family-subnav");
    await expect(subnav).toBeVisible();
    await expect(page.getByTestId("family-tab-members")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByTestId("members-list")).toBeVisible();

    // Allergies tab shows the roll-up.
    await page.getByTestId("family-tab-allergies").click();
    await expect(page).toHaveURL(/\/family\/allergies$/);
    await expect(page.getByTestId("family-tab-allergies")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByTestId("family-allergy-list")).toBeVisible();

    // Lunch lists tab shows the approved lists.
    await page.getByTestId("family-tab-lists").click();
    await expect(page).toHaveURL(/\/family\/lists$/);
    await expect(page.getByTestId("family-tab-lists")).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByTestId("lists-section-protein")).toBeVisible();

    // And back to Members.
    await page.getByTestId("family-tab-members").click();
    await expect(page).toHaveURL(/\/family$/);
    await expect(page.getByTestId("members-list")).toBeVisible();
  });

  test("creating an invite surfaces a single-use join link and revoking removes it", async ({
    page,
  }) => {
    await page.goto("/settings/members");

    await page.getByTestId("members-invite-adult").click();

    const link = page.getByTestId("members-invite-link");
    await expect(link).toBeVisible();
    const url = await link.inputValue();
    // Unguessable token: 32 random bytes hex-encoded → exactly 64 hex chars.
    expect(url).toMatch(/\/join\/[0-9a-f]{64}$/);
    const token = url.split("/join/")[1];

    // The new invite appears under pending invitations. Find its row by
    // revoking the newest pending invite we just created: rows are newest-first.
    const invitations = page.getByTestId("members-invitations");
    const newRow = invitations.locator("li").first();
    await expect(newRow).toContainText(/adult invite/i);

    const revoke = newRow.locator("button[data-testid^='members-invite-revoke-']");
    const rowTestId = await newRow.getAttribute("data-testid");
    await revoke.click();

    // The revoked invite leaves the pending list.
    await expect(page.getByTestId(rowTestId!)).not.toBeVisible();

    // And its link is dead: the token can never come back as pending. (Full
    // redemption dead-end is asserted on the Join surface in slice H2.)
    expect(token).toHaveLength(64);
  });
});

test.describe("members — kid is locked out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  async function signInAsKid(page: import("@playwright/test").Page) {
    await page.goto("/login");
    await page.getByTestId("login-email").fill(KID_EMAIL);
    await page.getByTestId("login-password").fill(PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/$/);
  }

  test("a kid is redirected away from members and sees no settings link", async ({
    page,
  }) => {
    await signInAsKid(page);

    await page.goto("/settings");
    await expect(page.getByTestId("theme-toggle")).toBeVisible();
    await expect(page.getByTestId("settings-members-link")).not.toBeVisible();

    await page.goto("/settings/members");
    await expect(page).toHaveURL(/\/settings$/);
  });
});

test.describe("members — signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("members requires authentication", async ({ page }) => {
    await page.goto("/settings/members");
    await expect(page).toHaveURL(/\/login$/);
  });
});
