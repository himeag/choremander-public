"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { clearLunchAction } from "@/lib/actions/lunches";

/**
 * Clears a whole day's DRAFT lunch from the board (items cascade). Sits on
 * top of the cell's builder link, so it must stop the click from
 * navigating.
 */
export function ClearLunchButton({ lunchId }: { lunchId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  return (
    <button
      type="button"
      disabled={pending}
      aria-label="Clear this day"
      title={failed ? "Couldn't clear — tap to retry" : "Clear this day"}
      data-testid={`lunches-clear-${lunchId}`}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setFailed(false);
        startTransition(async () => {
          const result = await clearLunchAction({ lunchId });
          if ("error" in result) {
            setFailed(true);
            return;
          }
          router.refresh();
        });
      }}
      className="absolute -right-1.5 -top-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full border border-card-border bg-card-background text-foreground-muted shadow-card transition-colors hover:text-error disabled:opacity-50"
    >
      <X className="h-3 w-3" />
    </button>
  );
}
