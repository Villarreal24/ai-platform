import { describe, it, expect, vi, beforeEach } from "vitest";

const { exchangeCodeForSessionMock, createClientMock } = vi.hoisted(() => ({
  exchangeCodeForSessionMock: vi.fn(),
  createClientMock: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: createClientMock,
}));

import { GET } from "./route";

describe("GET /auth/callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createClientMock.mockResolvedValue({
      auth: {
        exchangeCodeForSession: exchangeCodeForSessionMock,
      },
    });
  });

  it("exchanges PKCE code and redirects to sanitized next path on forwarded production host", async () => {
    exchangeCodeForSessionMock.mockResolvedValue({ error: null });

    const request = new Request(
      "http://localhost:3000/auth/callback?code=pkce-123&next=%2Fdashboard%2Fbookings",
      {
        headers: {
          "x-forwarded-host": "app.example.com",
          "x-forwarded-proto": "https",
        },
      },
    );

    const response = await GET(request);

    expect(exchangeCodeForSessionMock).toHaveBeenCalledWith("pkce-123");
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "https://app.example.com/dashboard/bookings",
    );
  });

  it("blocks open-redirect payloads in next parameter and falls back to /dashboard", async () => {
    exchangeCodeForSessionMock.mockResolvedValue({ error: null });

    const request = new Request(
      "https://app.example.com/auth/callback?code=pkce-123&next=%2F%2Fevil.com",
    );

    const response = await GET(request);

    expect(response.headers.get("location")).toBe(
      "https://app.example.com/dashboard",
    );
  });

  it("redirects failed PKCE exchange to forwarded public origin (never localhost)", async () => {
    exchangeCodeForSessionMock.mockResolvedValue({
      error: new Error("invalid pkce verifier"),
    });

    const request = new Request(
      "http://localhost:3000/auth/callback?code=bad-code",
      {
        headers: {
          "x-forwarded-host": "app.example.com",
          "x-forwarded-proto": "https",
        },
      },
    );

    const response = await GET(request);

    expect(response.headers.get("location")).toBe(
      "https://app.example.com/login?error=auth_callback_failed",
    );
  });

  it("forwards OAuth provider errors to /login on forwarded public origin without exchanging code", async () => {
    const request = new Request(
      "http://localhost:3000/auth/callback?error=access_denied",
      {
        headers: {
          "x-forwarded-host": "app.example.com",
          "x-forwarded-proto": "https",
        },
      },
    );

    const response = await GET(request);

    expect(exchangeCodeForSessionMock).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://app.example.com/login?error=oauth_provider_error",
    );
  });

  it("redirects to /login?error=auth_callback_failed when code parameter is missing", async () => {
    const request = new Request("https://app.example.com/auth/callback");

    const response = await GET(request);

    expect(exchangeCodeForSessionMock).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://app.example.com/login?error=auth_callback_failed",
    );
  });
});
