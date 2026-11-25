import { test, expect } from "@playwright/test";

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

  test("redirects unauthenticated dashboard access to login preserving target path", async ({
    page,
  }) => {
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
});
