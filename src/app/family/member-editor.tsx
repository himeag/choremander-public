"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { MemberAvatar } from "@/components/member-avatar";
import {
  updateMemberAction,
  resetMemberPasswordAction,
  type UpdateMemberState,
  type ResetPasswordState,
} from "@/lib/actions/members";

type Member = {
  id: string;
  display_name: string;
  role: "adult" | "kid";
  theme: string | null;
};

const inputClassName =
  "w-full rounded-lg border border-card-border bg-card-background px-3 py-2 text-sm text-foreground outline-none focus:border-accent-primary";

/**
 * One member row with an expandable editor: rename, change role (never your
 * own), and reset a kid's password. The DB functions enforce every rule;
 * this UI just mirrors them.
 */
export function MemberEditor({
  member,
  isSelf,
}: {
  member: Member;
  isSelf: boolean;
}) {
  const [open, setOpen] = useState(false);

  const [updateState, updateAction, updatePending] = useActionState<
    UpdateMemberState,
    FormData
  >(updateMemberAction, undefined);
  const [resetState, resetAction, resetPending] = useActionState<
    ResetPasswordState,
    FormData
  >(resetMemberPasswordAction, undefined);

  return (
    <li
      data-testid={`members-row-${member.id}`}
      className="rounded-lg border border-card-border p-3"
    >
      <div className="flex items-center justify-between gap-4">
        <Link
          href={`/members/${member.id}`}
          className="flex min-w-0 items-center gap-2.5 text-sm text-foreground transition-colors hover:text-accent-primary"
        >
          <MemberAvatar theme={member.theme} />
          <span className="truncate">{member.display_name}</span>
        </Link>
        <span className="flex items-center gap-2">
          <span className="rounded-full border border-card-border px-2.5 py-0.5 text-xs font-medium capitalize text-foreground-muted">
            {member.role}
          </span>
          <Link
            href={`/members/${member.id}`}
            data-testid={`member-profile-link-${member.id}`}
            className="rounded-lg border border-card-border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-background"
          >
            Profile
          </Link>
          <button
            type="button"
            onClick={() => setOpen(!open)}
            data-testid={`members-edit-${member.id}`}
            className="rounded-lg border border-card-border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-background"
          >
            {open ? "Close" : "Edit"}
          </button>
        </span>
      </div>

      {open && (
        <div className="mt-4 space-y-5 border-t border-card-border pt-4">
          <p className="text-xs text-foreground-muted">
            Allergies, likes &amp; avatar live on the{" "}
            <Link
              href={`/members/${member.id}`}
              className="font-medium text-accent-primary hover:underline"
            >
              profile
            </Link>{" "}
            →
          </p>
          <form action={updateAction} className="space-y-3">
            <input type="hidden" name="memberId" value={member.id} />

            <div className="space-y-1.5">
              <label
                htmlFor={`name-${member.id}`}
                className="block text-sm font-medium text-foreground"
              >
                Name
              </label>
              <input
                id={`name-${member.id}`}
                name="displayName"
                type="text"
                required
                maxLength={80}
                defaultValue={member.display_name}
                data-testid="members-edit-name"
                className={inputClassName}
              />
            </div>

            {isSelf ? (
              // Nobody can change their own role — don't even offer it.
              <input type="hidden" name="role" value={member.role} />
            ) : (
              <div className="space-y-1.5">
                <label
                  htmlFor={`role-${member.id}`}
                  className="block text-sm font-medium text-foreground"
                >
                  Role
                </label>
                <select
                  id={`role-${member.id}`}
                  name="role"
                  defaultValue={member.role}
                  data-testid="members-role-select"
                  className={inputClassName}
                >
                  <option value="adult">Adult</option>
                  <option value="kid">Kid</option>
                </select>
              </div>
            )}

            {updateState && "error" in updateState && (
              <p
                role="alert"
                data-testid="members-edit-error"
                className="text-sm text-red-500"
              >
                {updateState.error}
              </p>
            )}

            <button
              type="submit"
              disabled={updatePending}
              data-testid="members-edit-save"
              className="rounded-lg bg-accent-primary px-4 py-2 text-sm font-semibold text-background transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {updatePending ? "Saving…" : "Save"}
            </button>
          </form>

          {member.role === "kid" && (
            <form action={resetAction} className="space-y-3">
              <input type="hidden" name="memberId" value={member.id} />
              <div className="space-y-1.5">
                <label
                  htmlFor={`password-${member.id}`}
                  className="block text-sm font-medium text-foreground"
                >
                  New password
                </label>
                <input
                  id={`password-${member.id}`}
                  name="password"
                  type="text"
                  required
                  minLength={6}
                  autoComplete="off"
                  data-testid="members-reset-password-input"
                  className={inputClassName}
                />
              </div>

              {resetState && "error" in resetState && (
                <p
                  role="alert"
                  data-testid="members-reset-error"
                  className="text-sm text-red-500"
                >
                  {resetState.error}
                </p>
              )}
              {resetState && "success" in resetState && (
                <p
                  data-testid="members-reset-success"
                  className="text-sm text-foreground-muted"
                >
                  Password updated — they can sign in with it now.
                </p>
              )}

              <button
                type="submit"
                disabled={resetPending}
                data-testid="members-reset-password"
                className="rounded-lg border border-card-border px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-background"
              >
                {resetPending ? "Updating…" : "Reset password"}
              </button>
            </form>
          )}
        </div>
      )}
    </li>
  );
}
