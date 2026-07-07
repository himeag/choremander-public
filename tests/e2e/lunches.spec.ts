import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

// UI flows for the lunches board + kid builder (docs/surfaces/lunches.md,
// docs/surfaces/lunch-builder.md). Seed fixtures (supabase/seed.sql):
//   Test Household b1: Test User (adult, member c1), Kid Tester (kid, c3)
//   Kid lunches f1-f3 mon-wed READY, f4 thu draft (2 items)
//   Adult lunch f5 fri draft (complete, 4 items)
// fullyParallel: each test owns its weekday/member and cleans up after itself.
// Status text on SEEDED rows isn't asserted here (rls.spec.ts flips some
// statuses transiently); statuses are asserted only on rows a test creates.

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);

const ADULT_MEMBER = "00000000-0000-0000-0000-0000000000c1";
const KID_MEMBER = "00000000-0000-0000-0000-0000000000c3";
const KID_MON_LUNCH = "00000000-0000-0000-0000-0000000000f1";
const KID_THU_LUNCH = "00000000-0000-0000-0000-0000000000f4";

async function deleteLunch(memberId: string, weekday: string) {
  await admin
    .from("lunches")
    .delete()
    .eq("member_id", memberId)
    .eq("weekday", weekday)
    .neq("status", "processed");
}

test.describe("adult household view", () => {
  test("home links to lunches; an adult sees every kid's week and no adult rows", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByTestId("home-lunches-link").click();
    await expect(page).toHaveURL(/\/lunches$/);

    const view = page.getByTestId("lunches-household");
    await expect(view).toBeVisible();

    // One row per KID — the adult member has no lunch row anymore.
    const kidRow = page.getByTestId(`lunches-kid-${KID_MEMBER}`);
    await expect(kidRow).toBeVisible();
    await expect(kidRow).toContainText("Kid Tester");
    await expect(page.getByTestId(`lunches-kid-${ADULT_MEMBER}`)).toHaveCount(
      0,
    );

    // The kid's seeded lunches render with their status subs (household-wide
    // visibility, adult edit access).
    await expect(
      page.getByTestId(`lunches-status-${KID_MON_LUNCH}`),
    ).toBeVisible();
    await expect(
      page.getByTestId(`lunches-status-${KID_THU_LUNCH}`),
    ).toBeVisible();

    // The shell chrome is present and points at the shipped surfaces.
    await expect(page.getByTestId("adult-shell-nav")).toBeVisible();
    await expect(
      page.getByTestId("adult-shell-nav-groceries"),
    ).toHaveAttribute("href", "/grocery");
    await expect(page.getByTestId("adult-shell-nav-family")).toHaveAttribute(
      "href",
      "/family",
    );

    // The per-kid week link opens that kid's week summary.
    await page.getByTestId(`lunches-kid-open-${KID_MEMBER}`).click();
    await expect(page).toHaveURL(new RegExp(`/lunches/build/${KID_MEMBER}$`));
    await expect(page.getByTestId("builder-week")).toBeVisible();
  });
});

// Under parallel-worker load a bare chip click can race a rerender. Click
// the category chip and confirm the switch actually landed ("Choose your …"
// heading), retrying the whole step if the click got swallowed.
async function showCategory(
  page: import("@playwright/test").Page,
  category: string,
  headingText: string,
) {
  await expect(async () => {
    await page.getByTestId(`builder-chip-${category}`).click();
    await expect(
      page.getByRole("heading", { name: new RegExp(headingText) }),
    ).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15000 });
}

// Pick a tile and confirm it landed in its category chip. dispatchEvent
// ("click") because Next's dev overlay (<nextjs-portal>) can steal
// coordinate-based clicks while routes compile under parallel load — and
// because the market pager keeps off-page tiles in the DOM but hidden
// (paging is presentation only), so a dispatched click reaches a tile on
// any page. Retried end-to-end in case a click is still lost.
async function pickTile(
  page: import("@playwright/test").Page,
  category: string,
  heading: string,
  trayLabel: string,
  name: string,
) {
  await expect(async () => {
    await showCategory(page, category, heading);
    await page
      .locator('[data-testid^="builder-option-"]')
      .filter({ hasText: name })
      .dispatchEvent("click");
    await expect(
      page.getByRole("button", { name: `${trayLabel}: ${name}` }),
    ).toBeVisible({ timeout: 2500 });
  }).toPass({ timeout: 20000 });
  // Let the write settle before the next step — data-pending counts the
  // builder's in-flight server calls (slow CI runners otherwise race them).
  await expect(page.getByTestId("builder-tray")).toHaveAttribute(
    "data-pending",
    "0",
    { timeout: 20000 },
  );
}

