import { describe, it, expect, beforeEach, vi } from "vitest";

// Server-action unit tests: validation, the adults-only gate on resolve, RPC
// wiring, and error mapping. The RPCs' own permission enforcement (DEFINER
// with explicit checks) is covered API-level in tests/e2e/suggest-item.spec.ts.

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

import {
  approveSuggestionAction,
  rejectSuggestionAction,
  suggestComponentAction,
} from "@/lib/actions/suggestions";

const MEMBER_ID = "3e6bc478-38cb-4a3b-9a3e-38a778f04e01";
const SUGGESTION_ID = "9a1c2b34-5678-4d90-abcd-1234567890ef";

function formData(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  mocks.rpc.mockResolvedValue({ data: SUGGESTION_ID, error: null });
  mocks.getMembershipForUser.mockResolvedValue({
    id: "adult-member",
    household_id: "household-1",
    role: "adult",
  });
});

describe("suggestComponentAction", () => {
  it("calls the atomic RPC with the trimmed ask and returns the id", async () => {
    const result = await suggestComponentAction({
      memberId: MEMBER_ID,
      weekday: "mon",
      category: "protein",
      name: "  Dino nuggets  ",
    });

    expect(result).toEqual({ suggestionId: SUGGESTION_ID });
    expect(mocks.rpc).toHaveBeenCalledWith("suggest_component", {
      p_member_id: MEMBER_ID,
      p_weekday: "mon",
      p_category: "protein",
      p_name: "Dino nuggets",
    });
  });

  it("rejects a bogus weekday, category, or blank name before the RPC", async () => {
    const cases = [
      { memberId: MEMBER_ID, weekday: "someday", category: "protein", name: "x" },
      { memberId: MEMBER_ID, weekday: "mon", category: "candy", name: "x" },
      { memberId: MEMBER_ID, weekday: "mon", category: "protein", name: "   " },
    ];
    for (const input of cases) {
      const result = await suggestComponentAction(input);
      expect(result).toEqual({ error: "That didn't make sense — try again." });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("maps a ready lunch to the un-ready hint", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "lunch_not_editable" },
    });

    const result = await suggestComponentAction({
      memberId: MEMBER_ID,
      weekday: "mon",
      category: "fruit",
      name: "Starfruit",
    });

    expect(result).toEqual({
      error: "This lunch is marked ready — un-ready it to edit.",
    });
  });

  it("maps a forged member to the ownership message", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "not_your_lunch" },
    });

    const result = await suggestComponentAction({
      memberId: MEMBER_ID,
      weekday: "mon",
      category: "fruit",
      name: "Starfruit",
    });

    expect(result).toEqual({ error: "Couldn't start this lunch. Is it yours?" });
  });
});

describe("approve / reject suggestion actions", () => {
  it("approve calls its RPC and revalidates the lists page", async () => {
    const result = await approveSuggestionAction(
      undefined,
      formData({ suggestionId: SUGGESTION_ID }),
    );

    expect(result).toBeUndefined();
    expect(mocks.rpc).toHaveBeenCalledWith("approve_component_suggestion", {
      p_suggestion_id: SUGGESTION_ID,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/settings/lunch-lists");
  });

  it("reject calls its RPC", async () => {
    const result = await rejectSuggestionAction(
      undefined,
      formData({ suggestionId: SUGGESTION_ID }),
    );

    expect(result).toBeUndefined();
    expect(mocks.rpc).toHaveBeenCalledWith("reject_component_suggestion", {
      p_suggestion_id: SUGGESTION_ID,
    });
  });

  it("turns a kid away before the RPC", async () => {
    mocks.getMembershipForUser.mockResolvedValue({
      id: "kid-member",
      household_id: "household-1",
      role: "kid",
    });

    const result = await approveSuggestionAction(
      undefined,
      formData({ suggestionId: SUGGESTION_ID }),
    );

    expect(result).toEqual({ error: "Only adults can decide on suggestions." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("maps a lost resolve race to the refresh hint", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { message: "already_resolved" },
    });

    const result = await rejectSuggestionAction(
      undefined,
      formData({ suggestionId: SUGGESTION_ID }),
    );

    expect(result).toEqual({
      error: "Already handled — refresh to see the latest.",
    });
  });

  it("rejects a malformed id without touching the database", async () => {
    const result = await approveSuggestionAction(
      undefined,
      formData({ suggestionId: "nope" }),
    );

    expect(result).toEqual({ error: "That didn't make sense — try again." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
