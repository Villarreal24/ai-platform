import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  createBrowserClientMock,
  createServerClientMock,
  createSupabaseJsClientMock,
  cookiesMock,
} = vi.hoisted(() => ({
  createBrowserClientMock: vi.fn(() => ({ kind: "browser" })),
  createServerClientMock: vi.fn((_url, _key, options) => ({
    kind: "server",
    options,
  })),
  createSupabaseJsClientMock: vi.fn((_url, _key, options) => ({
    kind: "admin",
    options,
  })),
  cookiesMock: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createBrowserClient: createBrowserClientMock,
  createServerClient: createServerClientMock,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: createSupabaseJsClientMock,
}));

vi.mock("next/headers", () => ({
  cookies: cookiesMock,
}));

import { resolveSupabasePublicConfig } from "./config";
import { createClient as createBrowserSupabaseClient } from "./client";
import { createClient as createServerSupabaseClient } from "./server";
import { createAdminClient, resolveSupabaseAdminConfig } from "./admin";

describe("Supabase environment config & client factories", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("resolveSupabasePublicConfig", () => {
    it("returns trimmed URL and publishable key when both are configured", () => {
      const result = resolveSupabasePublicConfig({
        url: "  https://prod.supabase.co  ",
        publishableKey: "  sb_publishable_123  ",
        nodeEnv: "production",
      });

      expect(result).toEqual({
        supabaseUrl: "https://prod.supabase.co",
        supabasePublishableKey: "sb_publishable_123",
      });
    });

    it("throws in production when NEXT_PUBLIC_SUPABASE_URL is missing", () => {
      expect(() =>
        resolveSupabasePublicConfig({
          url: "   ",
          publishableKey: "sb_publishable_123",
          nodeEnv: "production",
        }),
      ).toThrow("Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL");
    });

    it("throws in production when NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY is missing", () => {
      expect(() =>
        resolveSupabasePublicConfig({
          url: "https://prod.supabase.co",
          publishableKey: undefined,
          nodeEnv: "production",
        }),
      ).toThrow(
        "Missing required environment variable: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY",
      );
    });

    it("falls back to mock values only in test mode", () => {
      const result = resolveSupabasePublicConfig({
        url: undefined,
        publishableKey: undefined,
        nodeEnv: "test",
      });

      expect(result).toEqual({
        supabaseUrl: "https://mock.supabase.co",
        supabasePublishableKey: "mock-publishable-key",
      });
    });
  });

  describe("resolveSupabaseAdminConfig & createAdminClient", () => {
    it("throws in production when SUPABASE_SERVICE_ROLE_KEY is missing", () => {
      expect(() =>
        resolveSupabaseAdminConfig({
          url: "https://prod.supabase.co",
          serviceRoleKey: "",
          nodeEnv: "production",
        }),
      ).toThrow("Missing required environment variable: SUPABASE_SERVICE_ROLE_KEY");
    });

    it("throws in production when NEXT_PUBLIC_SUPABASE_URL is missing", () => {
      expect(() =>
        resolveSupabaseAdminConfig({
          url: undefined,
          serviceRoleKey: "secret-key",
          nodeEnv: "production",
        }),
      ).toThrow("Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL");
    });

    it("falls back to mock admin values only in test mode", () => {
      const result = resolveSupabaseAdminConfig({
        url: undefined,
        serviceRoleKey: undefined,
        nodeEnv: "test",
      });

      expect(result).toEqual({
        supabaseUrl: "https://mock.supabase.co",
        supabaseServiceRoleKey: "mock-service-role-key",
      });
    });

    it("creates admin client with session persistence disabled", () => {
      createAdminClient();

      expect(createSupabaseJsClientMock).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        },
      );
    });
  });

  describe("browser & server client factories", () => {
    it("creates browser client using resolved public Supabase credentials", () => {
      const client = createBrowserSupabaseClient();

      expect(createBrowserClientMock).toHaveBeenCalledTimes(1);
      expect(client).toEqual({ kind: "browser" });
    });

    it("wires getAll and setAll cookies on server client and handles read-only RSC throws", async () => {
      const setMock = vi.fn();
      const getAllMock = vi.fn(() => [{ name: "sb-test-auth-token", value: "tok" }]);
      cookiesMock.mockResolvedValue({ getAll: getAllMock, set: setMock });

      await createServerSupabaseClient();

      const passedOptions = createServerClientMock.mock.calls[0]?.[2] as {
        cookies: {
          getAll: () => { name: string; value: string }[];
          setAll: (items: { name: string; value: string; options?: Record<string, unknown> }[]) => void;
        };
      };

      expect(passedOptions.cookies.getAll()).toEqual([
        { name: "sb-test-auth-token", value: "tok" },
      ]);

      passedOptions.cookies.setAll([
        { name: "sb-test-auth-token", value: "fresh", options: { path: "/" } },
      ]);
      expect(setMock).toHaveBeenCalledWith("sb-test-auth-token", "fresh", { path: "/" });

      setMock.mockImplementationOnce(() => {
        throw new Error("Cookies can only be modified in a Server Action or Route Handler");
      });
      expect(() =>
        passedOptions.cookies.setAll([{ name: "sb-test-auth-token", value: "fresh" }]),
      ).not.toThrow();

      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      setMock.mockImplementationOnce(() => {
        throw new Error("Cookie serialization failed");
      });
      passedOptions.cookies.setAll([{ name: "sb-test-auth-token", value: "fresh" }]);
      expect(warnSpy).toHaveBeenCalledWith(
        "[supabase-server] Failed to write session cookies:",
        "Cookie serialization failed",
      );
      warnSpy.mockRestore();
    });
  });
});
