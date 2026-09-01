# Tenant Data API Specification

## Purpose

Defines the contract, serialization, and error handling for workspace-scoped business entities (`bookings`, `clients`, `ai_events`, `payments`, `integrations`) across FastAPI.

## Requirements

### Requirement: Uniform Response Envelope

All API endpoints MUST wrap responses in the structured `ApiResponse[T]` envelope containing `ok` (boolean), optional `data`, optional `error` (structured error payload), and optional `meta`.

#### Scenario: Successful data query response

- GIVEN an authenticated tenant user
- WHEN the user sends `GET /bookings`
- THEN the API returns HTTP 200 with JSON payload matching `{ ok: true, data: [...], meta: { count: N, workspace_id: "..." } }`

#### Scenario: Business or validation error response

- GIVEN an invalid payload or non-existent entity request
- WHEN the endpoint processes the request
- THEN the API returns appropriate HTTP status code (4xx/5xx) with `{ ok: false, error: { code: "string_code", message: "string_message" }, data: null }`

### Requirement: Tenant Data CRUD Operations

The system MUST support full CRUD operations on `bookings` and `clients`, and read operations on `ai_events`, `payments`, and `integrations` scoped to the active workspace.

#### Scenario: Booking creation under active tenant

- GIVEN a valid `BookingCreate` payload and authenticated tenant context
- WHEN `POST /bookings` is executed
- THEN the booking is created with `workspace_id` set to the active tenant
- AND returns HTTP 201 with `ApiResponse[BookingResponse]`

#### Scenario: AI Events historical listing

- GIVEN an authenticated tenant context
- WHEN `GET /ai-events` is requested
- THEN the API returns only events belonging to the user's workspace ordered chronologically
