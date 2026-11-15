import { cache } from "react";
import { apiFetch } from "@/shared/api/client";
import type {
  Booking,
  Client,
  Payment,
  AIEvent,
  BookingStatus,
  Service,
  WorkspaceSettings,
} from "@/shared/types";
import {
  mapApiClientToClient,
  mapApiBookingToBooking,
  mapApiPaymentToPayment,
  mapApiAIEventToAIEvent,
  mapApiServiceToService,
  mapApiWorkspaceToSettings,
  type BookingDto,
  type ClientDto,
  type PaymentDto,
  type AIEventDto,
  type ServiceDto,
  type WorkspaceDto,
} from "./mappers";

// ── Clients ──────────────────────────────────────────────────────

export async function getClientsUncached(): Promise<Client[]> {
  try {
    const res = await apiFetch<ClientDto[]>("/clients/");
    if (!res.ok || !res.data) {
      console.warn("[data-service] Failed to fetch clients:", res.error);
      return [];
    }
    return res.data.map(mapApiClientToClient);
  } catch (err) {
    console.warn("[data-service] Unexpected error fetching clients:", err);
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
    const res = await apiFetch<BookingDto[]>("/bookings/");
    if (!res.ok || !res.data) {
      console.warn("[data-service] Failed to fetch bookings:", res.error);
      return [];
    }
    return res.data.map(mapApiBookingToBooking);
  } catch (err) {
    console.warn("[data-service] Unexpected error fetching bookings:", err);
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
    const res = await apiFetch<PaymentDto[]>("/payments/");
    if (!res.ok || !res.data) {
      console.warn("[data-service] Failed to fetch payments:", res.error);
      return [];
    }
    return res.data.map(mapApiPaymentToPayment);
  } catch (err) {
    console.warn("[data-service] Unexpected error fetching payments:", err);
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
    const res = await apiFetch<AIEventDto[]>("/ai-events/");
    if (!res.ok || !res.data) {
      console.warn("[data-service] Failed to fetch AI events:", res.error);
      return [];
    }
    return res.data.map(mapApiAIEventToAIEvent);
  } catch (err) {
    console.warn("[data-service] Unexpected error fetching AI events:", err);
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

// ── Workspace Settings ───────────────────────────────────────────

export interface WorkspaceSettingsResult {
  workspace: WorkspaceSettings | null;
  errorCode: string | null;
}

export async function getWorkspaceSettingsUncached(): Promise<WorkspaceSettingsResult> {
  try {
    const res = await apiFetch<WorkspaceDto>("/workspaces/me");
    if (!res.ok || !res.data) {
      console.warn("[data-service] Failed to fetch workspace settings:", res.error);
      return {
        workspace: null,
        errorCode: res.error?.code ?? "WORKSPACE_FETCH_FAILED",
      };
    }
    return {
      workspace: mapApiWorkspaceToSettings(res.data),
      errorCode: null,
    };
  } catch (err) {
    console.warn("[data-service] Unexpected error fetching workspace settings:", err);
    return {
      workspace: null,
      errorCode: "NETWORK_ERROR",
    };
  }
}

// ── Services Catalog ─────────────────────────────────────────────

export interface ServicesCatalogResult {
  services: Service[];
  errorCode: string | null;
}

export async function getServicesUncached(
  includeRetired = false,
): Promise<ServicesCatalogResult> {
  const path = includeRetired ? "/services/?include_retired=true" : "/services/";
  try {
    const res = await apiFetch<ServiceDto[]>(path);
    if (!res.ok || !res.data) {
      console.warn("[data-service] Failed to fetch services:", res.error);
      return {
        services: [],
        errorCode: res.error?.code ?? "SERVICES_FETCH_FAILED",
      };
    }
    return {
      services: res.data.map(mapApiServiceToService),
      errorCode: null,
    };
  } catch (err) {
    console.warn("[data-service] Unexpected error fetching services:", err);
    return {
      services: [],
      errorCode: "NETWORK_ERROR",
    };
  }
}

// ── Request-scoped cache (dedupe within a single RSC render) ─────

export const getBookings = cache(getBookingsUncached);
export const getClients = cache(getClientsUncached);
export const getPayments = cache(getPaymentsUncached);
export const getAIEvents = cache(getAIEventsUncached);
export const getServices = cache(getServicesUncached);
export const getWorkspaceSettings = cache(getWorkspaceSettingsUncached);
