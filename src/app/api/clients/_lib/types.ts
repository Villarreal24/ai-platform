export type ClientRow = {
  id: string;
  workspace_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
};

export type ClientsSuccessResponse = {
  ok: true;
  data: ClientRow[];
  meta: {
    workspaceId: string;
    count: number;
  };
};

export type ClientsErrorResponse = {
  ok: false;
  error: string;
};

export type ClientsApiResponse = ClientsSuccessResponse | ClientsErrorResponse;
