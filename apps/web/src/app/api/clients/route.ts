import { createClient } from "@/utils/supabase/server";
import {
  badRequestResponse,
  internalErrorResponse,
  successResponse,
} from "./_lib/http";
import { fetchClientsByWorkspace } from "./_lib/service";
import { parseWorkspaceIdFromRequest } from "./_lib/validators";

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    const {
      workspaceId: requestedWorkspaceId,
      error: workspaceValidationError,
    } = parseWorkspaceIdFromRequest(request);

    if (workspaceValidationError) {
      return badRequestResponse(workspaceValidationError);
    }

    let targetWorkspaceId = requestedWorkspaceId;

    if (!targetWorkspaceId && user) {
      const { data: member } = await supabase
        .from("workspace_members")
        .select("workspace_id")
        .eq("user_id", user.id)
        .limit(1)
        .single();
      targetWorkspaceId = member?.workspace_id;
    }

    if (!targetWorkspaceId) {
      return successResponse("", []);
    }

    const { data, errorMessage } =
      await fetchClientsByWorkspace(targetWorkspaceId);

    if (errorMessage) {
      return internalErrorResponse("Failed to fetch clients");
    }

    return successResponse(targetWorkspaceId, data ?? []);
  } catch {
    return internalErrorResponse(
      "Unexpected server error while fetching clients",
    );
  }
}
