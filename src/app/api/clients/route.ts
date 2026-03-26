import { demoWorkspaceId } from "@/utils/supabase/config";
import {
  badRequestResponse,
  forbiddenResponse,
  internalErrorResponse,
  successResponse,
} from "./_lib/http";
import { fetchClientsByWorkspace } from "./_lib/service";
import { parseWorkspaceIdFromRequest } from "./_lib/validators";

export async function GET(request: Request) {
  try {
    const { workspaceId: requestedWorkspaceId, error: workspaceValidationError } =
      parseWorkspaceIdFromRequest(request);

    if (workspaceValidationError) {
      return badRequestResponse(workspaceValidationError);
    }

    const effectiveWorkspaceId = requestedWorkspaceId ?? demoWorkspaceId;

    if (effectiveWorkspaceId !== demoWorkspaceId) {
      return forbiddenResponse("Only Demo Workspace is available in this environment");
    }

    const { data, errorMessage } = await fetchClientsByWorkspace(effectiveWorkspaceId);

    if (errorMessage) {
      return internalErrorResponse("Failed to fetch clients");
    }

    return successResponse(effectiveWorkspaceId, data ?? []);
  } catch {
    return internalErrorResponse("Unexpected server error while fetching clients");
  }
}
