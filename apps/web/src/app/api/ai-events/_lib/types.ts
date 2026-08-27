import type { AIEventType } from "@/shared/types";

export type AIEventRow = {
  id: string;
  workspace_id: string;
  type: string;
  message: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string | null;
};

export type AIEventsSuccessResponse = {
  ok: true;
  data: AIEventRow[];
  meta: {
    workspaceId: string;
    count: number;
  };
};

export type AIEventsErrorResponse = {
  ok: false;
  error: string;
};

export type AIEventsApiResponse = AIEventsSuccessResponse | AIEventsErrorResponse;