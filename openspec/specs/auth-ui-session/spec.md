# Auth UI & Session Specification

## Purpose

Defines user authentication, OAuth callbacks, session cookie persistence, and Next.js route protection.

## Requirements

### Requirement: User Authentication and OAuth Integration

The frontend MUST provide a login interface supporting Google OAuth sign-in and Magic Link email authentication via Supabase Auth SSR.

#### Scenario: Google OAuth initiation

- GIVEN an unauthenticated visitor on `/login`
- WHEN the user clicks "Continue with Google"
- THEN the client invokes Supabase OAuth flow redirecting to Google with `/auth/callback` redirect URI

#### Scenario: Magic Link authentication

- GIVEN an unauthenticated visitor on `/login` entering a valid email
- WHEN the user submits the form
- THEN Supabase sends an authentication link and UI informs user to check their email

### Requirement: Protected Route Guarding

The Next.js middleware MUST guard dashboard routes (`/dashboard/*`) by validating the session cookie and redirecting unauthenticated users to `/login`.

#### Scenario: Unauthenticated access redirect

- GIVEN a visitor without an active Supabase session cookie
- WHEN navigating to `/dashboard` or any sub-route
- THEN the middleware intercepts the request and redirects to `/login`

#### Scenario: Authenticated dashboard access

- GIVEN a user with a valid Supabase session cookie
- WHEN navigating to `/dashboard`
- THEN the request is allowed and the user's workspace context is resolved dynamically without static demo identifiers
