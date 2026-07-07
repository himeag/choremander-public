import { test, expect } from "@playwright/test";
import path from "path";

// Same path auth.setup.ts writes (importing a test file is not allowed).
const STORAGE_STATE = path.join(__dirname, "../../playwright/.auth/user.json");

// Guards the "logged out on refresh" class of Supabase auth regressions: a
// signed-in member must stay signed in across a cold load, a reload, and a
// browser close-and-reopen (iPad Safari / PWA sessions).

test("a cold page load stays signed in and never bounces to /login", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("current-user")).toContainText(
    "test@choremander.local",
  );

  await page.reload();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId("current-user")).toContainText(
    "test@choremander.local",
  );
});

test("the session survives a browser close-and-reopen", async ({ browser }) => {
  // First "browser session".
  const first = await browser.newContext({ storageState: STORAGE_STATE });
  const firstPage = await first.newPage();
  await firstPage.goto("/");
  await expect(firstPage.getByTestId("current-user")).toBeVisible();
  await first.close();

  // Reopen: a brand-new context restored from the persisted cookies, the same
  // way Safari restores cookies after the browser is quit and relaunched.
  const second = await browser.newContext({ storageState: STORAGE_STATE });
  const secondPage = await second.newPage();
  await secondPage.goto("/");
  await expect(secondPage).toHaveURL(/\/$/);
  await expect(secondPage.getByTestId("current-user")).toContainText(
    "test@choremander.local",
  );
  await second.close();
});
