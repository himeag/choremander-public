import { describe, it, expect, beforeEach, vi } from "vitest";

// Server-action unit tests: validation, the own-member-or-adult gate, and
// error mapping (incl. the duplicate → inline message). The RLS layer itself
// is covered API-level in tests/e2e/rls.spec.ts.

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  getMembershipForUser: vi.fn(),
  insert: vi.fn(),
  del: vi.fn(),
  eq: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: () => ({
      insert: mocks.insert,
      delete: () => {
        mocks.del();
        return { eq: mocks.eq };
      },
    }),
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
  addPreferenceAction,
  removePreferenceAction,
} from "@/lib/actions/member-preferences";

const MEMBER_ID = "3e6bc478-38cb-4a3b-9a3e-38a778f04e01";
const OTHER_MEMBER_ID = "5b7de590-4a1c-4e2f-8b6d-2f9c81d4ea22";
const PREFERENCE_ID = "9a1c2b34-5678-4d90-abcd-1234567890ef";

function formData(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "kid-user" } } });
  mocks.getMembershipForUser.mockResolvedValue({
    id: MEMBER_ID,
    household_id: "household-1",
    role: "kid",
  });
  mocks.insert.mockResolvedValue({ error: null });
  mocks.eq.mockResolvedValue({ error: null });
});

describe("addPreferenceAction", () => {
  it("lets a kid record their own like, trimmed", async () => {
    const result = await addPreferenceAction(
      undefined,
      formData({ memberId: MEMBER_ID, kind: "like", food: "  Hummus  " }),
    );

    expect(result).toBeUndefined();
    expect(mocks.insert).toHaveBeenCalledWith({
      household_id: "household-1",
      member_id: MEMBER_ID,
      kind: "like",
      food: "Hummus",
    });
  });

  it("rejects a kid writing another member's list without inserting", async () => {
    const result = await addPreferenceAction(
      undefined,
      formData({ memberId: OTHER_MEMBER_ID, kind: "dislike", food: "Peas" }),
    );

    expect(result).toEqual({
      error: "You can only edit your own likes and dislikes.",
    });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("lets an adult write anyone's list", async () => {
    mocks.getMembershipForUser.mockResolvedValue({
      id: "adult-member",
      household_id: "household-1",
      role: "adult",
    });

    const result = await addPreferenceAction(
      undefined,
      formData({ memberId: OTHER_MEMBER_ID, kind: "dislike", food: "Peas" }),
    );

    expect(result).toBeUndefined();
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ member_id: OTHER_MEMBER_ID, kind: "dislike" }),
    );
  });

  it("maps a unique violation to the inline duplicate message", async () => {
    mocks.insert.mockResolvedValue({ error: { code: "23505" } });

    const result = await addPreferenceAction(
      undefined,
      formData({ memberId: MEMBER_ID, kind: "like", food: "Hummus" }),
    );

    expect(result).toEqual({ error: "That one's already on the list." });
  });

  it("rejects a blank food or bogus kind before doing anything", async () => {
    const blank = await addPreferenceAction(
      undefined,
      formData({ memberId: MEMBER_ID, kind: "like", food: "   " }),
    );
    const bogus = await addPreferenceAction(
      undefined,
      formData({ memberId: MEMBER_ID, kind: "meh", food: "Hummus" }),
    );

    expect(blank).toBeDefined();
    expect(bogus).toBeDefined();
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});

describe("removePreferenceAction", () => {
  // A plain form action — no role gate here; RLS silently no-ops a forged
  // delete (verified API-level in rls.spec.ts).
  it("deletes the record by id", async () => {
    await removePreferenceAction(
      formData({ preferenceId: PREFERENCE_ID, memberId: MEMBER_ID }),
    );

    expect(mocks.del).toHaveBeenCalled();
    expect(mocks.eq).toHaveBeenCalledWith("id", PREFERENCE_ID);
  });

  it("ignores a non-uuid preference id without deleting", async () => {
    await removePreferenceAction(
      formData({ preferenceId: "nope", memberId: MEMBER_ID }),
    );
    expect(mocks.del).not.toHaveBeenCalled();
  });
});
