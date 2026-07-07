# Optimistic writes with server actions

How this codebase does instant-feeling UI backed by Next server actions.
Reference implementation: the lunch builder
(`src/app/lunches/build/[memberId]/[weekday]/builder.tsx` +
`src/lib/actions/lunches.ts`). The grocery list follows the same shape and
composes it with a live subscription — reconciling optimistic state against
realtime echoes is covered in [realtime.md](realtime.md).

## The rules (each one earned the hard way)

1. **Dispatch the server call OUTSIDE `startTransition`.** React 19 runs
   async-transition callbacks *sequentially*: enqueueing the call inside a
   transition defers the actual network dispatch until every earlier
   transition finishes — and navigating away in that window silently loses
   the write. Kick off the promise first; the transition only awaits the
   settled result to apply error/revert state:

   ```ts
   const settled = enqueue(() => pickComponentAction(args)); // dispatches NOW
   startTransition(async () => {
     const result = await settled;                           // UI-state only
     if ("error" in result) { /* guarded revert, show error */ }
   });
   ```

2. **FIFO the writes client-side.** Server actions from one client are NOT
   guaranteed to commit in dispatch order; two rapid re-picks can race and
   the earlier write can land last, clobbering the user's final choice. Chain
   sends through a `useRef<Promise>` queue so write order always matches tap
   order. Retry once inside the queued task (transient hiccups shouldn't cost
   a kid their pick); real rejections fail twice identically.

3. **Guard reverts by ownership.** On error, revert a slot only if it still
   holds the value *this* action set — an older failure must never clobber a
   newer optimistic value.

4. **Expose an honest settle signal.** The component renders its in-flight
   send count as a data attribute (`data-pending` on the builder tray).
   Because it's incremented *outside* transitions it's synchronous — tests
   (and future "saving…" affordances) can rely on `data-pending="0"` meaning
   "everything the user did has been persisted or reported as failed".

5. **No `revalidatePath` in high-frequency actions.** Revalidating on every
   tap re-mounts the page mid-flow and resets optimistic state (losing
   subsequent taps). Dynamic pages refetch on navigation anyway; revalidate
   only in coarse, page-level actions (e.g. the board's ready toggle, which
   pairs with `router.refresh()`).

6. **A failed read is not "not found".** In the action, check the error on
   every read (`maybeSingle()` etc.) and return a retryable error — treating
   a transient read failure as absence sends the code down create/conflict
   paths against rows that exist.

7. **Normalize thrown sends.** A server-action call can *throw* (offline,
   HTTP 500) as well as return `{ error }`. Catch inside the queue and
   normalize to the same error shape, so callers have one failure path and
   an awaited rejection can't detonate inside a transition. Both `enqueue`
   implementations (builder, grocery list) do this; the e2e failure-path
   tests stage it by intercepting the action POSTs with a 500.

## Concurrency model (matches the epic's realtime decision)

Records are per-item/per-slot so genuine collisions are rare; last-write-wins
per record is acceptable — "last" defined by the user's action order (rule 2),
not network scheduling. No merge machinery.
