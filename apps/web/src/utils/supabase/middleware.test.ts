import { describe, it, expect, vi, beforeEach } from "vitest";

const { getUserMock, createServerClientMock, nextMock, redirectMock } =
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
  }));

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

vi.mock("next/server", () => ({
  NextResponse: {
    next: nextMock,
    redirect: redirectMock,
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
  pathname = "/dashboard",
): NextRequest {
  return {
    headers: new Headers(),
    cookies: {
      getAll: () => cookies,
      set: vi.fn(),
    },
    nextUrl: {
      pathname,
      clone: () => new URL(`http://localhost:3000${pathname}`),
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

  it("awaits auth.getUser and propagates refreshed cookies onto the returned NextResponse", async () => {
    createServerClientMock.mockImplementationOnce(
      (_url, _key, options: { cookies: { setAll: (items: { name: string; value: string; options?: Record<string, unknown> }[]) => void } }) => ({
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

  it("redirects unauthenticated /dashboard requests to /login?next=... even when stale auth cookies exist", async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });

    const req = makeRequest(
      [{ name: "sb-mock-auth-token", value: "expired-jwt" }],
      "/dashboard/bookings",
    );
    const res = (await updateSession(req)) as unknown as {
      kind: string;
      url: string;
    };

    expect(getUserMock).toHaveBeenCalledTimes(1);
    expect(res.kind).toBe("redirect");
    expect(res.url).toBe(
      "http://localhost:3000/login?next=%2Fdashboard%2Fbookings",
    );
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

  it("redirects verified authenticated users away from /login to /dashboard", async () => {
    getUserMock.mockResolvedValueOnce({
      data: { user: { id: "user-1" } },
      error: null,
    });

    const req = makeRequest(
      [{ name: "sb-mock-auth-token", value: "valid-jwt" }],
      "/login",
    );
    const res = (await updateSession(req)) as unknown as {
      kind: string;
      url: string;
    };

    expect(res.kind).toBe("redirect");
    expect(res.url).toBe("http://localhost:3000/dashboard");
  });
});
