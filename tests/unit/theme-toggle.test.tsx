import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { ThemeProvider } from "@/lib/theme/theme-context";
import { ThemeToggle } from "@/components/theme-toggle";

function renderToggle() {
  return render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>
  );
}

describe("ThemeToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  it("defaults to dark mode and offers to switch to light", () => {
    renderToggle();
    expect(screen.getByTestId("theme-toggle")).toHaveTextContent("Light mode");
  });

  it("toggles to light mode and persists the choice", () => {
    renderToggle();
    fireEvent.click(screen.getByTestId("theme-toggle"));

    expect(screen.getByTestId("theme-toggle")).toHaveTextContent("Dark mode");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem("choremander-theme")).toBe("light");
  });
});
