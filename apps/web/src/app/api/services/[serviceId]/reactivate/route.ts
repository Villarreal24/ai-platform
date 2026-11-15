import {
  forwardServiceMutation,
  invalidServiceIdResponse,
  isValidServiceId,
} from "@/shared/services/service-bff";

export async function POST(
  _request: Request,
  context: { params: Promise<{ serviceId: string }> },
): Promise<Response> {
  const { serviceId } = await context.params;
  if (!isValidServiceId(serviceId)) {
    return invalidServiceIdResponse();
  }
  return forwardServiceMutation(
    `/services/${serviceId}/reactivate`,
    "POST",
    undefined,
    200,
  );
}
