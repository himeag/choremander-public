import { test, expect, type Page } from "@playwright/test";
import {
  admin,
  createHouseholdFixture,
  destroyHouseholdFixture,
  signUpApiUser,
  FIXTURE_PASSWORD,
} from "./helpers/invite-fixtures";

// Meal planner (slice 11): the dateless meal list (docs/surfaces/meals.md)
// and its grocery-review integration (docs/surfaces/grocery-review.md).
// Everything runs in isolated fixture households; RLS edges are exercised
// API-level below, mirroring rls.spec.ts.

/** Adds a fresh kid member directly (service role) to a fixture household. */
async function addKidMember(householdId: string, displayName: string) {
  const kid = await signUpApiUser("meals-kid");
  const { data, error } = await admin
    .from("household_members")
    .insert({
      household_id: householdId,
      user_id: kid.userId,
      display_name: displayName,
      role: "kid",
    })
    .select("id")
    .single();
  if (error) throw error;
  return { ...kid, memberId: data.id };
}

test.use({ storageState: { cookies: [], origins: [] } });

async function signIn(page: Page, email: string, password = FIXTURE_PASSWORD) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe("meal planner — the full loop", () => {
  test("an adult adds a meal, feedback toggles, ready → review settles it with meal-sourced groceries", async ({
    page,
  }) => {
    // The suite's longest journey — six navigations, two action round-trips,
    // two DB polls. On a slow CI runner the default 30s budget is tight
    // (it timed out at the *final* assertion twice); triple it.
    test.slow();
    const fixture = await createHouseholdFixture("meals-flow");
    try {
      await signIn(page, fixture.ownerEmail);

      // Home carries the Meals entry for everyone.
      await expect(page.getByTestId("home-meals-link")).toBeVisible();
      await page.getByTestId("home-meals-link").click();
      await expect(page).toHaveURL(/\/meals$/);

      // Adults see the planner inside the shell.
      await expect(page.getByTestId("adult-shell-nav-meals")).toBeVisible();

      // A starter chip prefills; the input stays editable; add.
      await page.getByTestId("meals-starter-0").click();
      await expect(page.getByTestId("meals-add-name")).toHaveValue("Stir-fry");
      await page.getByTestId("meals-add-name").fill("Veggie stir-fry");
      await page.getByTestId("meals-add-submit").click();
      await expect(page.getByTestId("meals-list")).toContainText(
        "Veggie stir-fry",
      );

      const { data: meal } = await admin
        .from("meals")
        .select("id, status, name")
        .eq("household_id", fixture.householdId)
        .single();
      expect(meal).toMatchObject({ status: "draft", name: "Veggie stir-fry" });

      // Rate: on, then off — one row per member per meal, presence is the
      // thumbs-up.
      const rate = page.getByTestId(`meal-rate-${meal!.id}`);
      await rate.click();
      await expect(rate).toHaveAttribute("aria-pressed", "true");
      await expect(rate).toContainText("1");
      await expect
        .poll(async () => {
          const { count } = await admin
            .from("meal_feedback")
            .select("id", { count: "exact", head: true })
            .eq("meal_id", meal!.id)
            .eq("kind", "rating");
          return count;
        })
        .toBe(1);
      await rate.click();
      await expect(rate).toHaveAttribute("aria-pressed", "false");
      await expect(rate).toContainText("0");

      // Ready — it joins the Household view's meals strip and the review.
      await page.getByTestId(`meals-ready-toggle-${meal!.id}`).click();
      await expect(page.getByTestId(`meals-card-${meal!.id}`)).toContainText(
        "ready for review",
      );

      await page.goto("/lunches");
      await expect(page.getByTestId("lunches-meals-strip")).toContainText(
        "Veggie stir-fry",
      );
      await page.getByTestId("lunches-review-cta").click();
      // The review is the adult Groceries view's left column (slice 14).
      await expect(page).toHaveURL(/\/grocery$/);

      // The meal is in the settling set; its groceries are typed in and
      // tagged with the `meal` source.
      await expect(
        page.getByTestId(`review-ready-meal-${meal!.id}`),
      ).toContainText("Veggie stir-fry");
      await expect(page.getByTestId("review-summary")).toContainText("1 plan");
      await page.getByTestId("review-meal-add").fill("Rice noodles");
      await page.getByTestId("review-meal-add-submit").click();
      await expect(page.getByTestId("review-meal-item-0")).toContainText(
        "Rice noodles",
      );
      await page.getByTestId("review-confirm").click();
      await expect(page).toHaveURL(/\/grocery$/);
      await expect(page.getByTestId("grocery-list")).toContainText(
        "Rice noodles",
      );

      // Server truth: meal processed; the item carries source='meal'.
      const { data: settled } = await admin
        .from("meals")
        .select("status")
        .eq("id", meal!.id)
        .single();
      expect(settled!.status).toBe("processed");
      const { data: items } = await admin
        .from("grocery_items")
        .select("name, source, grocery_lists!inner (household_id)")
        .eq("grocery_lists.household_id", fixture.householdId);
      expect(items).toEqual([{ name: "Rice noodles", source: "meal", grocery_lists: expect.anything() }]);

      // Settled history: read-only on the planner, out of the next review.
      await page.goto("/meals");
      await expect(page.getByTestId(`meals-card-${meal!.id}`)).toContainText(
        "settled",
      );
      await expect(
        page.getByTestId(`meals-ready-toggle-${meal!.id}`),
      ).toHaveCount(0);
      await page.goto("/grocery/review");
      await expect(page.getByTestId("review-empty")).toBeVisible();
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("a kid adds, renames, readies, suggests — and drafts-only delete holds", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("meals-kid");
    const kid = await addKidMember(fixture.householdId, "Maya");
    try {
      await signIn(page, kid.email);
      await page.goto("/meals");

      // Kids get the plain surface (no adult shell), same capabilities.
      await expect(page.getByTestId("adult-shell-nav")).toHaveCount(0);
      await page.getByTestId("meals-add-name").fill("Taco night");
      await page.getByTestId("meals-add-submit").click();
      await expect(page.getByTestId("meals-list")).toContainText("Taco night");

      const { data: meal } = await admin
        .from("meals")
        .select("id")
        .eq("household_id", fixture.householdId)
        .single();

      // Rename (collaborative default — any member).
      await page.getByTestId(`meals-edit-${meal!.id}`).click();
      await page.getByTestId("meals-edit-name").fill("Fish taco night");
      await page.getByTestId("meals-edit-save").click();
      await expect(page.getByTestId(`meals-card-${meal!.id}`)).toContainText(
        "Fish taco night",
      );

      // Ready (kids included); the delete affordance leaves with draft
      // status.
      await page.getByTestId(`meals-ready-toggle-${meal!.id}`).click();
      await expect(page.getByTestId(`meals-card-${meal!.id}`)).toContainText(
        "ready for review",
      );
      await expect(page.getByTestId(`meals-delete-${meal!.id}`)).toHaveCount(0);

      // …and RLS refuses a forged delete of a ready meal.
      const forgedDelete = await kid.client
        .from("meals")
        .delete()
        .eq("id", meal!.id)
        .select("id");
      expect(forgedDelete.data).toEqual([]);

      // Un-ready → draft deletes fine.
      await page.getByTestId(`meals-ready-toggle-${meal!.id}`).click();
      await page.getByTestId(`meals-delete-${meal!.id}`).click();
      await expect(page.getByTestId(`meals-card-${meal!.id}`)).toHaveCount(0);
      const { data: gone } = await admin
        .from("meals")
        .select("id")
        .eq("id", meal!.id)
        .maybeSingle();
      expect(gone).toBeNull();

      // A free-standing idea — no meal row until someone adds one.
      await page.getByTestId("meals-suggest").click();
      await page.getByTestId("meals-suggest-name").fill("Pancake dinner");
      await page.getByTestId("meals-suggest-submit").click();
      await expect(page.getByTestId("meals-suggestions-list")).toContainText(
        "Pancake dinner",
      );
      const { data: mealsAfter } = await admin
        .from("meals")
        .select("id")
        .eq("household_id", fixture.householdId);
      expect(mealsAfter).toEqual([]);
      const { data: suggestion } = await admin
        .from("meal_feedback")
        .select("kind, meal_id, value, member_id")
        .eq("household_id", fixture.householdId)
        .single();
      expect(suggestion).toMatchObject({
        kind: "suggestion",
        meal_id: null,
        value: "Pancake dinner",
        member_id: kid.memberId,
      });
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("a stale meal review refuses to settle: un-readied mid-review → error, no writes", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("meals-stale");
    const { data: meal, error } = await admin
      .from("meals")
      .insert({
        household_id: fixture.householdId,
        name: "Soup & bread",
        status: "ready",
        created_by: (
          await admin
            .from("household_members")
            .select("id")
            .eq("household_id", fixture.householdId)
            .single()
        ).data!.id,
      })
      .select("id")
      .single();
    if (error) throw error;

    try {
      await signIn(page, fixture.ownerEmail);
      await page.goto("/grocery/review");
      await expect(
        page.getByTestId(`review-ready-meal-${meal!.id}`),
      ).toBeVisible();

      // The plan changes underneath the open review.
      await admin.from("meals").update({ status: "draft" }).eq("id", meal!.id);

      await page.getByTestId("review-confirm").click();
      await expect(page.getByTestId("review-error")).toBeVisible();

      // Nothing was written: still draft, no grocery items.
      const { data: after } = await admin
        .from("meals")
        .select("status")
        .eq("id", meal!.id)
        .single();
      expect(after!.status).toBe("draft");
      const { data: items } = await admin
        .from("grocery_items")
        .select("id, grocery_lists!inner (household_id)")
        .eq("grocery_lists.household_id", fixture.householdId);
      expect(items).toEqual([]);
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});

test.describe("meals — RLS edges (API-level)", () => {
  test("cross-household reads/writes, kid processing, forged feedback, and the shape CHECK all die at the database", async () => {
    const fixture = await createHouseholdFixture("meals-rls");
    const kid = await addKidMember(fixture.householdId, "Ben");
    const stranger = await createHouseholdFixture("meals-stranger");
    try {
      const { data: ownerMember } = await admin
        .from("household_members")
        .select("id")
        .eq("household_id", fixture.householdId)
        .eq("role", "adult")
        .single();
      const { data: meal } = await admin
        .from("meals")
        .insert({
          household_id: fixture.householdId,
          name: "Chicken bowls",
          status: "ready",
          created_by: ownerMember!.id,
        })
        .select("id")
        .single();

      // Another household sees nothing and cannot write in.
      const { data: crossRead } = await stranger.client
        .from("meals")
        .select("id");
      expect(crossRead).toEqual([]);
      const crossInsert = await stranger.client.from("meals").insert({
        household_id: fixture.householdId,
        name: "Intruder stew",
        created_by: ownerMember!.id,
      });
      expect(crossInsert.error).not.toBeNull();

      // A kid cannot process a meal — the adult-only WITH CHECK branch
      // raises (USING filters silently, WITH CHECK errors).
      const kidProcess = await kid.client
        .from("meals")
        .update({ status: "processed" })
        .eq("id", meal!.id)
        .select("id");
      expect(kidProcess.error).not.toBeNull();

      // Feedback is own-row only: forging another member's id is rejected.
      const forgedFeedback = await kid.client.from("meal_feedback").insert({
        household_id: fixture.householdId,
        meal_id: meal!.id,
        member_id: ownerMember!.id,
        kind: "rating",
      });
      expect(forgedFeedback.error).not.toBeNull();

      // Binary: a second rating row for the same (meal, member) is refused.
      const first = await kid.client.from("meal_feedback").insert({
        household_id: fixture.householdId,
        meal_id: meal!.id,
        member_id: kid.memberId,
        kind: "rating",
      });
      expect(first.error).toBeNull();
      const dupe = await kid.client.from("meal_feedback").insert({
        household_id: fixture.householdId,
        meal_id: meal!.id,
        member_id: kid.memberId,
        kind: "rating",
      });
      expect(dupe.error?.code).toBe("23505");

      // The shape CHECK: a rating without a meal, or a suggestion with one,
      // never lands.
      const shapeless = await kid.client.from("meal_feedback").insert({
        household_id: fixture.householdId,
        member_id: kid.memberId,
        kind: "rating",
      });
      expect(shapeless.error).not.toBeNull();
      const misshapen = await kid.client.from("meal_feedback").insert({
        household_id: fixture.householdId,
        meal_id: meal!.id,
        member_id: kid.memberId,
        kind: "suggestion",
        value: "Wrong shape",
      });
      expect(misshapen.error).not.toBeNull();
    } finally {
      await destroyHouseholdFixture(stranger.householdId);
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});
