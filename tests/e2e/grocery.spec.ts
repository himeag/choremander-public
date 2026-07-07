import { test, expect, type Page } from "@playwright/test";
import {
  admin,
  createHouseholdFixture,
  destroyHouseholdFixture,
  FIXTURE_PASSWORD,
} from "./helpers/invite-fixtures";

// The live grocery list (docs/surfaces/grocery.md). Runs authenticated as
// the seeded primary adult (test@) unless a test says otherwise.
//
// Parallel-safety: the seeded Test Household list (e1) is shared with every
// sibling test, so specs here only ADD uniquely-named items to it (and only
// toggle their own) — never the seeded rows, and never clear-checked, which
// would archive a sibling's checked rows mid-test. Clear-checked runs in an
// isolated fixture household instead.

const SEEDED_LIST = "00000000-0000-0000-0000-0000000000e1";

let counter = 0;
function uniqueName(prefix: string) {
  return `${prefix} ${Date.now()}-${process.pid}-${counter++}`;
}

const list = (page: Page) => page.getByTestId("grocery-list");
const row = (page: Page, name: string) =>
  page.locator('[data-testid^="grocery-item-"]', { hasText: name });

async function settled(page: Page) {
  await expect(list(page)).toHaveAttribute("data-pending", "0");
}

async function addItem(page: Page, name: string) {
  await page.getByTestId("grocery-add-input").fill(name);
  await page.getByTestId("grocery-add-submit").click();
}

async function cleanupByName(names: string[]) {
  await admin.from("grocery_items").delete().in("name", names);
}

test("shows the seeded list with sources, adders, and the got-it section", async ({
  page,
}) => {
  await page.goto("/grocery");

  // Unchecked seeded items in the main section, with attribution. Kid Tester
  // wears the seeded fox pair (slice 8), so their name arrives with the
  // avatar; Test User has no theme and stays avatar-free.
  await expect(row(page, "Milk")).toBeVisible();
  await expect(row(page, "Milk")).toContainText("added by Test User");
  await expect(
    row(page, "Milk").getByTestId("grocery-adder-avatar"),
  ).toHaveCount(0);
  await expect(row(page, "Bananas")).toContainText("added by 🦊 Kid Tester");

  // The checked seeded item sits under "Got it".
  await expect(row(page, "Peanut butter")).toBeVisible();
  const peanutCheck = page.getByTestId("grocery-item-check-00000000-0000-0000-0000-0000000000e4");
  await expect(peanutCheck).toBeChecked();
});

test("an add appears instantly, persists, and survives reload", async ({
  page,
}) => {
  const name = uniqueName("Oat milk");
  try {
    await page.goto("/grocery");
    await addItem(page, name);

    // Optimistic: visible at once (before asserting anything settled).
    await expect(row(page, name)).toBeVisible();

    await settled(page);
    // Reconciled to the server row: the testid now carries a real uuid.
    await expect(row(page, name)).toHaveAttribute(
      "data-testid",
      /grocery-item-[0-9a-f-]{36}$/,
    );

    await page.reload();
    await expect(row(page, name)).toBeVisible();
  } finally {
    await cleanupByName([name]);
  }
});

test("checking an item sinks it to got-it; unchecking restores it", async ({
  page,
}) => {
  const name = uniqueName("Yogurt");
  try {
    await page.goto("/grocery");
    await addItem(page, name);
    await settled(page);

    const itemId = (await row(page, name).getAttribute("data-testid"))!.replace(
      "grocery-item-",
      "",
    );
    const checkbox = page.getByTestId(`grocery-item-check-${itemId}`);

    await checkbox.check();
    await expect(checkbox).toBeChecked();
    await settled(page);

    // Persisted, not just painted.
    await page.reload();
    const afterReload = page.getByTestId(`grocery-item-check-${itemId}`);
    await expect(afterReload).toBeChecked();

    await afterReload.uncheck();
    await settled(page);
    await page.reload();
    await expect(
      page.getByTestId(`grocery-item-check-${itemId}`),
    ).not.toBeChecked();
  } finally {
    await cleanupByName([name]);
  }
});

test("adds and checks made in one client appear live in another — no reload", async ({
  browser,
}) => {
  const name = uniqueName("Live basil");
  // Manually-created contexts don't inherit the project's storageState.
  const contextA = await browser.newContext({
    storageState: "playwright/.auth/user.json",
  });
  const contextB = await browser.newContext({
    storageState: "playwright/.auth/user.json",
  });
  try {
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();
    await pageA.goto("/grocery");
    await pageB.goto("/grocery");

    // Don't add until the watching client's channel is actually subscribed.
    await expect(list(pageB)).toHaveAttribute("data-live", "true");
    await expect(list(pageA)).toHaveAttribute("data-live", "true");

    await addItem(pageA, name);
    await expect(row(pageB, name)).toBeVisible();

    // Check it off in B; A sees it flip without reloading.
    const itemId = (await row(pageB, name).getAttribute("data-testid"))!.replace(
      "grocery-item-",
      "",
    );
    await pageB.getByTestId(`grocery-item-check-${itemId}`).check();
    await expect(pageA.getByTestId(`grocery-item-check-${itemId}`)).toBeChecked();
  } finally {
    await contextA.close();
    await contextB.close();
    await cleanupByName([name]);
  }
});

