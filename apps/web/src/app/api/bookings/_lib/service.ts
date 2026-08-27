import { createAdminClient } from "@/utils/supabase/admin";
import type { BookingRow } from "./types";

export async function fetchBookingsByWorkspace(workspaceId: string): Promise<{
  data: BookingRow[] | null;
  errorMessage?: string;
}> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("bookings")
    .select(
      "id,workspace_id,client_id,title,date,status,notes,created_at,clients(name)",
    )
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });

  if (error) {
    return { data: null, errorMessage: error.message };
  }

  return { data: (data ?? []) as unknown as BookingRow[] };
}
