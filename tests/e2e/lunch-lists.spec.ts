import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// UI flows for /settings/lunch-lists (surface doc: docs/surfaces/lunch-lists.md).
// The default storage state is the seeded adult (test@); kid tests sign in
// fresh in a clean context.

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const TEST_HOUSEHOLD = "00000000-0000-0000-0000-0000000000b1";
const CATEGORIES = ["protein", "carb", "veggie", "fruit", "dessert"];

test.describe("lunch lists: browsing (adult)", () => {
  test("settings links to the lunch lists page", async ({ page }) => {
    await page.goto("/settings");
    await page.getByTestId("settings-lunch-lists-link").click();
    // Adult curation lives in the Family view's Lunch lists tab; the
    // settings route keeps the kid read-only view and forwards adults.
    await expect(page).toHaveURL(/\/family\/lists$/);
    await expect(page.getByTestId("lists-section-protein")).toBeVisible();
  });

  test("all five category sections render with seeded defaults", async ({
    page,
  }) => {
    await page.goto("/settings/lunch-lists");
    for (const category of CATEGORIES) {
      await expect(page.getByTestId(`lists-section-${category}`)).toBeVisible();
    }
    // A known default in each of two categories, with an allergen tag.
    await expect(
      page.getByTestId("lists-section-protein").getByText("Hummus"),
    ).toBeVisible();
    await expect(
      page.getByTestId("lists-section-carb").getByText("Rice cakes"),
    ).toBeVisible();
    await expect(
      page
        .getByTestId("lists-section-protein")
        .getByText("dairy")
        .first(),
    ).toBeVisible();
  });
});

test.describe("lunch lists: curation (adult)", () => {
  test("adding a component puts it in its category with allergen tags", async ({
    page,
  }) => {
    const name = `E2E Snap Peas ${Date.now()}`;
    await page.goto("/settings/lunch-lists");

    const addForm = page.getByTestId("lists-add-veggie");
    await addForm.getByTestId("lists-add-name-veggie").fill(name);
    await addForm.getByTestId("lists-add-allergens-veggie").fill("soy, dairy");
    await addForm.getByTestId("lists-add-submit-veggie").click();

    const row = page
      .getByTestId("lists-section-veggie")
      .locator(`[data-testid^="lists-row-"]`, { hasText: name });
    await expect(row).toBeVisible();
    await expect(row.getByText("soy")).toBeVisible();
    await expect(row.getByText("dairy")).toBeVisible();

    await admin
      .from("lunch_components")
      .delete()
      .eq("household_id", TEST_HOUSEHOLD)
      .eq("name", name);
  });

  test("duplicate names in a category are rejected inline", async ({ page }) => {
    await page.goto("/settings/lunch-lists");
    const addForm = page.getByTestId("lists-add-protein");
    await addForm.getByTestId("lists-add-name-protein").fill("Hummus");
    await addForm.getByTestId("lists-add-submit-protein").click();
    await expect(page.getByTestId("lists-error")).toBeVisible();
  });

  test("deactivating and reactivating a component flips its state", async ({
    page,
  }) => {
    // A dedicated component so parallel workers never fight over seeded rows.
    const name = `E2E Toggle Target ${Date.now()}`;
    const { data: created } = await admin
      .from("lunch_components")
      .insert({
        household_id: TEST_HOUSEHOLD,
        category: "dessert",
        name,
      })
      .select("id")
      .single();

    await page.goto("/settings/lunch-lists");
    const toggle = page.getByTestId(`lists-active-toggle-${created!.id}`);
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");

    await admin.from("lunch_components").delete().eq("id", created!.id);
  });
});

test.describe("lunch lists: kid view", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a kid browses the lists read-only — no add forms, no toggles", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.getByTestId("login-email").fill("kid@choremander.local");
    await page.getByTestId("login-password").fill("test-password-123");
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL("/");

    await page.goto("/settings/lunch-lists");
    for (const category of CATEGORIES) {
      await expect(page.getByTestId(`lists-section-${category}`)).toBeVisible();
    }
    await expect(
      page.getByTestId("lists-section-protein").getByText("Hummus"),
    ).toBeVisible();
    await expect(page.getByTestId("lists-add-veggie")).toHaveCount(0);
    await expect(
      page.locator('[data-testid^="lists-active-toggle-"]'),
    ).toHaveCount(0);
  });
});
