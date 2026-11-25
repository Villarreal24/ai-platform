import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { expect, test as base } from "@playwright/test";

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
}

type Product = Record<string, unknown> & { id: string };

const test = base.extend<{ catalog: { products: Product[]; attempts: Array<string | undefined> } }>({
  catalog: async ({ context }, runTest) => {
    test.skip(!process.env.B03_MOCK_PORT, "Requires an isolated local API and auth mock");
    const products: Product[] = [];
    const attempts: Array<string | undefined> = [];
    const receipts = new Map<string, Product>();
    const user = { id: "e2e-owner", aud: "authenticated", role: "authenticated", email: "owner@example.com", app_metadata: {}, user_metadata: {} };
    const session = { access_token: "mock-token", refresh_token: "mock-refresh", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
    const server = createServer(async (req, res) => {
      const path = req.url ?? "";
      if (path.startsWith("/auth/v1/user")) return sendJson(res, 200, user);
      if (path === "/workspaces/me") return sendJson(res, 200, { ok: true, data: { id: "ws", name: "Business", role: "owner", currency: "MXN", timezone: "America/Mexico_City", locale: "es-MX" } });
      if (path === "/products/" && req.method === "GET") return sendJson(res, 200, { ok: true, data: products });
      if (path === "/products/" && req.method === "POST") {
        const key = req.headers["idempotency-key"];
        attempts.push(typeof key === "string" ? key : undefined);
        const payload = await body(req);
        if (typeof key !== "string" || !key.trim()) {
          return sendJson(res, 422, { ok: false, error: { code: "validation_error", message: "Idempotency-Key is required" } });
        }
        const replay = receipts.get(key);
        if (replay) return sendJson(res, 201, { ok: true, data: replay });

        const id = `11111111-1111-4111-8111-${String(products.length + 1).padStart(12, "0")}`;
        const created = { ...payload, id, workspace_id: "ws" };
        products.push(created);
        receipts.set(key, { ...created });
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
      await runTest({ products, attempts });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
});

test("owner creates, edits, and deactivates a product", async ({ catalog, page }) => {
  await page.goto("/dashboard/products");
  await expect(page.getByRole("heading", { name: "Product Catalog" })).toBeVisible();
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByLabel("Name").fill("Hair oil");
  await page.getByLabel("Price").fill("25");
  await page.getByRole("button", { name: "Create product" }).click();
  await expect(page.getByText("Hair oil")).toBeVisible();
  expect(catalog.products).toHaveLength(1);
  await page.getByRole("button", { name: "Actions for Hair oil" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await page.getByLabel("Price").fill("30");
  await page.getByRole("button", { name: "Save product" }).click();
  await expect(page.getByText(/30\.00 MXN/)).toBeVisible();
  await page.getByRole("button", { name: "Actions for Hair oil" }).click();
  await page.getByRole("menuitem", { name: "Deactivate" }).click();
  await expect(page.getByText(/Inactive/)).toBeVisible();
});

test("the isolated create mock rejects a missing idempotency key without saving", async ({ catalog, request }) => {
  const response = await request.post(`http://localhost:${process.env.B03_MOCK_PORT}/products/`, {
    data: { name: "Hair oil", price: 25, currency: "MXN" },
  });
  expect(response.status()).toBe(422);
  expect(await response.json()).toMatchObject({ ok: false, error: { code: "validation_error" } });
  expect(catalog.products).toHaveLength(0);
});

test("creation retry replays the saved product without a duplicate", async ({ catalog, page }) => {
  const createUrl = /\/api\/products$/;
  // Let the API commit the first request, but drop its response before the browser receives it.
  await page.route(createUrl, async (route) => {
    const response = await route.fetch({ maxRetries: 0 });
    expect(response.status()).toBe(201);
    await route.abort("failed");
  }, { times: 1 });

  await page.goto("/dashboard/products");
  await page.getByRole("button", { name: "Add product" }).click();
  await page.getByLabel("Name").fill("Hair oil");
  await page.getByLabel("Price").fill("25");
  const create = page.getByRole("button", { name: "Create product" });
  await create.click();
  await expect(page.getByText("Network error while saving product.")).toBeVisible();
  expect(catalog.products).toHaveLength(1);
  const createdId = catalog.products[0].id;

  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(create).toBeDisabled();
  await expect(page.getByLabel("Name")).toHaveValue("Hair oil");
  expect(catalog.attempts).toHaveLength(1);

  const replay = page.waitForResponse((response) =>
    createUrl.test(response.url()) && response.request().method() === "POST");
  await page.getByRole("button", { name: "Recover previous creation" }).click();
  const response = await replay;
  expect(response.status()).toBe(201);
  expect(catalog.attempts).toHaveLength(2);
  expect(catalog.attempts[0]).toMatch(/\S/);
  expect(catalog.attempts[1]).toBe(catalog.attempts[0]);
  expect(await response.json()).toMatchObject({ ok: true, data: { id: createdId } });
  expect(catalog.products).toHaveLength(1);
  await page.reload();
  await expect(page.getByText("Hair oil", { exact: true })).toHaveCount(1);
});
