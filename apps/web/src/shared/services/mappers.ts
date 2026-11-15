import type { components } from "@/shared/api/types";
import type {
  Booking,
  Client,
  Payment,
  AIEvent,
  AIEventType,
  BookingStatus,
  Service,
  WorkspaceSettings,
} from "@/shared/types";

export type BookingDto = components["schemas"]["BookingResponse"];
export type ClientDto = components["schemas"]["ClientResponse"];
export type PaymentDto = components["schemas"]["PaymentResponse"];
export type AIEventDto = components["schemas"]["AIEventResponse"];
export type ServiceDto = components["schemas"]["ServiceResponse"];
export type WorkspaceDto = components["schemas"]["WorkspaceResponse"];

export function mapApiClientToClient(row: ClientDto): Client {
  return {
    id: row.id,
    name: row.name,
    email: row.email ?? "",
    phone: row.phone ?? "",
    createdAt: row.created_at ?? new Date().toISOString(),
    bookingsCount: 0,
    totalSpent: 0,
    lastVisit: null,
    tags: [],
  };
}

export function mapApiBookingToBooking(row: BookingDto): Booking {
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
    serviceId: row.service_id ?? null,
    service: row.service_name_snapshot || row.title || "Untitled",
    servicePriceSnapshot: row.service_price_snapshot ?? null,
    serviceCurrencySnapshot: row.service_currency_snapshot ?? null,
    serviceDurationMinutesSnapshot: row.service_duration_minutes_snapshot ?? null,
    date,
    time,
    status: (row.status || "pending") as BookingStatus,
    notes: row.notes ?? "",
    createdAt: row.created_at ?? new Date().toISOString(),
    aiAssisted: false,
  };
}

export function mapApiPaymentToPayment(row: PaymentDto): Payment {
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

export function mapApiAIEventToAIEvent(row: AIEventDto): AIEvent {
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
    metadata: (row.metadata as Record<string, unknown> | undefined) ?? undefined,
  };
}

export function mapApiWorkspaceToSettings(row: WorkspaceDto): WorkspaceSettings {
  return {
    id: row.id,
    slug: row.slug ?? null,
    name: row.name,
    plan: row.plan,
    role: row.role,
    isActive: row.is_active,
    timezone: row.timezone,
    currency: row.currency,
    locale: row.locale,
    aiInteractionsUsed: row.ai_interactions_used,
    aiInteractionsLimit: row.ai_interactions_limit,
    suspendedReason: row.suspended_reason ?? null,
  };
}

export function mapApiServiceToService(row: ServiceDto): Service {
  const nowIso = new Date().toISOString();
  let currency = row.currency?.trim().toUpperCase();
  if (!currency) {
    console.warn(`[mappers] Service ${row.id} missing currency; falling back to MXN`);
    currency = "MXN";
  }
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    description: row.description ?? null,
    price: row.price,
    currency,
    durationMinutes: row.duration_minutes,
    isActive: row.is_active,
    deletedAt: row.deleted_at ?? null,
    createdAt: row.created_at ?? nowIso,
    updatedAt: row.updated_at ?? nowIso,
  };
}
