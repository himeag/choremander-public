import { test, expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  admin,
  createHouseholdFixture,
  destroyHouseholdFixture,
  FIXTURE_PASSWORD,
  type HouseholdFixture,
} from "./helpers/invite-fixtures";

// Grocery review: adult processes ready lunches → grocery items (+ pantry).
//
// Every flow that MUTATES lunch/grocery/pantry state runs in an isolated
// fixture household — the seeded Test Household's ready lunches (f1–f3) are
// shared fixtures that rls.spec toggles and lunches.spec reads, and
// processing is terminal. Seeded users appear below only for read-only or
// guaranteed-to-fail attempts.

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const SEEDED_READY_LUNCH = "00000000-0000-0000-0000-0000000000f1";
const TEST_HOUSEHOLD = "00000000-0000-0000-0000-0000000000b1";

// Fixture flows sign in as per-test users, so start signed out.
test.use({ storageState: { cookies: [], origins: [] } });

// Never call signOut() on these — Supabase sign-out is global and would
// revoke the storage-state session other specs depend on.
async function signedInClient(email: string): Promise<SupabaseClient> {
  const client = createClient(URL, ANON_KEY, {
    auth: { persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({
    email,
    password: FIXTURE_PASSWORD,
  });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return client;
}

async function signInViaUi(page: Page, email: string) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(FIXTURE_PASSWORD);
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/$/);
}

async function fixtureMemberId(fixture: HouseholdFixture): Promise<string> {
  const { data, error } = await admin
    .from("household_members")
    .select("id")
    .eq("user_id", fixture.ownerUserId)
    .single();
  if (error) throw error;
  return data.id;
}

/**
 * Stages a READY lunch with picks from the household's default components
 * (copied in by create_household). Service-role: staging, not the product
 * path — the product path (build → ready) has its own specs.
 */
async function stageReadyLunch(
  householdId: string,
  memberId: string,
  weekday: string,
  picks: [category: string, componentName: string][],
): Promise<string> {
  const { data: lunch, error } = await admin
    .from("lunches")
    .insert({
      household_id: householdId,
      member_id: memberId,
      weekday,
      status: "ready",
    })
    .select("id")
    .single();
  if (error) throw error;

  for (const [category, componentName] of picks) {
    const { data: component, error: componentError } = await admin
      .from("lunch_components")
      .select("id")
      .eq("household_id", householdId)
      .eq("category", category)
      .eq("name", componentName)
      .single();
    if (componentError) throw componentError;

    const { error: itemError } = await admin.from("lunch_items").insert({
      lunch_id: lunch.id,
      category,
      component_id: component.id,
    });
    if (itemError) throw itemError;
  }

  return lunch.id;
}

test.describe("grocery review — the full settle", () => {
  let fixture: HouseholdFixture;

  test.afterEach(async () => {
    if (fixture) await destroyHouseholdFixture(fixture.householdId);
  });

  test("adult reviews ready lunches, curates, confirms; lunches settle processed", async ({
    page,
  }) => {
    fixture = await createHouseholdFixture("review-flow");
    const memberId = await fixtureMemberId(fixture);
    await stageReadyLunch(fixture.householdId, memberId, "mon", [
      ["protein", "Cooked / rotisserie chicken"],
      ["carb", "Whole-grain crackers"],
      ["veggie", "Baby carrots"],
      ["fruit", "Apple slices"],
    ]);
    await stageReadyLunch(fixture.householdId, memberId, "tue", [
      ["protein", "Cooked / rotisserie chicken"],
      ["carb", "Tortilla / wrap"],
      ["veggie", "Cucumber slices"],
      ["fruit", "Grapes"],
    ]);
    // A pantry staple matching one component → that proposal defaults off.
    await admin.from("pantry_items").insert({
      household_id: fixture.householdId,
      name: "Baby carrots",
    });

    await signInViaUi(page, fixture.ownerEmail);

    // Both entry points exist while lunches are ready.
    await expect(page.getByTestId("home-review-link")).toContainText("2");
    await page.goto("/lunches");
    await page.getByTestId("lunches-review-cta").click();
    // The review is the adult Groceries view's left column (slice 14).
    await expect(page).toHaveURL(/\/grocery$/);

    // The ready set being settled, and the de-duplicated proposals.
    await expect(
      page.getByTestId("review-ready-list").locator("li"),
    ).toHaveCount(2);
    const proposals = page.getByTestId("review-proposed-list");
    await expect(proposals.locator("li")).toHaveCount(7);
    const chickenRow = proposals
      .locator("li")
      .filter({ hasText: "Cooked / rotisserie chicken" });
    await expect(chickenRow).toContainText("×2 lunches");

    // Pantry confirm: the matched item starts unchecked and tagged; an
    // unmatched one starts checked.
    const carrotsRow = proposals.locator("li").filter({ hasText: "Baby carrots" });
    await expect(carrotsRow.getByTestId("review-pantry-tag")).toBeVisible();
    await expect(carrotsRow.locator("input[type=checkbox]")).not.toBeChecked();
    const grapesRow = proposals.locator("li").filter({ hasText: "Grapes" });
    await expect(grapesRow.locator("input[type=checkbox]")).toBeChecked();

    // Curate: drop grapes, add a manual item.
    await grapesRow.locator("input[type=checkbox]").uncheck();
    await page.getByTestId("review-manual-add").fill("Juice boxes");
    await page.getByTestId("review-manual-add-submit").click();

    // 7 proposals − carrots (pantry) − grapes (unchecked) + 1 manual = 6.
    await expect(page.getByTestId("review-summary")).toContainText("2 plans");
    await expect(page.getByTestId("review-summary")).toContainText("6 items");

    await page.getByTestId("review-confirm").click();
    await expect(page).toHaveURL(/\/grocery$/);

    // Appended exactly the checked items, tagged with their source.
    const list = page.getByTestId("grocery-list");
    await expect(list).toContainText("Cooked / rotisserie chicken");
    await expect(list).toContainText("Juice boxes");
    await expect(list).not.toContainText("Baby carrots");
    await expect(list).not.toContainText("Grapes");

    const { data: rows } = await admin
      .from("grocery_items")
      .select("name, source, checked, grocery_lists!inner(household_id)")
      .eq("grocery_lists.household_id", fixture.householdId);
    expect(rows).toHaveLength(6);
    expect(rows!.every((r) => r.checked === false)).toBe(true);
    expect(rows!.filter((r) => r.source === "lunch")).toHaveLength(5);
    const adhoc = rows!.filter((r) => r.source === "adhoc");
    expect(adhoc.map((r) => r.name)).toEqual(["Juice boxes"]);

    // Processed = LOCKED, not gone (week-lock slice): the lunches leave the
    // review set but stay visible everywhere as the on-the-list week.
    const { data: statuses } = await admin
      .from("lunches")
      .select("status, archived_at")
      .eq("household_id", fixture.householdId);
    expect(statuses).toHaveLength(2);
    expect(statuses!.every((s) => s.status === "processed")).toBe(true);
    expect(statuses!.every((s) => s.archived_at === null)).toBe(true);
    await page.goto("/lunches");
    await expect(page.getByTestId("lunches-household")).toBeVisible();
    await expect(page.getByTestId("lunches-review-cta")).toHaveCount(0);
    await page.goto(`/lunches/build/${memberId}`);
    await expect(page.getByTestId("builder-day-card-mon")).toHaveAttribute(
      "data-locked",
      "true",
    );
    await expect(page.getByTestId("builder-day-card-mon")).toContainText(
      "On the grocery list",
    );
    await expect(page.getByTestId("builder-week-locked")).toBeVisible();

    // Clear week (adult-only) archives exactly the locked lunches and
    // reopens planning — the only path from locked to gone.
    await page.goto("/lunches");
    await page.getByTestId("lunches-clear-week").click();
    await expect(page.getByTestId("lunches-clear-week")).toHaveCount(0);
    const { data: archived } = await admin
      .from("lunches")
      .select("archived_at")
      .eq("household_id", fixture.householdId);
    expect(archived!.every((l) => l.archived_at !== null)).toBe(true);
    await page.goto(`/lunches/build/${memberId}`);
    await expect(page.getByTestId("builder-day-card-mon")).toHaveAttribute(
      "data-status",
      "empty",
    );
    await expect(page.getByTestId("builder-day-card-tue")).toHaveAttribute(
      "data-status",
      "empty",
    );
  });

  test("cancel is a true no-op: lunches stay ready, nothing lands on the list", async ({
    page,
  }) => {
    fixture = await createHouseholdFixture("review-cancel");
    const memberId = await fixtureMemberId(fixture);
    const lunchId = await stageReadyLunch(fixture.householdId, memberId, "wed", [
      ["protein", "Hummus"],
      ["carb", "Pita bread"],
      ["veggie", "Sugar snap peas"],
      ["fruit", "Banana"],
    ]);

    await signInViaUi(page, fixture.ownerEmail);
    await page.goto("/grocery/review");
    await expect(
      page.getByTestId(`review-ready-lunch-${lunchId}`),
    ).toBeVisible();
    await page.getByTestId("review-cancel").click();
    await expect(page).toHaveURL(/\/lunches$/);

    // The plan stays ready — visible on the member's own week summary.
    await page.goto(`/lunches/build/${memberId}`);
    await expect(page.getByTestId("builder-week-ready")).toContainText(
      "Sent to a grown-up",
    );
    const { data: lunch } = await admin
      .from("lunches")
      .select("status")
      .eq("id", lunchId)
      .single();
    expect(lunch!.status).toBe("ready");
    const { data: items } = await admin
      .from("grocery_items")
      .select("id, grocery_lists!inner(household_id)")
      .eq("grocery_lists.household_id", fixture.householdId);
    expect(items).toHaveLength(0);
  });

  test("a stale review refuses to settle: un-readied mid-review → error, no writes", async ({
    page,
  }) => {
    fixture = await createHouseholdFixture("review-stale");
    const memberId = await fixtureMemberId(fixture);
    const lunchId = await stageReadyLunch(fixture.householdId, memberId, "thu", [
      ["protein", "Turkey slices (deli)"],
      ["carb", "Sandwich bread"],
      ["veggie", "Bell pepper strips"],
      ["fruit", "Blueberries"],
    ]);

    await signInViaUi(page, fixture.ownerEmail);
    await page.goto("/grocery/review");
    await expect(
      page.getByTestId(`review-ready-lunch-${lunchId}`),
    ).toBeVisible();

    // The kid changes their mind while the adult stares at the page.
    await admin.from("lunches").update({ status: "draft" }).eq("id", lunchId);

    await page.getByTestId("review-confirm").click();
    await expect(page.getByTestId("review-error")).toContainText("reload");

    const { data: lunch } = await admin
      .from("lunches")
      .select("status")
      .eq("id", lunchId)
      .single();
    expect(lunch!.status).toBe("draft");
    const { data: items } = await admin
      .from("grocery_items")
      .select("id, grocery_lists!inner(household_id)")
      .eq("grocery_lists.household_id", fixture.householdId);
    expect(items).toHaveLength(0);
  });

  test("pantry staples: add → proposal re-tags and defaults off; remove → tag gone", async ({
    page,
  }) => {
    fixture = await createHouseholdFixture("review-pantry");
    const memberId = await fixtureMemberId(fixture);
    await stageReadyLunch(fixture.householdId, memberId, "fri", [
      ["protein", "String cheese / cheese cubes"],
      ["carb", "Rice cakes"],
      ["veggie", "Baby carrots"],
      ["fruit", "Strawberries"],
    ]);

    await signInViaUi(page, fixture.ownerEmail);
    await page.goto("/grocery/review");

    const carrotsRow = page
      .getByTestId("review-proposed-list")
      .locator("li")
      .filter({ hasText: "Baby carrots" });
    await expect(carrotsRow.locator("input[type=checkbox]")).toBeChecked();

    // Case-insensitive on purpose — "baby CARROTS" must match the component.
    await page.getByTestId("review-pantry-input").fill("baby CARROTS");
    await page.getByTestId("review-pantry-add").click();
    await expect(carrotsRow.getByTestId("review-pantry-tag")).toBeVisible();
    await expect(carrotsRow.locator("input[type=checkbox]")).not.toBeChecked();

    const { data: staple } = await admin
      .from("pantry_items")
      .select("id")
      .eq("household_id", fixture.householdId)
      .single();
    await page.getByTestId(`review-pantry-remove-${staple!.id}`).click();
    await expect(carrotsRow.getByTestId("review-pantry-tag")).toHaveCount(0);
  });
});

test.describe("grocery review — kids are locked out", () => {
  test("a kid is redirected off the page and sees neither entry point", async ({
    page,
  }) => {
    // Seeded kid, read-only: the Test Household always has ready lunches.
    await page.goto("/login");
    await page.getByTestId("login-email").fill("kid@choremander.local");
    await page.getByTestId("login-password").fill(FIXTURE_PASSWORD);
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/$/);

    await expect(page.getByTestId("home-grocery-link")).toBeVisible();
    await expect(page.getByTestId("home-review-link")).toHaveCount(0);

    // A kid's /lunches is their own week summary — no adult review chrome.
    await page.goto("/lunches");
    await expect(page).toHaveURL(/\/lunches\/build\//);
    await expect(page.getByTestId("builder-week")).toBeVisible();
    await expect(page.getByTestId("lunches-review-cta")).toHaveCount(0);

    await page.goto("/grocery/review");
    await expect(page).toHaveURL(/\/grocery$/);
  });

  test("a kid's forged processing and pantry writes die at the database", async () => {
    const kid = await signedInClient("kid@choremander.local");

    // RPC: the processed transition fails WITH CHECK and rolls back whole.
    const { error: rpcError } = await kid.rpc("process_ready_lunches", {
      p_lunch_ids: [SEEDED_READY_LUNCH],
      p_lunch_item_names: ["Kid forged item"],
    });
    expect(rpcError).toBeTruthy();
    const { data: lunch } = await admin
      .from("lunches")
      .select("status")
      .eq("id", SEEDED_READY_LUNCH)
      .single();
    expect(lunch!.status).toBe("ready");
    const { data: forged } = await admin
      .from("grocery_items")
      .select("id")
      .eq("name", "Kid forged item");
    expect(forged).toHaveLength(0);

    // Direct inserts: review sources and pantry are closed to kids.
    const { error: sourceError } = await kid.from("grocery_items").insert({
      list_id: "00000000-0000-0000-0000-0000000000e1",
      name: "Kid lunch-source item",
      source: "lunch",
      added_by: "00000000-0000-0000-0000-0000000000c3",
    });
    expect(sourceError).toBeTruthy();

    const { error: pantryError } = await kid.from("pantry_items").insert({
      household_id: TEST_HOUSEHOLD,
      name: "Kid staple",
    });
    expect(pantryError).toBeTruthy();
  });
});
