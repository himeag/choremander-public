import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi } from "vitest";

// Hoisted mock fns so the module mocks below can reference them.
const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
  useSearchParams: () => ({ get: () => null }),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: {
      signInWithPassword: mocks.signInWithPassword,
      signUp: mocks.signUp,
    },
  }),
}));

import LoginPage from "@/app/login/page";

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.signInWithPassword.mockResolvedValue({ error: null });
    mocks.signUp.mockResolvedValue({ error: null });
  });

  it("renders the sign-in form by default", () => {
    render(<LoginPage />);
    expect(screen.getByTestId("login-email")).toBeInTheDocument();
    expect(screen.getByTestId("login-password")).toBeInTheDocument();
    expect(screen.getByTestId("login-submit")).toHaveTextContent("Sign in");
  });

  it("toggles to sign-up mode", () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByTestId("login-toggle"));
    expect(screen.getByTestId("login-submit")).toHaveTextContent("Sign up");
  });

  it("carries autofill attributes so credential managers offer saved passwords", () => {
    render(<LoginPage />);
    expect(screen.getByTestId("login-email")).toHaveAttribute(
      "autocomplete",
      "username",
    );
    expect(screen.getByTestId("login-password")).toHaveAttribute(
      "autocomplete",
      "current-password",
    );

    fireEvent.click(screen.getByTestId("login-toggle"));
    expect(screen.getByTestId("login-password")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
  });

  it("signs in with the entered credentials and navigates home", async () => {
    render(<LoginPage />);
    fireEvent.change(screen.getByTestId("login-email"), {
      target: { value: "test@choremander.local" },
    });
    fireEvent.change(screen.getByTestId("login-password"), {
      target: { value: "test-password-123" },
    });
    fireEvent.click(screen.getByTestId("login-submit"));

    await waitFor(() =>
      expect(mocks.signInWithPassword).toHaveBeenCalledWith({
        email: "test@choremander.local",
        password: "test-password-123",
      }),
    );
    expect(mocks.signUp).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/"));
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("calls signUp when in sign-up mode", async () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByTestId("login-toggle"));
    fireEvent.change(screen.getByTestId("login-email"), {
      target: { value: "new@choremander.local" },
    });
    fireEvent.change(screen.getByTestId("login-password"), {
      target: { value: "another-password" },
    });
    fireEvent.click(screen.getByTestId("login-submit"));

    await waitFor(() =>
      expect(mocks.signUp).toHaveBeenCalledWith({
        email: "new@choremander.local",
        password: "another-password",
      }),
    );
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
  });

  it("shows an error message and does not navigate on failure", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      error: { message: "Invalid login credentials" },
    });
    render(<LoginPage />);
    fireEvent.change(screen.getByTestId("login-email"), {
      target: { value: "test@choremander.local" },
    });
    fireEvent.change(screen.getByTestId("login-password"), {
      target: { value: "wrong-password" },
    });
    fireEvent.click(screen.getByTestId("login-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("login-error")).toHaveTextContent(
        "Invalid login credentials",
      ),
    );
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
