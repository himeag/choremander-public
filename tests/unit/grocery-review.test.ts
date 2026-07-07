import { describe, expect, it } from "vitest";
import { buildProposals, proposalKey } from "@/lib/grocery-review";
import type { Lunch, LunchCategory } from "@/lib/supabase/queries";

let nextId = 0;

function lunch(componentNames: [LunchCategory, string][]): Lunch {
  const id = `lunch-${nextId++}`;
  return {
    id,
    member_id: "member-1",
    weekday: "mon",
    status: "ready",
    items: componentNames.map(([category, name], i) => ({
      id: `${id}-item-${i}`,
      category,
      component_id: `component-${category}-${proposalKey(name)}`,
      component_name: name,
    })),
  };
}

describe("buildProposals", () => {
  it("de-duplicates shared components and counts the lunches they feed", () => {
    const proposals = buildProposals(
      [
        lunch([
          ["protein", "Rotisserie chicken"],
          ["carb", "Crackers"],
        ]),
        lunch([
          ["protein", "Rotisserie chicken"],
          ["fruit", "Grapes"],
        ]),
        lunch([["protein", "Rotisserie chicken"]]),
      ],
      [],
    );

    expect(proposals.map((p) => [p.name, p.count])).toEqual([
      ["Rotisserie chicken", 3],
      ["Crackers", 1],
      ["Grapes", 1],
    ]);
  });

  it("skips pending suggestion slots — they have no component to buy", () => {
    const withPending = lunch([
      ["carb", "Crackers"],
      ["fruit", "Grapes"],
    ]);
    withPending.items.push({
      id: `${withPending.id}-pending`,
      category: "protein",
      component_id: null,
      component_name: "Dino nuggets",
      pending: true,
    });

    const proposals = buildProposals([withPending], []);

    expect(proposals.map((p) => p.name)).toEqual(["Crackers", "Grapes"]);
  });

  it("proposes nothing beyond the given lunches' components", () => {
    expect(buildProposals([], ["Milk"])).toEqual([]);
    const proposals = buildProposals([lunch([["fruit", "Apple slices"]])], []);
    expect(proposals).toHaveLength(1);
  });

  it("matches pantry staples case-insensitively and ignores padding", () => {
    const proposals = buildProposals(
      [
        lunch([
          ["veggie", "Baby carrots"],
          ["fruit", "Grapes"],
        ]),
      ],
      ["  baby CARROTS  "],
    );

    const carrots = proposals.find((p) => p.name === "Baby carrots");
    const grapes = proposals.find((p) => p.name === "Grapes");
    expect(carrots?.inPantry).toBe(true);
    expect(grapes?.inPantry).toBe(false);
  });

  it("merges name-case variants into one proposal, keeping first-seen casing", () => {
    const proposals = buildProposals(
      [lunch([["carb", "Pita bread"]]), lunch([["carb", "pita BREAD"]])],
      [],
    );

    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({ name: "Pita bread", count: 2 });
  });

  it("keeps the count per lunch even if a name repeats within one lunch", () => {
    const proposals = buildProposals(
      [
        lunch([
          ["carb", "Hummus"],
          ["protein", "Hummus"],
        ]),
      ],
      [],
    );

    expect(proposals).toHaveLength(1);
    expect(proposals[0].count).toBe(1);
  });

  it("orders most-shared first, then alphabetically", () => {
    const proposals = buildProposals(
      [
        lunch([
          ["carb", "Bagel"],
          ["fruit", "Apple slices"],
        ]),
        lunch([
          ["carb", "Bagel"],
          ["veggie", "Cucumber"],
        ]),
      ],
      [],
    );

    expect(proposals.map((p) => p.name)).toEqual([
      "Bagel",
      "Apple slices",
      "Cucumber",
    ]);
  });

  it("carries the category of the first occurrence for display", () => {
    const proposals = buildProposals(
      [lunch([["veggie", "Baby carrots"]])],
      [],
    );
    expect(proposals[0].category).toBe("veggie");
  });
});
