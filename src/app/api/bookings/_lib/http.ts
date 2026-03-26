import { NextResponse } from "next/server";
import type { BookingRow, BookingsApiResponse } from "./types";

export function successResponse(workspaceId: string, bookings: BookingRow[]) {
  const payload: BookingsApiResponse = {
    ok: true,
    data: bookings,
    meta: { workspaceId, count: bookings.length },
  };

  return NextResponse.json(payload, { status: 200 });
}

export function badRequestResponse(error: string) {
  const payload: BookingsApiResponse = { ok: false, error };
  return NextResponse.json(payload, { status: 400 });
}

export function forbiddenResponse(error: string) {
  const payload: BookingsApiResponse = { ok: false, error };
  return NextResponse.json(payload, { status: 403 });
}

export function internalErrorResponse(error: string) {
  const payload: BookingsApiResponse = { ok: false, error };
  return NextResponse.json(payload, { status: 500 });
}
