"use client";

import { useActionState, useEffect, useRef } from "react";
import { X } from "lucide-react";
import {
  addPreferenceAction,
  removePreferenceAction,
  type PreferenceState,
} from "@/lib/actions/member-preferences";
import type { MemberPreference } from "@/lib/supabase/queries";

const inputClassName =
  "w-full rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent-primary";

/**
 * The likes/dislikes lists plus (own member or adult) an add form and per-row
 * remove buttons. Softer than allergies — friendly copy, no warning styling.
 * Others see the lists read-only; RLS enforces the same boundary on writes.
 */
export function PreferenceEditor({
  memberId,
  memberName,
  preferences,
  canEdit,
}: {
  memberId: string;
  memberName: string;
  preferences: MemberPreference[];
  canEdit: boolean;
}) {
  const [addState, addAction, addPending] = useActionState<
    PreferenceState,
    FormData
  >(addPreferenceAction, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  // Clear the inputs after a successful add (the action returns undefined on
  // success; an error keeps what they typed).
  const errored = addState && "error" in addState;
  useEffect(() => {
    if (!addPending && !errored) {
      formRef.current?.reset();
    }
  }, [addPending, errored]);

  const groups = [
    { kind: "like", title: "Likes", emoji: "😋", empty: "No favorites yet." },
    {
      kind: "dislike",
      title: "Dislikes",
      emoji: "🙅",
      empty: "Nothing on the no-thanks list.",
    },
  ] as const;

  return (
    <div className="space-y-5">
      <div data-testid="profile-pref-list" className="grid gap-4 sm:grid-cols-2">
        {groups.map((group) => {
          const entries = preferences.filter((p) => p.kind === group.kind);
          return (
            <div key={group.kind}>
              <h3 className="mb-2 text-sm font-semibold text-foreground">
                {group.emoji} {group.title}
              </h3>
              {entries.length === 0 ? (
                <p className="text-sm text-foreground-muted">{group.empty}</p>
              ) : (
                <ul className="space-y-2">
                  {entries.map((preference) => (
                    <li
                      key={preference.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-card-border px-3 py-2"
                    >
                      <span className="min-w-0 text-sm text-foreground">
                        {preference.food}
                      </span>
                      {canEdit && (
                        <form action={removePreferenceAction}>
                          <input
                            type="hidden"
                            name="preferenceId"
                            value={preference.id}
                          />
                          <input type="hidden" name="memberId" value={memberId} />
                          <button
                            type="submit"
                            data-testid={`profile-pref-remove-${preference.id}`}
                            aria-label={`Remove ${preference.food}`}
                            className="rounded-lg border border-card-border p-1.5 text-foreground-muted transition-colors hover:bg-background hover:text-foreground"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {canEdit && (
        <form
          ref={formRef}
          action={addAction}
          data-testid="profile-pref-add"
          className="space-y-3 border-t border-card-border pt-4"
        >
          <input type="hidden" name="memberId" value={memberId} />
          <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
            <div className="space-y-1.5">
              <label
                htmlFor="pref-kind"
                className="block text-sm font-medium text-foreground"
              >
                Kind
              </label>
              <select
                id="pref-kind"
                name="kind"
                data-testid="profile-pref-kind"
                className={inputClassName}
              >
                <option value="like">Like</option>
                <option value="dislike">Dislike</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="pref-food"
                className="block text-sm font-medium text-foreground"
              >
                Food
              </label>
              <input
                id="pref-food"
                name="food"
                type="text"
                required
                maxLength={80}
                placeholder="e.g. strawberries, hummus"
                data-testid="profile-pref-food"
                className={inputClassName}
              />
            </div>
          </div>

          {addState && "error" in addState && (
            <p
              role="alert"
              data-testid="profile-pref-error"
              className="text-sm text-red-500"
            >
              {addState.error}
            </p>
          )}

          <button
            type="submit"
            disabled={addPending}
            data-testid="profile-pref-submit"
            className="rounded-lg bg-accent-primary px-4 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {addPending ? "Adding…" : `Add to ${memberName}'s list`}
          </button>
        </form>
      )}
    </div>
  );
}
