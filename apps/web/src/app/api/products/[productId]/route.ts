import type { ApiResponse } from "@/shared/api/client";
import { forwardProductMutation } from "@/shared/services/product-bff";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ productId: string }> },
): Promise<Response> {
  const { productId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId)) {
    return Response.json(
      { ok: false, error: { code: "validation_error", message: "Invalid product identifier" } } satisfies ApiResponse<never>,
      { status: 422 },
    );
  }
  try {
    const payload: unknown = await request.json();
    return forwardProductMutation(`/products/${productId}`, "PATCH", payload);
  } catch {
    return Response.json(
      { ok: false, error: { code: "validation_error", message: "Invalid JSON request body" } } satisfies ApiResponse<never>,
      { status: 400 },
    );
  }
}
