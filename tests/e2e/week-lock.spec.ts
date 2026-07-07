import { test, expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  admin,
  createHouseholdFixture,
  destroyHouseholdFixture,
  signUpApiUser,
  FIXTURE_PASSWORD,
  type HouseholdFixture,
} from "./helpers/invite-fixtures";

// The week lock (nav-cleanup slice 3): grocery processing LOCKS a lunch week
// — kids see every pick but can't edit; adults still can; an adult's Clear
// week archives it. UI flows + the RLS edges, in isolated fixture
// households.

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

test.use({ storageState: { cookies: [], origins: [] } });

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

/** Adds a fresh kid member directly (service role) to a fixture household. */
async function addKidMember(householdId: string, displayName: string) {
  const kid = await signUpApiUser("lock-kid");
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

/** Stages a lunch in a given status with named default-component picks. */
async function stageLunch(
  householdId: string,
  memberId: string,
  weekday: string,
  status: "draft" | "ready" | "processed",
  picks: [category: string, componentName: string][],
): Promise<string> {
  const { data: lunch, error } = await admin
    .from("lunches")
    .insert({ household_id: householdId, member_id: memberId, weekday, status })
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

const FULL_PICKS: [string, string][] = [
  ["protein", "Hummus"],
  ["carb", "Pita bread"],
  ["veggie", "Baby carrots"],
  ["fruit", "Banana"],
];

test.describe("week lock — kid experience", () => {
  let fixture: HouseholdFixture;

  test.afterEach(async () => {
    if (fixture) await destroyHouseholdFixture(fixture.householdId);
  });

  test("a locked day stays visible to the kid, read-only", async ({ page }) => {
    fixture = await createHouseholdFixture("lock-kid-view");
    const kid = await addKidMember(fixture.householdId, "Maya");
    await stageLunch(
      fixture.householdId,
      kid.memberId,
      "mon",
      "processed",
      FULL_PICKS,
    );

    await signInViaUi(page, kid.email);

    // The week summary shows the locked day with its picks, plus the
    // explainer — the kid can still see what to pack.
    await page.goto("/lunches");
    await expect(page).toHaveURL(`/lunches/build/${kid.memberId}`);
    const monCard = page.getByTestId("builder-day-card-mon");
    await expect(monCard).toHaveAttribute("data-locked", "true");
    await expect(monCard).toHaveAttribute("data-status", "complete");
    await expect(monCard).toContainText("On the grocery list");
    await expect(page.getByTestId("builder-week-locked")).toBeVisible();

    // Opening the day lands on the read-only view: picks visible, no tray,
    // no picker.
    await monCard.click();
    await expect(page.getByTestId("builder-locked")).toBeVisible();
    await expect(page.getByTestId("builder-locked")).toContainText("Hummus");
    await expect(page.getByTestId("builder-tray")).toHaveCount(0);
    await expect(page.getByTestId("builder-week-ready")).toHaveCount(0);

    // "← Week" goes home again.
    await page.getByTestId("back-link").click();
    await expect(page).toHaveURL(`/lunches/build/${kid.memberId}`);
  });

  test("RLS: a kid can't unlock, edit, or archive a locked lunch", async () => {
    fixture = await createHouseholdFixture("lock-kid-rls");
    const kid = await addKidMember(fixture.householdId, "Isla");
    const lunchId = await stageLunch(
      fixture.householdId,
      kid.memberId,
      "tue",
      "processed",
      FULL_PICKS,
    );
    const kidClient = await signedInClient(kid.email);

    // Unlock attempt: USING filters processed rows away from kids — the
    // update silently reaches zero rows and the lunch stays locked.
    await kidClient
      .from("lunches")
      .update({ status: "draft" })
      .eq("id", lunchId);
    const { data: after } = await admin
      .from("lunches")
      .select("status")
      .eq("id", lunchId)
      .single();
    expect(after!.status).toBe("processed");

    // Pick edit: the lunch_items policies raise for a kid on a processed
    // lunch (their own or not).
    const { data: component } = await admin
      .from("lunch_components")
      .select("id")
      .eq("household_id", fixture.householdId)
      .eq("category", "protein")
      .eq("name", "Turkey slices (deli)")
      .single();
    const { error: pickError } = await kidClient.from("lunch_items").upsert(
      {
        lunch_id: lunchId,
        category: "protein",
        component_id: component!.id,
      },
      { onConflict: "lunch_id,category" },
    );
    expect(pickError).not.toBeNull();

    // Archive attempt: the RPC is adult-only and raises.
    const { error: clearError } = await kidClient.rpc(
      "clear_processed_lunches",
    );
    expect(clearError).not.toBeNull();
    const { data: stillLive } = await admin
      .from("lunches")
      .select("archived_at")
      .eq("id", lunchId)
      .single();
    expect(stillLive!.archived_at).toBeNull();
  });
});

test.describe("week lock — adult keeps editing until the clear", () => {
  let fixture: HouseholdFixture;

  test.afterEach(async () => {
    if (fixture) await destroyHouseholdFixture(fixture.householdId);
  });

  test("an adult swaps a pick on a locked day through the normal builder", async ({
    page,
  }) => {
    fixture = await createHouseholdFixture("lock-adult-edit");
    const kid = await addKidMember(fixture.householdId, "Nora");
    const lunchId = await stageLunch(
      fixture.householdId,
      kid.memberId,
      "wed",
      "processed",
      FULL_PICKS,
    );

    await signInViaUi(page, fixture.ownerEmail);

    // The Household view shows the locked cell; opening it gives the adult
    // the normal builder, not the read-only view.
    await page.goto("/lunches");
    await expect(page.getByTestId(`lunches-status-${lunchId}`)).toContainText(
      "On the list",
    );
    await page.getByTestId(`lunches-kid-cell-${kid.memberId}-wed`).click();
    await expect(page).toHaveURL(`/lunches/build/${kid.memberId}/wed`);
    await expect(page.getByTestId("builder-locked")).toHaveCount(0);
    const tray = page.getByTestId("builder-tray");
    await expect(tray).toBeVisible();

    // Swap the protein; the write settles (data-pending drains) and the
    // day stays locked throughout.
    const { data: turkey } = await admin
      .from("lunch_components")
      .select("id")
      .eq("household_id", fixture.householdId)
      .eq("category", "protein")
      .eq("name", "Turkey slices (deli)")
      .single();
    // A complete day opens at the dessert step — hop to the protein chip
    // first. All tiles stay in the DOM but only the current pager page is
    // visible, so page forward until the target tile can be clicked.
    await page.getByTestId("builder-chip-protein").click();
    const tile = page.getByTestId(`builder-option-${turkey!.id}`);
    const pagerNext = page.getByTestId("builder-pager-next");
    for (
      let hop = 0;
      hop < 6 && !(await tile.isVisible()) && (await pagerNext.isEnabled());
      hop++
    ) {
      await pagerNext.click();
    }
    await tile.click();
    await expect(tray).toHaveAttribute("data-pending", "0");
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("lunch_items")
          .select("component_id")
          .eq("lunch_id", lunchId)
          .eq("category", "protein")
          .single();
        return data?.component_id;
      })
      .toBe(turkey!.id);
    const { data: still } = await admin
      .from("lunches")
      .select("status, archived_at")
      .eq("id", lunchId)
      .single();
    expect(still).toMatchObject({ status: "processed", archived_at: null });
  });

  test("Clear week archives only the locked lunches — in-flight plans survive", async () => {
    fixture = await createHouseholdFixture("lock-clear-scope");
    const kid = await addKidMember(fixture.householdId, "Milo");
    const lockedId = await stageLunch(
      fixture.householdId,
      kid.memberId,
      "thu",
      "processed",
      FULL_PICKS,
    );
    const draftId = await stageLunch(
      fixture.householdId,
      kid.memberId,
      "fri",
      "draft",
      [["protein", "Hummus"]],
    );
    const readyId = await stageLunch(
      fixture.householdId,
      kid.memberId,
      "mon",
      "ready",
      FULL_PICKS,
    );

    const adultClient = await signedInClient(fixture.ownerEmail);
    const { data: cleared, error } = await adultClient.rpc(
      "clear_processed_lunches",
    );
    expect(error).toBeNull();
    expect(cleared).toBe(1);

    const { data: rows } = await admin
      .from("lunches")
      .select("id, status, archived_at")
      .eq("household_id", fixture.householdId);
    const byId = new Map(rows!.map((r) => [r.id, r]));
    expect(byId.get(lockedId)!.archived_at).not.toBeNull();
    expect(byId.get(draftId)).toMatchObject({
      status: "draft",
      archived_at: null,
    });
    expect(byId.get(readyId)).toMatchObject({
      status: "ready",
      archived_at: null,
    });

    // The freed weekday is plannable again: a new draft on 'thu' violates
    // nothing (the unique index only covers unarchived rows).
    const { error: rebuildError } = await admin.from("lunches").insert({
      household_id: fixture.householdId,
      member_id: kid.memberId,
      weekday: "thu",
      status: "draft",
    });
    expect(rebuildError).toBeNull();
  });
});
