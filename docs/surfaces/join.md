# Join

- **Route:** `/join/[token]` · `src/app/join/[token]/page.tsx`
- **Auth:** Public entry (the invite link is shareable); resolves to
  sign-up / sign-in, then to household linking.
- **Purpose:** The invitee's landing spot — the bridge from "I got a link" to
  "I'm in the household."

## User flows

### Open an invite (signed out)
1. Entry: the invitee opens the shared `/join/[token]` link.
2. The surface validates the token server-side and shows which household +
   role the invite is for (`join-summary`); an invalid / expired / revoked /
   already-accepted token shows a dead-end (`join-invalid`) with no sign-up
   prompt.
3. The invitee signs up or signs in (reusing the Login flow), carrying the
   token through (`?redirect=/join/[token]`).
4. On auth, control returns here and the join completes.

### Complete the join (signed in, no household)
1. With a valid token and a household-less account, the invitee enters their
   display name and confirms (`join-accept`) — the server-side atomic
   `redeem_invitation` links the account with the **invited role** and
   redirects to `/`.
2. If the signed-in user **already has a household**, the join is refused with
   a clear explanation (`join-has-household`); no writes.

### Direct-create members never touch this surface
- Directly-created kids receive working credentials and simply sign in at
  Login.

## Invariants (tested)
- A valid pending token renders the summary; an invalid / expired / revoked /
  already-accepted token renders the dead-end, never a joinable state.
- Completing the join links exactly the invited role, marks the invite
  `accepted`, and is idempotent under double-submit (no duplicate
  memberships).
- A signed-in user with a household cannot complete a join (refused, no
  writes).
- The token survives the sign-up / sign-in round trip.

## Craft (review-only, never asserted)
- Warm and reassuring — "You've been invited to the Smith family." The
  dead-end state is honest and kind.

## Key elements
- `join-summary` — who invited you / to which household + role.
- `join-invalid` — dead-end for unusable tokens.
- `join-has-household` — refusal state for members of another household.
- `join-accept` — confirm button that completes the join.

## Related surfaces
- → [Login](login.md) for auth (carrying the token via `?redirect=`).
- → [Onboarding](onboarding.md) can complete the same join by pasted code.
- → [Home](home.md) on success.
