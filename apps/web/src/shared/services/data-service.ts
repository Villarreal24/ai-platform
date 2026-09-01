import { cache } from "react";
import { createClient } from "@/utils/supabase/server";
import { fetchBookingsByWorkspace } from "@/app/api/bookings/_lib/service";
import { fetchClientsByWorkspace } from "@/app/api/clients/_lib/service";
import type { ClientRow } from "@/app/api/clients/_lib/types";
import { fetchAIEventsByWorkspace } from "@/app/api/ai-events/_lib/service";
import type { AIEventRow } from "@/app/api/ai-events/_lib/types";
import { payments } from "@/shared/data/payments";
import { aiEvents } from "@/shared/data/ai-events";
import type {
  Booking,
  Client,
  Payment,
  AIEvent,
  AIEventType,
  BookingStatus,
} from "@/shared/types";

const FALLBACK_WORKSPACE_ID = "00000000-0000-0000-0000-000000000001";

/** Services fetch data from real endpoints or return mock data for other resources.
 *  Bookings consume real data from Supabase via /api/bookings endpoint. */

type BookingRow = {
  id: string;
  workspace_id: string;
  client_id: string;
  title: string;
  date: string; // ISO timestamp
  status: string;
  notes: string | null;
  created_at: string; // ISO timestamp
  clients?: {
    name: string;
  } | null;
};

async function getActiveWorkspaceId(): Promise<string> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return FALLBACK_WORKSPACE_ID;

    const { data: member } = await supabase
      .from("workspace_members")
      .select("workspace_id")
      .eq("user_id", user.id)
      .limit(1)
      .single();

    return member?.workspace_id ?? FALLBACK_WORKSPACE_ID;
  } catch {
    return FALLBACK_WORKSPACE_ID;
  }
}

function mapApiClientToClient(row: ClientRow): Client {
  return {
    id: row.id,
    name: row.name,
    email: row.email ?? "",
    phone: row.phone ?? "",
    createdAt: row.created_at,
    // Pending tenant analytics: these fields don't exist yet in the DB schema.
    bookingsCount: 0,
    totalSpent: 0,
    lastVisit: null,
    tags: [],
  };
}

function mapApiBookingRowToBooking(row: BookingRow): Booking {
  if (!row.date) {
    throw new Error("Missing date field");
  }

  const dateObj = new Date(row.date);
  if (isNaN(dateObj.getTime())) {
    throw new Error(`Invalid date: ${row.date}`);
  }

  const date = dateObj.toISOString().split("T")[0]; // YYYY-MM-DD
  const hours = String(dateObj.getHours()).padStart(2, "0");
  const minutes = String(dateObj.getMinutes()).padStart(2, "0");
  const time = `${hours}:${minutes}`; // HH:MM

  return {
    id: row.id,
    clientId: row.client_id,
    clientName: row.clients?.name ?? "Unknown Client",
    service: row.title || "Untitled",
    date,
    time,
    status: (row.status || "pending") as BookingStatus,
    notes: row.notes ?? "",
    createdAt: row.created_at,
    aiAssisted: aiEvents.some((event) => {
      const metadata = event.metadata as { bookingId?: string } | undefined;
      return metadata?.bookingId === row.id;
    }),
  };
}

function mapApiAIEventRowToAIEvent(row: AIEventRow): AIEvent {
  const allowedTypes: AIEventType[] = [
    "booking.created",
    "booking.confirmed",
    "booking.reminder",
    "client.followup",
    "payment.processed",
    "workflow.triggered",
    "webhook.received",
    "agent.response",
  ];

  const safeType = allowedTypes.includes(row.type as AIEventType)
    ? (row.type as AIEventType)
    : "agent.response";

  return {
    id: row.id,
    type: safeType,
    message: row.message ?? "AI event",
    timestamp: row.created_at ?? new Date().toISOString(),
    metadata: row.metadata ?? undefined,
  };
}

// ── Clients ──────────────────────────────────────
export async function getClientsUncached(): Promise<Client[]> {
  try {
    const workspaceId = await getActiveWorkspaceId();
    const { data, errorMessage } = await fetchClientsByWorkspace(workspaceId);
    if (errorMessage || data == null) {
      return [];
    }
    return data.map(mapApiClientToClient);
  } catch {
    return [];
  }
}

export async function getClientById(id: string): Promise<Client | undefined> {
  const allClients = await getClients();
  return allClients.find((c) => c.id === id);
}

// ── Bookings ─────────────────────────────────────
export async function getBookingsUncached(): Promise<Booking[]> {
  try {
    const workspaceId = await getActiveWorkspaceId();
    const { data, errorMessage } = await fetchBookingsByWorkspace(workspaceId);
    if (errorMessage || data == null) {
      return [];
    }
    return data.flatMap((row) => {
      try {
        return [mapApiBookingRowToBooking(row)];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

export async function getBookingsByStatus(
  status: BookingStatus,
): Promise<Booking[]> {
  const allBookings = await getBookings();
  return allBookings.filter((b) => b.status === status);
}

export async function getUpcomingBookings(): Promise<Booking[]> {
  const allBookings = await getBookings();
  return allBookings
    .filter((b) => b.status === "confirmed" || b.status === "pending")
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
}

export async function getRecentBookings(limit = 5): Promise<Booking[]> {
  const allBookings = await getBookings();
  return [...allBookings]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

// ── Payments ─────────────────────────────────────
export function getPayments(): Payment[] {
  return payments;
}

export function getTotalRevenue(): number {
  return payments
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + p.amount, 0);
}

export function getPendingRevenue(): number {
  return payments
    .filter((p) => p.status === "pending")
    .reduce((sum, p) => sum + p.amount, 0);
}

// ── AI Events ────────────────────────────────────
export async function getAIEventsUncached(): Promise<AIEvent[]> {
  try {
    const workspaceId = await getActiveWorkspaceId();
    const { data, errorMessage } = await fetchAIEventsByWorkspace(workspaceId);
    if (errorMessage || data == null) {
      return [];
    }
    return data.map(mapApiAIEventRowToAIEvent);
  } catch {
    return [];
  }
}

export async function getRecentAIEvents(limit = 6): Promise<AIEvent[]> {
  const allEvents = await getAIEvents();
  return allEvents.slice(0, limit);
}

export async function getAIEventsByBookingId(bookingId: string): Promise<AIEvent[]> {
  const allEvents = await getAIEvents();
  return allEvents.filter((event) => {
    const metadata = event.metadata as { bookingId?: string } | undefined;
    return metadata?.bookingId === bookingId;
  });
}

// ── Dashboard Stats ──────────────────────────────
export interface DashboardStats {
  totalClients: number;
  totalBookings: number;
  upcomingBookings: number;
  totalRevenue: number;
  pendingRevenue: number;
  aiEventsToday: number;
  completionRate: number;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const allBookings = await getBookings();
  const total = allBookings.length;
  const completed = allBookings.filter((b) => b.status === "completed").length;
  const upcomingBookings = await getUpcomingBookings();
  const totalClients = (await getClients()).length;

  return {
    totalClients,
    totalBookings: total,
    upcomingBookings: upcomingBookings.length,
    totalRevenue: getTotalRevenue(),
    pendingRevenue: getPendingRevenue(),
    aiEventsToday: aiEvents.filter((e) => e.timestamp.startsWith("2026-03-22"))
      .length,
    completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
  };
}

// ── Request-scoped cache (dedupe within a single RSC render) ──
export const getBookings = cache(getBookingsUncached);
export const getClients = cache(getClientsUncached);
export const getAIEvents = cache(getAIEventsUncached);
