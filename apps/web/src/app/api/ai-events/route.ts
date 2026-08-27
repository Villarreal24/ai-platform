import { demoWorkspaceId } from "@/utils/supabase/config";
import {
  badRequestResponse,
  forbiddenResponse,
  internalErrorResponse,
  successResponse,
} from "./_lib/http";
import { fetchAIEventsByWorkspace } from "./_lib/service";
import { parseWorkspaceIdFromRequest } from "./_lib/validators";

export async function GET(request: Request) {
  try {
    const {
      workspaceId: requestedWorkspaceId,
      error: workspaceValidationError,
    } = parseWorkspaceIdFromRequest(request);

    if (workspaceValidationError) {
      return badRequestResponse(workspaceValidationError);
    }

    const effectiveWorkspaceId = requestedWorkspaceId ?? demoWorkspaceId;

    if (effectiveWorkspaceId !== demoWorkspaceId) {
      return forbiddenResponse(
        "Only Demo Workspace is available in this environment",
      );
    }

    const { data, errorMessage } =
      await fetchAIEventsByWorkspace(effectiveWorkspaceId);

    if (errorMessage) {
      return internalErrorResponse(`Failed to fetch AI events: ${errorMessage}`);
    }

    return successResponse(effectiveWorkspaceId, data ?? []);
  } catch (error) {
    console.error("[AI Events API] Unexpected error:", error);
    return internalErrorResponse(
      "Unexpected server error while fetching AI events",
    );
  }
}