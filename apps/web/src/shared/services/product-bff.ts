import "server-only";

import { apiFetch, type ApiResponse } from "@/shared/api/client";
import { statusFromErrorCode } from "@/shared/services/service-bff";
import { isProduct } from "@/shared/services/product-mutation";
import type { Product } from "@/shared/types/product";

function isErrorPayload(error: unknown): boolean {
  return typeof error === "object" && error !== null && !Array.isArray(error)
    && "code" in error && typeof error.code === "string"
    && "message" in error && typeof error.message === "string";
}

export async function forwardProductMutation(
  path: string,
  method: "POST" | "PATCH",
  payload: unknown,
  idempotencyKey?: string,
): Promise<Response> {
  try {
    const result = await apiFetch<Product>(path, {
      method,
      body: JSON.stringify(payload),
      ...(idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : {}),
    });
    if (typeof result?.ok !== "boolean" || (result.ok ? !isProduct(result.data) : !isErrorPayload(result.error))) {
      console.warn("[products-bff] Upstream returned an invalid response");
      return Response.json(
        { ok: false, error: { code: "upstream_invalid_response", message: "Invalid product catalog response" } } satisfies ApiResponse<never>,
        { status: 502 },
      );
    }
    if (!result.ok || !result.data) {
      const status = result.error?.code === "product_not_found"
        ? 404 : result.error?.code === "idempotency_key_conflict"
          ? 409 : statusFromErrorCode(result.error?.code);
      return Response.json(result, { status });
    }
    return Response.json(result, { status: method === "POST" ? 201 : 200 });
  } catch (error) {
    console.warn("[products-bff] Upstream product API request failed", error);
    return Response.json(
      { ok: false, error: { code: "upstream_unavailable", message: "Product catalog API unavailable" } } satisfies ApiResponse<never>,
      { status: 502 },
    );
  }
}
