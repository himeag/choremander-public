import { describe, expect, it } from "vitest";
import {
  summarizeMemberWeek,
  type Lunch,
  type LunchItem,
} from "@/lib/supabase/queries";

// The week summary's day derivation, including the week-lock slice: a
// processed (locked) day keeps its completeness status and surfaces the
// lock via lunchStatus — the UI reads that for the 🛒 treatment.

const MEMBER = "member-1";

function item(category: LunchItem["category"], name = "Food"): LunchItem {
  return { id: `${category}-1`, category, component_id: "c1", component_name: name };
}

function lunch(overrides: Partial<Lunch> & { weekday: Lunch["weekday"] }): Lunch {
  return {
    id: `lunch-${overrides.weekday}`,
    member_id: MEMBER,
    status: "draft",
    items: [],
    ...overrides,
  };
}

describe("summarizeMemberWeek", () => {
  it("derives empty / progress / complete from the picks", () => {
    const week = summarizeMemberWeek(
      [
        lunch({ weekday: "mon", items: [item("protein")] }),
        lunch({
          weekday: "tue",
          items: [item("protein"), item("carb"), item("veggie"), item("fruit")],
        }),
      ],
      MEMBER,
    );
    expect(week.mon.status).toBe("progress");
    expect(week.tue.status).toBe("complete");
    expect(week.wed.status).toBe("empty");
    expect(week.wed.lunchStatus).toBeNull();
  });

  it("a locked (processed) day keeps its completeness and exposes the lock", () => {
    const week = summarizeMemberWeek(
      [
        lunch({
          weekday: "mon",
          status: "processed",
          items: [item("protein"), item("carb"), item("veggie"), item("fruit")],
        }),
        lunch({ weekday: "tue", status: "ready", items: [item("protein")] }),
      ],
      MEMBER,
    );
    expect(week.mon.status).toBe("complete");
    expect(week.mon.lunchStatus).toBe("processed");
    expect(week.mon.items).toHaveLength(4);
    expect(week.tue.lunchStatus).toBe("ready");
  });

  it("ignores other members' lunches", () => {
    const week = summarizeMemberWeek(
      [
        {
          ...lunch({ weekday: "mon", items: [item("protein")] }),
          member_id: "someone-else",
        },
      ],
      MEMBER,
    );
    expect(week.mon.status).toBe("empty");
  });
});
