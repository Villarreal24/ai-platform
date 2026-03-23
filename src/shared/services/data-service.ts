import { clients } from "@/shared/data/clients";
import { bookings } from "@/shared/data/bookings";
import { payments } from "@/shared/data/payments";
import { aiEvents } from "@/shared/data/ai-events";
import type { Booking, Client, Payment, AIEvent, BookingStatus } from "@/shared/types";

/** All services return data directly — no async needed since we use mock data.
 *  Signature mirrors what a real API call would look like for easy migration. */

// ── Clients ──────────────────────────────────────
export function getClients(): Client[] {
  return clients;
}

export function getClientById(id: string): Client | undefined {
  return clients.find((c) => c.id === id);
}

// ── Bookings ─────────────────────────────────────
export function getBookings(): Booking[] {
  return bookings;
}

export function getBookingsByStatus(status: BookingStatus): Booking[] {
  return bookings.filter((b) => b.status === status);
}

export function getUpcomingBookings(): Booking[] {
  return bookings
    .filter((b) => b.status === "confirmed" || b.status === "pending")
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));
}

export function getRecentBookings(limit = 5): Booking[] {
  return [...bookings]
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
export function getAIEvents(): AIEvent[] {
  return [...aiEvents].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
}

export function getRecentAIEvents(limit = 6): AIEvent[] {
  return getAIEvents().slice(0, limit);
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

export function getDashboardStats(): DashboardStats {
  const total = bookings.length;
  const completed = bookings.filter((b) => b.status === "completed").length;

  return {
    totalClients: clients.length,
    totalBookings: total,
    upcomingBookings: getUpcomingBookings().length,
    totalRevenue: getTotalRevenue(),
    pendingRevenue: getPendingRevenue(),
    aiEventsToday: aiEvents.filter((e) =>
      e.timestamp.startsWith("2026-03-22")
    ).length,
    completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
  };
}
