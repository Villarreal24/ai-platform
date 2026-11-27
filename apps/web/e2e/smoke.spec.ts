import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { test, expect } from "@playwright/test";

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  origin?: string,
): void {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] =
      "apikey, authorization, content-type, x-client-info, x-supabase-api-version";
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function resolveAuthCookieName(supabaseUrl: string): string {
  const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
  return `sb-${projectRef}-auth-token`;
}

function buildMockSessionCookie(user: {
  id: string;
  aud: string;
  role: string;
  email: string;
  app_metadata: Record<string, unknown>;
  user_metadata: Record<string, unknown>;
}): string {
  const session = {
    access_token: "smoke-mock-access-token",
    refresh_token: "smoke-mock-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user,
  };
  return `base64-${Buffer.from(JSON.stringify(session), "utf8").toString("base64url")}`;
}

test.describe("Platform Auth & Navigation Smoke Suite", () => {
  test("redirects unauthenticated root navigation to login with next param", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
    await expect(
      page.getByRole("button", { name: /continue with google/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /send magic link/i }),
    ).toBeVisible();
  });

  test("redirects unauthenticated /dashboard access to login preserving target path", async ({
    page,
  }) => {
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);
    await expect(page.getByLabel(/email address/i)).toBeVisible();

    await page.goto("/dashboard/bookings", { waitUntil: "domcontentloaded" });
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fbookings/);
    await expect(page.getByLabel(/email address/i)).toBeVisible();
  });

  test("renders callback error alert on login page when redirected with error code", async ({
    page,
  }) => {
    await page.goto("/login?error=auth_callback_failed", {
      waitUntil: "domcontentloaded",
    });
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: /sign-in link or session expired/i }),
    ).toBeVisible();
  });

  test("supports sign-in and renders authenticated user name in TopBar", async ({
    context,
    page,
  }) => {
    const mockPort = process.env.SMOKE_AUTH_MOCK_PORT;
    const configuredSupabaseUrl =
      process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://mock.supabase.co";
    const isLocalMockUrl =
      Boolean(mockPort) &&
      (configuredSupabaseUrl === `http://localhost:${mockPort}` ||
        configuredSupabaseUrl === `http://127.0.0.1:${mockPort}`);
    test.skip(
      !isLocalMockUrl,
      "Requires an isolated local API and auth mock (SMOKE_AUTH_MOCK_PORT + matching NEXT_PUBLIC_SUPABASE_URL)",
    );
    const authCookieName = resolveAuthCookieName(configuredSupabaseUrl);
    const baseHostname = new URL(
      process.env.PLAYWRIGHT_TEST_BASE_URL ?? "http://localhost:3000",
    ).hostname;

    const user = {
      id: "u-smoke-1",
      aud: "authenticated",
      role: "authenticated",
      email: "owner@example.com",
      app_metadata: { provider: "email" },
      user_metadata: { full_name: "Pilot Owner" },
    };

    const server = createServer((req: IncomingMessage, res: ServerResponse) => {
      const origin = req.headers.origin ?? "http://localhost:3000";
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Headers":
            "apikey, authorization, content-type, x-client-info, x-supabase-api-version",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        });
        res.end();
        return;
      }

      const path = req.url ?? "/";
      if (path.startsWith("/auth/v1/otp") && req.method === "POST") {
        sendJson(res, 200, {}, origin);
        return;
      }
      if (path.startsWith("/auth/v1/user") && req.method === "GET") {
        sendJson(res, 200, user, origin);
        return;
      }
      if (
        path === "/bookings/" ||
        path === "/clients/" ||
        path === "/payments/" ||
        path === "/ai-events/"
      ) {
        sendJson(res, 200, { ok: true, data: [] });
        return;
      }
      sendJson(
        res,
        404,
        {
          ok: false,
          error: { code: "not_found", message: "Not found" },
        },
        origin,
      );
    });

    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(Number(mockPort), () => resolve());
    });

    try {
      // 1. Signed-out visit to /dashboard redirects to /login
      await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/login\?next=%2Fdashboard/);

      // 2. Magic link sign-in request succeeds on /login
      await page.getByLabel(/email address/i).fill(user.email);
      await page.getByRole("button", { name: /send magic link/i }).click();
      await expect(
        page.getByRole("heading", { name: /check your email/i }),
      ).toBeVisible();

      // 3. Authenticated session loads /dashboard and displays user name in TopBar
      await context.addCookies([
        {
          name: authCookieName,
          value: buildMockSessionCookie(user),
          domain: baseHostname,
          path: "/",
        },
      ]);

      await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/dashboard$/);
      await expect(page.locator("nav")).toBeVisible();

      const profileButton = page.getByRole("button", {
        name: /user profile menu/i,
      });
      await expect(profileButton).toBeVisible();
      await expect(profileButton).toHaveText("PO");
      await profileButton.click();

      await expect(page.getByText("Pilot Owner")).toBeVisible();
      await expect(page.getByText("owner@example.com")).toBeVisible();
      await expect(page.getByText(/demo user/i)).not.toBeVisible();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
