import { describe, it, expect, vi, beforeEach } from "vitest";

const { getUserMock, createServerClientMock, nextMock, redirectMock, jsonMock } =
  vi.hoisted(() => ({
    getUserMock: vi.fn(),
    createServerClientMock: vi.fn(),
    nextMock: vi.fn(() => ({
      kind: "next",
      cookies: { set: vi.fn() },
    })),
    redirectMock: vi.fn((url: URL) => ({
      kind: "redirect",
      url: url.toString(),
      cookies: { set: vi.fn() },
    })),
    jsonMock: vi.fn((body: unknown, init?: { status?: number }) => ({
      kind: "json",
      body,
      status: init?.status ?? 200,
    })),
  }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

vi.mock("next/server", () => ({
  NextResponse: {
    next: nextMock,
    redirect: redirectMock,
    json: jsonMock,
  },
}));

import { updateSession } from "./middleware";
import type { NextRequest } from "next/server";

interface MockRequestCookie {
  name: string;
  value: string;
}

function makeRequest(
  cookies: MockRequestCookie[],
  pathWithQuery = "/dashboard",
): NextRequest {
  const parsed = new URL(`http://localhost:3000${pathWithQuery}`);
  return {
    headers: new Headers(),
    cookies: {
      getAll: () => cookies,
      set: vi.fn(),
    },
    nextUrl: {
      pathname: parsed.pathname,
      search: parsed.search,
      searchParams: parsed.searchParams,
      clone: () => new URL(parsed.toString()),
    },
  } as unknown as NextRequest;
}

describe("updateSession proxy middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createServerClientMock.mockImplementation(() => ({
      auth: { getUser: getUserMock },
    }));
  });

  it("awaits auth.getUser and propagates refreshed cookies onto NextResponse.next()", async () => {
    createServerClientMock.mockImplementationOnce(
      (
        _url,
        _key,
        options: {
          cookies: {
            setAll: (
              items: {
                name: string;
                value: string;
                options?: Record<string, unknown>;
              }[],
            ) => void;
          };
        },
      ) => ({
        auth: {
          getUser: vi.fn().mockImplementation(async () => {
            await Promise.resolve();
            options.cookies.setAll([
              {
                name: "sb-mock-auth-token.0",
                value: "refreshed-chunk-0",
                options: { path: "/" },
              },
            ]);
            return { data: { user: { id: "user-1" } }, error: null };
          }),
        },
      }),
    );

    const req = makeRequest(
      [{ name: "sb-mock-auth-token.0", value: "stale-chunk-0" }],
      "/dashboard",
    );
    const res = await updateSession(req);

    expect(req.cookies.set).toHaveBeenCalledWith(
      "sb-mock-auth-token.0",
      "refreshed-chunk-0",
    );
    expect(res.cookies.set).toHaveBeenCalledWith(
      "sb-mock-auth-token.0",
      "refreshed-chunk-0",
      { path: "/" },
    );
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("propagates cleared cookies and preserves deep-link query params without polluting /login", async () => {
    createServerClientMock.mockImplementationOnce(
      (
        _url,
        _key,
        options: {
          cookies: {
            setAll: (
              items: {
                name: string;
                value: string;
                options?: Record<string, unknown>;
              }[],
            ) => void;
          };
        },
      ) => ({
        auth: {
          getUser: vi.fn().mockImplementation(async () => {
            await Promise.resolve();
            options.cookies.setAll([
              {
                name: "sb-mock-auth-token",
                value: "",
                options: { path: "/", maxAge: 0 },
              },
            ]);
            return { data: { user: null }, error: null };
          }),
        },
      }),
    );

    const req = makeRequest(
      [{ name: "sb-mock-auth-token", value: "expired-jwt" }],
      "/dashboard/bookings?tab=upcoming&error=1",
    );
    const res = (await updateSession(req)) as unknown as {
      kind: string;
      url: string;
      cookies: { set: ReturnType<typeof vi.fn> };
    };

    expect(res.kind).toBe("redirect");
    expect(res.url).toBe(
      "http://localhost:3000/login?next=%2Fdashboard%2Fbookings%3Ftab%3Dupcoming%26error%3D1",
    );
    expect(res.cookies.set).toHaveBeenCalledWith("sb-mock-auth-token", "", {
      path: "/",
      maxAge: 0,
    });
  });

  it("does not treat sibling prefixes like /dashboard-public as protected dashboard routes", async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });

    const req = makeRequest([], "/dashboard-public");
    const res = (await updateSession(req)) as unknown as { kind: string };

    expect(res.kind).toBe("next");
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("allows /login to render when stale/expired auth cookies exist without redirect loops", async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });

    const req = makeRequest(
      [{ name: "sb-mock-auth-token.0", value: "expired-jwt" }],
      "/login",
    );
    const res = (await updateSession(req)) as unknown as { kind: string };

    expect(getUserMock).toHaveBeenCalledTimes(1);
    expect(res.kind).toBe("next");
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("propagates rotated cookies and strips ?error= when redirecting authenticated users away from /login", async () => {
    createServerClientMock.mockImplementationOnce(
      (
        _url,
        _key,
        options: {
          cookies: {
            setAll: (
              items: {
                name: string;
                value: string;
                options?: Record<string, unknown>;
              }[],
            ) => void;
          };
        },
      ) => ({
        auth: {
          getUser: vi.fn().mockImplementation(async () => {
            await Promise.resolve();
            options.cookies.setAll([
              {
                name: "sb-mock-auth-token",
                value: "rotated-jwt",
                options: { path: "/" },
              },
            ]);
            return { data: { user: { id: "user-1" } }, error: null };
          }),
        },
      }),
    );

    const req = makeRequest(
      [{ name: "sb-mock-auth-token", value: "old-jwt" }],
      "/login?error=auth_callback_failed&next=%2Fdashboard%2Fbookings",
    );
    const res = (await updateSession(req)) as unknown as {
      kind: string;
      url: string;
      cookies: { set: ReturnType<typeof vi.fn> };
    };

    expect(res.kind).toBe("redirect");
    expect(res.url).toBe("http://localhost:3000/dashboard/bookings");
    expect(res.cookies.set).toHaveBeenCalledWith(
      "sb-mock-auth-token",
      "rotated-jwt",
      { path: "/" },
    );
  });

  it("degrades gracefully when auth.getUser throws, allowing /login and returning 503 on /dashboard", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    getUserMock.mockRejectedValueOnce(new Error("Supabase network timeout"));

    const loginRes = (await updateSession(makeRequest([], "/login"))) as unknown as {
      kind: string;
    };
    expect(loginRes.kind).toBe("next");
    expect(warnSpy).toHaveBeenCalledWith(
      "[proxy] Unexpected auth error during session check:",
      "Supabase network timeout",
    );

    getUserMock.mockRejectedValueOnce(new Error("Supabase network timeout"));
    const outageRes = (await updateSession(
      makeRequest([], "/dashboard"),
    )) as unknown as {
      kind: string;
      status: number;
      body: { ok: boolean; error: { code: string } };
    };
    expect(outageRes.kind).toBe("json");
    expect(outageRes.status).toBe(503);
    expect(outageRes.body.error.code).toBe("AUTH_SERVICE_UNAVAILABLE");

    getUserMock.mockResolvedValueOnce({
      data: { user: null },
      error: {
        name: "AuthRetryableFetchError",
        status: 0,
        message: "Failed to fetch",
      },
    });
    const retryableOutageRes = (await updateSession(
      makeRequest([], "/dashboard"),
    )) as unknown as {
      kind: string;
      status: number;
      body: { ok: boolean; error: { code: string } };
    };
    expect(retryableOutageRes.kind).toBe("json");
    expect(retryableOutageRes.status).toBe(503);
    expect(retryableOutageRes.body.error.code).toBe("AUTH_SERVICE_UNAVAILABLE");

    getUserMock.mockResolvedValueOnce({
      data: { user: null },
      error: {
        name: "AuthApiError",
        status: 503,
        message: "Service Unavailable",
      },
    });
    const server5xxRes = (await updateSession(
      makeRequest([], "/dashboard"),
    )) as unknown as {
      kind: string;
      status: number;
    };
    expect(server5xxRes.kind).toBe("json");
    expect(server5xxRes.status).toBe(503);

    getUserMock.mockResolvedValueOnce({
      data: { user: null },
      error: {
        name: "AuthSessionMissingError",
        status: 400,
        message: "Auth session missing",
      },
    });
    const dashRes = (await updateSession(
      makeRequest([], "/dashboard"),
    )) as unknown as { kind: string; url: string };
    expect(dashRes.kind).toBe("redirect");
    expect(dashRes.url).toBe("http://localhost:3000/login?next=%2Fdashboard");
    warnSpy.mockRestore();
  });
});
