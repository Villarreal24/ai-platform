import type { ApiResponse } from "@/shared/api/client";
import { forwardProductMutation } from "@/shared/services/product-bff";

export async function POST(request: Request): Promise<Response> {
  try {
    const payload: unknown = await request.json();
    return forwardProductMutation(
      "/products/", "POST", payload, request.headers.get("Idempotency-Key") ?? undefined,
    );
  } catch {
    return Response.json(
      { ok: false, error: { code: "validation_error", message: "Invalid JSON request body" } } satisfies ApiResponse<never>,
      { status: 400 },
    );
  }
}
