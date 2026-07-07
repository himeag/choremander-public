import { describe, it, expect } from "vitest";
import { summarizeProteins, type Lunch } from "@/lib/supabase/queries";

// The shared-protein nudge's data core (slice 7). It aggregates proteins in
// play across a set of lunches; both the board strip and the builder badges
// derive from it. Callers pass unprocessed lunches only, but the helper also
// guards against a processed row leaking in.

function lunch(
  overrides: Partial<Lunch> & { proteinName?: string; proteinId?: string },
): Lunch {
  const { proteinName, proteinId, ...rest } = overrides;
  const items: Lunch["items"] =
    proteinName === undefined
      ? []
      : [
          {
            id: `item-${proteinId ?? proteinName}-${rest.id}`,
            category: "protein",
            component_id: proteinId ?? proteinName,
            component_name: proteinName,
          },
        ];
  return {
    id: "l0",
    member_id: "m0",
    weekday: "mon",
    status: "draft",
    items,
    ...rest,
  };
}

describe("summarizeProteins", () => {
  it("never counts a pending suggestion slot as a protein in play", () => {
    const pendingLunch = lunch({ id: "l-pending", member_id: "m1" });
    pendingLunch.items.push({
      id: "item-pending",
      category: "protein",
      component_id: null,
      component_name: "Dino nuggets",
      pending: true,
    });

    expect(summarizeProteins([pendingLunch])).toEqual([]);
  });

  it("counts each protein across lunches and tracks distinct members", () => {
    const proteins = summarizeProteins([
      lunch({ id: "l1", member_id: "kid", weekday: "mon", proteinName: "Chicken", proteinId: "c" }),
      lunch({ id: "l2", member_id: "kid", weekday: "tue", proteinName: "Chicken", proteinId: "c" }),
      lunch({ id: "l3", member_id: "adult", weekday: "fri", proteinName: "Turkey", proteinId: "t" }),
    ]);

    expect(proteins).toHaveLength(2);
    // Most-used first.
    expect(proteins[0]).toMatchObject({ componentId: "c", name: "Chicken", count: 2 });
    expect(proteins[0].memberIds).toEqual(["kid"]);
    expect(proteins[1]).toMatchObject({ componentId: "t", name: "Turkey", count: 1 });
    expect(proteins[1].memberIds).toEqual(["adult"]);
  });

  it("dedupes members but keeps one entry per member who picked it", () => {
    const proteins = summarizeProteins([
      lunch({ id: "l1", member_id: "kid", weekday: "mon", proteinName: "Chicken", proteinId: "c" }),
      lunch({ id: "l2", member_id: "adult", weekday: "tue", proteinName: "Chicken", proteinId: "c" }),
      lunch({ id: "l3", member_id: "kid", weekday: "wed", proteinName: "Chicken", proteinId: "c" }),
    ]);

    expect(proteins).toHaveLength(1);
    expect(proteins[0].count).toBe(3);
    expect(proteins[0].memberIds.sort()).toEqual(["adult", "kid"]);
  });

  it("ignores lunches with no protein pick and never counts processed rows", () => {
    const proteins = summarizeProteins([
      lunch({ id: "l1", weekday: "mon" }), // no items yet
      lunch({ id: "l2", weekday: "tue", proteinName: "Chicken", proteinId: "c" }),
      // A processed lunch must never sway the nudge, even if handed in.
      lunch({ id: "l3", weekday: "wed", status: "processed", proteinName: "Ham", proteinId: "h" }),
    ]);

    expect(proteins).toHaveLength(1);
    expect(proteins[0].name).toBe("Chicken");
  });

  it("breaks count ties by name", () => {
    const proteins = summarizeProteins([
      lunch({ id: "l1", weekday: "mon", proteinName: "Zucchini fritters", proteinId: "z" }),
      lunch({ id: "l2", weekday: "tue", proteinName: "Almond butter", proteinId: "a" }),
    ]);

    expect(proteins.map((p) => p.name)).toEqual(["Almond butter", "Zucchini fritters"]);
  });

  it("returns nothing for an empty week", () => {
    expect(summarizeProteins([])).toEqual([]);
  });
});
