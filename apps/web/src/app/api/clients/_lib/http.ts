import { NextResponse } from "next/server";
import type { ClientRow, ClientsApiResponse } from "./types";

export function successResponse(workspaceId: string, clients: ClientRow[]) {
  const payload: ClientsApiResponse = {
    ok: true,
    data: clients,
    meta: { workspaceId, count: clients.length },
  };

  return NextResponse.json(payload, { status: 200 });
}

export function badRequestResponse(error: string) {
  const payload: ClientsApiResponse = { ok: false, error };
  return NextResponse.json(payload, { status: 400 });
}

export function forbiddenResponse(error: string) {
  const payload: ClientsApiResponse = { ok: false, error };
  return NextResponse.json(payload, { status: 403 });
}

export function internalErrorResponse(error: string) {
  const payload: ClientsApiResponse = { ok: false, error };
  return NextResponse.json(payload, { status: 500 });
}
