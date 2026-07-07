"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toggleReadyAction } from "@/lib/actions/lunches";

/**
 * "I'm done planning!" / "Keep planning" — promotes the member's complete
 * drafts to ready, or reverts their ready lunches back to drafts.
 */
export function ReadyToggle({
  memberId,
  hasReady,
}: {
  memberId: string;
  hasReady: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [justReadied, setJustReadied] = useState(false);

  function handleClick() {
    setError(null);
    startTransition(async () => {
      const result = await toggleReadyAction({ memberId });
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setJustReadied("readied" in result);
      router.refresh();
    });
  }

  return (
    <div className="mt-1.5">
      <button
        type="button"
        onClick={handleClick}
        disabled={pending}
        data-testid={`lunches-ready-toggle-${memberId}`}
        className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-50 ${
          hasReady
            ? "border border-card-border text-foreground-muted hover:text-foreground"
            : "bg-success/20 text-success hover:bg-success/30"
        } ${justReadied && !hasReady ? "lunch-celebrate" : ""}`}
      >
        {pending ? "…" : hasReady ? "Keep planning" : "I'm done planning!"}
      </button>
      {error && (
        <p role="alert" className="mt-1 max-w-36 text-[11px] text-error">
          {error}
        </p>
      )}
    </div>
  );
}