test.describe("adult builds a lunch end-to-end", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async () => {
    await deleteLunch(ADULT_MEMBER, "sat");
  });
  test.afterAll(async () => {
    await deleteLunch(ADULT_MEMBER, "sat");
  });

  test("picks save immediately, survive a reload, and replace per slot", async ({
    page,
  }) => {
    // Adult self-lunches have no UI path since the role split, but the
    // builder routes still work for any member an adult may edit — including
    // themselves. Deep-link straight in.
    await page.goto(`/lunches/build/${ADULT_MEMBER}/sat`);
    await expect(page).toHaveURL(/\/lunches\/build\//);

    // Pick a protein, then replace it — one pick per category. The tray is
    // the state assertion surface (always mounted, independent of which
    // category grid currently has focus — under CI load the focus can settle
    // on a later category, making tile-level aria asserts racy).
    await pickTile(page, "protein", "Choose your protein", "Protein", "Hummus");
    await pickTile(page, "protein", "Choose your protein", "Protein", "Tuna");
    await expect(
      page.getByRole("button", { name: "Protein: Tuna" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Protein: Hummus" }),
    ).toHaveCount(0);

    // Reload mid-build: the replacement persisted server-side (the tray now
    // renders from the server's rows, not client state).
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Protein: Tuna" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Protein: Hummus" }),
    ).toHaveCount(0);
  });

  test("completing all four groups reaches the day review; finishing without a treat is the skip", async ({
    page,
  }) => {
    await page.goto(`/lunches/build/${ADULT_MEMBER}/sat`);

    for (const [category, heading, trayLabel, name] of [
      ["carb", "Choose your carb", "Carb / starch", "Rice cakes"],
      ["veggie", "Choose your veggie", "Veggie", "Baby carrots"],
      ["fruit", "Choose your fruit", "Fruit", "Banana"],
    ] as const) {
      await pickTile(page, category, heading, trayLabel, name);
    }

    // Dessert stays optional: Finish with the treat slot empty IS the skip.
    await showCategory(page, "dessert", "Choose your treat");
    await expect(page.getByTestId("builder-next")).toContainText("Finish");
    await page.getByTestId("builder-next").click();

    // The day review celebrates and lists the picks.
    const review = page.getByTestId("builder-review");
    await expect(review).toBeVisible();
    await expect(review).toContainText("Saturday's lunch is packed!");
    await expect(review).toContainText("Rice cakes");

    // Back to the week summary: Saturday's card reads complete.
    await review.getByRole("link", { name: "Back to my week" }).click();
    await expect(page).toHaveURL(new RegExp(`/lunches/build/${ADULT_MEMBER}$`));
    await expect(page.getByTestId("builder-week")).toBeVisible();
    await expect(
      page.getByTestId("builder-day-card-sat"),
    ).toHaveAttribute("data-status", "complete");
  });

  test("the week CTA promotes complete drafts, is reversible, and the adult view mirrors kid ready state", async ({
    page,
  }) => {
    // Promote from the week summary's CTA…
    await page.goto(`/lunches/build/${ADULT_MEMBER}`);
    const cta = page.getByTestId("builder-week-ready");
    await expect(cta).toContainText("I'm ready!");
    await cta.click();

    // Wait for the UI to confirm the round-trip BEFORE asserting the DB —
    // the label flips only after the action + router.refresh complete.
    await expect(cta).toContainText("Sent to a grown-up");
    const { data: sat } = await admin
      .from("lunches")
      .select("status")
      .eq("member_id", ADULT_MEMBER)
      .eq("weekday", "sat")
      .neq("status", "processed")
      .single();
    expect(sat!.status).toBe("ready");

    // …and reverse it from the same control.
    await cta.click();
    await expect(cta).toContainText("I'm ready!");
    const { data: reverted } = await admin
      .from("lunches")
      .select("status")
      .eq("member_id", ADULT_MEMBER)
      .eq("weekday", "sat")
      .neq("status", "processed")
      .single();
    expect(reverted!.status).toBe("draft");

    // The adult Household view carries the same action per kid (the seeded
    // kid always has ready or complete-draft lunches — presence only, so
    // parallel status flips can't flake this).
    await page.goto("/lunches");
    await expect(
      page.getByTestId(`lunches-ready-toggle-${KID_MEMBER}`),
    ).toBeVisible();
  });

  test("tapping a picked tile takes it back out; clear wipes the day", async ({
    page,
  }) => {
    // Un-pick: tap the picked protein (Tuna, from the first test) again.
    await page.goto(`/lunches/build/${ADULT_MEMBER}/sat`);
    await showCategory(page, "protein", "Choose your protein");
    await page
      .locator('[data-testid^="builder-option-"]')
      .filter({ hasText: "Tuna" })
      .dispatchEvent("click");
    await expect(
      page.getByRole("button", { name: "Protein: empty" }),
    ).toBeVisible();
    await expect(page.getByTestId("builder-tray")).toHaveAttribute(
      "data-pending",
      "0",
      { timeout: 20000 },
    );
    // Persisted: the slot is still empty after a reload.
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Protein: empty" }),
    ).toBeVisible();

    // Clear a kid's draft day from the adult Household view. Stage a kid
    // SUNDAY draft (a member-day no other test owns) — which also proves the
    // weekend column only renders when a kid actually has a weekend lunch.
    const HOUSEHOLD = "00000000-0000-0000-0000-0000000000b1";
    const { data: carrot } = await admin
      .from("lunch_components")
      .select("id")
      .eq("household_id", HOUSEHOLD)
      .eq("name", "Baby carrots")
      .single();
    const { data: kidLunch } = await admin
      .from("lunches")
      .insert({
        household_id: HOUSEHOLD,
        member_id: KID_MEMBER,
        weekday: "sun",
        status: "draft",
      })
      .select("id")
      .single();
    await admin.from("lunch_items").insert({
      lunch_id: kidLunch!.id,
      category: "veggie",
      component_id: carrot!.id,
    });

    try {
      await page.goto("/lunches");
      await expect(
        page.getByTestId(`lunches-kid-cell-${KID_MEMBER}-sun`),
      ).toContainText("Baby carrots");
      await page.getByTestId(`lunches-clear-${kidLunch!.id}`).click();
      await expect(
        page.getByTestId(`lunches-clear-${kidLunch!.id}`),
      ).toHaveCount(0);
      const { data: gone } = await admin
        .from("lunches")
        .select("id")
        .eq("id", kidLunch!.id)
        .maybeSingle();
      expect(gone).toBeNull();
    } finally {
      await deleteLunch(KID_MEMBER, "sun");
    }
  });
});

