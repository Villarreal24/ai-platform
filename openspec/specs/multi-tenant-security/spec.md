# Multi-Tenant Security Specification

## Purpose

Defines the three-tier security architecture ensuring multi-tenant isolation, webhook authentication, and privilege escalation protection across PostgreSQL RLS, FastAPI, and Supabase Auth.

## Requirements

### Requirement: Tenant Security Tier (Tier 1)

The system MUST authenticate tenant requests via offline JWT validation and MUST execute database queries using a user-scoped client where PostgreSQL Row Level Security (RLS) evaluates tenant isolation based on `auth.uid()`.

#### Scenario: Authorized tenant data access

- GIVEN a user with a valid JWT belonging to workspace `WS-1`
- WHEN the user sends a request to any Tier 1 endpoint (e.g., `GET /bookings`)
- THEN the API verifies the JWT offline without network calls
- AND the PostgREST client executes the query with the user's JWT
- AND the database returns only rows where `workspace_id = WS-1`

#### Scenario: Cross-tenant data isolation guarantee

- GIVEN user `U1` belonging to workspace `WS-1` and user `U2` belonging to workspace `WS-2`
- WHEN user `U1` attempts to query or mutate an entity belonging to `WS-2`
- THEN PostgreSQL RLS MUST reject or filter out `WS-2` rows regardless of backend application filters
- AND user `U1` receives zero data from `WS-2`

### Requirement: System Webhook Security Tier (Tier 2)

The system MUST authenticate incoming webhook requests from external orchestrators (e.g., n8n) via an HMAC secret header and MUST execute operations using a service-role client targeted by workspace ID.

#### Scenario: Valid webhook HMAC authentication

- GIVEN an external webhook payload containing `tenant_id`
- WHEN an HTTP POST request is sent to `/webhooks/n8n` with valid `X-Webhook-Secret`
- THEN the API performs constant-time HMAC comparison
- AND upon match, executes the insertion using the service-role client
- AND returns HTTP 202 Accepted

#### Scenario: Invalid or missing webhook secret

- GIVEN an HTTP POST request to `/webhooks/n8n` with an invalid or missing `X-Webhook-Secret`
- WHEN the request is received
- THEN the API MUST reject the request immediately with HTTP 401 Unauthorized

### Requirement: Admin Security Tier (Tier 3)

The system MUST enforce triple-gated authorization for platform administrative endpoints: valid JWT, immutable `app_metadata.platform_role = "platform_admin"`, and service-role data access.

#### Scenario: Platform admin access

- GIVEN a user with a valid JWT where `app_metadata.platform_role` equals `"platform_admin"`
- WHEN the user sends a request to `GET /admin/analytics`
- THEN the API verifies the signature and validates the platform admin claim
- AND provides service-role cross-tenant analytics data with HTTP 200

#### Scenario: Regular user privilege escalation prevention

- GIVEN a standard user whose `user_metadata` has `platform_role = "platform_admin"` but `app_metadata` lacks this claim
- WHEN the user sends a request to `GET /admin/analytics`
- THEN the API MUST ignore `user_metadata` and reject the request with HTTP 403 Forbidden
