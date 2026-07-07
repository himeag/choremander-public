# Onboarding

- **Route:** `/onboarding` · `src/app/onboarding/page.tsx` (+ `onboarding-form.tsx`)
- **Auth:** Signed-in only (tier 1). Additionally, if the user **already has a
  household** it redirects to `/` — onboarding is for users without one.
- **Purpose:** The first thing a household-less signed-in user does: **create
  a new household, or join an existing one via an invite.** One household per
  user.

## User flows

### Choose create or join
1. Entry: the two-tier gate on any household-scoped page redirects a
   signed-in user **without** a household here.
2. Two paths are offered (`onboarding-mode-create` / `onboarding-mode-join`).
   Arriving with `?token=` (e.g. from a Join link) pre-selects join and
   pre-fills the code.

### Create a household
1. User enters a household name and their display name.
2. Submit (`onboarding-submit`) runs `createHouseholdAction` → the atomic
   `create_household()` function creates the household + the user's
   membership as the first **adult**, then redirects to `/`.
3. On validation/DB error → inline message (`onboarding-error`); stays.

### Join with an invite
1. Enter (or arrive with) an invite code or full link
   (`onboarding-join-code`) plus a display name
   (`onboarding-join-display-name`), submit (`onboarding-join-submit`).
2. `joinHouseholdAction` → the atomic `redeem_invitation()` validates the
   invite and, if the user has no household, creates their membership with
   the **invited role**, marks the invite accepted, redirects to `/`.
3. Invalid / expired / consumed token, or user already in a household →
   inline error (`onboarding-join-error`); no membership created.

## Invariants (tested)
- A household-less user reaches both paths; a user with a household is
  redirected away entirely.
- Create → creator becomes the household's first **adult**.
- Join with a valid invite → membership created with the **invited role**,
  invite marked `accepted`; the same token cannot be redeemed twice.
- Join fails cleanly for expired / revoked / unknown tokens and for a user
  already in a household (no partial writes).

## Craft (review-only, never asserted)
- Two calm choices — "Start a new family" vs. "Join your family." Joining
  feels like arriving somewhere already set up.

## Key elements
- `onboarding-mode-create` / `onboarding-mode-join` — path toggle.
- `onboarding-form`, `onboarding-household-name`, `onboarding-display-name`,
  `onboarding-submit`, `onboarding-error` — create path.
- `onboarding-join-code`, `onboarding-join-display-name`,
  `onboarding-join-submit`, `onboarding-join-error` — join path.

## Related surfaces
- ← Any household-gated surface ([Home](home.md), [Settings](settings.md))
  redirects here when the signed-in user has no household.
- ← [Join](join.md) hands off a token via `?token=`.
- → [Home](home.md) on success (or immediately, if a household already exists).
