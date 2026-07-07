import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

// The form binds to server actions via useActionState; stub them so the
// component renders in jsdom.
vi.mock("@/lib/actions/household", () => ({
  createHouseholdAction: vi.fn(),
}));
vi.mock("@/lib/actions/join", () => ({
  joinHouseholdAction: vi.fn(),
}));

import { OnboardingForm } from "@/app/onboarding/onboarding-form";

describe("OnboardingForm", () => {
  it("defaults to create mode with household name, display name, and submit", () => {
    render(<OnboardingForm />);
    expect(
      screen.getByTestId("onboarding-household-name"),
    ).toBeInTheDocument();
    expect(screen.getByTestId("onboarding-display-name")).toBeInTheDocument();
    expect(screen.getByTestId("onboarding-submit")).toHaveTextContent(
      "Create household",
    );
  });

  it("requires both create fields", () => {
    render(<OnboardingForm />);
    expect(screen.getByTestId("onboarding-household-name")).toBeRequired();
    expect(screen.getByTestId("onboarding-display-name")).toBeRequired();
  });

  it("offers both paths and toggles to the join form", () => {
    render(<OnboardingForm />);
    fireEvent.click(screen.getByTestId("onboarding-mode-join"));
    expect(screen.getByTestId("onboarding-join-code")).toBeRequired();
    expect(
      screen.getByTestId("onboarding-join-display-name"),
    ).toBeRequired();
    expect(screen.getByTestId("onboarding-join-submit")).toHaveTextContent(
      "Join household",
    );

    fireEvent.click(screen.getByTestId("onboarding-mode-create"));
    expect(
      screen.getByTestId("onboarding-household-name"),
    ).toBeInTheDocument();
  });

  it("pre-selects join mode and pre-fills the code when arriving with a token", () => {
    const token = "ab".repeat(32);
    render(<OnboardingForm initialToken={token} />);
    expect(screen.getByTestId("onboarding-join-code")).toHaveValue(token);
  });
});
