import { describe, it, expect, beforeEach, vi } from "vitest";

// Server-action unit tests: validation (curated set only), the
// own-member-or-adult gate, and error mapping. The RPC's own enforcement is
// covered API-level in tests/e2e/member-themes.spec.ts.

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  getMembershipForUser: vi.fn(),
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    rpc: mocks.rpc,
  }),
}));

vi.mock("@/lib/supabase/queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/supabase/queries")>()),
  getMembershipForUser: mocks.getMembershipForUser,
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

import { setMemberThemeAction } from "@/lib/actions/member-themes";

const MEMBER_ID = "3e6bc478-38cb-4a3b-9a3e-38a778f04e01";
const OTHER_MEMBER_ID = "5b7de590-4a1c-4e2f-8b6d-2f9c81d4ea22";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "kid-user" } } });
  mocks.getMembershipForUser.mockResolvedValue({
    id: MEMBER_ID,
    household_id: "household-1",
    role: "kid",
  });
  mocks.rpc.mockResolvedValue({ error: null });
});

describe("setMemberThemeAction", () => {
  it("lets a kid pick their own pair", async () => {
    const result = await setMemberThemeAction({
      memberId: MEMBER_ID,
      theme: "fox-orange",
    });

    expect(result).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith("set_member_theme", {
      p_member_id: MEMBER_ID,
      p_theme: "fox-orange",
    });
  });

  it("lets a kid clear back to the default look (null)", async () => {
    const result = await setMemberThemeAction({
      memberId: MEMBER_ID,
      theme: null,
    });

    expect(result).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith("set_member_theme", {
      p_member_id: MEMBER_ID,
      p_theme: null,
    });
  });

  it("rejects a kid setting a sibling's theme without calling the RPC", async () => {
    const result = await setMemberThemeAction({
      memberId: OTHER_MEMBER_ID,
      theme: "cat-teal",
    });

    expect(result).toEqual({ error: "You can only pick your own look." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("lets an adult set anyone's theme", async () => {
    mocks.getMembershipForUser.mockResolvedValue({
      id: "adult-member",
      household_id: "household-1",
      role: "adult",
    });

    const result = await setMemberThemeAction({
      memberId: OTHER_MEMBER_ID,
      theme: "sloth-blue",
    });

    expect(result).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith("set_member_theme", {
      p_member_id: OTHER_MEMBER_ID,
      p_theme: "sloth-blue",
    });
  });

  it("rejects a value outside the curated set before doing anything", async () => {
    const result = await setMemberThemeAction({
      memberId: MEMBER_ID,
      theme: "hot-pink-flames",
    });

    expect(result).toEqual({ error: "That look isn't one of the choices." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("maps an RPC failure to a friendly error", async () => {
    mocks.rpc.mockResolvedValue({ error: { message: "not_allowed" } });

    const result = await setMemberThemeAction({
      memberId: MEMBER_ID,
      theme: "frog-green",
    });

    expect(result).toEqual({ error: "Couldn't save that look. Try again?" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
