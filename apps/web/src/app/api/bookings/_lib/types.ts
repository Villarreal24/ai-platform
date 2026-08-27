export type BookingRow = {
  id: string;
  workspace_id: string;
  client_id: string;
  title: string;
  date: string; // ISO timestamp from Supabase
  status: string;
  notes: string | null;
  created_at: string; // ISO timestamp from Supabase
  clients?: {
    name: string;
  } | null;
};

export type BookingsSuccessResponse = {
  ok: true;
  data: BookingRow[];
  meta: {
    workspaceId: string;
    count: number;
  };
};

export type BookingsErrorResponse = {
  ok: false;
  error: string;
};

export type BookingsApiResponse = BookingsSuccessResponse | BookingsErrorResponse;
