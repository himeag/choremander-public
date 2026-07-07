# Surfaces

A **surface** is a distinct place a user interacts with the app — usually a route
that renders a screen. This folder documents, per surface, the **user flows** it
supports: how the user enters, what they can do there, and where they go next.

Keep these in sync when you add or change a route. One file per surface.

## Inventory

| Surface | Route | Auth | Supports |
|---|---|---|---|
| [Login](login.md) | `/login` | Public | Sign in, sign up, post-auth redirect |
| [Onboarding](onboarding.md) | `/onboarding` | Signed-in, no household | Create a household, join via invite code |
| [Join](join.md) | `/join/[token]` | Public | Invite landing, sign-up/sign-in hand-off, accept invite |
| [Home](home.md) | `/` | Gated (household) | Authenticated landing, go to Settings, sign out |
| [Settings](settings.md) | `/settings` | Gated (household) | Change theme, go to Members, back to Home |
| [Members / Family view](members.md) | `/family` + `/family/allergies` (redirect from `/settings/members`) | Gated (household) + adult | Shell Family view behind a sub-nav: member management, allergy roll-up |
| [Member profile](member-profile.md) | `/members/[memberId]` | Gated (household); allergy edits adult-only | View a member; record/remove allergies |
| [Lunch lists](lunch-lists.md) | `/family/lists` (kids: `/settings/lunch-lists`) | Gated (household); edits adult-only | Browse/curate the approved lunch-component lists |
| [Lunches](lunches.md) | `/lunches` | Gated (household), role-shaped | Kid → own week summary; adult → shell + Household view (kids' matrix, protein check, review CTA) |
| [Lunch builder](lunch-builder.md) | `/lunches/build/[memberId]` (+ `/[weekday]`) | Gated (household); own member or adult | Week summary, market-pager day builder, day review |
| [Meal planner](meals.md) | `/meals` | Gated (household) | Dateless meal list: add/ready, rate/veto/suggest |
| [Grocery list](grocery.md) | `/grocery` | Gated (household); clear-checked adult-only | Live shared list; adults get the shell Groceries view (review + list) |
| [Grocery review](grocery-review.md) | `/grocery` left column (redirect from `/grocery/review`) | Gated (household) + adult | Process ready lunches & meals into grocery items, pantry confirm |

"Gated (household)" = the two-tier gate: signed in **and** a member of a
household, else redirected to `/login` or `/onboarding` respectively.

This folder documents surfaces that **exist** — on `main`, reality; on a
feature branch, that branch's target state. Specs for unbuilt surfaces are
drafted inside their epic in [`in-progress-epics/`](../../in-progress-epics/README.md) and move here
as the **first commit** of the PR that builds them.

Supporting endpoint (not a visual surface): `POST /auth/signout` — clears the
session and redirects to `/login`. Documented within the flows that use it.

## Template for a new surface

```markdown
# <Name>

- **Route:** `/path` · `src/app/.../page.tsx`
- **Auth:** Gated (redirect to /login) | Public
- **Purpose:** one line.

## User flows
### <Flow name>
1. Entry: how the user arrives.
2. Steps / actions on the surface.
3. Exit: where success/cancel/error leads.

## Key elements
- `data-testid` → what it is.

## Related surfaces
- Links in/out.
```
