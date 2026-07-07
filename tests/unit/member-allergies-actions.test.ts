import { describe, it, expect, beforeEach, vi } from "vitest";

// Server-action unit tests: validation, the adult gate, note parsing, and
// error mapping. The RLS layer itself is covered API-level in
// tests/e2e/rls.spec.ts.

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
  addAllergyAction,
  removeAllergyAction,
} from "@/lib/actions/member-allergies";

const MEMBER_ID = "3e6bc478-38cb-4a3b-9a3e-38a778f04e01";
const ALLERGY_ID = "9a1c2b34-5678-4d90-abcd-1234567890ef";

function formData(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: "adult-user" } } });
  mocks.getMembershipForUser.mockResolvedValue({
    id: "member-1",
    household_id: "household-1",
    role: "adult",
  });
  mocks.insert.mockResolvedValue({ error: null });
  mocks.eq.mockResolvedValue({ error: null });
});

describe("addAllergyAction", () => {
  it("inserts into the adult's household with a trimmed note", async () => {
    const result = await addAllergyAction(
      undefined,
      formData({ memberId: MEMBER_ID, substance: " Peanut ", notes: "  EpiPen  " }),
    );

    expect(result).toBeUndefined();
    expect(mocks.insert).toHaveBeenCalledWith({
      household_id: "household-1",
      member_id: MEMBER_ID,
      substance: "Peanut",
      notes: "EpiPen",
    });
  });

  it("treats a blank/missing note as null", async () => {
    await addAllergyAction(
      undefined,
      formData({ memberId: MEMBER_ID, substance: "Dairy" }),
    );
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ notes: null }),
    );
  });

  it("rejects kids without writing", async () => {
    mocks.getMembershipForUser.mockResolvedValue({
      id: "member-2",
      household_id: "household-1",
      role: "kid",
    });

    const result = await addAllergyAction(
      undefined,
      formData({ memberId: MEMBER_ID, substance: "Shellfish" }),
    );

    expect(result).toEqual({ error: "Only adults can edit allergies." });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects a missing substance before doing anything", async () => {
    const result = await addAllergyAction(
      undefined,
      formData({ memberId: MEMBER_ID, substance: "   " }),
    );

    expect(result).toBeDefined();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects a non-uuid member id", async () => {
    const result = await addAllergyAction(
      undefined,
      formData({ memberId: "not-a-uuid", substance: "Peanut" }),
    );

    expect(result).toBeDefined();
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});

describe("removeAllergyAction", () => {
  // A plain form action — no role gate here; RLS silently no-ops a kid's
  // forged delete (verified API-level in rls.spec.ts).
  it("deletes the record by id", async () => {
    await removeAllergyAction(
      formData({ allergyId: ALLERGY_ID, memberId: MEMBER_ID }),
    );

    expect(mocks.del).toHaveBeenCalled();
    expect(mocks.eq).toHaveBeenCalledWith("id", ALLERGY_ID);
  });

  it("ignores a non-uuid allergy id without deleting", async () => {
    await removeAllergyAction(formData({ allergyId: "nope", memberId: MEMBER_ID }));
    expect(mocks.del).not.toHaveBeenCalled();
  });
});
