import type { ApiResponse } from "@/shared/api/client";
import {
  forwardServiceMutation,
  invalidServiceIdResponse,
  isValidServiceId,
} from "@/shared/services/service-bff";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ serviceId: string }> },
): Promise<Response> {
  const { serviceId } = await context.params;
  if (!isValidServiceId(serviceId)) {
    return invalidServiceIdResponse();
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json(
      {
        ok: false,
        error: { code: "validation_error", message: "Invalid JSON request body" },
      } satisfies ApiResponse<never>,
      { status: 400 },
    );
  }
  return forwardServiceMutation(`/services/${serviceId}`, "PATCH", payload, 200);
}
