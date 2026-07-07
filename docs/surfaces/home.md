# Home

- **Route:** `/` · `src/app/page.tsx`
- **Auth:** Gated (two-tier via `requireHousehold()`): redirects to `/login` if
  signed out, or to `/onboarding` if signed in without a household.
- **Purpose:** Authenticated landing / app entry point. Renders **by role**:
  adults land inside the [adult shell](lunches.md) on a dashboard view
  (`adult-home`, no nav item highlighted); kids keep the centered launcher.
  Same flows and testids either way — only the chrome differs.

## User flows

### Authenticated landing
1. Entry: after sign-in (with a household), or direct navigation while signed in.
2. Renders the household name (`household-name`) and "Signed in as {email}"
   (`current-user`).
3. Signed-out visitors are redirected to [Login](login.md); signed-in visitors
   without a household are redirected to [Onboarding](onboarding.md).

### Go to Lunches
1. Click Lunches (`home-lunches-link`) — the primary action.
2. Navigate to [Lunches](lunches.md) — a role-shaped destination: kids land
   on their own week summary, adults on the household view.

### Go to Grocery
1. Click Grocery (`home-grocery-link`).
2. Navigate to the [Grocery list](grocery.md).

### Go to Meals
1. Click Meals (`home-meals-link`).
2. Navigate to the [Meal planner](meals.md) — every member, kids included.

### Review ready plans (adults)
1. While ≥1 `ready` lunch **or meal** exists, adults also see **"N ready to
   review"** (`home-review-link`) — the count spans both.
2. Navigate to [Grocery review](grocery-review.md).

### Go to my profile (every member, kids included)
1. Click **My profile** (`home-profile-link`) — the signed-in member's avatar
   (their themed mascot, or the default glyph when unthemed) + their name.
2. Navigate to the member's **own** [profile](member-profile.md)
   (`/members/{own id}`) — the durable path to the avatar + palette picker
   and likes/dislikes for every member, independent of the lunches board and
   of any adult-only page.

### Go to Settings
1. Click Settings (`settings-link`) — adults can equally use the shell's
   avatar-chip entry (`adult-shell-settings`).
2. Navigate to [Settings](settings.md).

### Sign out
1. Submit the sign-out form (`signout-button`) → `POST /auth/signout`.
2. The route calls `signOut()` (global scope — revokes all of the user's
   sessions) and redirects to `/login`.

## Key elements
- `adult-home` — the adult dashboard view inside the shell.
- `household-name` — the household name heading.
- `current-user` — "Signed in as {email}" line.
- `home-lunches-link` — link to the Lunches board.
- `home-grocery-link` — link to the Grocery list.
- `home-meals-link` — link to the Meal planner.
- `home-review-link` — adult link to Grocery review (only while ready
  lunches or meals exist).
- `home-profile-link` — the signed-in member's own-profile entry (avatar +
  name; targets the signed-in member's id).
- `settings-link` — link to Settings.
- `signout-button` — submit button that posts to `/auth/signout`.

## Related surfaces
- → [Lunches](lunches.md).
- → [Grocery list](grocery.md).
- → [Meal planner](meals.md) via `home-meals-link`.
- → [Member profile](member-profile.md) via `home-profile-link` (own profile,
  every member).
- → [Grocery review](grocery-review.md) via `home-review-link` (adults).
- → [Settings](settings.md).
- → [Login](login.md) after sign-out (or when the session is missing).
