import { test as setup, expect } from "@playwright/test";
import path from "path";

// Persisted authenticated session for the primary seeded test user. Tests in the
// "chromium" project load this state, so they start signed in.
export const STORAGE_STATE = path.join(
  __dirname,
  "../../playwright/.auth/user.json",
);

setup("authenticate as the seeded test user", async ({ page }) => {
  await page.goto("/login");

  await page.getByTestId("login-email").fill("test@choremander.local");
  await page.getByTestId("login-password").fill("test-password-123");
  await page.getByTestId("login-submit").click();

  // Successful sign-in lands on the gated home page.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("current-user")).toContainText(
    "test@choremander.local",
  );

  await page.context().storageState({ path: STORAGE_STATE });
});
