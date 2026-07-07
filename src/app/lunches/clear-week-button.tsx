"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Eraser } from "lucide-react";
import { clearWeekAction } from "@/lib/actions/lunches";

/**
 * The adult "Clear week" (week-lock slice): archives the locked (processed)
 * lunches so the kids can plan the next week. Drafts and ready plans are
 * never touched — the label says so, because that's the whole point.
 */
export function ClearWeekButton({ lockedCount }: { lockedCount: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  return (
    <button
      type="button"
      disabled={pending}
      data-testid="lunches-clear-week"
      onClick={() => {
        setFailed(false);
        startTransition(async () => {
          const result = await clearWeekAction();
          if ("error" in result) {
            setFailed(true);
            return;
          }
          router.refresh();
        });
      }}
      className="inline-flex items-center gap-2 rounded-[7px] border border-(--ad-hairline) px-3.5 py-2 text-sm font-semibold text-(--ad-ink) transition-colors hover:border-(--ad-green) hover:bg-(--ad-panel) disabled:opacity-50"
    >
      <Eraser aria-hidden className="h-4 w-4 text-(--ad-muted)" />
      {failed
        ? "Couldn't clear — retry?"
        : pending
          ? "Clearing…"
          : `Clear week (${lockedCount} on the list)`}
    </button>
  );
}
