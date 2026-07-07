"use client";

import { useActionState, useEffect, useRef } from "react";
import { X } from "lucide-react";
import {
  addAllergyAction,
  removeAllergyAction,
  type AllergyState,
} from "@/lib/actions/member-allergies";
import type { AllergyRow } from "./page";

const inputClassName =
  "w-full rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent-primary";

/**
 * The allergy list plus (adults only) an add form and per-row remove buttons.
 * Kids see the list read-only; RLS enforces the same boundary on every write.
 */
export function AllergyEditor({
  memberId,
  memberName,
  allergies,
  canEdit,
}: {
  memberId: string;
  memberName: string;
  allergies: AllergyRow[];
  canEdit: boolean;
}) {
  const [addState, addAction, addPending] = useActionState<
    AllergyState,
    FormData
  >(addAllergyAction, undefined);
  const formRef = useRef<HTMLFormElement>(null);

  // Clear the inputs after a successful add (the action returns undefined on
  // success; an error keeps what they typed).
  const errored = addState && "error" in addState;
  useEffect(() => {
    if (!addPending && !errored) {
      formRef.current?.reset();
    }
  }, [addPending, errored]);

  return (
    <div className="space-y-5">
      {allergies.length === 0 ? (
        <p data-testid="profile-allergy-list" className="text-sm text-foreground-muted">
          No allergies recorded for {memberName}.
        </p>
      ) : (
        <ul data-testid="profile-allergy-list" className="space-y-2">
          {allergies.map((allergy) => (
            <li
              key={allergy.id}
              className="flex items-start justify-between gap-3 rounded-lg border border-card-border p-3"
            >
              <div className="min-w-0">
                <span className="text-sm font-semibold text-foreground">
                  {allergy.substance}
                </span>
                {allergy.notes && (
                  <span className="block text-sm text-foreground-muted">
                    {allergy.notes}
                  </span>
                )}
              </div>
              {canEdit && (
                <form action={removeAllergyAction}>
                  <input type="hidden" name="allergyId" value={allergy.id} />
                  <input type="hidden" name="memberId" value={memberId} />
                  <button
                    type="submit"
                    data-testid={`profile-allergy-remove-${allergy.id}`}
                    aria-label={`Remove ${allergy.substance}`}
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

      {canEdit && (
        <form
          ref={formRef}
          action={addAction}
          data-testid="profile-allergy-add"
          className="space-y-3 border-t border-card-border pt-4"
        >
          <input type="hidden" name="memberId" value={memberId} />
          <div className="space-y-1.5">
            <label
              htmlFor="allergy-substance"
              className="block text-sm font-medium text-foreground"
            >
              Substance
            </label>
            <input
              id="allergy-substance"
              name="substance"
              type="text"
              required
              maxLength={80}
              placeholder="e.g. peanut, dairy"
              data-testid="profile-allergy-substance"
              className={inputClassName}
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="allergy-note"
              className="block text-sm font-medium text-foreground"
            >
              Note <span className="text-foreground-muted">(optional)</span>
            </label>
            <input
              id="allergy-note"
              name="notes"
              type="text"
              maxLength={280}
              placeholder="e.g. carries an EpiPen"
              data-testid="profile-allergy-note"
              className={inputClassName}
            />
          </div>

          {addState && "error" in addState && (
            <p
              role="alert"
              data-testid="profile-allergy-error"
              className="text-sm text-red-500"
            >
              {addState.error}
            </p>
          )}

          <button
            type="submit"
            disabled={addPending}
            className="rounded-lg bg-accent-primary px-4 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {addPending ? "Adding…" : "Add allergy"}
          </button>
        </form>
      )}
    </div>
  );
}
