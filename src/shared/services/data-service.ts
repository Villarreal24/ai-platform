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

/** Services fetch data from real endpoints or return mock data for other resources.
 *  Bookings now consume real data from Supabase via /api/bookings endpoint. */

type ApiClientRow = {
  id: string;
  workspace_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  created_at: string;
};

type GetClientsApiResponse = {
  ok: boolean;
  data?: ApiClientRow[];
  meta?: { workspaceId: string; count: number };
  error?: string;
};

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

type GetBookingsApiResponse = {
  ok: boolean;
  data?: BookingRow[];
  meta?: { workspaceId: string; count: number };
  error?: string;
};

type AIEventRow = {
  id: string;
  workspace_id: string;
  type: string;
  message: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string | null;
};

type GetAIEventsApiResponse = {
  ok: boolean;
  data?: AIEventRow[];
  meta?: { workspaceId: string; count: number };
  error?: string;
};

function mapApiClientToClient(row: ApiClientRow): Client {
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
  // Ensure we have a valid date
  if (!row.date) {
    throw new Error("Missing date field");
  }

  const dateObj = new Date(row.date);
  if (isNaN(dateObj.getTime())) {
    throw new Error(`Invalid date: ${row.date}`);
  }

  // Safe date extraction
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
export async function getClients(): Promise<Client[]> {
  try {
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL ??
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000");

    const response = await fetch(`${baseUrl}/api/clients`, {
      method: "GET",
      cache: "no-store",
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as GetClientsApiResponse;
    if (!payload.ok || !payload.data) {
      return [];
    }

    return payload.data.map(mapApiClientToClient);
  } catch {
    return [];
  }
}

export async function getClientById(id: string): Promise<Client | undefined> {
  const allClients = await getClients();
  return allClients.find((c) => c.id === id);
}

// ── Bookings ─────────────────────────────────────
export async function getBookings(): Promise<Booking[]> {
  try {
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL ??
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000");

    const response = await fetch(`${baseUrl}/api/bookings`, {
      method: "GET",
      cache: "no-store",
    });

    if (!response.ok) {
      return [];
    }

    const payload = (await response.json()) as GetBookingsApiResponse;
    if (!payload.ok || !payload.data) {
      return [];
    }

    return payload.data.map(mapApiBookingRowToBooking);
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
export async function getAIEvents(): Promise<AIEvent[]> {
  try {
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL ??
      (process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : "http://localhost:3000");

    const response = await fetch(`${baseUrl}/api/ai-events`, {
      method: "GET",
      cache: "no-store",
    });

    if (!response.ok) {
      // Fallback to mock data if API fails
      return [...aiEvents].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      );
    }

    const payload = (await response.json()) as GetAIEventsApiResponse;
    if (!payload.ok || !payload.data) {
      // Fallback to mock data if API response is invalid
      return [...aiEvents].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
      );
    }

    return payload.data.map(mapApiAIEventRowToAIEvent);
  } catch {
    // Fallback to mock data on any error
    return [...aiEvents].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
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

export async function getDashboardStats(
  totalClientsOverride?: number,
): Promise<DashboardStats> {
  const allBookings = await getBookings();
  const total = allBookings.length;
  const completed = allBookings.filter((b) => b.status === "completed").length;
  const upcomingBookings = await getUpcomingBookings();
  const totalClients = totalClientsOverride ?? (await getClients()).length;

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