test.describe("deactivated components leave the builder", () => {
  test("a deactivated option stops being offered", async ({ page }) => {
    const name = `E2E Ghost Pepper ${Date.now()}`;
    const { data: created } = await admin
      .from("lunch_components")
      .insert({
        household_id: "00000000-0000-0000-0000-0000000000b1",
        category: "veggie",
        name,
      })
      .select("id")
      .single();

    await page.goto(`/lunches/build/${ADULT_MEMBER}/sun`);
    await page.getByTestId("builder-chip-veggie").click();
    // The pager keeps every option in the DOM (off-page tiles are hidden,
    // never dropped) — presence, not visibility, is the offered/not-offered
    // signal.
    await expect(page.getByTestId(`builder-option-${created!.id}`)).toHaveCount(
      1,
    );

    await admin
      .from("lunch_components")
      .update({ active: false })
      .eq("id", created!.id);
    await page.reload();
    await page.getByTestId("builder-chip-veggie").click();
    await expect(page.getByTestId(`builder-option-${created!.id}`)).toHaveCount(0);

    await admin.from("lunch_components").delete().eq("id", created!.id);
    await deleteLunch(ADULT_MEMBER, "sun");
  });
});

test.describe("kid experience", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test.describe.configure({ mode: "serial" });

  test.afterAll(async () => {
    await deleteLunch(KID_MEMBER, "sat");
  });

  async function signInAsKid(page: import("@playwright/test").Page) {
    await page.goto("/login");
    await page.getByTestId("login-email").fill("kid@choremander.local");
    await page.getByTestId("login-password").fill("test-password-123");
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL("/");
  }

  test("a kid lands on their own week only and can't open anyone else's", async ({
    page,
  }) => {
    await signInAsKid(page);

    // /lunches is role-shaped: a kid lands on their own week summary.
    await page.goto("/lunches");
    await expect(page).toHaveURL(new RegExp(`/lunches/build/${KID_MEMBER}$`));
    const week = page.getByTestId("builder-week");
    await expect(week).toBeVisible();
    await expect(week).toContainText("Kid Tester's lunch week");

    // Nothing of anyone else's renders here — no adult name, no review
    // chrome, no family matrix.
    await expect(page.getByText("Test User")).toHaveCount(0);
    await expect(page.getByTestId("lunches-review-cta")).toHaveCount(0);
    await expect(page.getByTestId("lunches-protein-strip")).toHaveCount(0);
    await expect(page.getByTestId("lunches-household")).toHaveCount(0);

    // Build a real pick via a day card; reload to confirm it persisted.
    await page.getByTestId("builder-day-card-sat").click();
    await expect(page).toHaveURL(/\/lunches\/build\/.*\/sat$/);
    await pickTile(page, "protein", "Choose your protein", "Protein", "Hummus");
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Protein: Hummus" }),
    ).toBeVisible();

    // A kid empties a day by unpicking (the one-tap clear is adult chrome).
    await showCategory(page, "protein", "Choose your protein");
    await page
      .locator('[data-testid^="builder-option-"]')
      .filter({ hasText: "Hummus" })
      .dispatchEvent("click");
    await expect(
      page.getByRole("button", { name: "Protein: empty" }),
    ).toBeVisible();
    await expect(page.getByTestId("builder-tray")).toHaveAttribute(
      "data-pending",
      "0",
      { timeout: 20000 },
    );

    // Forging another member's builder or week URL bounces to /lunches,
    // which lands the kid right back on their own week.
    await page.goto(`/lunches/build/${ADULT_MEMBER}/sun`);
    await expect(page).toHaveURL(new RegExp(`/lunches/build/${KID_MEMBER}$`));
    await page.goto(`/lunches/build/${ADULT_MEMBER}`);
    await expect(page).toHaveURL(new RegExp(`/lunches/build/${KID_MEMBER}$`));
  });
});

