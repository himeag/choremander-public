import { describe, it, expect, beforeEach, vi } from "vitest";

// Server-action unit tests: the adult gate and the two-step create path
// (signUp, then service-role membership insert) with mocked clients.

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  getMembershipForUser: vi.fn(),
  signUp: vi.fn(),
  insert: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: mocks.getUser } }),
}));

vi.mock("@/lib/supabase/queries", () => ({
  getMembershipForUser: mocks.getMembershipForUser,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { signUp: mocks.signUp },
    from: () => ({ insert: mocks.insert }),
  }),
}));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

import { createChildAction } from "@/lib/actions/members";

function formData(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(entries)) fd.set(key, value);
  return fd;
}

const validForm = {
  displayName: "Maya",
  email: "maya@example.com",
  password: "kid-password",
};

describe("createChildAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUser.mockResolvedValue({ data: { user: { id: "adult-user" } } });
    mocks.getMembershipForUser.mockResolvedValue({
      id: "member-1",
      household_id: "household-1",
      role: "adult",
    });
    mocks.signUp.mockResolvedValue({
      data: { user: { id: "new-kid-user" } },
      error: null,
    });
    mocks.insert.mockResolvedValue({ error: null });
  });

  it("creates the auth user and the kid membership in the adult's household", async () => {
    const result = await createChildAction(undefined, formData(validForm));

    expect(result).toEqual({ success: "Maya" });
    expect(mocks.signUp).toHaveBeenCalledWith({
      email: "maya@example.com",
      password: "kid-password",
    });
    expect(mocks.insert).toHaveBeenCalledWith({
      household_id: "household-1",
      user_id: "new-kid-user",
      display_name: "Maya",
      role: "kid",
    });
  });

  it("rejects kids without creating anything", async () => {
    mocks.getMembershipForUser.mockResolvedValue({
      id: "member-2",
      household_id: "household-1",
      role: "kid",
    });

    const result = await createChildAction(undefined, formData(validForm));

    expect(result).toEqual({ error: "Only adults can create child accounts." });
    expect(mocks.signUp).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects household-less users", async () => {
    mocks.getMembershipForUser.mockResolvedValue(null);

    const result = await createChildAction(undefined, formData(validForm));

    expect(result).toEqual({ error: "Only adults can create child accounts." });
    expect(mocks.signUp).not.toHaveBeenCalled();
  });

  it("surfaces an existing-account error without inserting a membership", async () => {
    mocks.signUp.mockResolvedValue({
      data: { user: null },
      error: { code: "user_already_exists", message: "User already registered" },
    });

    const result = await createChildAction(undefined, formData(validForm));

    expect(result).toEqual({
      error: "That email already has an account. Pick another.",
    });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("reports a failed membership insert", async () => {
    mocks.insert.mockResolvedValue({ error: { message: "duplicate key" } });

    const result = await createChildAction(undefined, formData(validForm));

    expect(result).toEqual({
      error: "Could not add the child to the household. Please try again.",
    });
  });

  it("validates the password length before doing anything", async () => {
    const result = await createChildAction(
      undefined,
      formData({ ...validForm, password: "shrt" }),
    );

    expect(result).toEqual({
      error: "The password needs at least 6 characters",
    });
    expect(mocks.signUp).not.toHaveBeenCalled();
  });
});
