"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleReadyAction } from "@/lib/actions/lunches";

/**
 * "I'm ready!" — the week summary's home for the same action as the board's
 * lunches-ready-toggle: promote the member's complete drafts to ready, or
 * revert their ready lunches back to drafts. While ready it renders as the
 * green confirmation pill (still a button — tapping keeps planning).
 */
export function WeekReadyCta({
  memberId,
  hasReady,
  hasCompleteDraft,
}: {
  memberId: string;
  hasReady: boolean;
  hasCompleteDraft: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleClick() {
    setError(null);
    startTransition(async () => {
      const result = await toggleReadyAction({ memberId });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  const disabled = pending || (!hasReady && !hasCompleteDraft);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        data-testid="builder-week-ready"
        className={`rounded-[30px] px-8 py-3.5 text-lg font-bold transition-all active:scale-[.97] motion-reduce:transform-none ${
          hasReady
            ? "lunch-pop border-[3px] border-(--mp-complete) bg-(--mp-complete)/15 text-(--mp-complete-text)"
            : disabled
              ? "bg-(--mp-ready-disabled) text-background opacity-70"
              : "bg-(--mp-ready) text-background shadow-card hover:opacity-90"
        }`}
      >
        {pending
          ? "…"
          : hasReady
            ? "Sent to a grown-up ✓"
            : "I'm ready!"}
      </button>
      {hasReady && !pending && (
        <span className="text-xs text-foreground-muted">
          Tap again to keep planning
        </span>
      )}
      {error && (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      )}
    </div>
  );
}
