import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { exchangeCodeForSessionMock, createClientMock } = vi.hoisted(() => ({
  exchangeCodeForSessionMock: vi.fn(),
  createClientMock: vi.fn(),
}));

vi.mock("@/utils/supabase/server", () => ({
  createClient: createClientMock,
}));

import { GET } from "./route";

describe("GET /auth/callback", () => {
  const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = "https://app.example.com";
    createClientMock.mockResolvedValue({
      auth: {
        exchangeCodeForSession: exchangeCodeForSessionMock,
      },
    });
  });

  afterEach(() => {
    if (originalSiteUrl === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_URL;
    } else {
      process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
    }
  });

  it("exchanges PKCE code and redirects to sanitized next path on trusted forwarded host", async () => {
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

  it("ignores spoofed x-forwarded-host and blocks open-redirect next parameter", async () => {
    exchangeCodeForSessionMock.mockResolvedValue({ error: null });

    const request = new Request(
      "http://localhost:3000/auth/callback?code=pkce-123&next=%2F%2Fevil.com",
      {
        headers: {
          "x-forwarded-host": "evil.example",
        },
      },
    );

    const response = await GET(request);

    expect(response.headers.get("location")).toBe(
      "https://app.example.com/dashboard",
    );
  });

  it("logs warning and redirects failed PKCE exchange to canonical public origin (never localhost)", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    exchangeCodeForSessionMock.mockResolvedValue({
      error: new Error("invalid pkce verifier"),
    });

    const request = new Request(
      "http://localhost:3000/auth/callback?code=bad-code",
      {
        headers: {
          "x-forwarded-host": "app.example.com",
        },
      },
    );

    const response = await GET(request);

    expect(warnSpy).toHaveBeenCalledWith(
      "[auth-callback] Failed to exchange OAuth code:",
      "invalid pkce verifier",
    );
    expect(response.headers.get("location")).toBe(
      "https://app.example.com/login?error=auth_callback_failed",
    );
    warnSpy.mockRestore();
  });

  it("degrades gracefully on thrown Supabase client error without returning HTTP 500", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    createClientMock.mockRejectedValueOnce(new Error("Supabase timeout"));

    const request = new Request(
      "https://app.example.com/auth/callback?code=pkce-123",
    );

    const response = await GET(request);

    expect(warnSpy).toHaveBeenCalledWith(
      "[auth-callback] Unexpected error during OAuth code exchange:",
      "Supabase timeout",
    );
    expect(response.headers.get("location")).toBe(
      "https://app.example.com/login?error=auth_callback_failed",
    );
    warnSpy.mockRestore();
  });

  it("forwards OAuth provider errors to /login on canonical public origin without exchanging code", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const request = new Request(
      "http://localhost:3000/auth/callback?error=access_denied",
      {
        headers: {
          "x-forwarded-host": "app.example.com",
        },
      },
    );

    const response = await GET(request);

    expect(exchangeCodeForSessionMock).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://app.example.com/login?error=oauth_provider_error",
    );
    warnSpy.mockRestore();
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
