"use client";

import { useState, useTransition } from "react";
import { setMemberThemeAction } from "@/lib/actions/member-themes";
import {
  MEMBER_THEMES,
  type MemberThemeId,
} from "@/lib/member-themes";

/**
 * The curated avatar+palette swatches — choosing a bedroom color, not filling
 * a form. Tapping a pair picks it (optimistically); tapping the one already
 * worn takes it back off (default look). Each swatch scopes its own
 * data-member-theme so its colors come straight from the CSS palettes, in
 * whichever app theme is active.
 */
export function ThemePicker({
  memberId,
  memberName,
  theme,
}: {
  memberId: string;
  memberName: string;
  theme: MemberThemeId | null;
}) {
  const [current, setCurrent] = useState<MemberThemeId | null>(theme);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function choose(id: MemberThemeId) {
    const next = current === id ? null : id;
    const previous = current;
    setCurrent(next);
    setError(null);
    startTransition(async () => {
      const result = await setMemberThemeAction({ memberId, theme: next });
      if ("error" in result) {
        // Revert only if this choice still owns the state — a rapid second
        // tap's optimistic value must not be clobbered by an older failure.
        setCurrent((value) => (value === next ? previous : value));
        setError(result.error);
      }
    });
  }

  return (
    <div data-testid="profile-theme-picker">
      <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
        {MEMBER_THEMES.map((option) => {
          const selected = current === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => choose(option.id)}
              aria-pressed={selected}
              aria-label={`${option.label}${selected ? " — wearing it! Tap to go back to plain" : ""}`}
              data-testid={`profile-theme-${option.id}`}
              data-member-theme={option.id}
              className={`flex flex-col items-center gap-1.5 rounded-xl border-2 p-3 transition-transform hover:scale-[1.03] active:scale-95 motion-reduce:transform-none ${
                selected
                  ? "border-(--member-accent) bg-(--member-accent)/15"
                  : "border-card-border"
              }`}
            >
              <span
                aria-hidden
                className={`text-3xl ${selected ? "theme-wave" : ""}`}
              >
                {option.avatar}
              </span>
              <span
                className="h-1.5 w-8 rounded-full bg-(--member-accent)"
                aria-hidden
              />
              <span className="text-[11px] font-bold leading-tight text-foreground">
                {option.label}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <p
          role="alert"
          data-testid="profile-theme-error"
          className="mt-3 text-sm text-error"
        >
          {error}
        </p>
      )}

      <p className="mt-3 text-sm text-foreground-muted">
        {memberName}&apos;s pick shows up on their lunch builder, the board,
        and the grocery list. Tap the one you&apos;re wearing to go back to
        plain Choremander.
      </p>
    </div>
  );
}
