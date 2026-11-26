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

    it("blocks protocol-relative, external, backslash, control-char, and auth-loop redirects", () => {
      expect(sanitizeNextPath("//evil.com")).toBe("/dashboard");
      expect(sanitizeNextPath("https://evil.com/phish")).toBe("/dashboard");
      expect(sanitizeNextPath("/\\evil.com")).toBe("/dashboard");
      expect(sanitizeNextPath("/dashboard\r\nSet-Cookie: a=1")).toBe("/dashboard");
      expect(sanitizeNextPath("/auth/callback?next=/dashboard")).toBe("/dashboard");
      expect(sanitizeNextPath("/login?error=auth_callback_failed")).toBe("/dashboard");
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

    it("falls back to case-insensitive NEXT_PUBLIC_SITE_URL, NEXT_PUBLIC_VERCEL_URL, and localhost", () => {
      expect(
        getBrowserAuthCallbackUrl({
          windowOrigin: null,
          siteUrl: "HTTPS://prod.example.com/",
        }),
      ).toBe("https://prod.example.com/auth/callback");

      expect(
        getBrowserAuthCallbackUrl({
          windowOrigin: "http://0.0.0.0:3000",
          siteUrl: "javascript:alert(1)",
          vercelUrl: "my-app-preview.vercel.app",
        }),
      ).toBe("https://my-app-preview.vercel.app/auth/callback");

      expect(
        getBrowserAuthCallbackUrl({
          windowOrigin: "not-a-valid-url",
          siteUrl: "http://[::1:bad",
          vercelUrl: "",
        }),
      ).toBe("http://localhost:3000/auth/callback");
    });
  });

  describe("resolvePublicOrigin", () => {
    it("ignores x-forwarded-host in development and preserves local request origin", () => {
      const request = new Request("http://localhost:3000/auth/callback?code=abc", {
        headers: {
          "x-forwarded-host": "evil.example",
          "x-forwarded-proto": "https",
        },
      });

      expect(
        resolvePublicOrigin(request, {
          nodeEnv: "development",
          siteUrl: "https://app.example.com",
        }),
      ).toBe("http://localhost:3000");
    });

    it("accepts x-forwarded-host only when it matches configured trusted hosts and pins https", () => {
      const request = new Request("http://localhost:3000/auth/callback?code=abc", {
        headers: {
          "x-forwarded-host": "app.example.com, internal.proxy",
          "x-forwarded-proto": "http",
        },
      });

      expect(
        resolvePublicOrigin(request, {
          nodeEnv: "production",
          siteUrl: "https://app.example.com",
        }),
      ).toBe("https://app.example.com");
    });

    it("rejects spoofed x-forwarded-host and forged Host header in production", () => {
      const request = new Request("https://attacker.example/auth/callback?code=abc", {
        headers: {
          "x-forwarded-host": "evil.example, app.example.com",
        },
      });

      expect(
        resolvePublicOrigin(request, {
          nodeEnv: "production",
          siteUrl: "https://app.example.com",
        }),
      ).toBe("https://app.example.com");
    });

    it("fails closed in production when no canonical site or vercel origin is configured", () => {
      const request = new Request("https://attacker.example/auth/callback");

      expect(() =>
        resolvePublicOrigin(request, {
          nodeEnv: "production",
          siteUrl: "",
          vercelUrl: "",
          vercelBranchUrl: "",
          vercelProductionUrl: "",
        }),
      ).toThrow(
        "Missing required environment variable: NEXT_PUBLIC_SITE_URL or NEXT_PUBLIC_VERCEL_URL",
      );
    });

    it("rejects malformed or out-of-range-port x-forwarded-host headers without throwing", () => {
      for (const badHost of [
        "example.com:99999",
        "..",
        "evil.com/path?x=1",
        "user@app.example.com",
      ]) {
        const request = new Request("https://safe.example.com/auth/callback", {
          headers: { "x-forwarded-host": badHost },
        });
        expect(
          resolvePublicOrigin(request, {
            nodeEnv: "production",
            siteUrl: "https://safe.example.com",
          }),
        ).toBe("https://safe.example.com");
      }
    });

    it("falls back to canonical site or vercel URL for IPv4/IPv6 loopback requests in production", () => {
      const ipv6Request = new Request("http://[::1]:3000/auth/callback?code=abc");

      expect(
        resolvePublicOrigin(ipv6Request, {
          nodeEnv: "production",
          siteUrl: "",
          vercelUrl: "my-preview.vercel.app",
        }),
      ).toBe("https://my-preview.vercel.app");

      const loopbackForwarded = new Request("http://localhost:3000/auth/callback", {
        headers: { "x-forwarded-host": "localhost:3000" },
      });
      expect(
        resolvePublicOrigin(loopbackForwarded, {
          nodeEnv: "production",
          siteUrl: "http://localhost:3000",
        }),
      ).toBe("http://localhost:3000");
    });
  });
});
