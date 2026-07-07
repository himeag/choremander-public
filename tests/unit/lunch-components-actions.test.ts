import { describe, it, expect, beforeEach, vi } from "vitest";

// Server-action unit tests: validation, the adult gate, allergen parsing, and
// error mapping. The RLS layer itself is covered API-level in
// tests/e2e/rls.spec.ts.

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  getMembershipForUser: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: () => ({
      insert: mocks.insert,
      update: (values: Record<string, unknown>) => {
        mocks.update(values);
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
  addLunchComponentAction,
  toggleLunchComponentAction,
} from "@/lib/actions/lunch-components";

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

describe("addLunchComponentAction", () => {
  it("inserts into the adult's household with parsed allergen tags", async () => {
    const result = await addLunchComponentAction(
      undefined,
      formData({ category: "veggie", name: " Snap peas ", allergens: "Soy, dairy,, " }),
    );

    expect(result).toBeUndefined();
    expect(mocks.insert).toHaveBeenCalledWith({
      household_id: "household-1",
      category: "veggie",
      name: "Snap peas",
      allergens: ["soy", "dairy"],
    });
  });

  it("treats a missing allergens field as no tags", async () => {
    await addLunchComponentAction(
      undefined,
      formData({ category: "fruit", name: "Kiwi" }),
    );
    expect(mocks.insert).toHaveBeenCalledWith(
      expect.objectContaining({ allergens: [] }),
    );
  });

  it("rejects kids without writing", async () => {
    mocks.getMembershipForUser.mockResolvedValue({
      id: "member-2",
      household_id: "household-1",
      role: "kid",
    });

    const result = await addLunchComponentAction(
      undefined,
      formData({ category: "dessert", name: "Everything" }),
    );

    expect(result).toEqual({ error: "Only adults can edit the lists." });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects an unknown category before doing anything", async () => {
    const result = await addLunchComponentAction(
      undefined,
      formData({ category: "candy", name: "Everything" }),
    );

    expect(result).toBeDefined();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("maps a unique violation to a friendly duplicate message", async () => {
    mocks.insert.mockResolvedValue({ error: { code: "23505" } });

    const result = await addLunchComponentAction(
      undefined,
      formData({ category: "protein", name: "Hummus" }),
    );

    expect(result).toEqual({ error: "That one's already on the list." });
  });
});

describe("toggleLunchComponentAction", () => {
  it("updates the active flag for adults", async () => {
    const result = await toggleLunchComponentAction(
      undefined,
      formData({
        componentId: "3e6bc478-38cb-4a3b-9a3e-38a778f04e01",
        active: "false",
      }),
    );

    expect(result).toBeUndefined();
    expect(mocks.update).toHaveBeenCalledWith({ active: false });
    expect(mocks.eq).toHaveBeenCalledWith(
      "id",
      "3e6bc478-38cb-4a3b-9a3e-38a778f04e01",
    );
  });

  it("rejects kids without writing", async () => {
    mocks.getMembershipForUser.mockResolvedValue({
      id: "member-2",
      household_id: "household-1",
      role: "kid",
    });

    const result = await toggleLunchComponentAction(
      undefined,
      formData({
        componentId: "3e6bc478-38cb-4a3b-9a3e-38a778f04e01",
        active: "false",
      }),
    );

    expect(result).toEqual({ error: "Only adults can edit the lists." });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("rejects a non-uuid component id", async () => {
    const result = await toggleLunchComponentAction(
      undefined,
      formData({ componentId: "not-a-uuid", active: "false" }),
    );

    expect(result).toBeDefined();
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
