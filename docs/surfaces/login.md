# Login

- **Route:** `/login` · `src/app/login/page.tsx`
- **Auth:** Public (the only surface reachable while signed out).
- **Purpose:** Authenticate an existing user or create a new account, on
  shared in-house iPads where an already-signed-in member should essentially
  never see this screen again.

## User flows

### Sign in
1. Entry: direct navigation, a redirect from a gated surface when signed out, or
   after sign-out.
2. User enters email + password and submits (`login-submit`).
3. `signInWithPassword` runs:
   - Success → redirect to the `?redirect=` target (default `/`) + `router.refresh()`.
   - Error → inline message (`login-error`); stays on `/login`.

### Sign up
1. From sign-in, toggle to sign-up mode (`login-toggle`).
2. User enters email + password and submits.
3. `signUp` runs. Email confirmation is **off** (see
   [authentication.md](../authentication.md)), so a session is created
   immediately and the user is redirected like sign-in.

### Post-auth redirect
Gated surfaces send unauthenticated users here with `?redirect=<path>`. On
success the user lands back on that original path rather than `/`.

### Stay signed in (the point of this surface)
Once signed in, a member stays signed in — the app preserves Supabase's
long-lived persistent sessions: cookie-based sessions via `@supabase/ssr`
with far-future cookie expiry, default JWT expiry (3600s) with automatic
refresh on every request (`src/proxy.ts` → `updateSession`), a single client
instance per context, and **no** time-box or inactivity limits. Inputs carry
correct `autocomplete` attributes (`username` on email, `current-password` /
`new-password` by mode) so iPad Safari offers password autofill — kids should
rarely type credentials.

## Invariants (tested)
- A signed-in member stays signed in across a browser/tab close-and-reopen
  and a cold page load — the login screen does not reappear for an
  already-authenticated member.
- Autofill attributes are present so the OS credential manager offers the
  saved password.
- On sign-out, the session is cleared and gated surfaces redirect here.

## Notes
- **Minimal PII for kids:** kid accounts use parent-controlled synthetic /
  plus-addressed emails; no real email required.
- **Accepted tradeoff:** a long-lived session means an unlocked iPad is
  effectively the credential. Acceptable because all content is
  household-viewable and destructive/admin actions are adult-only.

## Key elements
- `login-form` — the form wrapper.
- `login-email`, `login-password` — inputs.
- `login-submit` — submit button (label reflects mode).
- `login-toggle` — switch between sign-in / sign-up.
- `login-error` — inline error message.

## Related surfaces
- → [Home](home.md) (or the `?redirect=` target) on success.
- ← Any gated surface redirects here when signed out.
