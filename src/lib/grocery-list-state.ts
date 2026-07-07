import type { GroceryItem } from "@/lib/supabase/queries";

// Pure state transitions for the live grocery list. The client component
// (src/app/grocery/grocery-list.tsx) is the only caller; keeping the
// reconciliation rules here makes the tricky cases — optimistic temp ids
// racing their own realtime echo, remote updates racing in-flight local
// writes — unit-testable without a browser.

/** A list row; `pending` marks an optimistic add not yet persisted. */
export type ListItem = GroceryItem & { pending?: boolean };

/** The realtime payload shape we care about (payload.new). */
export type RemoteRow = GroceryItem & { archived_at: string | null };

function toItem(row: RemoteRow): ListItem {
  return {
    id: row.id,
    name: row.name,
    source: row.source,
    checked: row.checked,
    added_by: row.added_by,
  };
}

/** Append an optimistic row (temp id) while its insert is in flight. */
export function applyOptimisticAdd(
  items: ListItem[],
  temp: GroceryItem,
): ListItem[] {
  return [...items, { ...temp, pending: true }];
}

/**
 * Swap a settled optimistic add for its persisted row. If the row's own
 * realtime echo already arrived (INSERT events can beat the action's
 * response), the real id is present — drop the temp instead of duplicating.
 */
export function reconcileAdd(
  items: ListItem[],
  tempId: string,
  real: GroceryItem,
): ListItem[] {
  if (items.some((i) => i.id === real.id)) {
    return items.filter((i) => i.id !== tempId);
  }
  return items.map((i) => (i.id === tempId ? { ...real } : i));
}

/** A rejected insert removes its optimistic row (never silently). */
export function removeItem(items: ListItem[], id: string): ListItem[] {
  return items.filter((i) => i.id !== id);
}

/** Local check/uncheck (also the guarded revert path). */
export function setChecked(
  items: ListItem[],
  id: string,
  checked: boolean,
): ListItem[] {
  return items.map((i) => (i.id === id ? { ...i, checked } : i));
}

/**
 * A server re-render's rows (router.refresh after grocery review confirms
 * beside the list — slice 14). Append-only and echo-safe: rows we already
 * know (including optimistic temps) are left alone, so this only covers
 * server rows the realtime channel hasn't delivered (or delivered late).
 * Removals/updates stay realtime's job, exactly as before.
 */
export function mergeServerItems(
  items: ListItem[],
  serverItems: ListItem[],
): ListItem[] {
  const known = new Set(items.map((i) => i.id));
  const missing = serverItems.filter((i) => !known.has(i.id));
  return missing.length === 0 ? items : [...items, ...missing];
}

/**
 * Another client's insert (or our own echo). Archived rows and ids we
 * already have are ignored — the latter covers our echo landing after
 * reconcileAdd.
 */
export function applyRemoteInsert(
  items: ListItem[],
  row: RemoteRow,
): ListItem[] {
  if (row.archived_at !== null || items.some((i) => i.id === row.id)) {
    return items;
  }
  return [...items, toItem(row)];
}

/**
 * Another client's update (or our own echo). Archiving removes the row.
 * Rows with a local write still in flight are left alone — our FIFO queue
 * means our final write lands last on the server, so applying an older echo
 * over newer optimistic state would only flicker. An unknown active id is
 * appended (covers a missed INSERT event).
 */
export function applyRemoteUpdate(
  items: ListItem[],
  row: RemoteRow,
  hasPendingWrite: (id: string) => boolean,
): ListItem[] {
  if (row.archived_at !== null) {
    return items.filter((i) => i.id !== row.id);
  }
  if (!items.some((i) => i.id === row.id)) {
    return applyRemoteInsert(items, row);
  }
  if (hasPendingWrite(row.id)) {
    return items;
  }
  return items.map((i) => (i.id === row.id ? toItem(row) : i));
}

/**
 * Optimistic clear-checked: split off every persisted checked row (pending
 * adds stay — they aren't on the server yet, so the archive can't touch
 * them). The removed rows are kept for the guarded restore on failure.
 */
export function archiveChecked(items: ListItem[]): {
  remaining: ListItem[];
  archived: ListItem[];
} {
  const archived = items.filter((i) => i.checked && !i.pending);
  const remaining = items.filter((i) => !i.checked || i.pending);
  return { remaining, archived };
}

/** Failed clear-checked: put back what isn't already back (echo-safe). */
export function restoreArchived(
  items: ListItem[],
  archived: ListItem[],
): ListItem[] {
  const missing = archived.filter((a) => !items.some((i) => i.id === a.id));
  return [...items, ...missing];
}
