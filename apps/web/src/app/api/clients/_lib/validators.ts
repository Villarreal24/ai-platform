const UUID_V4_OR_V1_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseWorkspaceIdFromRequest(request: Request): {
  workspaceId?: string;
  error?: string;
} {
  const url = new URL(request.url);
  const workspaceId = url.searchParams.get("workspaceId");

  if (!workspaceId) {
    return {};
  }

  if (!UUID_V4_OR_V1_REGEX.test(workspaceId)) {
    return { error: "Invalid workspaceId format. Expected UUID." };
  }

  return { workspaceId };
}