test.describe("shared-protein nudge (slice 7)", () => {
  const HOUSEHOLD = "00000000-0000-0000-0000-0000000000b1";

  test("board strip surfaces this week's proteins with counts", async ({
    page,
  }) => {
    await page.goto("/lunches");
    const strip = page.getByTestId("lunches-protein-strip");
    await expect(strip).toBeVisible();
    // The kid's mon/tue/wed are all rotisserie chicken (seeded ready) — the
    // shared-protein pattern. It surfaces on the strip with its count of 3.
    await expect(strip).toContainText("Cooked / rotisserie chicken");
    await expect(strip).toContainText("×3");
  });

  test("builder floats + badges a protein a sibling already picked, none disabled", async ({
    page,
  }) => {
    // Build the adult's lunch (adult/wed is a member-day no other test uses):
    // the kid's seeded chicken is a shared, unprocessed protein.
    await page.goto(`/lunches/build/${ADULT_MEMBER}/wed`);
    await page.getByTestId("builder-chip-protein").click();

    const badge = page.getByTestId("builder-shared-badge").first();
    await expect(badge).toBeVisible();
    await expect(badge).toContainText("Kid Tester picked this too!");

    // The shared protein floats to the front, and every option stays enabled —
    // this is a nudge, never a rule.
    const firstProtein = page
      .locator('[data-testid^="builder-option-"]')
      .first();
    await expect(firstProtein).toContainText("Cooked / rotisserie chicken");
    await expect(firstProtein).toBeEnabled();
  });

  test("strip gently flags fragmentation at 4+ distinct proteins", async ({
    page,
  }) => {
    // Seed baseline is 3 distinct proteins (chicken, hummus, turkey). Add a
    // 4th distinct one on adult/thu — a member-day no other test touches — to
    // cross the nudge threshold, then clean it up. Asserting only the flag's
    // presence keeps this robust against parallel tests nudging the count.
    const { data: tuna } = await admin
      .from("lunch_components")
      .select("id")
      .eq("household_id", HOUSEHOLD)
      .eq("name", "Tuna")
      .single();
    const { data: lunch } = await admin
      .from("lunches")
      .insert({
        household_id: HOUSEHOLD,
        member_id: ADULT_MEMBER,
        weekday: "thu",
        status: "draft",
      })
      .select("id")
      .single();
    await admin.from("lunch_items").insert({
      lunch_id: lunch!.id,
      category: "protein",
      component_id: tuna!.id,
    });

    try {
      await page.goto("/lunches");
      await expect(page.getByTestId("lunches-protein-strip")).toContainText(
        "could two lunches share one?",
      );
    } finally {
      await admin.from("lunches").delete().eq("id", lunch!.id);
    }
  });
});

test.describe("builder failure path", () => {
  test("a pick that can't reach the server reverts and shows an error", async ({
    page,
  }) => {
    // The adult's seeded fri draft has all four groups and no dessert, so
    // the builder opens focused on the empty dessert slot. Every server-
    // action POST is intercepted (the send and its one retry both die at
    // the network layer), so nothing persists — no cleanup, no seeded-row
    // mutation.
    await page.route("**/lunches/build/**", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 500, body: "" })
        : route.continue(),
    );

    await page.goto(`/lunches/build/${ADULT_MEMBER}/fri`);
    const option = page.locator('[data-testid^="builder-option-"]').first();
    await option.click();

    await expect(page.getByTestId("builder-error")).toBeVisible();
    await expect(option).toHaveAttribute("aria-pressed", "false"); // reverted
    await expect(page.getByTestId("builder-tray")).toHaveAttribute(
      "data-pending",
      "0",
    );

    // Never persisted: the seeded draft still has exactly its four picks.
    const { data } = await admin
      .from("lunch_items")
      .select("id")
      .eq("lunch_id", "00000000-0000-0000-0000-0000000000f5");
    expect(data).toHaveLength(4);
  });
});
