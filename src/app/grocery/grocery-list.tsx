"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  addGroceryItemAction,
  clearCheckedGroceryItemsAction,
  setGroceryItemCheckedAction,
} from "@/lib/actions/grocery";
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
import type { GrocerySource } from "@/lib/supabase/queries";

const SOURCE_LABELS: Record<GrocerySource, string> = {
  lunch: "lunches",
  meal: "meals",
  adhoc: "added",
};

/** Attribution info per member: name plus their avatar (slice 8), if any. */
export type MemberMeta = { name: string; avatar: string | null };

/**
 * The household's live shared list. Three write paths (add, check, clear),
 * each optimistic per docs/optimistic-writes.md: dispatch outside the
 * transition, FIFO-queued, ownership-guarded reverts, honest data-pending.
 * A realtime subscription on grocery_items keeps every open client fresh —
 * items added or checked elsewhere appear without a reload.
 */
export function GroceryList({
  householdId,
  listId,
  initialItems,
  members,
  selfMemberId,
  isAdult,
}: {
  householdId: string;
  listId: string;
  initialItems: ListItem[];
  members: Record<string, MemberMeta>;
  selfMemberId: string;
  isAdult: boolean;
}) {
  const [items, setItems] = useState<ListItem[]>(initialItems);
  // A server re-render (router.refresh — e.g. the adult review confirming
  // beside this list) hands us fresh rows without a remount. Adjust state
  // during render (the sanctioned derived-state pattern): append server rows
  // we don't know yet; realtime still owns updates and removals.
  const [seenInitialItems, setSeenInitialItems] = useState(initialItems);
  if (seenInitialItems !== initialItems) {
    setSeenInitialItems(initialItems);
    setItems((current) => mergeServerItems(current, initialItems));
  }
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // True once the realtime channel is SUBSCRIBED — exposed as data-live so
  // tests (and a future "live" affordance) don't have to guess.
  const [live, setLive] = useState(false);
  const [, startTransition] = useTransition();

  // FIFO queue + one in-queue retry, same shape as the lunch builder: writes
  // must reach the database in tap order or an earlier toggle can land after
  // (and clobber) a later one. data-pending mirrors the in-flight count.
  const sendQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [pendingSends, setPendingSends] = useState(0);
  function enqueue<T extends object>(send: () => Promise<T>): Promise<T> {
    setPendingSends((n) => n + 1);
    // A thrown fetch (offline, 500) normalizes to the actions' error shape,
    // so the callers' one failure path covers both — nothing rejects.
    const attempt = () =>
      send().catch(
        () => ({ error: "Couldn't reach the server. Try again?" }) as T,
      );
    const settle = () =>
      attempt()
        .then((result) => ("error" in result ? attempt() : result))
        .finally(() => setPendingSends((n) => n - 1));
    const next = sendQueue.current.then(settle, settle);
    sendQueue.current = next;
    return next;
  }

  // Items with a local write still in flight ignore their own (stale)
  // realtime echoes — see applyRemoteUpdate.
  const pendingWrites = useRef(new Map<string, number>());
  function trackWrite(id: string) {
    pendingWrites.current.set(id, (pendingWrites.current.get(id) ?? 0) + 1);
  }
  function untrackWrite(id: string) {
    const n = (pendingWrites.current.get(id) ?? 1) - 1;
    if (n <= 0) pendingWrites.current.delete(id);
    else pendingWrites.current.set(id, n);
  }

  // Rows present at mount don't animate in; later arrivals slide in gently.
  const [initialIds] = useState(() => new Set(initialItems.map((i) => i.id)));
  const tempCounter = useRef(0);

  useEffect(() => {
    const supabase = createClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    (async () => {
      // postgres_changes are RLS-filtered per subscriber, so the socket must
      // carry the user's JWT *before* the channel joins — otherwise the
      // subscription is registered with anon claims and every event is
      // silently withheld (the channel still reports SUBSCRIBED).
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      await supabase.realtime.setAuth(data.session?.access_token);
      if (cancelled) return;

      channel = supabase
        .channel(`grocery:${householdId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "grocery_items",
            filter: `list_id=eq.${listId}`,
          },
          (payload) =>
            setItems((current) =>
              applyRemoteInsert(current, payload.new as RemoteRow),
            ),
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "grocery_items",
            filter: `list_id=eq.${listId}`,
          },
          (payload) =>
            setItems((current) =>
              applyRemoteUpdate(current, payload.new as RemoteRow, (id) =>
                pendingWrites.current.has(id),
              ),
            ),
        )
        .subscribe((status) => setLive(status === "SUBSCRIBED"));
    })();

    return () => {
      cancelled = true;
      setLive(false);
      if (channel) supabase.removeChannel(channel);
    };
  }, [householdId, listId]);

  function addItem(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;

    const tempId = `temp-${++tempCounter.current}`;
    setItems((current) =>
      applyOptimisticAdd(current, {
        id: tempId,
        name: trimmed,
        source: "adhoc",
        checked: false,
        added_by: selfMemberId,
      }),
    );
    setName("");
    setError(null);
    setAnnouncement(`${trimmed} is on the list.`);

    // Dispatch OUTSIDE the transition (optimistic-writes rule 1); the
    // transition only applies the settled result.
    const settled = enqueue(() => addGroceryItemAction({ name: trimmed }));
    startTransition(async () => {
      const result = await settled;
      if ("error" in result) {
        setItems((current) => removeItem(current, tempId));
        setError(result.error);
        setAnnouncement("");
        return;
      }
      setItems((current) => reconcileAdd(current, tempId, result.item));
    });
  }

  function toggle(item: ListItem) {
    if (item.pending) return; // not persisted yet — nothing to toggle
    const next = !item.checked;
    setItems((current) => setChecked(current, item.id, next));
    setError(null);
    setAnnouncement(next ? `Got ${item.name}.` : `${item.name} is back on the list.`);

    trackWrite(item.id);
    const settled = enqueue(() =>
      setGroceryItemCheckedAction({ itemId: item.id, checked: next }),
    );
    startTransition(async () => {
      const result = await settled;
      untrackWrite(item.id);
      if ("error" in result) {
        // Revert only if this toggle still owns the state — an older
        // failure must never clobber a newer flip.
        setItems((current) => {
          const row = current.find((i) => i.id === item.id);
          return row && row.checked === next
            ? setChecked(current, item.id, !next)
            : current;
        });
        setError(result.error);
        setAnnouncement("");
      }
    });
  }

  function clearChecked() {
    const { remaining, archived } = archiveChecked(items);
    if (archived.length === 0) return;
    setItems(remaining);
    setError(null);
    setAnnouncement("Checked items cleared.");

    const settled = enqueue(() =>
      clearCheckedGroceryItemsAction({ listId }),
    );
    startTransition(async () => {
      const result = await settled;
      if ("error" in result) {
        setItems((current) => restoreArchived(current, archived));
        setError(result.error);
        setAnnouncement("");
      }
    });
  }

  const toGet = items.filter((i) => !i.checked);
  const gotIt = items.filter((i) => i.checked);

  return (
    <div data-testid="grocery-list" data-pending={pendingSends} data-live={live}>
      <form onSubmit={addItem} className="mb-6 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          placeholder="Add something — anyone can"
          aria-label="Add a grocery item"
          data-testid="grocery-add-input"
          className="min-w-0 flex-1 rounded-lg border border-card-border bg-card-background px-3.5 py-2.5 text-sm text-foreground placeholder:text-foreground-muted focus:border-accent-primary focus:outline-none"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          data-testid="grocery-add-submit"
          className="shrink-0 rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Add
        </button>
      </form>

      {error && (
        <p role="alert" data-testid="grocery-error" className="mb-4 text-sm text-error">
          {error}
        </p>
      )}

      {items.length === 0 && (
        <p className="rounded-xl border border-dashed border-card-border p-6 text-center text-sm text-foreground-muted">
          Nothing on the list — add the first thing.
        </p>
      )}

      <ul className="space-y-1.5">
        {toGet.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            members={members}
            animate={!initialIds.has(item.id)}
            onToggle={() => toggle(item)}
          />
        ))}
      </ul>

      {gotIt.length > 0 && (
        <section className="mt-8">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-foreground-muted">
              Got it ✓
            </h2>
            {isAdult && (
              <button
                type="button"
                onClick={clearChecked}
                data-testid="grocery-clear-checked"
                className="rounded-lg border border-card-border px-3 py-1.5 text-xs font-semibold text-foreground-muted transition-colors hover:bg-card-background hover:text-foreground"
              >
                Clear checked
              </button>
            )}
          </div>
          <ul className="space-y-1.5">
            {gotIt.map((item) => (
              <ItemRow
                key={item.id}
                item={item}
                members={members}
                animate={false}
                onToggle={() => toggle(item)}
              />
            ))}
          </ul>
        </section>
      )}

      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

function ItemRow({
  item,
  members,
  animate,
  onToggle,
}: {
  item: ListItem;
  members: Record<string, MemberMeta>;
  animate: boolean;
  onToggle: () => void;
}) {
  const adder = item.added_by ? members[item.added_by] : null;

  return (
    <li
      data-testid={`grocery-item-${item.id}`}
      className={`flex items-center gap-3 rounded-xl border border-card-border bg-card-background px-3.5 py-2.5 shadow-card ${
        animate ? "grocery-slide-in" : ""
      }`}
    >
      <input
        type="checkbox"
        checked={item.checked}
        onChange={onToggle}
        disabled={item.pending}
        aria-label={`${item.name}${item.checked ? " — got it" : ""}`}
        data-testid={`grocery-item-check-${item.id}`}
        className="h-5 w-5 shrink-0 accent-(--accent-primary)"
      />
      <span
        className={`min-w-0 flex-1 truncate text-sm font-medium ${
          item.checked ? "text-foreground-muted line-through" : "text-foreground"
        }`}
      >
        {item.name}
      </span>
      <span className="shrink-0 text-[11px] text-foreground-muted">
        {SOURCE_LABELS[item.source]}
        {adder && (
          <>
            {" by "}
            {/* The adder's buddy tags along with their name (slice 8). */}
            {adder.avatar && (
              <span aria-hidden data-testid="grocery-adder-avatar">
                {adder.avatar}{" "}
              </span>
            )}
            {adder.name}
          </>
        )}
      </span>
    </li>
  );
}
