import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import {
  admin,
  createInviteFixture,
  destroyInviteFixture,
  signUpApiUser,
} from "./helpers/invite-fixtures";

// Seeded read-only tokens (supabase/seed.sql). The pending one is only ever
// *rendered* here — redemption tests build isolated fixtures instead so this
// stays pending for every run.
const SEEDED_PENDING = "a1".repeat(32);
const SEEDED_EXPIRED = "e2".repeat(32);
const SEEDED_REVOKED = "c3".repeat(32);

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const PASSWORD = "test-password-123";

function anonApi() {
  return createClient(URL, ANON_KEY, { auth: { persistSession: false } });
}

async function signUpFreshUser(page: Page, prefix: string) {
  const email = `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@choremander.local`;
  await page.getByTestId("login-toggle").click();
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(PASSWORD);
  await page.getByTestId("login-submit").click();
  return email;
}

test.describe("join — signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("a valid pending token shows who invited you, not a dead-end", async ({
    page,
  }) => {
    await page.goto(`/join/${SEEDED_PENDING}`);
    const summary = page.getByTestId("join-summary");
    await expect(summary).toContainText("Test Household");
    await expect(summary).toContainText("Test User");
    await expect(page.getByTestId("join-signin-link")).toBeVisible();
    await expect(page.getByTestId("join-invalid")).not.toBeVisible();
  });

  for (const [label, token] of [
    ["unknown", "f0".repeat(32)],
    ["expired", SEEDED_EXPIRED],
    ["revoked", SEEDED_REVOKED],
  ] as const) {
    test(`an ${label} token is a dead-end with no sign-up prompt`, async ({
      page,
    }) => {
      await page.goto(`/join/${token}`);
      await expect(page.getByTestId("join-invalid")).toBeVisible();
      await expect(page.getByTestId("join-summary")).not.toBeVisible();
      await expect(page.getByTestId("join-signin-link")).not.toBeVisible();
    });
  }

  test("the token survives sign-up and the join completes end-to-end", async ({
    page,
  }) => {
    const fixture = await createInviteFixture("adult");
    try {
      // Land on the invite, bounce through auth, come back, accept.
      await page.goto(`/join/${fixture.token}`);
      await expect(page.getByTestId("join-summary")).toContainText(
        fixture.householdName,
      );
      await page.getByTestId("join-signin-link").click();
      await expect(page).toHaveURL(new RegExp(`/login\\?redirect=`));

      await signUpFreshUser(page, "join-invitee");

      // Back on the join page with the same token, now signed in.
      await expect(page).toHaveURL(new RegExp(`/join/${fixture.token}$`));
      await page.getByTestId("join-display-name").fill("Joined Adult");
      await page.getByTestId("join-accept").click();

      // Lands home, in the *invited* household.
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByTestId("household-name")).toHaveText(
        fixture.householdName,
      );

      // Server-side truth: exactly the invited role, invite consumed.
      const { data: invite } = await admin
        .from("household_invitations")
        .select("status, accepted_by")
        .eq("id", fixture.invitationId)
        .single();
      expect(invite!.status).toBe("accepted");
      expect(invite!.accepted_by).not.toBeNull();

      const { data: joined } = await admin
        .from("household_members")
        .select("role, display_name")
        .eq("household_id", fixture.householdId)
        .eq("user_id", invite!.accepted_by)
        .single();
      expect(joined!.role).toBe("adult");
      expect(joined!.display_name).toBe("Joined Adult");

      // The used link is now a dead-end.
      await page.goto(`/join/${fixture.token}`);
      await expect(page.getByTestId("join-invalid")).toBeVisible();
    } finally {
      await destroyInviteFixture(fixture);
    }
  });
});

test.describe("join — signed in with a household", () => {
  // Default storage state: test@ (adult of Test Household).

  test("a member of another household is refused, with no writes", async ({
    page,
  }) => {
    const fixture = await createInviteFixture("adult");
    try {
      await page.goto(`/join/${fixture.token}`);
      await expect(page.getByTestId("join-has-household")).toBeVisible();
      await expect(page.getByTestId("join-accept")).not.toBeVisible();

      const { data: invite } = await admin
        .from("household_invitations")
        .select("status")
        .eq("id", fixture.invitationId)
        .single();
      expect(invite!.status).toBe("pending");
    } finally {
      await destroyInviteFixture(fixture);
    }
  });
});

