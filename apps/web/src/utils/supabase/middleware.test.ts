import { describe, it, expect, vi, beforeEach } from "vitest";

const { getUserMock, createServerClientMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  createServerClientMock: vi.fn(() => ({ auth: { getUser: getUserMock } })),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: createServerClientMock,
}));

vi.mock("next/server", () => ({
  NextResponse: {
    next: vi.fn(() => ({ cookies: { set: vi.fn() } })),
    redirect: vi.fn((url) => ({ url, cookies: { set: vi.fn() } })),
  },
}));

import { updateSession } from "./middleware";
import { supabaseUrl } from "@/utils/supabase/config";
import type { NextRequest } from "next/server";

// Derive the expected auth cookie name the same way production middleware will:
// `sb-<project-ref>-auth-token`, ref taken from the supabaseUrl hostname.
const authCookieName = `sb-${new URL(supabaseUrl).hostname.split(".")[0]}-auth-token`;

function makeRequest(
  cookies: { name: string; value: string }[],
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

describe("updateSession middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("skips auth.getUser when no Supabase auth-token cookie is present", () => {
    updateSession(makeRequest([]));
    expect(getUserMock).not.toHaveBeenCalled();
  });

  it("calls auth.getUser when the standard auth-token cookie is present", () => {
    updateSession(makeRequest([{ name: authCookieName, value: "jwt-token" }]));
    expect(getUserMock).toHaveBeenCalledTimes(1);
  });

  it("calls auth.getUser when chunked OAuth cookies are present (.0, .1)", () => {
    updateSession(
      makeRequest([
        { name: `${authCookieName}.0`, value: "chunk-0" },
        { name: `${authCookieName}.1`, value: "chunk-1" },
      ]),
    );
    expect(getUserMock).toHaveBeenCalledTimes(1);
  });
});
