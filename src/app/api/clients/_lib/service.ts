import { createAdminClient } from "@/utils/supabase/admin";
import type { ClientRow } from "./types";

export async function fetchClientsByWorkspace(workspaceId: string): Promise<{
  data: ClientRow[] | null;
  errorMessage?: string;
}> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("clients")
    .select("id,workspace_id,name,email,phone,created_at")
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, errorMessage: error.message };
  }

  return { data: (data ?? []) as ClientRow[] };
}
