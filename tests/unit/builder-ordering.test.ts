import { describe, it, expect } from "vitest";
import { orderBuilderOptions } from "@/lib/builder-ordering";
import type { LunchComponent } from "@/lib/supabase/queries";

// The builder's tier precedence (slice 9 composing with slice 7's nudge):
// shared-by-another first, then liked, then neutral, dislikes last — ordering
// and badges only, nothing ever disabled. Each spec'd tier boundary gets an
// assertion here; the browser test only spot-checks the wiring.

function component(
  id: string,
  name: string,
  category: LunchComponent["category"] = "protein",
): LunchComponent {
  return { id, household_id: "h1", category, name, allergens: [], active: true };
}

const names = (ordered: ReturnType<typeof orderBuilderOptions>) =>
  ordered.map((o) => o.component.name);

describe("orderBuilderOptions", () => {
  it("floats liked components ahead of neutral ones, with the liked badge", () => {
    const ordered = orderBuilderOptions(
      [component("a", "Apple", "fruit"), component("b", "Banana", "fruit"), component("c", "Cherries", "fruit")],
      { likes: ["Cherries"] },
    );

    expect(names(ordered)).toEqual(["Cherries", "Apple", "Banana"]);
    expect(ordered[0]).toMatchObject({ liked: true, disliked: false });
    expect(ordered[1].liked).toBe(false);
  });

  it("sinks disliked components below every neutral one", () => {
    const ordered = orderBuilderOptions(
      [component("a", "Apple", "fruit"), component("b", "Banana", "fruit"), component("c", "Cherries", "fruit")],
      { dislikes: ["apple"] },
    );

    expect(names(ordered)).toEqual(["Banana", "Cherries", "Apple"]);
    expect(ordered[2]).toMatchObject({ disliked: true, liked: false, sharedBy: null });
  });

  it("orders a shared-by-another protein ahead of a merely-liked one", () => {
    const ordered = orderBuilderOptions(
      [component("ham", "Ham"), component("tofu", "Tofu"), component("eggs", "Eggs")],
      { sharedProteins: { eggs: "Maya" }, likes: ["Tofu"] },
    );

    expect(names(ordered)).toEqual(["Eggs", "Tofu", "Ham"]);
    expect(ordered[0].sharedBy).toBe("Maya");
    expect(ordered[1].liked).toBe(true);
  });

  it("keeps a liked-and-shared protein in the shared tier wearing both badges", () => {
    const ordered = orderBuilderOptions(
      [component("ham", "Ham"), component("eggs", "Eggs"), component("tofu", "Tofu")],
      { sharedProteins: { eggs: "Maya" }, likes: ["Eggs", "Tofu"] },
    );

    expect(names(ordered)).toEqual(["Eggs", "Tofu", "Ham"]);
    expect(ordered[0]).toMatchObject({ sharedBy: "Maya", liked: true });
  });

  it("a dislike sinks a shared protein and drops its shared badge", () => {
    const ordered = orderBuilderOptions(
      [component("eggs", "Eggs"), component("ham", "Ham"), component("tofu", "Tofu")],
      { sharedProteins: { eggs: "Maya" }, dislikes: ["EGGS"] },
    );

    expect(names(ordered)).toEqual(["Ham", "Tofu", "Eggs"]);
    expect(ordered[2]).toMatchObject({ disliked: true, sharedBy: null, liked: false });
  });

  it("matches names case-insensitively with trimming, pantry-style", () => {
    const ordered = orderBuilderOptions(
      [component("a", "Hummus", "protein"), component("b", "Ham", "protein")],
      { likes: ["  hUmMuS  "] },
    );

    expect(names(ordered)).toEqual(["Hummus", "Ham"]);
    expect(ordered[0].liked).toBe(true);
  });

  it("leaves the order untouched when preferences match no option", () => {
    const options = [
      component("a", "Apple", "fruit"),
      component("b", "Banana", "fruit"),
    ];
    const ordered = orderBuilderOptions(options, {
      likes: ["Dragon fruit"],
      dislikes: ["Durian"],
    });

    expect(names(ordered)).toEqual(["Apple", "Banana"]);
    expect(ordered.every((o) => !o.liked && !o.disliked && !o.sharedBy)).toBe(true);
  });

  it("preserves the incoming order within a tier (stable, deterministic)", () => {
    const ordered = orderBuilderOptions(
      [
        component("a", "Apple", "fruit"),
        component("b", "Banana", "fruit"),
        component("c", "Cherries", "fruit"),
        component("d", "Dates", "fruit"),
      ],
      { likes: ["Banana", "Dates"] },
    );

    // Liked keep their relative order, so do the neutrals.
    expect(names(ordered)).toEqual(["Banana", "Dates", "Apple", "Cherries"]);
  });

  it("a food both liked and disliked sinks plain — the dislike wins whole", () => {
    const ordered = orderBuilderOptions(
      [component("a", "Apple", "fruit"), component("b", "Banana", "fruit")],
      { likes: ["Apple"], dislikes: ["Apple"] },
    );

    expect(names(ordered)).toEqual(["Banana", "Apple"]);
    expect(ordered[1]).toMatchObject({ liked: false, disliked: true });
  });
});
