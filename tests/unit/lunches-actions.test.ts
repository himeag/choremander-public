import { describe, it, expect, beforeEach, vi } from "vitest";

// Unit coverage for the pure completeness rule and the ready-toggle
// branching. RLS enforcement itself is covered API-level in rls.spec.ts;
// full flows in lunches.spec.ts.

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  selectResult: { data: [] as unknown[] },
  update: vi.fn(),
  in: vi.fn(),
  delete: vi.fn(),
  deleteEq: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: mocks.getUser },
    from: () => ({
      select: () => ({
        eq: () => ({
          // toggleReadyAction reads live lunches via .is("archived_at", null)
          is: () => Promise.resolve(mocks.selectResult),
        }),
      }),
      update: (values: Record<string, unknown>) => {
        mocks.update(values);
        return { in: mocks.in };
      },
      delete: () => {
        mocks.delete();
        return {
          eq: (...args: unknown[]) => {
            mocks.deleteEq(...args);
            return Object.assign(Promise.resolve({ error: null }), {
              eq: (...more: unknown[]) => {
                mocks.deleteEq(...more);
                return Promise.resolve({ error: null });
              },
            });
          },
        };
      },
    }),
  }),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

import { isLunchComplete } from "@/lib/supabase/queries";
import {
  clearLunchAction,
  pickComponentAction,
  toggleReadyAction,
  unpickComponentAction,
} from "@/lib/actions/lunches";

const MEMBER = "3e6bc478-38cb-4a3b-9a3e-38a778f04e01";
const COMPONENT = "3e6bc478-38cb-4a3b-9a3e-38a778f04e02";

describe("isLunchComplete", () => {
  it("requires all four required categories", () => {
    expect(
      isLunchComplete([
        { category: "protein" },
        { category: "carb" },
        { category: "veggie" },
        { category: "fruit" },
      ]),
    ).toBe(true);
    expect(
      isLunchComplete([
        { category: "protein" },
        { category: "carb" },
        { category: "veggie" },
      ]),
    ).toBe(false);
  });

  it("dessert is optional and doesn't substitute for a required slot", () => {
    expect(
      isLunchComplete([
        { category: "protein" },
        { category: "carb" },
        { category: "veggie" },
        { category: "dessert" },
      ]),
    ).toBe(false);
    expect(
      isLunchComplete([
        { category: "protein" },
        { category: "carb" },
        { category: "veggie" },
        { category: "fruit" },
        { category: "dessert" },
      ]),
    ).toBe(true);
  });
});

describe("pickComponentAction validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  });

  it("rejects an unknown weekday without touching the database", async () => {
    const result = await pickComponentAction({
      memberId: MEMBER,
      weekday: "someday",
      category: "protein",
      componentId: COMPONENT,
    });
    expect(result).toEqual({ error: "That pick didn't make sense — try again." });
  });

  it("rejects an unknown category", async () => {
    const result = await pickComponentAction({
      memberId: MEMBER,
      weekday: "mon",
      category: "candy",
      componentId: COMPONENT,
    });
    expect(result).toEqual({ error: "That pick didn't make sense — try again." });
  });
});

describe("unpickComponentAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  });

  it("rejects an unknown category without touching the database", async () => {
    const result = await unpickComponentAction({
      memberId: MEMBER,
      weekday: "mon",
      category: "snacks",
    });
    expect(result).toEqual({ error: "That didn't make sense — try again." });
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it("rejects an unknown weekday", async () => {
    const result = await unpickComponentAction({
      memberId: MEMBER,
      weekday: "someday",
      category: "protein",
    });
    expect(result).toEqual({ error: "That didn't make sense — try again." });
    expect(mocks.delete).not.toHaveBeenCalled();
  });
});

describe("clearLunchAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
  });

  it("deletes the lunch and revalidates the board", async () => {
    const result = await clearLunchAction({ lunchId: MEMBER });
    expect(result).toEqual({ cleared: true });
    expect(mocks.deleteEq).toHaveBeenCalledWith("id", MEMBER);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/lunches");
  });

  it("rejects a malformed id without touching the database", async () => {
    const result = await clearLunchAction({ lunchId: "not-an-id" });
    expect(result).toEqual({ error: "That didn't make sense — try again." });
    expect(mocks.delete).not.toHaveBeenCalled();
  });
});

describe("toggleReadyAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mocks.in.mockResolvedValue({ error: null });
  });

  it("promotes only complete drafts", async () => {
    mocks.selectResult.data = [
      {
        id: "complete",
        status: "draft",
        lunch_items: [
          { category: "protein" },
          { category: "carb" },
          { category: "veggie" },
          { category: "fruit" },
        ],
      },
      {
        id: "incomplete",
        status: "draft",
        lunch_items: [{ category: "protein" }],
      },
    ];

    const result = await toggleReadyAction({ memberId: MEMBER });

    expect(result).toEqual({ readied: 1 });
    expect(mocks.update).toHaveBeenCalledWith({ status: "ready" });
    expect(mocks.in).toHaveBeenCalledWith("id", ["complete"]);
  });

  it("reverts all ready lunches when any exist", async () => {
    mocks.selectResult.data = [
      { id: "r1", status: "ready", lunch_items: [] },
      { id: "r2", status: "ready", lunch_items: [] },
      { id: "d1", status: "draft", lunch_items: [] },
    ];

    const result = await toggleReadyAction({ memberId: MEMBER });

    expect(result).toEqual({ reverted: 2 });
    expect(mocks.update).toHaveBeenCalledWith({ status: "draft" });
    expect(mocks.in).toHaveBeenCalledWith("id", ["r1", "r2"]);
  });

  it("explains when nothing is complete yet", async () => {
    mocks.selectResult.data = [
      { id: "d1", status: "draft", lunch_items: [{ category: "protein" }] },
    ];

    const result = await toggleReadyAction({ memberId: MEMBER });

    expect(result).toEqual({
      error: "Finish a lunch first — pick all four groups.",
    });
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
