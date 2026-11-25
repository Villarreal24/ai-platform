import { describe, it, expect } from "vitest";
import {
  getBrowserAuthCallbackUrl,
  resolvePublicOrigin,
  sanitizeNextPath,
} from "./url";

describe("Supabase auth URL helpers", () => {
  describe("sanitizeNextPath", () => {
    it("allows safe relative dashboard paths with query strings", () => {
      expect(sanitizeNextPath("/dashboard/bookings?tab=upcoming")).toBe(
        "/dashboard/bookings?tab=upcoming",
      );
    });

    it("blocks protocol-relative, external, backslash, and control-char open redirects", () => {
      expect(sanitizeNextPath("//evil.com")).toBe("/dashboard");
      expect(sanitizeNextPath("https://evil.com/phish")).toBe("/dashboard");
      expect(sanitizeNextPath("/\\evil.com")).toBe("/dashboard");
      expect(sanitizeNextPath("/dashboard\r\nSet-Cookie: a=1")).toBe("/dashboard");
      expect(sanitizeNextPath(null)).toBe("/dashboard");
      expect(sanitizeNextPath("")).toBe("/dashboard");
    });
  });

  describe("getBrowserAuthCallbackUrl", () => {
    it("uses browser origin and preserves sanitized non-default next param", () => {
      expect(
        getBrowserAuthCallbackUrl({
          windowOrigin: "https://app.example.com",
          nextPath: "/dashboard/bookings",
        }),
      ).toBe("https://app.example.com/auth/callback?next=%2Fdashboard%2Fbookings");
    });

    it("omits next param when targeting default /dashboard or an unsafe external URL", () => {
      expect(
        getBrowserAuthCallbackUrl({
          windowOrigin: "https://preview-123.vercel.app",
          nextPath: "//attacker.example",
        }),
      ).toBe("https://preview-123.vercel.app/auth/callback");
    });

    it("falls back to NEXT_PUBLIC_SITE_URL and NEXT_PUBLIC_VERCEL_URL when window origin is absent", () => {
      expect(
        getBrowserAuthCallbackUrl({
          windowOrigin: null,
          siteUrl: "https://prod.example.com/",
        }),
      ).toBe("https://prod.example.com/auth/callback");

      expect(
        getBrowserAuthCallbackUrl({
          windowOrigin: "http://0.0.0.0:3000",
          siteUrl: "",
          vercelUrl: "my-app-preview.vercel.app",
        }),
      ).toBe("https://my-app-preview.vercel.app/auth/callback");

      expect(
        getBrowserAuthCallbackUrl({
          windowOrigin: "not-a-valid-url",
          siteUrl: "",
          vercelUrl: "",
        }),
      ).toBe("http://localhost:3000/auth/callback");
    });
  });

  describe("resolvePublicOrigin", () => {
    it("resolves first hop of x-forwarded-host and x-forwarded-proto even when NODE_ENV is development", () => {
      const request = new Request("http://localhost:3000/auth/callback?code=abc", {
        headers: {
          "x-forwarded-host": "app.example.com, internal.proxy",
          "x-forwarded-proto": "https, http",
        },
      });

      expect(resolvePublicOrigin(request, { nodeEnv: "development" })).toBe(
        "https://app.example.com",
      );
    });

    it("defaults to https for non-loopback x-forwarded-host without x-forwarded-proto", () => {
      const request = new Request("http://localhost:3000/auth/callback", {
        headers: {
          "x-forwarded-host": "app.example.com",
        },
      });

      expect(resolvePublicOrigin(request, { nodeEnv: "production" })).toBe(
        "https://app.example.com",
      );
    });

    it("uses http protocol when x-forwarded-host is localhost", () => {
      const request = new Request("http://0.0.0.0:3000/auth/callback", {
        headers: {
          "x-forwarded-host": "localhost:3000",
        },
      });

      expect(resolvePublicOrigin(request, { nodeEnv: "development" })).toBe(
        "http://localhost:3000",
      );
    });

    it("falls back to configured production site URL when behind a proxy without x-forwarded-host", () => {
      const request = new Request("http://localhost:3000/auth/callback?code=abc");

      expect(
        resolvePublicOrigin(request, {
          nodeEnv: "production",
          siteUrl: "https://app.example.com/",
        }),
      ).toBe("https://app.example.com");
    });

    it("ignores malformed x-forwarded-host headers containing paths or schemes", () => {
      const request = new Request("https://safe.example.com/auth/callback", {
        headers: {
          "x-forwarded-host": "evil.com/path?x=1",
        },
      });

      expect(resolvePublicOrigin(request, { nodeEnv: "production" })).toBe(
        "https://safe.example.com",
      );
    });
  });
});
