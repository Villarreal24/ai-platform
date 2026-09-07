import { cache } from "react";
import { apiFetch } from "@/shared/api/client";
import type {
  Booking,
  Client,
  Payment,
  AIEvent,
  AIEventType,
  BookingStatus,
} from "@/shared/types";

// ── Wire schemas from FastAPI Backend ────────────────────────────

interface BookingApiResponse {
  id: string;
  workspace_id: string;
  client_id: string;
  title: string;
  date: string;
  status: string;
  notes: string | null;
  client_name?: string | null;
  created_at: string;
}

interface ClientApiResponse {
  id: string;
  workspace_id: string;
  name: string;
  email: string | null;
  phone: string | null;
  notes?: string | null;
  created_at: string;
}

interface PaymentApiResponse {
  id: string;
  workspace_id: string;
  booking_id: string | null;
  amount: number;
  status: string;
  currency: string;
  method?: string | null;
  client_name?: string | null;
  created_at: string | null;
}

interface AIEventApiResponse {
  id: string;
  workspace_id: string;
  type: string;
  message: string;
  metadata?: Record<string, unknown> | null;
  created_at: string | null;
}

// ── Domain Mappers ───────────────────────────────────────────────

function mapApiClientToClient(row: ClientApiResponse): Client {
  return {
    id: row.id,
    name: row.name,
    email: row.email ?? "",
    phone: row.phone ?? "",
    createdAt: row.created_at,
    bookingsCount: 0,
    totalSpent: 0,
    lastVisit: null,
    tags: [],
  };
}

function mapApiBookingToBooking(row: BookingApiResponse): Booking {
  const dateObj = new Date(row.date);
  let date = "";
  let time = "";
  if (!isNaN(dateObj.getTime())) {
    date = dateObj.toISOString().split("T")[0];
    const hours = String(dateObj.getHours()).padStart(2, "0");
    const minutes = String(dateObj.getMinutes()).padStart(2, "0");
    time = `${hours}:${minutes}`;
  } else {
    date = row.date;
    time = "00:00";
  }

  return {
    id: row.id,
    clientId: row.client_id,
    clientName: row.client_name ?? "Unknown Client",
    service: row.title || "Untitled",
    date,
    time,
    status: (row.status || "pending") as BookingStatus,
    notes: row.notes ?? "",
    createdAt: row.created_at,
    aiAssisted: false,
  };
}

function mapApiPaymentToPayment(row: PaymentApiResponse): Payment {
  let normalizedStatus: "paid" | "pending" | "failed" | "refunded" = "pending";
  if (row.status === "completed" || row.status === "paid") {
    normalizedStatus = "paid";
  } else if (row.status === "failed") {
    normalizedStatus = "failed";
  } else if (row.status === "refunded") {
    normalizedStatus = "refunded";
  }

  return {
    id: row.id,
    bookingId: row.booking_id ?? "",
    clientId: "",
    clientName: row.client_name ?? "Direct Payment",
    amount: row.amount,
    currency: row.currency || "MXN",
    status: normalizedStatus,
    method: row.method || "Card",
    date: row.created_at ?? new Date().toISOString(),
  };
}

function mapApiAIEventToAIEvent(row: AIEventApiResponse): AIEvent {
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

// ── Clients ──────────────────────────────────────────────────────

export async function getClientsUncached(): Promise<Client[]> {
  try {
    const res = await apiFetch<ClientApiResponse[]>("/clients/");
    if (!res.ok || !res.data) {
      return [];
    }
    return res.data.map(mapApiClientToClient);
  } catch {
    return [];
  }
}

export async function getClientById(id: string): Promise<Client | undefined> {
  const allClients = await getClients();
  return allClients.find((c) => c.id === id);
}

// ── Bookings ─────────────────────────────────────────────────────

export async function getBookingsUncached(): Promise<Booking[]> {
  try {
    const res = await apiFetch<BookingApiResponse[]>("/bookings/");
    if (!res.ok || !res.data) {
      return [];
    }
    return res.data.map(mapApiBookingToBooking);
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

// ── Payments ─────────────────────────────────────────────────────

export async function getPaymentsUncached(): Promise<Payment[]> {
  try {
    const res = await apiFetch<PaymentApiResponse[]>("/payments/");
    if (!res.ok || !res.data) {
      return [];
    }
    return res.data.map(mapApiPaymentToPayment);
  } catch {
    return [];
  }
}

export async function getTotalRevenue(): Promise<number> {
  const payments = await getPayments();
  return payments
    .filter((p) => p.status === "paid")
    .reduce((sum, p) => sum + p.amount, 0);
}

export async function getPendingRevenue(): Promise<number> {
  const payments = await getPayments();
  return payments
    .filter((p) => p.status === "pending")
    .reduce((sum, p) => sum + p.amount, 0);
}

// ── AI Events ────────────────────────────────────────────────────

export async function getAIEventsUncached(): Promise<AIEvent[]> {
  try {
    const res = await apiFetch<AIEventApiResponse[]>("/ai-events/");
    if (!res.ok || !res.data) {
      return [];
    }
    return res.data.map(mapApiAIEventToAIEvent);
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

// ── Dashboard Stats ──────────────────────────────────────────────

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
  const [allBookings, upcomingBookings, allClients, totalRevenue, pendingRevenue] =
    await Promise.all([
      getBookings(),
      getUpcomingBookings(),
      getClients(),
      getTotalRevenue(),
      getPendingRevenue(),
    ]);

  const total = allBookings.length;
  const completed = allBookings.filter((b) => b.status === "completed").length;

  return {
    totalClients: allClients.length,
    totalBookings: total,
    upcomingBookings: upcomingBookings.length,
    totalRevenue,
    pendingRevenue,
    aiEventsToday: 0,
    completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
  };
}

// ── Request-scoped cache (dedupe within a single RSC render) ─────

export const getBookings = cache(getBookingsUncached);
export const getClients = cache(getClientsUncached);
export const getPayments = cache(getPaymentsUncached);
export const getAIEvents = cache(getAIEventsUncached);
