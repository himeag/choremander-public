"use client";

import { useActionState } from "react";
import {
  addAllergyAction,
  removeAllergyAction,
  type AllergyState,
} from "@/lib/actions/member-allergies";

export type FamilyAllergyRow = {
  id: string;
  member_id: string;
  substance: string;
  notes: string | null;
};

/**
 * The Family view's household allergy roll-up (slice 14): the same
 * member_allergies records as each profile, in one place. Adult-only writes
 * (RLS-enforced; this view is adult chrome anyway); records-only still holds
 * — display, never a builder warning.
 */
export function FamilyAllergies({
  allergies,
  members,
}: {
  allergies: FamilyAllergyRow[];
  members: { id: string; display_name: string }[];
}) {
  const [state, formAction, pending] = useActionState<AllergyState, FormData>(
    addAllergyAction,
    undefined,
  );
  const nameById = new Map(members.map((m) => [m.id, m.display_name]));

  return (
    <div>
      {allergies.length === 0 ? (
        <p
          data-testid="family-allergy-list"
          className="text-sm text-(--ad-muted)"
        >
          No allergies recorded.
        </p>
      ) : (
        <ul data-testid="family-allergy-list" className="space-y-1.5">
          {allergies.map((allergy) => (
            <li
              key={allergy.id}
              className="flex items-center gap-2 rounded-[9px] border border-(--ad-hairline) bg-(--ad-card) px-3 py-2 text-sm"
            >
              <span aria-hidden>⚠</span>
              <span className="min-w-0 flex-1 text-(--ad-ink)">
                <strong>{nameById.get(allergy.member_id) ?? "Someone"}</strong>{" "}
                — {allergy.substance}
                {allergy.notes && (
                  <span className="text-(--ad-muted)"> · {allergy.notes}</span>
                )}
              </span>
              <form action={removeAllergyAction}>
                <input type="hidden" name="allergyId" value={allergy.id} />
                <input type="hidden" name="memberId" value={allergy.member_id} />
                <button
                  type="submit"
                  data-testid={`family-allergy-remove-${allergy.id}`}
                  aria-label={`Remove ${allergy.substance}`}
                  className="px-1 text-(--ad-muted) transition-colors hover:text-(--ad-ink)"
                >
                  ✕
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      <form action={formAction} data-testid="family-allergy-add" className="mt-3 space-y-2">
        <div className="flex flex-wrap gap-2">
          <select
            name="memberId"
            required
            data-testid="family-allergy-member"
            className="rounded-lg border border-(--ad-input) bg-(--ad-card) px-2 py-1.5 text-sm text-(--ad-ink) outline-none"
          >
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.display_name}
              </option>
            ))}
          </select>
          <input
            name="substance"
            required
            maxLength={80}
            placeholder="Substance (e.g. peanut)"
            data-testid="family-allergy-substance"
            className="min-w-0 flex-1 rounded-lg border border-(--ad-input) bg-(--ad-card) px-3 py-1.5 text-sm text-(--ad-ink) outline-none placeholder:text-(--ad-muted)"
          />
        </div>
        <div className="flex gap-2">
          <input
            name="notes"
            maxLength={200}
            placeholder="Note (optional)"
            data-testid="family-allergy-note"
            className="min-w-0 flex-1 rounded-lg border border-(--ad-input) bg-(--ad-card) px-3 py-1.5 text-sm text-(--ad-ink) outline-none placeholder:text-(--ad-muted)"
          />
          <button
            type="submit"
            disabled={pending}
            data-testid="family-allergy-submit"
            className="shrink-0 rounded-lg bg-(--ad-green) px-4 py-1.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {pending ? "Adding…" : "Add"}
          </button>
        </div>
        {state && "error" in state && (
          <p
            role="alert"
            data-testid="family-allergy-error"
            className="text-xs text-error"
          >
            {state.error}
          </p>
        )}
      </form>
    </div>
  );
}
