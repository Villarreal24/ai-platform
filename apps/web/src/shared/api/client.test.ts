import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/shared/api/client";
import { createClient } from "@/utils/supabase/server";

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

function mockVerifiedSupabase(token: string | null): void {
  vi.mocked(createClient).mockResolvedValueOnce({
    auth: {
      getUser: vi.fn().mockResolvedValueOnce({
        data: { user: token ? { id: "user-1" } : null },
        error: null,
      }),
      getSession: vi.fn().mockResolvedValueOnce({
        data: { session: token ? { access_token: token } : null },
      }),
    },
  } as unknown as Awaited<ReturnType<typeof createClient>>);
}

describe("apiFetch client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("returns UNAUTHENTICATED error when user is not verified even if session cookie has a token", async () => {
    vi.mocked(createClient).mockResolvedValueOnce({
      auth: {
        getUser: vi.fn().mockResolvedValueOnce({
          data: { user: null },
          error: new Error("JWT expired"),
        }),
        getSession: vi.fn().mockResolvedValueOnce({
          data: { session: { access_token: "stale-forged-token" } },
        }),
      },
    } as unknown as Awaited<ReturnType<typeof createClient>>);

    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    const res = await apiFetch("/test");
    expect(res.ok).toBe(false);
    expect(res.error).toEqual({
      code: "UNAUTHENTICATED",
      message: "No active session",
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns UNAUTHENTICATED error when session is null", async () => {
    mockVerifiedSupabase(null);

    const res = await apiFetch("/test");
    expect(res.ok).toBe(false);
    expect(res.error).toEqual({
      code: "UNAUTHENTICATED",
      message: "No active session",
    });
  });

  it("rethrows Next.js dynamic rendering signals without logging or returning UNAUTHENTICATED", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dynamicError = Object.assign(
      new Error("Dynamic server usage: Route /dashboard couldn't be rendered statically because it used `cookies`."),
      { digest: "DYNAMIC_SERVER_USAGE" },
    );
    vi.mocked(createClient).mockRejectedValueOnce(dynamicError);

    await expect(apiFetch("/test")).rejects.toBe(dynamicError);
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("handles exception in getAccessToken gracefully and logs warning", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(createClient).mockRejectedValueOnce(new Error("Supabase init error"));

    const res = await apiFetch("/test");
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe("UNAUTHENTICATED");
    expect(warnSpy).toHaveBeenCalledWith(
      "[api-client] Failed to get session token:",
      expect.any(Error),
    );
    warnSpy.mockRestore();
  });

  it("attaches Authorization header and returns parsed JSON on 200 OK", async () => {
    mockVerifiedSupabase("mock-jwt-token");

    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValueOnce({
        ok: true,
        data: { id: "123", name: "Test Entity" },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await apiFetch<{ id: string; name: string }>("/entities/123", {
      headers: {
        Authorization: "Bearer spoofed-caller-token",
        "X-Request-Id": "req-1",
      },
    });

    expect(res.ok).toBe(true);
    expect(res.data).toEqual({ id: "123", name: "Test Entity" });
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:8000/entities/123",
      expect.objectContaining({
        headers: {
          "Content-Type": "application/json",
          "x-request-id": "req-1",
          Authorization: "Bearer mock-jwt-token",
        },
        cache: "no-store",
      }),
    );
  });

  it("extracts structured error envelope when HTTP response is not ok", async () => {
    mockVerifiedSupabase("mock-jwt-token");

    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: "Not Found",
      json: vi.fn().mockResolvedValueOnce({
        ok: false,
        error: { code: "RESOURCE_NOT_FOUND", message: "Client not found" },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await apiFetch("/clients/999");
    expect(res.ok).toBe(false);
    expect(res.error).toEqual({
      code: "RESOURCE_NOT_FOUND",
      message: "Client not found",
    });
  });

  it("normalizes HTTP status code when response is not ok and json fails", async () => {
    mockVerifiedSupabase("mock-jwt-token");

    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 502,
      statusText: "Bad Gateway",
      json: vi.fn().mockRejectedValueOnce(new Error("Invalid JSON")),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await apiFetch("/bad-gateway");
    expect(res.ok).toBe(false);
    expect(res.error).toEqual({
      code: "HTTP_502",
      message: "Bad Gateway",
    });
  });
});
