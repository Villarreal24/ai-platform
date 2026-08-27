import { NextResponse } from "next/server";
import type { AIEventRow, AIEventsApiResponse } from "./types";

export function successResponse(workspaceId: string, aiEvents: AIEventRow[]) {
  const payload: AIEventsApiResponse = {
    ok: true,
    data: aiEvents,
    meta: { workspaceId, count: aiEvents.length },
  };

  return NextResponse.json(payload, { status: 200 });
}

export function badRequestResponse(error: string) {
  const payload: AIEventsApiResponse = { ok: false, error };
  return NextResponse.json(payload, { status: 400 });
}

export function forbiddenResponse(error: string) {
  const payload: AIEventsApiResponse = { ok: false, error };
  return NextResponse.json(payload, { status: 403 });
}

export function internalErrorResponse(error: string) {
  const payload: AIEventsApiResponse = { ok: false, error };
  return NextResponse.json(payload, { status: 500 });
}