import { test, expect } from "@playwright/test";

const NO_AUTH = { storageState: { cookies: [], origins: [] } };

test.describe("unauthenticated", () => {
  // Override the project's stored session — these tests must be signed out.
  test.use(NO_AUTH);

  test("redirects to /login from a gated page", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByTestId("login-form")).toBeVisible();
  });

  test("redirects to /login from settings when signed out", async ({
    page,
  }) => {
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("shows an error for invalid credentials", async ({ page }) => {
    await page.goto("/login");
    await page.getByTestId("login-email").fill("test@choremander.local");
    await page.getByTestId("login-password").fill("wrong-password");
    await page.getByTestId("login-submit").click();

    await expect(page.getByTestId("login-error")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("signs in with valid credentials and lands on home", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByTestId("login-email").fill("test@choremander.local");
    await page.getByTestId("login-password").fill("test-password-123");
    await page.getByTestId("login-submit").click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId("current-user")).toContainText(
      "test@choremander.local",
    );
  });

  test("signs out and returns to login", async ({ page }) => {
    // Use a dedicated user: signOut() is global and would otherwise revoke the
    // primary user's session shared by parallel tests.
    await page.goto("/login");
    await page
      .getByTestId("login-email")
      .fill("signout-test@choremander.local");
    await page.getByTestId("login-password").fill("test-password-123");
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/$/);

    await page.getByTestId("signout-button").click();
    await expect(page).toHaveURL(/\/login$/);

    // Session is gone: navigating to a gated page bounces back to login.
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("authenticated", () => {
  // Uses the project's stored session (from auth.setup.ts).
  test("shows the signed-in user on home", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("current-user")).toContainText(
      "test@choremander.local",
    );
    await expect(page.getByTestId("signout-button")).toBeVisible();
  });
});
