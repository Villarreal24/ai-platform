import "server-only";
import { apiFetch, type ApiResponse } from "@/shared/api/client";
import { mapApiServiceToService, type ServiceDto } from "./mappers";
import type { Service } from "@/shared/types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATUS_BY_ERROR_CODE: Record<string, number> = {
  UNAUTHENTICATED: 401,
  unauthorized: 401,
  insufficient_workspace_role: 403,
  forbidden: 403,
  workspace_not_provisioned: 403,
  workspace_inactive: 402,
  service_not_found: 404,
  not_found: 404,
  service_name_conflict: 409,
  service_retired: 409,
  service_unavailable: 409,
  conflict: 409,
  validation_error: 422,
};

export function statusFromErrorCode(code?: string): number {
  if (!code) return 400;
  if (code in STATUS_BY_ERROR_CODE) {
    return STATUS_BY_ERROR_CODE[code];
  }
  if (code.startsWith("HTTP_")) {
    const parsed = Number(code.slice(5));
    if (Number.isInteger(parsed) && parsed >= 400 && parsed <= 599) {
      return parsed;
    }
  }
  return 400;
}

export function isValidServiceId(serviceId: string): boolean {
  return UUID_REGEX.test(serviceId);
}

export function invalidServiceIdResponse(): Response {
  const body: ApiResponse<never> = {
    ok: false,
    error: { code: "validation_error", message: "Invalid service identifier" },
  };
  return Response.json(body, { status: 422 });
}

async function runUpstreamRequest<T>(
  operation: () => Promise<ApiResponse<T>>,
): Promise<
  { ok: true; payload: ApiResponse<T> } | { ok: false; response: Response }
> {
  try {
    const payload = await operation();
    if (!payload.ok || !payload.data) {
      return {
        ok: false,
        response: Response.json(
          { ok: false, error: payload.error } satisfies ApiResponse<never>,
          { status: statusFromErrorCode(payload.error?.code) },
        ),
      };
    }
    return { ok: true, payload };
  } catch (err) {
    console.warn("[services-bff] Upstream service API request failed", err);
    return {
      ok: false,
      response: Response.json(
        {
          ok: false,
          error: {
            code: "upstream_unavailable",
            message: "Service catalog API unavailable",
          },
        } satisfies ApiResponse<never>,
        { status: 502 },
      ),
    };
  }
}

export async function forwardServiceList(
  includeRetired: boolean,
): Promise<Response> {
  const path = includeRetired ? "/services/?include_retired=true" : "/services/";
  const result = await runUpstreamRequest(() => apiFetch<ServiceDto[]>(path));
  if (!result.ok) {
    return result.response;
  }
  return Response.json({
    ok: true,
    data: result.payload.data!.map(mapApiServiceToService),
    meta: result.payload.meta,
  } satisfies ApiResponse<Service[]>);
}

export async function forwardServiceMutation(
  path: string,
  method: "POST" | "PATCH",
  payload?: unknown,
  successStatus = 200,
): Promise<Response> {
  const result = await runUpstreamRequest(() =>
    apiFetch<ServiceDto>(path, {
      method,
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
    }),
  );
  if (!result.ok) {
    return result.response;
  }
  return Response.json(
    {
      ok: true,
      data: mapApiServiceToService(result.payload.data!),
    } satisfies ApiResponse<Service>,
    { status: successStatus },
  );
}
