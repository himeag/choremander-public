import { test, expect } from "@playwright/test";

// Seeded fixtures (supabase/seed.sql): the default storage state is test@
// (adult of "Test Household"); kid@ is its kid member.
const KID_EMAIL = "kid@choremander.local";
const PASSWORD = "test-password-123";

test("homepage links to settings", async ({ page }) => {
  await page.goto("/");
  // Home shows the seeded household's name (see supabase/seed.sql).
  await expect(page.getByTestId("household-name")).toHaveText("Test Household");

  await page.getByTestId("settings-link").click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
});

test("settings can toggle the theme", async ({ page }) => {
  await page.goto("/settings");

  const html = page.locator("html");
  await expect(html).not.toHaveAttribute("data-theme", "light");

  await page.getByTestId("theme-toggle").click();
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("the shell is total adult chrome: home and settings render inside it, settings sits by the avatar", async ({
  page,
}) => {
  // Adult home is a shell page (nav-cleanup slice 1) with nothing highlighted.
  await page.goto("/");
  await expect(page.getByTestId("adult-home")).toBeVisible();
  const nav = page.getByTestId("adult-shell-nav");
  await expect(nav).toBeVisible();
  await expect(nav.locator("[aria-current='page']")).toHaveCount(0);

  // The first nav item is Lunches (renamed from Household with its key).
  await expect(page.getByTestId("adult-shell-nav-lunches")).toHaveText(
    /Lunches/,
  );
  await expect(page.getByTestId("adult-shell-nav-lunches")).toHaveAttribute(
    "href",
    "/lunches",
  );

  // Settings by the avatar: the sidebar-footer chip (or its mobile twin)
  // reaches /settings, which is itself a shell page for adults.
  const chip = page.getByTestId("adult-shell-settings");
  const mobileChip = page.getByTestId("adult-shell-settings-mobile");
  if (await chip.isVisible()) {
    await chip.click();
  } else {
    await mobileChip.click();
  }
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByTestId("adult-shell-nav")).toBeVisible();
  await expect(page.getByTestId("theme-toggle")).toBeVisible();
});

test.describe("kid chrome", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a kid's home keeps the plain launcher — no adult shell", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByTestId("login-email").fill(KID_EMAIL);
    await page.getByTestId("login-password").fill(PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/$/);

    await expect(page.getByTestId("household-name")).toHaveText(
      "Test Household",
    );
    await expect(page.getByTestId("adult-shell-nav")).toHaveCount(0);
    await expect(page.getByTestId("home-profile-link")).toBeVisible();

    // Kid settings keep the plain page with its back link.
    await page.getByTestId("settings-link").click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByTestId("adult-shell-nav")).toHaveCount(0);
    await expect(page.getByTestId("back-link")).toBeVisible();
  });
});
