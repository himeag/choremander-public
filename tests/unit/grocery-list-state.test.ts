import { describe, expect, it } from "vitest";
import {
  applyOptimisticAdd,
  applyRemoteInsert,
  applyRemoteUpdate,
  archiveChecked,
  mergeServerItems,
  reconcileAdd,
  removeItem,
  restoreArchived,
  setChecked,
  type ListItem,
  type RemoteRow,
} from "@/lib/grocery-list-state";

function item(overrides: Partial<ListItem> & { id: string }): ListItem {
  return {
    name: "Milk",
    source: "adhoc",
    checked: false,
    added_by: "member-1",
    ...overrides,
  };
}

function remote(
  overrides: Partial<RemoteRow> & { id: string },
): RemoteRow {
  return { ...item(overrides), archived_at: null, ...overrides };
}

describe("optimistic add + reconcile", () => {
  it("appends a pending row, then swaps it for the persisted one", () => {
    const afterAdd = applyOptimisticAdd([], item({ id: "temp-1" }));
    expect(afterAdd).toHaveLength(1);
    expect(afterAdd[0].pending).toBe(true);

    const real = item({ id: "real-1" });
    const reconciled = reconcileAdd(afterAdd, "temp-1", real);
    expect(reconciled).toEqual([real]);
    expect(reconciled[0].pending).toBeUndefined();
  });

  it("drops the temp row when the realtime echo beat the action response", () => {
    let items = applyOptimisticAdd([], item({ id: "temp-1" }));
    items = applyRemoteInsert(items, remote({ id: "real-1" }));
    expect(items).toHaveLength(2);

    const reconciled = reconcileAdd(items, "temp-1", item({ id: "real-1" }));
    expect(reconciled.map((i) => i.id)).toEqual(["real-1"]);
  });

  it("a rejected insert removes the optimistic row", () => {
    const items = applyOptimisticAdd(
      [item({ id: "kept" })],
      item({ id: "temp-1" }),
    );
    expect(removeItem(items, "temp-1").map((i) => i.id)).toEqual(["kept"]);
  });
});

describe("server re-render merge (slice 14: review confirms beside the list)", () => {
  it("appends server rows the client hasn't seen", () => {
    const items = [item({ id: "a" })];
    const server = [item({ id: "a" }), item({ id: "b", source: "lunch" })];
    const merged = mergeServerItems(items, server);
    expect(merged.map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("never touches known rows — optimistic temps and local edits survive", () => {
    const temp = item({ id: "temp-1", pending: true });
    const edited = item({ id: "a", checked: true });
    const items = [edited, temp];
    const server = [item({ id: "a", checked: false })];
    const merged = mergeServerItems(items, server);
    expect(merged).toBe(items); // no change → same reference, no rerender churn
    expect(merged[0].checked).toBe(true);
    expect(merged[1].pending).toBe(true);
  });
});

describe("remote inserts", () => {
  it("ignores rows it already has (own echo after reconcile)", () => {
    const items = [item({ id: "real-1" })];
    expect(applyRemoteInsert(items, remote({ id: "real-1" }))).toBe(items);
  });

  it("ignores archived rows", () => {
    expect(
      applyRemoteInsert([], remote({ id: "x", archived_at: "2026-07-06" })),
    ).toEqual([]);
  });

  it("appends another client's new item", () => {
    const items = applyRemoteInsert([], remote({ id: "x", name: "Eggs" }));
    expect(items).toEqual([item({ id: "x", name: "Eggs" })]);
  });
});

describe("remote updates", () => {
  it("applies another client's toggle", () => {
    const items = [item({ id: "x" })];
    const updated = applyRemoteUpdate(
      items,
      remote({ id: "x", checked: true }),
      () => false,
    );
    expect(updated[0].checked).toBe(true);
  });

  it("leaves rows with an in-flight local write alone (stale echo)", () => {
    const items = [item({ id: "x", checked: true })];
    const updated = applyRemoteUpdate(
      items,
      remote({ id: "x", checked: false }),
      (id) => id === "x",
    );
    expect(updated[0].checked).toBe(true);
  });

  it("removes a row archived elsewhere", () => {
    const items = [item({ id: "x" }), item({ id: "y" })];
    const updated = applyRemoteUpdate(
      items,
      remote({ id: "x", archived_at: "2026-07-06" }),
      () => false,
    );
    expect(updated.map((i) => i.id)).toEqual(["y"]);
  });

  it("appends an unknown active row (missed INSERT event)", () => {
    const updated = applyRemoteUpdate(
      [],
      remote({ id: "x", checked: true }),
      () => false,
    );
    expect(updated.map((i) => i.id)).toEqual(["x"]);
  });
});

describe("clear checked", () => {
  it("splits persisted checked rows off and can restore them on failure", () => {
    const items = [
      item({ id: "a", checked: true }),
      item({ id: "b" }),
      item({ id: "c", checked: true, pending: true }), // optimistic — server can't archive it
    ];
    const { remaining, archived } = archiveChecked(items);
    expect(remaining.map((i) => i.id)).toEqual(["b", "c"]);
    expect(archived.map((i) => i.id)).toEqual(["a"]);

    const restored = restoreArchived(remaining, archived);
    expect(restored.map((i) => i.id)).toEqual(["b", "c", "a"]);
  });

  it("restore is echo-safe: rows that already came back aren't duplicated", () => {
    const archived = [item({ id: "a", checked: true })];
    const current = [item({ id: "a", checked: true }), item({ id: "b" })];
    expect(restoreArchived(current, archived)).toEqual(current);
  });
});

describe("setChecked", () => {
  it("flips only the addressed row", () => {
    const items = [item({ id: "a" }), item({ id: "b" })];
    const updated = setChecked(items, "a", true);
    expect(updated[0].checked).toBe(true);
    expect(updated[1].checked).toBe(false);
  });
});
