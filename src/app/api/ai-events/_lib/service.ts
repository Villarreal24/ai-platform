import { createAdminClient } from "@/utils/supabase/admin";
import type { AIEventRow } from "./types";

export async function fetchAIEventsByWorkspace(workspaceId: string): Promise<{
  data: AIEventRow[] | null;
  errorMessage?: string;
}> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("ai_events")
    .select("id,workspace_id,type,message,metadata,created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("[AI Events Service] Query failed:", error);
    return { data: null, errorMessage: error.message };
  }

  return { data: (data ?? []) as unknown as AIEventRow[] };
}