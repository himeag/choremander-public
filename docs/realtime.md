# Realtime

How this codebase does live-updating views (Supabase Realtime,
`postgres_changes`). Reference implementation: the grocery list
(`src/app/grocery/grocery-list.tsx` + `src/lib/grocery-list-state.ts`).

## Architecture

- **One channel per household** (`grocery:{householdId}`). Today only
  `grocery_items` events ride it; later live surfaces (e.g. the lunch board)
  should join the same channel rather than mint their own.
- Events are **RLS-scoped per subscriber**: Realtime evaluates the
  subscriber's SELECT policies, so clients only ever hear about rows they
  could read. No channel-level authorization needed on top.
- Tables must be **added to the `supabase_realtime` publication in a
  migration** (see `20260706020612_grocery_list.sql` for the idempotent
  `alter publication` guard). No publication entry → no events, no error.

## The rules (each one earned the hard way)

1. **`setAuth` the user's JWT onto the socket BEFORE the channel joins.**
   The subscriber's claims are registered at join time. If the channel joins
   with anon claims, it still reports `SUBSCRIBED` and the server ACKs every
   binding — but RLS filters every event and the client silently hears
   nothing. supabase-js's automatic auth wiring does not reliably get the
   token there in time in the browser. In the subscribing effect:

   ```ts
   const { data } = await supabase.auth.getSession();
   await supabase.realtime.setAuth(data.session?.access_token);
   // ...then .channel(...).on(...).subscribe(...)
   ```

2. **Expose subscription state honestly.** The subscribing component renders
   `data-live="true"` once the channel reports `SUBSCRIBED` (and resets it on
   cleanup). Tests — and any future "live" affordance — wait on it instead of
   racing the join; events fired before the subscription exists are lost, not
   queued.

3. **Reconcile in pure functions, not in the component.** The tricky cases —
   your own INSERT echo racing the server action's response (dedupe by id,
   drop the temp row), remote UPDATEs racing an in-flight local write (skip:
   the FIFO queue means your final write lands last anyway), an UPDATE for an
   id you never saw (treat as the missed INSERT) — live in
   `src/lib/grocery-list-state.ts` where unit tests can pin them down.

4. **Archive events are UPDATEs.** Rows leave the list by `archived_at`
   being stamped, not by deletion, so removal-from-view is handled in the
   UPDATE handler. Nothing subscribes to DELETE.

## Concurrency model

Same as the epic's decision: records are per-item/per-slot so genuine
collisions are rare; last-write-wins per record, "last" defined by the user's
action order (the client FIFO queue in
[optimistic-writes.md](optimistic-writes.md)), not network scheduling. No
merge machinery. Realtime is the freshness layer on top — optimistic state is
never *waiting* on an echo.

## Debugging

When a subscription "works" (SUBSCRIBED) but delivers nothing, watch the wire:
Playwright's `page.on("websocket")` frame logging shows whether the
`phx_join` payload carries an `access_token` — its absence is rule 1's
failure mode. A plain-Node supabase-js probe (signed-in watcher + writer)
isolates server-side issues (publication, RLS, walrus) from browser-client
auth timing.
