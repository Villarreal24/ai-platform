import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/shared/api/client";
import { createClient } from "@/utils/supabase/server";

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(),
}));

describe("apiFetch client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("returns UNAUTHENTICATED error when session is null", async () => {
    vi.mocked(createClient).mockResolvedValueOnce({
      auth: {
        getSession: vi.fn().mockResolvedValueOnce({ data: { session: null } }),
      },
    } as unknown as Awaited<ReturnType<typeof createClient>>);

    const res = await apiFetch("/test");
    expect(res.ok).toBe(false);
    expect(res.error).toEqual({
      code: "UNAUTHENTICATED",
      message: "No active session",
    });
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
    vi.mocked(createClient).mockResolvedValueOnce({
      auth: {
        getSession: vi.fn().mockResolvedValueOnce({
          data: { session: { access_token: "mock-jwt-token" } },
        }),
      },
    } as unknown as Awaited<ReturnType<typeof createClient>>);

    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValueOnce({
        ok: true,
        data: { id: "123", name: "Test Entity" },
      }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const res = await apiFetch<{ id: string; name: string }>("/entities/123");

    expect(res.ok).toBe(true);
    expect(res.data).toEqual({ id: "123", name: "Test Entity" });
    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:8000/entities/123",
      expect.objectContaining({
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer mock-jwt-token",
        },
        cache: "no-store",
      }),
    );
  });

  it("extracts structured error envelope when HTTP response is not ok", async () => {
    vi.mocked(createClient).mockResolvedValueOnce({
      auth: {
        getSession: vi.fn().mockResolvedValueOnce({
          data: { session: { access_token: "mock-jwt-token" } },
        }),
      },
    } as unknown as Awaited<ReturnType<typeof createClient>>);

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
    vi.mocked(createClient).mockResolvedValueOnce({
      auth: {
        getSession: vi.fn().mockResolvedValueOnce({
          data: { session: { access_token: "mock-jwt-token" } },
        }),
      },
    } as unknown as Awaited<ReturnType<typeof createClient>>);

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
