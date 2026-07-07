# Members

- **Route:** member management renders inside the shell's **Family view** —
  `/family` behind a **sub-navigation** (`family-subnav`) with three
  sections: **Members** (`/family`, this doc, `adult-family`),
  **Allergies** (`/family/allergies`, the roll-up — see below), and
  **Lunch lists** (`/family/lists` — the [approved lists](lunch-lists.md)).
  `/settings/members` survives as a redirect to `/family` for adults ·
  `src/app/family/` (shared `layout.tsx` owns the guard, shell, header, and
  sub-nav; each section page fetches only its own data).
- **Auth:** Gated (household) + **adult role** — kids who navigate to any
  Family route are redirected to `/settings`.
- **Purpose:** Where adults build and manage the household: invite adults,
  create child accounts, manage existing members, and see / revoke pending
  invitations.

## Sub-navigation

1. `family-subnav` renders on every Family section: **Members**
   (`family-tab-members` → `/family`), **Allergies**
   (`family-tab-allergies` → `/family/allergies`), **Lunch lists**
   (`family-tab-lists` → `/family/lists`); the active tab carries
   `aria-current="page"`.
2. The **Allergies** section (`family-allergy-*`) is the household roll-up of
   the same records each [member profile](member-profile.md) shows — member
   picker, substance + note add form, remove per record; adult-only writes,
   same RLS.
3. A pure reshuffle of the consolidated Family view: every section keeps its
   components and testids — only its URL narrowed.

## Account model

Every member is a real `auth.users` row + a `household_members` row with a
role (`adult | kid`), so RLS can tell members apart (no PIN /
profile-switching). The full permission matrix lives in
[authentication.md](../authentication.md#roles--permissions).

## User flows

### Invite an adult
1. Entry: from [Settings](settings.md) via `settings-members-link` (adults
   only).
2. `members-invite-adult` creates a `pending` invitation (role `adult`,
   expires in 7 days) and surfaces a shareable **join link**
   (`members-invite-link`) for the adult to send however they like. No email
   is sent by the app.
3. The invite appears under **Pending invitations** with its expiry.

### Create a child account (direct)
1. `members-add-child`: child's name (`members-child-name`), email
   (`members-child-email` — parent-controlled / plus-addressed is fine),
   initial password (`members-child-password`). Submit via
   `members-add-submit`.
2. A server action creates the auth user + the `household_members` row with
   `role='kid'` in one server-side step (service-role key never leaves the
   server; membership RLS has no INSERT policy, so this is the only
   direct-create path). Errors surface inline (`members-add-error`); success
   confirms (`members-add-success`).
3. The child appears in the list and can sign in at Login immediately.

### Manage pending invitations
1. Each pending invite (`members-invite-row-{id}`) shows role, status, expiry,
   and a **revoke** action (`members-invite-revoke-{id}`) that sets it
   `revoked` — a later open of that link hits the Join dead-end.

### Open a member's profile
1. Each row leads with the member's **avatar** — their curated pair's mascot
   when a theme is set ([member profile](member-profile.md)), the default
   glyph when not; both render in the same fixed-size slot (no layout shift).
2. The row carries an explicit, button-styled **Profile** link
   (`member-profile-link-{id}`) beside Edit — a visible, labeled control, not
   a bare name-link. The avatar + name also link to the profile as a larger
   tap target.
3. Destination: `/members/{id}` — allergies, likes/dislikes, and the
   avatar + palette picker live there, not in the Edit expansion.

### Manage a member
1. On a member's row, **Edit** (`members-edit-{id}`) expands an inline
   editor: change the display name (`members-edit-name`) or **role**
   (`members-role-select`, adult ↔ kid), save via `members-edit-save`;
   errors inline (`members-edit-error`). A one-line pointer inside the
   expansion notes that allergies, likes, and the avatar live on the profile.
2. The role control is absent on your **own** row — and the DB function
   rejects a self role change regardless of the UI.
3. For **kid** rows only: reset the password
   (`members-reset-password-input` + `members-reset-password`, feedback via
   `members-reset-success` / `members-reset-error`). Adult credentials are
   personal (invite-and-join) and are never resettable by another member.

### Remove a member — deferred
- Deliberately unbuilt (cascades into future history; needs the
  destructive-data conversation). No UI.

### View the family
- All members (name, role badge) are listed (`members-list`,
  `members-row-{id}`). The member-list *read* is household-wide at the RLS
  layer (any member can query their own household's members); this management
  page itself is adult-only.

## Invariants (tested)
- Invite creation and revocation succeed for **adults** and are rejected for
  **kids** (server-action checks + RLS) and for members of other households.
- Child creation is adult-only (server-action check; kids can't reach the
  page and have no RLS write path). A created kid can authenticate and lands
  gated into the **same** household with `role='kid'`. An email that already
  has an account fails cleanly (one household per user holds).
- Invite tokens are unguessable (32 random bytes, hex) and single-use.
- Revoking a pending invite blocks its later redemption.
- Kids who navigate here are redirected to `/settings`.
- From this page an adult can reach any member's profile via a **visible,
  labeled control** (`member-profile-link-{id}`) — not only a styled name.
- Rows render the member's themed avatar when `theme` is set and the default
  glyph when not.
- Member edits and kid password resets succeed for adults of the owning
  household and are rejected for kids, other households, and anonymous
  callers (SECURITY DEFINER checks, tested at the API level).
- **No member can change their own role** — the control is absent for self
  and `admin_update_member` rejects it at the DB layer.
- Password reset is **kid-only**; resetting an adult is rejected at the DB
  layer. A reset kid password works for sign-in immediately.
- Every household member can read the full member list of their own household
  and nothing of any other household (RLS-level, tested at the API level).

## Craft (review-only, never asserted)
- A short, reassuring adult console. Inviting feels like "add your partner";
  creating a kid feels like "set up Maya." The invite link is easy to copy.

## Key elements
- `family-subnav` / `family-tab-{members|allergies|lists}` — the Family
  sub-navigation (active tab exposed via `aria-current`).
- `family-allergy-member` / `family-allergy-substance` /
  `family-allergy-note` / `family-allergy-submit` / `family-allergy-list` /
  `family-allergy-remove-{id}` — the Allergies section (`/family/allergies`).
- `members-list` / `members-row-{id}` — the member list.
- `member-profile-link-{id}` — the button-styled Profile link on each row.
- `members-invite-adult` — create an adult invitation.
- `members-invite-link` — the shareable join link for the newest invite.
- `members-add-child` / `members-child-name` / `members-child-email` /
  `members-child-password` / `members-add-submit` — child account creation,
  with `members-add-error` / `members-add-success` feedback.
- `members-edit-{id}` / `members-edit-name` / `members-role-select` /
  `members-edit-save` / `members-edit-error` — inline member editor.
- `members-reset-password-input` / `members-reset-password` /
  `members-reset-success` / `members-reset-error` — kid password reset.
- `members-invitations` / `members-invite-row-{id}` /
  `members-invite-revoke-{id}` — pending invitation management.
- `members-error` — inline error message.

## Related surfaces
- ← [Settings](settings.md) via `settings-members-link`.
- → [Member profile](member-profile.md) via the visible
  `member-profile-link-{id}` control on each row.
- Invites are redeemed on [Join](join.md) (or via the code field on
  [Onboarding](onboarding.md)); created kids sign in at [Login](login.md).
