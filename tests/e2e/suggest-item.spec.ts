import { test, expect, type Page } from "@playwright/test";
import {
  admin,
  createHouseholdFixture,
  destroyHouseholdFixture,
  signUpApiUser,
  FIXTURE_PASSWORD,
} from "./helpers/invite-fixtures";

// Suggest-an-item (slice 10): the builder's "ask a grown-up" provisional pick
// (docs/surfaces/lunch-builder.md) and the adult approval queue on lunch
// lists (docs/surfaces/lunch-lists.md). Everything runs in isolated fixture
// households; the RPCs' permission enforcement is exercised API-level below.

/** Adds a fresh kid member directly (service role) to a fixture household. */
async function addKidMember(householdId: string, displayName: string) {
  const kid = await signUpApiUser("suggest-kid");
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

/** Waits until every queued builder write has settled. */
async function settled(page: Page) {
  await expect(page.getByTestId("builder-tray")).toHaveAttribute(
    "data-pending",
    "0",
  );
}

test.describe("lunch builder — ask a grown-up", () => {
  test("a kid's ask becomes a pending pick that persists, fills its category, and survives being replaced (the ask stays queued)", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("suggest-build");
    const kid = await addKidMember(fixture.householdId, "Maya");
    try {
      await signIn(page, kid.email);
      await page.goto(`/lunches/build/${kid.memberId}/mon`);

      // Focus starts on protein (nothing picked yet). Ask for something new.
      await page.getByTestId("builder-suggest").click();
      await page.getByTestId("builder-suggest-name").fill("Dino Nuggets");
      await page.getByTestId("builder-suggest-submit").click();

      // The ask lands in the box immediately, visibly pending.
      await expect(page.getByTestId("builder-pending-tag")).toBeVisible();
      const proteinSlot = page
        .getByTestId("builder-tray")
        .getByRole("button", {
          name: "Protein: Dino Nuggets (waiting for a grown-up)",
        });
      await expect(proteinSlot).toBeVisible();
      await settled(page);

      // Server truth: a pending suggestion + a provisional slot (exactly one
      // of component/suggestion set), created atomically by the RPC.
      const { data: suggestion } = await admin
        .from("component_suggestions")
        .select("id, status, category, name, member_id")
        .eq("household_id", fixture.householdId)
        .single();
      expect(suggestion).toMatchObject({
        status: "pending",
        category: "protein",
        name: "Dino Nuggets",
        member_id: kid.memberId,
      });
      const { data: slot } = await admin
        .from("lunch_items")
        .select("component_id, suggestion_id")
        .eq("suggestion_id", suggestion!.id)
        .single();
      expect(slot).toMatchObject({
        component_id: null,
        suggestion_id: suggestion!.id,
      });

      // Reload: the provisional pick was persisted, not just optimistic.
      await page.reload();
      await expect(page.getByTestId("builder-pending-tag")).toBeVisible();

      // A pending pick fills its category: complete the other three required
      // slots and the day reads complete (the tab's status dot).
      for (const category of ["carb", "veggie", "fruit"] as const) {
        await page.getByTestId(`builder-chip-${category}`).click();
        await page
          .locator('[data-testid^="builder-option-"]')
          .first()
          .click();
      }
      await settled(page);
      await expect(page.getByTestId("builder-day-tab-mon")).toHaveAttribute(
        "data-status",
        "complete",
      );

      // Change of mind: an approved tile replaces the provisional pick…
      await page.getByTestId("builder-chip-protein").click();
      const firstProtein = page.locator('[data-testid^="builder-option-"]').first();
      const proteinName = (await firstProtein.getAttribute("data-name"))!;
      await firstProtein.click();
      await settled(page);
      await expect(
        page
          .getByTestId("builder-tray")
          .getByRole("button", { name: `Protein: ${proteinName}` }),
      ).toBeVisible();

      // …but replacing the pick is not withdrawing the ask: the suggestion
      // stays pending in the adult queue, and the slot is a normal pick now.
      const { data: after } = await admin
        .from("component_suggestions")
        .select("status")
        .eq("id", suggestion!.id)
        .single();
      expect(after!.status).toBe("pending");
      const { data: slots } = await admin
        .from("lunch_items")
        .select("category, component_id, suggestion_id")
        .eq("suggestion_id", suggestion!.id);
      expect(slots).toEqual([]);
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});

test.describe("lunch lists — the adult queue", () => {
  test("approve mints an active component and turns the kid's provisional pick into a normal one", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("suggest-approve");
    const kid = await addKidMember(fixture.householdId, "Milo");
    // The ask, through the real product path (the kid's own session).
    const { data: suggestionId, error } = await kid.client.rpc(
      "suggest_component",
      {
        p_member_id: kid.memberId,
        p_weekday: "tue",
        p_category: "veggie",
        p_name: "Rainbow Carrots",
      },
    );
    if (error) throw error;
    try {
      await signIn(page, fixture.ownerEmail);
      await page.goto("/settings/lunch-lists");

      const row = page.getByTestId(`lists-suggestion-${suggestionId}`);
      await expect(row).toContainText("Rainbow Carrots");
      await expect(row).toContainText("asked by Milo");
      await page
        .getByTestId(`lists-suggestion-approve-${suggestionId}`)
        .click();

      // The resolved ask leaves the queue; the component joins its category.
      await expect(row).toHaveCount(0);
      await expect(page.getByTestId("lists-section-veggie")).toContainText(
        "Rainbow Carrots",
      );

      // Server truth: approved + repointed, no dangling half-state.
      const { data: suggestion } = await admin
        .from("component_suggestions")
        .select("status, component_id, resolved_by, resolved_at")
        .eq("id", suggestionId)
        .single();
      expect(suggestion!.status).toBe("approved");
      expect(suggestion!.component_id).not.toBeNull();
      expect(suggestion!.resolved_at).not.toBeNull();
      const { data: component } = await admin
        .from("lunch_components")
        .select("category, name, active")
        .eq("id", suggestion!.component_id!)
        .single();
      expect(component).toMatchObject({
        category: "veggie",
        name: "Rainbow Carrots",
        active: true,
      });
      const { data: slots } = await admin
        .from("lunch_items")
        .select("component_id, suggestion_id, lunches (member_id)")
        .eq("component_id", suggestion!.component_id!);
      expect(slots).toHaveLength(1);
      expect(slots![0]).toMatchObject({
        component_id: suggestion!.component_id,
        suggestion_id: null,
      });
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("decline empties the kid's slot and tells them gently — never as an error", async ({
    page,
  }) => {
    const fixture = await createHouseholdFixture("suggest-reject");
    const kid = await addKidMember(fixture.householdId, "Nora");
    const { data: suggestionId, error } = await kid.client.rpc(
      "suggest_component",
      {
        p_member_id: kid.memberId,
        p_weekday: "wed",
        p_category: "dessert",
        p_name: "Chocolate Volcano",
      },
    );
    if (error) throw error;
    // A second, unrelated pick proves reject only touches its own slot.
    const { data: fruit } = await admin
      .from("lunch_components")
      .select("id, name")
      .eq("household_id", fixture.householdId)
      .eq("category", "fruit")
      .eq("active", true)
      .limit(1)
      .single();
    const { error: pickError } = await kid.client
      .from("lunch_items")
      .insert({
        lunch_id: (
          await admin
            .from("lunches")
            .select("id")
            .eq("member_id", kid.memberId)
            .eq("weekday", "wed")
            .single()
        ).data!.id,
        category: "fruit",
        component_id: fruit!.id,
      });
    if (pickError) throw pickError;

    try {
      await signIn(page, fixture.ownerEmail);
      await page.goto("/settings/lunch-lists");
      await page
        .getByTestId(`lists-suggestion-reject-${suggestionId}`)
        .click();
      await expect(
        page.getByTestId(`lists-suggestion-${suggestionId}`),
      ).toHaveCount(0);

      // No component was minted; the suggestion is stamped rejected.
      const { data: suggestion } = await admin
        .from("component_suggestions")
        .select("status, component_id")
        .eq("id", suggestionId)
        .single();
      expect(suggestion).toMatchObject({
        status: "rejected",
        component_id: null,
      });

      // The provisional slot is gone; the other pick is untouched.
      const { data: slots } = await admin
        .from("lunch_items")
        .select("category, component_id, suggestion_id, lunches!inner (member_id)")
        .eq("lunches.member_id", kid.memberId);
      expect(slots).toHaveLength(1);
      expect(slots![0]).toMatchObject({
        category: "fruit",
        component_id: fruit!.id,
      });

      // The kid is told once, warmly — the declined notice, not builder-error.
      await page.context().clearCookies();
      await signIn(page, kid.email);
      await page.goto(`/lunches/build/${kid.memberId}/wed`);
      const notice = page.getByTestId("builder-suggestion-declined");
      await expect(notice).toBeVisible();
      await expect(notice).toContainText("Chocolate Volcano");
      await expect(page.getByTestId("builder-error")).toHaveCount(0);
      await expect(
        page
          .getByTestId("builder-tray")
          .getByRole("button", { name: "Dessert: empty" }),
      ).toBeVisible();
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});

test.describe("permissions & RPC edges (API-level)", () => {
  test("forged asks and resolves die at the database", async () => {
    const fixture = await createHouseholdFixture("suggest-forge");
    const kidA = await addKidMember(fixture.householdId, "Ava");
    const kidB = await addKidMember(fixture.householdId, "Ben");
    try {
      // A kid cannot suggest onto a sibling's lunch.
      const forged = await kidB.client.rpc("suggest_component", {
        p_member_id: kidA.memberId,
        p_weekday: "mon",
        p_category: "carb",
        p_name: "Forged Toast",
      });
      expect(forged.error?.message).toContain("not_your_lunch");

      // A kid cannot resolve anything.
      const { data: suggestionId } = await kidA.client.rpc(
        "suggest_component",
        {
          p_member_id: kidA.memberId,
          p_weekday: "mon",
          p_category: "carb",
          p_name: "Cinnamon Toast",
        },
      );
      const kidApprove = await kidA.client.rpc(
        "approve_component_suggestion",
        { p_suggestion_id: suggestionId },
      );
      expect(kidApprove.error?.message).toContain("adults_only");
      const kidReject = await kidB.client.rpc("reject_component_suggestion", {
        p_suggestion_id: suggestionId,
      });
      expect(kidReject.error?.message).toContain("adults_only");

      // Provisional slots can't be forged with direct writes either — the
      // lunch_items policies still demand a valid component_id.
      const { data: lunch } = await admin
        .from("lunches")
        .select("id")
        .eq("member_id", kidA.memberId)
        .eq("weekday", "mon")
        .single();
      const forgedSlot = await kidA.client.from("lunch_items").insert({
        lunch_id: lunch!.id,
        category: "veggie",
        component_id: null,
        suggestion_id: suggestionId,
      });
      expect(forgedSlot.error).not.toBeNull();

      // An adult from another household can't resolve it.
      const stranger = await createHouseholdFixture("suggest-stranger");
      try {
        const crossResolve = await stranger.client.rpc(
          "approve_component_suggestion",
          { p_suggestion_id: suggestionId },
        );
        expect(crossResolve.error?.message).toContain("not_found");
      } finally {
        await destroyHouseholdFixture(stranger.householdId);
      }

      // And a double-resolve is a loud no-op.
      const first = await fixture.client.rpc("approve_component_suggestion", {
        p_suggestion_id: suggestionId,
      });
      expect(first.error).toBeNull();
      const second = await fixture.client.rpc("reject_component_suggestion", {
        p_suggestion_id: suggestionId,
      });
      expect(second.error?.message).toContain("already_resolved");
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });

  test("approve reuses an existing same-name component case-insensitively instead of duplicating", async () => {
    const fixture = await createHouseholdFixture("suggest-reuse");
    const kid = await addKidMember(fixture.householdId, "Rey");
    try {
      // "apple slices" already ships in the fruit defaults.
      const { data: existing } = await admin
        .from("lunch_components")
        .select("id, name")
        .eq("household_id", fixture.householdId)
        .eq("category", "fruit")
        .ilike("name", "apple slices")
        .single();
      expect(existing).not.toBeNull();

      const { data: suggestionId } = await kid.client.rpc(
        "suggest_component",
        {
          p_member_id: kid.memberId,
          p_weekday: "thu",
          p_category: "fruit",
          p_name: "APPLE SLICES",
        },
      );
      const approved = await fixture.client.rpc(
        "approve_component_suggestion",
        { p_suggestion_id: suggestionId },
      );
      expect(approved.error).toBeNull();
      expect(approved.data).toBe(existing!.id);

      // No duplicate row appeared.
      const { data: matches } = await admin
        .from("lunch_components")
        .select("id")
        .eq("household_id", fixture.householdId)
        .eq("category", "fruit")
        .ilike("name", "apple slices");
      expect(matches).toHaveLength(1);
    } finally {
      await destroyHouseholdFixture(fixture.householdId);
    }
  });
});