test.describe("join — redemption API invariants", () => {
  test("redeeming is atomic: a double-submit yields exactly one membership", async () => {
    const fixture = await createInviteFixture("adult");
    const invitee = await signUpApiUser("double-submit");
    try {
      const [first, second] = await Promise.all([
        invitee.client.rpc("redeem_invitation", {
          p_token: fixture.token,
          p_display_name: "Racer",
        }),
        invitee.client.rpc("redeem_invitation", {
          p_token: fixture.token,
          p_display_name: "Racer",
        }),
      ]);

      const failures = [first, second].filter((r) => r.error !== null);
      expect(failures).toHaveLength(1);

      const { count } = await admin
        .from("household_members")
        .select("*", { count: "exact", head: true })
        .eq("user_id", invitee.userId);
      expect(count).toBe(1);
    } finally {
      await destroyInviteFixture(fixture);
    }
  });

  test("a user who already has a household cannot redeem (no writes)", async () => {
    const fixture = await createInviteFixture("adult");
    try {
      const api = anonApi();
      await api.auth.signInWithPassword({
        email: "test@choremander.local",
        password: PASSWORD,
      });
      const { error } = await api.rpc("redeem_invitation", {
        p_token: fixture.token,
        p_display_name: "Greedy",
      });
      expect(error).not.toBeNull();
      expect(error!.message).toContain("already_in_household");

      const { data: invite } = await admin
        .from("household_invitations")
        .select("status, accepted_by")
        .eq("id", fixture.invitationId)
        .single();
      expect(invite!.status).toBe("pending");
      expect(invite!.accepted_by).toBeNull();
    } finally {
      await destroyInviteFixture(fixture);
    }
  });

  test("expired, revoked, and unknown tokens are rejected without partial writes", async () => {
    // newuser@ stays household-less because every attempt here must fail.
    const api = anonApi();
    await api.auth.signInWithPassword({
      email: "newuser@choremander.local",
      password: PASSWORD,
    });

    for (const token of [SEEDED_EXPIRED, SEEDED_REVOKED, "f0".repeat(32), "nonsense"]) {
      const { error } = await api.rpc("redeem_invitation", {
        p_token: token,
        p_display_name: "Hopeful",
      });
      expect(error, `token ${token} should be rejected`).not.toBeNull();
    }

    const { count } = await admin
      .from("household_members")
      .select("*", { count: "exact", head: true })
      .eq("user_id", "00000000-0000-0000-0000-0000000000a3");
    expect(count).toBe(0);

    // Failed attempts never mutate the invites.
    const { data: seeded } = await admin
      .from("household_invitations")
      .select("id, status")
      .in("id", [
        "00000000-0000-0000-0000-0000000000d2",
        "00000000-0000-0000-0000-0000000000d3",
      ]);
    expect(new Set(seeded!.map((i) => i.status))).toEqual(
      new Set(["expired", "revoked"]),
    );
  });

  test("redeeming requires authentication", async () => {
    const { error } = await anonApi().rpc("redeem_invitation", {
      p_token: SEEDED_PENDING,
      p_display_name: "Anon",
    });
    expect(error).not.toBeNull();

    // And the seeded pending invite is untouched.
    const { data } = await admin
      .from("household_invitations")
      .select("status")
      .eq("id", "00000000-0000-0000-0000-0000000000d1")
      .single();
    expect(data!.status).toBe("pending");
  });

  test("get_invitation_public leaks nothing for unusable tokens", async () => {
    const api = anonApi();
    for (const token of [SEEDED_EXPIRED, SEEDED_REVOKED, "f0".repeat(32)]) {
      const { data } = await api.rpc("get_invitation_public", {
        p_token: token,
      });
      expect(data).toEqual([]);
    }

    const { data: valid } = await api.rpc("get_invitation_public", {
      p_token: SEEDED_PENDING,
    });
    expect(valid).toEqual([
      {
        household_name: "Test Household",
        invited_role: "adult",
        invited_by: "Test User",
      },
    ]);
  });
});
