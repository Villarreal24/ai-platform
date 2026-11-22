import type { Product } from "@/shared/types/product";

type MutationResult =
  | { ok: true }
  | { ok: false; message: string; uncertain?: true };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isProduct(value: unknown): value is Product {
  return isRecord(value)
    && typeof value.id === "string"
    && typeof value.workspace_id === "string"
    && typeof value.name === "string"
    && (typeof value.description === "string" || value.description === null)
    && typeof value.price === "number" && Number.isFinite(value.price)
    && typeof value.currency === "string"
    && typeof value.is_active === "boolean"
    && (value.created_at === undefined || value.created_at === null || typeof value.created_at === "string")
    && (value.updated_at === undefined || value.updated_at === null || typeof value.updated_at === "string");
}

export function isProductList(value: unknown): value is Product[] {
  return Array.isArray(value) && value.every(isProduct);
}

export async function mutateProduct(
  path: string, method: "POST" | "PATCH", body: string, key?: string,
): Promise<MutationResult> {
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
    body,
  });
  let result: unknown;
  try {
    result = await response.json();
  } catch (error) {
    if (method !== "POST") throw error;
    return {
      ok: false,
      uncertain: true,
      message: "Product creation may have been saved. Check the catalog or retry with the same details.",
    };
  }
  if (response.ok && isRecord(result) && result.ok === true && isProduct(result.data)) {
    return { ok: true };
  }
  const error = isRecord(result) && isRecord(result.error) ? result.error : null;
  return {
    ok: false,
    message: error && typeof error.message === "string" ? error.message : "Unable to save product.",
  };
}
