import type { ApiResponse } from "@/shared/api/client";
import {
  forwardServiceList,
  forwardServiceMutation,
} from "@/shared/services/service-bff";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const includeRetired = url.searchParams.get("include_retired") === "true";
  return forwardServiceList(includeRetired);
}

export async function POST(request: Request): Promise<Response> {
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
  return forwardServiceMutation("/services/", "POST", payload, 201);
}