test("a rejected add removes the optimistic row and surfaces an error", async ({
  page,
}) => {
  const name = uniqueName("Doomed item");
  await page.goto("/grocery");
  await settled(page);

  // Fail every server-action POST from this page; the add (and its one
  // retry) both die at the network layer. Fulfill after a short delay so the
  // optimistic row is observably present before the revert — a zero-latency
  // 500 can add-and-remove the row within one turn, faster than the poller
  // sees it under CI load (real failures come back after some latency).
  await page.route("**/grocery", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fulfill({ status: 500, body: "" });
  });

  await addItem(page, name);
  await expect(row(page, name)).toBeVisible(); // optimistic first

  await expect(page.getByTestId("grocery-error")).toBeVisible();
  await expect(row(page, name)).toHaveCount(0); // removed, not silently kept

  await page.unroute("**/grocery");
  await page.reload();
  await expect(row(page, name)).toHaveCount(0); // never persisted
});

test.describe("kid session", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a kid adds and checks items but gets no clear-checked button", async ({
    page,
  }) => {
    const name = uniqueName("Kid gummies");
    try {
      await page.goto("/login");
      await page.getByTestId("login-email").fill("kid@choremander.local");
      await page.getByTestId("login-password").fill("test-password-123");
      await page.getByTestId("login-submit").click();
      await expect(page).toHaveURL(/\/$/);

      await page.goto("/grocery");
      await addItem(page, name);
      await settled(page);

      const itemId = (
        await row(page, name).getAttribute("data-testid")
      )!.replace("grocery-item-", "");
      await page.getByTestId(`grocery-item-check-${itemId}`).check();
      await settled(page);

      // Checked items now exist (at least the kid's), yet no adult action.
      await expect(page.getByTestId("grocery-clear-checked")).toHaveCount(0);

      // The write really landed (RLS allowed the kid's toggle).
      const { data } = await admin
        .from("grocery_items")
        .select("checked")
        .eq("id", itemId)
        .single();
      expect(data!.checked).toBe(true);
    } finally {
      await cleanupByName([name]);
    }
  });
});

test.describe("clear checked (isolated household)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("an adult archives checked items; they leave the UI but stay in data", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("grocery-clear");
    const kept = uniqueName("Kept");
    const cleared = uniqueName("Cleared");
    try {
      await page.goto("/login");
      await page.getByTestId("login-email").fill(fixture.ownerEmail);
      await page.getByTestId("login-password").fill(FIXTURE_PASSWORD);
      await page.getByTestId("login-submit").click();
      await expect(page).toHaveURL(/\/$/);

      // First visit mints the household's list lazily.
      await page.goto("/grocery");
      await addItem(page, kept);
      await addItem(page, cleared);
      await settled(page);

      const clearedId = (
        await row(page, cleared).getAttribute("data-testid")
      )!.replace("grocery-item-", "");
      await page.getByTestId(`grocery-item-check-${clearedId}`).check();
      await settled(page);

      await page.getByTestId("grocery-clear-checked").click();
      await expect(row(page, cleared)).toHaveCount(0); // optimistic
      await expect(row(page, kept)).toBeVisible();
      await settled(page);

      await page.reload();
      await expect(row(page, kept)).toBeVisible();
      await expect(row(page, cleared)).toHaveCount(0);

      // Archived, not deleted — reversible in data.
      const { data: archivedRow } = await admin
        .from("grocery_items")
        .select("archived_at")
        .eq("id", clearedId)
        .single();
      expect(archivedRow!.archived_at).not.toBeNull();
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});

// Guard the parallel-safety premise this file depends on: nothing in the
// suite mutates the seeded demo rows, so their state is pristine at ANY
// moment (this runs concurrently with the other tests, not after them).
test("seeded demo rows are never mutated by the suite", async () => {
  const { data } = await admin
    .from("grocery_items")
    .select("id, name, checked, archived_at")
    .eq("list_id", SEEDED_LIST)
    .in("id", [
      "00000000-0000-0000-0000-0000000000e2",
      "00000000-0000-0000-0000-0000000000e3",
      "00000000-0000-0000-0000-0000000000e4",
    ])
    .order("id");
  expect(data).toHaveLength(3);
  expect(data!.every((i) => i.archived_at === null)).toBe(true);
  expect(data!.map((i) => i.checked)).toEqual([false, false, true]);
});
