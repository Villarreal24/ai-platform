import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { expect, test } from "@playwright/test";

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
}

test("owner creates, edits, and deactivates a product", async ({ context, page }) => {
  test.skip(!process.env.B03_MOCK_PORT, "Requires an isolated local API and auth mock");
  const products: Record<string, unknown>[] = [];
  const user = { id: "e2e-owner", aud: "authenticated", role: "authenticated", email: "owner@example.com", app_metadata: {}, user_metadata: {} };
  const session = { access_token: "mock-token", refresh_token: "mock-refresh", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
  const server = createServer(async (req, res) => {
    const path = req.url ?? "";
    if (path.startsWith("/auth/v1/user")) return sendJson(res, 200, user);
    if (path === "/workspaces/me") return sendJson(res, 200, { ok: true, data: { id: "ws", name: "Business", role: "owner", currency: "MXN", timezone: "America/Mexico_City", locale: "es-MX" } });
    if (path === "/products/" && req.method === "GET") return sendJson(res, 200, { ok: true, data: products });
    if (path === "/products/" && req.method === "POST") {
      const created = { ...(await body(req)), id: "11111111-1111-4111-8111-111111111111", workspace_id: "ws" };
      products.push(created);
      return sendJson(res, 201, { ok: true, data: created });
    }
    if (path.startsWith("/products/") && req.method === "PATCH") {
      Object.assign(products[0], await body(req));
      return sendJson(res, 200, { ok: true, data: products[0] });
    }
    return sendJson(res, 404, { ok: false, error: { code: "not_found", message: "Not found" } });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(Number(process.env.B03_MOCK_PORT ?? 8000), () => resolve());
  });
  try {
    await context.addCookies([{ name: "sb-localhost-auth-token", value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`, domain: "localhost", path: "/" }]);
    await page.goto("/dashboard/products");
    await expect(page.getByRole("heading", { name: "Product Catalog" })).toBeVisible();
    await page.getByRole("button", { name: "Add product" }).click();
    await page.getByLabel("Name").fill("Hair oil");
    await page.getByLabel("Price").fill("25");
    await page.getByRole("button", { name: "Create product" }).click();
    await expect(page.getByText("Hair oil")).toBeVisible();
    await page.getByRole("button", { name: "Actions for Hair oil" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await page.getByLabel("Price").fill("30");
    await page.getByRole("button", { name: "Save product" }).click();
    await expect(page.getByText(/30\.00 MXN/)).toBeVisible();
    await page.getByRole("button", { name: "Actions for Hair oil" }).click();
    await page.getByRole("menuitem", { name: "Deactivate" }).click();
    await expect(page.getByText(/Inactive/)).toBeVisible();
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
