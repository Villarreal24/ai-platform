import { describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/shared/api/client";
import { forwardProductMutation } from "./product-bff";
import { POST } from "@/app/api/products/route";
import { PATCH } from "@/app/api/products/[productId]/route";

vi.mock("@/shared/api/client", () => ({ apiFetch: vi.fn() }));

describe("product BFF", () => {
  it.each(["created_at", "updated_at"])("rejects invalid %s types", async (field) => {
    vi.mocked(apiFetch).mockResolvedValueOnce({
      ok: true,
      data: {
        id: "p", workspace_id: "w", name: "Oil", description: null,
        price: 3, currency: "MXN", is_active: true, [field]: { invalid: true },
      } as unknown as import("@/shared/types/product").Product,
    });
    const response = await forwardProductMutation("/products/", "POST", { name: "Oil" }, "key");
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ error: { code: "upstream_invalid_response" } });
  });
  it("rejects malformed truthy upstream product data for create and update", async () => {
    for (const method of ["POST", "PATCH"] as const) {
      vi.mocked(apiFetch).mockResolvedValueOnce({
        ok: true,
        data: { id: "p" } as unknown as import("@/shared/types/product").Product,
      });
      const response = await forwardProductMutation("/products/", method, { name: "Oil" }, "key");
      expect(response.status).toBe(502);
      expect(await response.json()).toMatchObject({ ok: false, error: { code: "upstream_invalid_response" } });
    }
  });
  it("returns structured errors for malformed product data through both routes", async () => {
    for (let i = 0; i < 2; i += 1) {
      vi.mocked(apiFetch).mockResolvedValueOnce({
        ok: true,
        data: { id: "bad" } as unknown as import("@/shared/types/product").Product,
      });
    }
    const post = await POST(new Request("http://local/api/products", {
      method: "POST", headers: { "Idempotency-Key": "k" }, body: '{"name":"Oil"}',
    }));
    const id = "11111111-1111-4111-8111-111111111111";
    const patch = await PATCH(new Request(`http://local/api/products/${id}`, {
      method: "PATCH", body: '{"name":"Oil"}',
    }), { params: Promise.resolve({ productId: id }) });
    for (const response of [post, patch]) {
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({
        ok: false, error: { code: "upstream_invalid_response", message: "Invalid product catalog response" },
      });
    }
  });
  it("rejects a truthy non-boolean success flag through both routes", async () => {
    const upstream = {
      ok: "true",
      data: { id: "p", workspace_id: "w", name: "Oil", description: null, price: 2, currency: "MXN", is_active: true },
    } as unknown as Awaited<ReturnType<typeof apiFetch>>;
    vi.mocked(apiFetch).mockResolvedValueOnce(upstream).mockResolvedValueOnce(upstream);
    const id = "11111111-1111-4111-8111-111111111111";
    const responses = await Promise.all([
      POST(new Request("http://local/api/products", {
        method: "POST", headers: { "Idempotency-Key": "k" }, body: '{"name":"Oil"}',
      })),
      PATCH(new Request(`http://local/api/products/${id}`, {
        method: "PATCH", body: '{"name":"Oil"}',
      }), { params: Promise.resolve({ productId: id }) }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({
        ok: false, error: { code: "upstream_invalid_response", message: "Invalid product catalog response" },
      });
    }
  });
  it.each([null, {}, { code: "x" }, { message: "x" }, { code: 1, message: "x" }, { code: "x", message: 1 }, "error", []])("rejects malformed error %s on both mutation paths", async (error) => {
    for (const method of ["POST", "PATCH"] as const) {
      vi.mocked(apiFetch).mockResolvedValueOnce({ ok: false, error } as unknown as Awaited<ReturnType<typeof apiFetch>>);
      const response = await forwardProductMutation("/products/", method, {});
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ ok: false, error: { code: "upstream_invalid_response", message: "Invalid product catalog response" } });
    }
  });

  it("returns a structured upstream error when a successful response has no data", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ ok: true });
    const response = await forwardProductMutation("/products/", "POST", { name: "Oil" }, "key");
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({
      ok: false, error: { code: "upstream_invalid_response" },
    });
  });
  it("forwards the create key and maps idempotency conflicts", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({
      ok: false, error: { code: "idempotency_key_conflict", message: "Key already used." },
    });
    const response = await forwardProductMutation("/products/", "POST", { name: "Oil" }, "retry-key");
    expect(response.status).toBe(409);
    expect(apiFetch).toHaveBeenCalledWith("/products/", {
      method: "POST", body: '{"name":"Oil"}', headers: { "Idempotency-Key": "retry-key" },
    });
  });

  it("passes the request idempotency key through the create route", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({
      ok: true,
      data: { id: "p", workspace_id: "w", name: "Oil", description: null, price: 2, currency: "MXN", is_active: true },
    });
    const response = await POST(new Request("http://local/api/products", {
      method: "POST", headers: { "Idempotency-Key": "route-key" }, body: '{"name":"Oil"}',
    }));
    expect(response.status).toBe(201);
    expect(apiFetch).toHaveBeenCalledWith("/products/", {
      method: "POST", body: '{"name":"Oil"}', headers: { "Idempotency-Key": "route-key" },
    });
  });
  it("forwards creation and preserves the upstream product", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({
      ok: true,
      data: { id: "p", workspace_id: "w", name: "Oil", description: null, price: 2, currency: "MXN", is_active: true },
    });
    const result = await forwardProductMutation("/products/", "POST", { name: "Oil" });
    expect(result.status).toBe(201);
    expect((await result.json()).data.name).toBe("Oil");
    expect(apiFetch).toHaveBeenCalledWith("/products/", { method: "POST", body: '{"name":"Oil"}' });
  });

  it("preserves not-found and reports upstream outages", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({ ok: false, error: { code: "product_not_found", message: "Not found" } });
    const missing = await forwardProductMutation("/products/id", "PATCH", { is_active: false });
    expect(missing.status).toBe(404);
    vi.spyOn(console, "warn").mockImplementationOnce(() => {});
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("offline"));
    const unavailable = await forwardProductMutation("/products/id", "PATCH", { is_active: false });
    expect(unavailable.status).toBe(502);
    expect((await unavailable.json()).error.code).toBe("upstream_unavailable");
  });
  it("preserves role denials for mutations", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({
      ok: false, error: { code: "insufficient_workspace_role", message: "Owner or admin required." },
    });
    const response = await forwardProductMutation("/products/id", "PATCH", { is_active: false });
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("insufficient_workspace_role");
  });

  it("rejects invalid JSON and identifiers before forwarding", async () => {
    vi.clearAllMocks();
    const invalidJson = await POST(new Request("http://local/api/products", { method: "POST", body: "{" }));
    expect(invalidJson.status).toBe(400);
    const invalidId = await PATCH(
      new Request("http://local/api/products/bad", { method: "PATCH", body: "{}" }),
      { params: Promise.resolve({ productId: "bad" }) },
    );
    expect(invalidId.status).toBe(422);
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
