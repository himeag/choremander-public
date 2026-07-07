import { test, expect, type Page } from "@playwright/test";
import {
  admin,
  createHouseholdFixture,
  destroyHouseholdFixture,
  signUpApiUser,
  FIXTURE_PASSWORD,
} from "./helpers/invite-fixtures";

// Member food preferences (slice 9): likes/dislikes on the profile
// (docs/surfaces/member-profile.md) and their light ordering influence in the
// builder (docs/surfaces/lunch-builder.md). Tier composition is exhaustively
// unit-tested (builder-ordering.test.ts); the browser checks the wiring.
// Everything runs in isolated fixture households.

/** Adds a fresh kid member directly (service role) to a fixture household. */
async function addKidMember(householdId: string, displayName: string) {
  const kid = await signUpApiUser("pref-kid");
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

async function ownerMemberId(householdId: string): Promise<string> {
  const { data, error } = await admin
    .from("household_members")
    .select("id")
    .eq("household_id", householdId)
    .eq("role", "adult")
    .single();
  if (error) throw error;
  return data.id;
}

test.use({ storageState: { cookies: [], origins: [] } });

async function signIn(page: Page, email: string, password = FIXTURE_PASSWORD) {
  await page.goto("/login");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe("member profile — likes & dislikes", () => {
  test("a kid records their own like and dislike, hits the duplicate guard, and removes one", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("pref-own");
    const kid = await addKidMember(fixture.householdId, "Maya");
    try {
      await signIn(page, kid.email);
      await page.goto(`/members/${kid.memberId}`);

      // Record a like (the kind select defaults to "like").
      await page.getByTestId("profile-pref-food").fill("Strawberries");
      await page.getByTestId("profile-pref-submit").click();
      const list = page.getByTestId("profile-pref-list");
      await expect(list).toContainText("Strawberries");

      // A case-insensitive duplicate is rejected inline.
      await page.getByTestId("profile-pref-food").fill("  STRAWBERRIES ");
      await page.getByTestId("profile-pref-submit").click();
      await expect(page.getByTestId("profile-pref-error")).toContainText(
        "already on the list",
      );

      // Record a dislike.
      await page.getByTestId("profile-pref-kind").selectOption("dislike");
      await page.getByTestId("profile-pref-food").fill("Peas");
      await page.getByTestId("profile-pref-submit").click();
      await expect(list).toContainText("Peas");

      // Server-side truth: one like, one dislike.
      const { data: rows } = await admin
        .from("member_preferences")
        .select("id, kind, food")
        .eq("member_id", kid.memberId)
        .order("kind");
      expect(
        rows!.map(({ kind, food }) => ({ kind, food })),
      ).toEqual([
        { kind: "dislike", food: "Peas" },
        { kind: "like", food: "Strawberries" },
      ]);

      // Remove the like.
      const like = rows!.find((r) => r.kind === "like")!;
      await page.getByTestId(`profile-pref-remove-${like.id}`).click();
      await expect(list).not.toContainText("Strawberries");
      const { data: after } = await admin
        .from("member_preferences")
        .select("kind")
        .eq("member_id", kid.memberId);
      expect(after).toEqual([{ kind: "dislike" }]);
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("a kid sees a sibling's preferences read-only — no add form, no remove controls", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("pref-readonly");
    const adultMember = await ownerMemberId(fixture.householdId);
    const kid = await addKidMember(fixture.householdId, "Milo");
    const { data: staged } = await admin
      .from("member_preferences")
      .insert({
        household_id: fixture.householdId,
        member_id: adultMember,
        kind: "like",
        food: "Olives",
      })
      .select("id")
      .single();
    try {
      await signIn(page, kid.email);
      await page.goto(`/members/${adultMember}`);

      await expect(page.getByTestId("profile-pref-list")).toContainText(
        "Olives",
      );
      // The write controls are absent when it isn't your own list.
      await expect(page.getByTestId("profile-pref-add")).toHaveCount(0);
      await expect(
        page.getByTestId(`profile-pref-remove-${staged!.id}`),
      ).toHaveCount(0);
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});

test.describe("lunch builder — preference-aware ordering", () => {
  test("a liked fruit floats first with the heart, a disliked one sinks last and stays pickable", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("pref-builder");
    const memberId = await ownerMemberId(fixture.householdId);

    // The fixture household carries the shipped default components; the
    // builder's neutral order is alphabetical. Like the LAST fruit and
    // dislike the FIRST, then assert they swap ends of the grid.
    const { data: fruits } = await admin
      .from("lunch_components")
      .select("id, name")
      .eq("household_id", fixture.householdId)
      .eq("category", "fruit")
      .eq("active", true)
      .order("name");
    expect(fruits!.length).toBeGreaterThan(2);
    const liked = fruits![fruits!.length - 1];
    const disliked = fruits![0];
    await admin.from("member_preferences").insert([
      {
        household_id: fixture.householdId,
        member_id: memberId,
        kind: "like",
        food: liked.name,
      },
      {
        household_id: fixture.householdId,
        member_id: memberId,
        kind: "dislike",
        food: disliked.name,
      },
    ]);

    try {
      await signIn(page, fixture.ownerEmail);
      await page.goto(`/lunches/build/${memberId}/mon`);
      await page.getByTestId("builder-chip-fruit").click();

      // The pager keeps every option in the DOM (off-page tiles hidden, never
      // dropped), so the full ordered sequence is assertable without paging.
      const tiles = page.locator('[data-testid^="builder-option-"]');
      await expect(tiles).toHaveCount(fruits!.length);
      // Liked floats to the front (page 1) and wears the heart; disliked
      // sinks to the very end of the order.
      await expect(tiles.first()).toContainText(liked.name);
      await expect(
        tiles.first().getByTestId("builder-liked-badge"),
      ).toBeVisible();
      await expect(tiles.last()).toContainText(disliked.name);
      await expect(
        tiles.last().getByTestId("builder-liked-badge"),
      ).toHaveCount(0);

      // Never a gate: the disliked option is still happily pickable — a
      // dispatched click reaches it on whichever page it sits.
      await tiles.last().dispatchEvent("click");
      await expect(
        page
          .getByTestId("builder-tray")
          .getByRole("button", { name: `Fruit: ${disliked.name}` }),
      ).toBeVisible();
      await expect(page.getByTestId("builder-tray")).toHaveAttribute(
        "data-pending",
        "0",
      );
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});
